import { catalogRadiusWire, normalizeCatalogRadius, readCatalogRadiusWire } from '@/utils/catalogCityRadius'
import { buildListTravelInitialFilter } from '@/components/listTravel/listTravelBaseModel'
import { applyCatalogStateToSearchParams } from '@/components/listTravel/utils/catalogUrlQuery'
import { compileTravelWhere, omitTravelSortQueryParams } from '@/api/travelQueryShared'
import { TRAVEL_LIST_FILTER_PARAM_KEYS } from '@/utils/travelListPreload'
import { getModernFiltersActiveCount } from '@/components/listTravel/filters/filterSelectionDefaults'

const city = { name: 'Kraków', lat: 50.061431, lng: 19.936581 }
test('city radius is an explicit reproducible upper limit, not a length or GPS restriction', () => {
  const wire = catalogRadiusWire('50', city)
  expect(wire).toEqual({ max_distance_km: '50', from: 'Kraków', from_lat: '50.06143', from_lng: '19.93658' })
  expect(readCatalogRadiusWire({ ...wire, lat: 1, lng: 2 })).toEqual(wire)
  expect(omitTravelSortQueryParams({ ...wire, sort: 'distance', lat: 1, lng: 2 })).toEqual(wire)
  expect(compileTravelWhere(wire, 'list')).not.toHaveProperty('max_distance_km')
  expect(compileTravelWhere(wire, 'facets')).not.toHaveProperty('from_lat')
  const filter = buildListTravelInitialFilter(wire)
  expect(filter).toEqual({ max_distance_km: '50', radius_origin: { name: 'Kraków', lat: 50.06143, lng: 19.93658 } })
  expect(getModernFiltersActiveCount(filter!)).toBe(1)
  for (const key of ['max_distance_km', 'max__distance__km', 'from', 'from_lat', 'from_lng', 'from__lat', 'from__lng']) {
    expect(TRAVEL_LIST_FILTER_PARAM_KEYS).toContain(key)
  }
  const url = new URLSearchParams('utm_source=fixture&from__lat=50.06143&from__lng=19.93658')
  applyCatalogStateToSearchParams(url, { filter: filter!, search: '' })
  expect(url.get('max_distance_km')).toBe('50')
  expect(url.get('from_lat')).toBe('50.06143')
  expect(url.has('from__lat')).toBe(false)
  expect(url.has('from__lng')).toBe(false)
  applyCatalogStateToSearchParams(url, { filter: {}, search: '' })
  expect(url.has('max_distance_km')).toBe(false)
  expect(url.get('from')).toBe('Kraków')
  expect(url.get('utm_source')).toBe('fixture')
})
test('invalid/deep-link-only radius values never use an implicit origin', () => {
  for (const value of [0, -1, 1001, '1,2', ['50'], 'Infinity', '', true]) expect(normalizeCatalogRadius(value)).toBeUndefined()
  expect(buildListTravelInitialFilter({ max_distance_km: '50' })).toBeUndefined()
  expect(catalogRadiusWire('50', { lat: 0, lng: 0 })).toEqual({})
  expect(catalogRadiusWire('50', { name: 'Synthetic', lat: 0, lng: 0 }).from_lat).toBe('0')
})

test('rejects every interior C0 control and DEL in normalized city labels, retaining authored Unicode', () => {
  for (const code of [...Array.from({ length: 32 }, (_, index) => index), 127]) {
    expect(catalogRadiusWire('50', { ...city, name: `Kra${String.fromCharCode(code)}ków` })).toEqual({})
  }
  expect(catalogRadiusWire('50', { ...city, name: 'Łódź – Кракаў' }).from).toBe('Łódź – Кракаў')
  expect(catalogRadiusWire('50', { ...city, name: ' Kraków ' }).from).toBe('Kraków')
})
