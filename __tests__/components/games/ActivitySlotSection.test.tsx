import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'

import ActivitySlotSection from '@/components/games/slot/ActivitySlotSection'
import { articleSlotSource } from '@/components/games/slot/articleSlotSource'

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
  return function MockTravelRouteTasks({ travelId, note }: { travelId: number; note?: boolean }) {
    return <Text testID="route-tasks" accessibilityHint={`note:${String(note)}`}>{`tasks:${travelId}`}</Text>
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

const revision = 'route-tasks-01-ac2549851e0c'
const root = `/travel-games-media/${revision}`
const manifest = {
  schemaVersion: 1, revision, coloringIndexUrl: `${root}/coloring-index.json`,
  collections: [{ id: 'belarus-poland-01', title: 'Раскраска в дорогу', pdfUrl: `${root}/book.pdf`, sheetCount: 9 }],
  decks: [{ id: 'kids', dataUrl: `${root}/kids.json`, pdfUrl: `${root}/kids.pdf` }],
  quizzes: [{ id: 'belarus', dataUrl: `${root}/belarus.json` }],
  routeTasks: [{
    id: 'nesvizh-mir-observations', travelId: 201, travelSlug: 'nesvizh-i-mir', title: 'Несвиж и Мир',
    locale: 'ru', dataUrl: `${root}/route-nesvizh-mir.json`,
  }],
}
const sheets = {
  schemaVersion: 1,
  sheets: [
    { id: 'nesvizh', travelId: 201, placeTitle: 'Несвижский замок', previewUrl: `${root}/nesvizh.webp`, pdfUrl: `${root}/nesvizh-a4.pdf` },
    { id: 'lida', travelId: 200, placeTitle: 'Лидский замок', previewUrl: `${root}/lida.webp`, pdfUrl: `${root}/lida-a4.pdf` },
  ],
}
const card = {
  slug: 'quiz-belarus', legacy_id: 'belarus', kind: 'quiz', engine: '', edition: 3,
  title: 'Беларусь', summary: '', content_locale: 'ru', source_locale: 'ru', available_locales: ['ru'],
  language_neutral: false, audience: [], age_min: null, age_max: null, players_min: 1, players_max: null,
  situations: [], minutes_min: null, minutes_max: null, works_offline: false, plays_aloud: false, quiet_mode: false,
  cover_url: null, cover_origin: '', print_url: null, print_locale: null, country_codes: ['BY'],
}
const json = (body: unknown) => ({ ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }), json: async () => body })
const firstRelease = () => mockFetch.mockImplementation(async (path: string) => {
  if (path.endsWith('/manifest.json')) return json(manifest)
  if (new URL(path).pathname === manifest.coloringIndexUrl) return json(sheets)
  throw new Error(`no file ${path}`)
})

const onUnavailable = jest.fn()
const questPress = jest.fn()
const quest = { label: 'Несвиж', note: 'Квесты: 2', href: '/quests/nesvizh', onPress: questPress }

function renderSection(travel: { id: number; activities_count?: number }, withQuest = false) {
  const client = new QueryClient()
  return render(
    <QueryClientProvider client={client}>
      <ActivitySlotSection
        context={{ kind: 'travel', source: articleSlotSource(travel)!, points: [], pageLocale: 'ru' }}
        quest={withQuest ? quest : null}
        reserve={null}
        onUnavailable={onUnavailable}
      />
    </QueryClientProvider>,
  )
}
const slotEvents = (name: string) => mockAnalytics.mock.calls.filter(([event]) => event === name).map(([, params]) => params)

beforeEach(() => {
  mockApiGet.mockReset()
  mockFetch.mockReset()
  mockAnalytics.mockReset()
  onUnavailable.mockReset()
  questPress.mockReset()
})

describe('the «В дорогу» block of an article (#4275)', () => {
  it('shows the coloring sheet, the city quest and the route tasks of a first-release article without asking the catalog', async () => {
    firstRelease()
    await renderSection({ id: 201, activities_count: 0 }, true)

    expect(await screen.findByText('Несвижский замок')).toBeTruthy()
    expect(screen.getByText('Задания по маршруту')).toBeTruthy()
    expect(screen.getByTestId('travel-in-trip-quest').props.href).toBe('/quests/nesvizh')
    expect(screen.getByText('Раскраска, задания по маршруту и квест')).toBeTruthy()
    // Лист чужой статьи и книжка без привязки в блок не попадают.
    expect(screen.queryByText('Лидский замок')).toBeNull()
    expect(screen.queryByText('Раскраска в дорогу')).toBeNull()
    expect(mockApiGet).not.toHaveBeenCalled()
    expect(mockFetch).toHaveBeenCalledTimes(2)
  })

  it('marks a generated preview of a sheet in its line of conditions', async () => {
    firstRelease()
    await renderSection({ id: 201 })

    expect(await screen.findByText('Раскраска · А4 · изображение создано ИИ')).toBeTruthy()
  })

  it('opens the route tasks inside the block only on request', async () => {
    firstRelease()
    await renderSection({ id: 201 })

    const toggle = await screen.findByTestId('travel-in-trip-tasks-toggle')
    expect(screen.queryByTestId('route-tasks')).toBeNull()
    await fireEvent.press(toggle)
    expect(screen.getByTestId('route-tasks').props.children).toBe('tasks:201')
    // Подсказку про порядок остановок строка уже показывает подписью: над списком её нет.
    expect(screen.getByTestId('route-tasks').props.accessibilityHint).toBe('note:false')
    expect(slotEvents('game_slot_click')).toEqual([expect.objectContaining({
      placement: 'article_bottom', context_type: 'travel', context_id: '201',
      activity_id: 'nesvizh-mir-observations', kind: 'route-tasks', position: 2,
    })])
    await fireEvent.press(screen.getByTestId('travel-in-trip-tasks-toggle'))
    expect(screen.queryByTestId('route-tasks')).toBeNull()
    // Сворачивание — не переход: второе нажатие события не даёт.
    expect(slotEvents('game_slot_click')).toHaveLength(1)
  })

  it('reports a started download and a quest click with the position of the element', async () => {
    firstRelease()
    await renderSection({ id: 201 }, true)

    await fireEvent.press(await screen.findByTestId(`pdf:${root}/nesvizh-a4.pdf`))
    await fireEvent.press(screen.getByTestId('travel-in-trip-quest'), { preventDefault: jest.fn() })
    await fireEvent.press(screen.getByTestId('travel-in-trip-catalog'), { preventDefault: jest.fn() })

    expect(slotEvents('game_slot_click').map(({ activity_id, kind, position, kinds, activities_count }) =>
      ({ activity_id, kind, position, kinds, activities_count }))).toEqual([
      { activity_id: 'raskraska-nesvizh', kind: 'coloring', position: 1, kinds: 'coloring,route-tasks,quest', activities_count: 3 },
      { activity_id: '', kind: 'quest', position: 3, kinds: 'coloring,route-tasks,quest', activities_count: 3 },
      { activity_id: '', kind: 'catalog', position: 4, kinds: 'coloring,route-tasks,quest', activities_count: 3 },
    ])
    expect(questPress).toHaveBeenCalledTimes(1)
  })

  it('reads catalog activities of an article outside the first release and leaves the manifest alone', async () => {
    mockApiGet.mockResolvedValue({
      count: 2, quiet: false,
      results: [
        { ...card, slug: 'viktorina-zamki', legacy_id: '', title: 'Замки Беларуси', match_level: 'travel', match_target_id: '42' },
        { ...card, match_level: 'country', match_target_id: 'BY' },
      ],
    })
    await renderSection({ id: 42, activities_count: 1 })

    expect(await screen.findByText('Замки Беларуси')).toBeTruthy()
    expect(screen.getByText('Беларусь')).toBeTruthy()
    // Ссылка на игру помечена «из статьи»: финал игры предложит вернуться к статье (#4272).
    expect(screen.getByLabelText(/Замки Беларуси/).props.href).toBe('/games/viktorina-zamki?from=article')
    expect(mockApiGet).toHaveBeenCalledTimes(1)
    expect(String(mockApiGet.mock.calls[0][0])).toContain('/games/activities/for/?travel=42')
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it('draws nothing and reports it when the context is quiet', async () => {
    mockApiGet.mockResolvedValue({
      count: 1, quiet: true,
      results: [{ ...card, slug: 'viktorina-zamki', legacy_id: '', title: 'Замки Беларуси', match_level: 'travel', match_target_id: '42' }],
    })
    const view = await renderSection({ id: 42, activities_count: 1 }, true)

    await waitFor(() => expect(onUnavailable).toHaveBeenCalledTimes(1))
    expect(view.toJSON()).toBeNull()
  })

  it('draws nothing and reports it when the first release cannot be read', async () => {
    mockFetch.mockRejectedValue(new Error('offline'))
    const view = await renderSection({ id: 201 }, true)

    await waitFor(() => expect(onUnavailable).toHaveBeenCalledTimes(1))
    expect(view.toJSON()).toBeNull()
    expect(slotEvents('game_slot_impression')).toEqual([])
  })

  it('keeps the route tasks when only the sheet index fails', async () => {
    mockFetch.mockImplementation(async (path: string) => {
      if (path.endsWith('/manifest.json')) return json(manifest)
      throw new Error(`no file ${path}`)
    })
    await renderSection({ id: 201 })

    expect(await screen.findByTestId('travel-in-trip-tasks-toggle')).toBeTruthy()
    // У блока из одного элемента подписи-перечня нет: она повторила бы название строки.
    expect(screen.getAllByText('Задания по маршруту')).toHaveLength(1)
    expect(screen.queryByText('Несвижский замок')).toBeNull()
    expect(onUnavailable).not.toHaveBeenCalled()
  })
})
