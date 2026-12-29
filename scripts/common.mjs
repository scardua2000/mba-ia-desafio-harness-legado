import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const id = createHash('sha256').update(root).digest('hex').slice(0, 12)
export const directory = path.join(root, '.balcao')
export const statePath = path.join(directory, 'state.json')
export const project = `balcao-${id}`
export const database = `balcao_${id}`
export const uploads = path.join(directory, `uploads-${id}`)
export const randomSecret = () => randomBytes(32).toString('hex')
export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

export function readState() {
  if (!existsSync(statePath)) return null
  const state = JSON.parse(readFileSync(statePath, 'utf8'))
  if (state.id !== id) throw new Error('O estado pertence a outra cópia.')
  return state
}

export function saveState(state) {
  mkdirSync(directory, { recursive: true })
  writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n', { mode: 0o600 })
}

export function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', ...options })
  if (result.error || result.status !== 0) throw new Error(`${command} falhou: ${result.error?.message || result.status}`)
}

export function ensureDependencies(output = "inherit") {
  const stdio = output === "stderr" ? ["ignore", 2, 2] : "inherit"
  const npmCli = process.env.npm_execpath
  const install = cwd => npmCli && npmCli.endsWith(".js")
    ? spawnSync(process.execPath, [npmCli, "ci", "--no-audit", "--no-fund"], { cwd, stdio })
    : spawnSync(process.platform === "win32" ? "npm.cmd" : "npm", ["ci", "--no-audit", "--no-fund"], { cwd, stdio, shell: process.platform === "win32" })
  for (const folder of [".", "api", "web"]) {
    const cwd = path.join(root, folder)
    if (existsSync(path.join(cwd, "node_modules", ".package-lock.json"))) continue
    const result = install(cwd)
    if (result.error || result.status !== 0) throw new Error("npm ci falhou em " + folder)
  }
  if (!existsSync(path.join(root, "api", "node_modules", ".prisma", "client", "index.d.ts"))) {
    const prisma = path.join(root, "api", "node_modules", "prisma", "build", "index.js")
    const result = spawnSync(process.execPath, [prisma, "generate"], { cwd: path.join(root, "api"), stdio })
    if (result.error || result.status !== 0) throw new Error("prisma generate falhou")
  }
}

export function compose(args, state, options = {}) {
  return run('docker', ['compose', '-p', project, '-f', path.join(root, 'docker-compose.yml'), ...args], {
    env: { ...process.env, BALCAO_DB: database, BALCAO_DB_PORT: String(state.dbPort) }, ...options,
  })
}

export async function freePort(preferred = 0) {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.unref()
    server.once('error', reject)
    server.listen({ port: preferred, host: '127.0.0.1', exclusive: true }, () => {
      const port = server.address().port
      server.close(error => error ? reject(error) : resolve(port))
    })
  })
}

export async function choosePort(preferred, excluded = []) {
  if (preferred && !excluded.includes(preferred)) {
    try { return await freePort(preferred) } catch {}
  }
  for (;;) {
    const port = await freePort()
    if (!excluded.includes(port)) return port
  }
}

export async function control(state, action) {
  if (!state?.controlPort || !state?.controlSecret) return null
  try {
    const response = await fetch(`http://127.0.0.1:${state.controlPort}/${action}`, {
      method: action === 'stop' ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${state.controlSecret}` },
      signal: AbortSignal.timeout(2000),
    })
    if (!response.ok) return null
    return await response.json()
  } catch { return null }
}
