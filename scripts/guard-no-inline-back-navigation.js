const fs = require('fs')
const path = require('path')
const ts = require('typescript')

/**
 * Единая точка навигации «назад» — `utils/backNavigation.ts` (#1725): истории
 * переходов → `back()`, иначе запасной экран. Рукописные копии идиомы
 * `canGoBack() ? back() : replace(...)` расходились между экранами (#573) и
 * заводились снова после каждой миграции (#1727), поэтому гард запрещает сам
 * вызов `canGoBack()` вне chokepoint: без него копию не написать.
 */
const OUTPUT_CONTRACT_VERSION = 1
const ALLOWED_FILES = new Set([
  // Единственная реализация идиомы.
  'utils/backNavigation.ts',
  // Аппаратная кнопка Android: свой механизм без replace-fallback (#1727, «явно не входит»).
  'hooks/useAndroidBackHandler.ts',
])
// Экранные подписки живут только в useFocusEffect общего хука (#5508).
// Исключения — не экраны. Обе подписки снимаются при закрытии оверлея.
const HARDWARE_BACK_OWNERS = new Set([
  'hooks/useAndroidBackHandler.ts',
  'components/onboarding/OnboardingScreen.native.tsx', // OnboardingSession над навигатором
  'components/ui/MenuOverlay.native.tsx', // NativeMenuContent в Portal вне фокуса вкладки
])
const IGNORED_DIRS = new Set([
  '.git',
  '.expo',
  '.prod-build-tmp',
  '.tmp',
  '.tmp-article',
  '.chk-web',
  '.chk-android',
  '.codex-temp',
  '.claude',
  'node_modules',
  'dist',
  'dist-stub',
  'dist-dev-diag',
  'dist-web-analyze',
  'dist-web-analyze-sm',
  'web-build',
  'coverage',
  'test-results',
  'playwright-report',
  '__tests__',
  'e2e',
])
const SOURCE_EXTENSIONS = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs'])
const CAN_GO_BACK_REGEX = /\bcanGoBack\s*\(\s*\)/g
// Строка целиком — комментарий: упоминание идиомы в докстринге не нарушение.
const COMMENT_LINE_REGEX = /^\s*(\/\/|\/\*|\*)/

const normalizePath = (value) => String(value || '').replace(/\\/g, '/')

const parseArgs = (argv) => ({
  output: argv.includes('--json') ? 'json' : 'text',
})

const shouldIgnoreByDir = (relativePath) => {
  const parts = normalizePath(relativePath).split('/')
  return parts.some((part) => IGNORED_DIRS.has(part) || part.startsWith('dist-'))
}

const shouldScanFile = (relativePath) => {
  if (!relativePath) return false
  if (shouldIgnoreByDir(relativePath)) return false
  return SOURCE_EXTENSIONS.has(path.extname(relativePath))
}

const collectSourceFiles = (rootDir) => {
  const files = []

  const walk = (dirPath) => {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true })
    for (const entry of entries) {
      const absolute = path.join(dirPath, entry.name)
      const relative = normalizePath(path.relative(rootDir, absolute))
      if (!relative || relative === '.') continue

      if (entry.isDirectory()) {
        if (shouldIgnoreByDir(relative)) continue
        walk(absolute)
        continue
      }

      if (!entry.isFile()) continue
      if (!shouldScanFile(relative)) continue
      files.push(relative)
    }
  }

  walk(rootDir)
  return files
}

const propertyName = (node) => {
  if (ts.isPropertyAccessExpression(node)) return node.name.text
  if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)) {
    return node.argumentExpression.text
  }
}

// Разбираем только кандидатов. AST отличает вызовы от комментариев и строк,
// в том числе при переносе строки и переименовании импорта.
const hardwareBackViolations = (file, content) => {
  const violations = []
  if (HARDWARE_BACK_OWNERS.has(file) || !content.includes('BackHandler') || !content.includes('addEventListener')) {
    return violations
  }
  const tree = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true)
  const owners = new Set(['BackHandler'])
  for (const statement of tree.statements) {
    if (!ts.isImportDeclaration(statement) || statement.moduleSpecifier.text !== 'react-native') continue
    const bindings = statement.importClause?.namedBindings
    if (!bindings || !ts.isNamedImports(bindings)) continue
    for (const binding of bindings.elements) {
      if (binding.propertyName?.text === 'BackHandler') owners.add(binding.name.text)
    }
  }

  const visit = (node) => {
    if (ts.isCallExpression(node) && propertyName(node.expression) === 'addEventListener') {
      const owner = node.expression.expression
      if ((ts.isIdentifier(owner) && owners.has(owner.text)) || propertyName(owner) === 'BackHandler') {
        const { line } = tree.getLineAndCharacterOfPosition(node.getStart(tree))
        violations.push({ file, line: line + 1, snippet: node.expression.getText(tree) })
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(tree)
  return violations
}

const findViolationsInSource = ({ filePath, content }) => {
  const normalizedPath = normalizePath(filePath)
  const source = String(content || '')
  const violations = hardwareBackViolations(normalizedPath, source)
  if (ALLOWED_FILES.has(normalizedPath)) return violations

  const lines = source.split('\n')
  lines.forEach((line, idx) => {
    if (COMMENT_LINE_REGEX.test(line)) return
    if (CAN_GO_BACK_REGEX.test(line)) {
      violations.push({
        file: normalizedPath,
        line: idx + 1,
        snippet: line.trim(),
      })
    }
    CAN_GO_BACK_REGEX.lastIndex = 0
  })
  return violations
}

const evaluateGuard = ({ sources = [] } = {}) => {
  const violations = []
  for (const source of sources) {
    violations.push(...findViolationsInSource(source))
  }

  if (violations.length === 0) {
    return {
      ok: true,
      reason: 'No inline back-navigation or screen-level BackHandler subscriptions',
      violations: [],
    }
  }

  return {
    ok: false,
    reason: 'Use goBackOrReplace(router, fallback) for navigation and useAndroidBackHandler for hardware Back',
    violations,
  }
}

const buildJsonResult = (result) => {
  const violations = Array.isArray(result?.violations) ? result.violations : []
  return {
    contractVersion: OUTPUT_CONTRACT_VERSION,
    ok: Boolean(result?.ok),
    reason: String(result?.reason || ''),
    violations,
    violationCount: violations.length,
  }
}

const formatViolations = (violations) => violations.map((v) => `- ${v.file}:${v.line} -> ${v.snippet}`)

const main = () => {
  const args = parseArgs(process.argv.slice(2))
  const rootDir = process.cwd()
  const files = collectSourceFiles(rootDir)
  const sources = files.map((relativePath) => ({
    filePath: relativePath,
    content: fs.readFileSync(path.join(rootDir, relativePath), 'utf8'),
  }))

  const result = evaluateGuard({ sources })

  if (args.output === 'json') {
    process.stdout.write(`${JSON.stringify(buildJsonResult(result), null, 2)}\n`)
    if (!result.ok) process.exit(1)
    return
  }

  if (result.ok) {
    console.log(`no-inline-back-navigation: passed. ${result.reason}`)
    return
  }

  console.error('no-inline-back-navigation: failed.')
  console.error(`- ${result.reason}`)
  formatViolations(result.violations).forEach((line) => console.error(line))
  process.exit(1)
}

if (require.main === module) {
  main()
}

module.exports = {
  OUTPUT_CONTRACT_VERSION,
  ALLOWED_FILES,
  IGNORED_DIRS,
  SOURCE_EXTENSIONS,
  CAN_GO_BACK_REGEX,
  parseArgs,
  shouldScanFile,
  findViolationsInSource,
  evaluateGuard,
  buildJsonResult,
}
