/** Shared location identity; labels are local display/search text, not canonical IDs. */
export type NearLocationQuery = {
  cityName?: string | null
  countryName?: string | null
  countryCode?: string | null
  coords?: Array<{ lat: number; lng: number }>
}

export type NearLocationParams = {
  city?: string | null
  country?: string | null
  country_code?: string | null
  lat?: number | null
  lng?: number | null
  limit?: number | null
}

type NearLocationTarget = 'quest' | 'travel'

export function firstNearLocationCoord(coords: NearLocationQuery['coords']): { lat: number; lng: number } | null {
  if (!Array.isArray(coords)) return null
  for (const coord of coords) {
    if (Number.isFinite(coord?.lat) && Number.isFinite(coord?.lng)) return coord
  }
  return null
}

export function toNearLocationParams(query: NearLocationQuery, target: NearLocationTarget, limit?: number): NearLocationParams {
  const coord = firstNearLocationCoord(query.coords)
  return {
    city: query.cityName ?? undefined,
    country: query.countryName ?? undefined,
    // Preserve endpoint-specific country-code support and current wire contracts.
    ...(target === 'quest' ? { country_code: query.countryCode ?? undefined } : {}),
    lat: coord?.lat,
    lng: coord?.lng,
    limit,
  }
}

export function nearLocationKey(query: NearLocationQuery, limit?: number, exactCoords = false): string {
  const coord = firstNearLocationCoord(query.coords)
  return [
    query.cityName ?? '', query.countryName ?? '', query.countryCode ?? '',
    coord ? (exactCoords ? `${coord.lat},${coord.lng}` : `${coord.lat.toFixed(4)},${coord.lng.toFixed(4)}`) : '',
    limit ?? '',
  ].join('|')
}

export function hasNearLocation(query: NearLocationQuery): boolean {
  return Boolean(query.cityName?.trim() || query.countryName?.trim() || firstNearLocationCoord(query.coords))
}

export function buildNearLocationQuery(params: NearLocationParams, target: NearLocationTarget): string {
  const search = new URLSearchParams()
  const city = params.city?.trim()
  const country = params.country?.trim()
  const countryCode = params.country_code?.trim()
  if (city) search.set('city', city)
  if (country) search.set('country', country)
  if (target === 'quest' && countryCode) search.set('country_code', countryCode)
  if (typeof params.lat === 'number' && Number.isFinite(params.lat)) search.set('lat', String(params.lat))
  if (typeof params.lng === 'number' && Number.isFinite(params.lng)) search.set('lng', String(params.lng))
  if (typeof params.limit === 'number' && Number.isFinite(params.limit)) search.set('limit', String(params.limit))
  return search.toString()
}
