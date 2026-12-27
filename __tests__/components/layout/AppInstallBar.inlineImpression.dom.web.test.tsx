/** @jest-environment jsdom */
let React: typeof import('react')
let act: typeof import('react').act
let createRoot: typeof import('react-dom/client').createRoot
let AppInstallBar: typeof import('@/components/layout/AppInstallBar').default
let RouterContext: React.Context<string>
const analytics = jest.fn()
const dismiss = jest.fn()
const reserve = jest.fn()
let visibility: DocumentVisibilityState = 'visible'
const observers: TestObserver[] = []
class TestObserver {
  observe = jest.fn()
  disconnect = jest.fn()
  constructor(private callback: IntersectionObserverCallback, readonly options?: IntersectionObserverInit) { observers.push(this) }
  emit(target: Element, ratio: number, isIntersecting = true, width = 100, height = 60) {
    this.callback([{ target, isIntersecting, intersectionRatio: ratio, intersectionRect: { width, height } } as IntersectionObserverEntry], this as unknown as IntersectionObserver)
  }
}

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => {
    const react = require('react')
    const View = react.forwardRef(({ children, testID }: any, ref: any) => react.createElement('div', { ref, 'data-testid': testID }, children))
    return { Platform: { OS: 'web' }, StyleSheet: { create: (styles: unknown) => styles }, View,
      Text: ({ children }: any) => react.createElement('span', null, children), Image: () => null }
  })
  jest.doMock('expo-router', () => {
    const react = require('react')
    const context = react.createContext('/travels/a')
    return { __Context: context, usePathname: () => react.useContext(context), useGlobalSearchParams: () => ({}) }
  })
  jest.doMock('@expo/vector-icons/Feather', () => ({ __esModule: true, default: () => null }))
  jest.doMock('@/components/ui/Button', () => ({ __esModule: true, default: ({ label, onPress, testID }: any) => <button data-testid={testID} onClick={onPress}>{label}</button> }))
  jest.doMock('@/components/ui/IconButton', () => ({ __esModule: true, default: ({ label, onPress, testID }: any) => <button data-testid={testID} onClick={onPress}>{label}</button> }))
  jest.doMock('@/components/layout/bottomChromeInset', () => ({ useFloatingAnchorPx: () => 56, webFloatingAnchor: () => 64, asBottomDimension: (n: unknown) => n }))
  jest.doMock('@/hooks/useFooterOverlayOpen', () => ({ useFooterOverlayOpen: () => false }))
  jest.doMock('@/hooks/useWebKeyboardInset', () => ({ useWebKeyboardInset: () => 0 }))
  jest.doMock('@/hooks/useResponsive', () => ({ useResponsive: () => ({ isMobile: true, width: 390 }) }))
  jest.doMock('@/hooks/useTheme', () => ({ useThemedColors: () => ({ surface: '#fff', borderLight: '#ddd', textMuted: '#555', text: '#111' }) }))
  jest.doMock('@/i18n/LocaleProvider', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
  jest.doMock('@/utils/analytics', () => ({ sendAnalyticsEvent: analytics }))
  jest.doMock('@/utils/appInstallHint', () => ({ getPhoneStorePlatform: () => 'android', isStandaloneDisplayMode: () => false,
    markAppInstallHintDismissed: dismiss, readAppInstallHintState: () => null, shouldOfferAppInstall: () => true }))
  jest.doMock('@/utils/bottomChromeReserve', () => ({ getLowerBottomChromeReserve: () => 0, getCriticalBottomChromeOwner: () => null,
    releaseBottomChromeReserve: jest.fn(), setBottomChromeReserve: reserve, subscribeBottomChromeReserve: () => () => {} }))
  jest.doMock('@/utils/appInstallSignal', () => ({ getAppInstallSignal: () => 'article_scroll_50', subscribeAppInstallSignal: () => () => {} }))
  jest.doMock('@/utils/consent', () => ({ readConsent: () => ({ necessary: true }) }))
  jest.doMock('@/utils/mobileAppHandoff', () => ({ getSmartAppBannerContent: () => '' }))
  jest.doMock('@/utils/openAppStoreListing', () => ({ openAppStoreListing: jest.fn() }))
  jest.doMock('@/utils/webProps', () => ({ webViewStyle: (style: unknown) => style }))
  jest.doMock('@/components/layout/questHeaderPresentation', () => ({ isQuestDetailHeaderPath: () => false }))
  React = require('react')
  act = React.act
  createRoot = require('react-dom/client').createRoot
  RouterContext = require('expo-router').__Context
  AppInstallBar = require('@/components/layout/AppInstallBar').default
})
let previousObserver: PropertyDescriptor | undefined
let previousVisibility: PropertyDescriptor | undefined
beforeEach(() => {
  analytics.mockClear(); dismiss.mockClear(); reserve.mockClear(); observers.length = 0; visibility = 'visible'
  previousObserver = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver')
  previousVisibility = Object.getOwnPropertyDescriptor(document, 'visibilityState')
  Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: TestObserver })
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
})
afterEach(() => {
  if (previousObserver) Object.defineProperty(window, 'IntersectionObserver', previousObserver)
  else Reflect.deleteProperty(window, 'IntersectionObserver')
  if (previousVisibility) Object.defineProperty(document, 'visibilityState', previousVisibility)
  else Reflect.deleteProperty(document, 'visibilityState')
})
function mount(inline = true) {
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  const show = (pathname = '/travels/a') => act(() => root.render(<RouterContext.Provider value={pathname}><AppInstallBar inline={inline} /></RouterContext.Provider>))
  const node = () => host.querySelector<HTMLElement>('[data-testid="app-install-bar"]')!
  const unmount = () => { act(() => root.unmount()); host.remove() }
  return { show, node, unmount }
}
it('records no offscreen, clipped or wrong-node impression and records one actual inline view only', () => {
  const view = mount()
  try {
    view.show()
    const node = view.node(), observer = observers[0]
    expect(node).toBeTruthy()
    expect(observer.observe).toHaveBeenCalledWith(node)
    expect(observer.options).toEqual({ root: null, rootMargin: '0px 0px -64px 0px', threshold: 0.5 })
    expect(analytics).not.toHaveBeenCalled()
    expect(reserve).not.toHaveBeenCalled()
    for (const [ratio, intersecting, width] of [[0, false, 0], [0.49, true, 100], [0.7, false, 100], [0.7, true, 0]] as const) {
      act(() => observer.emit(node, ratio, intersecting, width))
    }
    act(() => observer.emit(document.body, 1))
    expect(analytics).not.toHaveBeenCalled()
    act(() => observer.emit(node, 0.5))
    expect(analytics).toHaveBeenCalledTimes(1)
    expect(analytics).toHaveBeenCalledWith('AppInstallBar_Shown', { platform: 'android', signal: 'article_scroll_50' })
    act(() => observer.emit(node, 1))
    view.show('/travels/a')
    view.show('/travels/b')
    expect(analytics).toHaveBeenCalledTimes(1)
    expect(observers).toHaveLength(1)
    expect(observer.disconnect).toHaveBeenCalled()
  } finally { view.unmount() }
})
it('retires old route/hidden-tab observer leases and rejects queued callbacks after unmount', () => {
  const view = mount()
  view.show()
  const a = view.node(), old = observers[0]
  view.show('/places')
  expect(old.disconnect).toHaveBeenCalled()
  act(() => old.emit(a, 1))
  expect(analytics).not.toHaveBeenCalled()
  view.show('/travels/b')
  const b = view.node(), hidden = observers.at(-1)!
  visibility = 'hidden'
  act(() => document.dispatchEvent(new Event('visibilitychange')))
  expect(hidden.disconnect).toHaveBeenCalled()
  act(() => hidden.emit(b, 1))
  expect(analytics).not.toHaveBeenCalled()
  visibility = 'visible'
  act(() => document.dispatchEvent(new Event('visibilitychange')))
  const current = observers.at(-1)!
  expect(current).not.toBe(hidden)
  act(() => hidden.emit(b, 1))
  expect(analytics).not.toHaveBeenCalled()
  view.unmount()
  expect(current.disconnect).toHaveBeenCalled()
  act(() => current.emit(b, 1))
  expect(analytics).not.toHaveBeenCalled()
})
it.each([undefined, null, {}])('keeps the offer usable without a supported observer (%p)', observer => {
  Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: observer })
  const view = mount()
  try {
    view.show()
    expect(view.node()).toBeTruthy()
    expect(observers).toHaveLength(0)
    expect(analytics).not.toHaveBeenCalled()
  } finally { view.unmount() }
})

it('retains the immediate single floating impression, without installing an observer', () => {
  const view = mount(false)
  try {
    view.show('/places')
    expect(analytics).toHaveBeenCalledTimes(1)
    expect(analytics).toHaveBeenCalledWith('AppInstallBar_Shown', { platform: 'android', signal: 'article_scroll_50' })
    expect(observers).toHaveLength(0)
    view.show('/map')
    expect(analytics).toHaveBeenCalledTimes(1)
  } finally { view.unmount() }
})
