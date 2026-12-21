import type { AddressSearchResult } from '@/api/addressSearch'
import { reverseGeocodePoint, type LocationSearchResult, type ReverseGeocodePointResult } from '@/api/geoQueries'
import { getReverseGeocodeCountry } from './stepRoute/helpers'

const normalizeCode = (code: unknown): string =>
  typeof code === 'string' ? code.trim().toLowerCase() : ''

/**
 * #4449: подсказка шлюза → место в форме, которую ждут мастер статьи и заметка
 * (`LocationSearchResult`, исторически ответ Nominatim).
 *
 * Название, координаты и подпись — из выбранной подсказки. Страну шлюз отдаёт
 * только кодом, а справочник `/api/countries/` сопоставляется по имени
 * (`matchCountryId`: кода у его записей нет), поэтому имя страны берётся из
 * обратного геокода той же точки — так же, как при тапе по карте мастера.
 * Имя страны из обратного геокода принимается, только если его код не спорит с
 * кодом подсказки: точка у границы не получает соседнюю страну. Нет ответа —
 * нет и страны: её не угадываем, потребитель покажет свой сценарий без страны.
 */
export const toLocationSearchResult = (
  hit: AddressSearchResult,
  reverse: ReverseGeocodePointResult | null,
): LocationSearchResult => {
  const hitCode = normalizeCode(hit.countryCode)
  const reverseCountry = getReverseGeocodeCountry(reverse)
  const reverseCode = normalizeCode(reverseCountry.code)
  const countryAgrees = !hitCode || !reverseCode || hitCode === reverseCode
  const countryName = countryAgrees && typeof reverseCountry.name === 'string' ? reverseCountry.name.trim() : ''
  const countryCode = hitCode || (countryAgrees ? reverseCode : '')

  return {
    place_id: `address-search:${hit.lat},${hit.lng}`,
    display_name: hit.label,
    lat: String(hit.lat),
    lon: String(hit.lng),
    name: hit.name,
    address: {
      ...(countryName ? { country: countryName } : {}),
      ...(countryCode ? { country_code: countryCode } : {}),
      ...(hit.locality ? { city: hit.locality } : {}),
    },
  }
}

/** Один обратный геокод по выбору пользователя (не по вводу) — общий кэш с тапом по карте. */
export async function resolveLocationSearchPlace(hit: AddressSearchResult): Promise<LocationSearchResult> {
  const reverse = await reverseGeocodePoint(hit.lat, hit.lng).catch(() => null)
  return toLocationSearchResult(hit, reverse)
}
