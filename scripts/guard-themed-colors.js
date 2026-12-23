#!/usr/bin/env node

/**
 * Гейт правила темизации (`docs/RULES.md` → «UI rules»): цвет тематической
 * поверхности берётся из `useThemedColors()` (`hooks/useTheme.ts:199`), а не
 * прямым чтением `DESIGN_TOKENS.colors.*`.
 *
 * Механизм дефекта: `constants/designSystem.ts` строит токен как
 * `Platform.OS === 'web' ? var(--color-…, fallback) : fallback`. На web это
 * живая CSS-переменная, которую переопределяет `html[data-theme="dark"]`
 * (`app/global.css`). На native ветка ложна, в `StyleSheet.create` уезжает
 * литерал СВЕТЛОЙ палитры, а модульный `StyleSheet.create` считается один раз
 * при загрузке — смена темы в рантайме его не пересчитывает. Итог: экран молча
 * остаётся светлым на Android и iPhone, в браузере при этом всё правильно.
 *
 * Нарушением считается только то чтение, которое реально можно исправить: у
 * токена есть тематический аналог в `getThemedColors()` И его светлое значение
 * отличается от тёмного. Аналог ищется не только по имени: `error*` и `card`
 * собраны из тех же палитровых записей, что `danger*` и `surface`, и чинятся тем
 * же `useThemedColors()`. Токен без аналога (`travelPoint`, `bookPage*`) чинить
 * нечем, а токен с одинаковыми значениями на обеих темах чинить незачем.
 * Классификация выводится из самого источника, а не из списка имён, поэтому
 * гейт сам ужесточается: как только у токена появится расходящийся тематический
 * аналог, его прежние прямые чтения станут нарушениями поверх baseline.
 *
 * Три выхода из-под правила, и ни один не бессрочный «долг»:
 * - `shadowColor` (см. `SHADOW_COLOR_PROPERTY`) — тень обязана оставаться тёмной;
 * - явное исключение в `scripts/lib/themed-colors-exceptions.json` — точный путь
 *   файла, вид и причина (см. `EXCEPTION_KINDS`);
 * - baseline `scripts/themed-colors-baseline.json` — долг миграции по файлам. Он
 *   только убывает: чтение сверх записи, запись больше фактического счёта (долг
 *   снят молча) и запись на исчезнувший файл одинаково роняют гейт, а `--update`
 *   отказывается поднять счёт.
 */

const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

// v2 (#5350): `shadowColor` и файлы-исключения в счёт не входят, область шире —
// baseline, снятый прежним гейтом, с этим несопоставим.
const CONTRACT_VERSION = 2
// `utils/` в области намеренно: модуль оттуда отдаёт цвет прямо на тематическую
// RN-поверхность (так `utils/registrationPasswordStrength.ts` красил индикатор
// пароля в `components/auth/RegistrationForm.tsx`) — тот же дефект, просто не в
// `components/`. `screens/` — те же экраны, что `app/`, только вне роутера.
const SCAN_DIRS = Object.freeze(['app', 'components', 'hooks', 'screens', 'utils'])
const SOURCE_EXTENSIONS = new Set(['.js', '.jsx', '.ts', '.tsx'])

// Каталог дизайн-системы принадлежит репозиторию, а не сканируемому дереву:
// `--root` двигает только область поиска чтений.
const CATALOG_ROOT = path.resolve(__dirname, '..')
const DESIGN_SYSTEM_FILE = 'constants/designSystem.ts'
const PALETTE_FILE = 'constants/modernMattePalette.ts'

// В `*.web.*` ветка `Platform.OS === 'web'` истинна всегда, поэтому токен там —
// живая CSS-переменная, а не замороженный литерал: класс дефекта не возникает.
const WEB_ONLY_FILE = /\.web\.(?:js|jsx|ts|tsx)$/
const TEST_FILE = /(?:^|\/)(?:__tests__|__mocks__)\//
const TEST_FILE_SUFFIX = /\.(?:test|spec)\.(?:js|jsx|ts|tsx)$/

const THEMED = 'themed'
const THEME_INVARIANT = 'theme-invariant'
const NO_THEMED_COUNTERPART = 'no-themed-counterpart'
const SHADOW_COLOR = 'shadow-color'

// Чтение токена значением именно свойства `shadowColor` — не нарушение. Тень
// рисуется тёмной в обеих темах: `shadowColor: DESIGN_TOKENS.colors.text` даёт
// на native тёмный литерал светлой палитры, и это как раз нужный цвет. Перевод
// на `useThemedColors().text` сделал бы тень в тёмной теме светлой (`text` там
// светлый) — свечение вместо тени. Любое другое свойство с тем же токеном
// (`backgroundColor`, `color`, `borderColor`) остаётся нарушением.
const SHADOW_COLOR_PROPERTY = 'shadowColor'

// Явные исключения: точный путь файла → `{ kind, reason }`. В отличие от
// baseline это не долг, а утверждение о файле, поэтому у каждого вида своё
// проверяемое условие, а причина обязательна.
const EXCEPTIONS_FILE = 'scripts/lib/themed-colors-exceptions.json'
// Чтения файла исполняются только в web DOM (Leaflet, `document`, React DOM):
// токен там — живая CSS-переменная, которую есть чем разрешить. Проверяемый
// признак — файл не импортирует `react-native`: модуль, рисующий RN-поверхность,
// под этот вид не подходит по определению.
const WEB_DOM = 'web-dom'
// Палитра маркера карты, вшитая в HTML-строку: строка уходит и в web DOM, и в
// native WebView, тема карты приходит параметром вызова, а токен — умолчание.
const HTML_MARKER = 'html-marker'
const EXCEPTION_KINDS = new Set([WEB_DOM, HTML_MARKER])
const REACT_NATIVE_MODULE = /^react-native(?:\/|$)/

const parseSource = (filePath, content) =>
  ts.createSourceFile(filePath, String(content), ts.ScriptTarget.Latest, true, getScriptKind(filePath))

const getScriptKind = (filePath) => {
  switch (path.extname(filePath).toLowerCase()) {
    case '.js': return ts.ScriptKind.JS
    case '.jsx': return ts.ScriptKind.JSX
    case '.tsx': return ts.ScriptKind.TSX
    default: return ts.ScriptKind.TS
  }
}

const findExportedObject = (sourceFile, name) => {
  let found = null
  const visit = (node) => {
    if (found) return
    if (ts.isVariableStatement(node)) {
      for (const declaration of node.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name) || declaration.name.text !== name) continue
        let initializer = declaration.initializer
        while (initializer && (ts.isAsExpression(initializer) || ts.isParenthesizedExpression(initializer))) {
          initializer = initializer.expression
        }
        if (initializer && ts.isObjectLiteralExpression(initializer)) found = initializer
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return found
}

const propertyName = (property) => {
  if (!property.name) return null
  if (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) return property.name.text
  return null
}

/** Плоская карта `key -> строковый литерал`; вычисляемые значения пропускаются. */
const readStringMap = (objectLiteral) => {
  const map = {}
  if (!objectLiteral) return map
  for (const property of objectLiteral.properties) {
    if (!ts.isPropertyAssignment(property)) continue
    const key = propertyName(property)
    if (key && ts.isStringLiteral(property.initializer)) map[key] = property.initializer.text
  }
  return map
}

const callArguments = (property, callees) => {
  if (!ts.isPropertyAssignment(property)) return null
  const { initializer } = property
  if (!ts.isCallExpression(initializer)) return null
  if (!ts.isIdentifier(initializer.expression)) return null
  if (!callees.has(initializer.expression.text)) return null
  return initializer.arguments
}

/** Текст выражения без переносов и лишних пробелов — ключ сопоставления. */
const expressionKey = (expression) =>
  expression ? expression.getText().replace(/\s+/g, '') : null

/** `DESIGN_TOKENS.colors` → `token -> выражение светлого fallback`. */
const readDesignTokenColors = (sourceFile) => {
  const designTokens = findExportedObject(sourceFile, 'DESIGN_TOKENS')
  const colorsProperty = designTokens?.properties.find(
    (property) => ts.isPropertyAssignment(property) && propertyName(property) === 'colors',
  )
  const colors = colorsProperty?.initializer
  const tokens = {}
  if (!colors || !ts.isObjectLiteralExpression(colors)) return tokens

  const callees = new Set(['colorVar', 'colorVarAlphaHex'])
  for (const property of colors.properties) {
    const token = propertyName(property)
    const args = callArguments(property, callees)
    if (!token || !args || args.length < 2) continue
    tokens[token] = args[1]
  }
  return tokens
}

/** `getThemedColors()` → `token -> { light, dark }` выражения. */
const readThemedColors = (sourceFile) => {
  let returned = null
  const visit = (node) => {
    if (returned) return
    if (ts.isFunctionDeclaration(node) && node.name?.text === 'getThemedColors' && node.body) {
      for (const statement of node.body.statements) {
        if (ts.isReturnStatement(statement) && statement.expression && ts.isObjectLiteralExpression(statement.expression)) {
          returned = statement.expression
        }
      }
      return
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)

  const themed = {}
  if (!returned) return themed

  const callees = new Set(['themedColor', 'themedColorAlphaHex'])
  for (const property of returned.properties) {
    const token = propertyName(property)
    const args = callArguments(property, callees)
    if (!token || !args || args.length < 3) continue
    themed[token] = { light: args[1], dark: args[2] }
  }
  return themed
}

const resolveColorExpression = (expression, catalog) => {
  if (!expression) return null
  if (ts.isStringLiteral(expression) || ts.isNoSubstitutionTemplateLiteral(expression)) return expression.text
  if (!ts.isPropertyAccessExpression(expression)) return null
  if (!ts.isIdentifier(expression.expression)) return null

  const holder = expression.expression.text
  const key = expression.name.text
  if (holder === 'MODERN_MATTE_PALETTE') return catalog.paletteLight[key] ?? null
  if (holder === 'MODERN_MATTE_PALETTE_DARK') return catalog.paletteDark[key] ?? null
  if (holder === 'DESIGN_COLORS') return catalog.designColors[key] ?? null
  return null
}

const loadCatalog = (catalogRoot = CATALOG_ROOT) => {
  const readCatalogFile = (relativePath) => {
    const absolutePath = path.join(catalogRoot, relativePath)
    if (!fs.existsSync(absolutePath)) {
      throw new Error(`design system catalog not found: ${relativePath}`)
    }
    return parseSource(relativePath, fs.readFileSync(absolutePath, 'utf8'))
  }

  const designSystem = readCatalogFile(DESIGN_SYSTEM_FILE)
  const palette = readCatalogFile(PALETTE_FILE)

  const catalog = {
    paletteLight: readStringMap(findExportedObject(palette, 'MODERN_MATTE_PALETTE')),
    paletteDark: readStringMap(findExportedObject(palette, 'MODERN_MATTE_PALETTE_DARK')),
    designColors: readStringMap(findExportedObject(designSystem, 'DESIGN_COLORS')),
  }
  const tokenFallbacks = readDesignTokenColors(designSystem)
  const themedColors = readThemedColors(designSystem)

  if (Object.keys(catalog.paletteLight).length === 0 || Object.keys(catalog.paletteDark).length === 0) {
    throw new Error(`${PALETTE_FILE}: light/dark palettes were not parsed`)
  }
  if (Object.keys(tokenFallbacks).length === 0 || Object.keys(themedColors).length === 0) {
    throw new Error(`${DESIGN_SYSTEM_FILE}: DESIGN_TOKENS.colors / getThemedColors were not parsed`)
  }

  // Аналог ищется по палитровой записи, а не по имени: `error` собран из той же
  // `MODERN_MATTE_PALETTE.danger`, что и тематический `danger`, а `card` — из
  // `surface`. По имени такой токен выглядел бы «чинить нечем» и молча уходил из
  // области гейта, хотя `useThemedColors()` его закрывает.
  const counterpartByPaletteEntry = new Map()
  for (const [name, themed] of Object.entries(themedColors)) {
    const key = expressionKey(themed.light)
    if (!key) continue
    // Одноимённая запись выигрывает у случайного соседа по той же палитре.
    if (!counterpartByPaletteEntry.has(key) || name === key.split('.').pop()) {
      counterpartByPaletteEntry.set(key, { name, ...themed })
    }
  }

  const classification = {}
  const counterparts = {}
  for (const [token, fallback] of Object.entries(tokenFallbacks)) {
    const themed = themedColors[token] ?? counterpartByPaletteEntry.get(expressionKey(fallback))
    if (!themed) {
      classification[token] = NO_THEMED_COUNTERPART
      continue
    }
    const light = resolveColorExpression(themed.light, catalog)
    const dark = resolveColorExpression(themed.dark, catalog)
    // Нераспознанное выражение считается тематическим: молчать выгоднее гейту,
    // а не дефекту.
    classification[token] = light !== null && dark !== null && light === dark ? THEME_INVARIANT : THEMED
    if (classification[token] === THEMED) counterparts[token] = themed.name ?? token
  }

  return { classification, counterparts, tokenCount: Object.keys(tokenFallbacks).length }
}

/** Токен вне каталога — либо опечатка, либо новый: обе ситуации требуют внимания. */
const classifyToken = (token, classification) =>
  token && Object.hasOwn(classification, token) ? classification[token] : THEMED

/**
 * Локальные имена, под которыми в файле доступен `DESIGN_TOKENS`. Без этого
 * `import { DESIGN_TOKENS as DT }` или `import * as DS` обходили бы гейт одной
 * строкой импорта.
 */
const collectDesignTokenBindings = (sourceFile) => {
  const direct = new Set(['DESIGN_TOKENS'])
  const namespaces = new Set()

  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement)) continue
    if (!ts.isStringLiteral(statement.moduleSpecifier)) continue
    if (!/(?:^|\/)constants\/designSystem$/.test(statement.moduleSpecifier.text)) continue

    const bindings = statement.importClause?.namedBindings
    if (!bindings) continue
    if (ts.isNamespaceImport(bindings)) {
      namespaces.add(bindings.name.text)
      continue
    }
    for (const element of bindings.elements) {
      const imported = element.propertyName?.text ?? element.name.text
      if (imported === 'DESIGN_TOKENS') direct.add(element.name.text)
    }
  }

  return { direct, namespaces }
}

/**
 * Сколько раз имя объявлено в файле. Алиас отслеживается только у уникального
 * имени: `const colors = DESIGN_TOKENS.colors` рядом с `const colors =
 * useThemedColors()` в другой области иначе заставил бы гейт обвинить как раз
 * правильную строку. Само объявление алиаса при этом остаётся нарушением, так
 * что файл не замолкает.
 */
const countDeclaredNames = (sourceFile) => {
  const counts = new Map()
  const remember = (name) => {
    if (name && ts.isIdentifier(name)) counts.set(name.text, (counts.get(name.text) ?? 0) + 1)
  }

  const visit = (node) => {
    if (ts.isVariableDeclaration(node) || ts.isBindingElement(node) || ts.isParameter(node)) remember(node.name)
    else if (ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) remember(node.name)
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)

  return counts
}

/** Ключ элемента деструктуризации: исходное имя свойства, а не локальный алиас. */
const bindingElementKey = (element) => {
  if (element.propertyName) {
    return ts.isIdentifier(element.propertyName) || ts.isStringLiteral(element.propertyName)
      ? element.propertyName.text
      : null
  }
  return ts.isIdentifier(element.name) ? element.name.text : null
}

/**
 * Выражение стоит значением свойства `shadowColor` (сквозь скобки, `as` и `!`).
 * Тернарный оператор и `??` сюда не входят намеренно: ветвление по теме — уже
 * не «тень всегда тёмная», и его должен видеть гейт.
 */
const isShadowColorValue = (expression) => {
  let current = expression
  let { parent } = current
  while (
    parent &&
    (ts.isParenthesizedExpression(parent) || ts.isAsExpression(parent) || ts.isNonNullExpression(parent))
  ) {
    current = parent
    parent = current.parent
  }
  return (
    Boolean(parent) &&
    ts.isPropertyAssignment(parent) &&
    parent.initializer === current &&
    propertyName(parent) === SHADOW_COLOR_PROPERTY
  )
}

const collectTokenReads = (content, filePath, classification) => {
  const sourceFile = parseSource(filePath, content)
  const { direct, namespaces } = collectDesignTokenBindings(sourceFile)
  const declaredNames = countDeclaredNames(sourceFile)
  const isUniqueName = (name) => (declaredNames.get(name) ?? 0) <= 1
  // Локальные имена, за которыми спрятан именно `DESIGN_TOKENS.colors`:
  // `const { colors } = DESIGN_TOKENS` и `const colors = DESIGN_TOKENS.colors`
  // не оставляют на месте использования текстового `.colors`-обращения, по
  // которому его находит основной разбор ниже.
  const colorsAliases = new Set()
  const reads = []

  const isDesignTokensRoot = (expression) => {
    if (ts.isIdentifier(expression)) return direct.has(expression.text)
    return (
      ts.isPropertyAccessExpression(expression) &&
      expression.name.text === 'DESIGN_TOKENS' &&
      ts.isIdentifier(expression.expression) &&
      namespaces.has(expression.expression.text)
    )
  }

  // `valueNode` — выражение чтения целиком (`DESIGN_TOKENS.colors.text`), по
  // его месту в дереве определяется, значение ли это `shadowColor`.
  const pushRead = (node, token, valueNode = node) => {
    const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
    const tokenClass = classifyToken(token, classification)
    reads.push({
      line: line + 1,
      // Динамический доступ и деструктуризация скрывают имя: без него чтение
      // считается тематическим, иначе гейт обходится одной переменной.
      token: token ?? '<dynamic>',
      classification: tokenClass === THEMED && isShadowColorValue(valueNode) ? SHADOW_COLOR : tokenClass,
    })
  }

  const visit = (node) => {
    if (
      ts.isPropertyAccessExpression(node) &&
      node.name.text === 'colors' &&
      isDesignTokensRoot(node.expression)
    ) {
      const { parent } = node
      let token = null
      if (parent && ts.isPropertyAccessExpression(parent) && parent.expression === node) {
        token = parent.name.text
      } else if (
        parent &&
        ts.isElementAccessExpression(parent) &&
        parent.expression === node &&
        ts.isStringLiteral(parent.argumentExpression)
      ) {
        token = parent.argumentExpression.text
      } else if (
        parent &&
        ts.isVariableDeclaration(parent) &&
        parent.initializer === node &&
        ts.isIdentifier(parent.name) &&
        isUniqueName(parent.name.text)
      ) {
        // `const colors = DESIGN_TOKENS.colors` — без этого каждое дальнейшее
        // `colors.token` было бы невидимо для гейта.
        colorsAliases.add(parent.name.text)
      }

      pushRead(node, token, token === null ? node : parent)
    } else if (
      ts.isPropertyAccessExpression(node) &&
      ts.isIdentifier(node.expression) &&
      colorsAliases.has(node.expression.text)
    ) {
      pushRead(node, node.name.text)
    } else if (
      ts.isElementAccessExpression(node) &&
      ts.isIdentifier(node.expression) &&
      colorsAliases.has(node.expression.text)
    ) {
      pushRead(node, ts.isStringLiteral(node.argumentExpression) ? node.argumentExpression.text : null)
    } else if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer &&
      isDesignTokensRoot(node.initializer) &&
      isUniqueName(node.name.text)
    ) {
      // `const alias = DESIGN_TOKENS` (или `= NS.DESIGN_TOKENS`) заводит ещё
      // один корень: без этого переименование в одну строку обходило бы гейт.
      direct.add(node.name.text)
    } else if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
      const owner = node.parent.parent
      const initializer = owner && ts.isVariableDeclaration(owner) ? owner.initializer : null
      if (bindingElementKey(node) === 'colors' && initializer && isDesignTokensRoot(initializer)) {
        // `const { colors } = DESIGN_TOKENS` достаёт подобъект без единого
        // текстового `.colors` — без явного разбора паттерна гейт видит здесь
        // ноль чтений вообще.
        pushRead(node, null)
        if (ts.isIdentifier(node.name) && isUniqueName(node.name.text)) colorsAliases.add(node.name.text)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)

  return reads
}

/**
 * Файл тянет `react-native` в рантайме: `import`, `export … from`, `require()`
 * или `import()`. `import type` стирается компилятором и модуль RN-модулем не
 * делает.
 */
const importsReactNative = (content, filePath) => {
  const sourceFile = parseSource(filePath, content)
  let found = false

  const isReactNative = (specifier) =>
    Boolean(specifier) && ts.isStringLiteralLike(specifier) && REACT_NATIVE_MODULE.test(specifier.text)

  const visit = (node) => {
    if (found) return
    if (ts.isImportDeclaration(node)) {
      if (!node.importClause?.isTypeOnly && isReactNative(node.moduleSpecifier)) found = true
    } else if (ts.isExportDeclaration(node)) {
      if (!node.isTypeOnly && isReactNative(node.moduleSpecifier)) found = true
    } else if (ts.isCallExpression(node)) {
      const isRequire = ts.isIdentifier(node.expression) && node.expression.text === 'require'
      const isDynamicImport = node.expression.kind === ts.SyntaxKind.ImportKeyword
      if ((isRequire || isDynamicImport) && isReactNative(node.arguments[0])) found = true
    }
    if (!found) ts.forEachChild(node, visit)
  }
  visit(sourceFile)

  return found
}

const isScannedFile = (relativePath) =>
  SOURCE_EXTENSIONS.has(path.extname(relativePath).toLowerCase()) &&
  !WEB_ONLY_FILE.test(relativePath) &&
  !TEST_FILE.test(relativePath) &&
  !TEST_FILE_SUFFIX.test(relativePath)

const collectSourceFiles = (root) => {
  const files = []

  const walk = (absoluteDir) => {
    if (!fs.existsSync(absoluteDir)) return
    for (const entry of fs.readdirSync(absoluteDir, { withFileTypes: true })) {
      const absolutePath = path.join(absoluteDir, entry.name)
      if (entry.isDirectory()) {
        walk(absolutePath)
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

const scanThemedColors = (root, classification) => {
  const files = {}
  const exempt = { [THEME_INVARIANT]: 0, [NO_THEMED_COUNTERPART]: 0, [SHADOW_COLOR]: 0 }
  let occurrences = 0

  for (const relativePath of collectSourceFiles(root)) {
    const reads = collectTokenReads(fs.readFileSync(path.join(root, relativePath), 'utf8'), relativePath, classification)
    const violations = reads.filter((read) => read.classification === THEMED)
    for (const read of reads) {
      if (read.classification !== THEMED) exempt[read.classification] += 1
    }
    if (violations.length === 0) continue

    files[relativePath] = violations
    occurrences += violations.length
  }

  return {
    files,
    totals: { files: Object.keys(files).length, occurrences, exempt },
  }
}

const hasException = (exceptions, file) => Object.hasOwn(exceptions ?? {}, file)

/** Долг миграции: тематические чтения файлов, не закрытых явным исключением. */
const collectDebt = (scan, exceptions = {}) =>
  Object.fromEntries(
    Object.entries(scan.files)
      .filter(([file]) => !hasException(exceptions, file))
      .map(([file, reads]) => [file, reads.length]),
  )

const createBaseline = (scan, exceptions = {}) => {
  const files = collectDebt(scan, exceptions)
  return {
    contractVersion: CONTRACT_VERSION,
    scope: [...SCAN_DIRS],
    totals: {
      files: Object.keys(files).length,
      occurrences: Object.values(files).reduce((sum, count) => sum + count, 0),
    },
    files,
  }
}

const assertBaselineContract = (baseline) => {
  if (baseline?.contractVersion !== CONTRACT_VERSION) {
    throw new Error(`unsupported baseline contractVersion=${String(baseline?.contractVersion)}`)
  }
  if (JSON.stringify(baseline.scope) !== JSON.stringify([...SCAN_DIRS])) {
    throw new Error('baseline scope does not match the guard scope')
  }
}

const compareToBaseline = (scan, baseline, exceptions = {}) => {
  assertBaselineContract(baseline)

  const violations = []
  for (const [file, reads] of Object.entries(scan.files)) {
    if (hasException(exceptions, file)) continue
    const allowed = Number(baseline.files?.[file] ?? 0)
    if (reads.length <= allowed) continue
    violations.push({
      file,
      baseline: allowed,
      current: reads.length,
      reads: reads.map(({ line, token }) => ({ line, token })),
    })
  }

  return violations.sort((left, right) => left.file.localeCompare(right.file))
}

/**
 * Записи baseline, которые больше не описывают код. Сравнение «не больше
 * записанного» пропускало снятый долг молча: файл удалили или вычистили, а
 * запись оставалась и разрешала вернуть в него столько же чтений.
 */
const findStaleBaselineEntries = (scan, baseline, exceptions = {}) => {
  assertBaselineContract(baseline)

  const problems = []
  const recordedFiles = Object.entries(baseline.files ?? {})
  for (const [file, recorded] of recordedFiles) {
    if (!Number.isInteger(recorded) || recorded < 1) {
      problems.push(`${file}: baseline record must be a positive integer, got ${JSON.stringify(recorded)}.`)
      continue
    }
    if (hasException(exceptions, file)) {
      problems.push(`${file}: listed both in the baseline and in the exceptions — remove the baseline record.`)
      continue
    }
    const current = scan.files[file]?.length ?? 0
    if (current < recorded) {
      problems.push(
        `${file}: baseline records ${recorded} direct read(s), the code has ${current} — ` +
        'the debt is paid, lower or remove the record (npm run guard:themed-colors:update).',
      )
    }
  }

  const recordedTotal = recordedFiles.reduce((sum, [, count]) => sum + (Number.isInteger(count) ? count : 0), 0)
  if (baseline.totals?.files !== recordedFiles.length || baseline.totals?.occurrences !== recordedTotal) {
    problems.push(
      `baseline totals ${JSON.stringify(baseline.totals ?? null)} do not match its records ` +
      `(${recordedTotal} read(s) in ${recordedFiles.length} file(s)).`,
    )
  }

  return problems
}

/**
 * Явное исключение обязано оставаться правдой: известный вид, непустая причина,
 * файл с чтениями (иначе запись мертва) и — для `web-dom` — без `react-native`.
 * `readFile(relativePath)` возвращает исходник или `null`, если файла нет.
 */
const validateExceptions = (scan, exceptions = {}, readFile = () => null) => {
  const problems = []
  for (const [file, entry] of Object.entries(exceptions)) {
    const kind = entry?.kind
    if (!EXCEPTION_KINDS.has(kind)) {
      problems.push(`${file}: unknown exception kind ${JSON.stringify(kind ?? null)} (known: ${[...EXCEPTION_KINDS].join(', ')}).`)
    }
    if (typeof entry?.reason !== 'string' || !entry.reason.trim()) {
      problems.push(`${file}: an exception needs a non-empty reason.`)
    }
    if (!scan.files[file]) {
      problems.push(`${file}: an exception for a file without direct themed reads — remove the record.`)
      continue
    }
    if (kind === WEB_DOM) {
      const content = readFile(file)
      if (content !== null && importsReactNative(content, file)) {
        problems.push(
          `${file}: a ${WEB_DOM} exception, but the file imports react-native — ` +
          'it renders an RN surface, read the color through useThemedColors().',
        )
      }
    }
  }
  return problems
}

const summarizeExceptions = (scan, exceptions = {}) => {
  const summary = {}
  for (const [file, entry] of Object.entries(exceptions)) {
    const kind = String(entry?.kind)
    summary[kind] ??= { files: 0, occurrences: 0 }
    summary[kind].files += 1
    summary[kind].occurrences += scan.files[file]?.length ?? 0
  }
  return summary
}

const evaluateGuard = (scan, { baseline, exceptions = {}, readFile } = {}) => ({
  violations: compareToBaseline(scan, baseline, exceptions),
  problems: [
    ...findStaleBaselineEntries(scan, baseline, exceptions),
    ...validateExceptions(scan, exceptions, readFile),
  ],
})

/**
 * `--update` снимает долг, а не принимает новый: счёт файла не растёт и новый
 * файл не появляется. Baseline другого контракта или области несопоставим —
 * его обновление переснимает счёт целиком.
 */
const findBaselineGrowth = (next, previous) => {
  if (!previous || previous.contractVersion !== next.contractVersion) return []
  if (JSON.stringify(previous.scope) !== JSON.stringify(next.scope)) return []

  return Object.entries(next.files)
    .filter(([file, count]) => count > Number(previous.files?.[file] ?? 0))
    .map(([file, count]) => `${file}: ${Number(previous.files?.[file] ?? 0)} -> ${count}`)
}

const parseArgs = (argv) => {
  const args = {
    root: process.cwd(),
    baseline: 'scripts/themed-colors-baseline.json',
    exceptions: EXCEPTIONS_FILE,
    update: false,
    json: false,
  }

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]
    if (token === '--root' && argv[index + 1]) {
      args.root = path.resolve(argv[index + 1])
      index += 1
    } else if (token === '--baseline' && argv[index + 1]) {
      args.baseline = argv[index + 1]
      index += 1
    } else if (token === '--exceptions' && argv[index + 1]) {
      args.exceptions = argv[index + 1]
      index += 1
    } else if (token === '--update') {
      args.update = true
    } else if (token === '--json') {
      args.json = true
    }
  }

  return args
}

const resolveFromRoot = (root, requestedPath) =>
  path.isAbsolute(requestedPath) ? requestedPath : path.resolve(root, requestedPath)

const readJsonIfExists = (filePath) =>
  fs.existsSync(filePath) ? JSON.parse(fs.readFileSync(filePath, 'utf8')) : null

const run = (args = parseArgs([])) => {
  const baselinePath = resolveFromRoot(args.root, args.baseline)
  // Отсутствующий файл исключений — пустой список: чтения, которые он закрывал,
  // тут же становятся нарушениями поверх baseline.
  const exceptions = readJsonIfExists(resolveFromRoot(args.root, args.exceptions ?? EXCEPTIONS_FILE)) ?? {}
  const { classification, counterparts } = loadCatalog()
  const scan = scanThemedColors(args.root, classification)

  if (args.update) {
    const baseline = createBaseline(scan, exceptions)
    const growth = findBaselineGrowth(baseline, readJsonIfExists(baselinePath))
    if (growth.length > 0) {
      process.stderr.write(
        'Themed-colors baseline update refused: the baseline only goes down.\n' +
        `${growth.map((line) => `- ${line}\n`).join('')}` +
        'Read the color through `useThemedColors()` instead of recording new debt.\n',
      )
      return 1
    }
    fs.mkdirSync(path.dirname(baselinePath), { recursive: true })
    fs.writeFileSync(baselinePath, `${JSON.stringify(baseline, null, 2)}\n`, 'utf8')
    process.stdout.write(`Themed-colors baseline updated: ${path.relative(args.root, baselinePath)}.\n`)
    process.stdout.write(`${JSON.stringify(baseline.totals)}\n`)
    return 0
  }

  if (!fs.existsSync(baselinePath)) {
    process.stderr.write(`Themed-colors guard failed: baseline not found at ${baselinePath}.\n`)
    return 1
  }

  const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'))
  const readFile = (relativePath) => {
    const absolutePath = path.join(args.root, relativePath)
    return fs.existsSync(absolutePath) ? fs.readFileSync(absolutePath, 'utf8') : null
  }
  const { violations, problems } = evaluateGuard(scan, { baseline, exceptions, readFile })
  const debt = createBaseline(scan, exceptions).totals
  const exceptionSummary = summarizeExceptions(scan, exceptions)
  const passed = violations.length === 0 && problems.length === 0

  if (args.json) {
    process.stdout.write(`${JSON.stringify({
      contractVersion: CONTRACT_VERSION,
      totals: scan.totals,
      debt,
      exceptions: exceptionSummary,
      violationCount: violations.length,
      violations,
      problemCount: problems.length,
      problems,
    }, null, 2)}\n`)
    return passed ? 0 : 1
  }

  if (passed) {
    const exceptionLine = Object.entries(exceptionSummary)
      .map(([kind, { files, occurrences }]) => `${occurrences} ${kind} in ${files} file(s)`)
      .join(', ')
    process.stdout.write(
      `Themed-colors guard passed. baseline=${debt.occurrences} direct read(s) ` +
      `in ${debt.files} file(s); exempt: ${scan.totals.exempt[THEME_INVARIANT]} theme-invariant, ` +
      `${scan.totals.exempt[NO_THEMED_COUNTERPART]} without a themed counterpart, ` +
      `${scan.totals.exempt[SHADOW_COLOR]} shadowColor; exceptions: ${exceptionLine || 'none'}.\n`,
    )
    return 0
  }

  if (violations.length > 0) {
    process.stderr.write(`Themed-colors guard found ${violations.length} file(s) over baseline:\n`)
    for (const violation of violations) {
      process.stderr.write(`- ${violation.file} baseline=${violation.baseline} current=${violation.current}\n`)
      for (const read of violation.reads) {
        const counterpart = counterparts[read.token]
        const hint = counterpart ? ` -> useThemedColors().${counterpart}` : ''
        process.stderr.write(`    ${violation.file}:${read.line} DESIGN_TOKENS.colors.${read.token}${hint}\n`)
      }
    }
    process.stderr.write(
      'Read the color through `useThemedColors()` (hooks/useTheme.ts:199) instead of `DESIGN_TOKENS.colors.*`:\n' +
      'a module-level StyleSheet freezes the light palette on Android and iPhone.\n' +
      'A value that leaves RN for an HTML string or an API payload uses `DESIGN_COLORS` instead,\n' +
      'because a `var(--color-…)` token has nothing to resolve against there (docs/RULES.md, «UI rules»).\n' +
      'If a token has just gained a themed counterpart, migrate its reads — do not raise the baseline to match.\n',
    )
  }

  if (problems.length > 0) {
    process.stderr.write(`Themed-colors guard found ${problems.length} stale or invalid record(s):\n`)
    for (const problem of problems) process.stderr.write(`- ${problem}\n`)
    process.stderr.write(
      `Records live in ${args.baseline} (migration debt, only goes down) and ` +
      `${args.exceptions ?? EXCEPTIONS_FILE} (exact file, kind, reason).\n`,
    )
  }

  return 1
}

if (require.main === module) {
  try {
    process.exitCode = run(parseArgs(process.argv.slice(2)))
  } catch (error) {
    process.stderr.write(`Themed-colors guard failed: ${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  }
}

module.exports = {
  CONTRACT_VERSION,
  EXCEPTIONS_FILE,
  EXCEPTION_KINDS,
  HTML_MARKER,
  NO_THEMED_COUNTERPART,
  SCAN_DIRS,
  SHADOW_COLOR,
  THEMED,
  THEME_INVARIANT,
  WEB_DOM,
  classifyToken,
  collectSourceFiles,
  collectTokenReads,
  compareToBaseline,
  createBaseline,
  evaluateGuard,
  findBaselineGrowth,
  findStaleBaselineEntries,
  importsReactNative,
  isScannedFile,
  loadCatalog,
  parseArgs,
  run,
  scanThemedColors,
  validateExceptions,
}
