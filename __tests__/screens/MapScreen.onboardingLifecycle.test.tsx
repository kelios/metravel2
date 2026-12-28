// RNTL auto cleanup flushes setImmediate before restoring fake timers. The
// setup polyfill schedules that on timeout0; use its supported explicit entry.
import { act, cleanup, fireEvent, render } from '@testing-library/react-native/pure'
import { CONSENT_KEY, readConsent, writeConsent } from '@/utils/consent'
// The shared setup caches RN before this file; set the actual module-time
// platform before importing the production screen and lazy tour.
const cachedRN = require('react-native')
const initialPlatform = cachedRN.Platform.OS
cachedRN.Platform.OS = 'web'
const MapScreen = require('@/screens/tabs/MapScreen').default as typeof import('@/screens/tabs/MapScreen').default
const { MapOnboarding, restartMapOnboarding } = require('@/components/MapPage/MapOnboarding') as typeof import('@/components/MapPage/MapOnboarding')
const { useAuthStore } = require('@/stores/authStore') as typeof import('@/stores/authStore')
afterAll(() => { cachedRN.Platform.OS = initialPlatform })

const ONBOARDING_KEY = 'metravel_map_onboarding_completed'
const necessaryOnly = { necessary: true, analytics: false, date: '2026-12-11T00:00:00.000Z' }

jest.mock('react-native', () => ({ ...jest.requireActual('react-native'), Platform: { ...jest.requireActual('react-native').Platform, OS: 'web' } }))
let mockPlace: { id: number } | null = null
let mockIsFocused = true
let mockMapError: string | null = null
const mockMapCanvasMount = jest.fn()
const mockMapCanvasUnmount = jest.fn()
jest.mock('@/hooks/useMapScreenController', () => ({ useMapScreenController: () => ({
  isMobile: true, selectedPlace: mockPlace, isFocused: mockIsFocused, canonical: '/map', travelsData: [],
  styles: {}, themedColors: {}, routingSlice: { mode: 'radius' },
  filtersPanelProps: {}, locationState: { status: 'current' }, mapError: mockMapError,
}) }))
jest.mock('@/hooks/useMapViewportHeightVar', () => ({ useMapViewportHeightVar: () => undefined }))
jest.mock('@/hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isConnected: true }) }))
jest.mock('@/screens/tabs/mapScreenHelpers', () => ({
  buildQuickFiltersData: () => ({ selected: [], categories: [], radius: [] }),
  buildActiveFilterItems: () => [],
}))
jest.mock('@/components/MapPage/MapCanvas', () => ({ MapCanvas: () => {
  const React = require('react')
  React.useEffect(() => {
    mockMapCanvasMount()
    return () => mockMapCanvasUnmount()
  }, [])
  return null
} }))
// Keep the actual mobile chrome and tour. Only unrelated deferred map/list UI
// is replaced, so the production shouldLoadOnboarding prop controls the Modal.
jest.mock('@/screens/tabs/mapDeferred', () => ({
  MapMobileLayout: () => null,
  MapOnboarding: jest.requireActual('@/components/MapPage/MapOnboarding').MapOnboarding,
}))
jest.mock('@/components/MapPage/MapScreenParts/MapScreenDesktop', () => ({ MapScreenDesktopChrome: () => null, MapScreenDesktopOverlays: () => null }))
jest.mock('@/components/MapPage/MapScreenParts/MapScreenError', () => ({ MapScreenError: () => null }))
jest.mock('@/components/MapPage/MapScreenParts/MapScreenShell', () => ({
  MapScreenShell: ({ mapComponent, chrome }: { mapComponent: import('react').ReactNode; chrome: import('react').ReactNode }) => <>{mapComponent}{chrome}</>,
}))
jest.mock('@/components/MapPage/MapPageHeading', () => ({ MapPageHeading: () => null }))

beforeEach(() => {
  expect(cachedRN.Platform.OS).toBe('web')
  jest.useFakeTimers()
  mockPlace = null
  mockIsFocused = true
  mockMapError = null
  mockMapCanvasMount.mockClear()
  mockMapCanvasUnmount.mockClear()
  writeConsent(necessaryOnly)
  localStorage.setItem(ONBOARDING_KEY, 'true')
})
afterEach(async () => {
  try {
    await cleanup()
  } finally {
    localStorage.removeItem(CONSENT_KEY)
    localStorage.removeItem(ONBOARDING_KEY)
    document.body.removeAttribute('data-consent-banner-open')
    document.body.removeAttribute('data-consent-choice-made')
    jest.useRealTimers()
  }
})

const settle = async (milliseconds = 1200) => {
  await act(async () => { await Promise.resolve() })
  await act(async () => { await jest.advanceTimersByTimeAsync(milliseconds) })
}

const changeFocus = async (screen: Awaited<ReturnType<typeof render>>, focused: boolean) => {
  mockIsFocused = focused
  await screen.rerender(<MapScreen />)
}

it('blur closes a manually reopened real mobile Modal while retaining MapScreen and its canvas', async () => {
  const screen = await render(<MapScreen />)
  await settle()
  expect(screen.queryByTestId('onboarding-card')).toBeNull()
  await act(() => restartMapOnboarding())
  expect(screen.getByTestId('onboarding-card')).toBeTruthy()
  expect(document.body.getAttribute('data-map-onboarding-open')).toBe('true')

  await changeFocus(screen, false)
  expect(screen.queryByTestId('onboarding-card')).toBeNull()
  expect(document.body.hasAttribute('data-map-onboarding-open')).toBe(false)
  expect(mockMapCanvasMount).toHaveBeenCalledTimes(1)
  expect(mockMapCanvasUnmount).not.toHaveBeenCalled()

  await changeFocus(screen, true)
  await settle()
  expect(screen.queryByTestId('onboarding-card')).toBeNull()
  expect(localStorage.getItem(ONBOARDING_KEY)).toBe('true')
  // This visit still supports an ordinary manual replay after returning.
  await act(() => restartMapOnboarding())
  expect(screen.getAllByTestId('onboarding-card')).toHaveLength(1)
})

it('blur cancels a manual restart before deferred mount; returning does not replay it', async () => {
  const screen = await render(<MapScreen />)
  expect(screen.queryByTestId('onboarding-card')).toBeNull()
  await act(() => restartMapOnboarding())
  await changeFocus(screen, false)
  await settle()
  expect(screen.queryByTestId('onboarding-card')).toBeNull()
  await changeFocus(screen, true)
  await settle()
  expect(screen.queryByTestId('onboarding-card')).toBeNull()
  expect(localStorage.getItem(ONBOARDING_KEY)).toBe('true')
  expect(mockMapCanvasMount).toHaveBeenCalledTimes(1)
  expect(mockMapCanvasUnmount).not.toHaveBeenCalled()
})

it('same-visit manual restart before deferred mount still opens exactly one tour', async () => {
  const screen = await render(<MapScreen />)
  await act(() => restartMapOnboarding())
  await settle()
  expect(screen.getAllByTestId('onboarding-card')).toHaveLength(1)
  expect(localStorage.getItem(ONBOARDING_KEY)).toBe('true')
})

it('a first mobile visit waits for a decision, then opens and remembers tour completion', async () => {
  localStorage.removeItem(CONSENT_KEY)
  localStorage.removeItem(ONBOARDING_KEY)
  const screen = await render(<MapScreen />)
  await settle(600)
  await settle(800)
  expect(screen.queryByTestId('onboarding-card')).toBeNull()
  expect(localStorage.getItem(ONBOARDING_KEY)).toBeNull()

  await act(() => { document.body.setAttribute('data-consent-banner-open', 'true') })
  expect(screen.queryByTestId('onboarding-card')).toBeNull()
  await act(() => {
    writeConsent(necessaryOnly)
    document.body.setAttribute('data-consent-choice-made', 'true')
    document.body.removeAttribute('data-consent-banner-open')
  })
  await settle(800)
  expect(readConsent()).toEqual(necessaryOnly)
  expect(screen.getByTestId('onboarding-card')).toBeTruthy()
  for (let step = 0; step < 4; step++) await fireEvent.press(screen.getByTestId('onboarding-next'))
  expect(screen.queryByTestId('onboarding-card')).toBeNull()
  expect(localStorage.getItem(ONBOARDING_KEY)).toBe('true')
})

it('actual MapScreen unmount cancels the restart while its tour UI is still deferred', async () => {
  mockMapError = 'fixture'
  const screen = await render(<MapScreen />)
  restartMapOnboarding()
  await await screen.unmount()
  const tour = await render(<MapOnboarding mobileWebCoachmark />)
  await act(async () => Promise.resolve())
  await act(() => jest.advanceTimersByTime(1200))
  expect(tour.queryByTestId('onboarding-card')).toBeNull()
  expect(localStorage.getItem(ONBOARDING_KEY)).toBe('true')
  await tour.unmount()
  jest.useRealTimers()
})

it('keeps the painted map across the first auth resolution and remounts it for a later session change (#4119)', async () => {
  const initialAuth = useAuthStore.getState()
  await act(() => useAuthStore.setState({ authReady: false, isAuthenticated: false, userId: null }))
  try {
    await render(<MapScreen />)
    await settle()
    expect(mockMapCanvasMount).toHaveBeenCalledTimes(1)

    // Cold start of a signed-in visit: the stored session resolves after the first paint.
    await act(() => useAuthStore.setState({ isAuthenticated: true, userId: '101' }))
    await act(() => useAuthStore.setState({ authReady: true }))
    expect(mockMapCanvasMount).toHaveBeenCalledTimes(1)
    expect(mockMapCanvasUnmount).not.toHaveBeenCalled()

    // Logout is a real viewer change: viewer-scoped presentation is dropped.
    await act(() => useAuthStore.setState({ isAuthenticated: false, userId: null }))
    expect(mockMapCanvasUnmount).toHaveBeenCalledTimes(1)
    expect(mockMapCanvasMount).toHaveBeenCalledTimes(2)
  } finally {
    await act(() => useAuthStore.setState({
      authReady: initialAuth.authReady, isAuthenticated: initialAuth.isAuthenticated, userId: initialAuth.userId,
    }))
  }
})

it('defers a first tour behind the selected place, even when its timer is already pending', async () => {
  localStorage.removeItem(ONBOARDING_KEY)
  const screen = await render(<MapScreen />)
  await settle(600)
  mockPlace = { id: 1 }
  await screen.rerender(<MapScreen />)
  await settle(2000)
  expect(screen.queryByTestId('onboarding-card')).toBeNull()
  expect(localStorage.getItem(ONBOARDING_KEY)).toBeNull()
  expect(document.body.hasAttribute('data-map-onboarding-open')).toBe(false)
  mockPlace = null
  await screen.rerender(<MapScreen />)
  await settle(1500)
  expect(screen.getAllByTestId('onboarding-card')).toHaveLength(1)
  mockPlace = { id: 2 }
  await screen.rerender(<MapScreen />)
  expect(screen.queryByTestId('onboarding-card')).toBeNull()
  expect(mockMapCanvasMount).toHaveBeenCalledTimes(1)
})
