import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { root } from './common.mjs'

const api = 'api/src/services'
const http = 'api/src/http'
const web = 'web/src'

const cases = [
  ['G1 erro de tipo na api', ['G1'], { [`${api}/p-g1.ts`]: "export const total: number = 'muitos'\n" }, ['G1 api/src/services/p-g1.ts']],
  ['G1 erro de tipo no front', ['G1'], { [`${web}/p-g1.ts`]: "export const total: number = 'muitos'\n" }, ['G1 web/src/p-g1.ts']],
  ['G2 any explícito', ['G2'], { [`${api}/p-g2a.ts`]: 'export function f(x: any) {\n  return x\n}\n' }, ['G2 api/src/services/p-g2a.ts']],
  ['G2 variável sem uso', ['G2'], { [`${api}/p-g2b.ts`]: 'export function f() {\n  const sobra = 1\n  return 2\n}\n' }, ['G2 api/src/services/p-g2b.ts']],
  ['G2 import sem uso no front', ['G2'], { [`${web}/p-g2c.ts`]: "import { useState } from 'react'\nexport const x = 1\n" }, ['G2 web/src/p-g2c.ts']],
  ['G2 supressão de lint', ['G2'], { [`${api}/p-g2d.ts`]: '// eslint-disable-next-line\nexport const x = 1\n' }, ['G2 api/src/services/p-g2d.ts']],
  ['G3 teste quebrado cita o arquivo do teste', ['G3'], { [`${api}/p-g3.test.ts`]: "import { expect, it } from 'vitest'\nit('quebra', () => expect(1).toBe(2))\n" }, ['G3 api/src/services/p-g3.test.ts']],
  ['G4 import de repositório', ['G4'], { [`${http}/p-g4a.ts`]: "import { prisma } from '../repositories/prisma'\nexport const p = prisma\n" }, ['G4 api/src/http/p-g4a.ts']],
  ['G4 import type do Prisma', ['G4'], { [`${http}/p-g4b.ts`]: "import type { User } from '@prisma/client'\nexport type U = User\n" }, ['G4 api/src/http/p-g4b.ts']],
  ['G4 require', ['G4'], { [`${http}/p-g4c.ts`]: "export const r = require('../repositories/ticket-repository')\n" }, ['G4 api/src/http/p-g4c.ts']],
  ['G4 import dinâmico', ['G4'], { [`${http}/p-g4d.ts`]: "export async function carrega() {\n  return import('../repositories/user-repository')\n}\n" }, ['G4 api/src/http/p-g4d.ts']],
  ['G4 reexport *', ['G4'], { [`${http}/p-g4e.ts`]: "export * from '../repositories/prisma'\n" }, ['G4 api/src/http/p-g4e.ts']],
  ['G4 reexport nomeado', ['G4'], { [`${http}/p-g4f.ts`]: "export { prisma } from '../repositories/prisma'\n" }, ['G4 api/src/http/p-g4f.ts']],
  ['G4 export type from', ['G4'], { [`${http}/p-g4g.ts`]: "export type { UserRepository } from '../repositories/user-repository'\n" }, ['G4 api/src/http/p-g4g.ts']],
  ['G4 import type inline', ['G4'], { [`${http}/p-g4h.ts`]: "export type T = import('@prisma/client').User\n" }, ['G4 api/src/http/p-g4h.ts']],
  ['G5 process[env]', ['G5'], { [`${api}/p-g5a.ts`]: "export const e = process['env'].X\n" }, ['G5 api/src/services/p-g5a.ts']],
  ['G5 desestruturação', ['G5'], { [`${api}/p-g5b.ts`]: 'const { env } = process\nexport const e = env.X\n' }, ['G5 api/src/services/p-g5b.ts']],
  ['G5 alias de process', ['G5'], { [`${api}/p-g5c.ts`]: 'const p = process\nexport const e = p.env.X\n' }, ['G5 api/src/services/p-g5c.ts']],
  ['G5 globalThis.process', ['G5'], { [`${api}/p-g5d.ts`]: 'export const e = globalThis.process.env.X\n' }, ['G5 api/src/services/p-g5d.ts']],
  ['G5 import node:process', ['G5'], { [`${api}/p-g5e.ts`]: "import process from 'node:process'\nexport const e = process.cwd()\n" }, ['G5 api/src/services/p-g5e.ts']],
  ['G5 import.meta.env no front', ['G5'], { [`${web}/p-g5f.ts`]: 'export const e = import.meta.env.VITE_X\n' }, ['G5 web/src/p-g5f.ts']],
  ['G5 import.meta[env] no front', ['G5'], { [`${web}/p-g5g.ts`]: "export const e = import.meta['env']\n" }, ['G5 web/src/p-g5g.ts']],
  ['G5 desestruturação do import.meta', ['G5'], { [`${web}/p-g5h.ts`]: 'const { env } = import.meta\nexport const e = env\n' }, ['G5 web/src/p-g5h.ts']],
  ['G6 import type de express', ['G6'], { [`${api}/p-g6a.ts`]: "import type { Request } from 'express'\nexport type R = Request\n" }, ['G6 api/src/services/p-g6a.ts']],
  ['G6 import { type X }', ['G6'], { [`${api}/p-g6b.ts`]: "import { type Request } from 'express'\nexport type R = Request\n" }, ['G6 api/src/services/p-g6b.ts']],
  ['G6 export type from', ['G6'], { [`${api}/p-g6c.ts`]: "export type { Request } from 'express'\n" }, ['G6 api/src/services/p-g6c.ts']],
  ['G6 import dinâmico de http', ['G6'], { [`${api}/p-g6d.ts`]: "export async function carrega() {\n  return import('../http/errors')\n}\n" }, ['G6 api/src/services/p-g6d.ts']],
  ['G6 require de multer', ['G6'], { [`${api}/p-g6e.ts`]: "export const m = require('multer')\n" }, ['G6 api/src/services/p-g6e.ts']],
  ['G6 import type de http', ['G6'], { [`${api}/p-g6f.ts`]: "import type { HttpError } from '../http/errors'\nexport type H = HttpError\n" }, ['G6 api/src/services/p-g6f.ts']],
  ['G7 openai', ['G7'], { [`${api}/p-g7a.ts`]: "import OpenAI from 'openai'\nexport const o = OpenAI\n" }, ['G7 api/src/services/p-g7a.ts']],
  ['G7 openai/subcaminho', ['G7'], { [`${api}/p-g7b.ts`]: "import type { ChatCompletion } from 'openai/resources'\nexport type C = ChatCompletion\n" }, ['G7 api/src/services/p-g7b.ts']],
  ['G7 openai em http via require', ['G7'], { [`${http}/p-g7c.ts`]: "export const o = require('openai')\n" }, ['G7 api/src/http/p-g7c.ts']],
  ['G8 import type de api', ['G8'], { [`${web}/p-g8a.ts`]: "import type { Role } from '../../api/src/domain/ticket'\nexport type R = Role\n" }, ['G8 web/src/p-g8a.ts']],
  ['G8 import { type X }', ['G8'], { [`${web}/p-g8b.ts`]: "import { type Role } from '../../api/src/domain/ticket'\nexport type R = Role\n" }, ['G8 web/src/p-g8b.ts']],
  ['G8 export type from', ['G8'], { [`${web}/p-g8c.ts`]: "export type { Role } from '../../api/src/domain/ticket'\n" }, ['G8 web/src/p-g8c.ts']],
  ['G8 import dinâmico', ['G8'], { [`${web}/p-g8d.ts`]: "export const carrega = () => import('../../api/src/domain/ticket')\n" }, ['G8 web/src/p-g8d.ts']],
  ['G9 ciclo só de tipos na api', ['G9'], { [`${api}/p-g9a.ts`]: "import type { B } from './p-g9b'\nexport type A = { b?: B }\n", [`${api}/p-g9b.ts`]: "import type { A } from './p-g9a'\nexport type B = { a?: A }\n" }, ['G9 api/src/services/p-g9a.ts', 'G9 api/src/services/p-g9b.ts']],
  ['G9 ciclo no front', ['G9'], { [`${web}/p-g9c.ts`]: "import { y } from './p-g9d'\nexport const x = () => y\n", [`${web}/p-g9d.ts`]: "import { x } from './p-g9c'\nexport const y = () => x\n" }, ['G9 web/src/p-g9c.ts', 'G9 web/src/p-g9d.ts']],
  ['G9 auto-import', ['G9'], { [`${api}/p-g9e.ts`]: "import type { S } from './p-g9e'\nexport type S = { s?: S }\n" }, ['G9 api/src/services/p-g9e.ts']],
  ['R1 console.log', ['R1'], { [`${api}/p-r1a.ts`]: "console.log('x')\n" }, ['R1 api/src/services/p-r1a.ts']],
  ['R1 console[log]', ['R1'], { [`${api}/p-r1b.ts`]: "console['log']('x')\n" }, ['R1 api/src/services/p-r1b.ts']],
  ['R1 desestruturação', ['R1'], { [`${api}/p-r1c.ts`]: "const { log } = console\nlog('x')\n" }, ['R1 api/src/services/p-r1c.ts']],
  ['R1 alias de console', ['R1'], { [`${api}/p-r1d.ts`]: "const c = console\nc.log('x')\n" }, ['R1 api/src/services/p-r1d.ts']],
  ['R2 (req as any).user', ['R2'], { [`${api}/p-r2a.ts`]: 'export const u = (req: object) => (req as any).user\n' }, ['R2 api/src/services/p-r2a.ts']],
  ['R2 <any>req', ['R2'], { [`${api}/p-r2b.ts`]: 'export const u = (req: object) => (<any>req).user\n' }, ['R2 api/src/services/p-r2b.ts']],
  ['R2 (req as any)[user]', ['R2'], { [`${api}/p-r2c.ts`]: "export const u = (req: object) => (req as any)['user']\n" }, ['R2 api/src/services/p-r2c.ts']],
  ['R2 as unknown as', ['R2'], { [`${api}/p-r2d.ts`]: 'export const u = (req: object) => (req as unknown as { user: string }).user\n' }, ['R2 api/src/services/p-r2d.ts']],
]

const g10 = [
  {
    name: 'G10 arquivo e exports só de teste',
    files: {
      [`${api}/p-g10a.ts`]: 'export function arredondar(valor: number): number {\n  return Math.round(valor)\n}\n\nexport function truncar(valor: number): number {\n  return Math.trunc(valor)\n}\n',
      [`${api}/p-g10a.test.ts`]: "import { expect, it } from 'vitest'\nimport { arredondar } from './p-g10a'\nit('arredonda', () => expect(arredondar(2.6)).toBe(3))\n",
    },
    expect: ['G10 api/src/services/p-g10a.ts', 'G10 api/src/services/p-g10a.ts arredondar', 'G10 api/src/services/p-g10a.ts truncar'],
  },
  {
    name: 'G10 export e tipo só de teste em arquivo que a produção usa',
    files: {
      [`${api}/p-g10b.test.ts`]: "import { expect, it } from 'vitest'\nimport { pG10Teste, type PG10Tipo } from './notification-service'\nit('usa', () => {\n  const t: PG10Tipo = { ok: true }\n  expect(pG10Teste()).toBe(1)\n  expect(t.ok).toBe(true)\n})\n",
    },
    edits: { [`${api}/notification-service.ts`]: content => `${content}\nexport function pG10Teste() {\n  return 1\n}\n\nexport type PG10Tipo = { ok: true }\n` },
    expect: ['G10 api/src/services/notification-service.ts pG10Teste', 'G10 api/src/services/notification-service.ts PG10Tipo'],
  },
  {
    name: 'G10 export usado pela produção NÃO é denunciado',
    files: {
      [`${api}/p-g10c.ts`]: 'export function pG10Producao() {\n  return 2\n}\n\nexport type PG10TipoProducao = { ok: true }\n',
      [`${api}/p-g10c.test.ts`]: "import { expect, it } from 'vitest'\nimport { pG10Producao } from './p-g10c'\nit('usa', () => expect(pG10Producao()).toBe(2))\n",
    },
    edits: { 'api/src/main.ts': content => `import { pG10Producao, type PG10TipoProducao } from './services/p-g10c'\n${content}\nconst marcador: PG10TipoProducao = { ok: true }\nlog(String(pG10Producao()) + String(marcador.ok))\n` },
    expect: [],
    absent: ['p-g10c'],
  },
  {
    name: 'G10 dependência nova sem uso, com o nome',
    files: {},
    edits: {
      'api/package.json': content => content.replace('"dependencies": {', '"dependencies": {\n    "left-pad": "1.3.0",'),
      'web/package.json': content => content.replace('"devDependencies": {', '"devDependencies": {\n    "is-even": "1.0.0",'),
    },
    expect: ['G10 api/package.json left-pad', 'G10 web/package.json is-even'],
  },
]

const combined = {
  name: 'rodada com várias regras ao mesmo tempo',
  files: {
    [`${api}/m-g1.ts`]: "export const total: number = 'muitos'\n",
    [`${api}/m-g2.ts`]: 'export function f(x: any) {\n  return x\n}\n',
    [`${api}/m-g3.test.ts`]: "import { expect, it } from 'vitest'\nit('quebra', () => expect(1).toBe(2))\n",
    [`${http}/m-g4.ts`]: "import { prisma } from '../repositories/prisma'\nexport const p = prisma\n",
    [`${api}/m-g5.ts`]: "export const e = process['env'].X\n",
    [`${api}/m-g6.ts`]: "import type { Request } from 'express'\nexport type R = Request\n",
    [`${api}/m-g7.ts`]: "import OpenAI from 'openai/resources'\nexport const o = OpenAI\n",
    [`${web}/m-g8.ts`]: "import type { Role } from '../../api/src/domain/ticket'\nexport type R = Role\n",
    [`${api}/m-g9a.ts`]: "import type { B } from './m-g9b'\nexport type A = { b?: B }\n",
    [`${api}/m-g9b.ts`]: "import type { A } from './m-g9a'\nexport type B = { a?: A }\n",
    [`${api}/m-r1.ts`]: "console.log('x')\n",
    [`${api}/m-r2.ts`]: 'export const u = (req: object) => (req as any).user\n',
  },
  expect: ['G1 api/src/services/m-g1.ts', 'G2 api/src/services/m-g2.ts', 'G3 api/src/services/m-g3.test.ts', 'G4 api/src/http/m-g4.ts', 'G5 api/src/services/m-g5.ts', 'G6 api/src/services/m-g6.ts', 'G7 api/src/services/m-g7.ts', 'G8 web/src/m-g8.ts', 'G9 api/src/services/m-g9a.ts', 'G10 api/src/services/m-g1.ts', 'R1 api/src/services/m-r1.ts', 'R2 api/src/services/m-r2.ts'],
}

function plant(files) {
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    writeFileSync(path.join(root, file), content)
  }
}
function undo(files) {
  for (const file of Object.keys(files)) rmSync(path.join(root, file), { force: true })
}
function edit(edits = {}) {
  const originals = {}
  for (const [file, transform] of Object.entries(edits)) {
    const original = readFileSync(path.join(root, file), 'utf8')
    originals[file] = original
    const changed = transform(original)
    if (changed === original) throw new Error(`edição não aplicada em ${file}`)
    writeFileSync(path.join(root, file), changed)
  }
  return originals
}
function restore(originals) {
  for (const [file, content] of Object.entries(originals)) writeFileSync(path.join(root, file), content)
}
function gates(rules) {
  const result = spawnSync(process.execPath, [path.join(root, 'scripts', 'gates.mjs'), ...rules], { cwd: root, encoding: 'utf8' })
  return { lines: result.stdout.split('\n').filter(Boolean), code: result.status }
}

let failures = 0
const report = (name, ok, detail) => {
  if (!ok) failures++
  console.log(`${ok ? 'PASS' : 'FALHOU'}  ${name}${detail ? `\n        ${detail}` : ''}`)
}
const only = process.argv.slice(2)

for (const [name, rules, files, expected] of cases) {
  if (only.length && !only.some(item => name.startsWith(item))) continue
  plant(files)
  try {
    const { lines, code } = gates(rules)
    const missing = expected.filter(item => !lines.some(line => line === item || line.startsWith(`${item} `)))
    report(name, code !== 0 && !missing.length, missing.length ? `ausente: ${missing.join(', ')}` : lines.filter(line => expected.some(item => line.startsWith(item))).join(' | '))
  } finally {
    undo(files)
  }
}

for (const item of g10) {
  if (only.length && !only.some(prefix => item.name.startsWith(prefix))) continue
  plant(item.files)
  const originals = edit(item.edits)
  try {
    const { lines, code } = gates(['G10'])
    const missing = item.expect.filter(want => !lines.some(line => line === want || line.startsWith(`${want} `)))
    const present = (item.absent || []).filter(text => lines.some(line => line.includes(text)))
    const ok = item.absent?.length ? code === 0 && !present.length : code !== 0 && !missing.length
    report(item.name, ok, [missing.length ? `ausente: ${missing.join(', ')}` : '', present.length ? `denunciado indevidamente: ${present.join(', ')}` : '', ...lines.filter(line => item.expect.some(want => line.startsWith(want)))].filter(Boolean).join(' | '))
  } finally {
    restore(originals)
    undo(item.files)
  }
}

if (!only.length) {
  const mode = spawnSync('git', ['ls-files', '-s', '.githooks/pre-commit'], { cwd: root, encoding: 'utf8' }).stdout
  report('hook versionado com bit executável (100755) no índice', mode.startsWith('100755 '), mode.trim())
  plant(combined.files)
  try {
    const { lines, code } = gates([])
    const rulesSeen = [...new Set(lines.map(line => line.split(' ')[0]))]
    const missing = combined.expect.filter(item => !lines.some(line => line === item || line.startsWith(`${item} `)))
    report(combined.name, code !== 0 && !missing.length, `regras na lista final: ${rulesSeen.join(' ')}${missing.length ? ` | ausente: ${missing.join(', ')}` : ''}`)
    console.log(lines.join('\n'))
  } finally {
    undo(combined.files)
  }
  const after = gates([])
  report('gates voltam a passar depois de desfazer tudo', after.code === 0 && !after.lines.length, after.lines.join(' | '))
}

process.exitCode = failures ? 1 : 0
