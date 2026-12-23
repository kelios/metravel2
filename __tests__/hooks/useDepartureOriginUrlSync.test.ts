/**
 * #3567: адрес ↔ город отправления. При входе город из ссылки важнее
 * сохранённого выбора; дальше выбор переписывает `from*` через replaceState.
 */
import { act, renderHook } from '@testing-library/react-native'
import { Platform } from 'react-native'

import { useDepartureOriginUrlSync } from '@/hooks/useDepartureOrigin'
import { useDepartureOriginStore } from '@/stores/departureOriginStore'

let mockRouterParams: Record<string, string> = {}
jest.mock('expo-router', () => ({ useLocalSearchParams: () => mockRouterParams }))

const KRAKOW = { name: 'Kraków', lat: 50.06143, lng: 19.93658 }
const GDANSK = { name: 'Gdańsk', lat: 54.35205, lng: 18.64637 }

describe('useDepartureOriginUrlSync', () => {
  const originalOS = Platform.OS

  beforeEach(() => {
    mockRouterParams = {}
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
    window.history.replaceState(null, '', '/search')
    useDepartureOriginStore.getState().setOrigin(null)
  })

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS })
    useDepartureOriginStore.getState().setOrigin(null)
    window.history.replaceState(null, '', '/')
  })

  it('город из ссылки важнее сохранённого и становится текущим', async () => {
    useDepartureOriginStore.getState().setOrigin(KRAKOW)
    window.history.replaceState(null, '', '/search?from=Gda%C5%84sk&from_lat=54.35205&from_lng=18.64637&sort=distance')

    await renderHook(() => useDepartureOriginUrlSync(true))

    expect(useDepartureOriginStore.getState().origin).toEqual(GDANSK)
    const params = new URLSearchParams(window.location.search)
    expect(params.get('from')).toBe('Gdańsk')
    expect(params.get('sort')).toBe('distance')
  })

  it('adopts an alias-only radius link instead of the previous stored city and canonicalizes it', async () => {
    useDepartureOriginStore.getState().setOrigin(KRAKOW)
    mockRouterParams = { from: GDANSK.name, from__lat: String(GDANSK.lat), from__lng: String(GDANSK.lng), max_distance_km: '50' }
    window.history.replaceState(null, '', `/search?${new URLSearchParams(mockRouterParams)}`)
    await renderHook(() => useDepartureOriginUrlSync(true))
    expect(useDepartureOriginStore.getState().origin).toEqual(GDANSK)
    const params = new URLSearchParams(window.location.search)
    expect(params.get('from_lat')).toBe('54.35205')
    expect(params.get('from_lng')).toBe('18.64637')
    expect(params.has('from__lat')).toBe(false)
    expect(params.has('from__lng')).toBe(false)
    expect(params.get('max_distance_km')).toBe('50')
  })

  it('сохранённый выбор без города в ссылке пишется в адрес, снятие стирает ключи', async () => {
    useDepartureOriginStore.getState().setOrigin(KRAKOW)
    window.history.replaceState(null, '', '/search?countries=3')

    await renderHook(() => useDepartureOriginUrlSync(true))

    let params = new URLSearchParams(window.location.search)
    expect(params.get('from')).toBe('Kraków')
    expect(params.get('from_lat')).toBe('50.06143')
    expect(params.get('from_lng')).toBe('19.93658')

    await act(() => {
      useDepartureOriginStore.getState().setOrigin(null)
    })

    params = new URLSearchParams(window.location.search)
    expect(params.has('from')).toBe(false)
    expect(params.has('from_lat')).toBe(false)
    expect(params.has('from_lng')).toBe(false)
    expect(params.get('countries')).toBe('3')
  })

  it('выключенный экран (таб не в фокусе, чужой путь) адрес не трогает', async () => {
    useDepartureOriginStore.getState().setOrigin(KRAKOW)
    window.history.replaceState(null, '', '/map?radius=60')

    await renderHook(() => useDepartureOriginUrlSync(false))

    expect(window.location.search).toBe('?radius=60')
  })

  it('adopts an incoming city on the already mounted route', async () => {
    useDepartureOriginStore.getState().setOrigin(KRAKOW)
    const { rerender } = await renderHook(() => useDepartureOriginUrlSync(true))
    expect(new URLSearchParams(window.location.search).get('from')).toBe('Kraków')

    mockRouterParams = { from: GDANSK.name, from_lat: String(GDANSK.lat), from_lng: String(GDANSK.lng) }
    window.history.replaceState(null, '', `/search?${new URLSearchParams(mockRouterParams)}`)
    await rerender(undefined)

    expect(useDepartureOriginStore.getState().origin).toEqual(GDANSK)
    expect(new URLSearchParams(window.location.search).get('from')).toBe('Gdańsk')
  })
})
