/** @jest-environment-options {"url":"https://example.test/map"} */

import { act, renderHook, waitFor } from '@testing-library/react-native'
import { Platform } from 'react-native'

import { useMapCoordinates } from '@/hooks/map/useMapCoordinates'
import { getLiveUserPosition, publishLiveUserPosition } from '@/hooks/map/liveUserPosition'
import { MAP_LOCATION_STORAGE_KEY } from '@/utils/mapStartupStorage'

jest.mock('@/utils/logger', () => ({ logError: jest.fn(), logMessage: jest.fn() }))
jest.mock('@/hooks/map/expoLocationLoader', () => ({ loadExpoLocation: jest.fn() }))

// #2450 — coming back to the map with a fresh trusted fix must not request a new
// one (loading state, forced anchor, data refetch): it only resumes the watch.
describe('useMapCoordinates re-focus with a fresh trusted fix', () => {
  const originalPlatform = Platform.OS
  const originalNavigator = global.navigator

  afterEach(() => {
    publishLiveUserPosition(null)
    window.localStorage.clear?.()
    ;(Platform as any).OS = originalPlatform
    Object.defineProperty(global, 'navigator', { configurable: true, value: originalNavigator })
    jest.restoreAllMocks()
  })

  it.each(['prompt', 'granted', 'denied'] as const)('does not request web location on mount or refocus with %s permission', async (state) => {
    ;(Platform as any).OS = 'web'
    const query = jest.fn(async () => ({ state }))
    const getCurrentPosition = jest.fn()
    const watchPosition = jest.fn()
    Object.defineProperty(global, 'navigator', {
      configurable: true,
      value: { permissions: { query }, geolocation: { getCurrentPosition, watchPosition } },
    })
    const { result, rerender } = await renderHook(
      ({ isFocused }) => useMapCoordinates({ isFocused }),
      { initialProps: { isFocused: true } },
    )

    await rerender({ isFocused: false })
    await rerender({ isFocused: true })

    expect(result.current.locationState.status).toBe('idle')
    expect(result.current.isLoading).toBe(false)
    expect(query).not.toHaveBeenCalled()
    expect(getCurrentPosition).not.toHaveBeenCalled()
    expect(watchPosition).not.toHaveBeenCalled()
  })

  it.each(['blur', 'unmount'] as const)('discards late explicit replies after %s', async (exit) => {
    Platform.OS = 'web'
    const getCurrentPosition = jest.fn<void, Parameters<Geolocation['getCurrentPosition']>>()
    const watchPosition = jest.fn()
    Object.defineProperty(global, 'navigator', {
      configurable: true,
      value: { geolocation: { getCurrentPosition, watchPosition } },
    })
    const { result, rerender, unmount } = await renderHook(
      ({ isFocused }) => useMapCoordinates({ isFocused }),
      { initialProps: { isFocused: true } },
    )

    let request = Promise.resolve()
    await act(() => { request = result.current.refreshLocation() })
    expect(result.current.isLoading).toBe(true)
    const [success, failure] = getCurrentPosition.mock.calls[0]
    if (exit === 'blur') await rerender({ isFocused: false })
    else await unmount()

    await request
    await act(() => {
      failure?.({ code: 3, TIMEOUT: 3 } as GeolocationPositionError)
      success({ coords: { latitude: 52.2, longitude: 20.98 }, timestamp: Date.now() } as GeolocationPosition)
    })
    expect(getCurrentPosition).toHaveBeenCalledTimes(1)
    expect(watchPosition).not.toHaveBeenCalled()
    expect(getLiveUserPosition()).toBeNull()
    expect(window.localStorage.getItem(MAP_LOCATION_STORAGE_KEY)).toBeNull()

    if (exit === 'blur') {
      await rerender({ isFocused: true })
      expect(result.current.locationState.status).toBe('idle')
      expect(result.current.isLoading).toBe(false)
    }
  })

  it.each(['granted', 'prompt', 'denied'] as const)('rechecks the grant before resuming the watch with %s permission', async (state) => {
    ;(Platform as any).OS = 'web'
    const getCurrentPosition = jest.fn((success: PositionCallback) => {
      success({
        coords: { latitude: 52.2, longitude: 20.98, accuracy: 9 },
        timestamp: Date.now(),
      } as GeolocationPosition)
    })
    const watchPosition = jest.fn(() => 77)
    const clearWatch = jest.fn()
    Object.defineProperty(global, 'navigator', {
      configurable: true,
      value: {
        permissions: { query: jest.fn(async () => ({ state })) },
        geolocation: { getCurrentPosition, watchPosition, clearWatch },
      },
    })
    if (typeof window !== 'undefined') {
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        value: { getItem: jest.fn(() => null), setItem: jest.fn() },
      })
    }

    const { result, rerender } = await renderHook(
      ({ isFocused }) => useMapCoordinates({ isFocused }),
      { initialProps: { isFocused: true } },
    )

    await act(async () => result.current.refreshLocation())
    await waitFor(() => {
      expect(result.current.coordinates).toEqual({ latitude: 52.2, longitude: 20.98 })
    })
    expect(getCurrentPosition).toHaveBeenCalledTimes(1)
    const coordinatesBefore = result.current.coordinates

    await act(async () => {
      await rerender({ isFocused: false })
    })
    await act(async () => {
      await rerender({ isFocused: true })
    })

    expect(getCurrentPosition).toHaveBeenCalledTimes(1)
    expect(result.current.coordinates).toBe(coordinatesBefore)
    expect(watchPosition).toHaveBeenCalledTimes(state === 'granted' ? 2 : 1)
  })
})
