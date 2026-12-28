#!/usr/bin/env node
/**
 * Native shadowColor must not come from a theme color (#5396).
 * Dark theme text and accents are light, so they draw a light halo.
 * Use NATIVE_SHADOW_COLOR from constants/designSystem.ts, or colors.accentShadow
 * for a tinted shadow under an accent surface.
 */
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

const ROOTS = ['app', 'components', 'hooks', 'screens', 'utils']
const SOURCE = /\.(?:js|jsx|ts|tsx)$/
const THEME_OBJECTS = new Set(['colors', 'themedColors', 'themeColors'])
// Theme fields that are dark in the dark theme by contract.
const DARK_THEME_FIELDS = new Set(['shadows', 'accentShadow'])
// The static light literal: it does not follow the theme.
const STATIC_FIELDS = new Set(['text'])

// `(colors as any).primary` and `colors!.primary` read the same theme object.
const unwrap = (node) => (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node)
  ? unwrap(node.expression)
  : node)

const nameOf = (node) => {
  if (ts.isIdentifier(node)) return node.text
  if (ts.isPropertyAccessExpression(node)) return node.name.text
  return null
}

const isForbiddenThemeRead = (node) => {
  if (!ts.isPropertyAccessExpression(node) && !ts.isElementAccessExpression(node)) return false
  const owner = unwrap(node.expression)
  if (!THEME_OBJECTS.has(nameOf(owner))) return false
  const field = ts.isPropertyAccessExpression(node)
    ? node.name.text
    : ts.isStringLiteralLike(node.argumentExpression) ? node.argumentExpression.text : null
  const isStatic = ts.isPropertyAccessExpression(owner) && nameOf(owner.expression) === 'DESIGN_TOKENS'
  return !(isStatic ? STATIC_FIELDS : DARK_THEME_FIELDS).has(field)
}

const findThemedShadowColors = (source, fileName = 'source.tsx') => {
  if (!source.includes('shadowColor')) return []
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true)
  const hits = []
  const readsTheme = (node) => isForbiddenThemeRead(node) || Boolean(ts.forEachChild(node, readsTheme))
  const visit = (node) => {
    const isShadowProperty = ts.isPropertyAssignment(node)
      && (ts.isIdentifier(node.name) || ts.isStringLiteralLike(node.name))
      && node.name.text === 'shadowColor'
    const isShadowWrite = ts.isBinaryExpression(node)
      && node.operatorToken.kind === ts.SyntaxKind.EqualsToken
      && nameOf(node.left) === 'shadowColor'
    const value = isShadowProperty ? node.initializer : isShadowWrite ? node.right : null
    if (value && readsTheme(value)) {
      hits.push(file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1)
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return hits
}

const scan = (root) => {
  const failures = []
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '__tests__') continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full)
        continue
      }
      if (!SOURCE.test(entry.name) || /\.(?:test|spec)\./.test(entry.name)) continue
      const hits = findThemedShadowColors(fs.readFileSync(full, 'utf8'), full)
      for (const line of hits) failures.push(`${full}:${line}`)
    }
  }
  for (const name of ROOTS) walk(path.join(root, name))
  return failures
}

if (require.main === module) {
  const failures = scan(path.resolve(__dirname, '..'))
  if (failures.length) {
    console.error('guard:native-shadow-color failed. Use NATIVE_SHADOW_COLOR or colors.accentShadow, not a theme color:')
    for (const failure of failures) console.error(`- ${failure}`)
    process.exit(1)
  }
  console.log('guard:native-shadow-color passed')
}

module.exports = { findThemedShadowColors, scan }
