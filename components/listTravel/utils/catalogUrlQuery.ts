import { catalogRadiusWire } from '@/utils/catalogCityRadius'
import { applyDepartureOriginToSearchParams } from '@/utils/departureOrigin'
import { normalizeVerifiedTrackSelection } from '@/utils/catalogVerifiedTrack'
import { normalizeDurationRange } from '@/utils/catalogDurationRange'
/**
 * #3569: адрес каталога — зеркало его условий. Каталог читает фильтры из query
 * (`buildListTravelInitialFilter`), а пишет их сюда через `history.replaceState`
 * мимо роутера. Писатель обязан покрывать ровно те ключи, что читает читатель:
 * иначе снятое на экране условие остаётся в ссылке и возвращается после
 * перезагрузки (сброс с чипа главной «У воды»).
 *
 * Чужие параметры (`page`, utm и т.п.) не трогаются.
 */

import { normalizeCatalogSortValue } from './catalogSort'
import { normalizeContentLocaleSelection } from '@/utils/contentLocaleSelection'

type CatalogUrlArrayKey =
  | 'categories'
  | 'categoryTravelAddress'
  | 'companions'
  | 'complexity'
  | 'countries'
  | 'duration'
  | 'duration_range'
  | 'content_locale'
  | 'month'
  | 'over_nights_stay'
  | 'transports'

/** Ключ фильтра → его каноническое имя в адресе и алиасы, которые читатель тоже принимает. */
const ARRAY_KEYS: ReadonlyArray<{ key: CatalogUrlArrayKey; aliases: readonly string[] }> = [
  { key: 'categories', aliases: [] },
  { key: 'categoryTravelAddress', aliases: ['category_travel_address', 'category__travel__address'] },
  { key: 'companions', aliases: [] },
  { key: 'complexity', aliases: [] },
  { key: 'countries', aliases: [] },
  { key: 'duration', aliases: [] },
  { key: 'duration_range', aliases: [] },
  { key: 'content_locale', aliases: ['content__locale'] },
  { key: 'month', aliases: [] },
  { key: 'over_nights_stay', aliases: ['over__nights__stay'] },
  { key: 'transports', aliases: [] },
]

/** Все ключи адреса, которые писатель ведёт (стирает или переписывает). */
export const CATALOG_URL_WRITTEN_KEYS: readonly string[] = [
  ...ARRAY_KEYS.flatMap(({ key, aliases }) => [key, ...aliases]),
  'sort',
  'search',
  'year',
  'without_car',
  'has_verified_track',
  'max_distance_km',
  'max__distance__km',
  // The radius writer updates the existing independent city keys only when bound.
  'from', 'from_lat', 'from_lng', 'from__lat', 'from__lng',
]

export { isCatalogUrlSyncPath } from '@/utils/catalogPaths'

export type CatalogUrlState = {
  filter: Partial<Record<CatalogUrlArrayKey | 'sort' | 'year' | 'without_car' | 'has_verified_track' | 'max_distance_km' | 'radius_origin', unknown>>
  search: string
}

const serializeList = (value: unknown): string => {
  if (!Array.isArray(value)) return ''
  return value
    .map((item) => (typeof item === 'number' ? String(item) : typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean)
    .join(',')
}

const setOrDelete = (params: URLSearchParams, key: string, value: string): boolean => {
  const current = params.get(key)
  if (value) {
    if (current === value && params.getAll(key).length === 1) return false
    params.set(key, value)
    return true
  }
  if (!params.has(key)) return false
  params.delete(key)
  return true
}

/**
 * Переписывает query под текущие условия каталога. Возвращает `true`, если
 * адрес изменился. Пустое условие удаляет ключ вместе с его алиасами.
 */
export function applyCatalogStateToSearchParams(params: URLSearchParams, state: CatalogUrlState): boolean {
  let changed = false

  for (const { key, aliases } of ARRAY_KEYS) {
    for (const alias of aliases) {
      if (params.has(alias)) {
        params.delete(alias)
        changed = true
      }
    }
    changed = setOrDelete(params, key, serializeList(key === 'content_locale' ? normalizeContentLocaleSelection(state.filter[key]) : key === 'duration_range' ? normalizeDurationRange(state.filter[key]) : state.filter[key])) || changed
  }

  changed = setOrDelete(params, 'has_verified_track', normalizeVerifiedTrackSelection(state.filter.has_verified_track) ?? '') || changed
  if (params.has('max__distance__km')) { params.delete('max__distance__km'); changed = true }
  const radius = catalogRadiusWire(state.filter.max_distance_km, state.filter.radius_origin)
  changed = setOrDelete(params, 'max_distance_km', radius.max_distance_km ?? '') || changed
  if (radius.max_distance_km) {
    for (const key of ['from__lat', 'from__lng']) {
      if (params.has(key)) { params.delete(key); changed = true }
    }
    changed = applyDepartureOriginToSearchParams(params, { name: radius.from, lat: Number(radius.from_lat), lng: Number(radius.from_lng) }) || changed
  }
  const sort = normalizeCatalogSortValue(state.filter.sort)
  changed = setOrDelete(params, 'sort', sort) || changed
  const year = typeof state.filter.year === 'string' ? state.filter.year.trim() : ''
  changed = setOrDelete(params, 'year', year) || changed
  // #3576: «Без машины» — флаг, в адресе `without_car=1`.
  changed = setOrDelete(params, 'without_car', state.filter.without_car === true ? '1' : '') || changed
  changed = setOrDelete(params, 'search', state.search.trim()) || changed

  return changed
}
