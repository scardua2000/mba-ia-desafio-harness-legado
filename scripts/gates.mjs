import ts from 'typescript'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { root } from './common.mjs'

const findings = new Set()
const selected = new Set(process.argv.slice(2))
const wants = rule => !selected.size || selected.has(rule)
const norm = file => path.relative(root, file).replaceAll('\\', '/')
const add = (rule, file, detail = '') => { if (wants(rule)) findings.add(`${rule} ${file}${detail ? ` ${detail}` : ''}`) }
function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    if (['node_modules', 'dist', '.balcao', '.axet-code'].includes(entry.name)) return []
    const file = path.join(dir, entry.name)
    return entry.isDirectory() ? walk(file) : /\.(?:ts|tsx|mts)$/.test(entry.name) ? [file] : []
  })
}
const source = [...walk(path.join(root, 'api', 'src')), ...walk(path.join(root, 'web'))]
const unwrap = expression => {
  while (ts.isParenthesizedExpression(expression) || ts.isAsExpression(expression) || ts.isTypeAssertionExpression(expression) || ts.isNonNullExpression(expression)) expression = expression.expression
  return expression
}
const member = expression => {
  expression = unwrap(expression)
  if (ts.isPropertyAccessExpression(expression)) return [unwrap(expression.expression), expression.name.text]
  if (ts.isElementAccessExpression(expression) && expression.argumentExpression && (ts.isStringLiteralLike(expression.argumentExpression) || ts.isNoSubstitutionTemplateLiteral(expression.argumentExpression))) return [unwrap(expression.expression), expression.argumentExpression.text]
  return []
}
const isEnv = (node, web) => {
  const [base, property] = member(node)
  if (property !== 'env' || !base) return false
  return web ? ts.isMetaProperty(base) && base.keywordToken === ts.SyntaxKind.ImportKeyword : ts.isIdentifier(base) && base.text === 'process'
}
const resolve = (file, specifier) => {
  if (!specifier.startsWith('.')) return null
  const resolved = ts.resolveModuleName(specifier, file, { moduleResolution: ts.ModuleResolutionKind.Bundler, allowJs: true }, ts.sys).resolvedModule
  return resolved?.resolvedFileName && path.resolve(resolved.resolvedFileName)
}
const graph = new Map(source.map(file => [path.resolve(file), new Set()]))
for (const file of source) {
  const name = norm(file)
  const ast = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const visit = node => {
    let specifier
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteralLike(node.moduleSpecifier)) specifier = node.moduleSpecifier.text
    if (ts.isCallExpression(node) && node.arguments.length && ts.isStringLiteralLike(node.arguments[0]) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || ts.isIdentifier(node.expression) && node.expression.text === 'require')) specifier = node.arguments[0].text
    if (specifier) {
      const target = resolve(file, specifier)
      const targetName = target ? norm(target) : ''
      if (target && graph.has(target)) graph.get(path.resolve(file)).add(target)
      if (name.startsWith('api/src/http/') && (specifier === '@prisma/client' || specifier.startsWith('@prisma/client/') || targetName.startsWith('api/src/repositories/'))) add('G4', name)
      if (name.startsWith('api/src/services/') && (specifier === 'express' || specifier.startsWith('express/') || specifier === 'multer' || specifier.startsWith('multer/') || targetName.startsWith('api/src/http/'))) add('G6', name)
      if (name.startsWith('api/src/') && !name.startsWith('api/src/integrations/') && (specifier === 'openai' || specifier.startsWith('openai/'))) add('G7', name)
      if (name.startsWith('web/') && targetName.startsWith('api/')) add('G8', name)
    }
    if (ts.isVariableDeclaration(node) && ts.isObjectBindingPattern(node.name) && node.initializer) {
      const base = unwrap(node.initializer)
      const envBinding = node.name.elements.some(element => (element.propertyName || element.name).getText(ast).replace(/['\"]/g, '') === 'env')
      if (envBinding && name.startsWith('api/src/') && !name.startsWith('api/src/config/') && ts.isIdentifier(base) && base.text === 'process') add('G5', name)
      if (envBinding && name.startsWith('web/src/') && !name.startsWith('web/src/config/') && ts.isMetaProperty(base) && base.keywordToken === ts.SyntaxKind.ImportKeyword) add('G5', name)
    }
    if (name.startsWith('api/src/') && !name.startsWith('api/src/config/') && isEnv(node, false)) add('G5', name)
    if (name.startsWith('web/src/') && !name.startsWith('web/src/config/') && isEnv(node, true)) add('G5', name)
    if (name.startsWith('api/src/') && !name.startsWith('api/src/logger/')) {
      const [base, property] = member(node)
      if (base && ts.isIdentifier(base) && base.text === 'console' && property === 'log') add('R1', name)
      if (ts.isVariableDeclaration(node) && ts.isObjectBindingPattern(node.name) && node.initializer && ts.isIdentifier(node.initializer) && node.initializer.text === 'console' && node.name.elements.some(element => (element.propertyName || element.name).getText(ast).replace(/['\"]/g, '') === 'log')) add('R1', name)
    }
    if (name.startsWith('api/src/') && (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node))) {
      const property = ts.isPropertyAccessExpression(node) ? node.name.text : node.argumentExpression && ts.isStringLiteralLike(node.argumentExpression) ? node.argumentExpression.text : undefined
      let base = node.expression
      while (ts.isParenthesizedExpression(base) || ts.isNonNullExpression(base)) base = base.expression
      if (property === 'user' && (ts.isAsExpression(base) || ts.isTypeAssertionExpression(base)) && base.type.kind === ts.SyntaxKind.AnyKeyword) add('R2', name)
    }
    ts.forEachChild(node, visit)
  }
  visit(ast)
  const suppressed = /(?:eslint-disable|@ts-ignore|@ts-expect-error|@ts-nocheck)/.test(ast.text)
  if (suppressed) add('G2', name, 'suppression')
}
let index = 0
const indices = new Map(), low = new Map(), stack = [], active = new Set()
function connect(node) {
  indices.set(node, index); low.set(node, index++)
  stack.push(node); active.add(node)
  for (const next of graph.get(node)) {
    if (!indices.has(next)) { connect(next); low.set(node, Math.min(low.get(node), low.get(next))) }
    else if (active.has(next)) low.set(node, Math.min(low.get(node), indices.get(next)))
  }
  if (low.get(node) === indices.get(node)) {
    const group = []; let item
    do { item = stack.pop(); active.delete(item); group.push(item) } while (item !== node)
    if (group.length > 1 || graph.get(node).has(node)) for (const entry of group) add('G9', norm(entry))
  }
}
for (const file of graph.keys()) if (!indices.has(file)) connect(file)
const exec = (command, args, cwd = root) => spawnSync(process.execPath, [command, ...args], { cwd, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 })
if (wants('G1')) for (const part of ['api', 'web']) {
  const result = exec(path.join(root, 'node_modules/typescript/bin/tsc'), ['--noEmit', '--pretty', 'false', '-p', path.join(root, part, 'tsconfig.json')])
  const matches = [...result.stdout.matchAll(/^(.+?)\(\d+,\d+\): error /gm)]
  for (const match of matches) add('G1', norm(path.resolve(root, match[1])))
  if (result.status !== 0 && !matches.length) add('G1', `${part}/tsconfig.json`)
}
if (wants('G2')) {
  const eslint = path.join(root, 'node_modules/eslint/bin/eslint.js')
  const result = exec(eslint, ['--format', 'json', '--max-warnings', '0', 'api', 'web'])
  try {
    for (const file of JSON.parse(result.stdout)) for (const message of file.messages) add('G2', norm(file.filePath), `${message.line}:${message.column} ${message.ruleId || 'parse-error'}`)
  } catch { add('G2', 'eslint.config.mjs') }
  if (result.status > 1) add('G2', 'eslint.config.mjs')
}
if (wants('G3')) {
  const temporary = mkdtempSync(path.join(os.tmpdir(), 'balcao-gates-'))
  const report = path.join(temporary, 'vitest.json')
  const result = exec(path.join(root, 'api/node_modules/vitest/vitest.mjs'), ['run', '--reporter=json', '--outputFile', report], path.join(root, 'api'))
  try {
    const output = JSON.parse(readFileSync(report, 'utf8'))
    for (const file of output.testResults || []) if (file.status !== 'passed') add('G3', norm(file.name))
    if (result.status !== 0 && !output.numFailedTestSuites && !output.numFailedTests) add('G3', 'api/vitest.config.mts')
  } catch { if (result.status !== 0) add('G3', 'api/vitest.config.mts') }
  finally { rmSync(temporary, { recursive: true, force: true }) }
}
if (wants('G10')) for (const part of ['api', 'web']) {
  const result = exec(path.join(root, 'node_modules/knip/bin/knip.js'), ['--reporter', 'json', '--no-progress', '--config', path.join(root, `knip.${part}.json`)], path.join(root, part))
  try {
    const output = JSON.parse(result.stdout)
    for (const file of output.files || []) add('G10', `${part}/${file.replaceAll('\\', '/')}`)
    for (const issue of output.issues || []) for (const [kind, entries] of Object.entries(issue)) {
      if (kind === 'file') continue
      if (Array.isArray(entries)) for (const entry of entries) add('G10', `${part}/${issue.file.replaceAll('\\', '/')}`, `${kind} ${entry.name}`)
    }
  } catch { add('G10', `${part}/package.json`, 'knip-failed') }
}
console.log([...findings].sort().join('\n'))
process.exitCode = findings.size ? 1 : 0
