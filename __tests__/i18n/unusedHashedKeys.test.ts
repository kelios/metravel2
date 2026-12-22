import fs from 'fs'
import path from 'path'

// Каталоги be/uk/pl/en уходят в веб-сборку целиком, поэтому читатель качает и
// ключ без единого вызова (#4356). Хеш в конце ключа уникален: если его
// нет ни в одном исходнике, ключ никто не читает — в том числе динамически.
const ROOT = path.resolve(__dirname, '../..')
const CATALOG = 'i18n/locales/ru/generated'
const SKIPPED = new Set(['node_modules', 'locales', 'dist', 'build', 'Pods'])
const SOURCE_DIRS = [
  '__tests__', 'api', 'app', 'components', 'config', 'constants', 'context', 'e2e',
  'hooks', 'i18n', 'screens', 'scripts', 'services', 'stores', 'ui', 'utils',
]

const readSources = (dir: string): string[] => {
  const absolute = path.join(ROOT, dir)
  if (!fs.existsSync(absolute)) return []
  return fs.readdirSync(absolute, { withFileTypes: true }).flatMap((entry) => {
    const relative = path.join(dir, entry.name)
    if (entry.isDirectory()) return SKIPPED.has(entry.name) ? [] : readSources(relative)
    return /\.(tsx?|m?js|cjs|json)$/.test(entry.name) ? [fs.readFileSync(path.join(ROOT, relative), 'utf8')] : []
  })
}

describe('hashed translation keys', () => {
  it('every key with a content hash is referenced by code', () => {
    const referenced = new Set<string>()
    for (const source of SOURCE_DIRS.flatMap(readSources)) {
      for (const hash of source.match(/(?<![0-9a-f])[0-9a-f]{8}(?![0-9a-f])/g) ?? []) referenced.add(hash)
    }
    const keys = fs.readdirSync(path.join(ROOT, CATALOG)).flatMap((file) =>
      [...fs.readFileSync(path.join(ROOT, CATALOG, file), 'utf8').matchAll(
        /^\s*"([^"]+_([0-9a-f]{8})(?:_(?:zero|one|two|few|many|other))?)":/gm,
      )],
    )
    // Нижняя граница: смена формата каталога не должна сделать проверку пустой.
    expect(keys.length).toBeGreaterThan(1000)
    expect(keys.filter(([, , hash]) => !referenced.has(hash)).map(([, key]) => key)).toEqual([])
  })
})
