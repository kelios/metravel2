/**
 * #4442: production web drops source indentation from markup template literals
 * of the listed paths; everything else reaches the bundle unchanged.
 */
import path from 'path'
import { transformSync } from '@babel/core'

const plugin = require('../../scripts/lib/babelMarkupLiteralWhitespace.js')

const ROOT = path.resolve(__dirname, '../..')

const transform = (code: string, relative: string) => transformSync(code, {
  babelrc: false,
  configFile: false,
  filename: path.join(ROOT, relative),
  plugins: [[plugin, { projectRoot: ROOT }]],
})!.code!

// Evaluates the emitted expression so the test checks the cooked value, not printing.
const valueOf = (code: string, relative: string, scope: Record<string, unknown> = {}) => {
  const emitted = transform(`module.exports = ${code}`, relative)
  const mod = { exports: undefined as unknown }
  new Function('module', ...Object.keys(scope), emitted)(mod, ...Object.values(scope))
  return mod.exports
}

describe('babelMarkupLiteralWhitespace', () => {
  const PDF = 'services/pdf-export/generators/v2/runtime/coverPage.ts'

  it('collapses indentation after newlines and keeps the newline itself', () => {
    const source = '`\n      <div style="\n        color: red;\n\t\tmargin: 0;\n      ">${title}</div>\n    `'
    expect(valueOf(source, PDF, { title: 'Минск' })).toBe(
      '\n<div style="color: red;margin: 0;">Минск</div>\n',
    )
  })

  it('never touches interpolated values, even when they carry indentation', () => {
    const caption = 'строка\n    с отступом'
    expect(valueOf('`<pre>\n  ${caption}</pre>`', PDF, { caption })).toBe(`<pre>\n${caption}</pre>`)
  })

  it('keeps escapes, backticks and placeholders literal in the rewritten quasi', () => {
    // Source text: `a\\b \${x} \u0041<newline>    \`q\``
    const source = '`a\\\\b \\${x} \\u0041\n    \\`q\\``'
    expect(valueOf(source, PDF)).toBe('a\\b ${x} A\n`q`')
  })

  it('drops block comments that start a line or follow a CSS/HTML delimiter', () => {
    const source = '`/* lead */.a{color:red;/* «пояснение»\n   на две строки */}\n<style>/* x */.b{}</style>`'
    expect(valueOf(source, PDF)).toBe('.a{color:red;}\n<style>.b{}</style>')
  })

  it('joins CSS declarations but keeps line breaks between rules, tags and text', () => {
    const source = '`.a {\n  color: red;\n  --gap: 2px;\n}\n.b {}\n<p>a;\nb</p>\n<i>x</i>`'
    expect(valueOf(source, PDF)).toBe('.a {color: red;\n--gap: 2px;}\n.b {}\n<p>a;\nb</p>\n<i>x</i>')
  })

  it('keeps `/*` inside values and comments that span a placeholder', () => {
    expect(valueOf('`<input accept="image/*">`', PDF)).toBe('<input accept="image/*">')
    expect(valueOf('`a{ /* ${note} */ }`', PDF, { note: 'n' })).toBe('a{ /* n */ }')
  })

  it('leaves files outside the markup list unchanged', () => {
    const source = '`\n    keep\n  `'
    expect(valueOf(source, 'utils/routeExport/kml.ts')).toBe('\n    keep\n  ')
    expect(valueOf(source, 'components/quests/QuestWizard.tsx')).toBe('\n    keep\n  ')
  })

  it('matches exact file entries and directory prefixes only', () => {
    expect(plugin.isMarkupLiteralFile(path.join(ROOT, 'components/quests/QuestPrintable.tsx'), ROOT)).toBe(true)
    expect(plugin.isMarkupLiteralFile(path.join(ROOT, 'components/quests/QuestPrintableExtra.tsx'), ROOT)).toBe(false)
    expect(plugin.isMarkupLiteralFile(path.join(ROOT, 'components/quests/printable/styles.ts'), ROOT)).toBe(true)
    expect(plugin.isMarkupLiteralFile(path.join(ROOT, 'node_modules/services/pdf-export/x.js'), ROOT)).toBe(false)
  })

  it('skips tagged templates, whose tag reads the raw strings', () => {
    const source = 'String.raw`\n    raw`'
    expect(valueOf(source, PDF)).toBe('\n    raw')
  })
})
