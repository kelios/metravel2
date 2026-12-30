import { buildListTravelInitialFilter } from '@/components/listTravel/listTravelBaseModel'
import {
  applyCatalogStateToSearchParams,
  isCatalogUrlSyncPath,
} from '@/components/listTravel/utils/catalogUrlQuery'
import { TRAVEL_LIST_FILTER_PARAM_KEYS } from '@/utils/travelListPreload'

const paramsToObject = (params: URLSearchParams) => Object.fromEntries(params.entries())

describe('applyCatalogStateToSearchParams (#3569)', () => {
  it('normalizes an unknown sort to a non-active explicit relevance reset and removes only sort', () => {
    const params = new URLSearchParams('sort=INVALID_SORT&countries=2&utm_source=fixture')
    const filter = buildListTravelInitialFilter(paramsToObject(params))
    expect(filter).toEqual({ countries: [2], sort: '' })
    expect(applyCatalogStateToSearchParams(params, { filter: filter ?? {}, search: '' })).toBe(true)
    expect(paramsToObject(params)).toEqual({ countries: '2', utm_source: 'fixture' })
    expect(buildListTravelInitialFilter({ sort: 'popular_desc' })).toEqual({ sort: 'popular_desc' })
    expect(buildListTravelInitialFilter({ sort: 'budget_asc' })).toEqual({ sort: 'budget_asc' })
    expect(buildListTravelInitialFilter({ sort: ['popular_desc', 'distance'] })).toEqual({ sort: '' })
  })

  it('rejects unknown writer state rather than keeping it in a shareable URL', () => {
    const params = new URLSearchParams('sort=INVALID_SORT&utm_source=fixture')
    expect(applyCatalogStateToSearchParams(params, { filter: { sort: 'INVALID_SORT' }, search: '' })).toBe(true)
    expect(params.toString()).toBe('utm_source=fixture')
  })

  it('сброс после чипа главной «У воды» стирает категории и сортировку, но не page/utm', () => {
    const params = new URLSearchParams('categoryTravelAddress=84,110,113,193&sort=distance&page=2&utm_source=x')

    const changed = applyCatalogStateToSearchParams(params, { filter: {}, search: '' })

    expect(changed).toBe(true)
    expect(paramsToObject(params)).toEqual({ page: '2', utm_source: 'x' })
  })

  it('стирает алиасы ключей, которые читатель тоже принимает', () => {
    const params = new URLSearchParams('category__travel__address=84&category_travel_address=20&over__nights__stay=8')

    applyCatalogStateToSearchParams(params, { filter: {}, search: '' })

    expect(params.toString()).toBe('')
  })

  it('алиас переписывается в канонический ключ, если фильтр остался', () => {
    const params = new URLSearchParams('category__travel__address=84')

    applyCatalogStateToSearchParams(params, { filter: { categoryTravelAddress: [84] }, search: '' })

    expect(paramsToObject(params)).toEqual({ categoryTravelAddress: '84' })
  })

  it('неизменённое состояние не трогает адрес', () => {
    const params = new URLSearchParams('categoryTravelAddress=84,110&sort=distance&search=озеро')

    const changed = applyCatalogStateToSearchParams(params, {
      filter: { categoryTravelAddress: [84, 110], sort: 'distance' },
      search: ' озеро ',
    })

    expect(changed).toBe(false)
  })

  it('имя категории до загрузки справочника не переписывается', () => {
    const params = new URLSearchParams('categoryTravelAddress=%D0%9E%D0%B7%D0%B5%D1%80%D0%BE')

    expect(
      applyCatalogStateToSearchParams(params, { filter: { categoryTravelAddress: ['Озеро'] }, search: '' }),
    ).toBe(false)
  })

  it('round-trip: читатель каталога восстанавливает то, что записал писатель', () => {
    const filter = {
      categories: [2, 21],
      categoryTravelAddress: [84, 110, 113, 193],
      companions: [3],
      complexity: [1, 2],
      month: [6, 7, 8],
      over_nights_stay: [8],
      sort: 'distance',
    }
    const params = new URLSearchParams('page=3')

    applyCatalogStateToSearchParams(params, { filter, search: '' })

    expect(buildListTravelInitialFilter(paramsToObject(params))).toEqual(filter)
    expect(params.get('page')).toBe('3')
  })

  it('писатель ведёт каждый ключ фильтра, который каталог читает из адреса', () => {
    // `user_id` — маршрут чужих поездок, `q` — алиас поиска, его снимает useListTravelInitialFilter.
    const readKeys = TRAVEL_LIST_FILTER_PARAM_KEYS.filter((key) => key !== 'user_id' && key !== 'q')

    // Ключи точки отсчёта ведёт только выбранный радиус: он пишет свои координаты и стирает алиасы.
    const isOriginKey = (key: string) => key === 'from' || key.startsWith('from_')
    const stale = new URLSearchParams(readKeys.map((key) => [key, 'stale']))
    applyCatalogStateToSearchParams(stale, { filter: {}, search: '' })
    expect([...stale.keys()].sort()).toEqual(readKeys.filter(isOriginKey).sort())

    applyCatalogStateToSearchParams(stale, {
      filter: { max_distance_km: '50', radius_origin: { name: 'Минск', lat: 53.9, lng: 27.56 } },
      search: '',
    })
    expect([...stale.values()]).not.toContain('stale')
  })

  it('адрес ведут оба публичных каталога: /search и /travelsby', () => {
    expect(isCatalogUrlSyncPath('/search')).toBe(true)
    expect(isCatalogUrlSyncPath('/travelsby')).toBe(true)
    expect(isCatalogUrlSyncPath('/metravel')).toBe(false)
    expect(isCatalogUrlSyncPath('/export')).toBe(false)
  })
})
