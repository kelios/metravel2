#!/usr/bin/env node
/**
 * #5517 / MOBILE-INSETS-001: место под клавиатурой резервирует один владелец.
 *
 * Окно приложения под клавиатурой не сжимается ни на iOS, ни на Android (замер
 * 28.12.2026), поэтому резерв и прокрутку к полю дают только
 * `components/ui/KeyboardAvoidingContainer` и `components/ui/KeyboardFormScrollView`.
 * Второй механизм рядом считает ту же клавиатуру дважды или не считает вовсе.
 *
 * Запрещено (AST TS/TSX):
 *  1. `KeyboardAvoidingView` из `react-native`;
 *  2. `automaticallyAdjustKeyboardInsets` — кроме оболочки pageSheet-формы;
 *  3. `Keyboard.addListener` / `Keyboard.metrics` — кроме ядра и трёх владельцев ниже;
 *  4. `KeyboardAvoidingContainer` внутри `Modal` с `pageSheet`/`formSheet`: окно
 *     такого листа начинается ниже верха экрана, и рамка в нём не экранная.
 */
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

const ROOT = path.resolve(__dirname, '..')
const SCAN_DIRS = ['app', 'components', 'context', 'hooks', 'screens', 'utils']
const SOURCE = new Set(['.js', '.jsx', '.ts', '.tsx'])
const SHEET_FORM = 'components/ui/NativeModalFormShell.native.tsx'
const KEYBOARD_EVENT_OWNERS = new Map([
  ['hooks/nativeKeyboardFrame.native.ts', 'ядро: единственное чтение события клавиатуры для форм'],
  [SHEET_FORM, 'pageSheet: свой расчёт в координатах листа'],
  ['components/messages/ChatView.tsx', 'чат: композер приклеен к клавиатуре, форма не прокручивается'],
  ['components/ui/ToastHost.tsx', 'тост поднимается над клавиатурой, полей в нём нет'],
])

const isSheetModal = (node) => {
  const opening = ts.isJsxElement(node) ? node.openingElement : node
  if (!/(^|\.)Modal$/.test(opening.tagName.getText())) return false
  return opening.attributes.properties.some((attribute) =>
    ts.isJsxAttribute(attribute) && attribute.name.getText() === 'presentationStyle' &&
    /['"](pageSheet|formSheet)['"]/.test(attribute.initializer?.getText() ?? ''))
}

const findViolationsInSource = (text, rel) => {
  const kind = /\.[jt]sx$/.test(rel) ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const source = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, kind)
  const found = []
  const report = (node, message) => {
    const { line } = source.getLineAndCharacterOfPosition(node.getStart(source))
    found.push(`${rel}:${line + 1}: ${message}`)
  }
  const visit = (node, insideSheet) => {
    let inside = insideSheet
    if (ts.isIdentifier(node) && node.text === 'KeyboardAvoidingView') {
      report(node, 'KeyboardAvoidingView — используйте components/ui/KeyboardAvoidingContainer')
    }
    if (ts.isIdentifier(node) && node.text === 'automaticallyAdjustKeyboardInsets' && rel !== SHEET_FORM) {
      report(node, 'automaticallyAdjustKeyboardInsets — используйте components/ui/KeyboardFormScrollView')
    }
    if (ts.isPropertyAccessExpression(node) && /(^|\.)Keyboard$/.test(node.expression.getText(source)) &&
      ['addListener', 'metrics'].includes(node.name.text) && !KEYBOARD_EVENT_OWNERS.has(rel)) {
      report(node, `Keyboard.${node.name.text} — используйте hooks/nativeKeyboardFrame`)
    }
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const opening = ts.isJsxElement(node) ? node.openingElement : node
      if (insideSheet && opening.tagName.getText(source) === 'KeyboardAvoidingContainer') {
        report(node, 'KeyboardAvoidingContainer в pageSheet/formSheet — используйте components/ui/NativeModalFormShell')
      }
      if (isSheetModal(node)) inside = true
    }
    ts.forEachChild(node, (child) => visit(child, inside))
  }
  visit(source, false)
  return found
}

const collectViolations = (root = ROOT) => {
  const violations = []
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '__tests__') continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full)
        continue
      }
      if (!SOURCE.has(path.extname(entry.name))) continue
      const text = fs.readFileSync(full, 'utf8')
      if (!/Keyboard(AvoidingView|AvoidingContainer|Insets|\s*\??\.)/.test(text)) continue
      violations.push(...findViolationsInSource(text, path.relative(root, full).split(path.sep).join('/')))
    }
  }
  for (const dir of SCAN_DIRS) {
    const full = path.join(root, dir)
    if (fs.existsSync(full)) walk(full)
  }
  return violations
}

if (require.main === module) {
  const violations = collectViolations()
  if (violations.length) {
    console.error('guard:keyboard-avoidance: второй механизм клавиатуры (#5517, docs/RULES.md → «Keyboard and forms»)')
    for (const item of violations) console.error(`  ${item}`)
    process.exit(1)
  }
  console.log('guard:keyboard-avoidance: ok')
}

module.exports = { findViolationsInSource, collectViolations }
