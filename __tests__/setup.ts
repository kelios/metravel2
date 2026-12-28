// Mandatory release-related runs reject focused Jest registrations even if a
// singleton .only would otherwise produce a deceptively complete report.
// Ordinary developer Jest runs keep their existing behavior.
if (process.env.MT_RELATED_FORBID_FOCUS === '1') {
  require('../scripts/jest-forbid-related-focus').installRelatedFocusGuard()
}

// Suppress React Native deprecation warnings
;(global as any).__DEV__ = false
;(process as any).noDeprecation = true

const originalWarn = console.warn;
console.warn = (message, ...args) => {
  const text = String(message)
  // Suppress specific deprecation warnings
  if (/(ProgressBarAndroid|Clipboard|PushNotificationIOS) has been extracted/.test(text)) {
    return;
  }
  if (text.includes('SafeAreaView has been deprecated')) {
    return
  }
  if (text.includes('Tried to use the icon') && text.includes('react-native-paper')) {
    return
  }
  if (text.includes('GA4: Missing MEASUREMENT_ID or API_SECRET')) {
    return
  }
  if (text.includes('GA4: gtag is not available')) {
    return
  }
  if (text.includes('[Map] Location permission not granted')) {
    return
  }
  if (text.includes('[useRouting]')) {
    return
  }
  if (text.includes('[setRoutePoints]')) {
    return
  }
  if (text.startsWith('Failed to load quests list:')) {
    return
  }
  if (text.startsWith('Failed to load quest cities:')) {
    return
  }
  if (text.startsWith('Failed to load quest bundle:')) {
    return
  }
  if (text.startsWith('Could not load quest progress from server:')) {
    return
  }
  if (text.includes('[usePdfExport] Не удалось загрузить детали путешествия')) {
    return
  }
  if (text.startsWith('Rate limit exceeded for endpoint:')) {
    return
  }
  if (text.startsWith('Global rate limit exceeded')) {
    return
  }
  originalWarn(message, ...args);
};

require('react-native-gesture-handler/jestSetup')

const originalInfo = console.info;
console.info = (message, ...args) => {
  const joined = [message, ...args].map((v) => String(v)).join(' ')
  // Suppress noisy debug logs from WebMapComponent helpers used in unit tests
  if (joined.includes('buildAddressFromGeocode called with:')) return
  if (joined.includes('Address parts:')) return
  if (joined.includes('[PopupContent] Image URLs:')) return
  if (joined.includes('[PopupContent] No travelImageThumbUrl provided')) return
  if (joined.includes('PhotoUploadWithPreview:')) return
  if (joined.includes('File selected:')) return
  if (joined.includes('Created blob URL:')) return
  if (joined.includes('Upload response:')) return
  if (joined.includes('[setRoutePoints]')) return
  if (joined.includes('[Map.web.tsx] Routing check:')) return
  if (joined.includes('[Map.web.tsx] Route points normalization:')) return
  if (joined.includes('[useRouting]')) return
  if (joined.includes('[FiltersPanel]')) return
  if (joined.includes('Nominatim geocode response')) return
  if (joined.includes('BigDataCloud geocode response')) return
  originalInfo(message, ...args)
}

jest.mock('expo/src/winter/runtime.native', () => ({}))
jest.mock('expo/src/winter/runtime', () => ({}))

expect.extend(require('@testing-library/react-native/matchers'))

// react-leaflet ships ESM and expects a real browser environment.
// For unit tests we only need lightweight stubs.
jest.mock('react-leaflet', () => {
  const React = require('react')
  const { View } = require('react-native')

  const makeComp = (testID: string) => ({ children, ...props }: any) =>
    React.createElement(View, { testID, ...props }, children)

  return {
    __esModule: true,
    MapContainer: makeComp('react-leaflet-MapContainer'),
    TileLayer: makeComp('react-leaflet-TileLayer'),
    Marker: makeComp('react-leaflet-Marker'),
    Popup: makeComp('react-leaflet-Popup'),
    useMap: () => ({
      setView: jest.fn(),
      fitBounds: jest.fn(),
      getZoom: jest.fn(() => 13),
    }),
    useMapEvents: jest.fn(() => null),
  }
})

jest.mock('@/utils/imageAnalysis', () => {
  return {
    __esModule: true,
    analyzeImageBrightness: jest.fn(async () => 128),
    analyzeImageComposition: jest.fn(async () => ({ topBusy: 0.5, centerBusy: 0.5, bottomBusy: 0.5 })),
    getOptimalTextPosition: jest.fn(() => 'center'),
    getOptimalOverlayOpacity: jest.fn(() => 0.6),
    getOptimalOverlayColor: jest.fn(() => 'rgba(0,0,0,'),
    getOptimalTextColor: jest.fn(() => '#ffffff'),
  }
})

jest.mock('@gorhom/bottom-sheet', () => {
  const React = require('react')
  const { View } = require('react-native')

  const BottomSheet = React.forwardRef(({ children, onChange, ...props }: any, ref: any) => {
    React.useImperativeHandle(ref, () => ({
      close: jest.fn(() => onChange?.(-1)),
      snapToIndex: jest.fn((index: number) => onChange?.(index)),
      expand: jest.fn(() => onChange?.(0)),
      collapse: jest.fn(() => onChange?.(-1)),
    }), [onChange])

    return React.createElement(View, props, children)
  })
  const BottomSheetScrollView = ({ children, ...props }: any) => React.createElement(View, props, children)
  const BottomSheetBackdrop = (_props: any) => null
  const BottomSheetView = ({ children, ...props }: any) => React.createElement(View, props, children)
  const BottomSheetModal = ({ children, ...props }: any) => React.createElement(View, props, children)
  const BottomSheetModalProvider = ({ children }: any) => React.createElement(React.Fragment, null, children)

  return {
    __esModule: true,
    default: BottomSheet,
    BottomSheet,
    BottomSheetScrollView,
    BottomSheetBackdrop,
    BottomSheetView,
    BottomSheetModal,
    BottomSheetModalProvider,
  }
})

// Mock expo-router/head (SEO helpers). Unit tests don't need actual head rendering.
jest.mock('expo-router/head', () => {
  const React = require('react')
  return {
    __esModule: true,
    default: ({ children }: any) => React.createElement(React.Fragment, null, children ?? null),
  }
})

jest.mock('@react-native-community/netinfo', () => {
  const api = {
    addEventListener: jest.fn(() => jest.fn()),
    fetch: jest.fn(() =>
      Promise.resolve({
        isConnected: true,
        isInternetReachable: true,
        type: 'unknown',
      })
    ),
  }

  return {
    __esModule: true,
    default: api,
    ...api,
  }
})

// AND-13: Mock expo-haptics for test environment (no native module available)
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(),
  notificationAsync: jest.fn(),
  selectionAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}))

// AND-05: Mock expo-notifications for test environment
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn().mockResolvedValue({ status: 'granted' }),
  requestPermissionsAsync: jest.fn().mockResolvedValue({ status: 'granted' }),
  getExpoPushTokenAsync: jest.fn().mockResolvedValue({ data: 'ExponentPushToken[mock-token]' }),
  setNotificationChannelAsync: jest.fn().mockResolvedValue(null),
  setNotificationHandler: jest.fn(),
  addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  setBadgeCountAsync: jest.fn().mockResolvedValue(true),
}), { virtual: true })

// AND-17: Mock expo-local-authentication for test environment
jest.mock('expo-local-authentication', () => ({
  hasHardwareAsync: jest.fn().mockResolvedValue(false),
  isEnrolledAsync: jest.fn().mockResolvedValue(false),
  supportedAuthenticationTypesAsync: jest.fn().mockResolvedValue([]),
  authenticateAsync: jest.fn().mockResolvedValue({ success: false }),
  AuthenticationType: { FINGERPRINT: 1, FACIAL_RECOGNITION: 2, IRIS: 3 },
}), { virtual: true })

// AND-15: Mock expo-image-manipulator for test environment
jest.mock('expo-image-manipulator', () => ({
  manipulateAsync: jest.fn().mockImplementation((uri: string) =>
    Promise.resolve({ uri, width: 512, height: 512 })
  ),
  SaveFormat: { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' },
}), { virtual: true })

jest.mock('@/hooks/useTheme', () => {
  const React = require('react')
  const {
    MODERN_MATTE_PALETTE,
    MODERN_MATTE_SHADOWS,
    MODERN_MATTE_BOX_SHADOWS,
    MODERN_MATTE_GRADIENTS,
  } = require('@/constants/modernMattePalette')

  const defaultTheme = {
    theme: 'light',
    isDark: false,
    setTheme: jest.fn(),
    toggleTheme: jest.fn(),
    seasonalTheme: 'off',
    activeSeasonalTheme: null,
    setSeasonalTheme: jest.fn(),
  }

  const ThemeContext = React.createContext(defaultTheme)
  const baseColors = {
    ...MODERN_MATTE_PALETTE,
    surfaceLight: MODERN_MATTE_PALETTE.backgroundTertiary,
    mutedBackground: MODERN_MATTE_PALETTE.mutedBackground ?? MODERN_MATTE_PALETTE.backgroundSecondary,
    error: MODERN_MATTE_PALETTE.danger,
    errorDark: MODERN_MATTE_PALETTE.dangerDark,
    errorLight: MODERN_MATTE_PALETTE.dangerLight,
    errorSoft: MODERN_MATTE_PALETTE.dangerSoft,
    shadows: MODERN_MATTE_SHADOWS,
    boxShadows: MODERN_MATTE_BOX_SHADOWS,
    gradients: MODERN_MATTE_GRADIENTS,
  }

  return {
    ThemeContext,
    useTheme: () => defaultTheme,
    useThemedColors: () => baseColors,
    getThemedColors: () => baseColors,
    ThemeProvider: ({ children }: { children: any }) =>
      React.createElement(ThemeContext.Provider, { value: defaultTheme }, children),
  }
})

// Mock console.error to avoid error logs in test output
const originalError = console.error;
console.error = (message, ...args) => {
  const text = String(message)
  const joined = [message, ...args].map((v) => String(v)).join(' ')
  if (text.startsWith('Failed to set polyfill.')) {
    return
  }
  // Suppress specific error messages from tests
  if (/(Ошибка при создании формы|Ошибка при отправке обратной связи|Error: AI request failed)/.test(text)) {
    return;
  }
  if (joined.includes('[Map] Location error:')) {
    return
  }
  // Suppress expected API fallback logs (devError) during unit tests
  // These are intentionally triggered by tests that validate error fallbacks.
  if (/\bError fetching filters\b/i.test(joined)) {
    return;
  }
  if (/\bError fetching filters country\b/i.test(joined)) {
    return;
  }
  if (/\bError fetching all countries\b/i.test(joined)) {
    return;
  }
  // Suppress noisy React testing warnings about missing act(...)
  // We only filter the well-known warning text to avoid hiding real errors.
  if (
    /not wrapped in act\(\.\.\.\)/i.test(joined) ||
    /When testing, code that causes React state updates should be wrapped into act\(\.\.\.\)/i.test(joined)
  ) {
    return;
  }
  // Suppress known React warning in Map.ios.test.tsx about refs on function components
  if (/Function components cannot be given refs\./i.test(joined)) {
    return;
  }
  // Suppress expected map snapshot errors in tests
  if (/\bMAP_SNAPSHOT_DOM\b/.test(joined)) {
    return;
  }
  if (text.includes('API request error:')) {
    return
  }
  if (text.includes('Error fetching Travel by slug:')) {
    return
  }
  if (text.includes('fetch is not defined')) {
    return
  }
  if (text.includes('Image load error:')) {
    return
  }
  if (text.includes('Location search error:')) {
    return
  }
  if (text.includes('Ошибка загрузки путешествия:')) {
    return
  }
  if (text.includes('Error copying link:')) {
    return
  }
  if (text.includes('Upload error:')) {
    return
  }
  if (text.includes('Comments error:')) {
    return
  }
  if (text.includes('Failed to load Leaflet')) {
    return
  }
  if (text.includes('Validation error:')) {
    return
  }
  if (text.includes('is using incorrect casing')) {
    return
  }
  // HERO-06: TanStack Query предупреждение о undefined данных — это ожидаемо в тестах
  // где fetchMyTravels не мокирован явно
  if (text.includes('Query data cannot be undefined') && text.includes('my-travels-count')) {
    return
  }
  if (text.includes('The tag <View> is unrecognized in this browser')) {
    return
  }
  if (text.includes('does not recognize the `testID` prop on a DOM element')) {
    return
  }
  if (joined.includes('The tag <View> is unrecognized in this browser')) {
    return
  }
  if (joined.includes('does not recognize the `testID` prop on a DOM element')) {
    return
  }
  if (joined.includes('The tag <') && joined.includes('is unrecognized in this browser')) {
    return
  }
  if (joined.includes('does not recognize the') && joined.includes('testID')) {
    return
  }
  originalError(message, ...args);
};

// Ensure critical Expo env vars exist for API clients referenced in tests
process.env.EXPO_PUBLIC_API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://192.168.50.36'
process.env.EXPO_PUBLIC_GOOGLE_GA4 = process.env.EXPO_PUBLIC_GOOGLE_GA4 || 'test-ga4'

// Guardrail: unit/integration tests must NOT call the local Playwright webserver/proxy.
// If you see this, something is resolving API base from window.location.origin instead of EXPO_PUBLIC_API_URL.
const FORBIDDEN_JEST_API_PREFIX = 'http://127.0.0.1:8085/api'

if (typeof (global as any).fetch !== 'function') {
  ;(global as any).fetch = jest.fn(async () => ({
    ok: false,
    status: 0,
    statusText: 'Network request failed',
    json: async () => ({}),
    text: async () => '',
  }))
}

// Wrap fetch to fail fast on forbidden localhost API usage.
{
  const originalFetch = (global as any).fetch
  ;(global as any).fetch = jest.fn(async (input: any, init?: any) => {
    const url = typeof input === 'string' ? input : input?.url
    if (typeof url === 'string' && url.startsWith(FORBIDDEN_JEST_API_PREFIX)) {
      throw new Error(
        `Forbidden API base in Jest: ${url}. ` +
          `Unit tests must use EXPO_PUBLIC_API_URL=${process.env.EXPO_PUBLIC_API_URL}. ` +
          `The 127.0.0.1:8085 /api proxy is only for Playwright E2E.`
      )
    }
    return originalFetch(input as any, init as any)
  })
}

// JSDOM has window.scrollBy/scrollTo but they may throw "Not implemented".
// Override to stable mocks so scroll-related unit tests can assert calls.
if (typeof window !== 'undefined') {
  try {
    ;(window as any).scrollBy = jest.fn()
  } catch {
    // noop
  }
  try {
    ;(window as any).scrollTo = jest.fn()
  } catch {
    // noop
  }
}

// JSDOM doesn't implement canvas APIs by default; mock them to avoid noisy errors.
if (typeof window !== 'undefined' && (window as any).HTMLCanvasElement?.prototype) {
  const proto = (window as any).HTMLCanvasElement.prototype
  if (typeof proto.getContext !== 'function') {
    proto.getContext = jest.fn(() => ({}))
  } else {
    // Some jsdom versions throw a "Not implemented" error - override.
    proto.getContext = jest.fn(() => ({}))
  }
  // Some jsdom versions implement toDataURL but return null/throw; override to keep tests stable.
  proto.toDataURL = jest.fn(() => 'data:image/webp;base64,AAAA')
}

// Polyfill setImmediate/clearImmediate for react-native StatusBar cleanup in tests
if (typeof (global as any).setImmediate !== 'function') {
  ;(global as any).setImmediate = (fn: any, ...args: any[]) => setTimeout(fn, 0, ...args)
}
if (typeof (global as any).clearImmediate !== 'function') {
  ;(global as any).clearImmediate = (id: any) => clearTimeout(id)
}

// Polyfill TextEncoder/TextDecoder for JSDOM environment
import { TextEncoder, TextDecoder } from 'util'
global.TextEncoder = TextEncoder
global.TextDecoder = TextDecoder

// Basic DOM polyfills for react-native-web components used in tests
if (typeof window === 'undefined') {
  ;(global as any).window = {
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    requestAnimationFrame: (cb: any) => setTimeout(cb, 0),
    cancelAnimationFrame: (id: number) => clearTimeout(id),
    requestIdleCallback: jest.fn((cb: any) => setTimeout(() => cb({ didTimeout: false, timeRemaining: () => 16 }), 0)),
    cancelIdleCallback: jest.fn((id: number) => clearTimeout(id)),
    matchMedia: jest.fn(() => ({
      matches: false,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      addListener: jest.fn(),
      removeListener: jest.fn(),
      dispatchEvent: jest.fn(),
    })),
  }
}

if (!('matchMedia' in window)) {
  ;(window as any).matchMedia = jest.fn(() => ({
    matches: false,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    addListener: jest.fn(),
    removeListener: jest.fn(),
    dispatchEvent: jest.fn(),
  }));
}

if (typeof (window as any).IntersectionObserver === 'undefined') {
  class IntersectionObserverMock {
    callback: IntersectionObserverCallback
    options?: IntersectionObserverInit

    constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
      this.callback = callback
      this.options = options
    }

    observe = jest.fn()
    unobserve = jest.fn()
    disconnect = jest.fn()
    takeRecords = jest.fn(() => [])
  }

  ;(window as any).IntersectionObserver = IntersectionObserverMock
  ;(global as any).IntersectionObserver = IntersectionObserverMock
}

if (typeof (window as any).performance === 'undefined') {
  ;(window as any).performance = {
    now: () => Date.now(),
    mark: jest.fn(),
    measure: jest.fn(),
    clearMarks: jest.fn(),
    clearMeasures: jest.fn(),
  }
}

if (typeof document === 'undefined') {
  const createElement = (tag: string) => ({
    tagName: tag.toUpperCase(),
    style: {},
    setAttribute: jest.fn(),
    appendChild: jest.fn(),
    removeChild: jest.fn(),
    querySelector: jest.fn(),
    querySelectorAll: jest.fn(() => []),
    getContext: jest.fn(),
  })

  ;(global as any).document = {
    createElement,
    body: {
      appendChild: jest.fn(),
      removeChild: jest.fn(),
    },
    head: {
      appendChild: jest.fn(),
      removeChild: jest.fn(),
      querySelectorAll: jest.fn(() => []),
    },
    querySelector: jest.fn(() => null),
  }
}

if (typeof navigator === 'undefined') {
  ;(global as any).navigator = { userAgent: 'node.js' }
}

if (typeof (window as any).Image === 'undefined') {
  ;(window as any).Image = class {
    onload?: () => void
    onerror?: () => void
    set src(_value: string) {
      setTimeout(() => {
        if (this.onload) {
          this.onload()
        }
      }, 0)
    }
  }
}

// Mock expo-router
jest.mock('expo-router', () => {
  const React = require('react')
  const RN = require('react-native')

  const router = {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
  }

  return {
    router,
    Link: ({ children, href: _href, ...props }: any) => {
      const content = React.Children.map(children, (child: any) =>
        typeof child === 'string'
          ? React.createElement(RN.Text, null, child)
          : child
      )
      return React.createElement(RN.TouchableOpacity, props, content)
    },
    useRouter: () => router,
    useLocalSearchParams: () => ({}),
    usePathname: () => '/',
    useSegments: () => [],
    useIsFocused: () => true,
    useFocusEffect: (cb: any) => {
      const ReactLib = require('react')
      ReactLib.useEffect(() => {
        if (typeof cb === 'function') return cb()
        return undefined
      }, [cb])
    },
    useNavigation: () => ({
      navigate: jest.fn(),
      goBack: jest.fn(),
      setOptions: jest.fn(),
      addListener: jest.fn(() => jest.fn()),
      isFocused: jest.fn(() => true),
      canGoBack: jest.fn(() => false),
    }),
    useRoute: () => ({ key: 'mock-route', name: 'mock', params: {} }),
    Href: {} as any,
  }
})

// Provide a lightweight FavoritesContext mock so components using the hook
// don't fail outside of the real provider during unit tests
jest.mock('@/context/FavoritesContext', () => {
  const React = require('react')
  const stub = {
    favorites: [],
    viewHistory: [],
    addFavorite: jest.fn(),
    removeFavorite: jest.fn(),
    isFavorite: jest.fn(() => false),
    addToHistory: jest.fn(),
    clearHistory: jest.fn(),
    clearFavorites: jest.fn(),
    ensureServerData: jest.fn(),
  }
  const FavoritesContext = React.createContext(stub)

  const useFavoritesMock = jest.fn(() => stub)

  return {
    __esModule: true,
    FavoritesContext,
    createFavoritesFallbackValue: () => ({ ...stub }),
    FavoritesProvider: ({ children }: any) =>
      React.createElement(FavoritesContext.Provider, { value: stub }, children),
    useFavorites: useFavoritesMock,
    default: {
      FavoritesProvider: ({ children }: any) =>
        React.createElement(FavoritesContext.Provider, { value: stub }, children),
      useFavorites: useFavoritesMock,
    },
  }
})

// #994: travelStatus мигрирован на React Query — useTravelStatus() зовёт useQuery,
// поэтому компоненты (TravelStatusButton/FiltersUpsert/Calendar) без реального
// QueryClientProvider падали бы в unit-тестах. Даём лёгкий стаб, сохраняя чистые
// хелперы/типы (requireActual). Тесты, которым нужно реальное поведение, делают
// свой jest.mock (перекрывает) или jest.unmock('@/stores/travelStatusStore').
jest.mock('@/stores/travelStatusStore', () => ({
  ...jest.requireActual('@/stores/travelStatusStore'),
  useTravelStatus: jest.fn(() => []),
  setTravelStatus: jest.fn(() => Promise.resolve()),
  removeTravelStatus: jest.fn(() => Promise.resolve()),
  loadTravelStatus: jest.fn(() => Promise.resolve()),
}))

// Mock react-native-webview to avoid TurboModuleRegistry errors in Jest
jest.mock('react-native-webview', () => {
  const React = require('react')
  const RN = require('react-native')

  const WebView = (props: any) => React.createElement(RN.View, props)

  return {
    __esModule: true,
    WebView,
    default: WebView,
  }
})

// Mock expo-image-picker to avoid native permission hook dependencies in Jest
jest.mock('expo-image-picker', () => {
  return {
    __esModule: true,
    MediaTypeOptions: { Images: 'Images', Videos: 'Videos', All: 'All' },
    PermissionStatus: { GRANTED: 'granted', DENIED: 'denied', UNDETERMINED: 'undetermined' },
    requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ status: 'granted', granted: true })),
    getMediaLibraryPermissionsAsync: jest.fn(async () => ({ status: 'granted', granted: true })),
    requestCameraPermissionsAsync: jest.fn(async () => ({ status: 'granted', granted: true })),
    getCameraPermissionsAsync: jest.fn(async () => ({ status: 'granted', granted: true })),
    launchImageLibraryAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
    launchCameraAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
    default: {},
  }
})

// Properly typed AsyncStorage mock
const createAsyncStorageMock = () => {
  const store = new Map<string, string>()

  const getItem = jest.fn(async (key: string) => (store.has(key) ? store.get(key)! : null))
  const setItem = jest.fn(async (key: string, value: string) => store.set(key, value))
  const removeItem = jest.fn(async (key: string) => store.delete(key))
  const clear = jest.fn(async () => store.clear())
  const multiGet = jest.fn(async (keys: ReadonlyArray<string>) => 
    keys.map(key => [key, store.has(key) ? store.get(key)! : null] as [string, string | null])
  )
  const multiSet = jest.fn(async (entries: ReadonlyArray<[string, string]>) => 
    entries.forEach(([key, value]) => store.set(key, value))
  )
  const multiRemove = jest.fn(async (keys: ReadonlyArray<string>) => keys.forEach(key => store.delete(key)))
  const getAllKeys = jest.fn(async () => Array.from(store.keys()))

  const reset = () => {
    store.clear()
    getItem.mockClear()
    setItem.mockClear()
    removeItem.mockClear()
    clear.mockClear()
    multiGet.mockClear()
    multiSet.mockClear()
    multiRemove.mockClear()
    getAllKeys.mockClear()
  }

  return { getItem, setItem, removeItem, clear, multiGet, multiSet, multiRemove, getAllKeys, __reset: reset }
}

jest.mock('@react-native-async-storage/async-storage', () => createAsyncStorageMock())

// Mock react-native-vector-icons
jest.mock('react-native-vector-icons/MaterialCommunityIcons', () => {
  const React = require('react')
  const { View } = require('react-native')
  return ({ name, ...props }: any) =>
    React.createElement(View, { testID: `icon-${name}`, ...props })
})

jest.mock('react-native-vector-icons/MaterialIcons', () => {
  const React = require('react')
  const { View } = require('react-native')
  return ({ name, ...props }: any) =>
    React.createElement(View, { testID: `material-${name}`, ...props })
})

// Mock expo-vector-icons
jest.mock('@expo/vector-icons', () => {
  const React = require('react')
  const { Text } = require('react-native')

  const makeIcon = (prefix: string) => {
    const Comp = ({ name, ...props }: any) =>
      React.createElement(Text, { testID: `${prefix}-${name}`, ...props }, String(name ?? ''))
    return Comp
  }

  const globalAny = global as any
  if (!globalAny.__expoVectorIconsMock) {
    globalAny.__expoVectorIconsMock = {
      Feather: makeIcon('feather'),
      FontAwesome5: makeIcon('fa5'),
      MaterialIcons: makeIcon('material'),
      MaterialCommunityIcons: makeIcon('mci'),
    }
  }

  return {
    ...globalAny.__expoVectorIconsMock,
  }
})

// Some components import icon sets via path imports (e.g. '@expo/vector-icons/Feather'),
// which bypass the top-level '@expo/vector-icons' mock. Mock these explicitly.
jest.mock('@expo/vector-icons/Feather', () => {
  const React = require('react')
  const { Text } = require('react-native')
  const globalAny = global as any
  if (!globalAny.__expoVectorIconsMock?.Feather) {
    globalAny.__expoVectorIconsMock = {
      ...(globalAny.__expoVectorIconsMock ?? {}),
      Feather: ({ name, ...props }: any) =>
        React.createElement(Text, { testID: `feather-${name}`, ...props }, String(name ?? '')),
    }
  }
  return {
    __esModule: true,
    default: globalAny.__expoVectorIconsMock.Feather,
  }
})

jest.mock('@expo/vector-icons/MaterialIcons', () => {
  const React = require('react')
  const { Text } = require('react-native')
  const globalAny = global as any
  if (!globalAny.__expoVectorIconsMock?.MaterialIcons) {
    globalAny.__expoVectorIconsMock = {
      ...(globalAny.__expoVectorIconsMock ?? {}),
      MaterialIcons: ({ name, ...props }: any) =>
        React.createElement(Text, { testID: `material-${name}`, ...props }, String(name ?? '')),
    }
  }
  return {
    __esModule: true,
    default: globalAny.__expoVectorIconsMock.MaterialIcons,
  }
})

jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => {
  const React = require('react')
  const { Text } = require('react-native')
  const globalAny = global as any
  if (!globalAny.__expoVectorIconsMock?.MaterialCommunityIcons) {
    globalAny.__expoVectorIconsMock = {
      ...(globalAny.__expoVectorIconsMock ?? {}),
      MaterialCommunityIcons: ({ name, ...props }: any) =>
        React.createElement(Text, { testID: `mci-${name}`, ...props }, String(name ?? '')),
    }
  }
  return {
    __esModule: true,
    default: globalAny.__expoVectorIconsMock.MaterialCommunityIcons,
  }
})

jest.mock('@expo/vector-icons/FontAwesome5', () => {
  const React = require('react')
  const { Text } = require('react-native')
  const globalAny = global as any
  if (!globalAny.__expoVectorIconsMock?.FontAwesome5) {
    globalAny.__expoVectorIconsMock = {
      ...(globalAny.__expoVectorIconsMock ?? {}),
      FontAwesome5: ({ name, ...props }: any) =>
        React.createElement(Text, { testID: `fa5-${name}`, ...props }, String(name ?? '')),
    }
  }
  return {
    __esModule: true,
    default: globalAny.__expoVectorIconsMock.FontAwesome5,
  }
})

// Mock react-native-paper Portal
jest.mock('react-native-paper', () => {
  const Paper = jest.requireActual('react-native-paper')
  return {
    ...Paper,
    Portal: ({ children }: any) => children,
  }
})

// Mock Linking
jest.mock('react-native/Libraries/Linking/Linking', () => ({
  openURL: jest.fn(() => Promise.resolve()),
  canOpenURL: jest.fn(() => Promise.resolve(true)),
}))

// Mock safe area context to avoid native dependency
jest.mock('react-native-safe-area-context', () => {
  const React = require('react')
  const insetValue = { top: 0, right: 0, bottom: 0, left: 0 }
  const mod = {
    __esModule: true,
    SafeAreaProvider: ({ children }: any) => children,
    SafeAreaView: ({ children }: any) => children,
    SafeAreaInsetsContext: React.createContext(insetValue),
    useSafeAreaInsets: () => insetValue,
  }
  return {
    ...mod,
    default: mod,
  }
})

// Mock FlashList to avoid Jest parsing ESM in @shopify/flash-list.
jest.mock('@shopify/flash-list', () => {
  const React = require('react')
  const RN = require('react-native')

  const renderListSlot = (slot: any) => {
    if (!slot) return null
    if (React.isValidElement(slot)) return slot
    return React.createElement(slot)
  }

  // Как у настоящего FlashList: ListEmptyComponent рисуется между шапкой и
  // подвалом, когда данных нет (#2179 — состояние каталога до результатов).
  // `testID` доезжает до корня: экраны ищут список по нему (#3133 — web-панель «Моих точек»).
  const FlashList = ({ data = [], renderItem, keyExtractor, ListHeaderComponent, ListEmptyComponent, ListFooterComponent, testID }: any) => {
    return React.createElement(
      RN.View,
      testID ? { testID } : null,
      renderListSlot(ListHeaderComponent),
      (data || []).length === 0 ? renderListSlot(ListEmptyComponent) : null,
      (data || []).map((item: any, index: number) => {
        const key = keyExtractor ? keyExtractor(item, index) : String(item?.id ?? index)
        const element = renderItem ? renderItem({ item, index }) : null
        return React.createElement(RN.View, { key }, element)
      }),
      renderListSlot(ListFooterComponent)
    )
  }

  return {
    __esModule: true,
    FlashList,
    default: FlashList,
  }
})

// Mock expo web browser dependency
jest.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: jest.fn(),
  openBrowserAsync: jest.fn(() => Promise.resolve({ type: 'dismiss' })),
  dismissBrowser: jest.fn(),
}))

jest.mock('@react-native-google-signin/google-signin', () => {
  const mockUserInfo = {
    idToken: 'mockIdToken',
    serverAuthCode: null,
    scopes: [],
    user: {
      email: 'mock@example.com',
      id: 'mock-google-user',
      givenName: 'Mock',
      familyName: 'User',
      photo: null,
      name: 'Mock User',
    },
  }

  return {
    __esModule: true,
    GoogleSignin: {
      configure: jest.fn(),
      hasPlayServices: jest.fn(async () => true),
      signIn: jest.fn(async () => ({ type: 'success', data: mockUserInfo })),
      getTokens: jest.fn(async () => ({ idToken: mockUserInfo.idToken, accessToken: 'mockAccessToken' })),
      signOut: jest.fn(async () => null),
      revokeAccess: jest.fn(async () => null),
      hasPreviousSignIn: jest.fn(() => false),
      getCurrentUser: jest.fn(() => null),
    },
    isCancelledResponse: (response: { type?: string }) => response.type === 'cancelled',
    isErrorWithCode: (error: unknown): error is { code: string } =>
      typeof error === 'object' && error !== null && 'code' in error,
    isSuccessResponse: (response: { type?: string }) => response.type === 'success',
    statusCodes: {
      IN_PROGRESS: 'IN_PROGRESS',
      PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE',
      SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED',
    },
  }
})

jest.mock('react-native-fbsdk-next', () => ({
  __esModule: true,
  AccessToken: {
    getCurrentAccessToken: jest.fn(async () => null),
  },
  LoginManager: {
    logInWithPermissions: jest.fn(async () => ({ isCancelled: true })),
    setLoginBehavior: jest.fn(),
    logOut: jest.fn(),
  },
  Settings: {
    initializeSDK: jest.fn(),
  },
}))

// Mock expo font loader used by vector icons
jest.mock('expo-font', () => ({
  loadAsync: jest.fn(() => Promise.resolve()),
  isLoaded: jest.fn(() => true),
  isLoading: jest.fn(() => false),
}))

// Mock expo-image to avoid native dependencies
jest.mock('expo-image', () => {
  const React = require('react')
  const { View } = require('react-native')
  const MockImage = ({ children, ...props }: any) =>
    React.createElement(View, props, children)
  return {
    __esModule: true,
    Image: MockImage,
    default: MockImage,
  }
})

jest.mock('react-native-toast-message', () => ({
  __esModule: true,
  // The library's default export is a component with a static command API.
  // An object-only mock makes every real ToastHost render an invalid element.
  default: Object.assign(function MockToast() { return null }, {
    show: jest.fn(),
    hide: jest.fn(),
  }),
}))

// Mock native modules before mocking react-native
jest.mock('react-native/Libraries/EventEmitter/NativeEventEmitter', () => {
  class MockNativeEventEmitter {
    addListener() {
      return { remove: jest.fn() }
    }
    removeAllListeners() {}
    removeSubscription() {}
  }
  return MockNativeEventEmitter
})

// React Native 0.8x+ pulls in DevMenu TurboModule from react-native entrypoint in some environments.
// In Jest there is no native binary, so we stub the spec to avoid TurboModuleRegistry.getEnforcing('DevMenu').
jest.mock('react-native/src/private/devsupport/devmenu/specs/NativeDevMenu', () => ({
  __esModule: true,
  default: {},
}))

// Mock react-native/Libraries/PushNotificationIOS/PushNotificationIOS
export const mockRequestPermissions = jest.fn(() => Promise.resolve(true))
export const mockGetInitialNotification = jest.fn(() => Promise.resolve())

jest.mock('react-native/Libraries/PushNotificationIOS/PushNotificationIOS', () => ({
  addEventListener: jest.fn(),
  removeEventListener: jest.fn(),
  requestPermissions: mockRequestPermissions,
  abandonPermissions: jest.fn(),
  checkPermissions: jest.fn((cb: any) => cb({ alert: true, badge: true, sound: true })),
  getInitialNotification: jest.fn(() => Promise.resolve(null)),
}))

jest.mock('react-native/Libraries/Settings/NativeSettingsManager', () => ({
  __esModule: true,
  default: {
    getConstants: jest.fn(() => ({})),
    setValues: jest.fn(),
    deleteValues: jest.fn(),
  },
}))

// Mock window dimensions and native modules
jest.mock('react-native', () => {
  const React = require('react')
  const RN = jest.requireActual('react-native')
  const Linking =
    RN.Linking ??
    ({
      openURL: jest.fn(() => Promise.resolve()),
      canOpenURL: jest.fn(() => Promise.resolve(true)),
      addEventListener: jest.fn(() => ({ remove: jest.fn() })),
      removeEventListener: jest.fn(),
    } as any)

  const MockImage = React.forwardRef((props: any, ref: any) => {
    try {
      ;(global as any).__lastImageSourceUri = props?.source?.uri ?? null
    } catch {
      // ignore
    }
    return React.createElement('Image', { ...props, ref })
  })

  const MockModal = ({ children, visible = true, ...props }: any) => {
    if (!visible) {
      return null
    }

    return React.createElement(RN.View, props, children)
  }

  const MockSwitch = React.forwardRef((props: any, ref: any) =>
    React.createElement(RN.View, { ...props, ref }, props.children)
  )

  const getA11yProps = (props: any) => {
    if (typeof globalThis.document === 'undefined') {
      return {}
    }
    const ariaLabel = props.accessibilityLabel ?? props['aria-label']
    const role = props.accessibilityRole ?? props.role
    const ariaSelected = typeof props.accessibilityState?.selected === 'boolean'
      ? String(props.accessibilityState.selected)
      : props['aria-selected']

    return {
      ...(ariaLabel ? { 'aria-label': ariaLabel } : {}),
      ...(role ? { role } : {}),
      ...(ariaSelected != null ? { 'aria-selected': ariaSelected } : {}),
    }
  }

  const Pressable = React.forwardRef((props: any, ref: any) => {
    const { onPress, style, children, ...rest } = props
    const pressState = { pressed: false, hovered: false, focused: false }
    const resolvedStyle = typeof style === 'function' ? style(pressState) : style
    const resolvedChildren = typeof children === 'function' ? children(pressState) : children
    const isDisabled = Boolean(props.disabled || props.accessibilityState?.disabled)
    const accessible = props.accessible ?? Boolean(props.accessibilityRole || props.accessibilityLabel)
    const pointerEvents = isDisabled ? 'none' : rest.pointerEvents

    return React.createElement(RN.View, {
      ...rest,
      ref,
      style: resolvedStyle,
      pointerEvents,
      onPress: isDisabled ? undefined : onPress,
      onClick: isDisabled ? undefined : onPress,
      accessible,
      ...getA11yProps(props),
    }, resolvedChildren)
  })

  const mockReactNative = {}
  Object.defineProperties(mockReactNative, Object.getOwnPropertyDescriptors(RN))
  const defineOverride = (key: string, value: unknown) => {
    Object.defineProperty(mockReactNative, key, {
      value,
      configurable: true,
      enumerable: true,
      writable: true,
    })
  }

  // Desktop-like default; individual tests can override via jest.fn mock
  defineOverride('useWindowDimensions', jest.fn(() => ({ width: 1024, height: 768 })))
  defineOverride('Image', MockImage)
  defineOverride('Modal', MockModal)
  defineOverride('Pressable', Pressable)
  defineOverride('Switch', MockSwitch)
  defineOverride('Linking', Linking)
  defineOverride('Settings', {
    get: jest.fn(),
    set: jest.fn(),
    watchKeys: jest.fn(),
    clearWatch: jest.fn(),
  })

  return mockReactNative
})

// Expo SDK 58 / RN 0.88 (#2727): `expo-asset/build/Asset.fx` ставит кастомный source transformer
// для Image при импорте `expo`; под jest-preset RN 0.88 импорт resolveAssetSource там undefined и
// любой импорт `expo`/`expo-*` падал «reading 'setCustomSourceTransformer'». Побочный эффект нужен
// только dev-ассетам на устройстве — в тестах модуль пустой, `Asset` остаётся настоящим.
// Путь абсолютный: exports-карта expo-asset не отдаёт `build/*` как specifier, а внутренний
// импорт `./Asset.fx` из index.js резолвится в этот же файл.
jest.mock(require('path').join(__dirname, '..', 'node_modules', 'expo-asset', 'build', 'Asset.fx.js'), () => ({}))

jest.mock('react-native-worklets', () => {
  const identity = <T>(value: T): T => value
  const noop = () => undefined

  return {
    WorkletsModule: {},
    RuntimeKind: { RN: 'rn', UI: 'ui' },
    callMicrotasks: noop,
    createSerializable: identity,
    // worklets 0.13 / reanimated 4.7: makeMutable строит shared value через createShareable;
    // мок отдаёт объект с контрактом Mutable (value/get/set/modify/listeners), без UI-рантайма.
    createShareable: (_runtimeId: unknown, initial: unknown) => {
      const mutable: Record<string, unknown> = {
        value: initial,
        get: () => mutable.value,
        set: (next: unknown) => {
          mutable.value = typeof next === 'function' ? (next as any)(mutable.value) : next
        },
        modify: (modifier?: unknown) => {
          if (typeof modifier === 'function') mutable.value = (modifier as any)(mutable.value)
        },
        addListener: noop,
        removeListener: noop,
        _isReanimatedSharedValue: true,
      }
      return mutable
    },
    createSynchronizable: identity,
    createWorkletRuntime: jest.fn(),
    executeOnUIRuntimeSync: (fn: (() => unknown) | undefined) => fn?.(),
    getDynamicFeatureFlag: () => false,
    getRuntimeKind: () => 'rn',
    getStaticFeatureFlag: () => false,
    isSerializableRef: () => false,
    isSynchronizable: () => false,
    isWorkletFunction: () => false,
    makeShareable: identity,
    makeShareableCloneOnUIRecursive: identity,
    makeShareableCloneRecursive: identity,
    registerCustomSerializable: noop,
    runOnJS: (fn: (...args: unknown[]) => unknown) => fn,
    runOnRuntime: (_runtime: unknown, fn: (...args: unknown[]) => unknown) => fn,
    runOnUI: (fn: (...args: unknown[]) => unknown) => fn,
    runOnUIAsync: (fn: (...args: unknown[]) => unknown) => fn,
    runOnUISync: (fn: (...args: unknown[]) => unknown) => fn,
    scheduleOnRN: noop,
    scheduleOnRuntime: noop,
    scheduleOnUI: noop,
    serializableMappingCache: new Map(),
    setDynamicFeatureFlag: noop,
    shareableMappingCache: new Map(),
    unstable_eventLoopTask: noop,
  }
})

jest.mock('react-native-maps', () => {
  const React = require('react')
  const { View } = require('react-native')

  const MockMapView = ({ children, ...props }: any) =>
    React.createElement(View, { ...props, testID: props.testID ?? 'mock-map-view' }, children)

  const MockMarker = ({ children, ...props }: any) =>
    React.createElement(View, { ...props, testID: props.testID ?? 'mock-map-marker' }, children)

  const MockCallout = ({ children, ...props }: any) =>
    React.createElement(View, { ...props, testID: props.testID ?? 'mock-map-callout' }, children)

  return {
    __esModule: true,
    default: MockMapView,
    Marker: MockMarker,
    Callout: MockCallout,
    PROVIDER_GOOGLE: 'google',
  }
}, { virtual: true })

jest.mock('react-native-reanimated', () => {
  const Reanimated = require('react-native-reanimated/mock');
  Reanimated.default.call = () => {};
  return Reanimated;
});

declare global {
  namespace NodeJS {
    interface Global {
      __reanimatedWorkletInit?: jest.Mock
      window?: typeof window
      document?: typeof document
      navigator?: typeof navigator
    }
  }
}

if (!(global as any).__reanimatedWorkletInit) {
  (global as any).__reanimatedWorkletInit = jest.fn()
}

// Setup and teardown
beforeEach(() => {
  jest.clearAllMocks()
})

afterAll(() => {
  // Clean up global polyfills
  const globalAny = global as any
  if (globalAny.window) delete globalAny.window
  if (globalAny.document) delete globalAny.document
  if (globalAny.navigator) delete globalAny.navigator
  
  // Clear all mocks
  jest.restoreAllMocks()
})
