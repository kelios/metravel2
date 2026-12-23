#!/usr/bin/env node

/**
 * Гейт раскладки групп действий (`docs/DESIGN_SYSTEM.md` → «Группа действий»,
 * `docs/RULES.md` → «Component reuse»).
 *
 * Правило: две и более кнопок-действий с подписью (`ui/Button`), стоящие рядом,
 * раскладывает общий `ui/ButtonGroup` — один ряд, компактный размер, равные доли
 * на телефоне. Собственный контейнер экрана (`View` со своим `flexDirection`,
 * `fullWidth` у каждой кнопки, переключатель `isMobile ? 'column' : 'row'`) давал
 * столбик кнопок во всю ширину на телефоне: аудит 22.12.2026 нашёл 73 таких группы,
 * каждая чинилась бы отдельно и возвращалась на соседнем экране.
 *
 * Нарушение — JSX-родитель, у которого среди ПРЯМЫХ детей (включая ветки
 * `cond && <Button/>`, тернарные и вложенные фрагменты) две и более `<Button>`,
 * а сам родитель — не `ButtonGroup`. Имя, под которым файл импортирует `ui/Button`
 * (`UIButton`), считается той же кнопкой. Ряд инструментов рисует `ToolActionsRow`
 * из данных и сюда не попадает. Вне гейта: кнопки из `.map(…)`, самодельные
 * `Pressable` и кнопки, спрятанные в дочерний компонент.
 * #5345: пары `Pressable` гейт не начинает видеть. `Pressable` — не только действие
 * (карточка, строка, касание карты), а ссылки баннера уже стоят в `ButtonGroup`:
 * рвётся слово, потому что обёртка не передаёт `groupLabel`. Это контракт раскладки
 * и Jest, а не «две кнопки без группы».
 *
 * Долг, который не снят вместе с гейтом, пришпилен поимённо в `BASELINE` с
 * числом групп на файл: новая группа в таком файле, новая группа в чистом файле
 * и запись, у которой групп стало меньше (долг снят молча), роняют гейт.
 * Осознанные исключения — `EXCEPTIONS` с причиной.
 */

const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

const SCAN_DIRS = Object.freeze(['app', 'components', 'screens'])
const SOURCE_EXTENSIONS = new Set(['.tsx', '.jsx'])
const TEST_FILE = /(?:^|\/)(?:__tests__|__mocks__)\//
const TEST_FILE_SUFFIX = /\.(?:test|spec)\.(?:js|jsx|ts|tsx)$/

const BUTTON_TAG = 'Button'
const BUTTON_MODULE = /(?:^@\/components\/ui|^\.{1,2}(?:\/.*)?)\/Button$/
const GROUP_TAGS = new Set(['ButtonGroup'])
const MIN_GROUP_SIZE = 2

/** Осознанные исключения: файл → { groups, reason }. */
const EXCEPTIONS = Object.freeze(require('./lib/button-groups-exceptions.json'))
/** Долг миграции: файл → число групп. Убывает до пустого объекта. */
const BASELINE = Object.freeze(require('./lib/button-groups-baseline.json'))

const tagName = (node) => {
  const tag = ts.isJsxElement(node) ? node.openingElement.tagName : node.tagName
  return tag ? tag.getText() : ''
}

/** Имена кнопки в файле: `Button` и локальное имя импорта `ui/Button`. */
const buttonTagsOf = (sourceFile) => {
  const tags = new Set([BUTTON_TAG])
  for (const statement of sourceFile.statements) {
    if (ts.isImportDeclaration(statement) && BUTTON_MODULE.test(statement.moduleSpecifier.text)
        && statement.importClause?.name) tags.add(statement.importClause.name.text)
  }
  return tags
}

/** Кнопки, которые выражение может отрисовать на месте одного ребёнка. */
const buttonsInExpression = (node, tags) => {
  if (!node) return 0
  if (ts.isParenthesizedExpression(node)) return buttonsInExpression(node.expression, tags)
  if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) return tags.has(tagName(node)) ? 1 : 0
  if (ts.isJsxFragment(node)) return countDirectButtons(node.children, tags)
  if (ts.isConditionalExpression(node)) {
    // Ветки взаимоисключающие: в группе одновременно стоит большая из них.
    return Math.max(buttonsInExpression(node.whenTrue, tags), buttonsInExpression(node.whenFalse, tags))
  }
  if (ts.isBinaryExpression(node)) {
    const kind = node.operatorToken.kind
    if (kind === ts.SyntaxKind.AmpersandAmpersandToken || kind === ts.SyntaxKind.BarBarToken
        || kind === ts.SyntaxKind.QuestionQuestionToken) {
      return Math.max(buttonsInExpression(node.left, tags), buttonsInExpression(node.right, tags))
    }
  }
  return 0
}

function countDirectButtons(children, tags) {
  let count = 0
  for (const child of children) {
    if (ts.isJsxExpression(child)) count += buttonsInExpression(child.expression, tags)
    else count += buttonsInExpression(child, tags)
  }
  return count
}

/** Фрагмент — ребёнок JSX-родителя напрямую или через `cond && (…)`, тернарный, скобки. */
const isInlineFragment = (node) => {
  let parent = node.parent
  while (parent && (ts.isParenthesizedExpression(parent) || ts.isConditionalExpression(parent) || ts.isBinaryExpression(parent))) {
    parent = parent.parent
  }
  if (!parent) return false
  if (ts.isJsxElement(parent) || ts.isJsxFragment(parent)) return true
  return ts.isJsxExpression(parent) && Boolean(parent.parent)
    && (ts.isJsxElement(parent.parent) || ts.isJsxFragment(parent.parent))
}

const collectButtonGroups = (content, filePath = 'source.tsx') => {
  const sourceFile = ts.createSourceFile(filePath, String(content), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const tags = buttonTagsOf(sourceFile)
  const groups = []
  const visit = (node) => {
    if (ts.isJsxElement(node) || ts.isJsxFragment(node)) {
      const isFragment = ts.isJsxFragment(node)
      const name = isFragment ? '' : tagName(node)
      // Фрагмент внутри JSX — не контейнер: его детей считает ближайший JSX-родитель.
      if (!GROUP_TAGS.has(name) && !(isFragment && isInlineFragment(node))) {
        const buttons = countDirectButtons(node.children, tags)
        if (buttons >= MIN_GROUP_SIZE) {
          groups.push({
            line: sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1,
            parent: name || 'Fragment',
            buttons,
          })
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return groups
}

const isScannedFile = (relativePath) =>
  SOURCE_EXTENSIONS.has(path.extname(relativePath).toLowerCase())
  && !TEST_FILE.test(relativePath)
  && !TEST_FILE_SUFFIX.test(relativePath)

const collectSourceFiles = (root) => {
  const files = []
  const walk = (absoluteDir) => {
    if (!fs.existsSync(absoluteDir)) return
    for (const entry of fs.readdirSync(absoluteDir, { withFileTypes: true })) {
      const absolutePath = path.join(absoluteDir, entry.name)
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules') walk(absolutePath)
        continue
      }
      if (!entry.isFile()) continue
      const relativePath = path.relative(root, absolutePath).split(path.sep).join('/')
      if (isScannedFile(relativePath)) files.push(relativePath)
    }
  }
  for (const dir of SCAN_DIRS) walk(path.join(root, dir))
  return files.sort((left, right) => left.localeCompare(right))
}

const scanButtonGroups = (root) => {
  const found = {}
  for (const relativePath of collectSourceFiles(root)) {
    const groups = collectButtonGroups(fs.readFileSync(path.join(root, relativePath), 'utf8'), relativePath)
    if (groups.length > 0) found[relativePath] = groups
  }
  return found
}

const evaluateGuard = (found, { exceptions = EXCEPTIONS, baseline = BASELINE } = {}) => {
  const violations = []
  const allowedFor = (file) => (exceptions[file]?.groups ?? 0) + (baseline[file] ?? 0)

  for (const [file, groups] of Object.entries(found)) {
    const allowed = allowedFor(file)
    if (groups.length > allowed) {
      const lines = groups.map((group) => `${file}:${group.line} — ${group.buttons} × <Button> в <${group.parent}>`)
      violations.push(
        `${file}: групп кнопок без ButtonGroup — ${groups.length}, разрешено ${allowed}.\n    ${lines.join('\n    ')}`,
      )
    }
  }
  for (const file of new Set([...Object.keys(exceptions), ...Object.keys(baseline)])) {
    const actual = found[file]?.length ?? 0
    const allowed = allowedFor(file)
    if (actual < allowed) {
      violations.push(
        `${file}: записано ${allowed} групп, в коде ${actual} — уменьшите или удалите запись в scripts/lib/button-groups-*.json.`,
      )
    }
  }
  for (const [file, entry] of Object.entries(exceptions)) {
    if (!entry || !Number.isInteger(entry.groups) || entry.groups < 1 || !String(entry.reason || '').trim()) {
      violations.push(`${file}: исключению нужны целое groups ≥ 1 и непустая reason.`)
    }
  }
  return violations
}

const main = () => {
  const root = process.cwd()
  const found = scanButtonGroups(root)
  if (process.argv.includes('--list')) {
    for (const [file, groups] of Object.entries(found)) {
      for (const group of groups) console.log(`${file}:${group.line}\t${group.buttons}\t<${group.parent}>`)
    }
    return
  }
  const violations = evaluateGuard(found)
  if (violations.length > 0) {
    console.error('guard:button-groups — соседние кнопки раскладывает ui/ButtonGroup (docs/DESIGN_SYSTEM.md → «Группа действий»):\n')
    for (const violation of violations) console.error(`  ${violation}`)
    console.error('\nОберните кнопки в <ButtonGroup> и снимите fullWidth/собственный столбик; исключение — только с причиной.')
    process.exit(1)
  }
  const debt = Object.values(BASELINE).reduce((sum, count) => sum + count, 0)
  console.log(`guard:button-groups passed (долг миграции: ${debt} групп, исключений: ${Object.keys(EXCEPTIONS).length}).`)
}

if (require.main === module) main()

module.exports = {
  BASELINE,
  EXCEPTIONS,
  collectButtonGroups,
  collectSourceFiles,
  evaluateGuard,
  scanButtonGroups,
}
