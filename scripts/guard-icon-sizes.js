#!/usr/bin/env node

/**
 * Гейт шкалы размеров значков (`docs/DESIGN_SYSTEM.md` → «Размеры значков»,
 * семейство DESIGN-TOKENS-ICON-THEME-DRIFT-001).
 *
 * Правило: размер значка — ступень шкалы из `constants/iconSizes.ts`. До гейта
 * размер задавался числом по месту, и на 1237 значков набралось 25 разных
 * значений: 13 рядом с 14, 15 рядом с 16. Число на шкале разрешено и остаётся
 * числом — обращение к токену в сотнях файлов стоило бы байт бандла, а
 * принуждение даёт сам гейт.
 *
 * Значок — JSX-тег, чьё имя пришло импортом из `@expo/vector-icons` (под любым
 * локальным именем), и обёртки `ICON_WRAPPERS`. Собственные SVG-иллюстрации
 * (`CharacterHeadIcon`, медали) значками шкалы не считаются. Числовой
 * `iconSize={…}` проверяется на любом теге: так размер уезжает в значок через
 * проп.
 *
 * Выражение `size` разбирается до всех возможных значений: литерал, ветки
 * тернарного, `??`/`||`/`&&`, `Platform.select`, константа и значение по
 * умолчанию из того же файла, арифметика над ними. Каждое значение обязано
 * лежать на шкале. Невычислимое (`Math.round(size * 0.16)`, проп без значения
 * по умолчанию) гейт не роняет, но число таких мест печатает — это остаточный
 * обход.
 *
 * Долг пришпилен в `BASELINE` как `файл → { значение: число вхождений }`: счёт
 * по значениям не даёт молча подменить 13 на 15. Рост и устаревшая запись
 * (долг снят, запись осталась) роняют гейт. Осознанные исключения —
 * `EXCEPTIONS` с причиной. Флага `--update` нет намеренно.
 */

const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

const SCAN_DIRS = Object.freeze(['app', 'components', 'screens'])
const SOURCE_EXTENSIONS = new Set(['.tsx', '.jsx'])
const TEST_FILE = /(?:^|\/)(?:__tests__|__mocks__)\//
const TEST_FILE_SUFFIX = /\.(?:test|spec)\.(?:js|jsx|ts|tsx)$/

const SCALE_FILE = 'constants/iconSizes.ts'
const SCALE_TYPES = Object.freeze(['UiIconSize', 'IllustrationIconSize'])
const ICON_MODULE = /^@expo\/vector-icons(?:\/|$)/
/** Обёртки, которые рисуют значок набора и принимают его `size`. */
const ICON_WRAPPERS = Object.freeze(['MapIcon', 'NavigationIcon', 'EditionIcon', 'Icon'])
const SIZE_PROP = 'size'
const PASS_THROUGH_PROP = 'iconSize'
const MAX_DEPTH = 8

/** Осознанные исключения: файл → { sizes: { значение: число }, reason }. */
const EXCEPTIONS = Object.freeze(require('./lib/icon-sizes-exceptions.json'))
/** Долг миграции: файл → { значение: число }. Убывает до пустого объекта. */
const BASELINE = Object.freeze(require('./lib/icon-sizes-baseline.json'))

/** Ступени шкалы — числовые литералы объединений из `constants/iconSizes.ts`. */
const readScale = (root = path.resolve(__dirname, '..')) => {
  const filePath = path.join(root, SCALE_FILE)
  const sourceFile = ts.createSourceFile(filePath, fs.readFileSync(filePath, 'utf8'), ts.ScriptTarget.Latest, true)
  const scale = new Set()
  for (const statement of sourceFile.statements) {
    if (!ts.isTypeAliasDeclaration(statement) || !SCALE_TYPES.includes(statement.name.text)) continue
    const members = ts.isUnionTypeNode(statement.type) ? statement.type.types : [statement.type]
    for (const member of members) {
      if (ts.isLiteralTypeNode(member) && ts.isNumericLiteral(member.literal)) scale.add(Number(member.literal.text))
    }
  }
  if (scale.size === 0) throw new Error(`guard:icon-sizes — в ${SCALE_FILE} не найдены ступени ${SCALE_TYPES.join(', ')}`)
  return scale
}

const tagName = (node) => (node.tagName ? node.tagName.getText() : '')

/** Имена значков в файле: импорты из `@expo/vector-icons` и обёртки. */
const iconTagsOf = (sourceFile) => {
  const tags = new Set(ICON_WRAPPERS)
  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement) || !ICON_MODULE.test(statement.moduleSpecifier.text)) continue
    const clause = statement.importClause
    if (!clause || clause.isTypeOnly) continue
    if (clause.name) tags.add(clause.name.text)
    if (clause.namedBindings && ts.isNamedImports(clause.namedBindings)) {
      for (const element of clause.namedBindings.elements) if (!element.isTypeOnly) tags.add(element.name.text)
    }
  }
  return tags
}

/** Объявления файла: имя → выражения, которыми оно может быть инициализировано. */
const declarationsOf = (sourceFile) => {
  const declarations = new Map()
  const add = (name, initializer, open) => {
    const entry = declarations.get(name) ?? { initializers: [], open: false }
    if (initializer) entry.initializers.push(initializer)
    if (open) entry.open = true
    declarations.set(name, entry)
  }
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      const isConst = Boolean(node.parent.flags & ts.NodeFlags.Const)
      add(node.name.text, node.initializer, !isConst || !node.initializer)
    } else if (ts.isBindingElement(node) && ts.isIdentifier(node.name)) {
      // `{ size = 16 }`: значение по умолчанию известно, переданное снаружи — нет.
      add(node.name.text, node.initializer, true)
    } else if (ts.isParameter(node) && ts.isIdentifier(node.name)) {
      add(node.name.text, node.initializer, true)
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return declarations
}

const UNKNOWN = Object.freeze({ values: [], unknown: true })
const merge = (...parts) => ({
  values: [...new Set(parts.flatMap((part) => part.values))],
  unknown: parts.some((part) => part.unknown),
})

const ARITHMETIC = {
  [ts.SyntaxKind.PlusToken]: (left, right) => left + right,
  [ts.SyntaxKind.MinusToken]: (left, right) => left - right,
  [ts.SyntaxKind.AsteriskToken]: (left, right) => left * right,
  [ts.SyntaxKind.SlashToken]: (left, right) => left / right,
}

/** Все значения, которые может принять выражение размера. */
const resolveSize = (node, declarations, depth = 0) => {
  if (!node || depth > MAX_DEPTH) return UNKNOWN
  const next = (child) => resolveSize(child, declarations, depth + 1)
  if (ts.isNumericLiteral(node)) return { values: [Number(node.text)], unknown: false }
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node)
      || (ts.isSatisfiesExpression && ts.isSatisfiesExpression(node))) return next(node.expression)
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken) {
    const operand = next(node.operand)
    return { values: operand.values.map((value) => -value), unknown: operand.unknown }
  }
  if (ts.isConditionalExpression(node)) return merge(next(node.whenTrue), next(node.whenFalse))
  if (ts.isBinaryExpression(node)) {
    const kind = node.operatorToken.kind
    if (kind === ts.SyntaxKind.QuestionQuestionToken || kind === ts.SyntaxKind.BarBarToken) {
      return merge(next(node.left), next(node.right))
    }
    if (kind === ts.SyntaxKind.AmpersandAmpersandToken) return next(node.right)
    if (ARITHMETIC[kind]) {
      const left = next(node.left)
      const right = next(node.right)
      if (left.unknown || right.unknown) return UNKNOWN
      return {
        values: [...new Set(left.values.flatMap((a) => right.values.map((b) => ARITHMETIC[kind](a, b))))],
        unknown: false,
      }
    }
    return UNKNOWN
  }
  if (ts.isCallExpression(node) && node.expression.getText() === 'Platform.select'
      && node.arguments[0] && ts.isObjectLiteralExpression(node.arguments[0])) {
    const branches = node.arguments[0].properties.map((property) =>
      (ts.isPropertyAssignment(property) ? next(property.initializer) : UNKNOWN))
    return branches.length > 0 ? merge(...branches) : UNKNOWN
  }
  if (ts.isIdentifier(node)) {
    const entry = declarations.get(node.text)
    if (!entry) return UNKNOWN
    return merge({ values: [], unknown: entry.open }, ...entry.initializers.map(next))
  }
  return UNKNOWN
}

const attributeExpression = (attribute) => {
  const { initializer } = attribute
  if (!initializer) return null
  if (ts.isJsxExpression(initializer)) return initializer.expression ?? null
  return null
}

/**
 * Размеры значков файла вне шкалы: `[{ line, value, tag }]`, и число мест, где
 * размер значка вычислить не удалось.
 */
const collectIconSizes = (content, filePath = 'source.tsx', scale = readScale()) => {
  const sourceFile = ts.createSourceFile(filePath, String(content), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const iconTags = iconTagsOf(sourceFile)
  const declarations = declarationsOf(sourceFile)
  const offScale = []
  let unresolved = 0

  const visit = (node) => {
    if (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) {
      const tag = tagName(node)
      const isIcon = iconTags.has(tag)
      for (const attribute of node.attributes.properties) {
        if (!ts.isJsxAttribute(attribute)) continue
        const name = attribute.name.getText()
        const checked = (isIcon && name === SIZE_PROP) || name === PASS_THROUGH_PROP
        if (!checked) continue
        const resolved = resolveSize(attributeExpression(attribute), declarations)
        if (resolved.unknown && resolved.values.length === 0 && isIcon && name === SIZE_PROP) unresolved += 1
        const line = sourceFile.getLineAndCharacterOfPosition(attribute.getStart(sourceFile)).line + 1
        for (const value of resolved.values) {
          if (!scale.has(value)) offScale.push({ line, value, tag })
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return { offScale, unresolved }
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

/** `{ found: файл → [{ line, value, tag }], unresolved }` по всему дереву. */
const scanIconSizes = (root, scale = readScale()) => {
  const found = {}
  let unresolved = 0
  for (const relativePath of collectSourceFiles(root)) {
    const result = collectIconSizes(fs.readFileSync(path.join(root, relativePath), 'utf8'), relativePath, scale)
    if (result.offScale.length > 0) found[relativePath] = result.offScale
    unresolved += result.unresolved
  }
  return { found, unresolved }
}

/** `[{ line, value }]` → `{ значение: число }`. */
const countByValue = (entries = []) => {
  const counts = {}
  for (const { value } of entries) counts[value] = (counts[value] ?? 0) + 1
  return counts
}

const isCountMap = (map) => Boolean(map) && typeof map === 'object' && Object.keys(map).length > 0
  && Object.entries(map).every(([value, count]) => Number.isFinite(Number(value)) && Number.isInteger(count) && count >= 1)

const evaluateGuard = (found, { exceptions = EXCEPTIONS, baseline = BASELINE } = {}) => {
  const violations = []
  const allowedFor = (file, value) => (exceptions[file]?.sizes?.[value] ?? 0) + (baseline[file]?.[value] ?? 0)
  const files = new Set([...Object.keys(found), ...Object.keys(exceptions), ...Object.keys(baseline)])

  for (const file of [...files].sort()) {
    const actual = countByValue(found[file])
    const values = new Set([
      ...Object.keys(actual), ...Object.keys(exceptions[file]?.sizes ?? {}), ...Object.keys(baseline[file] ?? {}),
    ])
    for (const value of [...values].sort((left, right) => Number(left) - Number(right))) {
      const count = actual[value] ?? 0
      const allowed = allowedFor(file, value)
      if (count > allowed) {
        const lines = found[file].filter((entry) => String(entry.value) === value)
          .map((entry) => `${file}:${entry.line} <${entry.tag}>`)
        violations.push(
          `${file}: размер значка ${value} вне шкалы — ${count}, разрешено ${allowed}.\n    ${lines.join('\n    ')}`,
        )
      } else if (count < allowed) {
        violations.push(
          `${file}: записано ${allowed} значков размера ${value}, в коде ${count} — уменьшите или удалите запись в scripts/lib/icon-sizes-*.json.`,
        )
      }
    }
  }
  for (const [file, entry] of Object.entries(exceptions)) {
    if (!entry || !isCountMap(entry.sizes) || !String(entry.reason || '').trim()) {
      violations.push(`${file}: исключению нужны sizes { значение: число ≥ 1 } и непустая reason.`)
    }
  }
  for (const [file, entry] of Object.entries(baseline)) {
    if (!isCountMap(entry)) violations.push(`${file}: запись baseline — { значение: число ≥ 1 }.`)
  }
  return violations
}

const totalOf = (map) => Object.values(map).reduce(
  (sum, entry) => sum + Object.values(entry.sizes ?? entry).reduce((inner, count) => inner + count, 0), 0)

const main = () => {
  const root = process.cwd()
  const scale = readScale(root)
  const { found, unresolved } = scanIconSizes(root, scale)
  if (process.argv.includes('--list')) {
    for (const [file, entries] of Object.entries(found)) {
      for (const entry of entries) console.log(`${file}:${entry.line}\t${entry.value}\t<${entry.tag}>`)
    }
    return
  }
  const violations = evaluateGuard(found)
  if (violations.length > 0) {
    const steps = [...scale].sort((left, right) => left - right).join(', ')
    console.error(`guard:icon-sizes — размер значка берётся со шкалы ${steps} (docs/DESIGN_SYSTEM.md → «Размеры значков»):\n`)
    for (const violation of violations) console.error(`  ${violation}`)
    console.error('\nПоставьте ближайшую ступень шкалы; исключение — только с причиной в scripts/lib/icon-sizes-exceptions.json.')
    process.exit(1)
  }
  console.log(
    `guard:icon-sizes passed (долг миграции: ${totalOf(BASELINE)} значков в ${Object.keys(BASELINE).length} файлах, `
    + `исключений: ${totalOf(EXCEPTIONS)}, размер не вычислен: ${unresolved}).`,
  )
}

if (require.main === module) main()

module.exports = {
  BASELINE,
  EXCEPTIONS,
  collectIconSizes,
  collectSourceFiles,
  countByValue,
  evaluateGuard,
  readScale,
  scanIconSizes,
}
