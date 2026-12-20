import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'

import ActivitySlotBody, { type ActivitySlotBodyVariant } from '@/components/games/slot/ActivitySlotBody'
import { slotTarget, type ActivitySlotPlacement, type SlotTargetType } from '@/components/games/slot/slotPlacement'

const mockApiGet = jest.fn()
jest.mock('@/api/client', () => ({ apiClient: { get: (...args: unknown[]) => mockApiGet(...args) } }))
const mockFetch = jest.fn()
jest.mock('@/utils/fetchWithTimeout', () => ({ fetchWithTimeout: (...args: unknown[]) => mockFetch(...args) }))
const mockAnalytics = jest.fn()
jest.mock('@/utils/analytics', () => ({
  queueAnalyticsEvent: (name: string, params: Record<string, unknown>) => mockAnalytics(name, params),
  sendAnalyticsEvent: (name: string, params: Record<string, unknown>) => mockAnalytics(name, params),
}))
jest.mock('@/components/games/GamesPdfButton', () => {
  const { Pressable, Text } = require('react-native')
  return function MockGamesPdfButton({ label, url, onDownloadStart }: { label: string; url: string; onDownloadStart?: () => void }) {
    return <Pressable testID={`pdf:${url}`} onPress={onDownloadStart}><Text>{label}</Text></Pressable>
  }
})
jest.mock('@/components/games/TravelRouteTasks', () => {
  const { Text } = require('react-native')
  return function MockTravelRouteTasks() {
    return <Text testID="route-tasks">tasks</Text>
  }
})
jest.mock('@/components/ui/BottomSheet', () => {
  const { View, Text } = require('react-native')
  return function MockBottomSheet({ visible, title, children }: { visible: boolean; title?: string; children: unknown }) {
    return visible ? <View testID="slot-sheet"><Text>{title}</Text>{children as never}</View> : null
  }
})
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
const coloring = {
  ...card, slug: 'raskraska-mir', kind: 'coloring', title: 'Мирский замок',
  print_url: 'https://metravel.by/travel-games-media/r1/mir-a4.pdf', cover_url: 'https://metravel.by/travel-games-media/r1/mir.webp', cover_origin: 'photo',
}
const PLACE = '7c9e6679-7425-40de-944b-e07fc1f90ae7'

const onUnavailable = jest.fn()
function renderBody(type: SlotTargetType, id: string, placement: ActivitySlotPlacement, variant: ActivitySlotBodyVariant) {
  const target = slotTarget(type, id)!
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <ActivitySlotBody target={target} placement={placement} variant={variant} pageLocale="ru" onUnavailable={onUnavailable} />
    </QueryClientProvider>,
  )
}
const slotEvents = (name: string) => mockAnalytics.mock.calls.filter(([event]) => event === name).map(([, params]) => params)

beforeEach(() => {
  mockApiGet.mockReset()
  mockFetch.mockReset()
  mockAnalytics.mockReset()
  onUnavailable.mockReset()
})

describe('the activities block outside the article (#4278, #4281)', () => {
  it('asks the catalog with the quest context and links games with the `slot` source', async () => {
    mockApiGet.mockResolvedValue({
      count: 2, quiet: false,
      results: [
        { ...card, slug: 'viktorina-minsk', title: 'Минск за 10 вопросов', match_level: 'city', match_target_id: '1' },
        { ...card, match_level: 'country', match_target_id: 'PL' },
      ],
    })
    await renderBody('quest', 'minsk-1', 'quest_page', 'panel')

    expect(await screen.findByText('Пока едете к старту')).toBeTruthy()
    expect(screen.getByTestId('activity-slot-quest_page')).toBeTruthy()
    expect(String(mockApiGet.mock.calls[0][0])).toContain('/games/activities/for/?quest=minsk-1&lang=ru')
    expect(String(mockApiGet.mock.calls[0][0])).not.toContain('universal')
    // Ссылка помечена источником блока: серверный счётчик видит `slot`, а финал игры не зовёт «к статье».
    expect(screen.getByLabelText(/Минск за 10 вопросов/).props.href).toBe('/games/viktorina-minsk?from=slot')
    await fireEvent.press(screen.getByLabelText(/Минск за 10 вопросов/), { preventDefault: jest.fn() })
    expect(slotEvents('game_slot_click')).toEqual([
      expect.objectContaining({
        placement: 'quest_page', context_type: 'quest', context_id: 'minsk-1',
        activity_id: 'viktorina-minsk', kind: 'quiz', position: 1,
      }),
    ])
  })

  it('keeps the generated cover disclosure alongside the route task instructions', async () => {
    mockApiGet.mockResolvedValue({
      count: 1, quiet: false,
      results: [{
        ...card, slug: 'minsk-stops', kind: 'route-tasks', title: 'Остановки Минска',
        match_level: 'quest', match_target_id: 'minsk-1',
        cover_url: 'https://metravel.by/travel-games-media/r1/minsk.webp', cover_origin: 'generated',
      }],
    })
    await renderBody('quest', 'minsk-1', 'quest_page', 'panel')
    expect(await screen.findByText('Открывайте остановки в любом порядке. Изображение создано ИИ')).toBeTruthy()
  })

  it('draws nothing for a quest whose context is empty (prod quest=minsk-1 today) and invents nothing', async () => {
    mockApiGet.mockResolvedValue({ count: 0, quiet: false, results: [] })
    const view = await renderBody('quest', 'minsk-1', 'quest_finale', 'panel')

    await waitFor(() => expect(onUnavailable).toHaveBeenCalledTimes(1))
    expect(view.toJSON()).toBeNull()
    expect(slotEvents('game_slot_impression')).toEqual([])
  })

  it('draws nothing when the backend marks the context quiet', async () => {
    mockApiGet.mockResolvedValue({ count: 1, quiet: true, results: [{ ...card, match_level: 'quest', match_target_id: 'minsk-1' }] })
    const view = await renderBody('quest', 'minsk-1', 'quest_page', 'panel')

    await waitFor(() => expect(onUnavailable).toHaveBeenCalledTimes(1))
    expect(view.toJSON()).toBeNull()
  })

  it('shows the city rail only with an own city activity: a country quiz alone gives no rail', async () => {
    mockApiGet.mockResolvedValue({ count: 1, quiet: false, results: [{ ...card, match_level: 'country', match_target_id: 'PL' }] })
    const view = await renderBody('city', '1', 'city_landing', 'rail')

    await waitFor(() => expect(onUnavailable).toHaveBeenCalledTimes(1))
    expect(view.toJSON()).toBeNull()
    expect(String(mockApiGet.mock.calls[0][0])).toContain('city=1')
  })

  it('draws the city rail as cards once the city has its own activity', async () => {
    mockApiGet.mockResolvedValue({
      count: 2, quiet: false,
      results: [
        { ...coloring, match_level: 'city', match_target_id: '1' },
        { ...card, match_level: 'country', match_target_id: 'PL' },
      ],
    })
    await renderBody('city', '1', 'city_landing', 'rail')

    expect(await screen.findByText('Ещё в этом городе: игры и раскраски')).toBeTruthy()
    expect(screen.getByTestId('activity-slot-card-raskraska-mir')).toBeTruthy()
    expect(screen.getByTestId('activity-slot-card-quiz-poland')).toBeTruthy()
  })

  it('gives a place only its own activities: a line that opens the sheet', async () => {
    mockApiGet.mockResolvedValue({
      count: 2, quiet: false,
      results: [
        { ...coloring, match_level: 'place', match_target_id: PLACE },
        { ...card, slug: 'viktorina-mir', title: 'Мир и Несвиж', match_level: 'point', match_target_id: '55' },
        { ...card, match_level: 'country', match_target_id: 'BY' },
      ],
    })
    await renderBody('place', PLACE, 'place_card', 'line')

    const line = await screen.findByTestId('activity-slot-line-place_card')
    // Точка, к которой привязано место, — это то же место на карте (бэкенд раскрывает place → point).
    expect(screen.getByText('В дорогу: раскраска и викторина')).toBeTruthy()
    expect(String(mockApiGet.mock.calls[0][0])).toContain(`place=${PLACE}`)
    expect(screen.queryByTestId('slot-sheet')).toBeNull()

    fireEvent.press(line)
    expect(await screen.findByTestId('slot-sheet')).toBeTruthy()
    expect(screen.getByText('Мирский замок')).toBeTruthy()
    expect(screen.getByText('Мир и Несвиж')).toBeTruthy()
    // Викторина страны у места не показывается: только само место и его точка.
    expect(screen.queryByText('Польша')).toBeNull()
  })

  it('draws no line for a place whose only activities belong to its country', async () => {
    mockApiGet.mockResolvedValue({ count: 1, quiet: false, results: [{ ...card, match_level: 'country', match_target_id: 'PL' }] })
    const view = await renderBody('place', PLACE, 'place_card', 'line')

    await waitFor(() => expect(onUnavailable).toHaveBeenCalledTimes(1))
    expect(view.toJSON()).toBeNull()
  })
})
