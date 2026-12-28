/**
 * #2184: бюджет запросов каталога мест.
 *
 * 04.10.2026 одно открытие /places слало шесть параллельных запросов каталога
 * (список, фасеты и по запросу на каждую подборку) и повторяло каждый до двух
 * раз после клиентского таймаута — до 18 серверных расчётов с одного посетителя.
 * Набор держит правило слоя данных «один ресурс каталога = один запрос» и
 * политику повторов: таймаут не повторяется, обрыв соединения — один раз.
 */
import React from 'react'
import { act, render, renderHook } from '@testing-library/react-native'
import { Platform } from 'react-native'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { invalidateBlockSensitiveQueries } from '@/api/blockSensitiveQueries'
import { queryKeys } from '@/api/queryKeys'
import { usePlacesCatalogQueries } from '@/screens/tabs/usePlacesCatalogQueries'
import { DEFAULT_CATEGORY_SELECTION, getInterestingCategoryCollections } from '@/screens/tabs/PlacesScreen.helpers'
import { ApiError } from '@/api/clientErrors'
import { fetchPlacesCatalog, fetchPlacesCatalogCategoryGroups, fetchPublicCatalogMarker, PrivateCatalogMarkerError } from '@/api/places'
import { buildPlacesCountryResetHref } from '@/screens/tabs/PlacesScreen.helpers'
import { usePlacesCatalogController } from '@/screens/tabs/usePlacesCatalogController'
import { useAuthStore } from '@/stores/authStore'
import { DepartureOriginSync } from '@/components/listTravel/DepartureOriginSync'
import { useDepartureOriginStore } from '@/stores/departureOriginStore'
import type { CatalogPlace, PlacesCatalogPage } from '@/utils/placesCatalog'
import { fetchPointCategoryDictionary } from '@/utils/pointCategoryDictionaryQuery'

const mockPush = jest.fn()
const mockSetParams = jest.fn()
const mockReplace = jest.fn()
let mockParams: Record<string, string | undefined> = {}
let mockLanguage = 'ru'

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => mockParams,
  useRouter: () => ({ push: mockPush, setParams: mockSetParams, replace: mockReplace }),
}))

jest.mock('@/api/places', () => ({
  fetchPlacesCatalogCategoryGroups: jest.fn(async () => ({})),
  fetchPlacesCatalog: jest.fn(),
  fetchPublicCatalogMarker: jest.fn(),
  PrivateCatalogMarkerError: jest.requireActual('@/api/places').PrivateCatalogMarkerError,
}))
jest.mock('@/i18n/LocaleProvider', () => {
  const actual = jest.requireActual('@/i18n/LocaleProvider')
  return {
    ...actual,
    useTranslation: () => ({
      ...actual.useTranslation(),
      i18n: { language: mockLanguage, resolvedLanguage: mockLanguage },
    }),
  }
})
jest.mock('@/utils/pointCategoryDictionaryQuery', () => ({
  fetchPointCategoryDictionary: jest.fn(async (lang) => [
    { id: '43', name: 'Замок' }, { id: '84', name: 'Озеро' },
    { id: '91', name: lang === 'pl' ? 'Parking' : 'Парковка' },
  ]),
}))

const mockedGroups = jest.mocked(fetchPlacesCatalogCategoryGroups)

const mockedFetch = fetchPlacesCatalog as jest.MockedFunction<typeof fetchPlacesCatalog>

const makePlaces = (from: number, size: number): CatalogPlace[] =>
  Array.from({ length: size }, (_, index) => ({ id: `place-${from + index}` }) as CatalogPlace)

const CATALOG_FACETS = {
  categoryFacets: [
    { id: 43, name: 'Замок', count: 30 },
    { id: 84, name: 'Озеро', count: 12 },
  ],
  countryFacets: [{ id: null, name: 'Беларусь', count: 120 }],
}

// Ответ без категорий: полный каталог, его итог и фасеты.
const CATALOG_PAGE: PlacesCatalogPage = { places: makePlaces(1, 20), count: 120, ...CATALOG_FACETS }
// Ответ с категориями: бэкенд сужает и итог, и фасеты до совпавших мест.
const FILTERED_PAGE: PlacesCatalogPage = {
  places: makePlaces(500, 7),
  count: 7,
  categoryFacets: [{ id: 84, name: 'Озеро', count: 7 }],
  countryFacets: [{ id: null, name: 'Беларусь', count: 7 }],
}

// Текст таймаута локализован — берём белорусский: правило обязано узнавать
// таймаут по имени ошибки, а не по русскому или английскому слову в сообщении.
const timeoutError = () =>
  Object.assign(new Error('Перавышаны час чакання (15000ms). Паспрабуйце пазней.'), { name: 'TimeoutError' })
const connectionError = () =>
  new Error('Network error while fetching https://metravel.by/api/places/catalog/?page=1. Is the API server running and reachable from this device/browser?')

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const NEAR_BOTTOM_SCROLL = {
  nativeEvent: { layoutMeasurement: { height: 800 }, contentOffset: { y: 1000 }, contentSize: { height: 1900 } },
} as any

let queryClient: QueryClient

// Клиент без своего `retry`: если слой данных потеряет политику повторов, в
// силу вступит дефолт React Query (три повтора) и набор покраснеет.
const renderController = async (
  layout = { isCompact: false, isWide: true, hasMeasuredWidth: true },
  onCommit?: (model: ReturnType<typeof usePlacesCatalogController>) => void,
) => {
  queryClient = new QueryClient()
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  return await renderHook(() => {
    const model = usePlacesCatalogController(layout)
    React.useLayoutEffect(() => { onCommit?.(model) })
    return model
  }, { wrapper })
}

// #4115: город и синхронизацию адреса экран монтирует ленивым мостом рядом с
// контроллером; здесь мост рендерится так же, только без lazy.
const renderControllerWithOriginSync = async (layout = { isCompact: false, isWide: true, hasMeasuredWidth: true }) => {
  queryClient = new QueryClient()
  const result = { current: undefined as unknown as ReturnType<typeof usePlacesCatalogController> }
  const Host = () => {
    result.current = usePlacesCatalogController(layout)
    return result.current.originSync ? <DepartureOriginSync {...result.current.originSync} /> : null
  }
  await render(<QueryClientProvider client={queryClient}><Host /></QueryClientProvider>)
  return { result }
}

// Часы теста поддельные. Ждать опросом здесь нельзя: в jsdom таймер опроса сам
// поддельный и не тикает. `tick` — один проход часов вместе с микрозадачами.
const tick = async (ms: number) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms)
  })

// `settle` — «пока экран не затихнет»: за первый проход отрабатывают ответ,
// пауза перед повтором и пауза ввода. Рендер после таймера React выполняет уже
// на выходе из `act`, поэтому запросу, который этот рендер запустил, и его
// ответу нужны следующие проходы.
const settle = async () => {
  await tick(20_000)
  await tick(1_000)
  await tick(1_000)
}

const callParams = (index: number) => mockedFetch.mock.calls[index][0]

describe('usePlacesCatalogController — бюджет запросов каталога (#2184)', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.clearAllMocks()
    mockSetParams.mockReset()
    mockParams = { category: '' }
    mockLanguage = 'ru'
    mockedGroups.mockReset().mockResolvedValue({})
    ;(Platform as any).OS = 'web'
    window.history.replaceState(null, '', '/places')
    mockedFetch.mockImplementation(async (params) => (params.categories?.length ? FILTERED_PAGE : CATALOG_PAGE))
  })

  afterEach(() => {
    queryClient?.clear()
    jest.useRealTimers()
  })

  it.each(['', '   '])('commits normal category keyboard order with the cleared input (%j)', async (cleared) => {
    mockParams = { category: '', country: 'BY', sort: 'rating', q: 'lake' }
    const commits: Array<{
      input: string
      applied: string
      searching: boolean
      sections: ReturnType<typeof usePlacesCatalogController>['categorySections']
    }> = []
    const { result } = await renderController(undefined, model => {
      commits.push({
        input: model.categoryQuery,
        applied: model.deferredCategoryQuery,
        searching: model.hasCategorySearch,
        sections: model.categorySections,
      })
    })
    await settle()
    const unfiltered = result.current.categorySections
    expect(unfiltered.matches.length).toBeGreaterThan(0)
    await act(() => result.current.setCategoryQuery('xyz_nie_ma_06'))
    await settle()
    expect(result.current.hasCategorySearch).toBe(true)
    expect(result.current.categorySections.matches).toEqual([])

    const requestsBeforeClear = mockedFetch.mock.calls.length
    const paramsBeforeClear = mockSetParams.mock.calls.length
    commits.length = 0
    await act(() => result.current.setCategoryQuery(cleared))
    const emptyInputCommits = commits.filter(commit => commit.input === cleared)
    expect(emptyInputCommits.length).toBeGreaterThan(0)
    // Check each committed render, not only the settled deferred result. The
    // old zero-match branch may otherwise detach the very next Tab target.
    for (const commit of emptyInputCommits) {
      expect(commit.applied).toBe('')
      expect(commit.searching).toBe(false)
      expect(commit.sections).toEqual(unfiltered)
    }
    expect(mockedFetch).toHaveBeenCalledTimes(requestsBeforeClear)
    expect(mockSetParams).toHaveBeenCalledTimes(paramsBeforeClear)
  })

  it('only emits a short authenticated map link after public verification, and preserves private navigation', async () => {
    const place = { id: '2913', title: 'Place', latNumber: 53.42, lngNumber: 29.69 } as CatalogPlace
    const fetchMarker = jest.mocked(fetchPublicCatalogMarker)
    useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: '101' })
    fetchMarker.mockResolvedValueOnce(place).mockRejectedValueOnce(new PrivateCatalogMarkerError())
      .mockRejectedValueOnce(new ApiError(401, 'Missing signed credentials'))
      .mockRejectedValueOnce(new ApiError(404, 'Blocked marker'))
    try {
      const { result } = await renderController()
      await settle()
      expect(fetchMarker).not.toHaveBeenCalled()

      await act(() => result.current.openOnMap(place))
      await settle()
      expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/map', params: { placeId: '2913' } })

      await act(() => result.current.openOnMap(place))
      await settle()
      expect(mockPush).toHaveBeenLastCalledWith({
        pathname: '/map', params: expect.objectContaining({ placeId: '2913', lat: '53.42', focusPlace: '1' }),
      })
      mockPush.mockClear()
      await act(() => result.current.openOnMap(place))
      await settle()
      await act(() => result.current.openOnMap(place))
      await settle()
      expect(mockPush).not.toHaveBeenCalled()

    } finally {
      await act(() => useAuthStore.setState({ authReady: true, isAuthenticated: false, userId: null }))
    }
  })

  it('keeps the complete map address for a click before the session is known (#4119)', async () => {
    const place = { id: '2913', title: 'Place', latNumber: 53.42, lngNumber: 29.69 } as CatalogPlace
    const fetchMarker = jest.mocked(fetchPublicCatalogMarker)
    fetchMarker.mockClear()
    mockPush.mockClear()
    useAuthStore.setState({ authReady: false, isAuthenticated: false, userId: null })
    try {
      const { result } = await renderController()
      await settle()
      await act(() => result.current.openOnMap(place))
      await settle()
      expect(fetchMarker).not.toHaveBeenCalled()
      expect(mockPush).toHaveBeenCalledTimes(1)
      expect(mockPush).toHaveBeenLastCalledWith({
        pathname: '/map', params: expect.objectContaining({ placeId: '2913', lat: '53.42', lng: '29.69', focusPlace: '1' }),
      })
    } finally {
      await act(() => useAuthStore.setState({ authReady: true, isAuthenticated: false, userId: null }))
    }
  })

  it('uses the linked city instead of a stored default and never shows the prior city order during a switch', async () => {
    const krakow = { name: 'Kraków', lat: 50.06, lng: 19.94 }
    const minsk = { name: 'Minsk', lat: 53.9, lng: 27.56 }
    const incoming = deferred<PlacesCatalogPage>()
    mockParams = { category: '', sort: 'distance', from: 'Kraków', from_lat: '50.06', from_lng: '19.94' }
    window.history.replaceState(null, '', `/places?${new URLSearchParams(mockParams as Record<string, string>)}`)
    useDepartureOriginStore.getState().setOrigin(minsk)
    mockedFetch.mockImplementation(async (params) => params.origin?.lat === minsk.lat ? incoming.promise : CATALOG_PAGE)
    try {
      const { result } = await renderControllerWithOriginSync()
      await settle()
      expect(result.current.departureOrigin).toEqual(krakow)
      expect(result.current.effectiveSort).toBe('distance')
      expect(mockedFetch.mock.calls.filter(([params]) => params.sort === 'distance').map(([params]) => params.origin))
        .toEqual([{ lat: 50.06, lng: 19.94 }])
      expect(result.current.visiblePlaces).toEqual(CATALOG_PAGE.places)
      expect(result.current.viewHref).toMatchObject({
        params: { sort: 'distance', from: 'Kraków', from_lat: '50.06000', from_lng: '19.94000' },
      })

      await act(() => useDepartureOriginStore.getState().setOrigin(minsk))
      await tick(1)
      expect(result.current.visiblePlaces).toEqual([])
      expect(mockedFetch.mock.calls.some(([params]) => params.page === 1 && params.origin?.lat === minsk.lat)).toBe(true)
      await act(() => incoming.resolve(FILTERED_PAGE))
      await settle()
      expect(result.current.visiblePlaces).toEqual(FILTERED_PAGE.places)
    } finally {
      await act(() => useDepartureOriginStore.getState().setOrigin(null))
    }
  })

  it('does not request a distance list before the city sync reports', async () => {
    mockParams = { category: '', sort: 'distance', from: 'Kraków', from_lat: '50.06', from_lng: '19.94' }
    window.history.replaceState(null, '', `/places?${new URLSearchParams(mockParams as Record<string, string>)}`)
    const { result } = await renderController()
    await settle()
    expect(result.current.originSync).toMatchObject({ urlKey: JSON.stringify(['Kraków', '50.06', '19.94']) })
    expect(result.current.originPickerRequested).toBe(false)
    expect(mockedFetch).not.toHaveBeenCalled()
  })

  // #3706: открытое обсуждение в адресе читает экран один раз и отдаёт карточкам
  // номер точки; мусор в ключе обсуждения ничего не открывает.
  it('reads the open discussion from the address once for the whole catalog', async () => {
    mockParams = { category: '', discussion: '101' }
    mockedFetch.mockResolvedValue({
      ...CATALOG_PAGE,
      places: [{ ...CATALOG_PAGE.places[0], id: '101' }, ...CATALOG_PAGE.places.slice(1)],
    })
    const { result } = await renderController()
    await settle()
    expect(result.current.requestedDiscussionId).toBe(101)
    expect(mockSetParams).not.toHaveBeenCalled()
  })

  it('clears only a missing discussion after the requested catalog has settled', async () => {
    mockParams = { category: '', country: 'by', q: 'озеро', discussion: '101' }
    const list = deferred<PlacesCatalogPage>()
    mockedFetch.mockReturnValue(list.promise)
    const { result } = await renderController()
    await settle()
    expect(mockSetParams).not.toHaveBeenCalled()

    list.resolve({ ...CATALOG_PAGE, countryFacets: [{ ...CATALOG_FACETS.countryFacets[0], code: 'by' }] })
    await settle()
    expect(mockSetParams.mock.calls).toEqual([[{ discussion: undefined }]])
    expect(result.current.appliedQuery).toBe('озеро')
    expect(result.current.selectedCountry).toBe('by')
  })

  it('retains the discussion parameter if the current list fails', async () => {
    mockParams = { category: '', discussion: '101' }
    mockedFetch.mockRejectedValue(timeoutError())
    await renderController()
    await settle()
    expect(mockSetParams).not.toHaveBeenCalled()
  })

  it('retains a discussion for a point loaded on a later page of the current list', async () => {
    const laterPage = makePlaces(101, 20)
    laterPage[0] = { ...laterPage[0], id: '101' }
    mockedFetch.mockImplementation(async ({ page }) => page === 2
      ? { ...CATALOG_PAGE, places: laterPage }
      : CATALOG_PAGE)
    const { result, rerender } = await renderController()
    await settle()
    await act(() => result.current.loadMorePlaces())
    await settle()

    mockParams = { ...mockParams, discussion: '101' }
    await rerender()
    expect(result.current.requestedDiscussionId).toBe(101)
    expect(mockSetParams).not.toHaveBeenCalled()
    expect(mockedFetch.mock.calls.filter(([params]) => params.page === 2)).toHaveLength(1)
  })

  it('ignores a malformed discussion key in the address', async () => {
    mockParams = { category: '', discussion: '1e3' }
    const { result } = await renderController()
    await settle()
    expect(result.current.requestedDiscussionId).toBeNull()
  })

  it('preserves a malformed percent escape from the URL without crashing the catalog', async () => {
    mockParams = { category: ' 100% nature ' }
    const { result } = await renderController()
    await settle()
    expect(result.current.selectedCategories).toEqual(['100% nature'])
    expect(callParams(0).categories).toEqual(['100% nature'])
    expect(result.current.resultsStatus).toBe('list')
  })

  it.each([5, 0])('resolves an old Russian link to the selected Polish chip with %i results', async (count) => {
    mockLanguage = 'pl'
    mockParams = { category: 'Парковка' }
    const russianDictionary = deferred<Awaited<ReturnType<typeof fetchPointCategoryDictionary>>>()
    jest.mocked(fetchPointCategoryDictionary).mockImplementationOnce(() => russianDictionary.promise)
    const page: PlacesCatalogPage = {
      places: makePlaces(1, count), count,
      categoryFacets: count ? [{ id: 91, name: 'Parking', count }] : [],
      countryFacets: [],
    }
    mockedFetch.mockResolvedValue(page)

    const { result } = await renderController()
    await settle()

    expect(callParams(0)).toMatchObject({ lang: 'pl', categories: ['Парковка'] })
    expect(fetchPointCategoryDictionary).toHaveBeenCalledWith('ru')
    expect(result.current.categoryScopeStatus).toBe('loading')
    expect(result.current.filteredCategoryFacets).toEqual([])
    await act(() => result.current.handleToggleCategory('91'))
    expect(mockSetParams).not.toHaveBeenCalled()

    russianDictionary.resolve([{ id: '91', name: 'Парковка' }])
    await settle()
    expect(jest.mocked(fetchPointCategoryDictionary).mock.calls.map(([lang]) => lang))
      .toEqual(count ? ['ru'] : ['ru', 'pl'])
    expect(result.current.selectedCategoryValues).toEqual(['91'])
    expect(result.current.selectedCategoryLabels).toEqual(['Parking'])
    expect(result.current.filteredCategoryFacets).toEqual([{ id: 91, name: 'Parking', count }])

    await act(() => result.current.handleToggleCategory('91'))
    expect(mockSetParams).toHaveBeenCalledWith({ category: '' })
    expect(result.current.selectedCategoryValues).toEqual([])
  })

  it('retries the failing catalog before a previously failed legacy category lookup', async () => {
    mockLanguage = 'pl'
    mockParams = { category: 'Парковка' }
    const dictionary = jest.mocked(fetchPointCategoryDictionary)
    for (let attempt = 0; attempt < 4; attempt++) dictionary.mockRejectedValueOnce(new Error('Dictionary unavailable'))
    mockedFetch.mockImplementation(async ({ q }) => {
      if (q) throw timeoutError()
      return CATALOG_PAGE
    })

    const { result } = await renderController()
    await settle()
    await settle()
    expect(result.current.scopeStatus).toBe('ready')
    expect(result.current.categoryScopeStatus).toBe('error')

    await act(() => result.current.handleQueryChange('новый запрос'))
    await settle()
    expect(result.current.scopeStatus).toBe('error')
    dictionary.mockClear()
    mockedFetch.mockClear()

    await act(() => result.current.retryCategoryScope())
    await settle()
    expect(dictionary).not.toHaveBeenCalled()
    expect(mockedFetch).toHaveBeenCalledTimes(1)
    expect(callParams(0)).toMatchObject({ q: 'новый запрос', lang: 'pl', categories: ['Парковка'] })
  })

  it.each(['Польша', 'pl'])('localizes a country in empty search results without rewriting %s', async (country) => {
    mockLanguage = 'pl'
    mockParams = { q: 'без совпадений', country }
    mockedFetch.mockImplementation(async ({ q }) => q
      ? { places: [], count: 0, categoryFacets: [], countryFacets: [] }
      : { ...CATALOG_PAGE, countryFacets: [{ id: null, code: 'pl', name: 'Polska', count: 120 }] },
    )

    const { result } = await renderController()
    await settle()
    await settle()

    expect(mockedFetch).toHaveBeenCalledTimes(country === 'pl' ? 1 : 2)
    expect(callParams(0)).toMatchObject({ q: 'без совпадений', country, lang: 'pl', perPage: 20 })
    if (country !== 'pl') expect(callParams(1)).toEqual({ country, lang: 'pl', page: 1, perPage: 1 })
    expect(result.current.selectedCountry).toBe('pl')
    expect(result.current.selectedCountryLabel).toBe('Polska')
    expect(result.current.catalogTotal).toBe(0)
    expect(result.current.resultsStatus).toBe('empty')
    expect(mockSetParams).not.toHaveBeenCalled()
  })

  it('implicit starter route makes only one filtered list calculation and leaves uncached scope idle', async () => {
    mockParams = {}
    const { result } = await renderController()
    await settle()
    expect(mockedFetch).toHaveBeenCalledTimes(1)
    expect(callParams(0)).toEqual({ page: 1, perPage: 20, lang: 'ru', categories: [...DEFAULT_CATEGORY_SELECTION], sort: 'default' })
    expect(result.current.selectedCategories).toEqual([...DEFAULT_CATEGORY_SELECTION])
    expect(result.current.scopeStatus).toBe('idle')
    expect(result.current.isScopeLoading).toBe(false)
    expect(result.current.showLoadedCounts).toBe(false)
    expect(result.current.countryFacets).toEqual([])
    expect(queryClient.getQueryData(queryKeys.placesCatalogScope({ lang: 'ru' }))).toBeUndefined()
    expect(result.current.collectionCards.map(({ countReady }) => countReady)).toEqual([true, false, false, false])
    expect(result.current.collectionCards[0].count).toBe(7)
  })

  it.each(['country', 'filters', 'search'] as const)('implicit route waits for the list then requests one scope on %s intent', async (intent) => {
    mockParams = {}
    const list = deferred<PlacesCatalogPage>()
    mockedFetch.mockImplementation((params) => params.categories?.length ? list.promise : Promise.resolve(CATALOG_PAGE))
    const { result } = await renderController()
    await tick(1)
    await act(() => {
      if (intent === 'country') result.current.setCountryMenuVisible(true)
      else if (intent === 'filters') result.current.setFiltersOpen(true)
      else result.current.requestCatalogScope()
    })
    await settle()
    expect(mockedFetch).toHaveBeenCalledTimes(1)
    expect(result.current.scopeStatus).toBe('loading')
    list.resolve(FILTERED_PAGE)
    await settle()
    expect(mockedFetch).toHaveBeenCalledTimes(2)
    expect(callParams(1)).toEqual({ page: 1, perPage: 1, lang: 'ru' })
    expect(result.current.scopeStatus).toBe('ready')
    await act(() => result.current.setCountryMenuVisible(true))
    await settle()
    expect(mockedFetch).toHaveBeenCalledTimes(2)
  })

  it('implicit route observes matching full-scope cache without an automatic scope request', async () => {
    mockParams = {}
    const { result } = await renderController()
    queryClient.setQueryData(queryKeys.placesCatalogScope({ lang: 'ru' }), { count: 120, ...CATALOG_FACETS })
    await settle()
    expect(mockedFetch).toHaveBeenCalledTimes(1)
    expect(result.current.catalogTotal).toBe(120)
    expect(result.current.countryFacets).toEqual(CATALOG_FACETS.countryFacets)
    expect(result.current.scopeStatus).toBe('ready')
  })

  it('scope timeout leaves a recoverable filter error and manual retry requests only scope', async () => {
    mockParams = {}
    mockedFetch.mockImplementation(async (params) => {
      if (params.categories?.length) return FILTERED_PAGE
      throw timeoutError()
    })
    const { result } = await renderController()
    await settle()
    await act(() => result.current.setCountryMenuVisible(true))
    await settle()
    expect(mockedFetch).toHaveBeenCalledTimes(2)
    expect(result.current.scopeStatus).toBe('error')
    expect(result.current.countryFacets).toEqual([])
    expect(result.current.showLoadedCounts).toBe(false)
    mockedFetch.mockResolvedValue(CATALOG_PAGE)
    await act(() => result.current.retryScope())
    await settle()
    expect(mockedFetch).toHaveBeenCalledTimes(3)
    expect(callParams(2)).toEqual({ page: 1, perPage: 1, lang: 'ru' })
    expect(result.current.scopeStatus).toBe('ready')
  })

  it('changing country does not present the previous country scope while the new list is pending', async () => {
    mockParams = {}
    const { result } = await renderController()
    queryClient.setQueryData(queryKeys.placesCatalogScope({ lang: 'ru' }), { count: 120, ...CATALOG_FACETS })
    await settle()
    const nextList = deferred<PlacesCatalogPage>()
    mockedFetch.mockImplementation((params) => params.categories?.length ? nextList.promise : Promise.resolve({ ...CATALOG_PAGE, count: 0, countryFacets: [], categoryFacets: [] }))
    await act(() => result.current.handleSelectCountry('pl'))
    await tick(1)
    expect(result.current.showLoadedCounts).toBe(false)
    // Меню не ждёт суженный страной объём: уже известные страны запроса остаются.
    expect(result.current.countryFacets).toEqual(CATALOG_FACETS.countryFacets)
    expect(result.current.scopeStatus).toBe('loading')
    expect(mockedFetch).toHaveBeenCalledTimes(2)
    nextList.resolve({ ...FILTERED_PAGE, places: [], count: 0 })
    await settle()
    expect(mockedFetch).toHaveBeenCalledTimes(3)
    expect(callParams(2)).toEqual({ page: 1, perPage: 1, lang: 'ru', country: 'pl' })
    expect(result.current.catalogTotal).toBe(0)
    expect(result.current.showLoadedCounts).toBe(true)
    expect(result.current.countryFacets).toEqual(CATALOG_FACETS.countryFacets)
  })

  it('keeps a matching country visible when the selected country has no hits for the new query', async () => {
    mockParams = { category: '', country: 'pl', q: 'Wieliczka' }
    const polandMiss = { places: [] as PlacesCatalogPage['places'], count: 0, categoryFacets: [], countryFacets: [] }
    const belarusHit: PlacesCatalogPage = {
      places: makePlaces(1, 11),
      count: 11,
      categoryFacets: [],
      countryFacets: [{ id: null, code: 'by', name: 'Беларусь', count: 11 }],
    }
    mockedFetch.mockImplementation(async (params) => (
      params.country ? polandMiss : params.q === 'Криницы' ? belarusHit : CATALOG_PAGE
    ))

    const { result } = await renderController()
    await settle()
    expect(result.current.selectedCountry).toBe('pl')

    await act(() => result.current.handleQueryChange('Криницы'))
    await settle()
    expect(result.current.query).toBe('Криницы')
    expect(result.current.selectedCountry).toBe('pl')
    expect(result.current.catalogTotal).toBe(0)
    expect(result.current.totalCount).toBe(0)

    await act(() => result.current.setCountryMenuVisible(true))
    await settle()

    expect(result.current.query).toBe('Криницы')
    expect(result.current.selectedCountry).toBe('pl')
    expect(result.current.selectedCountryLabel).not.toBe('Беларусь')
    expect(result.current.catalogTotal).toBe(0)
    expect(result.current.totalCount).toBe(0)
    expect(result.current.countryFacets).toEqual(belarusHit.countryFacets)
    expect(result.current.countryMenuTotal).toBe(11)
    expect(result.current.countryMenuCountsReady).toBe(true)
    expect(mockedFetch.mock.calls.some(([params]) =>
      params.q === 'Криницы' && params.country == null && params.perPage === 1 && params.categories == null,
    )).toBe(true)
    expect(mockedFetch.mock.calls.some(([params]) =>
      params.q === 'Криницы' && params.country === 'pl' && params.perPage === 20,
    )).toBe(true)
    expect(mockSetParams).not.toHaveBeenCalledWith(expect.objectContaining({ country: '' }))
  })

  it('country menu retry re-reads only the unfiltered-by-country scope, not the narrowed one', async () => {
    mockParams = { category: '', country: 'pl', q: 'Криницы' }
    const polandMiss = { places: [] as PlacesCatalogPage['places'], count: 0, categoryFacets: [], countryFacets: [] }
    const belarusHit = { count: 11, categoryFacets: [], countryFacets: [{ id: null, code: 'by', name: 'Беларусь', count: 11 }] }
    let menuScopeFails = true
    mockedFetch.mockImplementation(async (params) => {
      if (params.country) return polandMiss
      if (menuScopeFails) throw timeoutError()
      return { ...belarusHit, places: makePlaces(1, 1) }
    })
    const { result } = await renderController()
    await settle()
    await act(() => result.current.setCountryMenuVisible(true))
    await settle()
    expect(result.current.countryMenuStatus).toBe('error')
    expect(result.current.scopeStatus).toBe('ready')
    expect(result.current.countryMenuCountsReady).toBe(false)
    const callsBeforeRetry = mockedFetch.mock.calls.length

    menuScopeFails = false
    await act(() => result.current.retryCountryMenu())
    await settle()
    const retryCalls = mockedFetch.mock.calls.slice(callsBeforeRetry).map(([params]) => params)
    expect(retryCalls).toEqual([{ page: 1, perPage: 1, lang: 'ru', q: 'Криницы' }])
    expect(result.current.countryMenuStatus).toBe('ready')
    expect(result.current.countryFacets).toEqual(belarusHit.countryFacets)
    expect(result.current.countryMenuTotal).toBe(11)
    expect(result.current.catalogTotal).toBe(0)
  })

  it.each(['ready', 'error'] as const)('hides the previous %s facet state during search debounce', async (previousStatus) => {
    mockParams = { category: 'Замок', q: 'замок' }
    mockedFetch.mockImplementation(async ({ q, perPage }) => {
      if (q === 'замок' && perPage === 1) {
        if (previousStatus === 'error') throw timeoutError()
        return CATALOG_PAGE
      }
      return FILTERED_PAGE
    })
    const { result } = await renderController()
    await settle()
    expect(result.current.scopeStatus).toBe(previousStatus)
    expect(mockedFetch).toHaveBeenCalledTimes(2)

    await act(() => result.current.handleQueryChange('библиотека'))
    expect(result.current.scopeStatus).toBe('loading')
    expect(result.current.showLoadedCounts).toBe(false)
    expect(result.current.countryFacets).toEqual([])
    await tick(399)
    expect(mockedFetch).toHaveBeenCalledTimes(2)

    await settle()
    expect(result.current.scopeStatus).toBe('ready')
    expect(result.current.catalogTotal).toBe(FILTERED_PAGE.count)
    expect(mockedFetch).toHaveBeenCalledTimes(4)
    expect(callParams(3)).toEqual({ page: 1, perPage: 1, lang: 'ru', q: 'библиотека' })
  })

  it('Reset from implicit featured commits explicit All atomically and never reselects featured', async () => {
    mockParams = {}
    window.history.replaceState(null, '', '/places')
    const { result, rerender } = await renderController()
    await settle()
    mockSetParams.mockClear()
    await act(() => result.current.resetAll())
    mockParams = { q: '', category: '', country: '' }
    await rerender({})
    await settle()
    expect(mockReplace).toHaveBeenLastCalledWith('/places?category=&q=')
    expect(result.current.selectedCategories).toEqual([])
    expect(mockedFetch).toHaveBeenCalledTimes(2)
    expect(callParams(1)).toEqual({ page: 1, perPage: 20, lang: 'ru', sort: 'default' })
    expect(result.current.catalogTotal).toBe(120)
  })

  it('первое открытие без фильтров: один запрос на список, итог и фасеты', async () => {
    const { result } = await renderController()
    await settle()

    expect(result.current.resultsStatus).toBe('list')
    expect(mockedFetch).toHaveBeenCalledTimes(1)
    expect(callParams(0)).toEqual({ page: 1, perPage: 20, lang: 'ru', sort: 'default' })
    expect(result.current.visiblePlaces).toHaveLength(20)
    expect(result.current.totalCount).toBe(120)
    // Итог каталога и фасеты пришли из того же ответа, а не отдельным запросом.
    expect(result.current.catalogTotal).toBe(120)
    expect(result.current.showLoadedCounts).toBe(true)
    expect(result.current.isScopeLoading).toBe(false)
    expect(result.current.filteredCategoryFacets).toEqual(CATALOG_FACETS.categoryFacets)
    expect(result.current.countryFacets).toEqual(CATALOG_FACETS.countryFacets)
    // Счётчик подборки клиент не выдумывает: до её открытия числа нет.
    expect(result.current.collectionCards.map((card) => card.countReady)).toEqual([false, false, false, false])
  })

  it('выбор подборки: один запрос списка, объём без категорий остаётся из кэша', async () => {
    const { result } = await renderController()
    await settle()
    const nature = result.current.collectionCards.find((card) => card.id === 'nature')!

    await act(() => result.current.selectCategoryCollection(nature))
    await settle()

    expect(result.current.totalCount).toBe(7)
    expect(mockedFetch).toHaveBeenCalledTimes(2)
    expect(callParams(1)).toEqual({ page: 1, perPage: 20, lang: 'ru', categories: [...nature.categories], sort: 'default' })
    // Фасеты ответа сужены до подборки, но панель категорий показывает весь каталог.
    expect(result.current.catalogTotal).toBe(120)
    expect(result.current.filteredCategoryFacets.map((facet) => facet.name)).toEqual(
      expect.arrayContaining(['Замок', 'Озеро']),
    )
    // Счётчик подборки взят из ответа её списка; остальные по-прежнему без числа.
    expect(result.current.collectionCards.filter((card) => card.countReady)).toEqual([
      expect.objectContaining({ id: 'nature', count: 7 }),
    ])

    // Возврат ко всем местам — из кэша, без запроса.
    await act(() => result.current.handleClearCategories())
    await settle()
    expect(result.current.totalCount).toBe(120)
    expect(mockedFetch).toHaveBeenCalledTimes(2)
  })

  it('заход по ссылке с категорией: объём запрашивается после ответа списка, не параллельно', async () => {
    mockParams = { category: 'Замок' }
    const list = deferred<PlacesCatalogPage>()
    const scope = deferred<PlacesCatalogPage>()
    mockedFetch.mockImplementation((params) => (params.categories?.length ? list.promise : scope.promise))

    const { result } = await renderController()
    await settle()

    // Список ещё в пути — второго расчёта рядом с ним нет.
    expect(mockedFetch).toHaveBeenCalledTimes(1)
    expect(callParams(0)).toEqual({ page: 1, perPage: 20, lang: 'ru', categories: ['43'], sort: 'default' })
    expect(result.current.isScopeLoading).toBe(true)

    list.resolve(FILTERED_PAGE)
    await settle()
    expect(mockedFetch).toHaveBeenCalledTimes(2)
    expect(callParams(1)).toEqual({ page: 1, perPage: 1, lang: 'ru' })

    scope.resolve({ ...CATALOG_PAGE, places: makePlaces(1, 1) })
    await settle()

    expect(result.current.catalogTotal).toBe(120)
    expect(result.current.totalCount).toBe(7)
    expect(result.current.isScopeLoading).toBe(false)
    expect(mockedFetch).toHaveBeenCalledTimes(2)
  })

  it('заход по ссылке с категорией: список не ответил — объём не запрашивается', async () => {
    mockParams = { category: 'Замок' }
    mockedFetch.mockRejectedValue(timeoutError())

    const { result } = await renderController()
    await settle()

    expect(result.current.resultsStatus).toBe('error')
    expect(mockedFetch).toHaveBeenCalledTimes(1)
    expect(result.current.isScopeLoading).toBe(false)
    expect(result.current.showLoadedCounts).toBe(false)
  })

  it('таймаут: повторов нет, ошибка с ручным «Повторить»', async () => {
    mockedFetch.mockRejectedValue(timeoutError())

    const { result } = await renderController()
    await settle()

    expect(result.current.resultsStatus).toBe('error')
    expect(mockedFetch).toHaveBeenCalledTimes(1)
    expect(result.current.loadErrorDescription).toContain('Сервер не отвечает')

    mockedFetch.mockImplementation(async () => CATALOG_PAGE)
    await act(() => {
      void result.current.placesQuery.refetch()
    })
    await settle()

    expect(result.current.resultsStatus).toBe('list')
    expect(mockedFetch).toHaveBeenCalledTimes(2)
  })

  it('504 от шлюза: сервер ещё считает — повторов нет', async () => {
    mockedFetch.mockRejectedValue(new ApiError(504, 'HTTP 504: '))

    const { result } = await renderController()
    await settle()

    expect(result.current.resultsStatus).toBe('error')
    expect(mockedFetch).toHaveBeenCalledTimes(1)
  })

  it('обрыв соединения: ровно один повтор', async () => {
    mockedFetch.mockRejectedValue(connectionError())

    const { result } = await renderController()
    await settle()

    expect(result.current.resultsStatus).toBe('error')
    expect(mockedFetch).toHaveBeenCalledTimes(2)
    expect(result.current.loadErrorDescription).toContain('Проверьте соединение')
  })

  it('503 «каталог занят»: один повтор, и он доводит до списка', async () => {
    mockedFetch.mockRejectedValueOnce(new ApiError(503, 'HTTP 503: Service Unavailable'))

    const { result } = await renderController()
    await settle()

    expect(result.current.resultsStatus).toBe('list')
    expect(mockedFetch).toHaveBeenCalledTimes(2)
    expect(result.current.catalogTotal).toBe(120)
  })

  it('requests page two once when scrolling and clicking reach the same pending page', async () => {
    const nextPage = deferred<PlacesCatalogPage>()
    mockedFetch.mockImplementation(({ page }) => page === 2 ? nextPage.promise : Promise.resolve(CATALOG_PAGE))
    const { result } = await renderController()
    await settle()

    await act(() => {
      result.current.handleScroll(NEAR_BOTTOM_SCROLL)
      result.current.loadMorePlaces()
    })
    await tick(1)
    expect(mockedFetch.mock.calls.filter(([params]) => params.page === 2)).toHaveLength(1)

    nextPage.resolve({ ...CATALOG_PAGE, places: makePlaces(21, 20) })
    await settle()
    expect(result.current.visiblePlaces).toHaveLength(40)
  })

  it('сбой дозагрузки: список остаётся, скролл не повторяет, кнопка — только эту страницу', async () => {
    mockedFetch.mockImplementation(async (params) => {
      if (params.page === 1) return { ...CATALOG_PAGE, count: 40 }
      throw timeoutError()
    })
    const { result } = await renderController()
    await settle()

    // Автодогрузка по скроллу запрашивает вторую страницу — она падает по таймауту.
    await act(() => result.current.handleScroll(NEAR_BOTTOM_SCROLL))
    await settle()
    expect(result.current.loadMoreFailed).toBe(true)
    expect(mockedFetch).toHaveBeenCalledTimes(2)
    expect(callParams(1)).toMatchObject({ page: 2 })
    expect(result.current.resultsStatus).toBe('list')
    expect(result.current.visiblePlaces).toHaveLength(20)

    // Скролл у низа списка больше ничего не шлёт.
    await act(() => result.current.handleScroll(NEAR_BOTTOM_SCROLL))
    await settle()
    expect(mockedFetch).toHaveBeenCalledTimes(2)

    // Кнопка в подвале повторяет одну несостоявшуюся страницу, а не весь список.
    mockedFetch.mockImplementation(async () => ({ ...CATALOG_PAGE, count: 40, places: makePlaces(21, 20) }))
    await act(() => result.current.loadMorePlaces())
    await settle()

    expect(result.current.visiblePlaces).toHaveLength(40)
    expect(mockedFetch).toHaveBeenCalledTimes(3)
    expect(callParams(2)).toMatchObject({ page: 2 })
    expect(result.current.loadMoreFailed).toBe(false)
  })

  it('инвалидация каталога (блок автора) без категорий: перечитывается только список', async () => {
    const { result } = await renderController()
    await settle()
    expect(mockedFetch).toHaveBeenCalledTimes(1)

    await act(() => invalidateBlockSensitiveQueries(queryClient, 'block'))
    await settle()

    // Объём заново заполняет первая страница списка: отдельного `perPage=1` нет.
    expect(mockedFetch).toHaveBeenCalledTimes(2)
    expect(callParams(1)).toEqual({ page: 1, perPage: 20, lang: 'ru', sort: 'default' })
    expect(result.current.catalogTotal).toBe(120)
  })

  it('serializes a replacement without a country key and retains unrelated route state', () => {
    const href = 'https://metravel.by/places?q=Wieliczka&country=pl&category=&sort=name&from=home#results'
    expect(buildPlacesCountryResetHref(href)).toBe('/places?q=Wieliczka&category=&sort=name&from=home#results')
    expect(buildPlacesCountryResetHref(href, true)).toBe('/places?q=&category=&sort=name&from=home#results')
    expect(buildPlacesCountryResetHref('https://metravel.by/places?country=pl')).toBe('/places')
  })

  it('clears only the country from the route without changing the search, category or sort', async () => {
    mockParams = { q: 'Wieliczka', category: '', country: 'pl', sort: 'name' }
    window.history.replaceState(null, '', '/places?q=Wieliczka&category=&country=pl&sort=name')
    const { result } = await renderController()
    await settle()

    await act(() => result.current.handleSelectCountry(null))
    await settle()

    expect(mockReplace).toHaveBeenLastCalledWith('/places?q=Wieliczka&category=&sort=name')
    expect(result.current.selectedCountry).toBeNull()
    expect(result.current.appliedQuery).toBe('Wieliczka')
    expect(result.current.sortMode).toBe('name')
  })

  it('«Сбросить» при поиске и подборке: запроса промежуточного состояния нет', async () => {
    window.history.replaceState(null, '', '/places')
    const { result } = await renderController()
    await settle()
    const nature = result.current.collectionCards.find((card) => card.id === 'nature')!
    await act(() => result.current.selectCategoryCollection(nature))
    await settle()
    await act(() => result.current.handleQueryChange('зам'))
    await settle()
    // Список подборки с поиском и после него объём для этого поиска.
    expect(mockedFetch).toHaveBeenCalledTimes(4)
    expect(callParams(2)).toEqual({ page: 1, perPage: 20, lang: 'ru', q: 'зам', categories: [...nature.categories], sort: 'default' })
    expect(callParams(3)).toEqual({ page: 1, perPage: 1, lang: 'ru', q: 'зам' })

    // Очищенный поиск применяется в тот же рендер, что и сброс фильтров: запрос
    // «старый поиск без категорий» не уходит, каталог без фильтров — из кэша.
    mockSetParams.mockClear()
    await act(() => result.current.resetAll())
    await settle()

    expect(mockedFetch).toHaveBeenCalledTimes(4)
    expect(mockReplace).toHaveBeenLastCalledWith('/places?category=&q=')
    expect(result.current.selectedCategories).toEqual([])
    expect(result.current.appliedQuery).toBe('')
    expect(result.current.totalCount).toBe(120)
  })

  it('поиск: один запрос на паузу ввода, а не на каждый символ', async () => {
    const { result } = await renderController()
    await settle()

    await act(() => result.current.handleQueryChange('з'))
    await act(() => result.current.handleQueryChange('за'))
    await act(() => result.current.handleQueryChange('зам'))
    await tick(399)
    expect(mockedFetch).toHaveBeenCalledTimes(1)

    await settle()

    expect(mockedFetch).toHaveBeenCalledTimes(2)
    expect(callParams(1)).toEqual({ page: 1, perPage: 20, lang: 'ru', q: 'зам', sort: 'default' })
  })
  it('URL filters commit before the only initial list request, including the debounced q', async () => {
    mockParams = { q: 'замок', category: 'Замок', country: 'by' }
    await renderController({ isCompact: true, isWide: false, hasMeasuredWidth: true })
    await tick(399)
    expect(mockedFetch).not.toHaveBeenCalled()
    expect(mockedGroups).not.toHaveBeenCalled()
    await tick(1)
    await tick(1)
    expect(callParams(0)).toEqual({ page: 1, perPage: 20, lang: 'ru', q: 'замок', categories: ['43'], country: 'by', sort: 'default' })
    expect(mockedFetch.mock.calls.every(([p]) => p.q === 'замок' && p.country === 'by')).toBe(true)
    expect(mockedGroups).not.toHaveBeenCalled()
  })

  it('searches the selected country across categories and restores the starter on clear', async () => {
    mockParams = { country: 'by' }
    const { result } = await renderController({ isCompact: true, isWide: false, hasMeasuredWidth: true })
    await settle()
    expect(result.current.selectedCategories).toEqual(DEFAULT_CATEGORY_SELECTION)
    expect(result.current.showCategoryScope).toBe(false)
    expect(mockedFetch).toHaveBeenCalledTimes(1)
    expect(callParams(0)).toMatchObject({ categories: DEFAULT_CATEGORY_SELECTION, country: 'by' })

    await act(() => result.current.handleQueryChange('Национальная'))
    await act(() => result.current.handleQueryChange('  Национальная библиотека  '))
    await act(() => result.current.handleScroll(NEAR_BOTTOM_SCROLL))
    await tick(399)
    expect(mockedFetch).toHaveBeenCalledTimes(1)
    await settle()
    expect(mockedFetch).toHaveBeenCalledTimes(2)
    const search = { perPage: 20, lang: 'ru', q: 'Национальная библиотека', country: 'by', sort: 'default' }
    expect(callParams(1)).toEqual({ page: 1, ...search })
    expect(result.current.showCategoryScope).toBe(true)
    expect(result.current.selectedCategories).toEqual([])

    await act(() => result.current.loadMorePlaces())
    await settle()
    expect(callParams(2)).toEqual({ page: 2, ...search })
    await act(() => result.current.handleQueryChange(''))
    await settle()
    expect(result.current.selectedCategories).toEqual(DEFAULT_CATEGORY_SELECTION)
    expect(result.current.appliedQuery).toBe('')
    expect(mockSetParams.mock.calls.every(([params]) => !Object.hasOwn(params, 'category'))).toBe(true)
    expect(mockedFetch.mock.calls.some(([params]) => params.q && params.categories)).toBe(false)
  })

  it.each([undefined, ''])('first search from a link uses all categories with category=%s', async (category) => {
    mockParams = { country: 'by', q: ' библиотека ', category }
    const { result } = await renderController({ isCompact: true, isWide: false, hasMeasuredWidth: true })
    await tick(399)
    expect(mockedFetch).not.toHaveBeenCalled()
    await settle()
    expect(mockedFetch).toHaveBeenCalledTimes(1)
    expect(callParams(0)).toEqual({ page: 1, perPage: 20, lang: 'ru', q: 'библиотека', country: 'by', sort: 'default' })
    expect(result.current.catalogTotal).toBe(CATALOG_PAGE.count)
    await act(() => result.current.handleQueryChange('   '))
    await settle()
    expect(result.current.selectedCategories).toEqual(category === '' ? [] : DEFAULT_CATEGORY_SELECTION)
    expect(result.current.showCategoryScope).toBe(category === '')
    expect(callParams(1)).toEqual({
      page: 1, perPage: 20, lang: 'ru', country: 'by', sort: 'default',
      ...(category === undefined ? { categories: DEFAULT_CATEGORY_SELECTION } : {}),
    })
  })

  it('expands an explicit empty result to page one even with later pages cached', async () => {
    mockParams = { category: '', country: 'by', q: 'библиотека' }
    mockedFetch.mockImplementation(async ({ categories }) =>
      categories ? { ...FILTERED_PAGE, places: [], count: 0 } : CATALOG_PAGE,
    )
    const { result } = await renderController({ isCompact: true, isWide: false, hasMeasuredWidth: true })
    await settle()
    await act(() => result.current.handleSelectSort('name'))
    await settle()
    await act(() => result.current.loadMorePlaces())
    await settle()
    expect(result.current.visiblePlaces).toHaveLength(40)

    await act(() => result.current.handleToggleCategory('43'))
    await settle()
    expect(result.current.resultsStatus).toBe('empty')
    expect(result.current.selectedCategories).toEqual(['43'])

    mockedFetch.mockClear()
    mockSetParams.mockClear()
    await act(() => result.current.handleExpandSearch())
    await settle()
    expect(mockSetParams.mock.calls).toEqual([[{ category: '' }]])
    expect(mockedFetch).toHaveBeenCalledTimes(1)
    expect(callParams(0)).toEqual({ page: 1, perPage: 20, lang: 'ru', q: 'библиотека', country: 'by', sort: 'name' })
    expect(result.current.visiblePlaces).toHaveLength(20)
  })

  it('starts a changed or revisited sort at page one and keeps the exact search filters', async () => {
    mockParams = { q: 'замок', category: 'Замок', country: 'by' }
    const secondNamePage = makePlaces(200, 20)
    const namePageOne = deferred<PlacesCatalogPage>()
    mockedFetch.mockImplementation(async (params) => {
      if (params.sort === 'name' && params.page === 1) return namePageOne.promise
      return {
        ...CATALOG_PAGE,
        places: params.sort === 'name' && params.page === 2 ? secondNamePage : CATALOG_PAGE.places,
      }
    })
    const { result } = await renderController({ isCompact: true, isWide: false, hasMeasuredWidth: true })
    await settle()
    await act(() => result.current.loadMorePlaces())
    await settle()

    await act(() => result.current.handleSelectSort('name'))
    await tick(1)
    expect(result.current.visiblePlaces).toEqual([])
    expect(result.current.resultsStatus).toBe('loading')
    namePageOne.resolve(CATALOG_PAGE)
    await settle()
    await act(() => result.current.loadMorePlaces())
    await settle()
    expect(result.current.visiblePlaces).toContain(secondNamePage[0])

    await act(() => result.current.handleSelectSort('source_count'))
    await settle()
    await act(() => result.current.handleSelectSort('name'))
    await settle()
    expect(result.current.visiblePlaces).toEqual(CATALOG_PAGE.places)
    await act(() => result.current.handleSelectSort('name'))
    await settle()

    const context = { perPage: 20, lang: 'ru', q: 'замок', categories: ['43'], country: 'by' }
    expect(mockedFetch.mock.calls.map(([params]) => params).filter(({ perPage }) => perPage === 20)).toEqual([
      { ...context, page: 1, sort: 'default' },
      { ...context, page: 2, sort: 'default' },
      { ...context, page: 1, sort: 'name' },
      { ...context, page: 2, sort: 'name' },
      { ...context, page: 1, sort: 'source_count' },
      { ...context, page: 1, sort: 'name' },
    ])
    // #3688: каждая смена порядка пишется в адрес; повторный выбор того же — нет.
    expect(mockSetParams.mock.calls).toEqual([[{ sort: 'name' }], [{ sort: 'source_count' }], [{ sort: 'name' }]])
  })

  // #3688: порядок живёт в адресе. Роутер здесь настоящий по контракту:
  // `setParams` меняет параметры, экран перечитывает их тем же эффектом, что
  // после обновления страницы.
  it('keeps the chosen sort in the address and restores it after reload together with search and category', async () => {
    const layout = { isCompact: true, isWide: false, hasMeasuredWidth: true }
    mockParams = { q: 'замок', category: 'Замок' }
    mockSetParams.mockImplementation((next: Record<string, string | undefined>) => {
      mockParams = { ...mockParams, ...next }
    })
    const first = await renderController(layout)
    await settle()
    await act(() => first.result.current.handleSelectSort('name'))
    await first.rerender(layout)
    await settle()
    expect(mockParams).toEqual({ q: 'замок', category: 'Замок', sort: 'name' })
    expect(first.result.current.sortMode).toBe('name')
    await first.unmount()
    queryClient.clear()
    mockedFetch.mockClear()

    // Обновление страницы: новый экран, пустой кэш, адрес с `sort=name`.
    const reloaded = await renderController(layout)
    await settle()
    expect(reloaded.result.current.sortMode).toBe('name')
    const listCalls = mockedFetch.mock.calls.map(([params]) => params).filter(({ perPage }) => perPage === 20)
    expect(listCalls).toEqual([{ page: 1, perPage: 20, lang: 'ru', q: 'замок', categories: ['43'], sort: 'name' }])

    // Порядок по умолчанию убирает ключ, неизвестное значение адреса — тоже по умолчанию.
    await act(() => reloaded.result.current.handleSelectSort('default'))
    expect(mockParams).toEqual({ q: 'замок', category: 'Замок', sort: undefined })
    mockParams = { ...mockParams, sort: 'random' }
    await reloaded.rerender(layout)
    await settle()
    expect(reloaded.result.current.sortMode).toBe('default')
  })

  it.each([
    ['mobile', { isCompact: true, isWide: false, hasMeasuredWidth: true }, 'web'],
    ['unknown width', { isCompact: false, isWide: true, hasMeasuredWidth: false }, 'web'],
    ['native', { isCompact: false, isWide: true, hasMeasuredWidth: true }, 'ios'],
  ] as const)('does not request aggregate counts on %s', async (_name, layout, platform) => {
    Platform.OS = platform
    await renderController(layout)
    await settle()
    expect(mockedFetch).toHaveBeenCalledTimes(1)
    expect(mockedGroups).not.toHaveBeenCalled()
  })

  it('one wide aggregate waits for successful nonplaceholder list and is independent of q', async () => {
    const list = deferred<PlacesCatalogPage>()
    const order: string[] = []
    mockedFetch.mockImplementation(() => { order.push('list'); return list.promise })
    mockedGroups.mockImplementation(async () => { order.push('groups'); return { nature: 41, history: 7, featured: 52, family: 0 } })
    const { result } = await renderController()
    await tick(1)
    expect(order).toEqual(['list'])
    expect(mockedGroups).not.toHaveBeenCalled()
    list.resolve(CATALOG_PAGE)
    await settle()
    expect(order).toEqual(['list', 'groups'])
    expect(result.current.collectionCards.map(({ id, count, countReady }) => ({ id, count, countReady }))).toEqual([
      { id: 'featured', count: 52, countReady: true }, { id: 'history', count: 7, countReady: true },
      { id: 'nature', count: 41, countReady: true }, { id: 'family', count: 0, countReady: true },
    ])
    await act(() => result.current.handleQueryChange('озеро'))
    await settle()
    expect(mockedGroups).toHaveBeenCalledTimes(1)
  })

  it('aggregate failure is quiet and leaves honest unknown counts with the loaded list', async () => {
    mockedGroups.mockRejectedValue(new ApiError(504, 'still working'))
    const { result } = await renderController()
    await settle()
    expect(result.current.resultsStatus).toBe('list')
    expect(result.current.visiblePlaces).toHaveLength(20)
    expect(result.current.collectionCards.every((card) => !card.countReady)).toBe(true)
    expect(mockedGroups).toHaveBeenCalledTimes(1)
  })

})


describe('aggregate cache versus selected-list refinement', () => {
  const collections = getInterestingCategoryCollections()
  const groups = collections.map(({ id, categories }) => ({ id, categories }))
  const nature = collections.find(({ id }) => id === 'nature')!
  type Input = Parameters<typeof usePlacesCatalogQueries>[0]
  const initial: Input = { enabled: true, showCollections: true, q: undefined, categories: [...nature.categories], country: 'by', sort: 'default', lang: 'ru', collections }
  const renderQueries = async (input: Input, seed?: (client: QueryClient) => void) => {
    queryClient = new QueryClient()
    seed?.(queryClient)
    const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    return await renderHook((props: Input) => usePlacesCatalogQueries(props), { initialProps: input, wrapper })
  }
  beforeEach(() => {
    jest.useFakeTimers()
    jest.clearAllMocks()
    mockedGroups.mockReset().mockResolvedValue({})
    mockedFetch.mockResolvedValue(FILTERED_PAGE)
  })
  afterEach(() => { queryClient?.clear(); jest.useRealTimers() })

  it('partial cache does not suppress first aggregate; late aggregate cannot overwrite current selected count', async () => {
    const aggregate = deferred<Readonly<Record<string, number>>>()
    mockedGroups.mockReturnValue(aggregate.promise)
    const { result } = await renderQueries(initial, (client) => client.setQueryData(
      queryKeys.placesCatalogCollectionCounts({ country: 'by', groups, source: 'list' }), { nature: 1 },
    ))
    await settle()
    expect(mockedGroups).toHaveBeenCalledTimes(1)
    expect(result.current.collectionCounts?.nature).toBe(7)
    aggregate.resolve({ nature: 99, history: 40 })
    await settle()
    expect(result.current.collectionCounts).toEqual({ nature: 7, history: 40 })
  })

  it('isolates cached labels by locale and keeps the selected IDs during a language change', async () => {
    const country = 'pl'
    const categories = ['43']
    const polish = deferred<PlacesCatalogPage>()
    const polishPage = {
      ...CATALOG_PAGE,
      countryFacets: [{ id: null, code: 'pl', name: 'Polska', count: 120 }],
      categoryFacets: [{ id: 43, name: 'Zamek', count: 30 }],
    }
    mockedFetch.mockImplementation(({ lang }) =>
      lang === 'pl' ? polish.promise : Promise.resolve(CATALOG_PAGE),
    )
    const { result, rerender } = await renderQueries({ ...initial, country, categories, showCollections: false })
    await settle()
    expect(result.current.scope?.categoryFacets[0].name).toBe('Замок')

    await rerender({ ...initial, country, categories, lang: 'pl', showCollections: false })
    await tick(1)
    expect(result.current.firstPage).toBeUndefined()
    expect(result.current.scope).toBeUndefined()
    expect(mockedFetch.mock.calls.at(-1)?.[0]).toMatchObject({ lang: 'pl', country, categories })

    polish.resolve(polishPage)
    await settle()
    expect(result.current.scope?.categoryFacets[0]).toMatchObject({ id: 43, name: 'Zamek' })
    expect(result.current.scope?.countryFacets[0]).toMatchObject({ code: country, name: 'Polska' })
  })

  it('country and exact groups isolate cached refinements; placeholder list cannot start a new aggregate', async () => {
    mockedGroups.mockImplementation(async ({ groups }) => Object.fromEntries(groups.map(({ id }) => [id, id === 'nature' ? 99 : 40])))
    const { result, rerender } = await renderQueries(initial)
    await settle()
    expect(result.current.collectionCounts?.nature).toBe(7)
    const next = deferred<PlacesCatalogPage>()
    mockedFetch.mockReturnValue(next.promise)
    await rerender({ ...initial, country: 'pl' })
    await tick(1)
    expect(result.current.placesQuery.isPlaceholderData).toBe(true)
    expect(result.current.collectionCounts).toBeUndefined()
    expect(mockedGroups).toHaveBeenCalledTimes(1)
    next.resolve({ ...FILTERED_PAGE, count: 3 })
    await settle()
    expect(mockedGroups).toHaveBeenCalledTimes(2)
    expect(mockedGroups.mock.calls[1][0]).toMatchObject({ country: 'pl', groups })
    expect(result.current.collectionCounts?.nature).toBe(3)
    await rerender({ ...initial, country: 'pl', collections: collections.filter(({ id }) => id === 'history'), categories: [] })
    await settle()
    expect(mockedGroups).toHaveBeenCalledTimes(3)
    expect(result.current.collectionCounts).toEqual({ history: 40 })
    expect(mockedGroups.mock.calls[2][0].groups).toEqual(groups.filter(({ id }) => id === 'history'))
  })

  it('disabled URL readiness cannot wake successful cached list or cached aggregate', async () => {
    await renderQueries({ ...initial, enabled: false }, (client) => {
      client.setQueryData(queryKeys.placesCatalogList({ q: undefined, categories: initial.categories, country: 'by', sort: 'default', lang: 'ru' }), { pages: [FILTERED_PAGE], pageParams: [1] })
      client.setQueryData(queryKeys.placesCatalogCollectionCounts({ country: 'by', groups, source: 'aggregate' }), { nature: 9 })
    })
    await settle()
    expect(mockedFetch).not.toHaveBeenCalled()
    expect(mockedGroups).not.toHaveBeenCalled()
  })
})
