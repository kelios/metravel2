import type { TravelCoords, TravelMediaImage } from '@/types/types'
import { normalizeMapPlaceSource, readMapPlaceMarkerFields } from '@/api/mapPlaces'
import { translate as i18nT } from '@/i18n'
import { getMediaPlaceholderData } from '@/utils/travelMediaVariants'
import { indexMediaImage } from '@/utils/mediaPlaceholderIndex'
import { isValidCoordinate } from '@/utils/coordinates'
import { buildTravelPathFromTravel } from '@/utils/routePaths'


/** Rating for a single external provider (2GIS, TripAdvisor, …). */
export type PlaceRatingSource = {
  /** Stable provider code from the backend: 2gis | tripadvisor | google | yandex | … */
  provider: string
  /** Average score 0..5, or null when the provider has no score yet. */
  value: number | null
  /** Number of reviews backing the score. */
  count: number
  /** Deep link to the place on the provider (for attribution / "open on 2GIS"). */
  url: string | null
}

/** Aggregated place rating enriched by the backend from external sources. */
export type PlaceRating = {
  /** Weighted aggregate score 0..5, or null when no source has a score. */
  value: number | null
  /** Total number of reviews across sources. */
  count: number
  /** Per-source breakdown, kept for attribution and provider deep links. */
  sources: PlaceRatingSource[]
}

export type CatalogLocality = { name: string; kind: 'settlement' | 'district' | 'region' };

export type CatalogPlace = TravelCoords & {
  id: string
  travelId: number | null
  relatedTravelId: number | null
  /** Exact article point supplied by the catalog, distinct from the grouped place id. */
  sourcePointId?: number | null
  activitiesCount?: number
  title: string
  category: string
  categoryId: number | null
  country: string
  countryCode: string
  /** Optional verified coordinate-bound locality; never inferred from article title. */
  locality?: CatalogLocality | null
  latNumber: number
  lngNumber: number
  searchText: string
  /** Present only when the backend has an external rating for this place. */
  rating: PlaceRating | null
  /**
   * Заливка полей letterbox под `contain`-снимком (#1208, docs/RULES.md): каталог
   * отдаёт манифест в `media.address_images`, откуда берутся `dominant_color` и
   * `blurhash` (последний нужен только native).
   */
  placeholderColor: string | null
  placeholderBlurhash: string | null
}

export type CatalogFacet = {
  id: number | null
  name: string
  count: number
}

export type CatalogCountryFacet = CatalogFacet & { code?: string }

export const isPlacesCountryCode = (value: string): boolean => /^[a-z]{2}$/i.test(value)

export const placesCountryValue = ({ code, name }: CatalogCountryFacet): string => code || name

export type PlacesCatalogPage = {
  places: CatalogPlace[]
  count: number
  categoryFacets: CatalogFacet[]
  countryFacets: CatalogCountryFacet[]
}

type RawCatalogCategory = { id?: unknown; name?: unknown }
type RawCatalogCountry = { code?: unknown; name?: unknown }
type RawCatalogTravel = { id?: unknown; url?: unknown; slug?: unknown; title?: unknown }
type RawCatalogImage = { thumb_url?: unknown; landscape_url?: unknown }

type RawCatalogItem = {
  id?: unknown
  place_id?: unknown
  source_count?: unknown
  activities_count?: unknown
  travel_id?: unknown
  primary_source?: { travel_id?: unknown; point_id?: unknown } | null
  urlTravel?: unknown
  title?: unknown
  address?: unknown
  category?: RawCatalogCategory | null
  country?: RawCatalogCountry | null
  locality?: unknown
  coord?: unknown
  lat?: unknown
  lng?: unknown
  search_text?: unknown
  travel?: RawCatalogTravel | null
  image?: RawCatalogImage | null
  // Rating enrichment (optional; present once the backend ships it). Both the
  // structured `rating` object and a few flat aliases are tolerated so the FE
  // does not need a redeploy if the backend shape drifts slightly.
  rating?: RawCatalogRating | number | null
  rating_value?: unknown
  rating_count?: unknown
  reviews_count?: unknown
  rating_source?: unknown
  rating_url?: unknown
}

type RawCatalogRatingSource = {
  provider?: unknown
  source?: unknown
  value?: unknown
  rating?: unknown
  count?: unknown
  reviews?: unknown
  reviews_count?: unknown
  url?: unknown
}

type RawCatalogRating = {
  value?: unknown
  rating?: unknown
  count?: unknown
  reviews_count?: unknown
  sources?: unknown
}

type RawCatalogFacet = { id?: unknown; code?: unknown; name?: unknown; count?: unknown }

export type RawPlacesCatalogResponse = {
  results?: unknown
  count?: unknown
  facets?: {
    categories?: unknown
    countries?: unknown
  } | null
}

const normalizeText = (value: unknown, fallback = ''): string => {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    return trimmed || fallback
  }
  if (value == null) return fallback
  const normalized = String(value).trim()
  return normalized || fallback
}

const parseCoordinate = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const normalized = value.replace(',', '.').trim()
    if (!normalized) return null
    const parsed = Number(normalized)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

const parseFacetId = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value.trim())
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

const parseFacetCount = (value: unknown): number => {
  const parsed = parseFacetId(value)
  return parsed != null && parsed >= 0 ? parsed : 0
}

const parseTravelId = (value: unknown): number | null => {
  const parsed = parseFacetId(value)
  return parsed != null && Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null
}

const buildRelatedTravelUrl = (
  item: RawCatalogItem,
  travelId: number | null,
  primaryArticleUrl?: string | null,
): string => {
  const topLevelUrl = normalizeText(item.urlTravel)
  if (topLevelUrl) return topLevelUrl
  if (primaryArticleUrl) return primaryArticleUrl

  const nestedUrl = normalizeText(item.travel?.url)
  if (nestedUrl) return nestedUrl

  const nestedSlug = normalizeText(item.travel?.slug)
  return buildTravelPathFromTravel({ slug: nestedSlug, id: travelId }) ?? ''
}

const readCoordinates = (
  item: RawCatalogItem,
): { lat: number; lng: number; coord: string } | null => {
  const directLat = parseCoordinate(item.lat)
  const directLng = parseCoordinate(item.lng)
  if (directLat != null && directLng != null && isValidCoordinate(directLat, directLng)) {
    return { lat: directLat, lng: directLng, coord: `${directLat},${directLng}` }
  }

  const rawCoord = normalizeText(item.coord)
  if (!rawCoord) return null
  const [firstRaw, secondRaw] = rawCoord.split(',').map((part) => part.trim())
  const first = parseCoordinate(firstRaw)
  const second = parseCoordinate(secondRaw)
  if (first == null || second == null) return null
  const firstLooksLat = Math.abs(first) <= 90
  const secondLooksLat = Math.abs(second) <= 90
  const lat = !firstLooksLat && secondLooksLat ? second : first
  const lng = !firstLooksLat && secondLooksLat ? first : second
  if (!isValidCoordinate(lat, lng)) return null
  return { lat, lng, coord: `${lat},${lng}` }
}

const isPrivateOrLocalImageHost = (host: string): boolean =>
  host === 'localhost' ||
  host === '127.0.0.1' ||
  host.endsWith('.local') ||
  /^10\./.test(host) ||
  /^192\.168\./.test(host) ||
  /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)

const normalizeImageUrl = (value: unknown): string => {
  const url = normalizeText(value)
  if (!url) return ''
  if (/^http:\/\//i.test(url)) {
    try {
      const parsed = new URL(url)
      if (!isPrivateOrLocalImageHost(parsed.hostname.toLowerCase())) {
        return url.replace(/^http:\/\//i, 'https://')
      }
    } catch {
      return url.replace(/^http:\/\//i, 'https://')
    }
  }
  return url
}

const parseScore = (value: unknown): number | null => {
  const parsed = parseCoordinate(value)
  if (parsed == null) return null
  if (parsed <= 0) return null
  // Clamp defensively to the 0..5 star scale the UI renders.
  return Math.min(5, Math.max(0, parsed))
}

const parseReviewCount = (value: unknown): number => {
  const parsed = parseCoordinate(value)
  if (parsed == null || !Number.isFinite(parsed) || parsed < 0) return 0
  return Math.floor(parsed)
}

const parseRatingSource = (raw: unknown): PlaceRatingSource | null => {
  if (!raw || typeof raw !== 'object') return null
  const source = raw as RawCatalogRatingSource
  const provider = normalizeText(source.provider ?? source.source).toLowerCase()
  if (!provider) return null
  const value = parseScore(source.value ?? source.rating)
  const count = parseReviewCount(source.count ?? source.reviews_count ?? source.reviews)
  const url = normalizeImageUrl(source.url)
  return { provider, value, count, url: url || null }
}

const parseRating = (item: RawCatalogItem): PlaceRating | null => {
  const raw = item.rating

  // Structured object form: { value, count, sources: [...] }
  if (raw && typeof raw === 'object') {
    const ratingObj = raw as RawCatalogRating
    const sources = (Array.isArray(ratingObj.sources) ? ratingObj.sources : [])
      .map(parseRatingSource)
      .filter((source): source is PlaceRatingSource => source != null)
    const value =
      parseScore(ratingObj.value ?? ratingObj.rating) ??
      // Fall back to a weighted average of source scores when no top-level value.
      (() => {
        const scored = sources.filter((source) => source.value != null)
        if (scored.length === 0) return null
        const totalWeight = scored.reduce((sum, source) => sum + Math.max(1, source.count), 0)
        const weighted = scored.reduce(
          (sum, source) => sum + (source.value as number) * Math.max(1, source.count),
          0,
        )
        return totalWeight > 0 ? Math.round((weighted / totalWeight) * 10) / 10 : null
      })()
    const count =
      parseReviewCount(ratingObj.count ?? ratingObj.reviews_count) ||
      sources.reduce((sum, source) => sum + source.count, 0)
    if (value == null && sources.length === 0) return null
    return { value, count, sources }
  }

  // Flat aliases: rating (number) + rating_count + rating_source + rating_url.
  const flatValue = parseScore(typeof raw === 'number' ? raw : item.rating_value)
  if (flatValue == null) return null
  const flatCount = parseReviewCount(item.rating_count ?? item.reviews_count)
  const provider = normalizeText(item.rating_source).toLowerCase()
  const url = normalizeImageUrl(item.rating_url)
  return {
    value: flatValue,
    count: flatCount,
    sources: provider
      ? [{ provider, value: flatValue, count: flatCount, url: url || null }]
      : [],
  }
}

export function readVerifiedCatalogLocality(raw: unknown): CatalogLocality | null {
  if (!raw || typeof raw !== 'object') return null;
  const { name, kind } = raw as Record<string, unknown>;
  if (typeof name !== 'string' || (kind !== 'settlement' && kind !== 'district' && kind !== 'region')) return null;
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 255) return null;
  for (let index = 0; index < name.length; index += 1) {
    const code = name.charCodeAt(index);
    if (code <= 31 || code === 127) return null;
  }
  return { name: trimmed, kind };
}

export function catalogLocalityLabel(place: Pick<CatalogPlace, 'locality'>): string {
  const locality = place.locality;
  if (!locality) return i18nT('map:catalogLocality.unknown');
  switch (locality.kind) {
    case 'settlement': return i18nT('map:catalogLocality.settlement', { name: locality.name });
    case 'district': return i18nT('map:catalogLocality.district', { name: locality.name });
    case 'region': return i18nT('map:catalogLocality.region', { name: locality.name });
    default: return i18nT('map:catalogLocality.unknown');
  }
}

const mapCatalogItem = (raw: unknown): CatalogPlace | null => {
  if (!raw || typeof raw !== 'object') return null
  const item = raw as RawCatalogItem

  const coords = readCoordinates(item)
  if (!coords) return null

  const id = normalizeText(item.id)
  if (!id) return null

  const address = normalizeText(item.address)
  const category = normalizeText(item.category?.name, i18nT('shared:utils.placesCatalog.drugoe_3fd100e8'))
  const categoryId = parseFacetId(item.category?.id)
  const country = normalizeText(item.country?.name, i18nT('shared:utils.placesCatalog.strana_ne_ukazana_2418b87a'))
  const countryCode = normalizeText(item.country?.code)
  const travelId = parseTravelId(item.primary_source?.travel_id) ?? parseTravelId(item.travel_id) ?? parseTravelId(item.travel?.id)
  const thumbUrl = normalizeImageUrl(item.image?.thumb_url)
  const landscapeUrl = normalizeImageUrl(item.image?.landscape_url)
  const placeFields = readMapPlaceMarkerFields(item, normalizeImageUrl)
  const primarySource = placeFields.primarySource ?? (
    placeFields.placeId != null ? normalizeMapPlaceSource({ pointId: parseTravelId(id) }) : null
  )
  const urlTravel = buildRelatedTravelUrl(item, travelId, primarySource?.articleUrl)
  const title = normalizeText(item.title, address || i18nT('map:utils.placesCatalog.mesto_bez_nazvaniya_d8d437b0'))
  const searchText = normalizeText(item.search_text).toLowerCase()
  // Манифест каталога кладёт кадры места в `media.address_images` (ключ — id
  // изображения). Карточка показывает один снимок, поэтому берём первую запись.
  const mediaEntry = Object.values(
    (item as { media?: { address_images?: Record<string, TravelMediaImage> } }).media
      ?.address_images ?? {},
  )[0]
  const placeholder = getMediaPlaceholderData(mediaEntry)
  // Тот же кадр открывается ещё и в попапе/нижней карточке места, которые получают
  // только URL. Индекс отдаёт им заливку по адресу, включая legacy-конверсию
  // `thumb_url`, которой в манифесте нет (#1208).
  indexMediaImage(mediaEntry, [thumbUrl, landscapeUrl])

  const count = item.activities_count
  const activitiesCount = typeof count === 'number' && Number.isSafeInteger(count) && count >= 0 ? count : undefined

  return {
    ...placeFields,
    ...(activitiesCount !== undefined ? { activitiesCount } : {}),
    id,
    travelId,
    relatedTravelId: travelId,
    sourcePointId: parseTravelId(item.primary_source?.point_id),
    primarySource: primarySource ? {
      ...primarySource,
      travelId: primarySource.travelId ?? travelId,
      articleTitle: primarySource.articleTitle || normalizeText(item.travel?.title),
      articleUrl: primarySource.articleUrl || urlTravel || null,
      thumbnailUrl: primarySource.thumbnailUrl || thumbUrl || null,
    } : null,
    title,
    category,
    categoryId,
    country,
    countryCode,
    locality: typeof placeFields.placeId === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(placeFields.placeId) ? readVerifiedCatalogLocality(item.locality) : null,
    latNumber: coords.lat,
    lngNumber: coords.lng,
    coord: coords.coord,
    lat: String(coords.lat),
    lng: String(coords.lng),
    address: address || undefined,
    categoryName: category,
    travelImageThumbUrl: thumbUrl,
    travelImageLandscapeUrl: landscapeUrl || undefined,
    imageUrl: thumbUrl || undefined,
    urlTravel,
    rating: parseRating(item),
    placeholderColor: placeholder.dominantColor,
    placeholderBlurhash: placeholder.blurhash,

    searchText:
      searchText ||
      [title, address, category, country].filter(Boolean).join(' ').toLowerCase(),
  }
}

const mapCategoryFacet = (raw: unknown): CatalogFacet | null => {
  if (!raw || typeof raw !== 'object') return null
  const facet = raw as RawCatalogFacet
  const name = normalizeText(facet.name)
  if (!name) return null
  return { id: parseFacetId(facet.id), name, count: parseFacetCount(facet.count) }
}

const mapCountryFacet = (raw: unknown): CatalogCountryFacet | null => {
  if (!raw || typeof raw !== 'object') return null
  const facet = raw as RawCatalogFacet
  const name = normalizeText(facet.name)
  if (!name) return null
  const code = normalizeText(facet.code).toLowerCase()
  return {
    id: null, name, count: parseFacetCount(facet.count),
    ...(isPlacesCountryCode(code) ? { code } : {}),
  }
}

export const mapPlacesCatalogResponse = (
  payload: RawPlacesCatalogResponse,
): PlacesCatalogPage => {
  const rawResults = Array.isArray(payload?.results) ? payload.results : []
  const places = rawResults
    .map(mapCatalogItem)
    .filter((place): place is CatalogPlace => place != null)

  const rawCount = parseFacetId(payload?.count)
  const count = rawCount != null && rawCount >= 0 ? rawCount : places.length

  const categoryFacets = (Array.isArray(payload?.facets?.categories) ? payload.facets.categories : [])
    .map(mapCategoryFacet)
    .filter((facet): facet is CatalogFacet => facet != null)

  const countryFacets = (Array.isArray(payload?.facets?.countries) ? payload.facets.countries : [])
    .map(mapCountryFacet)
    .filter((facet): facet is CatalogCountryFacet => facet != null)

  return { places, count, categoryFacets, countryFacets }
}
