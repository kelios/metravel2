/**
 * @jest-environment node
 *
 * #4449 — прямой поиск публичного Nominatim (`/search`) из клиента запрещён:
 * правила OSMF не разрешают автодополнение на nominatim.openstreetmap.org
 * (потолок 1 запрос/с на всё приложение). Поиск по вводу — только свой шлюз
 * `api/addressSearch.ts` (`POST /api/routing/address-search/`, #4320/#4118).
 *
 * 1. В клиентском коде нет идентификатора `nominatimSearch` и адреса
 *    `nominatim…/search`: ни основным путём, ни запасным.
 * 2. Клиент Nominatim (`api/external/nominatim.ts`) экспортирует только
 *    обратный геокод — одиночный запрос по действию пользователя правилами
 *    разрешён (#4449, п. 2).
 *
 * Страж судит код без комментариев и сам проверен на синтетическом нарушении.
 */
import * as fs from 'fs'
import * as path from 'path'

const ROOT = path.resolve(__dirname, '..', '..')
const SRC_DIRS = ['app', 'api', 'components', 'constants', 'context', 'hooks', 'screens', 'services', 'stores', 'ui', 'utils']
const NOMINATIM_CLIENT = 'api/external/nominatim.ts'

export const FORBIDDEN_IDENTIFIER = /\bnominatimSearch\b/
export const FORBIDDEN_SEARCH_URL = /nominatim\.openstreetmap\.org\/search\b|\$\{BASE\}\/search\b/

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1')
}

function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.') || entry.name === '__tests__') continue
      walk(full, out)
    } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      out.push(full)
    }
  }
  return out
}

const rel = (file: string) => path.relative(ROOT, file).split(path.sep).join('/')

export function findViolations(source: string): string[] {
  const code = stripComments(source)
  const found: string[] = []
  if (FORBIDDEN_IDENTIFIER.test(code)) found.push('nominatimSearch')
  if (FORBIDDEN_SEARCH_URL.test(code)) found.push('nominatim /search URL')
  return found
}

const exportedFunctions = (source: string): string[] =>
  Array.from(stripComments(source).matchAll(/export\s+(?:async\s+)?function\s+(\w+)/g), (match) => match[1]).sort()

describe('address search governance: no client-side Nominatim search (#4449)', () => {
  it('the guard catches a synthetic violation and ignores comments', () => {
    expect(findViolations("import { nominatimSearch } from '@/api/external/nominatim'")).toEqual(['nominatimSearch'])
    expect(findViolations("fetch('https://nominatim.openstreetmap.org/search?q=Minsk')")).toEqual(['nominatim /search URL'])
    expect(findViolations('return fetch(`${BASE}/search?${params}`)')).toEqual(['nominatim /search URL'])
    expect(findViolations('// nominatimSearch was removed in #4449')).toEqual([])
    expect(findViolations("fetch('https://nominatim.openstreetmap.org/reverse?lat=1&lon=2')")).toEqual([])
  })

  it('client code never calls the public Nominatim search', () => {
    const offenders = SRC_DIRS.flatMap((dir) => walk(path.join(ROOT, dir)))
      .map((file) => ({ file: rel(file), found: findViolations(fs.readFileSync(file, 'utf8')) }))
      .filter(({ found }) => found.length > 0)
    expect(offenders).toEqual([])
  })

  it('the Nominatim client exports only reverse geocoding', () => {
    const source = fs.readFileSync(path.join(ROOT, NOMINATIM_CLIENT), 'utf8')
    expect(exportedFunctions(source)).toEqual(['nominatimReverse'])
  })
})
