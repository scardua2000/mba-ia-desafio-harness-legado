import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdirSync, openSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { directory, id, readState, root, saveState } from './common.mjs'

const token = process.argv[2]
const state = readState()
if (!state || token !== state.controlSecret) throw new Error('Estado de supervisor inválido')
mkdirSync(directory, { recursive: true })
const log = openSync(path.join(directory, 'services.log'), 'a')
const children = []
let stopping = false

function launch(name, cwd, script, args, env) {
  const child = spawn(process.execPath, [script, ...args], {
    cwd, env: { ...process.env, ...env }, stdio: ['ignore', log, log], windowsHide: true,
  })
  children.push(child)
  child.on('error', () => shutdown())
  child.on('exit', () => { if (!stopping) shutdown() })
  return child
}

async function shutdown() {
  if (stopping) return
  stopping = true
  for (const child of children) {
    if (child.exitCode === null && !child.killed) child.kill()
  }
  await Promise.all(children.map(child => new Promise(resolve => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve()
    child.once('exit', resolve)
    setTimeout(resolve, 5000).unref()
  })))
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(1), 1000).unref()
}

const server = createServer((request, response) => {
  if (request.headers.authorization !== `Bearer ${token}`) {
    response.writeHead(403).end()
    return
  }
  if (request.url === '/status') {
    response.setHeader('Content-Type', 'application/json')
    response.end(JSON.stringify({ id, pid: process.pid, children: children.map(child => child.pid), stopping, stopped: false }))
  } else if (request.url === '/stop' && request.method === 'POST') {
    response.setHeader('Content-Type', 'application/json')
    response.end(JSON.stringify({ stopped: true }))
    setTimeout(shutdown, 25)
  } else response.writeHead(404).end()
})
server.on('error', error => { writeFileSync(path.join(directory, 'supervisor-error.log'), String(error)); shutdown() })
server.listen(0, '127.0.0.1', () => {
  state.controlPort = server.address().port
  state.supervisorPid = process.pid
  saveState(state)
  const api = path.join(root, 'api')
  const web = path.join(root, 'web')
  const vite = path.join(web, 'node_modules', 'vite', 'bin', 'vite.js')
  const common = {
    DATABASE_URL: state.databaseUrl, JWT_SECRET: state.jwtSecret, AI_MODE: 'fake',
    UPLOAD_DIR: state.uploads, PORT: String(state.apiPort), FRONT_PORT: String(state.frontPort),
  }
  launch('api', api, '--import', ['tsx', 'src/main.ts'], common)
  launch('worker', api, '--import', ['tsx', 'src/jobs/triage-worker.ts'], common)
  launch('front', web, vite, ['--host', '127.0.0.1'], {
    FRONT_PORT: String(state.frontPort), VITE_API_URL: `http://localhost:${state.apiPort}`,
  })
})
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
