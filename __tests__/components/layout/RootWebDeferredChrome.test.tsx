import { act, render, waitFor } from '@testing-library/react-native'
import { Platform } from 'react-native'
import { METRICS } from '@/constants/layout'

import RootWebDeferredChrome from '@/components/layout/RootWebDeferredChrome'
import { emitAppInstallSignal, resetAppInstallSignalForTests } from '@/utils/appInstallSignal'

let mockViewportWidth = 1024
jest.mock('@/hooks/useResponsive', () => ({
  ...jest.requireActual('@/hooks/useResponsive'),
  useBreakpoints: () => ({ isDesktop: mockViewportWidth >= require('@/constants/layout').METRICS.breakpoints.desktop }),
}))

jest.mock('@/components/ui/NetworkStatus', () => ({
  __esModule: true,
  NetworkStatus: ({ position }: { position: string }) => {
    const { Text } = require('react-native')
    return <Text testID="network-status" accessibilityHint={position}>network-status</Text>
  },
}))

jest.mock('@/components/layout/Footer', () => ({
  __esModule: true,
  default: ({ webDockManagedByRoot }: any) => {
    const { Text } = require('react-native')
    return <Text testID="footer" accessibilityHint={String(webDockManagedByRoot)}>footer</Text>
  },
}))

jest.mock('@/components/layout/ConsentBanner', () => ({
  __esModule: true,
  default: () => {
    const { Text } = require('react-native')
    return <Text testID="consent-banner">consent-banner</Text>
  },
}))

jest.mock('@/components/layout/WebAppRuntimeEffects', () => ({
  __esModule: true,
  default: () => {
    const { Text } = require('react-native')
    return <Text testID="runtime-effects">runtime-effects</Text>
  },
}))

jest.mock('@/components/layout/WebServiceWorkerCleanup', () => ({
  __esModule: true,
  default: () => {
    const { Text } = require('react-native')
    return <Text testID="sw-cleanup">sw-cleanup</Text>
  },
}))

jest.mock('@/components/layout/BackToTop', () => ({
  __esModule: true,
  default: ({ pathname }: { pathname?: string }) => {
    const { Text } = require('react-native')
    return <Text testID="back-to-top-chunk">{pathname}</Text>
  },
}))

jest.mock('@/components/layout/AppInstallBar', () => ({
  __esModule: true,
  default: () => {
    const { Text } = require('react-native')
    return <Text testID="app-install-bar-chunk">app-install-bar</Text>
  },
}))

jest.mock('@/utils/consent', () => ({
  __esModule: true,
  readConsent: jest.fn(() => null),
}))

describe('RootWebDeferredChrome', () => {
  const originalRequestAnimationFrame = global.requestAnimationFrame
  const originalCancelAnimationFrame = global.cancelAnimationFrame

  beforeAll(() => {
    global.requestAnimationFrame = ((callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 0)) as typeof requestAnimationFrame
    global.cancelAnimationFrame = ((id: number) => clearTimeout(id)) as typeof cancelAnimationFrame
  })

  afterAll(() => {
    global.requestAnimationFrame = originalRequestAnimationFrame
    global.cancelAnimationFrame = originalCancelAnimationFrame
  })

  afterEach(() => {
    mockViewportWidth = 1024
    jest.useRealTimers()
    document.documentElement.classList.remove('app-hydrated')
  })

  it('renders travel deferred chrome without waiting for interaction', async () => {
    const { getByTestId } = await render(
      <RootWebDeferredChrome
        isMobile={false}
        pathname="/travels/test-route"
        showFooter
        isTravelPerformanceRoute
        setDockHeight={jest.fn()}
      />
    )

    await waitFor(() => {
      expect(getByTestId('footer').props.accessibilityHint).toBe('true')
      expect(getByTestId('runtime-effects')).toBeTruthy()
    })

    expect(getByTestId('footer').props.accessibilityHint).toBe('true')
    expect(getByTestId('runtime-effects')).toBeTruthy()
  })

  it('loads the map footer controller with visible chrome managed by the root', async () => {
    const { getByTestId } = await render(
      <RootWebDeferredChrome
        isMobile={false}
        pathname="/map"
        showFooter
        isTravelPerformanceRoute={false}
        setDockHeight={jest.fn()}
      />
    )

    await waitFor(() => {
      expect(getByTestId('footer').props.accessibilityHint).toBe('true')
    })
  })

  it('only mounts the dock controller below its own desktop breakpoint and clears the measured dock on resize', async () => {
    const setDockHeight = jest.fn()
    const props = { isMobile: false, pathname: '/travels/test-route', showFooter: true, isTravelPerformanceRoute: true, setDockHeight }
    mockViewportWidth = METRICS.breakpoints.desktop
    const view = await render(<RootWebDeferredChrome {...props} />)
    await waitFor(() => expect(view.getByTestId('runtime-effects')).toBeTruthy())
    expect(view.queryByTestId('footer')).toBeNull()
    expect(setDockHeight).toHaveBeenLastCalledWith(0)

    // 1279 still has the root's CSS dock even though its content is desktop.
    mockViewportWidth = METRICS.breakpoints.desktop - 1
    await view.rerender(<RootWebDeferredChrome {...props} />)
    await waitFor(() => expect(view.getByTestId('footer').props.accessibilityHint).toBe('true'))

    mockViewportWidth = METRICS.breakpoints.desktop
    await view.rerender(<RootWebDeferredChrome {...props} />)
    await waitFor(() => expect(view.queryByTestId('footer')).toBeNull())
    expect(setDockHeight).toHaveBeenLastCalledWith(0)

    mockViewportWidth = METRICS.breakpoints.desktop - 1
    await view.rerender(<RootWebDeferredChrome {...props} showFooter={false} />)
    expect(view.queryByTestId('footer')).toBeNull()
    await view.rerender(<RootWebDeferredChrome {...props} />)
    await waitFor(() => expect(view.getByTestId('footer').props.accessibilityHint).toBe('true'))
  })

  it('mounts the back-to-top control with the idle chrome and passes it the current path (#5476)', async () => {
    const view = await render(
      <RootWebDeferredChrome isMobile={false} pathname="/search" showFooter isTravelPerformanceRoute={false} setDockHeight={jest.fn()} />
    )
    await waitFor(() => expect(view.getByTestId('back-to-top-chunk').props.children).toBe('/search'), { timeout: 3000 })
  })

  it.each(['/quests/35/istanbul', '/pl/quests/35/istanbul', '/map'])(
    'keeps the global network status away from top navigation on %s', async pathname => {
      const view = await render(<RootWebDeferredChrome isMobile pathname={pathname} showFooter={false} isTravelPerformanceRoute={false} setDockHeight={jest.fn()} />)
      await waitFor(() => expect(view.getByTestId('network-status').props.accessibilityHint).toBe('bottom'))
    },
  )

  // #2655: плашка установки адресована и iPhone — гейт монтирования чанка
  // обязан пропускать тот же набор телефонов, что и сама плашка.
  // #2907: и только после сигнала намерения — до него чанк не скачивается.
  it.each([
    ['iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1', true],
    ['Android phone', 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36', true],
    ['desktop', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36', false],
  ])('mounts the app install bar chunk for %s: %s', async (_name, userAgent, expected) => {
    const uaSpy = jest.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(userAgent)
    try {
      const { getByTestId, queryByTestId } = await render(
        <RootWebDeferredChrome
          isMobile
          pathname="/places"
          showFooter
          isTravelPerformanceRoute={false}
          setDockHeight={jest.fn()}
        />
      )

      // Плашка относится к idle-слою (1 с): ждём его маркер — чистку SW.
      await waitFor(() => {
        expect(getByTestId('sw-cleanup')).toBeTruthy()
      }, { timeout: 3000 })
      expect(queryByTestId('app-install-bar-chunk')).toBeNull()
      const originalOS = Platform.OS
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
      try {
        await act(() => emitAppInstallSignal('quest_start'))
      } finally {
        Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS })
      }
      if (expected) {
        await waitFor(() => {
          expect(getByTestId('app-install-bar-chunk')).toBeTruthy()
        })
      } else {
        expect(queryByTestId('app-install-bar-chunk')).toBeNull()
      }
    } finally {
      uaSpy.mockRestore()
      resetAppInstallSignalForTests()
    }
  })
})
