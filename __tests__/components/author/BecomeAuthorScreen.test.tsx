import type { ReactElement } from 'react'
import { act, fireEvent, render, within } from '@testing-library/react-native'
import { Platform, StyleSheet } from 'react-native'

import BecomeAuthorScreen from '@/components/author/BecomeAuthorScreen'
import { BECOME_AUTHOR_LAYOUT } from '@/components/author/becomeAuthorLayout'
import { i18n } from '@/i18n'
import { useAuthStore } from '@/stores/authStore'
import { queueAnalyticsEvent } from '@/utils/analytics'
import { buildBreakpointLayoutCss } from '@/utils/breakpointLayout'
import { buildCriticalCSS } from '@/utils/criticalCSSBuilder'

const mockPush = jest.fn()
let mockIsMobile = true
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  router: { push: (...args: unknown[]) => mockPush(...args) },
  Link: ({ children, href }: { children: ReactElement<{ href?: string }>; href: string }) =>
    jest.requireActual('react').cloneElement(children, { href }),
}))
jest.mock('@/hooks/useResponsive', () => ({
  ...jest.requireActual('@/hooks/useResponsive'),
  useResponsive: () => ({ isMobile: mockIsMobile }),
}))
jest.mock('@/stores/authStore', () => ({ useAuthStore: jest.fn() }))
jest.mock('@/utils/analytics', () => ({ queueAnalyticsEvent: jest.fn(), sendAnalyticsEvent: jest.fn() }))

const mockAuthStore = useAuthStore as unknown as jest.Mock
const mockQueue = queueAnalyticsEvent as jest.Mock
const label = 'Рассказать о поездке'

describe('BecomeAuthorScreen', () => {
  beforeEach(async () => {
    jest.clearAllMocks()
    mockIsMobile = true
    await i18n.changeLanguage('ru')
    mockAuthStore.mockImplementation((select) => select({ authReady: true, isAuthenticated: false }))
  })

  afterEach(async () => { await act(async () => { await i18n.changeLanguage('ru') }) })

  it('ships desktop geometry in critical CSS while preserving the same mobile and desktop nodes', async () => {
    const originalPlatform = Platform.OS
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
    try {
      const screen = await render(<BecomeAuthorScreen />)
      const cards = screen.getAllByTestId('author-benefit-card')
      const actions = screen.getAllByTestId('author-create-action')
      expect(cards).toHaveLength(4)
      for (const card of cards) {
        expect(card.props.dataSet).toEqual({ bpLayout: 'become-author-card' })
        expect(StyleSheet.flatten(card.props.style).flexBasis).toBe('100%')
      }
      for (const action of actions) {
        expect(action.props.dataSet).toEqual({ bpLayout: 'become-author-action' })
        expect(StyleSheet.flatten(action.props.style).alignItems).toBe('stretch')
      }
      const firstFrameCSS = buildBreakpointLayoutCss(BECOME_AUTHOR_LAYOUT)
      expect(buildCriticalCSS()).toContain(firstFrameCSS)
      expect(firstFrameCSS).toContain('@media (min-width:768px)')
      expect(firstFrameCSS).toContain('flex-basis:46% !important')
      expect(firstFrameCSS).toContain('align-items:flex-start !important')

      mockIsMobile = false
      await await screen.rerender(<BecomeAuthorScreen />)
      expect(screen.getAllByTestId('author-benefit-card')).toEqual(cards)
      for (const card of cards) expect(StyleSheet.flatten(card.props.style).flexBasis).toBe('46%')
      for (const action of actions) expect(StyleSheet.flatten(action.props.style).alignItems).toBe('flex-start')
    } finally {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform })
    }
  })

  it('explains four real author benefits without a contest or store promotion', async () => {
    const screen = await render(<BecomeAuthorScreen />)
    for (const title of ['Ваши поездки на карте', 'PDF-книга о путешествии', 'Значки и ранги', 'Читатели и подписчики']) {
      expect(screen.getByText(title)).toBeTruthy()
    }
    expect(screen.queryByText(/конкурс|приз|App Store|Google Play/i)).toBeNull()
    expect(screen.getAllByRole('button', { name: label })).toHaveLength(2)
    expect(mockQueue).not.toHaveBeenCalled()
  })

  it('takes a guest through registration with a safe creation return and records the intent once', async () => {
    const screen = await render(<BecomeAuthorScreen />)
    await fireEvent.press(screen.getAllByRole('button', { name: label })[0])
    const url = new URL(mockPush.mock.calls[0][0], 'https://metravel.by')
    expect(url.pathname).toBe('/registration')
    expect(url.searchParams.get('redirect')).toBe('/travel/new')
    expect(url.searchParams.get('intent')).toBe('create-travel')
    expect(mockQueue.mock.calls.filter(([event]) => event === 'content_create_cta_click')).toEqual([
      ['content_create_cta_click', { content_type: 'route', source: 'become_author_page', auth_state: 'guest', intent: 'create-travel', action: 'register', mode: 'full' }],
    ])
    expect(mockQueue).toHaveBeenCalledWith('cta_register_click', {
      source: 'become_author_page', auth_state: 'guest', intent: 'create-travel',
    })
  })

  it('offers Polish web guests direct sign-in beside both unchanged registration actions', async () => {
    const originalPlatform = Platform.OS
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
    window.localStorage.removeItem('metravel:has-signed-in')
    try {
      await i18n.changeLanguage('pl')
      const screen = await render(<BecomeAuthorScreen />)
      const sections = screen.getAllByTestId('author-create-action')
      expect(sections).toHaveLength(2)
      for (const section of sections) {
        const scope = within(section)
        const signIn = scope.getByRole('link', { name: 'Zaloguj się' })
        const url = new URL(signIn.props.href, 'https://metravel.by')
        expect(url.pathname).toBe('/login')
        expect(url.searchParams.get('redirect')).toBe('/travel/new')
        expect(url.searchParams.get('intent')).toBe('create-travel')
        await fireEvent.press(signIn, { preventDefault: jest.fn() })
        expect(mockPush).toHaveBeenLastCalledWith(`/login${url.search}`)
        await fireEvent.press(scope.getByRole('button', { name: 'Opowiedz o podróży' }))
        expect(mockPush).toHaveBeenLastCalledWith(`/registration${url.search}`)
      }

      mockAuthStore.mockImplementation((select) => select({ authReady: true, isAuthenticated: true }))
      await screen.rerender(<BecomeAuthorScreen />)
      expect(screen.queryAllByRole('link', { name: 'Zaloguj się' })).toHaveLength(0)
    } finally {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform })
    }
  })

  it('takes a signed-in author directly to creation from the lower CTA', async () => {
    mockAuthStore.mockImplementation((select) => select({ authReady: true, isAuthenticated: true }))
    const screen = await render(<BecomeAuthorScreen />)
    await fireEvent.press(screen.getAllByRole('button', { name: label })[1])
    expect(mockPush).toHaveBeenCalledWith('/travel/new')
    expect(mockQueue).toHaveBeenCalledTimes(1)
    expect(mockQueue).toHaveBeenCalledWith('content_create_cta_click', {
      content_type: 'route', source: 'become_author_page', auth_state: 'authenticated', intent: 'create-travel', action: 'create', mode: 'full',
    })
  })

  // #2910: гость не видит серую кнопку «нужен аккаунт» на время чтения сессии.
  it('keeps the guest CTA active before auth restoration and opens registration right away', async () => {
    const originalPlatform = Platform.OS
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
    window.localStorage.removeItem('metravel:has-signed-in')
    mockAuthStore.mockImplementation((select) => select({ authReady: false, isAuthenticated: false }))
    try {
      const screen = await render(<BecomeAuthorScreen />)
      const [button] = screen.getAllByRole('button', { name: label })
      expect(screen.getAllByRole('link', { name: 'Войти' })).toHaveLength(2)
      expect(button.props.accessibilityState).toEqual(expect.objectContaining({ disabled: false, busy: false }))
      await fireEvent.press(button)
      const url = new URL(mockPush.mock.calls[0][0], 'https://metravel.by')
      expect(url.pathname).toBe('/registration')
      expect(url.searchParams.get('redirect')).toBe('/travel/new')
      expect(url.searchParams.get('intent')).toBe('create-travel')
    } finally {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform })
    }
  })

  it('hides sign-in during a possible web session restore, then shows it for a settled guest', async () => {
    const originalPlatform = Platform.OS
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
    window.localStorage.setItem('metravel:has-signed-in', '1')
    mockAuthStore.mockImplementation((select) => select({ authReady: false, isAuthenticated: false }))
    try {
      const screen = await render(<BecomeAuthorScreen />)
      expect(screen.queryAllByRole('link', { name: 'Войти' })).toHaveLength(0)
      await fireEvent.press(screen.getAllByRole('button', { name: label })[0])
      expect(mockPush).not.toHaveBeenCalled()

      mockAuthStore.mockImplementation((select) => select({ authReady: true, isAuthenticated: false }))
      await screen.rerender(<BecomeAuthorScreen />)
      expect(screen.getAllByRole('link', { name: 'Войти' })).toHaveLength(2)
    } finally {
      window.localStorage.removeItem('metravel:has-signed-in')
      Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform })
    }
  })

  it('lets a possibly signed-in device wait for auth restoration and then go straight to creation', async () => {
    mockAuthStore.mockImplementation((select) => select({ authReady: false, isAuthenticated: false }))
    const screen = await render(<BecomeAuthorScreen />)
    await fireEvent.press(screen.getAllByRole('button', { name: label })[0])
    expect(mockPush).not.toHaveBeenCalled()
    expect(mockQueue).not.toHaveBeenCalled()
    expect(screen.getAllByRole('button', { name: label })[0].props.accessibilityState).toEqual(
      expect.objectContaining({ busy: true }),
    )

    mockAuthStore.mockImplementation((select) => select({ authReady: true, isAuthenticated: true }))
    await screen.rerender(<BecomeAuthorScreen />)
    expect(mockPush).toHaveBeenCalledTimes(1)
    expect(mockPush).toHaveBeenCalledWith('/travel/new')
    expect(mockQueue).toHaveBeenCalledWith('content_create_cta_click', expect.objectContaining({ auth_state: 'authenticated', action: 'create' }))
  })

  it('updates the page and action when the language changes', async () => {
    const screen = await render(<BecomeAuthorScreen />)
    await act(async () => { await i18n.changeLanguage('en') })
    expect(screen.getByText('Your trips on the map')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Share a trip' })).toHaveLength(2)
    expect(screen.queryByText('Ваши поездки на карте')).toBeNull()
  })
})
