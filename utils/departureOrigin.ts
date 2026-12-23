/**
 * #3567: «Откуда едем» — город отправления, от которого каталог и карта
 * считают расстояния. Это отдельное условие, а не текстовый поиск по месту:
 * выбор Кракова не должен фильтровать места по слову «Kraków».
 *
 * Порядок источников (решает `resolveDepartureOrigin` у потребителя):
 * адрес страницы → сохранённый выбор → разрешённая геопозиция → нет точки.
 * Явный выбор человека важнее геопозиции: живу в Минске, а еду из Кракова.
 *
 * В адресе город хранится тремя параметрами: `from` (подпись), `from_lat`,
 * `from_lng`. Без координат подпись не используется — геокодер не нужен,
 * ссылка воспроизводит ту же точку.
 */

export type DepartureOrigin = {
  name: string
  lat: number
  lng: number
}

export const DEPARTURE_ORIGIN_URL_KEYS = ['from', 'from_lat', 'from_lng', 'from__lat', 'from__lng'] as const

const MAX_NAME_LENGTH = 80
const COORD_PRECISION = 5

const toNumber = (value: unknown): number => (typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN)

export function normalizeDepartureOrigin(value: unknown): DepartureOrigin | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as { name?: unknown; lat?: unknown; lng?: unknown }
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, MAX_NAME_LENGTH) : ''
  const lat = toNumber(raw.lat)
  const lng = toNumber(raw.lng)
  if (!name || !Number.isFinite(lat) || !Number.isFinite(lng)) return null
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null
  return { name, lat, lng }
}

/** Короткая подпись из ответа геокодера: «Kraków, województwo małopolskie, Polska» → «Kraków». */
export function departureOriginNameFromLabel(label: string): string {
  return String(label ?? '').split(',')[0].trim()
}

const firstValue = (value: string | string[] | null | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value ?? undefined

/** Город из query: `URLSearchParams` (web) или объект параметров роутера. */
export function readDepartureOriginFromParams(
  params: URLSearchParams | Record<string, string | string[] | undefined>,
): DepartureOrigin | null {
  const get = (key: string) =>
    params instanceof URLSearchParams ? params.get(key) ?? undefined : firstValue(params[key])
  return normalizeDepartureOrigin({ name: get('from'), lat: get('from_lat') ?? get('from__lat'), lng: get('from_lng') ?? get('from__lng') })
}

/** Пишет город в query или убирает канонические ключи и алиасы. Возвращает `true`, если адрес изменился. */
export function applyDepartureOriginToSearchParams(params: URLSearchParams, origin: DepartureOrigin | null): boolean {
  const next: Record<string, string> = origin
    ? {
        from: origin.name,
        from_lat: origin.lat.toFixed(COORD_PRECISION),
        from_lng: origin.lng.toFixed(COORD_PRECISION),
      }
    : {}
  let changed = false
  for (const key of DEPARTURE_ORIGIN_URL_KEYS) {
    const value = next[key]
    if (value) {
      if (params.get(key) !== value || params.getAll(key).length !== 1) {
        params.set(key, value)
        changed = true
      }
    } else if (params.has(key)) {
      params.delete(key)
      changed = true
    }
  }
  return changed
}

export function isSameDepartureOrigin(a: DepartureOrigin | null, b: DepartureOrigin | null): boolean {
  if (!a || !b) return a === b
  return a.name === b.name && Math.abs(a.lat - b.lat) < 1e-5 && Math.abs(a.lng - b.lng) < 1e-5
}
