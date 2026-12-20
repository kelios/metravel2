#!/usr/bin/env node

/**
 * Гейт контракта цвета текста (`docs/DESIGN_SYSTEM.md` → «primary / primaryText»,
 * #4372): `primary` — заливка, а не цвет текста. Светлый `primary` #7a9d8f даёт на
 * фоне страницы 2,88:1, сезонный — 3,52:1 при норме AA 4,5:1; текст и ссылки берут
 * `primaryText`. Контракт ввёл #666 и заменил сотни мест, но гварда не было, и за
 * полгода `color: colors.primary` вернулся в тексты квестов, карты и тостов.
 *
 * Нарушение — `primary` как значение свойства `color`:
 * - объектный или инлайн-стиль: `color: colors.primary`, `color: c ? colors.primary : x`,
 *   `color: colors.success ?? colors.primary` (любая ветка выражения);
 * - CSS в строке: `color:var(--color-primary)` и `color: ${colors.primary}`;
 * - CSS-переменная значением свойства: `color: 'var(--color-primary)'` в объекте
 *   `style` (так красились ссылки «Рядом можно посмотреть» в статье, 3,52:1).
 * `border-color`, `backgroundColor` и проп иконки `color={…}` не считаются: это не текст.
 *
 * Baseline нет: долг закрыт вместе с гвардом. Исключения — только цвет линии на
 * карте (не текст); у каждого — число чтений и причина. Лишнее чтение в
 * исключённом файле и исключение без чтений — тоже отказ.
 */

const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

const SCAN_DIRS = Object.freeze(['app', 'components', 'hooks', 'screens', 'utils'])
const SOURCE_EXTENSIONS = new Set(['.js', '.jsx', '.ts', '.tsx'])
const TEST_FILE = /(?:^|\/)(?:__tests__|__mocks__)\//
const TEST_FILE_SUFFIX = /\.(?:test|spec)\.(?:js|jsx|ts|tsx)$/

const EXEMPTIONS = Object.freeze({
  'components/MapPage/Map/MapWebCanvas.tsx': { reads: 2, reason: 'цвет линии маршрута Leaflet (`pathOptions`, токен и его запасной), не текст' },
  'components/UserPoints/useUserPointsMapWebController.ts': { reads: 1, reason: 'цвет линии точек на карте (`polylinePathOptions`), не текст' },
  'utils/mapSnapshot/leafletSnapshot.ts': { reads: 1, reason: 'цвет линии маршрута в снимке карты (`L.polyline`), не текст' },
})

const CSS_VAR_PRIMARY = /(?<![-\w])color\s*:\s*var\(\s*--color-primary\s*[,)]/g
const CSS_COLOR_BEFORE_INTERPOLATION = /(?<![-\w])color\s*:\s*$/
const CSS_VAR_PRIMARY_VALUE = /^\s*var\(\s*--color-primary\s*[,)]/

const getScriptKind = (filePath) => {
  switch (path.extname(filePath).toLowerCase()) {
    case '.js': return ts.ScriptKind.JS
    case '.jsx': return ts.ScriptKind.JSX
    case '.tsx': return ts.ScriptKind.TSX
    default: return ts.ScriptKind.TS
  }
}

const propertyName = (name) =>
  name && (ts.isIdentifier(name) || ts.isStringLiteral(name)) ? name.text : null

const isPrimaryRead = (node) =>
  (ts.isPropertyAccessExpression(node) && node.name.text === 'primary') ||
  (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression) && node.argumentExpression.text === 'primary')

/** Чтения `primary`, которые могут стать значением: ветки, `??`/`||`/`&&`, скобки, `as`. */
const valuePrimaryReads = (node) => {
  if (!node) return []
  if (isPrimaryRead(node)) return [node]
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node)
      || (ts.isSatisfiesExpression && ts.isSatisfiesExpression(node))) return valuePrimaryReads(node.expression)
  if (ts.isConditionalExpression(node)) return [...valuePrimaryReads(node.whenTrue), ...valuePrimaryReads(node.whenFalse)]
  if (ts.isBinaryExpression(node)) {
    const kind = node.operatorToken.kind
    if (kind === ts.SyntaxKind.QuestionQuestionToken || kind === ts.SyntaxKind.BarBarToken || kind === ts.SyntaxKind.AmpersandAmpersandToken) {
      return [...valuePrimaryReads(node.left), ...valuePrimaryReads(node.right)]
    }
  }
  return []
}

/** Строковые значения `var(--color-primary…)` в тех же позициях, что и чтения `primary`. */
const valuePrimaryCssVars = (node) => {
  if (!node) return []
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return CSS_VAR_PRIMARY_VALUE.test(node.text) ? [node] : []
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node)
      || (ts.isSatisfiesExpression && ts.isSatisfiesExpression(node))) return valuePrimaryCssVars(node.expression)
  if (ts.isConditionalExpression(node)) return [...valuePrimaryCssVars(node.whenTrue), ...valuePrimaryCssVars(node.whenFalse)]
  if (ts.isBinaryExpression(node)) {
    const kind = node.operatorToken.kind
    if (kind === ts.SyntaxKind.QuestionQuestionToken || kind === ts.SyntaxKind.BarBarToken || kind === ts.SyntaxKind.AmpersandAmpersandToken) {
      return [...valuePrimaryCssVars(node.left), ...valuePrimaryCssVars(node.right)]
    }
  }
  return []
}

const lineOf = (sourceFile, node) => sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1

const collectPrimaryTextColors = (content, filePath = 'source.tsx') => {
  const sourceFile = ts.createSourceFile(filePath, String(content), ts.ScriptTarget.Latest, true, getScriptKind(filePath))
  const reads = []
  const push = (node, kind) => reads.push({ line: lineOf(sourceFile, node), kind })
  const scanCssText = (node, text) => {
    const count = (text.match(CSS_VAR_PRIMARY) || []).length
    for (let index = 0; index < count; index += 1) push(node, 'css-var')
  }

  const visit = (node) => {
    if (ts.isPropertyAssignment(node) && propertyName(node.name) === 'color') {
      for (const read of valuePrimaryReads(node.initializer)) push(read, 'style')
      for (const read of valuePrimaryCssVars(node.initializer)) push(read, 'style-css-var')
    } else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      scanCssText(node, node.text)
    } else if (ts.isTemplateExpression(node)) {
      let before = node.head.text
      scanCssText(node.head, before)
      for (const span of node.templateSpans) {
        if (CSS_COLOR_BEFORE_INTERPOLATION.test(before)) {
          for (const read of valuePrimaryReads(span.expression)) push(read, 'css-interpolation')
        }
        scanCssText(span.literal, span.literal.text)
        before = span.literal.text
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return reads
}

const isScannedFile = (relativePath) =>
  SOURCE_EXTENSIONS.has(path.extname(relativePath).toLowerCase()) &&
  !TEST_FILE.test(relativePath) &&
  !TEST_FILE_SUFFIX.test(relativePath)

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

const scanPrimaryTextColors = (root, exemptions = EXEMPTIONS) => {
  const violations = []
  const exemptReads = {}
  for (const relativePath of collectSourceFiles(root)) {
    const reads = collectPrimaryTextColors(fs.readFileSync(path.join(root, relativePath), 'utf8'), relativePath)
    if (!reads.length) continue
    const exemption = exemptions[relativePath]
    if (exemption && reads.length === exemption.reads) {
      exemptReads[relativePath] = reads.length
      continue
    }
    violations.push({ file: relativePath, reads, allowed: exemption?.reads ?? 0 })
  }
  const stale = Object.keys(exemptions).filter((file) => !(file in exemptReads) && !violations.some((entry) => entry.file === file))
  return { violations, stale, exemptReads }
}

const parseArgs = (argv) => {
  const args = { root: process.cwd() }
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--root' && argv[index + 1]) {
      args.root = path.resolve(argv[index + 1])
      index += 1
    }
  }
  return args
}

const run = (args = parseArgs([])) => {
  const { violations, stale, exemptReads } = scanPrimaryTextColors(args.root)
  if (!violations.length && !stale.length) {
    process.stdout.write(`Primary-text-color guard passed. exempt: ${Object.keys(exemptReads).length} map-line file(s).\n`)
    return 0
  }
  for (const { file, reads, allowed } of violations) {
    process.stderr.write(`- ${file} reads=${reads.length} allowed=${allowed}\n`)
    for (const read of reads) process.stderr.write(`    ${file}:${read.line} primary as text color (${read.kind}) -> primaryText\n`)
  }
  for (const file of stale) process.stderr.write(`- ${file}: exemption without a primary read — remove it from EXEMPTIONS\n`)
  process.stderr.write(
    'Text and links use `primaryText` (CSS `var(--color-primaryText)`): `primary` is a fill and stays below AA as text\n' +
    '(docs/DESIGN_SYSTEM.md, «primary / primaryText»). Icons use `primaryDark`. Do not add an exemption for text.\n',
  )
  return 1
}

if (require.main === module) {
  try {
    process.exitCode = run(parseArgs(process.argv.slice(2)))
  } catch (error) {
    process.stderr.write(`Primary-text-color guard failed: ${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  }
}

module.exports = {
  EXEMPTIONS,
  SCAN_DIRS,
  collectPrimaryTextColors,
  collectSourceFiles,
  isScannedFile,
  parseArgs,
  run,
  scanPrimaryTextColors,
}
