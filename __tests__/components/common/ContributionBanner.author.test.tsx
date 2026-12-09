import { act, fireEvent, render } from '@testing-library/react-native'
import { Link } from 'expo-router'

import ContributionBanner from '@/components/common/ContributionBanner'
import { i18n } from '@/i18n'
import { useAuthStore } from '@/stores/authStore'
import { queueAnalyticsEvent } from '@/utils/analytics'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  Link: jest.fn(({ children, href: _href, asChild: _asChild, ...props }) =>
    require('react').cloneElement(children, props)),
}))
jest.mock('@/stores/authStore', () => ({ useAuthStore: jest.fn() }))
jest.mock('@/utils/analytics', () => ({ queueAnalyticsEvent: jest.fn(), sendAnalyticsEvent: jest.fn() }))

const mockAuthStore = useAuthStore as unknown as jest.Mock
const mockQueue = queueAnalyticsEvent as jest.Mock

describe('author ContributionBanner variants', () => {
  beforeEach(async () => {
    jest.clearAllMocks()
    await i18n.changeLanguage('ru')
    mockAuthStore.mockImplementation((select) => select({ isAuthenticated: false, authReady: true }))
  })
  afterEach(async () => { await act(async () => { await i18n.changeLanguage('ru') }) })

  it.each([
    ['author-home', 'home'],
    ['author-catalog', 'travelsby'],
  ] as const)('links %s to the public landing and identifies the source once', async (variant, source) => {
    const screen = await render(<ContributionBanner variant={variant} />)
    expect((Link as unknown as jest.Mock).mock.calls.at(-1)?.[0].href).toBe('/become-author')
    expect(screen.queryByRole('button')).toBeNull()
    expect(mockQueue).not.toHaveBeenCalled()
    await fireEvent.press(screen.getByRole('link'))
    expect(mockQueue).toHaveBeenCalledTimes(1)
    expect(mockQueue).toHaveBeenCalledWith('content_create_cta_click', {
      content_type: 'route', source, auth_state: 'guest', intent: 'create-travel', action: 'learn_more', variant,
    })
    expect(mockPush).not.toHaveBeenCalled()
  })

  it.each(['places', 'search'] as const)('keeps the guest %s banner on its registration and login destinations', async variant => {
    const screen = await render(<ContributionBanner variant={variant} />)
    if (variant === 'places') expect(screen.getByText(/Нужен аккаунт.+одно место/)).toBeTruthy()
    await fireEvent.press(screen.getByRole('button', { name: 'Зарегистрироваться и добавить место' }))
    const registration = new URL(mockPush.mock.calls[0][0], 'https://metravel.by')
    expect(registration.pathname).toBe('/registration')
    expect(registration.searchParams.get('redirect')).toBe('/travel/new?mode=note')
    await fireEvent.press(screen.getByRole('button', { name: 'Добавить место на карту' }))
    const login = new URL(mockPush.mock.calls[1][0], 'https://metravel.by')
    expect(login.pathname).toBe('/login')
    expect(login.searchParams.get('redirect')).toBe('/travel/new?mode=note')
    expect(Link).not.toHaveBeenCalled()
  })

  it('keeps an existing authenticated banner on creation', async () => {
    mockAuthStore.mockImplementation((select) => select({ isAuthenticated: true }))
    const screen = await render(<ContributionBanner variant="about" />)
    await fireEvent.press(screen.getByRole('button', { name: 'Добавить место на карту' }))
    expect(mockPush).toHaveBeenCalledWith('/travel/new?mode=note')
  })

  it('updates the author invitation without remounting after a locale change', async () => {
    const screen = await render(<ContributionBanner variant="author-home" />)
    await act(async () => { await i18n.changeLanguage('pl') })
    expect(screen.getByText('Zostań autorem')).toBeTruthy()
    expect(screen.queryByText('Стать автором')).toBeNull()
  })

  it.each([
    ['author-home', 'home', 'create-travel'],
    ['search', 'contribution_banner_search', 'add-place'],
  ] as const)('reports the %s impression with the same source as its click (#2908)', async (variant, source, intent) => {
    const screen = await render(<ContributionBanner variant={variant} />)
    const root = screen.toJSON() as { props: { onLayout?: () => void } }
    await act(async () => { root.props.onLayout?.() })
    await act(async () => { root.props.onLayout?.() })
    expect(mockQueue).toHaveBeenCalledTimes(1)
    expect(mockQueue).toHaveBeenCalledWith('content_create_cta_impression', {
      content_type: 'route', source, auth_state: 'guest', intent,
    })
  })

  it('holds the impression until the session is restored (#2908)', async () => {
    mockAuthStore.mockImplementation((select) => select({ isAuthenticated: false, authReady: false }))
    const screen = await render(<ContributionBanner variant="search" />)
    const root = screen.toJSON() as { props: { onLayout?: () => void } }
    await act(async () => { root.props.onLayout?.() })
    expect(mockQueue).not.toHaveBeenCalled()
  })
})
