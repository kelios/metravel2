#!/usr/bin/env node
/**
 * #3500: элемент с ролью «ссылка» обязан нести настоящий адрес.
 *
 * `Pressable accessibilityRole="link"` без `href` react-native-web рендерит как
 * `<div role="link">`. Краулеры, которые собирают `[role=link]` и читают
 * `getAttribute('href')`, получают `null` и запрашивают `<страница>/null`
 * (`/en/quests/180/null`, `/travels/null`: 148 × 404 за неделю от
 * `meta-webindexer`), а сама ссылка для поиска не существует.
 *
 * Нарушение — JSX-элемент или объект props с ролью `link`
 * (`accessibilityRole="link"`, `role="link"`, `role: 'link'`), у которого нет:
 *   - атрибута/свойства `href`;
 *   - спреда `{...webLinkPressProps(...)}` (`components/ui/webLinkPressProps.ts`)
 *     или спреда переменной, чьё имя говорит об адресе (`anchorProps`, `link`, `hrefProps`).
 * Прямой ребёнок `<Link … asChild>` получает `href` от Link — не нарушение.
 * `<UnifiedTravelCard>` на web рисует слой `role="link"` сам: вызов без `webHref`
 * (и не `webNavigationOwner="external"`) — нарушение в файле вызывающего.
 * Файлы только для native (`*.native.tsx`, `*.ios.tsx`, `*.android.tsx`) не
 * попадают в web-DOM и не проверяются.
 *
 * Долг, существовавший до guard, записан в `scripts/guard-link-role-href.baseline.json`
 * (файл → число нарушений). Число в файле может только уменьшаться: новое место
 * без `href` или рост в файле из списка — красный guard. Починили — уменьшите
 * число (`--write-baseline` пересчитывает список, но только вниз).
 */
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

const ROOT = path.resolve(__dirname, '..')
const SCAN_DIRS = ['app', 'components', 'screens', 'hooks', 'context', 'ui', 'utils']
const SOURCE = new Set(['.tsx', '.jsx', '.ts', '.js'])
const NATIVE_ONLY = /\.(native|ios|android)\.[jt]sx?$/
const BASELINE_FILE = path.join(__dirname, 'guard-link-role-href.baseline.json')
const HELPER = 'webLinkPressProps'

const isLinkLiteral = (node) =>
  !!node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && node.text === 'link'

/** `"link"`, `{'link'}`, `{'link' as any}`, `{cond ? 'link' : 'button'}` — роль может стать `link`. */
const expressionMayBeLink = (expr) => {
  if (!expr) return false
  if (isLinkLiteral(expr)) return true
  if (ts.isParenthesizedExpression(expr) || ts.isAsExpression(expr) || ts.isTypeAssertionExpression?.(expr)) {
    return expressionMayBeLink(expr.expression)
  }
  if (ts.isConditionalExpression(expr)) return expressionMayBeLink(expr.whenTrue) || expressionMayBeLink(expr.whenFalse)
  return false
}

const isExternalLiteral = (init) =>
  (ts.isStringLiteral(init) && init.text === 'external') ||
  (ts.isJsxExpression(init) && !!init.expression && ts.isStringLiteral(init.expression) && init.expression.text === 'external')

const ROLE_NAMES = new Set(['accessibilityRole', 'role'])

/**
 * Имя спреда, который по соглашению несёт адрес: `{...link}`, `{...anchorProps}`,
 * `{...hrefProps}`, `{...linkProps}`. Не любое имя со словом link: `{...linkStyle}`
 * адреса не несёт.
 */
const ANCHOR_SPREAD_NAME = /^(link|\w*(href|anchor|link)Props)$/i

/** Карточка, чей web-слой основного действия — `role="link"` (`components/ui/UnifiedTravelCard.tsx`). */
const CARD_WITH_LINK_LAYER = 'UnifiedTravelCard'

const spreadUsesHelper = (expr) => {
  const inner = ts.isParenthesizedExpression(expr) ? expr.expression : expr
  if (ts.isIdentifier(inner) && ANCHOR_SPREAD_NAME.test(inner.text)) return true
  let found = false
  const visit = (node) => {
    if (found) return
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === HELPER) {
      found = true
      return
    }
    ts.forEachChild(node, visit)
  }
  visit(expr)
  return found
}

/** `Link asChild` отдаёт `href` только своему прямому ребёнку, а не элементам глубже. */
const isInsideLinkAsChild = (node) => {
  let parent = node.parent
  while (parent && !ts.isJsxElement(parent)) parent = parent.parent
  if (!parent) return false
  const opening = parent.openingElement
  return /(^|\.)Link$/.test(opening.tagName.getText()) &&
    opening.attributes.properties.some((attr) => ts.isJsxAttribute(attr) && attr.name.getText() === 'asChild')
}

/** Нарушения в одном файле: `[{ line, text }]`. */
const findViolationsInSource = (rel, text) => {
  const source = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const found = []
  const report = (node) => {
    const { line } = source.getLineAndCharacterOfPosition(node.getStart(source))
    found.push({ line: line + 1, text: text.split('\n')[line].trim() })
  }

  const visit = (node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const props = node.attributes.properties
      if (node.tagName.getText() === CARD_WITH_LINK_LAYER) {
        const attr = (name) => props.find((prop) => ts.isJsxAttribute(prop) && prop.name.getText() === name)
        const owner = attr('webNavigationOwner')
        const ownsExternally = owner && owner.initializer && isExternalLiteral(owner.initializer)
        if (!attr('webHref') && !ownsExternally && !props.some(ts.isJsxSpreadAttribute)) report(node)
      }
      const role = props.find((attr) => ts.isJsxAttribute(attr) && ROLE_NAMES.has(attr.name.getText()))
      if (role) {
        const init = role.initializer
        const mayBeLink = init && (isLinkLiteral(init) || (ts.isJsxExpression(init) && expressionMayBeLink(init.expression)))
        if (mayBeLink) {
          const hasHref = props.some((attr) =>
            (ts.isJsxAttribute(attr) && attr.name.getText() === 'href') ||
            (ts.isJsxSpreadAttribute(attr) && spreadUsesHelper(attr.expression)))
          const owner = ts.isJsxOpeningElement(node) ? node.parent : node
          if (!hasHref && !isInsideLinkAsChild(owner)) report(node)
        }
      }
    } else if (ts.isObjectLiteralExpression(node)) {
      const roleProp = node.properties.find((prop) =>
        ts.isPropertyAssignment(prop) && ROLE_NAMES.has(prop.name.getText().replace(/['"]/g, '')))
      if (roleProp && expressionMayBeLink(roleProp.initializer)) {
        const hasHref = node.properties.some((prop) =>
          ((ts.isPropertyAssignment(prop) || ts.isShorthandPropertyAssignment(prop)) && prop.name.getText().replace(/['"]/g, '') === 'href') ||
          (ts.isSpreadAssignment(prop) && spreadUsesHelper(prop.expression)))
        if (!hasHref) report(roleProp)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

const listFiles = () => {
  const files = []
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '__tests__' || entry.name.startsWith('.')) continue
      const abs = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(abs)
      else if (SOURCE.has(path.extname(entry.name)) && !/\.test\.|\.spec\./.test(entry.name) && !NATIVE_ONLY.test(entry.name)) files.push(abs)
    }
  }
  for (const dir of SCAN_DIRS) {
    const abs = path.join(ROOT, dir)
    if (fs.existsSync(abs)) walk(abs)
  }
  return files
}

const collect = () => {
  const byFile = {}
  for (const abs of listFiles()) {
    const text = fs.readFileSync(abs, 'utf8')
    if (!/\blink\b|\bUnifiedTravelCard\b/.test(text)) continue
    const rel = path.relative(ROOT, abs).split(path.sep).join('/')
    const violations = findViolationsInSource(rel, text)
    if (violations.length) byFile[rel] = violations
  }
  return byFile
}

const readBaseline = () => {
  try {
    return JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8')).files || {}
  } catch {
    return {}
  }
}

const main = () => {
  const argv = process.argv.slice(2)
  const byFile = collect()
  const baseline = readBaseline()

  if (argv.includes('--write-baseline')) {
    const files = {}
    for (const [rel, list] of Object.entries(byFile).sort(([a], [b]) => a.localeCompare(b))) {
      const allowed = baseline[rel]
      if (allowed === undefined && Object.keys(baseline).length > 0) continue // новый долг в список не берём
      files[rel] = allowed === undefined ? list.length : Math.min(allowed, list.length)
    }
    fs.writeFileSync(BASELINE_FILE, `${JSON.stringify({ issue: '#3500', note: 'Долг role=link без href; числа только уменьшаются', files }, null, 2)}\n`)
    console.log(`guard-link-role-href: baseline записан (${Object.keys(files).length} файлов)`)
    return
  }

  const errors = []
  for (const [rel, list] of Object.entries(byFile)) {
    const allowed = baseline[rel] ?? 0
    if (list.length > allowed) {
      errors.push(`${rel}: ${list.length} элемент(ов) с ролью link без href (разрешено ${allowed})`)
      for (const v of list) errors.push(`  ${rel}:${v.line}: ${v.text}`)
    }
  }
  const stale = Object.entries(baseline).filter(([rel, allowed]) => (byFile[rel]?.length ?? 0) < allowed)

  if (errors.length) {
    console.error('guard-link-role-href: роль «ссылка» без настоящего href (#3500).')
    console.error('Используйте LinkPressable / NavigationLink или {...webLinkPressProps(...)} (components/ui/webLinkPressProps.ts).')
    for (const line of errors) console.error(line)
    process.exit(1)
  }
  if (stale.length) {
    console.error('guard-link-role-href: долг уменьшился — опустите числа в scripts/guard-link-role-href.baseline.json:')
    for (const [rel, allowed] of stale) console.error(`  ${rel}: ${allowed} → ${byFile[rel]?.length ?? 0}`)
    process.exit(1)
  }
  console.log('guard-link-role-href: OK')
}

if (require.main === module) main()

module.exports = { findViolationsInSource }
