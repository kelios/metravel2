import { fireEvent, render } from '@testing-library/react-native'
import { Platform } from 'react-native'

import TravelRegisterCtaSection from '@/components/travel/details/sections/TravelRegisterCtaSection'
import { queueAnalyticsEvent } from '@/utils/analytics'
import { saveGuestFavoriteIntent } from '@/utils/guestFavoriteIntent'

const mockPush = jest.fn()
const mockToggle = jest.fn()
const mockHref = jest.fn()
jest.mock('@/hooks/useFavoriteToggle', () => ({
  useFavoriteToggle: () => ({ toggle: mockToggle, isFavorite: () => false, pending: false }),
}))
jest.mock('@/components/ui/LinkPressable', () => (props: { href: string, children: unknown }) => {
  mockHref(props.href)
  return props.children
})

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
}))

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    surface: '#fff',
    border: '#ccc',
    text: '#000',
    textSecondary: '#666',
    primary: '#ff7043',
  }),
}))

jest.mock('@/context/AuthContext', () => ({
  useAuth: jest.fn(),
}))

jest.mock('@/utils/analytics', () => ({
  queueAnalyticsEvent: jest.fn(),
}))

jest.mock('@/utils/guestFavoriteIntent', () => ({
  saveGuestFavoriteIntent: jest.fn(() => Promise.resolve()),
}))

const { useAuth } = jest.requireMock('@/context/AuthContext') as { useAuth: jest.Mock }

describe('TravelRegisterCtaSection', () => {
  beforeEach(() => {
    mockPush.mockReset()
    ;(queueAnalyticsEvent as jest.Mock).mockReset()
    ;(saveGuestFavoriteIntent as jest.Mock).mockClear()
  })

  it('renders CTA for a guest and navigates to registration with redirect and analytics on press', async () => {
    useAuth.mockReturnValue({ isAuthenticated: false })

    const { getByLabelText } = await render(
      <TravelRegisterCtaSection
        redirect="/travels/test-route"
        travelId={42}
        title="Тестовый маршрут"
        imageUrl="https://example.com/travel.jpg"
      />,
    )

    const button = getByLabelText('Сохранить маршрут')
    expect(button).toBeTruthy()

    await fireEvent.press(button)

    expect(queueAnalyticsEvent).toHaveBeenCalledWith('cta_register_click', {
      source: 'travel_article',
      intent: 'favorite',
      auth_state: 'guest',
    })
    expect(queueAnalyticsEvent).toHaveBeenCalledWith('favorite_intent_guest', {
      item_type: 'travel',
      item_id: '42',
      source: 'travel_article',
      url: '/travels/test-route',
      auth_state: 'guest',
    })
    expect(saveGuestFavoriteIntent).toHaveBeenCalledWith({
      id: '42',
      type: 'travel',
      title: 'Тестовый маршрут',
      imageUrl: 'https://example.com/travel.jpg',
      url: '/travels/test-route',
      source: 'travel_article',
    })
    const registration = new URL(mockPush.mock.calls[0][0], 'https://metravel.by')
    expect(registration.pathname).toBe('/registration')
    expect(Object.fromEntries(registration.searchParams)).toEqual({
      redirect: '/travels/test-route',
      intent: 'favorite',
      subject: 'Тестовый маршрут',
    })
  })

  it('preserves the current web return context without changing the saved route URL', async () => {
    const originalOS = Object.getOwnPropertyDescriptor(Platform, 'OS')!
    const originalPath = window.location.pathname + window.location.search + window.location.hash
    const canonical = '/travels/test-route'
    const returnTo = '/search?country=PL&category=walk'
    const articlePath = `${canonical}?returnTo=${encodeURIComponent(returnTo)}#expenses`

    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'web' })
    try {
      window.history.replaceState(null, '', articlePath)
      useAuth.mockReturnValue({ isAuthenticated: false })

      const { getByLabelText } = await render(
        <TravelRegisterCtaSection redirect={canonical} travelId={42} title="Тестовый маршрут" />,
      )
      await fireEvent.press(getByLabelText('Сохранить маршрут'))

      expect(mockPush).not.toHaveBeenCalled()
      expect(saveGuestFavoriteIntent).not.toHaveBeenCalled()
      expect(mockToggle).toHaveBeenCalledWith(expect.objectContaining({ id: 42, type: 'travel', url: canonical }))
      const login = new URL(mockHref.mock.calls.at(-1)![0], 'https://metravel.by')
      expect(login.pathname).toBe('/login')
      expect(login.searchParams.get('intent')).toBe('favorite')
      expect(login.searchParams.has('choose')).toBe(false)
      expect(login.searchParams.get('redirect')).toBe(articlePath)
    } finally {
      window.history.replaceState(null, '', originalPath)
      Object.defineProperty(Platform, 'OS', originalOS)
    }
  })

  it('renders nothing for an authenticated user', async () => {
    useAuth.mockReturnValue({ isAuthenticated: true })

    const { queryByLabelText } = await render(<TravelRegisterCtaSection />)

    expect(queryByLabelText('Сохранить маршрут')).toBeNull()
  })
})
