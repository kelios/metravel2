import { buildPlaceTitleParts } from '@/components/MapPage/Map/placeTitle'
import type { CatalogPlace } from '@/utils/placesCatalog'

/**
 * Карточка места каталога и её превью вне `/places` (блок «Ещё по запросу» на
 * `/search`, #3666) называют точку и открывают её одинаково: заголовок — имя
 * места, переход — карта с фокусом на этой точке.
 */

export const MAP_FOCUS_RADIUS_KM = '5'

/**
 * Материал места, выбранный перелистыванием в карточке каталога (#3705).
 * «На карте» передаёт именно его статью и фото: карта получает точку по
 * адресу и своего перелистывания для неё не открывает.
 */
export type CatalogPlaceMapSource = {
  travelUrl: string
  pointId?: number | null
  travelId: number | null
  imageUrl: string
}

/**
 * Заголовок точки. У канонического места (`placeId`) `title` — его имя; у
 * legacy-записи бэкенд кладёт в `title` название статьи
 * (`catalog_title`, travels/services/place_catalog_service.py), а имя точки
 * берётся из `address` тем же разбором, что в попапе карты.
 */
export function getCatalogPlaceTitleParts(place: Pick<CatalogPlace, 'placeId' | 'title' | 'address'>) {
  const canonicalTitle = place.placeId != null ? place.title : undefined
  const parts = buildPlaceTitleParts({ name: canonicalTitle, address: place.address })
  return { title: canonicalTitle || parts.title || place.title, subtitle: parts.subtitle }
}

export function buildCatalogPlaceMapParams(place: CatalogPlace, source?: CatalogPlaceMapSource): Record<string, string> {
  const pointId = source ? source.pointId : place.primarySource?.pointId ?? Number(place.id)
  return {
    ...(pointId != null && Number.isSafeInteger(pointId) && pointId > 0
      ? { placeSourcePointId: String(pointId) }
      : {}),
    lat: String(place.latNumber),
    lng: String(place.lngNumber),
    radius: MAP_FOCUS_RADIUS_KM,
    // NB: no `categories` here. Passing the place category as a filter used
    // to leave the map EMPTY («Ничего не нашлось») whenever the category name
    // did not map to a filter id — including the point the user just opened.
    // The map opens unfiltered and focuses the point instead (`focusPlace=1`).
    focusPlace: '1',
    placeId: place.id,
    placeTitle: place.title,
    placeAddress: place.address || place.country || place.title,
    placeCategory: place.category,
    placeTravelUrl: source ? source.travelUrl : place.urlTravel || '',
    // Id статьи `placeTravelUrl` из каталога (#1960): карточка на карте не
    // разбирает url и не запрашивает статью по slug.
    placeTravelId: source
      ? source.travelId != null ? String(source.travelId) : ''
      : place.travelId != null ? String(place.travelId) : '',
    placeImageUrl: source ? source.imageUrl : place.travelImageThumbUrl || place.imageUrl || '',
  }
}

/** Keep source-specific navigation on the existing full path. Only the exact
 * catalog primary material is reproducible with a compact public ID. */
export function buildPublicCatalogPlaceMapParams(
  place: CatalogPlace,
  source?: CatalogPlaceMapSource,
  publicEligible = false,
): Record<string, string> {
  const numericId = Number(place.id)
  if (/^[1-9]\d{0,15}$/.test(place.id) && Number.isSafeInteger(numericId) && !source && publicEligible) {
    return { placeId: place.id }
  }
  return buildCatalogPlaceMapParams(place, source)
}

export const hasCatalogPlaceCoordinates = (place: Pick<CatalogPlace, 'latNumber' | 'lngNumber'>) =>
  Number.isFinite(place.latNumber) && Number.isFinite(place.lngNumber)

/**
 * Адрес карты с фокусом на точке — тот же, что у `router.push({ pathname: '/map', params })`.
 * Координаты у места каталога есть всегда: без них `mapCatalogItem` запись отбрасывает.
 */
export function buildCatalogPlaceMapHref(place: CatalogPlace, publicEligible = false): string {
  return `/map?${new URLSearchParams(buildPublicCatalogPlaceMapParams(place, undefined, publicEligible)).toString()}`
}
