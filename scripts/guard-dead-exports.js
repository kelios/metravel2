#!/usr/bin/env node
'use strict'

/**
 * Страж мёртвых экспортов: значение, которое экспортирует модуль приложения, но
 * не читает ни один исходник вне тестов.
 *
 * Metro не выбрасывает неиспользуемые экспорты: модуль, до которого доходит
 * импорт, уезжает в чанк целиком. `guard:unimported-modules` видит только
 * модуль без импортёров; функция, которую вызывает лишь её тест, проходит мимо
 * него и занимает место в общем лимите `total.gzip`.
 *
 * Правило: экспорт жив, если его читает другой исходник (приложение, скрипт,
 * конфигурация) или живой код того же модуля. Тесты и e2e жизнь не дают.
 *
 * Что не проверяется:
 *   - типы и интерфейсы: в бандл они не попадают;
 *   - `app/**`: экспорты маршрутов читает Expo Router;
 *   - `export default`: вторая ссылка на то же значение;
 *   - модули, до которых приложение не доходит (воркеры, печать книг): в
 *     веб-сборку они не попадают;
 *   - `i18n/` и каталоги `OUTSIDE_ROOTS`: они только читают чужие экспорты. Ключи
 *     словарей проверяет `__tests__/i18n/unusedHashedKeys.test.ts`.
 *
 * Пространство имён, ушедшее целиком (`foo(ns)`, загрузчик `() => import()`),
 * полей не называет. У такого модуля экспорт жив, если его имя встречается
 * хотя бы в одном другом исходнике вне тестов.
 *
 * Сброс состояния для тестов (`resetXForTests`, `__resetX`) разрешён по имени:
 * прод-коду такой экспорт не нужен по определению. Остальные исключения — в
 * `scripts/dead-exports-allowlist.json`, каждое с причиной. Запись об удалённом
 * экспорте роняет стража. Запись, экспорт которой снова читают, даёт только
 * подсказку: чужой пакет, вернувший вызов, не должен краснить `main`.
 *
 *   node scripts/guard-dead-exports.js [--json] [корень]
 */

const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const { analyzeGraph } = require('./guard-unimported-modules')

const ALLOWLIST_PATH = 'scripts/dead-exports-allowlist.json'
const TEST_HOOK = /^(?:__(?:re)?set[A-Z]\w*|(?:__)?(?:re)?set[A-Z]\w*ForTests)$/
const ALL = '*'
// Читают модули приложения, но в граф `guard:unimported-modules` не входят.
const OUTSIDE_ROOTS = ['config', 'data', 'metro-stubs', 'plugins', 'tools', 'ui', 'vendor', 'workers']
const SOURCE_FILE = /\.(?:[cm]?js|jsx|tsx?)$/
const TEST_FILE = /(?:^|\/)(?:__tests__|__mocks__|e2e|node_modules)\/|\.(?:test|spec)\.[^/]+$/

const isExported = (node) => Boolean(node.modifiers?.some((item) => item.kind === ts.SyntaxKind.ExportKeyword))
const isDefault = (node) => Boolean(node.modifiers?.some((item) => item.kind === ts.SyntaxKind.DefaultKeyword))
const isAmbient = (node) => Boolean(node.modifiers?.some((item) => item.kind === ts.SyntaxKind.DeclareKeyword))
const textOf = (node) => node.text

function bindingNames(pattern, visit) {
  if (ts.isIdentifier(pattern)) visit(pattern)
  else for (const element of pattern.elements) if (ts.isBindingElement(element)) bindingNames(element.name, visit)
}

/** Обёртки, сквозь которые значение проходит без изменений. */
function outer(node) {
  let current = node
  while (current.parent && (ts.isParenthesizedExpression(current.parent) || ts.isAsExpression(current.parent) || ts.isNonNullExpression(current.parent) || ts.isSatisfiesExpression(current.parent) || ts.isAwaitExpression(current.parent))) current = current.parent
  return current
}

/** Поля, которые читает деструктуризация; остаток `...rest` забирает все. */
function patternFields(pattern) {
  if (!ts.isObjectBindingPattern(pattern)) return [ALL]
  return pattern.elements.map((element) => {
    if (element.dotDotDotToken) return ALL
    const key = element.propertyName ?? element.name
    return ts.isIdentifier(key) || ts.isStringLiteralLike(key) ? key.text : ALL
  })
}

/** Поля пространства имён, связанного с идентификатором `name` внутри `scope`. */
function namespaceFields(scope, name, declaration) {
  const fields = []
  const visit = (node) => {
    if (ts.isIdentifier(node) && node.text === name && node !== declaration) {
      const parent = node.parent
      // Имя свойства (`other.name`, `{ name: … }`) пространство имён не читает.
      const isPropertyName = (ts.isPropertyAccessExpression(parent) && parent.name === node) || (ts.isPropertyAssignment(parent) && parent.name === node) || (ts.isJsxAttribute(parent) && parent.name === node)
      if (!isPropertyName) fields.push(...consumedFields(node))
    }
    ts.forEachChild(node, visit)
  }
  visit(scope)
  return fields
}

/** Какие поля читает выражение, значение которого — пространство имён модуля. */
function consumedFields(node) {
  const value = outer(node)
  const parent = value.parent
  if (ts.isPropertyAccessExpression(parent) && parent.expression === value) {
    if (parent.name.text === 'then' && ts.isCallExpression(parent.parent) && parent.parent.expression === parent) return callbackFields(parent.parent)
    // `import('x').catch(…)` отдаёт дальше тот же модуль: какие поля прочтут, отсюда не видно.
    if (/^(catch|finally)$/.test(parent.name.text) && ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) return [ALL]
    return [parent.name.text]
  }
  if (ts.isQualifiedName(parent) && parent.left === value) return [parent.right.text]
  if (ts.isElementAccessExpression(parent) && parent.expression === value) return ts.isStringLiteralLike(parent.argumentExpression) ? [parent.argumentExpression.text] : [ALL]
  if (ts.isVariableDeclaration(parent) && parent.initializer === value) {
    if (!ts.isIdentifier(parent.name)) return patternFields(parent.name)
    return namespaceFields(value.getSourceFile(), parent.name.text, parent.name)
  }
  if (ts.isExpressionStatement(parent) || ts.isVoidExpression(parent)) return []
  return [ALL]
}

function callbackFields(call) {
  const callback = call.arguments[0]
  if (!callback || !(ts.isArrowFunction(callback) || ts.isFunctionExpression(callback))) return [ALL]
  const parameter = callback.parameters[0]
  if (!parameter) return []
  if (!ts.isIdentifier(parameter.name)) return patternFields(parameter.name)
  return namespaceFields(callback.body, parameter.name.text, null)
}

/**
 * Факты одного исходника: что он экспортирует, на какие имена верхнего уровня
 * опирается каждое объявление и что он читает из других модулей.
 */
function moduleFacts(file, text) {
  const ast = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  const exported = new Map()
  const stars = []
  const uses = []
  const declarations = new Map()
  const rootNames = new Set()
  const words = new Set()
  const paths = new Set()
  const line = (node) => ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1
  const markUsed = (specifier, name) => uses.push({ specifier, name })
  const references = (node, skip) => {
    const names = new Set()
    const visit = (item) => {
      if (ts.isIdentifier(item) && item !== skip) names.add(item.text)
      ts.forEachChild(item, visit)
    }
    visit(node)
    return names
  }
  const declare = (name, node, skip) => {
    const known = declarations.get(name) ?? new Set()
    for (const reference of references(node, skip)) if (reference !== name) known.add(reference)
    declarations.set(name, known)
  }
  const root = (node) => { for (const name of references(node, null)) rootNames.add(name) }

  for (const statement of ast.statements) {
    if (ts.isImportDeclaration(statement)) {
      const specifier = statement.moduleSpecifier.text
      const clause = statement.importClause
      if (clause?.name) markUsed(specifier, 'default')
      const bindings = clause?.namedBindings
      if (bindings && ts.isNamedImports(bindings)) for (const element of bindings.elements) markUsed(specifier, textOf(element.propertyName ?? element.name))
      if (bindings && ts.isNamespaceImport(bindings)) for (const field of namespaceFields(ast, bindings.name.text, bindings.name)) markUsed(specifier, field)
      continue
    }
    if (ts.isExportDeclaration(statement)) {
      const specifier = statement.moduleSpecifier?.text
      if (!statement.exportClause) { stars.push(specifier); continue }
      if (ts.isNamespaceExport(statement.exportClause)) { markUsed(specifier, ALL); continue }
      for (const element of statement.exportClause.elements) {
        const local = textOf(element.propertyName ?? element.name)
        exported.set(textOf(element.name), { line: line(element), local, specifier, type: statement.isTypeOnly || element.isTypeOnly })
      }
      continue
    }
    if (ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) {
      // `typeof VALUE` в типе держит значение: без него исходник не соберётся.
      declare(statement.name.text, statement, statement.name)
      if (isExported(statement) && !exported.has(statement.name.text)) exported.set(statement.name.text, { line: line(statement), local: statement.name.text, type: true })
      continue
    }
    if (isAmbient(statement)) { root(statement); continue }
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) bindingNames(declaration.name, (name) => {
        declare(name.text, declaration, name)
        if (isExported(statement)) exported.set(name.text, { line: line(name), local: name.text })
      })
      continue
    }
    if ((ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement) || ts.isEnumDeclaration(statement)) && statement.name) {
      declare(statement.name.text, statement, statement.name)
      if (isExported(statement)) exported.set(isDefault(statement) ? 'default' : statement.name.text, { line: line(statement.name), local: statement.name.text })
      continue
    }
    if (ts.isExportAssignment(statement)) {
      declare('export default', statement, null)
      exported.set('default', { line: line(statement), local: 'export default' })
      continue
    }
    root(statement)
  }

  const visit = (node) => {
    if (ts.isIdentifier(node)) words.add(node.text)
    if (ts.isStringLiteralLike(node)) { words.add(node.text); paths.add(moduleStem(node.text)) }
    if (ts.isCallExpression(node) && node.arguments.length && ts.isStringLiteralLike(node.arguments[0])) {
      const isImport = node.expression.kind === ts.SyntaxKind.ImportKeyword
      const isRequire = ts.isIdentifier(node.expression) && node.expression.text === 'require'
      if (isImport || isRequire) for (const field of consumedFields(node)) markUsed(node.arguments[0].text, field)
    }
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteralLike(node.argument.literal)) {
      const first = node.qualifier && (ts.isIdentifier(node.qualifier) ? node.qualifier : node.qualifier.getFirstToken())
      // `typeof import('x')` без поля описывает форму модуля и поля не читает.
      if (first && ts.isIdentifier(first)) markUsed(node.argument.literal.text, first.text)
    }
    ts.forEachChild(node, visit)
  }
  visit(ast)
  return { exported, stars, uses, declarations, rootNames, words, paths }
}

/** Имя модуля без расширения и платформы; у `index` — имя каталога. */
function moduleStem(value) {
  const parts = value.split('/')
  const base = (name = '') => name.replace(SOURCE_FILE, '').replace(/\.(?:web|native|ios|android)$/, '')
  const last = base(parts.pop())
  return last === 'index' && parts.length ? parts.pop() : last
}

function outsideFiles(root) {
  const files = []
  const walk = (relative) => {
    for (const item of fs.readdirSync(path.join(root, relative), { withFileTypes: true })) {
      const name = `${relative}/${item.name}`
      if (TEST_FILE.test(item.isDirectory() ? `${name}/` : name)) continue
      if (item.isDirectory()) walk(name)
      else if (item.isFile() && SOURCE_FILE.test(name)) files.push(name)
    }
  }
  for (const dir of OUTSIDE_ROOTS) if (fs.existsSync(path.join(root, dir))) walk(dir)
  return files
}

/** Модули, до которых доходит сборка приложения: маршруты и `entry.js`. */
function applicationModules(graph) {
  const reached = new Set()
  const queue = graph.entries.filter((entry) => entry.kind === 'runtime' && (entry.path.startsWith('app/') || entry.path === 'entry.js')).map((entry) => entry.path)
  while (queue.length) {
    const file = queue.pop()
    if (reached.has(file)) continue
    reached.add(file)
    for (const edge of graph.adjacency.get(file) ?? []) if (edge.kind === 'runtime') queue.push(edge.path)
  }
  return reached
}

/** `dead` — экспорты без чтения, `exported` — все имена: `файл → имена`. */
function collectExports(rootDir) {
  const root = fs.realpathSync(rootDir)
  const graph = analyzeGraph(root)
  const read = (file) => moduleFacts(file, fs.readFileSync(path.join(root, file), 'utf8'))
  const facts = new Map(graph.files.map((file) => [file, read(file)]))
  // Скрипт или воркер часто грузит модуль по строке пути, поэтому здесь связь
  // мягкая: назвал и модуль, и имя экспорта — значит, читает.
  const outside = [...graph.files.filter((file) => file.startsWith('scripts/')).map((file) => facts.get(file)), ...outsideFiles(root).map(read)]
  const mentions = new Map()
  for (const [file, item] of facts) for (const word of item.words) {
    if (!mentions.has(word)) mentions.set(word, new Set())
    mentions.get(word).add(file)
  }
  const application = applicationModules(graph)
  const targets = new Map()
  for (const [file, edges] of graph.adjacency) for (const edge of edges) {
    const key = `${file}\0${edge.specifier}`
    if (!targets.has(key)) targets.set(key, new Set())
    targets.get(key).add(edge.path)
  }
  const resolve = (file, specifier) => targets.get(`${file}\0${specifier}`) ?? []

  // Прочитанные извне имена: `файл → имена`. Реэкспорт передаёт чтение дальше.
  const used = new Map()
  const queue = []
  const mark = (file, name) => {
    if (!used.has(file)) used.set(file, new Set())
    const names = used.get(file)
    if (names.has(name)) return
    names.add(name)
    queue.push([file, name])
  }
  for (const [file, item] of facts) for (const { specifier, name } of item.uses) for (const target of resolve(file, specifier)) mark(target, name)
  while (queue.length) {
    const [file, name] = queue.pop()
    const item = facts.get(file)
    if (!item) continue
    const names = name === ALL ? [...item.exported.keys()] : [name]
    for (const key of names) {
      const entry = item.exported.get(key)
      if (entry?.specifier) for (const target of resolve(file, entry.specifier)) mark(target, entry.local)
    }
    if (name === ALL || !item.exported.has(name)) for (const star of item.stars) for (const target of resolve(file, star)) mark(target, name)
  }

  const dead = []
  for (const file of graph.candidates) {
    if (file.startsWith('app/') || file.endsWith('.d.ts') || !application.has(file)) continue
    const item = facts.get(file)
    const stem = moduleStem(file)
    const readers = outside.filter((other) => other.paths.has(stem))
    const names = new Set(used.get(file))
    for (const name of item.exported.keys()) {
      if (readers.some((other) => other.words.has(name))) names.add(name)
      if (names.has(ALL) && [...(mentions.get(name) ?? [])].some((other) => other !== file)) names.add(name)
    }
    const live = new Set()
    const pending = [...item.rootNames]
    for (const [name, entry] of item.exported) if (!entry.specifier && (names.has(name) || name === 'default')) pending.push(entry.local)
    while (pending.length) {
      const name = pending.pop()
      if (live.has(name)) continue
      live.add(name)
      pending.push(...(item.declarations.get(name) ?? []))
    }
    for (const [name, entry] of item.exported) {
      if (name === 'default' || entry.type || names.has(name)) continue
      if (!entry.specifier && live.has(entry.local)) continue
      dead.push({ path: file, name, line: entry.line, reexport: Boolean(entry.specifier) })
    }
  }
  return {
    dead: dead.sort((a, b) => a.path.localeCompare(b.path) || a.name.localeCompare(b.name)),
    exported: new Map([...facts].map(([file, item]) => [file, new Set(item.exported.keys())])),
  }
}

function readAllowlist(root) {
  const value = JSON.parse(fs.readFileSync(path.join(root, ALLOWLIST_PATH), 'utf8'))
  if (!Array.isArray(value.entries)) throw new Error(`${ALLOWLIST_PATH}: нужен массив entries`)
  for (const entry of value.entries) if (![entry.path, entry.name, entry.reason].every((field) => typeof field === 'string' && field.trim())) throw new Error(`${ALLOWLIST_PATH}: у записи нужны path, name и reason: ${JSON.stringify(entry)}`)
  return value.entries
}

function findings({ dead, exported }, allowlist) {
  const key = (entry) => `${entry.path}#${entry.name}`
  const allowed = new Set(allowlist.map(key))
  const present = new Set(dead.map(key))
  const isMissing = (entry) => !exported.get(entry.path)?.has(entry.name)
  return {
    dead: dead.filter((entry) => !TEST_HOOK.test(entry.name) && !allowed.has(key(entry))),
    stale: allowlist.filter((entry) => isMissing(entry) || TEST_HOOK.test(entry.name)),
    usedAgain: allowlist.filter((entry) => !isMissing(entry) && !TEST_HOOK.test(entry.name) && !present.has(key(entry))),
  }
}

function main(argv) {
  const root = path.resolve(argv.find((arg) => !arg.startsWith('--')) ?? path.join(__dirname, '..'))
  const result = findings(collectExports(root), readAllowlist(root))
  const failed = result.dead.length + result.stale.length > 0
  if (argv.includes('--json')) console.log(JSON.stringify(result, null, 2))
  else {
    for (const entry of result.dead) console.error(`${entry.path}:${entry.line} — экспорт ${entry.name} не читает никто, кроме тестов`)
    for (const entry of result.stale) console.error(`${ALLOWLIST_PATH}: запись ${entry.path}#${entry.name} не нужна, удали её`)
    for (const entry of result.usedAgain) console.log(`${ALLOWLIST_PATH}: ${entry.path}#${entry.name} снова читают, запись можно удалить`)
    if (result.dead.length) console.error('Dead exports: удали экспорт вместе с его тестом. Он уезжает в веб-чанк, хотя прод его не вызывает.')
    if (!failed) console.log('Dead exports: OK')
  }
  return failed ? 1 : 0
}

module.exports = { collectExports, findings, moduleFacts, readAllowlist, ALLOWLIST_PATH }
if (require.main === module) process.exitCode = main(process.argv.slice(2))
