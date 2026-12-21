import { translate as i18nT, type TranslationKey } from '@/i18n'

/**
 * #4118: подпись типа объекта в подсказках адреса. Названия ru/be/uk/pl шлюз
 * отдаёт местными из OSM, и одинаковые имена (три «Wieliczka Rynek-Kopalnia»)
 * различаются только типом. Тип берётся из `category` провайдера (`osm_key=osm_value`),
 * иначе из `layer`; подписаны только перечисленные значения. Неизвестное
 * значение и `house` (так Photon помечает и дом, и любое заведение) остаются без
 * типа: угаданная подпись хуже отсутствующей.
 */
const CATEGORY_KIND_KEYS: ReadonlyMap<string, TranslationKey> = new Map<string, TranslationKey>([
  ['railway=station', 'map:addressSearch.kind.railwayStation'],
  // #4449: Nominatim отдаёт здание вокзала как `building=train_station` первым результатом.
  ['building=train_station', 'map:addressSearch.kind.railwayStation'],
  ['railway=halt', 'map:addressSearch.kind.railwayHalt'],
  ['railway=platform', 'map:addressSearch.kind.railwayPlatform'],
  ['railway=stop', 'map:addressSearch.kind.railwayStop'],
  ['railway=tram_stop', 'map:addressSearch.kind.tramStop'],
  ['highway=bus_stop', 'map:addressSearch.kind.busStop'],
  ['amenity=bus_station', 'map:addressSearch.kind.busStation'],
  ['public_transport=station', 'map:addressSearch.kind.transportStation'],
  ['public_transport=platform', 'map:addressSearch.kind.transportPlatform'],
  ['public_transport=stop_position', 'map:addressSearch.kind.transportStop'],
  ['aeroway=aerodrome', 'map:addressSearch.kind.aerodrome'],
  ['highway=pedestrian', 'map:addressSearch.kind.pedestrianStreet'],
])

const LAYER_KIND_KEYS: ReadonlyMap<string, TranslationKey> = new Map<string, TranslationKey>([
  ['street', 'map:addressSearch.kind.street'],
  ['locality', 'map:addressSearch.kind.locality'],
  ['district', 'map:addressSearch.kind.district'],
  ['city', 'map:addressSearch.kind.settlement'],
  ['county', 'map:addressSearch.kind.county'],
  ['state', 'map:addressSearch.kind.region'],
  ['country', 'map:addressSearch.kind.country'],
])

/** Ключ подписи типа или `null`, если тип неизвестен. */
export const addressSearchKindKey = (
  result: { category: string | null; layer: string | null },
): TranslationKey | null =>
  (result.category ? CATEGORY_KIND_KEYS.get(result.category) : undefined)
  ?? (result.layer ? LAYER_KIND_KEYS.get(result.layer) : undefined)
  ?? null

export const addressSearchKindLabel = (
  result: { category: string | null; layer: string | null },
): string | null => {
  const key = addressSearchKindKey(result)
  return key ? i18nT(key) : null
}
