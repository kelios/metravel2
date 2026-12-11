import { render, fireEvent } from '@testing-library/react-native'
import Footer from '@/components/layout/Footer'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { SITE_OWNER_LEGAL_NAME } from '@/constants/legal'
import { LocaleProvider } from '@/i18n/LocaleProvider'

// Jest Expo prefers .native; these web ownership cases need the actual shared
// Footer used by RootWebDeferredChrome in the browser.
jest.mock('@/components/layout/Footer', () => jest.requireActual('@/components/layout/Footer.tsx'))

// Док читает роль для ролевых пунктов листа «Ещё» (#2152).
jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ isSuperuser: false, logout: jest.fn() }),
}))

// #3489: первый (до гидратации) кадр подвала — переключаемо в отдельном тесте.
let mockHydrationReady: boolean | null = null
jest.mock('@/hooks/useHydrationReady', () => {
  const actual = jest.requireActual('@/hooks/useHydrationReady')
  return {
    ...actual,
    useHydrationReady: (options?: unknown) => mockHydrationReady ?? actual.useHydrationReady(options),
  }
})

jest.mock('@/hooks/useResponsive', () => ({
  useResponsive: () =>
    (global as any).__mockResponsive ?? {
      width: 390,
      height: 844,
      isSmallPhone: false,
      isPhone: true,
      isLargePhone: false,
      isTablet: false,
      isLargeTablet: false,
      isDesktop: false,
      isMobile: true,
      isPortrait: true,
      isLandscape: false,
      orientation: 'portrait',
      breakpoints: {},
      isAtLeast: () => false,
      isAtMost: () => true,
      isBetween: () => false,
    },
}))

// Mock Linking
const mockOpenURL = jest.fn(() => Promise.resolve())
jest.mock('react-native/Libraries/Linking/Linking', () => ({
  openURL: mockOpenURL,
  canOpenURL: jest.fn(() => Promise.resolve(true)),
}))

describe('Footer', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    ;(global as any).__mockResponsive = undefined
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('renders mobile dock correctly', async () => {
    const { getByTestId } = await render(<Footer />)
    expect(getByTestId('footer-item-home')).toBeTruthy()
    expect(getByTestId('footer-item-map')).toBeTruthy()
    expect(getByTestId('footer-item-quests')).toBeTruthy()
    expect(getByTestId('footer-item-favorites')).toBeTruthy()
    expect(getByTestId('footer-item-more')).toBeTruthy()
  })

  it('renders the mobile dock on small-phone web widths below 360px', async () => {
    const { Platform } = require('react-native')
    const prevOS = Platform.OS
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: 'web',
    })

    try {
      ;(global as any).__mockResponsive = {
        width: 320,
        height: 568,
        isSmallPhone: true,
        isPhone: false,
        isLargePhone: false,
        isTablet: false,
        isLargeTablet: false,
        isDesktop: false,
        isLargeDesktop: false,
        isMobile: true,
        isPortrait: true,
        isLandscape: false,
        orientation: 'portrait',
        breakpoints: {},
        isAtLeast: () => false,
        isAtMost: () => true,
        isBetween: () => false,
      }

      const { getByTestId, queryByTestId } = await render(<Footer />)
      expect(getByTestId('footer-item-home')).toBeTruthy()
      expect(getByTestId('footer-item-map')).toBeTruthy()
      expect(getByTestId('footer-item-quests')).toBeTruthy()
      expect(getByTestId('footer-item-favorites')).toBeTruthy()
      expect(getByTestId('footer-item-more')).toBeTruthy()
      expect(queryByTestId('footer-item-community-rules')).toBeNull()
    } finally {
      Object.defineProperty(Platform, 'OS', {
        configurable: true,
        value: prevOS,
      })
    }
  })

  it('calls onDockHeight callback', async () => {
    const onDockHeight = jest.fn()
    const { getByTestId } = await render(<Footer onDockHeight={onDockHeight} />)

    await fireEvent(getByTestId('footer-dock-measure'), 'layout', {
      nativeEvent: { layout: { height: 56 } },
    })

    expect(onDockHeight).toHaveBeenCalledWith(56)
  })

  it('renders the compact dock on tablet-width web screens', async () => {
    const { Platform } = require('react-native')
    const prevOS = Platform.OS
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: 'web',
    })

    try {
      ;(global as any).__mockResponsive = {
        width: 1024,
        height: 768,
        isSmallPhone: false,
        isPhone: false,
        isLargePhone: false,
        isTablet: false,
        isLargeTablet: true,
        isDesktop: false,
        isLargeDesktop: false,
        isMobile: false,
        isPortrait: false,
        isLandscape: true,
        orientation: 'landscape',
        breakpoints: {},
        isAtLeast: () => false,
        isAtMost: () => true,
        isBetween: () => false,
      }

      const { getByTestId, queryByTestId } = await render(<Footer />)
      expect(getByTestId('footer-dock-wrapper')).toBeTruthy()
      expect(queryByTestId('footer-desktop')).toBeNull()
    } finally {
      Object.defineProperty(Platform, 'OS', {
        configurable: true,
        value: prevOS,
      })
    }
  })

  it.each([960, 1024, 1279])('keeps site navigation and language reachable through More at compact quest width %d', async width => {
    const { Platform } = require('react-native')
    const previousOS = Platform.OS
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
    ;(global as any).__mockResponsive = { width, height: 640, isDesktop: false, isMobile: false }
    try {
      const view = await render(<LocaleProvider><Footer /></LocaleProvider>)
      expect(await view.findByTestId('footer-item-map')).toBeTruthy()
      expect(view.getByTestId('footer-item-quests')).toBeTruthy()
      await fireEvent.press(view.getByTestId('footer-item-more'))
      await fireEvent.press(view.getByTestId('footer-more-item-language'))
      for (const locale of ['ru', 'be', 'uk', 'pl', 'en']) {
        expect(view.getByTestId(`more-language-option-${locale}`)).toBeTruthy()
      }
    } finally {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: previousOS })
    }
  })

  it('renders desktop footer groups', async () => {
    const { Platform } = require('react-native')
    const prevOS = Platform.OS
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: 'web',
    })

    try {
      ;(global as any).__mockResponsive = {
        width: Math.max(1400, DESIGN_TOKENS.breakpoints.mobile + 100),
        height: 800,
        isSmallPhone: false,
        isPhone: false,
        isLargePhone: false,
        isTablet: false,
        isLargeTablet: false,
        isDesktop: true,
        isMobile: false,
        isPortrait: false,
        isLandscape: true,
        orientation: 'landscape',
        breakpoints: {},
        isAtLeast: () => true,
        isAtMost: () => false,
        isBetween: () => false,
      }

      const FooterDesktop = require('@/components/layout/FooterDesktop').default
      const { getByTestId, getByText, getAllByRole } = await render(<FooterDesktop />)
      expect(getByTestId('footer-item-about')).toBeTruthy()
      expect(getAllByRole('link', { name: 'Контакты' })).toHaveLength(1)
      // #1999: Meta Business Verification сверяет имя владельца с текстом сайта —
      // строка копирайта несёт его на каждой desktop-странице.
      expect(getByText(new RegExp(`© MeTravel 2020–${new Date().getFullYear()} · ${SITE_OWNER_LEGAL_NAME}$`))).toBeTruthy()
      // Год есть уже в первом рендере (его читает краулер до гидратации).
      mockHydrationReady = false
      const preHydration = await render(<FooterDesktop />)
      expect(preHydration.getByText(new RegExp(`© MeTravel 2020–${new Date().getFullYear()} · ${SITE_OWNER_LEGAL_NAME}$`))).toBeTruthy()
      preHydration.unmount()
      mockHydrationReady = null
      expect(getByTestId('footer-item-privacy')).toBeTruthy()
      expect(getByTestId('footer-item-cookies')).toBeTruthy()
      expect(getByTestId('footer-item-fb')).toBeTruthy()
      expect(getByTestId('footer-item-tt')).toBeTruthy()
      expect(getByTestId('footer-item-ig')).toBeTruthy()
      expect(getByTestId('footer-item-yt')).toBeTruthy()
    } finally {
      Object.defineProperty(Platform, 'OS', {
        configurable: true,
        value: prevOS,
      })
    }
  })

  it.each([false, true])('leaves visible web footer ownership to the root (desktop=%s)', async isDesktop => {
    const { Platform } = require('react-native')
    const prevOS = Platform.OS
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
    ;(global as any).__mockResponsive = { isDesktop }
    try {
      const { queryByTestId } = await render(<Footer webDockManagedByRoot />)
      expect(queryByTestId('footer-desktop')).toBeNull()
      expect(queryByTestId('footer-dock-wrapper')).toBeNull()
    } finally {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: prevOS })
    }
  })
})
