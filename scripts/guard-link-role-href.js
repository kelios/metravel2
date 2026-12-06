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
 * `<UnifiedTravelCard>` на web рисует слой основного действия сам, `<TabTravelCard>`
 * передаёт ему `webHref`: вызов без `webHref` (и не `webNavigationOwner="external"`)
 * — нарушение в файле вызывающего. Без адреса слой стал бы кнопкой (#3511), и
 * карточка, которая ведёт на страницу, перестала бы быть ссылкой.
 * Файлы только для native (`*.native.tsx`, `*.ios.tsx`, `*.android.tsx`) не
 * попадают в web-DOM и не проверяются.
 *
 * Долг, записанный при появлении guard, закрыт в #3511: исключений нет, любое
 * нарушение — красный guard.
 */
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

const ROOT = path.resolve(__dirname, '..')
const SCAN_DIRS = ['app', 'components', 'screens', 'hooks', 'context', 'ui', 'utils']
const SOURCE = new Set(['.tsx', '.jsx', '.ts', '.js'])
const NATIVE_ONLY = /\.(native|ios|android)\.[jt]sx?$/
const HELPER = 'webLinkPressProps'

const isLinkLiteral = (node) =>
  !!node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && node.text === 'link'

/**
 * `"link"`, `{'link'}`, `{'link' as any}`, `{cond ? 'link' : 'button'}` — роль может стать `link`.
 * #3667: и константа файла с таким значением (`const LINK_ROLE = IS_WEB ? 'link' : 'button'`):
 * через неё `<div role="link">` без адреса проходил мимо guard.
 */
const expressionMayBeLink = (expr, linkConsts = new Set()) => {
  if (!expr) return false
  if (isLinkLiteral(expr)) return true
  if (ts.isIdentifier(expr)) return linkConsts.has(expr.text)
  if (ts.isParenthesizedExpression(expr) || ts.isAsExpression(expr) || ts.isTypeAssertionExpression?.(expr)) {
    return expressionMayBeLink(expr.expression, linkConsts)
  }
  if (ts.isConditionalExpression(expr)) {
    return expressionMayBeLink(expr.whenTrue, linkConsts) || expressionMayBeLink(expr.whenFalse, linkConsts)
  }
  return false
}

/**
 * Имена `const` уровня модуля, чьё значение может быть ролью `link`. Локальные
 * константы функций не разбираются: их роль обычно зависит от платформы или
 * состояния (`BottomDockMoreItem`: `link` только на native), а guard условий
 * не вычисляет.
 */
const collectLinkRoleConsts = (source) => {
  const names = new Set()
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement) || !(statement.declarationList.flags & ts.NodeFlags.Const)) continue
    for (const decl of statement.declarationList.declarations) {
      if (ts.isIdentifier(decl.name) && decl.initializer && expressionMayBeLink(decl.initializer, names)) {
        names.add(decl.name.text)
      }
    }
  }
  return names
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

/**
 * Карточки, чей web-слой основного действия — ссылка только при `webHref`
 * (`components/ui/UnifiedTravelCard.tsx`, обёртка `components/listTravel/TabTravelCard.tsx`).
 */
const CARDS_WITH_LINK_LAYER = new Set(['UnifiedTravelCard', 'TabTravelCard'])

const spreadUsesHelper = (expr) => {
  const inner = ts.isParenthesizedExpression(expr) ? expr.expression : expr
  if (ts.isIdentifier(inner) && ANCHOR_SPREAD_NAME.test(inner.text)) return true
  // `{...linkProps(href)}` — локальная обёртка помощника с тем же соглашением об имени.
  if (ts.isCallExpression(inner) && ts.isIdentifier(inner.expression) && ANCHOR_SPREAD_NAME.test(inner.expression.text)) return true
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
  const linkConsts = collectLinkRoleConsts(source)
  const found = []
  const report = (node) => {
    const { line } = source.getLineAndCharacterOfPosition(node.getStart(source))
    found.push({ line: line + 1, text: text.split('\n')[line].trim() })
  }

  const visit = (node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const props = node.attributes.properties
      if (CARDS_WITH_LINK_LAYER.has(node.tagName.getText())) {
        const attr = (name) => props.find((prop) => ts.isJsxAttribute(prop) && prop.name.getText() === name)
        const owner = attr('webNavigationOwner')
        const ownsExternally = owner && owner.initializer && isExternalLiteral(owner.initializer)
        if (!attr('webHref') && !ownsExternally && !props.some(ts.isJsxSpreadAttribute)) report(node)
      }
      const role = props.find((attr) => ts.isJsxAttribute(attr) && ROLE_NAMES.has(attr.name.getText()))
      if (role) {
        const init = role.initializer
        const mayBeLink = init && (isLinkLiteral(init) || (ts.isJsxExpression(init) && expressionMayBeLink(init.expression, linkConsts)))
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
      if (roleProp && expressionMayBeLink(roleProp.initializer, linkConsts)) {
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
    if (!/\blink\b|\b(Unified|Tab)TravelCard\b/.test(text)) continue
    const rel = path.relative(ROOT, abs).split(path.sep).join('/')
    const violations = findViolationsInSource(rel, text)
    if (violations.length) byFile[rel] = violations
  }
  return byFile
}

const main = () => {
  const byFile = collect()
  const errors = []
  for (const [rel, list] of Object.entries(byFile)) {
    for (const v of list) errors.push(`  ${rel}:${v.line}: ${v.text}`)
  }

  if (errors.length) {
    console.error('guard-link-role-href: роль «ссылка» без настоящего href (#3500, #3511).')
    console.error('Используйте LinkPressable / NavigationLink или {...webLinkPressProps(...)} (components/ui/webLinkPressProps.ts);')
    console.error('для UnifiedTravelCard / TabTravelCard — webHref. Не переход, а действие — роль button.')
    for (const line of errors) console.error(line)
    process.exit(1)
  }
  console.log('guard-link-role-href: OK')
}

if (require.main === module) main()

module.exports = { findViolationsInSource }
