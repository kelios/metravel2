#!/usr/bin/env node
/**
 * Native shadowColor must not come from a themed text color.
 * Dark theme text is light, so `shadowColor: colors.text` draws a light halo.
 * Use NATIVE_SHADOW_COLOR from constants/designSystem.ts.
 */
const fs = require('node:fs')
const path = require('node:path')

const ROOTS = ['app', 'components', 'screens']
const SOURCE = /\.(?:js|jsx|ts|tsx)$/
const ASSIGNMENT = /shadowColor\s*:\s*([^,\n]+)/g

const THEMED_TEXT = /^(?:colors|themedColors|themeColors)\s*\??\s*\.text\b/

const findThemedShadowColors = (source) => {
  const hits = []
  ASSIGNMENT.lastIndex = 0
  let match = ASSIGNMENT.exec(source)
  while (match) {
    // DESIGN_TOKENS.colors.text is the static light literal and stays dark.
    // useThemedColors().text flips to a light color in dark theme.
    const expr = match[1].trim().replace(/^\(+/, '')
    if (THEMED_TEXT.test(expr)) {
      const line = source.slice(0, match.index).split('\n').length
      hits.push(line)
    }
    match = ASSIGNMENT.exec(source)
  }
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
      const hits = findThemedShadowColors(fs.readFileSync(full, 'utf8'))
      for (const line of hits) failures.push(`${full}:${line}`)
    }
  }
  for (const name of ROOTS) walk(path.join(root, name))
  return failures
}

if (require.main === module) {
  const failures = scan(path.resolve(__dirname, '..'))
  if (failures.length) {
    console.error('guard:native-shadow-color failed. shadowColor must not use themed colors.text:')
    for (const failure of failures) console.error(`- ${failure}`)
    process.exit(1)
  }
  console.log('guard:native-shadow-color passed')
}

module.exports = { findThemedShadowColors, scan }
