import { act, renderHook, waitFor } from '@testing-library/react-native'
import { AppState, Linking, Platform } from 'react-native'

import { useMapCoordinates } from '@/hooks/map/useMapCoordinates'
import { loadExpoLocation } from '@/hooks/map/expoLocationLoader'
import { logError, logMessage } from '@/utils/logger'
import { getLiveUserPosition, publishLiveUserPosition } from '@/hooks/map/liveUserPosition'

jest.mock('@/utils/logger', () => ({ logError: jest.fn(), logMessage: jest.fn() }))

jest.mock('@/hooks/map/expoLocationLoader', () => ({
  loadExpoLocation: jest.fn(),
}))

describe('useMapCoordinates live location updates', () => {
  const originalPlatform = Platform.OS
  const originalNavigator = global.navigator

  afterEach(() => {
    publishLiveUserPosition(null)
    ;(Platform as any).OS = originalPlatform
    Object.defineProperty(global, 'navigator', {
      configurable: true,
      value: originalNavigator,
    })
    ;(loadExpoLocation as jest.Mock).mockReset()
    jest.restoreAllMocks()
  })

  it('starts a web watch after a trusted fix, applies live ticks, and cleans up', async () => {
    ;(Platform as any).OS = 'web'

    let watchSuccess: ((position: GeolocationPosition) => void) | null = null
    let watchError: ((error: GeolocationPositionError) => void) | null = null
    const getCurrentPosition = jest.fn((success: PositionCallback) => {
      success({
        coords: {
          latitude: 52.2,
          longitude: 20.98,
          accuracy: 9,
        },
        timestamp: 1000,
      } as GeolocationPosition)
    })
    const watchPosition = jest.fn((success: PositionCallback, error: PositionErrorCallback) => {
      watchSuccess = success
      watchError = error
      return 77
    })
    const clearWatch = jest.fn()

    Object.defineProperty(global, 'navigator', {
      configurable: true,
      value: {
        geolocation: {
          getCurrentPosition,
          watchPosition,
          clearWatch,
        },
      },
    })
    const webGlobal = typeof window !== 'undefined' ? window : null
    if (webGlobal) {
      Object.defineProperty(webGlobal, 'localStorage', {
        configurable: true,
        value: {
          getItem: jest.fn(() => null),
          setItem: jest.fn(),
        },
      })
    }

    const { result, unmount } = await renderHook(() => useMapCoordinates())
    await act(async () => result.current.refreshLocation())

    await waitFor(() => {
      expect(result.current.coordinates).toEqual({ latitude: 52.2, longitude: 20.98 })
      expect(result.current.coordinatesAreFallback).toBe(false)
    })
    expect(watchPosition).toHaveBeenCalledTimes(1)

    await act(() => {
      watchError?.({
        code: 2,
        message: 'temporarily unavailable',
        PERMISSION_DENIED: 1,
        POSITION_UNAVAILABLE: 2,
        TIMEOUT: 3,
      } as GeolocationPositionError)
    })
    expect(result.current.locationState).toEqual(expect.objectContaining({
      status: 'current',
      isRefreshing: true,
    }))

    const stateBeforeTick = result.current.locationState

    await act(() => {
      watchSuccess?.({
        coords: {
          latitude: 52.2004,
          longitude: 20.9804,
          accuracy: 7,
        },
        timestamp: 7000,
      } as GeolocationPosition)
    })

    // Живой тик виден только в канале: React-состояние (а с ним весь экран карты)
    // на движении не обновляется — двигается лишь маркер «вы здесь».
    expect(getLiveUserPosition()).toEqual(
      expect.objectContaining({ latitude: 52.2004, longitude: 20.9804 }),
    )
    expect(result.current.coordinates).toEqual({ latitude: 52.2, longitude: 20.98 })
    expect(result.current.currentLocation).toEqual({ latitude: 52.2, longitude: 20.98 })
    expect(result.current.locationState).not.toHaveProperty('isRefreshing')
    expect(stateBeforeTick).not.toBe(result.current.locationState)

    await unmount()
    expect(clearWatch).toHaveBeenCalledWith(77)
  })

  it('ignores stationary web watch jitter instead of refreshing coordinates on interval ticks', async () => {
    ;(Platform as any).OS = 'web'

    let watchSuccess: ((position: GeolocationPosition) => void) | null = null
    const getCurrentPosition = jest.fn((success: PositionCallback) => {
      success({
        coords: {
          latitude: 50.0614,
          longitude: 19.9366,
          accuracy: 14,
        },
        timestamp: 1000,
      } as GeolocationPosition)
    })
    const watchPosition = jest.fn((success: PositionCallback) => {
      watchSuccess = success
      return 78
    })
    const clearWatch = jest.fn()

    Object.defineProperty(global, 'navigator', {
      configurable: true,
      value: {
        geolocation: {
          getCurrentPosition,
          watchPosition,
          clearWatch,
        },
      },
    })
    const webGlobal = typeof window !== 'undefined' ? window : null
    if (webGlobal) {
      Object.defineProperty(webGlobal, 'localStorage', {
        configurable: true,
        value: {
          getItem: jest.fn(() => null),
          setItem: jest.fn(),
        },
      })
    }

    const { result, unmount } = await renderHook(() => useMapCoordinates())
    await act(async () => result.current.refreshLocation())

    await waitFor(() => {
      expect(result.current.coordinates).toEqual({ latitude: 50.0614, longitude: 19.9366 })
      expect(result.current.coordinatesAreFallback).toBe(false)
    })

    const beforeJitter = result.current.locationState

    await act(() => {
      watchSuccess?.({
        coords: {
          latitude: 50.061405,
          longitude: 19.936605,
          accuracy: 13,
        },
        timestamp: 7000,
      } as GeolocationPosition)
    })

    expect(result.current.coordinates).toEqual({ latitude: 50.0614, longitude: 19.9366 })
    // Jitter must not republish the position: neither React state (перерисовка экрана),
    // ни живой канал (дёрганье маркера «вы здесь» на месте).
    expect(result.current.locationState).toBe(beforeJitter)
    expect(getLiveUserPosition()).toEqual(
      expect.objectContaining({ latitude: 50.0614, longitude: 19.9366 }),
    )

    await unmount()
    expect(clearWatch).toHaveBeenCalledWith(78)
  })

  it('keeps the whole map screen still while the user is driving', async () => {
    ;(Platform as any).OS = 'web'

    let watchSuccess: ((position: GeolocationPosition) => void) | null = null
    const getCurrentPosition = jest.fn((success: PositionCallback) => {
      success({
        coords: { latitude: 50.0614, longitude: 19.9366, accuracy: 12 },
        timestamp: 1000,
      } as GeolocationPosition)
    })
    Object.defineProperty(global, 'navigator', {
      configurable: true,
      value: {
        geolocation: {
          getCurrentPosition,
          watchPosition: jest.fn((success: PositionCallback) => {
            watchSuccess = success
            return 79
          }),
          clearWatch: jest.fn(),
        },
      },
    })
    const webGlobal = typeof window !== 'undefined' ? window : null
    if (webGlobal) {
      Object.defineProperty(webGlobal, 'localStorage', {
        configurable: true,
        value: { getItem: jest.fn(() => null), setItem: jest.fn() },
      })
    }

    const { result } = await renderHook(() => useMapCoordinates())
    await act(async () => result.current.refreshLocation())

    await waitFor(() => expect(result.current.currentLocation).toEqual({
      latitude: 50.0614,
      longitude: 19.9366,
    }))

    const stateBefore = result.current.locationState

    // Движение: тик раз в секунду, каждый ~120 м. Ни один из них не имеет права
    // стать React-состоянием — иначе перерисовывается карта, список «рядом» и
    // радиус-круг. Обновляется только живой канал (по нему двигается маркер).
    await act(() => {
      watchSuccess?.({
        coords: { latitude: 50.0625, longitude: 19.9366, accuracy: 10 },
        timestamp: 2000,
      } as GeolocationPosition)
    })
    await act(() => {
      watchSuccess?.({
        coords: { latitude: 50.0636, longitude: 19.9366, accuracy: 10 },
        timestamp: 3000,
      } as GeolocationPosition)
    })

    expect(result.current.locationState).toBe(stateBefore)
    expect(result.current.currentLocation).toEqual({ latitude: 50.0614, longitude: 19.9366 })
    expect(result.current.coordinates).toEqual({ latitude: 50.0614, longitude: 19.9366 })
    expect(getLiveUserPosition()).toEqual(
      expect.objectContaining({ latitude: 50.0636, longitude: 19.9366 }),
    )
  })

  it('keeps cached web coordinates as a viewport-only anchor after permission denial', async () => {
    ;(Platform as any).OS = 'web'

    const getCurrentPosition = jest.fn((_success: PositionCallback, error: PositionErrorCallback) => {
      error({
        code: 1,
        message: 'denied',
        PERMISSION_DENIED: 1,
        POSITION_UNAVAILABLE: 2,
        TIMEOUT: 3,
      } as GeolocationPositionError)
    })
    Object.defineProperty(global, 'navigator', {
      configurable: true,
      value: {
        geolocation: {
          getCurrentPosition,
          watchPosition: jest.fn(),
          clearWatch: jest.fn(),
        },
      },
    })
    const webGlobal = typeof window !== 'undefined' ? window : null
    if (webGlobal) {
      Object.defineProperty(webGlobal, 'localStorage', {
        configurable: true,
        value: {
          getItem: jest.fn(() => JSON.stringify({
            latitude: 52.2,
            longitude: 20.98,
            accuracy: 15,
            timestamp: 900,
          })),
          setItem: jest.fn(),
        },
      })
    }

    const { result } = await renderHook(() => useMapCoordinates())
    await act(async () => result.current.refreshLocation())

    await waitFor(() => {
      expect(result.current.locationState).toEqual(expect.objectContaining({
        status: 'denied',
        canAskAgain: true,
      }))
    })
    expect(result.current.coordinates).toEqual({ latitude: 52.2, longitude: 20.98 })
    expect(result.current.coordinatesSource).toBe('cache')
    expect(result.current.currentLocation).toBeNull()
    expect(result.current.coordinatesAreFallback).toBe(true)
  })

  it('uses the canonical default only as a viewport when web geolocation is unavailable', async () => {
    ;(Platform as any).OS = 'web'
    Object.defineProperty(global, 'navigator', {
      configurable: true,
      value: {},
    })
    const webGlobal = typeof window !== 'undefined' ? window : null
    if (webGlobal) {
      Object.defineProperty(webGlobal, 'localStorage', {
        configurable: true,
        value: {
          getItem: jest.fn(() => null),
          setItem: jest.fn(),
        },
      })
    }

    const { result } = await renderHook(() => useMapCoordinates())
    await act(async () => result.current.refreshLocation())

    await waitFor(() => expect(result.current.locationState.status).toBe('unavailable'))
    expect(result.current.coordinatesSource).toBe('default')
    expect(result.current.currentLocation).toBeNull()
    expect(result.current.coordinatesAreFallback).toBe(true)
  })

  it('keeps a non-permission web failure in the explicit error state', async () => {
    ;(Platform as any).OS = 'web'
    Object.defineProperty(global, 'navigator', {
      configurable: true,
      value: {
        geolocation: {
          getCurrentPosition: jest.fn((_success: PositionCallback, error: PositionErrorCallback) => {
            error({
              code: 3,
              message: 'timeout',
              PERMISSION_DENIED: 1,
              POSITION_UNAVAILABLE: 2,
              TIMEOUT: 3,
            } as GeolocationPositionError)
          }),
          watchPosition: jest.fn(),
          clearWatch: jest.fn(),
        },
      },
    })
    const webGlobal = typeof window !== 'undefined' ? window : null
    if (webGlobal) {
      Object.defineProperty(webGlobal, 'localStorage', {
        configurable: true,
        value: {
          getItem: jest.fn(() => null),
          setItem: jest.fn(),
        },
      })
    }

    const { result } = await renderHook(() => useMapCoordinates())
    await act(async () => result.current.refreshLocation())

    await waitFor(() => expect(result.current.locationState.status).toBe('error'))
    expect(result.current.coordinatesSource).toBe('default')
    expect(result.current.currentLocation).toBeNull()
    expect(result.current.coordinatesAreFallback).toBe(true)
  })

  // #1349 — the fix the user sees must be precise; a slow GPS must not leave them
  // without a position, and a denied permission must never be retried.
  it('asks for a precise web fix and degrades once to the cheap one on timeout', async () => {
    ;(Platform as any).OS = 'web'
    const calls: PositionOptions[] = []
    const getCurrentPosition = jest.fn(
      (success: PositionCallback, error: PositionErrorCallback, options?: PositionOptions) => {
        calls.push(options as PositionOptions)
        if (calls.length === 1) {
          error({
            code: 3,
            message: 'timeout',
            PERMISSION_DENIED: 1,
            POSITION_UNAVAILABLE: 2,
            TIMEOUT: 3,
          } as GeolocationPositionError)
          return
        }
        success({
          coords: { latitude: 53.9, longitude: 27.56, accuracy: 240 },
          timestamp: 5000,
        } as GeolocationPosition)
      },
    )
    Object.defineProperty(global, 'navigator', {
      configurable: true,
      value: { geolocation: { getCurrentPosition, watchPosition: jest.fn(() => 5), clearWatch: jest.fn() } },
    })
    const webGlobal = typeof window !== 'undefined' ? window : null
    if (webGlobal) {
      Object.defineProperty(webGlobal, 'localStorage', {
        configurable: true,
        value: { getItem: jest.fn(() => null), setItem: jest.fn() },
      })
    }

    const { result } = await renderHook(() => useMapCoordinates())
    await act(async () => result.current.refreshLocation())

    await waitFor(() => expect(result.current.locationState.status).toBe('current'))
    expect(calls).toHaveLength(2)
    expect(calls[0].enableHighAccuracy).toBe(true)
    expect(calls[1].enableHighAccuracy).toBe(false)
    // Both phases together must not exceed the original single-request budget.
    expect(Number(calls[0].timeout) + Number(calls[1].timeout)).toBeLessThanOrEqual(12000)
    expect(result.current.coordinatesSource).toBe('geolocation')
  })

  it('does not retry a denied web permission with a cheaper request', async () => {
    ;(Platform as any).OS = 'web'
    const getCurrentPosition = jest.fn(
      (_success: PositionCallback, error: PositionErrorCallback) => {
        error({
          code: 1,
          message: 'denied',
          PERMISSION_DENIED: 1,
          POSITION_UNAVAILABLE: 2,
          TIMEOUT: 3,
        } as GeolocationPositionError)
      },
    )
    Object.defineProperty(global, 'navigator', {
      configurable: true,
      value: { geolocation: { getCurrentPosition, watchPosition: jest.fn(), clearWatch: jest.fn() } },
    })
    const webGlobal = typeof window !== 'undefined' ? window : null
    if (webGlobal) {
      Object.defineProperty(webGlobal, 'localStorage', {
        configurable: true,
        value: { getItem: jest.fn(() => null), setItem: jest.fn() },
      })
    }

    const { result } = await renderHook(() => useMapCoordinates())
    await act(async () => result.current.refreshLocation())

    await waitFor(() => expect(result.current.locationState.status).toBe('denied'))
    expect(getCurrentPosition).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['denied', null], ['unavailable', { code: 'ERR_LOCATION_UNAVAILABLE', message: 'Cannot obtain current location' }],
    ['unknown', new Error('native implementation failure')],
  ])('classifies native %s as warning or unknown error without changing fallback', async (kind, failure) => {
    jest.mocked(logMessage).mockClear()
    jest.mocked(logError).mockClear()
    ;(Platform as any).OS = 'android'
    ;(loadExpoLocation as jest.Mock).mockResolvedValue({
      requestForegroundPermissionsAsync: jest.fn().mockResolvedValue({ status: kind === 'denied' ? 'denied' : 'granted', granted: kind !== 'denied', canAskAgain: false }),
      getCurrentPositionAsync: jest.fn().mockRejectedValue(failure),
      getLastKnownPositionAsync: jest.fn().mockResolvedValue(null),
      Accuracy: { Balanced: 3 },
    })
    const view = await renderHook(() => useMapCoordinates())
    await waitFor(() => expect(kind === 'unknown' ? logError : logMessage).toHaveBeenCalled())
    if (kind === 'unknown') expect(logError).toHaveBeenCalledWith(failure, expect.objectContaining({ step: 'getLocation' }))
    else {
      expect(logMessage).toHaveBeenCalledWith(expect.any(String), 'warning', expect.objectContaining({ step: 'getLocation' }))
      expect(logError).not.toHaveBeenCalled()
    }
    expect(view.result.current.coordinatesAreFallback).toBe(true)
    await view.unmount()
  })

  it('preserves native canAskAgain=false for the settings flow', async () => {
    ;(Platform as any).OS = 'android'
    ;(loadExpoLocation as jest.Mock).mockResolvedValue({
      requestForegroundPermissionsAsync: jest.fn().mockResolvedValue({
        status: 'denied',
        granted: false,
        canAskAgain: false,
      }),
      getCurrentPositionAsync: jest.fn(),
      Accuracy: { Balanced: 3 },
    })

    const { result } = await renderHook(() => useMapCoordinates())

    await waitFor(() => {
      expect(result.current.locationState).toEqual({
        status: 'denied',
        coordinates: null,
        accuracy: null,
        timestamp: null,
        canAskAgain: false,
      })
    })
    expect(result.current.currentLocation).toBeNull()
    expect(result.current.coordinatesAreFallback).toBe(true)
  })

  it('exposes timestamp and accuracy only for a trusted native current fix', async () => {
    ;(Platform as any).OS = 'android'
    ;(loadExpoLocation as jest.Mock).mockResolvedValue({
      requestForegroundPermissionsAsync: jest.fn().mockResolvedValue({
        status: 'granted',
        granted: true,
        canAskAgain: true,
      }),
      getCurrentPositionAsync: jest.fn().mockResolvedValue({
        coords: { latitude: 52.2, longitude: 20.98, accuracy: 8 },
        timestamp: 1234,
      }),
      watchPositionAsync: undefined,
      Accuracy: { Balanced: 3 },
    })

    const { result } = await renderHook(() => useMapCoordinates())

    await waitFor(() => {
      expect(result.current.locationState).toEqual({
        status: 'current',
        coordinates: { latitude: 52.2, longitude: 20.98 },
        accuracy: 8,
        timestamp: 1234,
        canAskAgain: true,
      })
    })
    expect(result.current.currentLocation).toEqual({ latitude: 52.2, longitude: 20.98 })
    expect(result.current.coordinatesAreFallback).toBe(false)
  })

  it('recovers a slow native fix through last-known viewport and the live watch', async () => {
    ;(Platform as any).OS = 'android'
    let watchSuccess: ((location: any) => void) | null = null
    const removeWatch = jest.fn()
    const watchPositionAsync = jest.fn(async (_options, success) => {
      watchSuccess = success
      return { remove: removeWatch }
    })
    ;(loadExpoLocation as jest.Mock).mockResolvedValue({
      requestForegroundPermissionsAsync: jest.fn().mockResolvedValue({
        status: 'granted',
        granted: true,
        canAskAgain: true,
      }),
      getLastKnownPositionAsync: jest.fn().mockResolvedValue({
        coords: { latitude: 52.2297, longitude: 21.0122, accuracy: 80 },
        timestamp: 1000,
      }),
      getCurrentPositionAsync: jest.fn().mockRejectedValue(new Error('cold fix unavailable')),
      watchPositionAsync,
      Accuracy: { Balanced: 3 },
    })

    const { result, unmount } = await renderHook(() => useMapCoordinates())

    await waitFor(() => {
      expect(watchPositionAsync).toHaveBeenCalledTimes(1)
      expect(result.current.coordinates).toEqual({ latitude: 52.2297, longitude: 21.0122 })
      expect(result.current.coordinatesSource).toBe('cache')
      expect(result.current.currentLocation).toBeNull()
    })

    await act(() => {
      watchSuccess?.({
        coords: { latitude: 52.2301, longitude: 21.0128, accuracy: 12 },
        timestamp: 5000,
      })
    })

    expect(result.current.coordinates).toEqual({ latitude: 52.2301, longitude: 21.0128 })
    expect(result.current.currentLocation).toEqual({ latitude: 52.2301, longitude: 21.0128 })
    expect(result.current.coordinatesAreFallback).toBe(false)

    await unmount()
    expect(removeWatch).toHaveBeenCalledTimes(1)
  })

  it.each(['resolve first', 'resolve last', 'reject last'])(
    'keeps the current native watch when a stale registration will %s',
    async (completion) => {
      ;(Platform as any).OS = 'android'
      let changeAppState: ((state: 'background' | 'active') => void) | undefined
      jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, handler) => {
        changeAppState = handler
        return { remove: jest.fn() }
      })
      const removeOld = jest.fn()
      const removeCurrent = jest.fn()
      let resolveOld!: (value: { remove: () => void }) => void
      let rejectOld!: (reason: Error) => void
      let resolveCurrent!: (value: { remove: () => void }) => void
      const watchPositionAsync = jest.fn()
        .mockReturnValueOnce(new Promise((resolve, reject) => {
          resolveOld = resolve
          rejectOld = reject
        }))
        .mockReturnValueOnce(new Promise((resolve) => { resolveCurrent = resolve }))
      ;(loadExpoLocation as jest.Mock).mockResolvedValue({
        requestForegroundPermissionsAsync: jest.fn().mockResolvedValue({ status: 'granted', granted: true, canAskAgain: true }),
        getLastKnownPositionAsync: jest.fn().mockResolvedValue(null),
        getCurrentPositionAsync: jest.fn().mockResolvedValue({
          coords: { latitude: 52.2, longitude: 21.01, accuracy: 10 }, timestamp: Date.now(),
        }),
        watchPositionAsync,
        Accuracy: { Balanced: 3, High: 4 },
      })
      const { result, rerender, unmount } = await renderHook(
        ({ focused }) => useMapCoordinates({ isFocused: focused }),
        { initialProps: { focused: true } },
      )
      await waitFor(() => expect(watchPositionAsync).toHaveBeenCalledTimes(1))
      await waitFor(() => expect(result.current.locationState.status).toBe('current'))

      await act(() => { changeAppState?.('background') })
      if (completion === 'resolve last') {
        await rerender({ focused: false })
        await act(() => { changeAppState?.('active') })
        expect(watchPositionAsync).toHaveBeenCalledTimes(1)
        await rerender({ focused: true })
      } else {
        await act(() => { changeAppState?.('active') })
      }
      await waitFor(() => expect(watchPositionAsync).toHaveBeenCalledTimes(2))

      const staleTick = watchPositionAsync.mock.calls[0][1]
      await act(() => {
        staleTick({ coords: { latitude: 54, longitude: 22, accuracy: 10 }, timestamp: Date.now() + 1000 })
      })
      expect(getLiveUserPosition()).toEqual(expect.objectContaining({ latitude: 52.2 }))

      if (completion === 'resolve first') {
        await act(() => resolveOld({ remove: removeOld }))
      }
      await act(() => resolveCurrent({ remove: removeCurrent }))
      if (completion === 'resolve last') {
        await act(() => resolveOld({ remove: removeOld }))
      }
      if (completion === 'reject last') {
        await act(() => rejectOld(new Error('stale registration failed')))
      }

      expect(removeOld).toHaveBeenCalledTimes(completion === 'reject last' ? 0 : 1)
      expect(removeCurrent).not.toHaveBeenCalled()
      await act(() => { changeAppState?.('background') })
      expect(removeCurrent).toHaveBeenCalledTimes(1)
      await unmount()
      expect(removeCurrent).toHaveBeenCalledTimes(1)
    },
  )

  it('rechecks native permission after returning from device settings', async () => {
    ;(Platform as any).OS = 'android'
    let handleAppStateChange: ((state: string) => void) | null = null
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, handler: any) => {
      handleAppStateChange = handler
      return { remove: jest.fn() } as any
    })
    const requestForegroundPermissionsAsync = jest
      .fn()
      .mockResolvedValueOnce({ status: 'denied', granted: false, canAskAgain: false })
      .mockResolvedValueOnce({ status: 'granted', granted: true, canAskAgain: true })
    ;(loadExpoLocation as jest.Mock).mockResolvedValue({
      requestForegroundPermissionsAsync,
      getCurrentPositionAsync: jest.fn().mockResolvedValue({
        coords: { latitude: 52.2, longitude: 20.98, accuracy: 6 },
        timestamp: 3000,
      }),
      watchPositionAsync: undefined,
      Accuracy: { Balanced: 3 },
    })

    const { result } = await renderHook(() => useMapCoordinates())
    await waitFor(() => expect(result.current.locationState.status).toBe('denied'))

    const openSettings = jest.fn().mockResolvedValue(undefined)
    Object.defineProperty(Linking, 'openSettings', {
      configurable: true,
      value: openSettings,
    })
    await act(async () => {
      await result.current.openLocationSettings()
    })

    await act(() => {
      handleAppStateChange?.('background')
      handleAppStateChange?.('active')
    })

    await waitFor(() => expect(result.current.locationState.status).toBe('current'))
    expect(openSettings).toHaveBeenCalledTimes(1)
    expect(requestForegroundPermissionsAsync).toHaveBeenCalledTimes(2)
    expect(result.current.currentLocation).toEqual({ latitude: 52.2, longitude: 20.98 })
  })

  it('does not re-prompt denied permission after an unrelated app background cycle', async () => {
    ;(Platform as any).OS = 'android'
    let handleAppStateChange: ((state: string) => void) | null = null
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, handler: any) => {
      handleAppStateChange = handler
      return { remove: jest.fn() } as any
    })
    const requestForegroundPermissionsAsync = jest.fn().mockResolvedValue({
      status: 'denied',
      granted: false,
      canAskAgain: true,
    })
    ;(loadExpoLocation as jest.Mock).mockResolvedValue({
      requestForegroundPermissionsAsync,
      getCurrentPositionAsync: jest.fn(),
      Accuracy: { Balanced: 3 },
    })

    const { result } = await renderHook(() => useMapCoordinates())
    await waitFor(() => expect(result.current.locationState.status).toBe('denied'))

    await act(() => {
      handleAppStateChange?.('background')
      handleAppStateChange?.('active')
    })

    expect(requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1)
    expect(result.current.locationState.status).toBe('denied')
  })

  it('starts location work after an explicit request and clears the watch on blur', async () => {
    ;(Platform as any).OS = 'web'
    const getCurrentPosition = jest.fn((success: PositionCallback) => {
      success({
        coords: { latitude: 52.2, longitude: 20.98, accuracy: 8 },
        timestamp: 1000,
      } as GeolocationPosition)
    })
    const watchPosition = jest.fn(() => 91)
    const clearWatch = jest.fn()
    Object.defineProperty(global, 'navigator', {
      configurable: true,
      value: { geolocation: { getCurrentPosition, watchPosition, clearWatch } },
    })

    const { result, rerender } = await renderHook(
      ({ focused }: { focused: boolean }) => useMapCoordinates({ isFocused: focused }),
      { initialProps: { focused: false } },
    )

    expect(getCurrentPosition).not.toHaveBeenCalled()
    expect(watchPosition).not.toHaveBeenCalled()

    await rerender({ focused: true })
    expect(getCurrentPosition).not.toHaveBeenCalled()
    await act(async () => result.current.refreshLocation())
    await waitFor(() => expect(watchPosition).toHaveBeenCalledTimes(1))
    expect(getCurrentPosition).toHaveBeenCalledTimes(1)

    await rerender({ focused: false })
    expect(clearWatch).toHaveBeenCalledWith(91)
  })
})
