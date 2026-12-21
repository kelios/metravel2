/**
 * #3847 (ROUTE-BUNDLE-001): every `import()` target is its own release file, and the
 * export holds `all.maxFiles` with only a few files to spare. Lazy parts that mount
 * together therefore load through one group module that re-exports them. A direct
 * `import()` of a member brings its separate file back without touching any pin
 * until the build runs; this contract fails first, at the source.
 */
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(__dirname, '../..')

const GROUP_MODULES = [
  'components/layout/rootIdleRuntimeModules.ts',
  'components/layout/rootIdleChromeModules.ts',
  'components/layout/rootFirstChromeModules.ts',
  'components/travel/details/travelPageDeferredWidgets.ts',
  'components/travel/details/travelAccessibilityModules.tsx',
  'components/home/homeRouteRailSections.ts',
  'components/quests/questCityLandingWidgets.ts',
  'screens/tabs/questCatalogNarrowedModules.ts',
  'screens/tabs/questCatalogGeoModules.ts',
  'components/games/slot/gamesEmbedModules.ts',
  'components/games/gameInteractiveModules.web.ts',
]

const SOURCE_DIRS = ['app', 'components', 'context', 'hooks', 'screens', 'utils', 'api']
const SOURCE_FILE = /\.(ts|tsx)$/
const REEXPORT = /export\s+\{[^}]*\}\s+from\s+['"]([^'"]+)['"]/g
// `typeof import('…')` is a type position: it emits no chunk.
const DYNAMIC_IMPORT = /(?<!typeof\s+)\bimport\(\s*['"]([^'"]+)['"]\s*\)/g

const stripExtension = (file: string) => file.replace(/(\.web|\.native)?\.(ts|tsx|js|jsx)$/, '')

function resolveSpecifier(specifier: string, fromFile: string): string | null {
  if (specifier.startsWith('@/')) return stripExtension(path.join(root, specifier.slice(2)))
  if (specifier.startsWith('.')) return stripExtension(path.resolve(path.dirname(fromFile), specifier))
  return null
}

function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else if (SOURCE_FILE.test(entry.name)) out.push(full)
  }
  return out
}

function groupMembers() {
  const members = new Map<string, string>()
  for (const group of GROUP_MODULES) {
    const file = path.join(root, group)
    const source = fs.readFileSync(file, 'utf8')
    const found = [...source.matchAll(REEXPORT)].map((match) => resolveSpecifier(match[1], file))
    expect(found.length).toBeGreaterThan(1)
    for (const member of found) if (member) members.set(member, group)
  }
  return members
}

describe('lazy chunk groups (#3847)', () => {
  it('every group module re-exports at least two lazy parts', () => {
    expect(groupMembers().size).toBeGreaterThanOrEqual(GROUP_MODULES.length * 2)
  })

  it('no source file imports a group member through its own import()', () => {
    const members = groupMembers()
    const groupFiles = new Set(GROUP_MODULES.map((group) => path.join(root, group)))
    const offenders: string[] = []
    for (const file of SOURCE_DIRS.flatMap((dir) => walk(path.join(root, dir)))) {
      if (groupFiles.has(file)) continue
      const source = fs.readFileSync(file, 'utf8')
      for (const match of source.matchAll(DYNAMIC_IMPORT)) {
        const target = resolveSpecifier(match[1], file)
        const group = target ? members.get(target) : undefined
        if (group) offenders.push(`${path.relative(root, file)} → ${match[1]} (load it via ${group})`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('keeps the small worksheet on its opened activity route and the pure detail validator synchronous', () => {
    const worksheet = stripExtension(path.join(root, 'components/games/GameWorksheetPage.tsx'))
    const detail = stripExtension(path.join(root, 'components/games/gameActivityDetail.ts'))
    const worksheetImporters: string[] = []
    const dynamic: string[] = []
    const STATIC_IMPORT = /\b(?:import|export)\s+[\w*$,\s{}]+\s+from\s+['"]([^'"]+)['"]/g
    for (const file of SOURCE_DIRS.flatMap((dir) => walk(path.join(root, dir)))) {
      const source = fs.readFileSync(file, 'utf8')
      for (const match of source.matchAll(STATIC_IMPORT)) {
        if (resolveSpecifier(match[1], file) === worksheet) worksheetImporters.push(path.relative(root, file))
      }
      for (const match of source.matchAll(DYNAMIC_IMPORT)) {
        const target = resolveSpecifier(match[1], file)
        if (target === worksheet || target === detail) dynamic.push(path.relative(root, file))
      }
    }
    expect(worksheetImporters).toEqual(['components/games/GameActivityScreen.tsx'])
    expect(dynamic).toEqual([])
    expect(fs.readFileSync(path.join(root, 'components/games/gameActivityApi.ts'), 'utf8'))
      .toContain("import { parseGameActivityDetail } from './gameActivityDetail'")
  })

  it.each([
    'components/games/slot/gamesEmbedModules.ts',
    'components/games/gameInteractiveModules.web.ts',
  ])('%s is loaded only from web files', (groupFile) => {
    // A shared or native import would put web-only surfaces into the native bundle.
    const group = stripExtension(path.join(root, groupFile))
    const offenders: string[] = []
    for (const file of SOURCE_DIRS.flatMap((dir) => walk(path.join(root, dir)))) {
      if (/\.web\.(ts|tsx)$/.test(file)) continue
      for (const match of fs.readFileSync(file, 'utf8').matchAll(DYNAMIC_IMPORT)) {
        if (resolveSpecifier(match[1], file) === group) offenders.push(path.relative(root, file))
      }
    }
    expect(offenders).toEqual([])
  })
})
