/**
 * Web inlines every used catalog key at build time (`i18n/babel-inline-plugin.js`) and runs
 * the light `*.web.ts(x)` i18n runtime; the i18next core is native/Jest only. One stray
 * runtime import of `react-i18next` from a shared screen module pulled i18next and
 * react-i18next (~75 KB raw) into the web release through `components/trips/TripsPageSeo.tsx`,
 * with no pin noticing until the total budget ran out. A module may import the i18next
 * packages at runtime only where web never resolves it: a `.native` file, or a file shadowed
 * by its own `.web` sibling. Locale re-render on web and native comes from the injected
 * `useLocaleRevision()` (`i18n/babel-reactive-locale-plugin.js`), not from `useTranslation()`.
 */
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(__dirname, '../..')
const SOURCE_DIRS = ['app', 'components', 'context', 'hooks', 'screens', 'utils', 'api', 'stores', 'services', 'i18n']
const SOURCE_FILE = /\.(ts|tsx|js|jsx)$/
const I18NEXT_PACKAGE = /^(?:i18next|react-i18next)(?:\/.*)?$/
// Static `import … from`, side-effect `import '…'`, `export … from`, `require('…')` and `import('…')`.
const RUNTIME_IMPORT =
  /(?:^|[\n;])\s*(import|export)\s+(type\s+)?(?:[^'";]*?\sfrom\s+)?['"]([^'"]+)['"]|\brequire\(\s*['"]([^'"]+)['"]\s*\)|(?<!typeof\s+)\bimport\(\s*['"]([^'"]+)['"]\s*\)/g

function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else if (SOURCE_FILE.test(entry.name) && !/\.d\.ts$/.test(entry.name)) out.push(full)
  }
  return out
}

function hasWebSibling(file: string): boolean {
  const base = file.replace(/\.(ts|tsx|js|jsx)$/, '')
  return ['.web.ts', '.web.tsx', '.web.js', '.web.jsx'].some((ext) => fs.existsSync(`${base}${ext}`))
}

function runtimeI18nextImports(source: string): string[] {
  const found: string[] = []
  for (const match of source.matchAll(RUNTIME_IMPORT)) {
    const typeOnly = Boolean(match[2])
    const specifier = match[3] ?? match[4] ?? match[5]
    if (!typeOnly && specifier && I18NEXT_PACKAGE.test(specifier)) found.push(specifier)
  }
  return found
}

describe('web i18n runtime boundary', () => {
  it('recognises runtime and type-only imports', () => {
    expect(runtimeI18nextImports("import { useTranslation } from 'react-i18next';")).toEqual(['react-i18next'])
    expect(runtimeI18nextImports("import { createInstance } from 'i18next'")).toEqual(['i18next'])
    expect(runtimeI18nextImports("import type { i18n } from 'i18next'")).toEqual([])
    expect(runtimeI18nextImports("const x = require('react-i18next')")).toEqual(['react-i18next'])
    expect(runtimeI18nextImports("type T = typeof import('i18next')")).toEqual([])
    expect(runtimeI18nextImports("import { translate } from '@/i18n'")).toEqual([])
  })

  it('imports i18next packages only from modules web never resolves', () => {
    const offenders: string[] = []
    for (const file of SOURCE_DIRS.flatMap((dir) => walk(path.join(root, dir)))) {
      const nativeOnly = /\.native\.(ts|tsx|js|jsx)$/.test(file)
      const shadowedOnWeb = !/\.web\.(ts|tsx|js|jsx)$/.test(file) && hasWebSibling(file)
      if (nativeOnly || shadowedOnWeb) continue
      const imports = runtimeI18nextImports(fs.readFileSync(file, 'utf8'))
      if (imports.length) offenders.push(`${path.relative(root, file)} → ${imports.join(', ')}`)
    }
    expect(offenders).toEqual([])
  })
})
