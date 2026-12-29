import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, openSync } from 'node:fs'
import path from 'node:path'
import { choosePort, compose, control, database, directory, id, project, randomSecret, readState, root, run, saveState, sleep, uploads } from './common.mjs'

async function waitFor(label, test, milliseconds = 60000) {
  const until = Date.now() + milliseconds
  while (Date.now() < until) {
    try { if (await test()) return } catch {}
    await sleep(500)
  }
  throw new Error(`Tempo esgotado aguardando ${label}`)
}

function activateHook() {
  run('git', ['config', 'core.hooksPath', '.githooks'])
  try { chmodSync(path.join(root, '.githooks', 'pre-commit'), 0o755) } catch {}
}

async function main() {
  const docker = spawnSync('docker', ['info', '--format', '{{.ServerVersion}}'], { stdio: 'ignore' })
  if (docker.error || docker.status !== 0) throw new Error('Docker indisponível: instale/inicie o Docker e confirme que docker compose funciona.')
  const old = readState()
  const running = await control(old, 'status')
  if (running?.id === id && !running.stopping) {
    const ready = await Promise.all([fetch(`http://127.0.0.1:${old.apiPort}/api/health`).then(r => r.ok).catch(() => false), fetch(`http://127.0.0.1:${old.frontPort}/`).then(r => r.ok).catch(() => false)])
    if (ready.every(Boolean)) {
      activateHook()
      print(old)
      return
    }
    await control(old, 'stop')
    await waitFor('encerramento anterior', async () => !(await control(old, 'status')), 10000)
  }
  mkdirSync(directory, { recursive: true })
  mkdirSync(uploads, { recursive: true })
  const state = { id, project, database, uploads, jwtSecret: old?.jwtSecret || randomSecret(), controlSecret: randomSecret() }
  const container = spawnSync('docker', ['inspect', '-f', '{{.State.Running}}', `${project}-db-1`], { encoding: 'utf8' })
  const databaseRunning = container.status === 0 && container.stdout.trim() === 'true' && old?.dbPort
  if (databaseRunning) state.dbPort = old.dbPort
  state.apiPort = await choosePort(old?.apiPort, state.dbPort ? [state.dbPort] : [])
  state.frontPort = await choosePort(old?.frontPort, [state.apiPort, state.dbPort])
  if (!state.dbPort) state.dbPort = await choosePort(old?.dbPort, [state.apiPort, state.frontPort])
  state.databaseUrl = `postgresql://balcao:balcao@127.0.0.1:${state.dbPort}/${database}`
  saveState(state)
  const npm = process.env.npm_execpath
  const env = { ...process.env, DATABASE_URL: state.databaseUrl, JWT_SECRET: state.jwtSecret, AI_MODE: 'fake', UPLOAD_DIR: uploads, PORT: String(state.apiPort), FRONT_PORT: String(state.frontPort) }
  let startedSupervisor = false
  let startedDatabase = false
  try {
    activateHook()
    for (const folder of ['.', 'api', 'web']) {
      if (!existsSync(path.join(root, folder, 'node_modules', '.package-lock.json'))) {
        if (npm && npm.endsWith('.js')) run(process.execPath, [npm, 'ci'], { cwd: path.join(root, folder) })
        else run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['ci'], { cwd: path.join(root, folder), shell: process.platform === 'win32' })
      }
    }
    const prisma = path.join(root, 'api', 'node_modules', 'prisma', 'build', 'index.js')
    const tsx = path.join(root, 'api', 'node_modules', 'tsx', 'dist', 'cli.mjs')
    run(process.execPath, [prisma, 'generate'], { cwd: path.join(root, 'api'), env })
    startedDatabase = !(container.status === 0 && container.stdout.trim() === 'true')
    compose(['up', '-d'], state)
    await waitFor('Postgres', () => spawnSync('docker', ['exec', `${project}-db-1`, 'pg_isready', '-U', 'balcao', '-d', database], { stdio: 'ignore' }).status === 0)
    run(process.execPath, [prisma, 'migrate', 'deploy'], { cwd: path.join(root, 'api'), env })
    run(process.execPath, [tsx, 'prisma/seed.ts'], { cwd: path.join(root, 'api'), env })
    const log = openSync(path.join(directory, 'supervisor.log'), 'a')
    const child = spawn(process.execPath, [path.join(root, 'scripts', 'supervisor.mjs'), state.controlSecret], { cwd: root, detached: true, stdio: ['ignore', log, log], windowsHide: true, env })
    child.unref()
    startedSupervisor = true
    await waitFor('supervisor', async () => { const current = readState(); return (await control(current, 'status'))?.id === id }, 15000)
    const current = readState()
    const serviceReady = async url => {
      if (!(await control(current, 'status'))) throw new Error('Supervisor ou worker encerrou durante a subida; consulte .balcao/services.log')
      try { return (await fetch(url, { signal: AbortSignal.timeout(2000) })).ok } catch { return false }
    }
    const waitService = async (label, url) => {
      const until = Date.now() + 60000
      while (Date.now() < until) {
        if (await serviceReady(url)) return
        await sleep(500)
      }
      throw new Error(`Tempo esgotado aguardando ${label}`)
    }
    await waitService('API', `http://127.0.0.1:${current.apiPort}/api/health`)
    await waitService('front', `http://127.0.0.1:${current.frontPort}/`)
    print(current)
  } catch (error) {
    if (startedSupervisor) {
      await control(readState(), 'stop')
      await waitFor('encerramento do supervisor', async () => !(await control(readState(), 'status')), 10000).catch(() => {})
    }
    if (startedDatabase) { try { compose(['down'], state) } catch {} }
    throw error
  }
}

function print(state) {
  console.log(`Cópia: ${id}\nAPI: http://localhost:${state.apiPort}\nFront: http://localhost:${state.frontPort}\nBanco: ${database} (127.0.0.1:${state.dbPort}, projeto ${project})\nAnexos: ${uploads}`)
}

main().catch(error => { console.error(`Falha ao subir: ${error.message}`); process.exitCode = 1 })
