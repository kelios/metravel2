// #4118: подсказки адресов планировщика идут только через свой шлюз
// `POST /api/routing/address-search/` (#4320). Проверяется настоящий apiClient:
// тело запроса, разбор ответа, честный отказ без пустого «успеха» и без запасного
// публичного геокодера.

import { API_BASE_URL } from '@/api/apiConfig'
import {
  AddressSearchResponseError,
  addressSearchAllowsLiveSuggest,
  addressSearchCooldownMs,
  addressSearchFailureKind,
  normalizeAddressSearchFocus,
  normalizeAddressSearchText,
  resetAddressSearchCooldownsForTests,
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
    resetAddressSearchCooldownsForTests()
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
    ['building=train_station', 'house', 'map:addressSearch.kind.railwayStation'],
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

// #4449/#4450: режимы шлюза — подсказки на лету (Photon) только без кириллицы,
// явный поиск (`mode: "search"`, Nominatim) по действию; один тихий повтор
// занятого слота и пауза после отказа с Retry-After.
describe('address search gateway modes (#4449)', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    global.fetch = fetchMock
    resetAddressSearchCooldownsForTests()
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  const body = (call: number) => JSON.parse(String(fetchMock.mock.calls[call][1].body))

  it.each([
    ['Kraków Główny', true],
    ['Łódź Fabryczna', true],
    ['Wieliczka 12', true],
    ['Минск', false],
    ['Мінск-Пасажырскі', false],
    ['Київ', false],
    ['Узда, вул. Ўзнёслая', false],
    ['Ґорґани', false],
    ['Єнакієве', false],
    ['Minsk Мінск', false],
  ])('live suggestions for %s: %s', (text, allowed) => {
    expect(addressSearchAllowsLiveSuggest(text)).toBe(allowed)
  })

  it('rounds the focus and drops an invalid one', () => {
    expect(normalizeAddressSearchFocus({ lat: 53.90454, lng: 27.561524 })).toEqual({ lat: 53.9, lng: 27.56 })
    expect(normalizeAddressSearchFocus({ lat: Number.NaN, lng: 1 })).toBeNull()
    expect(normalizeAddressSearchFocus({ lat: 91, lng: 1 })).toBeNull()
    expect(normalizeAddressSearchFocus(null)).toBeNull()
  })

  it('sends `mode: "search"` and the focus only for the explicit search', async () => {
    fetchMock.mockResolvedValue(response(200, { results: [] }))
    await searchAddresses('Минск', 'ru', { mode: 'search', focus: { lat: 52.09, lng: 23.68 } })
    await searchAddresses('Kraków', 'pl')
    expect(body(0)).toEqual({ text: 'Минск', lang: 'ru', mode: 'search', focus: { lat: 52.09, lng: 23.68 } })
    expect(body(1)).toEqual({ text: 'Kraków', lang: 'pl' })
  })

  it('suggest mode never retries a busy slot by itself', async () => {
    fetchMock.mockResolvedValue(response(503, { code: 'address_search_busy', message: 'x' }, { 'retry-after': '1' }))
    await expect(searchAddresses('Kraków', 'pl')).rejects.toMatchObject({ status: 503 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('caps the busy retry wait and cancels it with the signal', async () => {
    jest.useFakeTimers()
    try {
      fetchMock.mockResolvedValue(response(503, { code: 'address_search_busy', message: 'x' }, { 'retry-after': '30' }))
      const controller = new AbortController()
      const pending = searchAddresses('Брест', 'ru', { mode: 'search', signal: controller.signal })
      const outcome = pending.catch((error: unknown) => error)
      await jest.advanceTimersByTimeAsync(0)
      expect(fetchMock).toHaveBeenCalledTimes(1)
      controller.abort()
      await jest.advanceTimersByTimeAsync(3000)
      expect(await outcome).toMatchObject({ name: 'AbortError' })
      expect(fetchMock).toHaveBeenCalledTimes(1)

      // Без отмены: пауза Retry-After 30 с ограничена 3 с, затем ровно один повтор.
      fetchMock.mockClear()
      const capped = searchAddresses('Брест', 'ru', { mode: 'search' }).catch((error: unknown) => error)
      await jest.advanceTimersByTimeAsync(2999)
      expect(fetchMock).toHaveBeenCalledTimes(1)
      await jest.advanceTimersByTimeAsync(1)
      expect(await capped).toMatchObject({ status: 503 })
      expect(fetchMock).toHaveBeenCalledTimes(2)
    } finally {
      jest.useRealTimers()
    }
  })

  it('remembers the Retry-After pause per mode', async () => {
    fetchMock.mockResolvedValue(response(429, { code: 'address_search_rate_limited', message: 'x' }, { 'retry-after': '10' }))
    await expect(searchAddresses('Минск', 'ru', { mode: 'search' })).rejects.toMatchObject({ status: 429 })
    expect(addressSearchCooldownMs('search')).toBeGreaterThan(9000)
    expect(addressSearchCooldownMs('suggest')).toBe(0)

    // В паузе запрос того же режима отказывает «лимитом» без сети, другой режим идёт.
    const refused = await searchAddresses('Брест', 'ru', { mode: 'search' }).catch((error: unknown) => error)
    expect(addressSearchFailureKind(refused)).toBe('limited')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(addressSearchCooldownMs('search')).toBeLessThanOrEqual(10_000)
    fetchMock.mockResolvedValue(response(200, { results: [] }))
    await expect(searchAddresses('Warsaw', 'ru')).resolves.toEqual([])
    expect(fetchMock).toHaveBeenCalledTimes(2)

    fetchMock.mockResolvedValue(response(502, { code: 'provider_unavailable', message: 'x' }))
    resetAddressSearchCooldownsForTests()
    await expect(searchAddresses('Минск', 'ru', { mode: 'search' })).rejects.toMatchObject({ status: 502 })
    expect(addressSearchCooldownMs('search')).toBe(0)
  })
})
