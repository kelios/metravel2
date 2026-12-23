import { normalizeDepartureOrigin, type DepartureOrigin } from '@/utils/departureOrigin'

export const CATALOG_RADIUS_KEYS = ['max_distance_km', 'from', 'from_lat', 'from_lng'] as const
export const CATALOG_RADIUS_PRESETS = [50, 100, 200, 500] as const

export function normalizeCatalogRadius(value: unknown): string | undefined {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+(?:\.\d+)?$/.test(value))) return undefined
  const km = Number(value)
  const canonical = String(km)
  return Number.isFinite(km) && km > 0 && km <= 1000 && !canonical.includes('e') ? canonical : undefined
}

/** Explicit named city only. Canonical five-decimal coordinates match share URL precision. */
export function normalizeCatalogRadiusCity(value: unknown): DepartureOrigin | null {
  const city = normalizeDepartureOrigin(value)
  if (!city) return null
  for (let index = 0; index < city.name.length; index += 1) {
    const code = city.name.charCodeAt(index)
    if (code <= 31 || code === 127) return null
  }
  return { name: city.name, lat: Number(city.lat.toFixed(5)), lng: Number(city.lng.toFixed(5)) }
}

export function catalogRadiusCityKey(value: unknown): string | null {
  const city = normalizeCatalogRadiusCity(value)
  return city ? JSON.stringify([city.name, city.lat, city.lng]) : null
}

export function catalogRadiusWire(km: unknown, city: unknown): Record<string, string> {
  const limit = normalizeCatalogRadius(km)
  const origin = normalizeCatalogRadiusCity(city)
  return limit && origin ? { max_distance_km: limit, from: origin.name, from_lat: String(origin.lat), from_lng: String(origin.lng) } : {}
}

export function readCatalogRadiusWire(source: Record<string, unknown>): Record<string, string> {
  return catalogRadiusWire(source.max_distance_km, { name: source.from, lat: source.from_lat, lng: source.from_lng })
}
