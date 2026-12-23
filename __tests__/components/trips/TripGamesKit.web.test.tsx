import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'

import type { PlannedTrip } from '@/api/plannedTrips'
import TripGamesKit from '@/components/trips/planning/TripGamesKit.web'
import { useTripGamesKitStore } from '@/stores/tripGamesKitStore'

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'))
const mockApiGet = jest.fn()
jest.mock('@/api/client', () => ({ apiClient: { get: (...args: unknown[]) => mockApiGet(...args) } }))
jest.mock('@/utils/fetchWithTimeout', () => ({ fetchWithTimeout: jest.fn() }))
jest.mock('@/utils/analytics', () => ({ queueAnalyticsEvent: jest.fn(), sendAnalyticsEvent: jest.fn() }))
jest.mock('@/components/games/GamesPdfButton', () => {
  const { Text } = require('react-native')
  return function MockGamesPdfButton({ label }: { label: string }) {
    return <Text>{label}</Text>
  }
})
const mockAuth = { authReady: true, isAuthenticated: true, userId: '1' }
jest.mock('@/stores/authStore', () => ({ useAuthStore: Object.assign((select: (state: typeof mockAuth) => unknown) => select(mockAuth), { getState: () => mockAuth, subscribe: () => () => {} }), getAuthSessionGeneration: () => 1 }))
const mockGear = { data: [] as { title: string }[] }
const mockAdd = jest.fn()
jest.mock('@/hooks/useTripGearApi', () => ({
  useTripGear: () => mockGear,
  useAddTripGearItem: () => ({ mutate: mockAdd, isPending: false }),
}))
jest.mock('expo-router', () => {
  const mockReact = require('react')
  return {
    router: { push: jest.fn() },
    Link: ({ href, asChild, children, ...props }: any) => (asChild
      ? mockReact.cloneElement(mockReact.Children.only(children), { ...props, href })
      : mockReact.createElement('a', { ...props, href }, children)),
  }
})

const card = {
  slug: 'quiz-poland', legacy_id: '', kind: 'quiz', engine: '', edition: 1,
  title: 'Польша', summary: '', content_locale: 'ru', source_locale: 'ru', available_locales: ['ru'],
  language_neutral: false, audience: [], age_min: null, age_max: null, players_min: 1, players_max: null,
  situations: [], minutes_min: null, minutes_max: null, works_offline: false, plays_aloud: false, quiet_mode: false,
  cover_url: null, cover_origin: '', print_url: null, print_locale: null, country_codes: ['PL'],
}
const sheet = { ...card, slug: 'raskraska-mir', kind: 'coloring', title: 'Мирский замок', print_url: 'https://metravel.by/travel-games-media/r1/mir-a4.pdf', print_locale: 'ru' }
const deck = { ...card, slug: 'deck-road', kind: 'deck', title: 'Игры в машине', audience: ['kids'], age_min: 6, age_max: 12 }
const trip = { id: 77, isOwner: true, organizer: { id: 1, name: 'Synthetic', avatarUrl: null } } as unknown as PlannedTrip

const renderKit = (value: PlannedTrip = trip) => render(
  <QueryClientProvider client={new QueryClient()}><TripGamesKit trip={value} /></QueryClientProvider>,
)

beforeEach(() => {
  mockApiGet.mockReset()
  mockAdd.mockReset()
  mockGear.data = []
  useTripGamesKitStore.setState({ byTrip: {} })
})

describe('the road trip kit in the planner (#4282)', () => {
  it('reads the private trip context with sets for any road and totals the kit', async () => {
    mockApiGet.mockResolvedValue({
      count: 2, quiet: false,
      results: [{ ...sheet, match_level: 'point', match_target_id: '5' }, { ...deck, match_level: 'universal', match_target_id: '' }],
    })
    await renderKit()

    expect(await screen.findByText('Набор в дорогу')).toBeTruthy()
    const [path, , options] = mockApiGet.mock.calls[0]
    expect(String(path)).toContain('/games/activities/for/?trip=77&lang=ru&universal=1')
    // Поездка приватная: запрос идёт с сессией.
    expect(options).toEqual(expect.objectContaining({ skipAuth: false }))
    expect(screen.getByTestId('trip-games-kit-route')).toBeTruthy()
    expect(screen.getByTestId('trip-games-kit-universal')).toBeTruthy()
    expect(screen.getByTestId('trip-games-kit-totals').props.children).toBe('2 занятия · 1 лист')
    expect(screen.queryByTestId('trip-games-kit-no-route')).toBeNull()
  })

  it('removes an item from the totals and brings it back', async () => {
    mockApiGet.mockResolvedValue({
      count: 2, quiet: false,
      results: [{ ...sheet, match_level: 'travel', match_target_id: '5' }, { ...deck, match_level: 'universal', match_target_id: '' }],
    })
    await renderKit()

    await fireEvent.press(await screen.findByTestId('trip-games-kit-toggle-raskraska-mir'))
    expect(screen.getByTestId('trip-games-kit-totals').props.children).toBe('1 занятие · 0 листов')
    expect(screen.getByLabelText('Вернуть в набор: Мирский замок')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('trip-games-kit-toggle-raskraska-mir'))
    expect(screen.getByTestId('trip-games-kit-totals').props.children).toBe('2 занятия · 1 лист')
  })

  it('filters by who is going', async () => {
    mockApiGet.mockResolvedValue({
      count: 2, quiet: false,
      results: [
        { ...sheet, match_level: 'travel', match_target_id: '5' },
        { ...card, slug: 'couple-quiz', title: 'Для двоих', audience: ['couple'], match_level: 'universal', match_target_id: '' },
      ],
    })
    await renderKit()

    await fireEvent.press(await screen.findByTestId('trip-games-kit-company-kids'))
    expect(screen.queryByText('Для двоих')).toBeNull()
    expect(screen.getByText('Мирский замок')).toBeTruthy()
    expect(useTripGamesKitStore.getState().byTrip['77'].company).toBe('kids')
  })

  it('says the route has nothing of its own and keeps only games for any road', async () => {
    mockApiGet.mockResolvedValue({
      count: 2, quiet: false,
      results: [{ ...card, match_level: 'country', match_target_id: 'PL' }, { ...deck, match_level: 'universal', match_target_id: '' }],
    })
    await renderKit()

    expect(await screen.findByTestId('trip-games-kit-no-route')).toBeTruthy()
    expect(screen.queryByTestId('trip-games-kit-route')).toBeNull()
    expect(screen.queryByText('Польша')).toBeNull()
    expect(screen.getByText('Игры в машине')).toBeTruthy()
  })

  it('shows «unavailable» with the catalog link when the catalog has nothing for the trip', async () => {
    mockApiGet.mockResolvedValue({ count: 0, quiet: false, results: [] })
    await renderKit()

    expect(await screen.findByTestId('trip-games-kit-unavailable')).toBeTruthy()
    expect(screen.getByTestId('trip-games-kit-catalog').props.href).toBe('/games')
  })

  it('shows «unavailable», not an empty kit, when only a country quiz came and no set for any road', async () => {
    mockApiGet.mockResolvedValue({ count: 1, quiet: false, results: [{ ...card, match_level: 'country', match_target_id: 'PL' }] })
    await renderKit()

    expect(await screen.findByTestId('trip-games-kit-unavailable')).toBeTruthy()
    expect(screen.queryByTestId('trip-games-kit-nothing-fits')).toBeNull()
  })

  it('draws no kit at all for a quiet trip context, not «unavailable»', async () => {
    mockApiGet.mockResolvedValue({ count: 1, quiet: true, results: [{ ...sheet, match_level: 'point', match_target_id: '5' }] })
    const client = new QueryClient()
    const view = await render(<QueryClientProvider client={client}><TripGamesKit trip={trip} /></QueryClientProvider>)

    // Ответ получен и разобран — пустота не «ещё грузится».
    await waitFor(() => expect(client.getQueryCache().find({ predicate: () => true })?.state.status).toBe('success'))
    expect(view.toJSON()).toBeNull()
    expect(screen.queryByTestId('trip-games-kit-unavailable')).toBeNull()
  })

  it('shows «unavailable» when the catalog cannot be read', async () => {
    mockApiGet.mockRejectedValue(new Error('offline'))
    await renderKit()

    expect(await screen.findByTestId('trip-games-kit-unavailable', {}, { timeout: 4000 })).toBeTruthy()
  })

  it('adds the printing item to the gear checklist only for the owner and only once', async () => {
    mockApiGet.mockResolvedValue({ count: 1, quiet: false, results: [{ ...sheet, match_level: 'point', match_target_id: '5' }] })
    const view = await renderKit()

    await fireEvent.press(await screen.findByTestId('trip-games-kit-add-checklist'))
    expect(mockAdd).toHaveBeenCalledWith(
      { tripId: 77, title: 'Распечатать раскраски, взять карандаши', category: 'other', scope: expect.objectContaining({ owner: '1', cacheKey: expect.any(String) }) }, expect.any(Object),
    )

    mockGear.data = [{ title: 'Распечатать раскраски, взять карандаши' }]
    await view.rerender(<QueryClientProvider client={new QueryClient()}><TripGamesKit trip={{ ...trip }} /></QueryClientProvider>)
    await waitFor(() => expect(screen.getByTestId('trip-games-kit-checklist-added')).toBeTruthy())
    expect(screen.queryByTestId('trip-games-kit-add-checklist')).toBeNull()
  })

  it('suggests only actual printable game materials when no coloring sheet is included', async () => {
    const printableDeck = { ...deck, print_url: sheet.print_url, print_locale: 'ru' }
    mockApiGet.mockResolvedValue({
      count: 1, quiet: false, results: [{ ...printableDeck, match_level: 'universal', match_target_id: '' }],
    })
    await renderKit()
    const action = await screen.findByTestId('trip-games-kit-add-checklist')
    expect(screen.queryByText(/Распечатать раскраски, взять карандаши/)).toBeNull()
    await fireEvent.press(action)
    await fireEvent.press(action)
    expect(mockAdd).toHaveBeenCalledTimes(1)
    expect(mockAdd).toHaveBeenCalledWith(
      { tripId: 77, title: 'Распечатать материалы дорожных игр', category: 'other', scope: expect.objectContaining({ owner: '1', cacheKey: expect.any(String) }) },
      expect.any(Object),
    )
  })

  it('gives a participant no checklist button', async () => {
    mockApiGet.mockResolvedValue({ count: 1, quiet: false, results: [{ ...sheet, match_level: 'point', match_target_id: '5' }] })
    await renderKit({ ...trip, isOwner: false } as PlannedTrip)

    expect(await screen.findByText('Мирский замок')).toBeTruthy()
    expect(screen.queryByTestId('trip-games-kit-add-checklist')).toBeNull()
  })
})
