import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ensureDependencies, root } from './common.mjs'

ensureDependencies('stderr')
const ts = (await import('typescript')).default

const findings = new Set()
const selected = new Set(process.argv.slice(2))
const wants = (...rules) => !selected.size || rules.some(rule => selected.has(rule))
const norm = file => path.relative(root, file).replaceAll('\\', '/')
const add = (rule, file, detail = '') => {
  if (wants(rule)) findings.add(`${rule} ${file}${detail ? ` ${detail}` : ''}`)
}

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    if (entry.name === 'node_modules') return []
    const file = path.join(dir, entry.name)
    if (entry.isDirectory()) return walk(file)
    return /\.(?:ts|tsx|mts|cts)$/.test(entry.name) ? [file] : []
  })
}

function exec(script, args, cwd = root) {
  return new Promise(resolve => {
    const child = spawn(process.execPath, [script, ...args], { cwd, windowsHide: true })
    let out = ''
    let err = ''
    child.stdout.on('data', chunk => { out += chunk })
    child.stderr.on('data', chunk => { err += chunk })
    child.on('error', error => resolve({ code: 1, out, err: String(error) }))
    child.on('close', code => resolve({ code, out, err }))
  })
}

const tool = name => path.join(root, 'node_modules', name)

const astRules = ['G4', 'G5', 'G6', 'G7', 'G8', 'G9', 'R1', 'R2']
const analysis = () => {
  const apiSources = walk(path.join(root, 'api', 'src'))
  const webSources = walk(path.join(root, 'web'))
  const sources = [...apiSources, ...webSources]
  const graph = new Map(sources.map(file => [path.resolve(file), new Set()]))
  const exportsByFile = new Map()

  const unwrap = node => {
    while (ts.isParenthesizedExpression(node) || ts.isNonNullExpression(node)) node = node.expression
    return node
  }
  const literalText = node => (node && (ts.isStringLiteralLike(node)) ? node.text : undefined)
  const under = (name, folder) => name === folder || name.startsWith(`${folder}/`)

  for (const file of sources) {
    const name = norm(file)
    const inApiSrc = under(name, 'api/src')
    const inWebSrc = under(name, 'web/src')
    const ast = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, /\.tsx$/.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.TS)

    const checkSpecifier = specifier => {
      const relative = specifier.startsWith('.')
      const absolute = relative ? path.resolve(path.dirname(file), specifier) : ''
      const target = relative ? norm(absolute) : ''
      if (relative) {
        const resolved = ts.resolveModuleName(specifier, file, { moduleResolution: ts.ModuleResolutionKind.Bundler, allowJs: false }, ts.sys).resolvedModule
        const real = resolved && path.resolve(resolved.resolvedFileName)
        if (real && graph.has(real)) graph.get(path.resolve(file)).add(real)
      }
      const isPackage = (...names) => names.some(item => specifier === item || specifier.startsWith(`${item}/`))
      if (under(name, 'api/src/http') && (isPackage('@prisma/client', '.prisma/client') || under(target, 'api/src/repositories'))) add('G4', name)
      if (under(name, 'api/src/services') && (isPackage('express', 'multer', '@types/express', '@types/multer') || under(target, 'api/src/http'))) add('G6', name)
      if (!under(name, 'api/src/integrations') && isPackage('openai')) add('G7', name)
      if (under(name, 'web') && under(target, 'api')) add('G8', name)
      if (inApiSrc && !under(name, 'api/src/config') && isPackage('process', 'node:process')) add('G5', name)
    }

    const referencesProcess = node => {
      if (!ts.isIdentifier(node) || node.text !== 'process') return false
      const parent = node.parent
      if (ts.isPropertyAccessExpression(parent) && parent.name === node) return false
      if (ts.isPropertyAssignment(parent) && parent.name === node) return false
      if (ts.isTypeQueryNode(parent) || ts.isImportSpecifier(parent) || ts.isImportClause(parent)) return false
      if (ts.isVariableDeclaration(parent) && parent.name === node) return false
      if (ts.isParameter(parent) && parent.name === node) return false
      if (ts.isPropertyAccessExpression(parent) && parent.expression === node) return parent.name.text === 'env'
      if (ts.isElementAccessExpression(parent) && parent.expression === node) return literalText(parent.argumentExpression) !== undefined ? parent.argumentExpression.text === 'env' : true
      return true
    }
    const isGlobalProcess = node => ts.isPropertyAccessExpression(node) && node.name.text === 'process' && ts.isIdentifier(node.expression) && ['globalThis', 'global', 'window', 'self'].includes(node.expression.text)
    const referencesImportMetaEnv = node => {
      if (!(ts.isMetaProperty(node) && node.keywordToken === ts.SyntaxKind.ImportKeyword)) return false
      const parent = node.parent
      if (ts.isPropertyAccessExpression(parent) && parent.expression === node) return parent.name.text === 'env'
      if (ts.isElementAccessExpression(parent) && parent.expression === node) return literalText(parent.argumentExpression) !== undefined ? parent.argumentExpression.text === 'env' : true
      return true
    }
    const referencesConsoleLog = node => {
      if (!ts.isIdentifier(node) || node.text !== 'console') return false
      const parent = node.parent
      if (ts.isPropertyAccessExpression(parent) && parent.name === node) return false
      if (ts.isTypeQueryNode(parent) || ts.isVariableDeclaration(parent) && parent.name === node || ts.isParameter(parent) && parent.name === node) return false
      if (ts.isPropertyAccessExpression(parent) && parent.expression === node) return parent.name.text === 'log'
      if (ts.isElementAccessExpression(parent) && parent.expression === node) return literalText(parent.argumentExpression) !== undefined ? parent.argumentExpression.text === 'log' : true
      return true
    }

    const visit = node => {
      if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) {
        const specifier = literalText(node.moduleSpecifier)
        if (specifier !== undefined) checkSpecifier(specifier)
      }
      if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
        const specifier = literalText(node.moduleReference.expression)
        if (specifier !== undefined) checkSpecifier(specifier)
      }
      if (ts.isCallExpression(node) && node.arguments.length) {
        const callee = node.expression
        const isRequire = ts.isIdentifier(callee) && callee.text === 'require'
        const isRequireResolve = ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) && callee.expression.text === 'require' && callee.name.text === 'resolve'
        if (callee.kind === ts.SyntaxKind.ImportKeyword || isRequire || isRequireResolve) {
          const specifier = literalText(node.arguments[0])
          if (specifier !== undefined) checkSpecifier(specifier)
        }
      }
      if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
        const specifier = literalText(node.argument.literal)
        if (specifier !== undefined) checkSpecifier(specifier)
      }
      if (inApiSrc && !under(name, 'api/src/config') && (referencesProcess(node) || isGlobalProcess(node))) add('G5', name)
      if (inWebSrc && !under(name, 'web/src/config') && referencesImportMetaEnv(node)) add('G5', name)
      if (inApiSrc && !under(name, 'api/src/logger') && referencesConsoleLog(node)) add('R1', name)
      if (inApiSrc && (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node))) {
        const key = ts.isPropertyAccessExpression(node) ? node.name.text : literalText(node.argumentExpression)
        const base = unwrap(node.expression)
        if (key === 'user' && (ts.isAsExpression(base) || ts.isTypeAssertionExpression(base) || ts.isSatisfiesExpression(base))) add('R2', name)
      }
      ts.forEachChild(node, visit)
    }
    visit(ast)

    const names = []
    for (const statement of ast.statements) {
      const exported = ts.canHaveModifiers(statement) && ts.getModifiers(statement)?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword)
      const isDefault = ts.canHaveModifiers(statement) && ts.getModifiers(statement)?.some(modifier => modifier.kind === ts.SyntaxKind.DefaultKeyword)
      if (exported && isDefault) {
        names.push('default')
      } else if (exported && ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) if (ts.isIdentifier(declaration.name)) names.push(declaration.name.text)
      } else if (exported && statement.name && ts.isIdentifier(statement.name)) {
        names.push(statement.name.text)
      }
      if (ts.isExportDeclaration(statement) && statement.exportClause && ts.isNamedExports(statement.exportClause)) for (const element of statement.exportClause.elements) names.push(element.name.text)
      if (ts.isExportAssignment(statement)) names.push('default')
    }
    exportsByFile.set(name, names)
  }

  let counter = 0
  const index = new Map()
  const low = new Map()
  const stack = []
  const onStack = new Set()
  const connect = node => {
    index.set(node, counter)
    low.set(node, counter++)
    stack.push(node)
    onStack.add(node)
    for (const next of graph.get(node)) {
      if (!index.has(next)) {
        connect(next)
        low.set(node, Math.min(low.get(node), low.get(next)))
      } else if (onStack.has(next)) low.set(node, Math.min(low.get(node), index.get(next)))
    }
    if (low.get(node) === index.get(node)) {
      const group = []
      let item
      do {
        item = stack.pop()
        onStack.delete(item)
        group.push(item)
      } while (item !== node)
      if (group.length > 1 || graph.get(node).has(node)) for (const entry of group) add('G9', norm(entry))
    }
  }
  for (const file of graph.keys()) if (!index.has(file)) connect(file)
  return exportsByFile
}

const suppression = /(?:eslint-disable|@ts-ignore|@ts-expect-error|@ts-nocheck)/
function scanSuppressions() {
  for (const file of [...walk(path.join(root, 'api', 'src')), ...walk(path.join(root, 'web', 'src'))]) {
    if (suppression.test(readFileSync(file, 'utf8'))) add('G2', norm(file), 'comentário de supressão')
  }
}

async function typeCheck(part) {
  const result = await exec(path.join(tool('typescript'), 'bin', 'tsc'), ['--noEmit', '--pretty', 'false', '-p', path.join(part, 'tsconfig.json')])
  const matches = [...result.out.matchAll(/^(.+?)\(\d+,\d+\): error /gm)]
  for (const match of matches) add('G1', norm(path.resolve(root, match[1])))
  if (result.code !== 0 && !matches.length) add('G1', `${part}/tsconfig.json`)
}

const lintTargets = ['api/src', 'api/prisma', 'api/test', 'api/vitest.config.mts', 'api/vitest.integration.config.mts', 'web/src', 'web/vite.config.ts']

async function lint() {
  const result = await exec(path.join(tool('eslint'), 'bin', 'eslint.js'), ['--format', 'json', '--max-warnings', '0', ...lintTargets])
  try {
    for (const file of JSON.parse(result.out)) {
      for (const message of file.messages) add('G2', norm(file.filePath), `${message.line}:${message.column} ${message.ruleId || 'parse-error'}`)
    }
  } catch {
    add('G2', 'eslint.config.mjs')
    return
  }
  if (result.code > 1) add('G2', 'eslint.config.mjs')
}

async function unitTests() {
  const temporary = mkdtempSync(path.join(os.tmpdir(), 'balcao-gates-'))
  const report = path.join(temporary, 'vitest.json')
  try {
    const result = await exec(path.join(root, 'api', 'node_modules', 'vitest', 'vitest.mjs'), ['run', '--reporter=json', '--outputFile', report], path.join(root, 'api'))
    try {
      const output = JSON.parse(readFileSync(report, 'utf8'))
      for (const file of output.testResults || []) if (file.status !== 'passed') add('G3', norm(file.name))
      if (result.code !== 0 && !output.numFailedTestSuites && !output.numFailedTests) add('G3', 'api/vitest.config.mts')
    } catch {
      if (result.code !== 0) add('G3', 'api/vitest.config.mts')
    }
  } finally {
    rmSync(temporary, { recursive: true, force: true })
  }
}

const knipBin = path.join(root, 'node_modules', 'knip', 'bin', 'knip.js')
async function knip(part, production) {
  const args = ['--reporter', 'json', '--no-progress', '--config', path.join(root, `knip.${part}.json`)]
  if (production) args.push('--production')
  const result = await exec(knipBin, args, path.join(root, part))
  try {
    return JSON.parse(result.out)
  } catch {
    add('G10', `${part}/package.json`, 'knip-falhou')
    return { files: [], issues: [] }
  }
}

async function deadCode(part) {
  const [full, production] = await Promise.all([knip(part, false), knip(part, true)])
  const files = new Set(full.files.map(file => `${part}/${file.replaceAll('\\', '/')}`))
  const productionFiles = new Set(production.files.map(file => `${part}/${file.replaceAll('\\', '/')}`))
  for (const file of files) add('G10', file)
  for (const file of productionFiles) add('G10', file)
  for (const issue of full.issues) {
    const file = `${part}/${issue.file.replaceAll('\\', '/')}`
    for (const kind of ['dependencies', 'devDependencies', 'optionalPeerDependencies', 'exports', 'types']) {
      for (const entry of issue[kind] || []) add('G10', file, entry.name)
    }
  }
  for (const issue of production.issues) {
    const file = `${part}/${issue.file.replaceAll('\\', '/')}`
    for (const kind of ['exports', 'types']) for (const entry of issue[kind] || []) add('G10', file, entry.name)
  }
  return { files, productionFiles }
}

const exportsByFile = wants(...astRules, 'G10') ? analysis() : new Map()

const tasks = []
if (wants('G1')) tasks.push(typeCheck('api'), typeCheck('web'))
if (wants('G2')) { scanSuppressions(); tasks.push(lint()) }
if (wants('G3')) tasks.push(unitTests())
if (wants('G10')) {
  tasks.push(deadCode('api').then(({ files, productionFiles }) => {
    for (const file of productionFiles) if (!files.has(file)) for (const name of exportsByFile.get(file) || []) add('G10', file, name)
  }), deadCode('web'))
}
await Promise.all(tasks)

console.log([...findings].sort().join('\n'))
process.exitCode = findings.size ? 1 : 0
