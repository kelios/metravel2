import { buildListTravelInitialFilter } from '@/components/listTravel/listTravelBaseModel'
import {
  CATALOG_URL_WRITTEN_KEYS,
  applyCatalogStateToSearchParams,
} from '@/components/listTravel/utils/catalogUrlQuery'
import { TRAVEL_LIST_FILTER_PARAM_KEYS } from '@/utils/travelListPreload'

const toParamsObject = (params: URLSearchParams) => Object.fromEntries(params.entries())

describe('адрес каталога: страна, транспорт и год (#3567)', () => {
  it('«Польша + Собака» переживают перезагрузку: писатель → адрес → читатель', () => {
    const filter = { countries: [160], companions: [9], transports: [1], year: '2025' }
    const params = new URLSearchParams()

    expect(applyCatalogStateToSearchParams(params, { filter, search: '' })).toBe(true)
    expect(toParamsObject(params)).toEqual({ countries: '160', companions: '9', transports: '1', year: '2025' })

    expect(buildListTravelInitialFilter(toParamsObject(params))).toEqual(filter)
  })

  it('сброс стирает страну, транспорт и год', () => {
    const params = new URLSearchParams('countries=160,3&transports=1&year=2025&page=2')

    applyCatalogStateToSearchParams(params, { filter: {}, search: '' })

    expect(toParamsObject(params)).toEqual({ page: '2' })
  })

  it('мусорный год не становится фильтром', () => {
    expect(buildListTravelInitialFilter({ year: '20x5' })).toBeUndefined()
  })

  // #3723: неполный и недопустимый год из адреса не фильтрует выдачу.
  it.each(['202', '9999', '1899', String(new Date().getFullYear() + 2)])('год %s из адреса не становится фильтром', (year) => {
    expect(buildListTravelInitialFilter({ year })).toBeUndefined()
  })

  it.each(['1900', '2025', String(new Date().getFullYear() + 1)])('допустимый год %s из адреса остаётся фильтром', (year) => {
    expect(buildListTravelInitialFilter({ year })).toEqual({ year })
  })

  it('новые ключи гасят прогрев списка по умолчанию', () => {
    for (const key of ['countries', 'transports', 'year']) {
      expect(CATALOG_URL_WRITTEN_KEYS).toContain(key)
      expect(TRAVEL_LIST_FILTER_PARAM_KEYS).toContain(key)
    }
  })
})
