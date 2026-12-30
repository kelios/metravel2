import fs from 'fs'
import path from 'path'

import { createKeyUsage } from '@/__tests__/helpers/localeKeyUsage'
import { resources } from '@/i18n/resources'

// Каталоги be/uk/pl/en уходят в веб-сборку целиком, поэтому читатель качает и
// ключ без единого вызова (#4356, #5540). Проверяются все словари и все ключи: с хешем
// и без него, сгенерированные и ручные. Вызов из теста ключ не держит.
const ROOT = path.resolve(__dirname, '../..')
const SKIPPED = new Set(['__tests__', '__mocks__', 'node_modules', 'locales', 'dist', 'build', 'Pods'])
const SOURCE_DIRS = [
  'api', 'app', 'components', 'config', 'constants', 'context', 'data', 'hooks', 'i18n', 'plugins',
  'screens', 'scripts', 'services', 'stores', 'types', 'ui', 'utils', 'workers',
]

const readSources = (dir: string): Array<{ file: string; text: string }> => {
  const absolute = path.join(ROOT, dir)
  if (!fs.existsSync(absolute)) return []
  return fs.readdirSync(absolute, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name)
    if (entry.isDirectory()) return SKIPPED.has(entry.name) ? [] : readSources(file)
    return /\.(tsx?|m?js|cjs|json)$/.test(entry.name) ? [{ file, text: fs.readFileSync(path.join(ROOT, file), 'utf8') }] : []
  })
}

describe('translation keys without callers', () => {
  it('every runtime key is referenced by production code', () => {
    const keys = Object.entries(resources.ru).flatMap(([namespace, dictionary]) =>
      Object.keys(dictionary).map((key) => [namespace, key] as const),
    )
    // Нижняя граница: смена формата каталога не должна сделать проверку пустой.
    expect(keys.length).toBeGreaterThan(9000)
    const isUsed = createKeyUsage(SOURCE_DIRS.flatMap(readSources), Object.keys(resources.ru))
    expect(keys.filter(([namespace, key]) => !isUsed(namespace, key)).map((pair) => pair.join(':'))).toEqual([])
  })

  const usage = (text: string) => createKeyUsage([{ file: 'a.tsx', text }], ['travel', 'offline'])

  it.each([
    ['whole key', "t('travel:list.title_1a2b3c4d')", 'travel', 'list.title_1a2b3c4d'],
    ['plural form', "t('travel:list.days', { count })", 'travel', 'list.days_few'],
    ['template', 't(`travel:list.sort.${id}`)', 'travel', 'list.sort.name'],
    ['template with a tail', 't(`travel:list.${id}.title`)', 'travel', 'list.sort.title'],
    ['concatenation', "t('travel:list.sort.' + id)", 'travel', 'list.sort.name'],
    ['concatenation through a constant', "const KEY = 'travel:list.sort.'\nt(KEY + id)", 'travel', 'list.sort.name'],
    ['short name next to its namespace', "const o = (key) => t(`offline:${key}`)\no('saved')", 'offline', 'saved'],
  ])('sees a call: %s', (_label, text, namespace, key) => {
    expect(usage(text)(namespace, key)).toBe(true)
  })

  it.each([
    ['prefix that stops in the middle of a name', "t('travel:list.so')", 'travel', 'list.sort.name'],
    ['template with the namespace alone', 't(`travel:${key}`)', 'travel', 'list.title'],
    ['comment', "// travel:list.title\nt('travel:list.other')", 'travel', 'list.title'],
    ['same word without the namespace', "t('travel:list.other')\nconst a = 'saved'", 'offline', 'saved'],
    ['other namespace', "t('offline:title')", 'travel', 'title'],
  ])('does not take for a call: %s', (_label, text, namespace, key) => {
    expect(usage(text)(namespace, key)).toBe(false)
  })
})
