import { fetchPlacesCatalog, fetchPlacesCatalogCategoryGroups, fetchPublicCatalogMarker, PrivateCatalogMarkerError } from '@/api/places'
import { fetchWithTimeout } from '@/utils/fetchWithTimeout'
import { Platform } from 'react-native'

jest.mock('@/utils/fetchWithTimeout', () => ({
  fetchWithTimeout: jest.fn(),
}))

const mockedFetch = fetchWithTimeout as jest.MockedFunction<typeof fetchWithTimeout>

const catalogPayload = {
  results: [
    {
      id: 1039,
      title: 'Hrad Loket',
      address: 'Hrad Loket, Loket, Чехия',
      category: { id: 43, name: 'Замок' },
      country: { code: 'cz', name: 'Чехия' },
      coord: '50.1871828,12.7546903',
      lat: 50.1871828,
      lng: 12.7546903,
      search_text: 'hrad loket чехия замок',
      travel: { id: 158, slug: 's', url: '/travels/s', title: 'T' },
      image: { thumb_url: 'https://metravel.by/address-image/x.webp', landscape_url: null },
    },
  ],
  count: 220,
  facets: {
    categories: [{ id: 43, name: 'Замок', count: 72 }],
    countries: [{ code: 'cz', name: 'Чехия', count: 11 }],
  },
}

const okResponse = (json: unknown) =>
  ({ ok: true, status: 200, statusText: 'OK', text: async () => JSON.stringify(json) }) as unknown as Response

describe('fetchPlacesCatalog', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('hits the places catalog endpoint with paging + filters and maps the payload', async () => {
    mockedFetch.mockResolvedValueOnce(okResponse(catalogPayload))

    const page = await fetchPlacesCatalog({
      page: 2,
      perPage: 20,
      q: 'замок',
      categories: ['Замок'],
      country: 'cz',
    })

    expect(mockedFetch).toHaveBeenCalledTimes(1)
    const [url] = mockedFetch.mock.calls[0]
    expect(url).toContain('/places/catalog/?')
    expect(url).toContain('page=2')
    expect(url).toContain('perPage=20')
    expect(url).toContain('q=%D0%B7%D0%B0%D0%BC%D0%BE%D0%BA')
    expect(url).toContain('category=%D0%97%D0%B0%D0%BC%D0%BE%D0%BA')
    expect(url).toContain('country=cz')

    expect(page.count).toBe(220)
    expect(page.places[0].title).toBe('Hrad Loket')
    expect(page.categoryFacets[0]).toEqual({ id: 43, name: 'Замок', count: 72 })
    expect(page.countryFacets[0]).toEqual({ id: null, code: 'cz', name: 'Чехия', count: 11 })
  })

  it('sends the interface language alongside stable country and category identities', async () => {
    mockedFetch.mockResolvedValueOnce(okResponse({
      ...catalogPayload,
      facets: {
        categories: [{ id: 43, name: 'Zamek', count: 1 }],
        countries: [{ code: 'pl', name: 'Polska', count: 1 }],
      },
    }))
    const page = await fetchPlacesCatalog({ page: 1, perPage: 20, lang: 'pl', country: 'pl', categories: ['43'] })
    const { searchParams } = new URL(String(mockedFetch.mock.calls[0][0]))
    expect(Object.fromEntries(searchParams)).toEqual({ page: '1', perPage: '20', lang: 'pl', country: 'pl', category: '43' })
    expect(page.countryFacets[0]).toMatchObject({ code: 'pl', name: 'Polska' })
    expect(page.categoryFacets[0]).toMatchObject({ id: 43, name: 'Zamek' })
  })

  it('sends multiple categories as repeated category params (OR filter)', async () => {
    mockedFetch.mockResolvedValueOnce(okResponse(catalogPayload))

    await fetchPlacesCatalog({ page: 1, perPage: 20, categories: ['Замок', 'Озеро'] })

    const [url] = mockedFetch.mock.calls[0]
    const matches = String(url).match(/category=/g) ?? []
    expect(matches).toHaveLength(2)
    expect(url).toContain('category=%D0%97%D0%B0%D0%BC%D0%BE%D0%BA')
    expect(url).toContain('category=%D0%9E%D0%B7%D0%B5%D1%80%D0%BE')
  })

  it('omits empty filter params from the request', async () => {
    mockedFetch.mockResolvedValueOnce(okResponse(catalogPayload))

    await fetchPlacesCatalog({ page: 1, perPage: 20 })

    const [url] = mockedFetch.mock.calls[0]
    expect(url).not.toContain('q=')
    expect(url).not.toContain('category=')
    expect(url).not.toContain('country=')
    expect(url).not.toContain('sort=')
  })

  it.each(['rating', 'name', 'rating_count', 'source_count'] as const)('sends the server sort %s', async (sort) => {
    mockedFetch.mockResolvedValueOnce(okResponse(catalogPayload))
    await fetchPlacesCatalog({ page: 2, perPage: 20, q: 'замок', country: 'by', categories: ['Замок'], sort })
    const { searchParams } = new URL(String(mockedFetch.mock.calls[0][0]))
    expect(Object.fromEntries(searchParams)).toEqual({ page: '2', perPage: '20', q: 'замок', country: 'by', category: 'Замок', sort })
  })

  it('resolves a localized canonical catalog marker and rejects an unrelated result', async () => {
    const signal = new AbortController().signal
    mockedFetch.mockResolvedValueOnce(okResponse({ ...catalogPayload.results[0], canonical_id: 1039, requested_id: 1040 }))
    await expect(fetchPublicCatalogMarker('1040', 'pl', signal)).resolves.toMatchObject({
      id: '1039', latNumber: 50.1871828, lngNumber: 12.7546903,
    })
    const [url, options] = mockedFetch.mock.calls[0]
    expect(String(url)).toContain('/places/1040/?lang=pl')
    expect(options?.signal).toBe(signal)
    expect(options?.credentials).toBe('omit')
    expect(options?.headers).toBeUndefined()
    mockedFetch.mockResolvedValueOnce(okResponse(catalogPayload.results[0]))
    await expect(fetchPublicCatalogMarker('1040', 'pl')).rejects.toThrow('invalid')
  })

  it.each([undefined, 1039, '1040'])('rejects a matching canonical ID without exact request binding (%p)', async (requested_id) => {
    mockedFetch.mockResolvedValueOnce(okResponse({ ...catalogPayload.results[0], canonical_id: 1039, requested_id }))
    await expect(fetchPublicCatalogMarker('1040', 'pl')).rejects.toThrow('invalid')
  })

  it.each(['web', 'ios'] as const)('fails closed with absent credentials and a stale signed-in store (%s)', async (platform) => {
    const previous = Platform.OS
    ;(Platform as { OS: string }).OS = platform
    try {
      mockedFetch.mockResolvedValueOnce({ ok: false, status: 401, statusText: 'Unauthorized' } as Response)
      await expect(fetchPublicCatalogMarker('1039', 'pl', undefined, { expectedId: '101' })).rejects.toThrow('HTTP 401')
      expect(mockedFetch).toHaveBeenCalledTimes(1)
      const [url, options] = mockedFetch.mock.calls[0]
      expect(new URL(String(url)).searchParams.get('viewer')).toBe('session')
      expect(new Headers(options?.headers).get('Authorization')).toBeNull()
      expect(options?.credentials).toBe(platform === 'web' ? 'include' : 'omit')
    } finally {
      ;(Platform as { OS: string }).OS = previous
    }
  })

  it('rejects a guest 200 or another signed-in audience before mapping a marker', async () => {
    for (const viewer_id of [undefined, '102']) {
      mockedFetch.mockResolvedValueOnce(okResponse({ ...catalogPayload.results[0], viewer_id }))
      await expect(fetchPublicCatalogMarker('1039', 'pl', undefined, { expectedId: '101' }))
        .rejects.toThrow('did not match the current viewer')
    }
    mockedFetch.mockResolvedValueOnce(okResponse({ ...catalogPayload.results[0], viewer_id: '101' }))
    await expect(fetchPublicCatalogMarker('1039', 'pl', undefined, { expectedId: '101' })).resolves.toMatchObject({ id: '1039' })
  })

  it('hands a catalog-confirmed marker to the map it opens once, for the same viewer session only', async () => {
    const session = 'account:101:3:7'
    mockedFetch.mockResolvedValueOnce(okResponse({ ...catalogPayload.results[0], viewer_id: '101' }))
    const confirmed = await fetchPublicCatalogMarker('1039', 'ru', undefined, { expectedId: '101', handOff: session })
    // Another viewer never takes it.
    mockedFetch.mockResolvedValueOnce(okResponse({ ...catalogPayload.results[0], viewer_id: '102' }))
    await fetchPublicCatalogMarker('1039', 'ru', undefined, { expectedId: '102', acceptHandOff: 'account:102:3:7' })
    expect(mockedFetch).toHaveBeenCalledTimes(2)

    mockedFetch.mockResolvedValueOnce(okResponse({ ...catalogPayload.results[0], viewer_id: '101' }))
    await fetchPublicCatalogMarker('1039', 'ru', undefined, { expectedId: '101', handOff: session })
    await expect(fetchPublicCatalogMarker('1039', 'ru', undefined, { expectedId: '101', acceptHandOff: session }))
      .resolves.toEqual(confirmed)
    expect(mockedFetch).toHaveBeenCalledTimes(3)
    // Consumed once: the next map read asks the server again.
    mockedFetch.mockResolvedValueOnce(okResponse({ ...catalogPayload.results[0], viewer_id: '101' }))
    await fetchPublicCatalogMarker('1039', 'ru', undefined, { expectedId: '101', acceptHandOff: session })
    expect(mockedFetch).toHaveBeenCalledTimes(4)
  })

  it('never hands a confirmed marker across a logout or re-login of the same account', async () => {
    mockedFetch.mockResolvedValueOnce(okResponse({ ...catalogPayload.results[0], viewer_id: '101' }))
    await fetchPublicCatalogMarker('1039', 'ru', undefined, { expectedId: '101', handOff: 'account:101:3:7' })
    // Same account, new session generation: the server is asked again.
    mockedFetch.mockResolvedValueOnce(okResponse({ ...catalogPayload.results[0], viewer_id: '101' }))
    await fetchPublicCatalogMarker('1039', 'ru', undefined, { expectedId: '101', acceptHandOff: 'account:101:4:8' })
    expect(mockedFetch).toHaveBeenCalledTimes(2)
  })

  it('permits legacy fallback only for an explicitly eligible 404 bound to the same viewer', async () => {
    const response = (viewer_id: string | undefined, legacy_visible: boolean) => ({
      ...okResponse({ viewer_id, legacy_visible }), ok: false, status: 404, statusText: 'Not Found',
    }) as Response
    const readMarker = () => fetchPublicCatalogMarker('1039', 'pl', undefined, { expectedId: '101' })

    mockedFetch.mockResolvedValueOnce(response('102', true))
    await expect(readMarker()).rejects.toThrow('did not match the current viewer')
    mockedFetch.mockResolvedValueOnce(response(undefined, true))
    await expect(readMarker()).rejects.toThrow('did not match the current viewer')
    mockedFetch.mockResolvedValueOnce(response('101', false))
    await expect(readMarker()).rejects.not.toBeInstanceOf(PrivateCatalogMarkerError)
    mockedFetch.mockResolvedValueOnce(response('101', true))
    await expect(readMarker()).rejects.toBeInstanceOf(PrivateCatalogMarkerError)
    expect(mockedFetch).toHaveBeenCalledTimes(4)
  })

  it('sends explicit origin dimensions with server distance ordering and never sorts the local page', async () => {
    const first = { ...catalogPayload.results[0], id: 21, distance_m: 5 }
    const second = { ...first, id: 18, distance_m: 9 }
    mockedFetch.mockResolvedValueOnce(okResponse({ results: [first, second], count: 10 }))
    const page = await fetchPlacesCatalog({
      page: 2, perPage: 20, q: 'hrad', country: 'cz', sort: 'distance', origin: { lat: 50.06, lng: 19.94 },
    })
    expect(page.places.map(({ id }) => id)).toEqual(['21', '18'])
    expect(Object.fromEntries(new URL(String(mockedFetch.mock.calls[0][0])).searchParams)).toEqual({
      page: '2', perPage: '20', q: 'hrad', country: 'cz', sort: 'distance', lat: '50.06', lng: '19.94',
    })
  })

  it('never sends implicit distances or treats default-ordered server data as distance results', async () => {
    await expect(fetchPlacesCatalog({ page: 1, perPage: 20, sort: 'distance' })).rejects.toThrow('explicit origin')
    expect(mockedFetch).not.toHaveBeenCalled()
    mockedFetch.mockResolvedValueOnce(okResponse(catalogPayload))
    await expect(fetchPlacesCatalog({
      page: 1, perPage: 20, sort: 'distance', origin: { lat: 50, lng: 19 },
    })).rejects.toThrow('not available')
  })

  it('omits the explicit default sort', async () => {
    mockedFetch.mockResolvedValueOnce(okResponse(catalogPayload))
    await fetchPlacesCatalog({ page: 1, perPage: 20, sort: 'default' })
    expect(String(mockedFetch.mock.calls[0][0])).not.toContain('sort=')
  })

  it('throws on non-ok responses so React Query can surface the error state', async () => {
    mockedFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      statusText: 'Server Error',
    } as unknown as Response)

    await expect(fetchPlacesCatalog({ page: 1, perPage: 20 })).rejects.toThrow('HTTP 500')
  })
})


describe('fetchPlacesCatalogCategoryGroups aggregate resource', () => {
  beforeEach(() => mockedFetch.mockReset())
  const groups = [{ id: 'nature', categories: ['Озеро', 'Лес'] }, { id: 'historic', categories: ['Замок'] }]
  it('sends one repeated group parameter per collection, with country, session credentials and the same timeout/signal', async () => {
    mockedFetch.mockResolvedValueOnce(okResponse({ groups: [{ id: 'nature', count: 41 }, { id: 'historic', count: 7 }] }))
    const signal = new AbortController().signal
    await expect(fetchPlacesCatalogCategoryGroups({ country: ' by ', groups }, signal)).resolves.toEqual({ nature: 41, historic: 7 })
    const [request, options, timeout] = mockedFetch.mock.calls[0]
    const url = new URL(String(request))
    expect(url.pathname).toBe('/api/places/catalog/category-groups/')
    expect(url.searchParams.getAll('group')).toEqual(['nature:Озеро,Лес', 'historic:Замок'])
    expect(url.searchParams.get('country')).toBe('by')
    expect(options?.signal).toBe(signal)
    expect(options?.credentials).toBe(Platform.OS === 'web' ? 'include' : 'omit')
    expect(timeout).toBe(15000)
    expect(mockedFetch).toHaveBeenCalledTimes(1)
  })
  it('accepts honest zero counts but omits invalid, absent and unsolicited rows', async () => {
    mockedFetch.mockResolvedValueOnce(okResponse({ groups: [
      { id: 'nature', count: 0 }, { id: 'historic', count: -1 }, { id: 'foreign', count: 9 },
      { id: 'historic', count: '12' }, null,
    ] }))
    await expect(fetchPlacesCatalogCategoryGroups({ groups })).resolves.toEqual({ nature: 0 })
  })
  it('preserves structured HTTP status so aggregate retry and quiet fallback remain meaningful', async () => {
    mockedFetch.mockResolvedValueOnce({ ...okResponse({}), ok: false, status: 504 })
    await expect(fetchPlacesCatalogCategoryGroups({ groups })).rejects.toMatchObject({ status: 504 })
    expect(mockedFetch).toHaveBeenCalledTimes(1)
  })
})
