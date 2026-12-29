import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { root } from './common.mjs'

const MAX_AGENTS_LINES = 60
const notVersioned = new Set(['.env', '.balcao/', 'node_modules', 'node_modules/'])
const createdByExamples = /^api\/src\/services\/exemplo-r[12]\.ts$/
const strictBareNames = new Set(['AGENTS.md', 'README.md'])
const problems = []
const fail = message => problems.push(message)
const read = file => readFileSync(path.join(root, file), 'utf8')
const lines = text => text.replace(/\n$/, '').split('\n').length

if (!existsSync(path.join(root, 'AGENTS.md'))) fail('AGENTS.md não existe')
else if (lines(read('AGENTS.md')) > MAX_AGENTS_LINES) fail(`AGENTS.md tem ${lines(read('AGENTS.md'))} linhas (máximo ${MAX_AGENTS_LINES})`)

if (!existsSync(path.join(root, 'CLAUDE.md'))) fail('CLAUDE.md não existe')
else {
  const claude = read('CLAUDE.md')
  if (!claude.includes('AGENTS.md')) fail('CLAUDE.md não aponta para AGENTS.md')
  if (lines(claude) > 10) fail('CLAUDE.md deve ser curto e sem regras próprias (máximo 10 linhas)')
}

const rootScripts = JSON.parse(read('package.json')).scripts
const pathPattern = /^[\w.\-/]+$/
const fileLike = /^[\w-][\w.-]*\.(?:md|mjs|ts|tsx|modelo|sh|json|yml|yaml)$/
const looksLikePath = token => pathPattern.test(token) && !token.startsWith('/') && !token.startsWith('..') && token.split('/').some(part => part && !part.startsWith('.'))

for (const doc of ['AGENTS.md', 'README.md', 'harness/gates.md', 'harness/violacoes/README.md']) {
  if (!existsSync(path.join(root, doc))) {
    fail(`${doc} não existe`)
    continue
  }
  const text = read(doc).replace(/https?:\/\/\S+/g, '')
  const candidates = new Set()
  for (const match of text.matchAll(/`([^`\n]+)`/g)) {
    const token = match[1]
    if (!looksLikePath(token)) continue
    if (token.includes('/') || (strictBareNames.has(doc) && fileLike.test(token))) candidates.add(token)
  }
  for (const match of text.matchAll(/(?<![\w./-])((?:[\w.-]+\/)+[\w.-]+\.(?:md|mjs|ts|tsx|modelo|sh|json|yml))/g)) candidates.add(match[1])
  for (const candidate of candidates) {
    if (notVersioned.has(candidate) || createdByExamples.test(candidate)) continue
    if (!existsSync(path.join(root, candidate))) fail(`${doc}: o caminho citado não existe: ${candidate}`)
  }
  for (const match of text.matchAll(/npm run ([\w:-]+)/g)) {
    if (!rootScripts[match[1]]) fail(`${doc}: npm run ${match[1]} não existe no package.json da raiz`)
  }
}

const readme = existsSync(path.join(root, 'README.md')) ? read('README.md') : ''
for (const heading of ['## Como rodar', '## Contas da seed', '## Gates', '## Decisões']) {
  if (!readme.includes(heading)) fail(`README.md sem a seção "${heading}"`)
}
if (!readme.includes('docs/incidentes.md')) fail('README.md sem link para docs/incidentes.md')

if (problems.length) {
  console.log(problems.join('\n'))
  process.exitCode = 1
} else {
  console.log(`documentação conferida: AGENTS.md com ${lines(read('AGENTS.md'))} linhas, comandos e caminhos existem`)
}
