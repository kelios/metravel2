// #4118: подсказки адресов планировщика идут только через свой шлюз
// `POST /api/routing/address-search/` (#4320). Проверяется настоящий apiClient:
// тело запроса, разбор ответа, честный отказ без пустого «успеха» и без запасного
// публичного геокодера.

import { API_BASE_URL } from '@/api/apiConfig'
import {
  AddressSearchResponseError,
  addressSearchFailureKind,
  normalizeAddressSearchText,
  parseAddressSearchResponse,
  searchAddresses,
} from '@/api/addressSearch'
import { addressSearchKindKey } from '@/components/MapPage/addressSearchKind'

const fetchMock = jest.fn()
const originalFetch = global.fetch

const response = (status: number, body: unknown, headers: Record<string, string> = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  statusText: '',
  headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
  json: async () => body,
  text: async () => JSON.stringify(body),
}) as unknown as Response

// Форма элемента — по контракту шлюза #4320 (routing/address_search.py бэкенда).
const wieliczka = (category: string | null, street: string | null, layer: string | null = 'house') => ({
  label: `Wieliczka Rynek-Kopalnia${street ? `, ${street}` : ''}, Wieliczka, Polska`,
  name: 'Wieliczka Rynek-Kopalnia',
  street,
  locality: 'Wieliczka',
  country_code: 'PL',
  layer,
  category,
  lat: 49.98,
  lng: 20.06,
})

describe('address search gateway', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    global.fetch = fetchMock
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('posts normalized text and locale to the own gateway only', async () => {
    fetchMock.mockResolvedValue(response(200, { results: [wieliczka('railway=halt', 'Dembowskiego')] }))

    const results = await searchAddresses(normalizeAddressSearchText('  Wieliczka   Rynek '), 'pl')

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(`${API_BASE_URL}/routing/address-search/`)
    expect(url).not.toMatch(/nominatim|photon/i)
    expect(init).toEqual(expect.objectContaining({ method: 'POST', credentials: 'omit' }))
    expect(JSON.parse(init.body)).toEqual({ text: 'Wieliczka Rynek', lang: 'pl' })
    expect(results).toEqual([{
      id: '0',
      label: 'Wieliczka Rynek-Kopalnia, Dembowskiego, Wieliczka, Polska',
      name: 'Wieliczka Rynek-Kopalnia',
      street: 'Dembowskiego',
      locality: 'Wieliczka',
      countryCode: 'PL',
      layer: 'house',
      category: 'railway=halt',
      lat: 49.98,
      lng: 20.06,
    }])
  })

  it('keeps the street separate and drops items without a name or coordinates', () => {
    const results = parseAddressSearchResponse({
      results: [
        wieliczka('railway=stop', null),
        { ...wieliczka(null, null), name: '' },
        { ...wieliczka(null, null), lat: '49.9' },
      ],
    })

    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ name: 'Wieliczka Rynek-Kopalnia', street: null, locality: 'Wieliczka' })
  })

  it('treats a 200 without a results list as a broken answer, not as nothing found', async () => {
    fetchMock.mockResolvedValue(response(200, { detail: 'ok' }))

    const failure = await searchAddresses('Wieliczka', 'ru').catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(AddressSearchResponseError)
    expect(addressSearchFailureKind(failure)).toBe('unavailable')
  })

  it.each([
    [429, 'address_search_rate_limited', 'limited'],
    [503, 'address_search_budget_exhausted', 'limited'],
    [503, 'provider_rate_limited', 'limited'],
    [502, 'provider_unavailable', 'unavailable'],
    [502, 'provider_timeout', 'unavailable'],
  ] as const)('reports HTTP %i %s as %s without a second request', async (status, code, kind) => {
    fetchMock.mockResolvedValue(response(status, { code, message: 'x' }, { 'retry-after': '60' }))

    const failure = await searchAddresses('Wieliczka', 'ru').catch((error: unknown) => error)

    expect(failure).toMatchObject({ status })
    expect(addressSearchFailureKind(failure)).toBe(kind)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('reports a request that never reached the server as a connection failure', () => {
    expect(addressSearchFailureKind({ status: 0 })).toBe('connection')
    expect(addressSearchFailureKind(Object.assign(new Error('timeout'), { name: 'TimeoutError' }))).toBe('connection')
  })
})

describe('address search kind label', () => {
  it.each([
    ['railway=halt', 'house', 'map:addressSearch.kind.railwayHalt'],
    ['railway=stop', 'house', 'map:addressSearch.kind.railwayStop'],
    ['railway=platform', 'house', 'map:addressSearch.kind.railwayPlatform'],
    ['railway=station', 'house', 'map:addressSearch.kind.railwayStation'],
    ['highway=bus_stop', 'house', 'map:addressSearch.kind.busStop'],
    ['highway=pedestrian', 'street', 'map:addressSearch.kind.pedestrianStreet'],
    // Неизвестная категория уступает известному слою.
    ['highway=residential', 'street', 'map:addressSearch.kind.street'],
    ['place=town', 'city', 'map:addressSearch.kind.settlement'],
  ])('labels %s / %s', (category, layer, key) => {
    expect(addressSearchKindKey({ category, layer })).toBe(key)
  })

  it.each([
    ['tourism=museum', 'house'],
    ['amenity=cafe', 'other'],
    [null, 'house'],
    [null, null],
    ['constructor', 'toString'],
  ])('does not guess a kind for %s / %s', (category, layer) => {
    expect(addressSearchKindKey({ category, layer })).toBeNull()
  })
})
