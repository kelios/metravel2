/**
 * #3567: условия карты живут в адресе /map. Формат фиксируется здесь: писатель
 * (`applyMapStateToSearchParams`) и читатель (`readMapUrlState`, им же читает
 * `useMapUrlAnchors`) должны сходиться, чужие параметры — переживать запись.
 */
import { act, renderHook } from '@testing-library/react-native'
import { Platform } from 'react-native'

import {
  applyMapStateToSearchParams,
  readMapUrlState,
  useMapUrlStateSync,
} from '@/hooks/map/useMapUrlStateSync'
import { resolveMapQueryAnchor } from '@/hooks/map/mapQueryAnchor'
import { useMapFilters } from '@/hooks/map/useMapFilters'
import { useMapUrlAnchors } from '@/hooks/map/useMapUrlAnchors'
import { DEFAULT_RADIUS_KM, resolveMapRadiusKm } from '@/constants/mapConfig'
import { buildMapRadiusQuery } from '@/utils/mapRadiusQuery'

const DICTIONARY = [
  { id: '43', name: 'Замок' },
  { id: '7', name: 'Озеро' },
]
let mockRouterParams: Record<string, string> = {}
jest.mock('expo-router', () => ({ useLocalSearchParams: () => mockRouterParams }))
jest.mock('@/api/map', () => ({
  fetchFiltersMap: jest.fn(async () => ({ categories: [
    { id: '43', name: 'Замок' }, { id: '7', name: 'Озеро' },
  ] })),
}))

describe('map URL state', () => {
  it('round-trips radius, search text and point types', () => {
    const params = new URLSearchParams('lat=53.9&lng=27.56&utm_source=x')
    const changed = applyMapStateToSearchParams(
      params,
      { radius: '100', searchQuery: '  Мирский замок ', categoryTravelAddress: ['Замок', 'Неизвестный'] },
      DICTIONARY,
    )

    expect(changed).toBe(true)
    expect(params.get('radius')).toBe('100')
    expect(params.get('search')).toBe('Мирский замок')
    // Известный словарю тип — его ID (как у ссылок `?categories=43`), прочее — имя.
    expect(params.get('categories')).toBe('43,Неизвестный')
    // Чужие и якорные параметры писатель не трогает.
    expect(params.get('lat')).toBe('53.9')
    expect(params.get('utm_source')).toBe('x')

    expect(readMapUrlState(new URLSearchParams(params.toString()))).toEqual({
      radius: '100',
      search: 'Мирский замок',
      categories: ['43', 'Неизвестный'],
    })
    // Повторная запись того же состояния адрес не меняет.
    expect(applyMapStateToSearchParams(params, { radius: '100', searchQuery: 'Мирский замок', categoryTravelAddress: ['Замок', 'Неизвестный'] }, DICTIONARY)).toBe(false)
  })

  it('drops cleared conditions but keeps the default radius for a recipient with a different saved preference', () => {
    const params = new URLSearchParams('radius=100&search=Kraków&categories=43&from=Kraków')
    expect(applyMapStateToSearchParams(params, { radius: String(DEFAULT_RADIUS_KM), searchQuery: '', categoryTravelAddress: [] }, DICTIONARY)).toBe(true)
    expect(params.toString()).toBe(`radius=${DEFAULT_RADIUS_KM}&from=Krak%C3%B3w`)
    expect(readMapUrlState(params)).toEqual({ radius: String(DEFAULT_RADIUS_KM) })
  })

  it('reads router params and ignores unknown keys', () => {
    expect(readMapUrlState({ radius: ['30', '60'], search: ' Несвиж ', categories: ' 43, ,Озеро ', foo: 'bar' })).toEqual({
      radius: '30',
      search: 'Несвиж',
      categories: ['43', 'Озеро'],
    })
  })

  it.each(['-50', '0', 'NaN', '99999999999999999', '501', '2.5', '2e2', ''])('normalizes malformed URL radius %s before the first radius query and canonical write', raw => {
    const params = new URLSearchParams({ radius: raw, search: 'Kraków', lat: '50.0', lng: '19.9' })
    const state = readMapUrlState(params)
    expect(state.radius).toBe('50')
    expect(resolveMapRadiusKm(state.radius!)).toBe(50)
    const query = buildMapRadiusQuery(0, 30, { radius: state.radius, lat: '50.0', lng: '19.9' })
    expect(JSON.parse(new URLSearchParams(query).get('where')!).radius).toBe(50)
    expect(applyMapStateToSearchParams(params, { radius: state.radius!, searchQuery: state.search, categoryTravelAddress: [] })).toBe(true)
    expect(params.get('radius')).toBe('50')
    expect(params.get('lat')).toBe('50.0')
  })

  it.each(['30', '60', '100', '400', '500'])('retains supported positive integer radius %s including expanded values', radius => {
    const params = new URLSearchParams({ radius })
    expect(readMapUrlState(params)).toEqual({ radius })
    expect(applyMapStateToSearchParams(params, { radius, categoryTravelAddress: [] })).toBe(false)
  })

  describe('useMapUrlStateSync', () => {
    const originalOS = Platform.OS
    beforeEach(() => {
      jest.useFakeTimers()
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
      mockRouterParams = {}
    })
    afterEach(() => {
      jest.useRealTimers()
      Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS })
      window.history.replaceState(null, '', '/')
    })

    it('writes the state into /map after a pause and leaves other routes alone', async () => {
      window.history.replaceState({ key: 'router' }, '', '/map?lat=53.9&lng=27.56')
      const props = { enabled: true, radius: '100', searchQuery: 'Несвиж', categoryTravelAddress: ['Замок'], dictionary: DICTIONARY }
      const { rerender } = await renderHook((p: typeof props) => useMapUrlStateSync(p), { initialProps: props })
      await act(async () => { jest.advanceTimersByTime(300) })
      expect(window.location.pathname).toBe('/map')
      expect(new URLSearchParams(window.location.search).toString()).toBe('lat=53.9&lng=27.56&radius=100&search=%D0%9D%D0%B5%D1%81%D0%B2%D0%B8%D0%B6&categories=43')
      // Состояние роутера в истории не теряется.
      expect(window.history.state).toEqual({ key: 'router' })

      window.history.replaceState(null, '', '/search?countries=3')
      await rerender({ ...props, searchQuery: 'Мир' })
      await act(async () => { jest.advanceTimersByTime(300) })
      expect(window.location.search).toBe('?countries=3')
    })

    it('does not replace a newly opened filter URL with a pending write for the old map', async () => {
      window.history.replaceState(null, '', '/map?radius=50')
      await renderHook(() => useMapUrlStateSync({
        enabled: true, radius: '100', categoryTravelAddress: [], dictionary: DICTIONARY,
      }))
      window.history.replaceState(null, '', '/map?radius=60')
      await act(async () => { jest.advanceTimersByTime(300) })
      expect(window.location.search).toBe('?radius=60')
    })

    it('repairs invalid radius at mount and a different invalid link on the retained map (#4819)', async () => {
      mockRouterParams = { radius: '-50' }
      window.history.replaceState({ key: 'router' }, '', '/map?radius=-50&lat=50&lng=19')
      const { result, rerender } = await renderHook(() => {
        const anchors = useMapUrlAnchors()
        const map = useMapFilters({ initialRadius: anchors.initialRadius, initialRadiusToken: anchors.initialRadiusToken, syncIncomingUrl: true })
        useMapUrlStateSync({ ...map.filterValues, dictionary: map.filters.categoryTravelAddress, enabled: true })
        return map
      })
      expect(result.current.filterValues.radius).toBe('50')
      expect(window.location.search).toBe('?radius=50&lat=50&lng=19')
      await act(() => result.current.handleFilterChangeForPanel('radius', '100'))
      await act(async () => { jest.advanceTimersByTime(300) })
      expect(result.current.filterValues.radius).toBe('100')
      mockRouterParams = { radius: '0' }
      window.history.replaceState({ key: 'router' }, '', '/map?radius=0&lat=50&lng=19')
      await rerender(undefined)
      await act(async () => { jest.advanceTimersByTime(300) })
      expect(result.current.filterValues.radius).toBe('50')
      expect(window.location.search).toBe('?radius=50&lat=50&lng=19')
      expect(window.history.state).toEqual({ key: 'router' })
    })

    it('applies new router conditions on a mounted map and the same Home link after refocus', async () => {
      const navigate = (params: Record<string, string>) => {
        mockRouterParams = params
        window.history.replaceState(null, '', `/map?${new URLSearchParams(params)}`)
      }
      navigate({ radius: '100', search: 'Замок', categories: '43' })
      const { result, rerender } = await renderHook(({ focused }: { focused: boolean }) => {
        const { initialCategories, initialRadius, initialSearchQuery } = useMapUrlAnchors()
        const map = useMapFilters({ initialCategories, initialRadius, initialSearchQuery, syncIncomingUrl: focused })
        useMapUrlStateSync({ ...map.filterValues, dictionary: map.filters.categoryTravelAddress, enabled: focused })
        return map
      }, { initialProps: { focused: true } })
      expect(result.current.filterValues).toMatchObject({
        radius: '100', searchQuery: 'Замок', categoryTravelAddress: ['Замок'],
      })

      navigate({ radius: '60' })
      await rerender({ focused: true })
      await act(async () => { jest.advanceTimersByTime(300) })
      expect(result.current.filterValues).toMatchObject({ radius: '60', searchQuery: '', categoryTravelAddress: [] })
      expect(window.location.search).toBe('?radius=60')

      await act(() => result.current.handleFilterChangeForPanel('radius', '100'))
      await act(async () => { jest.advanceTimersByTime(300) })
      expect(window.location.search).toBe('?radius=100')
      window.history.replaceState(null, '', '/')
      await rerender({ focused: false })
      navigate({ radius: '60' })
      await rerender({ focused: true })
      expect(result.current.filterValues.radius).toBe('60')
    })

    it('applies the Home radius when Expo focuses the map before writing browser history', async () => {
      mockRouterParams = { radius: '100' }
      window.history.replaceState(null, '', '/map?radius=100')
      const { result, rerender } = await renderHook(({ focused }: { focused: boolean }) => {
        const { initialCategories, initialRadius, initialSearchQuery } = useMapUrlAnchors()
        const map = useMapFilters({ initialCategories, initialRadius, initialSearchQuery, syncIncomingUrl: focused })
        useMapUrlStateSync({ ...map.filterValues, dictionary: map.filters.categoryTravelAddress, enabled: focused })
        return map
      }, { initialProps: { focused: true } })
      expect(result.current.filterValues.radius).toBe('100')

      window.history.pushState({ id: 'home' }, '', '/')
      await rerender({ focused: false })
      mockRouterParams = { radius: '60' }
      await rerender({ focused: true })
      // Expo commits the route first. Its queued history adapter still sees Home.
      expect(window.location.pathname).toBe('/')
      expect(result.current.filterValues.radius).toBe('60')

      window.history.pushState({ id: 'map-from-home' }, '', '/map?radius=60')
      await act(async () => { jest.advanceTimersByTime(300) })
      expect(window.location.search).toBe('?radius=60')
      expect(result.current.filterValues.radius).toBe('60')
    })

    it('restores conditions from a browser history entry last edited by the map writer', async () => {
      mockRouterParams = { radius: '60' }
      window.history.replaceState(null, '', '/map?radius=60')
      const { result, rerender } = await renderHook(({ focused }: { focused: boolean }) => {
        const { initialCategories, initialRadius, initialSearchQuery } = useMapUrlAnchors()
        return useMapFilters({ initialCategories, initialRadius, initialSearchQuery, syncIncomingUrl: focused })
      }, { initialProps: { focused: true } })
      expect(result.current.filterValues.radius).toBe('60')
      window.history.pushState({ id: 'home' }, '', '/')
      await rerender({ focused: false })

      // Expo still holds its original 60, while replaceState had saved 100.
      await act(() => {
        window.history.replaceState({ id: 'restored-map' }, '', '/map?radius=100&search=Замок')
        window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }))
      })
      await rerender({ focused: true })
      expect(result.current.filterValues).toMatchObject({ radius: '100', searchQuery: 'Замок' })
    })

    it('keeps restored conditions when popstate precedes the router update on an open map', async () => {
      mockRouterParams = { radius: '100' }
      window.history.replaceState(null, '', '/map?radius=100')
      const { result, rerender } = await renderHook(() => {
        const { initialCategories, initialRadius, initialSearchQuery } = useMapUrlAnchors()
        return useMapFilters({ initialCategories, initialRadius, initialSearchQuery, syncIncomingUrl: true })
      })

      const restored = { radius: '25', search: 'Озеро', categories: '7', place_request_id: 'invalid' }
      await act(() => {
        window.history.replaceState({ id: 'previous-map' }, '', `/map?${new URLSearchParams(restored)}`)
        window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }))
      })
      expect(mockRouterParams.radius).toBe('100')
      expect(result.current.filterValues).toMatchObject({
        radius: '25', searchQuery: 'Озеро', categoryTravelAddress: ['Озеро'],
      })

      // Expo parses the restored browser path when it differs from its stored entry.
      mockRouterParams = restored
      await rerender(undefined)
      expect(result.current.filterValues).toMatchObject({ radius: '25', searchQuery: 'Озеро' })

      // An app navigation starts from router params before the browser URL changes.
      mockRouterParams = { radius: '60' }
      await rerender(undefined)
      expect(result.current.filterValues).toMatchObject({ radius: '60', searchQuery: '', categoryTravelAddress: [] })
    })
  })
})

describe('resolveMapQueryAnchor', () => {
  const MINSK = { latitude: 53.9, longitude: 27.5667 }
  const KRAKOW = { name: 'Kraków', lat: 50.06143, lng: 19.93658 }

  it('puts the chosen departure city above geolocation and the default centre', () => {
    expect(resolveMapQueryAnchor({ searchAreaCenter: null, urlCoordinates: null, departureOrigin: KRAKOW, coordinates: MINSK, coordinatesSource: 'geolocation' }))
      .toEqual({ coordinates: { latitude: 50.06143, longitude: 19.93658 }, source: 'origin', originName: 'Kraków' })
    expect(resolveMapQueryAnchor({ searchAreaCenter: null, urlCoordinates: null, departureOrigin: null, coordinates: MINSK, coordinatesSource: 'default' }))
      .toEqual({ coordinates: MINSK, source: 'default' })
  })

  it('keeps explicit area search and deep-link coordinates above the city', () => {
    const area = { latitude: 52, longitude: 21 }
    expect(resolveMapQueryAnchor({ searchAreaCenter: area, urlCoordinates: null, departureOrigin: KRAKOW, coordinates: MINSK, coordinatesSource: 'geolocation' }))
      .toEqual({ coordinates: area, source: 'manual' })
    expect(resolveMapQueryAnchor({ searchAreaCenter: null, urlCoordinates: area, departureOrigin: KRAKOW, coordinates: MINSK, coordinatesSource: 'default' }))
      .toEqual({ coordinates: area, source: 'manual' })
  })

  it('uses the invitation temporarily, then restores the same regular search anchor', () => {
    const brest = { name: 'Брест', lat: 52.0976, lng: 23.7341 }
    const regular = { searchAreaCenter: null, urlCoordinates: null, departureOrigin: brest,
      coordinates: MINSK, coordinatesSource: 'default' as const }
    const vetka = { latitude: 52.5592, longitude: 31.1782 }

    expect(resolveMapQueryAnchor({ ...regular, invitation: { coordinates: null } }))
      .toMatchObject({ coordinates: null, source: 'invitation' })
    expect(resolveMapQueryAnchor({ ...regular, invitation: { coordinates: vetka, name: 'Ветковский музей' } }))
      .toEqual({ coordinates: vetka, source: 'invitation', originName: 'Ветковский музей' })
    expect(resolveMapQueryAnchor(regular))
      .toEqual({ coordinates: { latitude: brest.lat, longitude: brest.lng }, source: 'origin', originName: 'Брест' })
  })
})
