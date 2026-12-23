import type React from 'react'

import { gameEditionKey, gameProgressKey, manifestToGameActivities, type GameActivity } from '@/components/games/gameActivity'
import { parseGameActivityDetail } from '@/components/games/gameActivityDetail'

// #4272: страница `/games/<slug>` открывает каждый вид занятия и честно говорит «такой игры нет».
let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let GameActivityScreen: typeof import('@/components/games/GameActivityScreen').default
let QueryClientProvider: typeof import('@tanstack/react-query').QueryClientProvider
let QueryClient: typeof import('@tanstack/react-query').QueryClient

const catalog = manifestToGameActivities({
  revision: 'test', coloringIndexUrl: '/coloring.json',
  quizzes: [{ id: 'poland', dataUrl: '/poland.json', meta: {} }],
  decks: [{ id: 'kids', dataUrl: '/kids.json', pdfUrl: '/kids.pdf', meta: {} }],
  routeTasks: [{ id: 'nesvizh-mir-observations', travelId: 201, travelSlug: 'nesvizh-i-mir', title: 'Несвиж и Мир', locale: 'ru', dataUrl: '/route.json' }],
  collections: [{ id: 'belarus-poland-01', title: 'Раскраска в дорогу', sheetCount: 9, pdfUrl: '/book.pdf' }],
})
const byId = (id: string) => catalog.find(activity => activity.id === id)!

const mockSeo: Record<string, unknown>[] = []
const mockPdf: Record<string, unknown>[] = []
const mockRouteTasks: { travelId: number; points: unknown }[] = []
const mockReport = jest.fn()
const mockTrackOpen = jest.fn()
const mockTrackStart = jest.fn()
const mockHeaders: { title: string; titleInContent?: boolean }[] = []
let mockParams: Record<string, string> = {}
const mockCatalogArgs: unknown[][] = []
let mockCatalog: { data: GameActivity[] | undefined; isPending: boolean; isError: boolean; refetch: jest.Mock }
let mockDetailData: GameActivity | undefined
let mockDetailPending = false
const mockRelatedQuery = jest.fn((_context: unknown): { data?: { activities: GameActivity[] }; isPending: boolean; isError: boolean; fetchStatus: string } => ({ isPending: false, isError: false, fetchStatus: 'idle' }))

jest.mock('expo-router', () => ({ useLocalSearchParams: () => mockParams, router: { push: jest.fn(), replace: jest.fn() } }))
jest.mock('@/components/seo/LazyInstantSEO', () => (props: Record<string, unknown>) => {
  mockSeo.push(props)
  return null
})
jest.mock('@/components/layout/ScreenHeaderContext', () => ({
  useScreenHeader: (config: { title: string; titleInContent?: boolean }) => {
    mockHeaders.push(config)
    return config
  },
}))
jest.mock('@/components/layout/bottomChromeInset', () => ({
  ...jest.requireActual('@/components/layout/bottomChromeInset'),
  useScrollBottomPadding: () => 0, asBottomDimension: (value: number) => value,
}))
jest.mock('@/components/ui/LinkPressable', () => ({ href, children }: { href: string; children: React.ReactNode }) =>
  require('react').createElement('a', { href }, children))
jest.mock('@/utils/games/gameMediaLocation', () => jest.requireActual('@/utils/games/gameMediaLocation.web'))
jest.mock('@/components/ui/ImageCardMedia', () => ({ src, alt }: { src: string; alt: string }) =>
  require('react').createElement('img', { src, alt }))
jest.mock('@/components/games/GamesPdfButton', () => (props: Record<string, unknown>) => {
  mockPdf.push(props)
  return null
})
jest.mock('@/components/games/TravelRouteTasks', () => (props: { travelId: number; points: unknown }) => {
  mockRouteTasks.push(props)
  return require('react').createElement('p', null, 'route-tasks')
})
jest.mock('@/api/travelDetailsQueries', () => ({
  fetchTravel: jest.fn(async (id: number) => ({ id, slug: 'nesvizh-i-mir', travelAddress: [{ id: 1 }] })),
}))
jest.mock('@/components/games/gamesMedia', () => ({
  ...jest.requireActual('@/components/games/gamesMedia'),
  useGamesMediaManifest: () => ({ data: { routeTasks: [{ travelId: 201 }] }, isError: false }),
}))
jest.mock('@/utils/gameAnalytics', () => ({
  ...jest.requireActual('@/utils/gameAnalytics'),
  trackGameOpen: (...args: unknown[]) => mockTrackOpen(...args),
  trackGameStart: (...args: unknown[]) => mockTrackStart(...args),
}))
jest.mock('@/components/games/gameActivityApi', () => ({
  ...jest.requireActual('@/components/games/gameActivityApi'),
  reportGameActivityEvent: (...args: unknown[]) => mockReport(...args),
}))
jest.mock('@/components/games/useGameActivities', () => ({
  useGameCatalog: (...args: unknown[]) => {
    mockCatalogArgs.push(args)
    return mockCatalog
  },
  useGameActivitiesFor: (context: unknown) => mockRelatedQuery(context),
  useGameActivity: () => ({ data: mockDetailData, isPending: mockDetailPending, isError: !mockDetailData && !mockDetailPending, fetchStatus: mockDetailPending ? 'fetching' : 'idle' }),
  useRoadQuiz: () => ({ data: { title: 'Польша', locale: 'ru', questions: [{ id: 'one', prompt: 'Столица?', choices: [{ id: 'a', label: 'Варшава' }, { id: 'b', label: 'Краков' }], correctChoiceId: 'a' }] } }),
  useWalkCards: () => ({ data: [{ title: 'Первая', body: 'Найдите дверь' }, { title: 'Финал', body: 'Расскажите' }], isError: false, isFetching: false, refetch: jest.fn() }),
}))
jest.mock('@/i18n/LocaleProvider', () => ({
  ...jest.requireActual('@/i18n/LocaleProvider'),
  useTranslation: () => ({ t: (key: string) => key }),
}))

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@/utils/viewFocus', () => jest.requireActual('@/utils/viewFocus.web'))
  ;({ createElement } = require('react'))
  testDom = require('@testing-library/react/pure')
  ;({ QueryClientProvider, QueryClient } = require('@tanstack/react-query'))
  GameActivityScreen = require('@/components/games/GameActivityScreen').default
  require('@/stores/authStore').useAuthStore.setState({ authReady: true, isAuthenticated: false, userId: null })
  HTMLElement.prototype.scrollIntoView = () => undefined
})

beforeEach(() => {
  mockCatalog = { data: catalog, isPending: false, isError: false, refetch: jest.fn() }
  mockParams = {}
  mockDetailData = undefined
  mockDetailPending = false
  mockRelatedQuery.mockClear()
  require('@/stores/gameProgressStore').useGameProgressStore.setState({ byOwner: {} })
})

afterEach(() => {
  testDom.cleanup()
  mockSeo.length = 0
  mockPdf.length = 0
  mockRouteTasks.length = 0
  mockReport.mockReset()
  mockTrackOpen.mockReset()
  mockTrackStart.mockReset()
  mockHeaders.length = 0
  mockCatalogArgs.length = 0
})

const show = (slug: string, loaderData: import('@/components/games/gameActivityRouteLoader').GameActivityLoaderPayload = null) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return testDom.render(createElement(QueryClientProvider, { client }, createElement(GameActivityScreen, { slug, loaderData })))
}

it('opens a worksheet QR address with both print formats and source link but no gameplay counter', () => {
  const root = 'https://metravel.by/travel-games-media/worksheet-release-0123456789ab'
  const a4 = { url: `${root}/navigator-a4.pdf`, pageCount: 2 }
  const a5 = { url: `${root}/navigator-a5.pdf`, pageCount: 4 }
  const activity = parseGameActivityDetail({ slug: 'worksheet-navigator', kind: 'worksheet', edition: 1,
    title: 'Штурманский лист', content_locale: 'ru', print_locale: 'ru', print_url: a4.url,
    payload: { schemaVersion: 1, worksheetType: 'navigator', contentLocale: 'ru', printVariants: { a4, a5 } },
    bindings: [{ target_type: 'travel', target_id: '201', travel_slug: 'nesvizh-i-mir', label: 'Несвиж и Мир' }],
  })!
  mockDetailData = activity
  show(activity.id, { kind: 'activity', activity })
  expect(mockSeo.at(-1)).toMatchObject({ canonical: 'https://metravel.by/games/worksheet-navigator' })
  expect([...new Set(mockPdf.map(props => props.url))]).toEqual([a4.url, a5.url])
  expect(testDom.screen.getByRole('link', { name: 'Несвиж и Мир' }).getAttribute('href')).toBe('/travels/nesvizh-i-mir')
  expect(mockReport).not.toHaveBeenCalled()
  expect(mockRouteTasks).toHaveLength(0)
})

it('opens a quiz on its address: description first, playable round after «Play»', () => {
  mockParams = { from: 'catalog' }
  const { screen, fireEvent } = testDom
  show('quiz-poland')
  expect(mockSeo.at(-1)).toMatchObject({ canonical: 'https://metravel.by/games/quiz-poland', ogType: 'website' })
  expect(mockSeo.at(-1)!.robots).toBeUndefined()
  expect(screen.getByTestId('game-intro')).toBeTruthy()
  expect(mockReport).toHaveBeenCalledWith(byId('quiz-poland'), 'open', 'catalog')

  // Игра в машине: сначала предупреждение для водителя, затем раунд.
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:play' }))
  expect(screen.getByTestId('game-driver-notice')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:safetyOk' }))
  expect(screen.getByRole('button', { name: 'Варшава' })).toBeTruthy()
  expect(screen.getByTestId('game-round')).toBeTruthy()

  // «✕» — к описанию без вопросов.
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:back' }))
  expect(screen.getByTestId('game-intro')).toBeTruthy()
})

it.each([
  ['gorodskie-sledopyty', 'kids'],
  ['gorod-na-dvoih', 'adults'],
])('shows the published summary and retains localized rules for legacy deck %s (#4393)', (id, legacyId) => {
  const { screen } = testDom
  const summary = 'Редакционное описание колоды.'
  const activity: GameActivity = {
    ...byId('gorodskie-sledopyty'), id, legacyId, origin: 'api', summary, contentLocale: 'ru',
  }
  mockCatalog.data = [activity]
  show(id, { kind: 'activity', activity })
  const { gameActivityRules } = require('@/components/games/gameActivityText') as typeof import('@/components/games/gameActivityText')
  expect(screen.getByText(summary).getAttribute('lang')).toBe('ru')
  expect(screen.getByText(gameActivityRules(activity).text)).toBeTruthy()
})

it('does not duplicate the summary of a non-legacy deck (#4393)', () => {
  const { screen } = testDom
  const summary = 'Описание новой колоды.'
  const activity: GameActivity = {
    ...byId('gorodskie-sledopyty'), id: 'new-deck', legacyId: '', origin: 'api', summary, contentLocale: 'ru',
  }
  mockCatalog.data = [activity]
  show(activity.id, { kind: 'activity', activity })
  expect(screen.getAllByText(summary)).toHaveLength(1)
})

it('opens a deck as a playable round on its address', () => {
  const { screen, fireEvent } = testDom
  show('gorodskie-sledopyty')
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:play' }))
  expect(screen.getByTestId('walk-game-active-card').textContent).toContain('Первая')
  expect(screen.getByRole('button', { name: 'gamesStatic:complete' })).toBeTruthy()
})

it.each(['dva-fakta-i-vydumka', 'ili-ili-v-doroge', 'pravda-ili-mif-o-gorode', 'voprosy-v-dorogu'])(
  'gates published road deck %s before the first shuffled card and again after reopening (#4293)', async id => {
    const { screen, fireEvent } = testDom
    const activity: GameActivity = {
      ...byId('gorodskie-sledopyty'), id, legacyId: '', origin: 'api', edition: 1,
      situations: ['car', 'waiting'], playsAloud: true, payloadUrl: null,
    }
    mockCatalog.data = [activity]
    const store = require('@/stores/gameProgressStore').useGameProgressStore
    const record = () => store.getState().byOwner.guest?.activities[gameProgressKey(activity)]
    const fresh = show(id)
    fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:play' }))
    expect(screen.getByTestId('game-driver-safety').textContent).toContain('gamesStatic:safetyPassengerOnly')
    expect(screen.queryByTestId('walk-game-active-card')).toBeNull()
    expect(record()?.view).not.toBe('round')
    expect(mockTrackOpen).not.toHaveBeenCalled()
    expect(mockTrackStart).not.toHaveBeenCalled()
    fresh.unmount()

    const reopened = show(id)
    expect(await screen.findByTestId('game-intro')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:play' }))
    expect(screen.getByTestId('game-driver-notice')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:safetyOk' }))
    expect(screen.getByTestId('walk-game-active-card')).toBeTruthy()
    expect(record()).toMatchObject({ view: 'round', edition: gameEditionKey(activity) })
    expect(mockTrackOpen).toHaveBeenCalledTimes(1)
    expect(mockTrackStart).not.toHaveBeenCalled()
    reopened.unmount()

    show(id)
    expect(await screen.findByTestId('game-driver-notice')).toBeTruthy()
    expect(screen.queryByTestId('walk-game-active-card')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:safetyOk' }))
    expect(screen.getByTestId('walk-game-active-card')).toBeTruthy()
    expect(mockTrackOpen).toHaveBeenCalledTimes(1)
    expect(mockTrackStart).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:complete' }))
    expect(mockTrackStart).toHaveBeenCalledTimes(1)
  },
)

it('opens route tasks with the stops of their article and a link to it', async () => {
  const { screen } = testDom
  show('nesvizh-mir-observations')
  expect(await screen.findByText('route-tasks')).toBeTruthy()
  expect(mockRouteTasks.at(-1)).toMatchObject({ travelId: 201, points: [{ id: 1 }] })
  expect(screen.getByRole('link', { name: 'gamesStatic:routeArticle' }).getAttribute('href')).toBe('/travels/nesvizh-i-mir')
  // Заголовок остановок и рамку даёт страница, не компонент заданий статьи.
  expect(screen.getByRole('heading', { level: 2, name: 'gamesStatic:activityRouteStopsTitle' })).toBeTruthy()
})

it('explains route tasks known only to the catalog instead of an empty page', async () => {
  const catalogOnly: GameActivity = {
    ...byId('nesvizh-mir-observations'), id: 'zamki-litvy', origin: 'api',
    bindings: [{ targetType: 'travel', targetId: '999', label: 'Замки', travelSlug: 'zamki', questCityId: null }],
  }
  mockCatalog = { ...mockCatalog, data: [...catalog, catalogOnly] }
  const { screen } = testDom
  show('zamki-litvy')
  const state = await screen.findByTestId('game-route-unavailable')
  expect(state.textContent).toContain('gamesStatic:activityRouteUnavailable')
  expect(state.querySelector('a')?.getAttribute('href')).toBe('/games')
  expect(screen.getByRole('link', { name: 'gamesStatic:routeArticle' }).getAttribute('href')).toBe('/travels/zamki')
  expect(mockRouteTasks).toHaveLength(0)
})

it('opens a colouring book with its preview, the AI note and the PDF', () => {
  const generated: GameActivity = { ...byId('raskraska-belarus-polsha'), coverUrl: '/book.webp', coverOrigin: 'generated' }
  mockCatalog = { ...mockCatalog, data: catalog.map(activity => activity.id === generated.id ? generated : activity) }
  const { screen } = testDom
  show('raskraska-belarus-polsha')
  expect(screen.getByRole('img').getAttribute('src')).toBe('/book.webp')
  expect(screen.getByTestId('game-generated-cover-note').textContent).toBe('gamesStatic:activityGeneratedCover')
  expect(mockPdf.at(-1)).toMatchObject({ url: '/book.pdf', label: 'gamesStatic:downloadBook' })
  const store = require('@/stores/gameProgressStore').useGameProgressStore
  expect(store.getState().byOwner.guest).toBeUndefined()
  testDom.fireEvent.click(screen.getByTestId('passport-complete'))
  expect(store.getState().byOwner.guest.activities['coloring:belarus-poland-01']).toMatchObject({
    status: 'completed', firstCompletedAt: expect.any(String), bestScore: null,
  })
  expect(screen.queryByTestId('passport-complete')).toBeNull()
  expect(screen.getByRole('link', { name: /passportOpen/ }).getAttribute('href')).toBe('/profile?tab=overview')
  // Сгенерированная обложка не становится картинкой предпросмотра ссылки.
  expect(mockSeo.at(-1)!.image).not.toBe('/book.webp')
})

it('shows a visible «not found» marker with noindex and a way to all games', () => {
  const { screen } = testDom
  show('no-such-game', { kind: 'not_found', slug: 'no-such-game' })
  expect(screen.getByTestId('game-not-found')).toBeTruthy()
  expect(screen.getByRole('heading', { level: 1, name: 'gamesStatic:notFoundTitle' })).toBeTruthy()
  expect(mockSeo.at(-1)).toMatchObject({ robots: 'noindex, nofollow' })
  expect(screen.getAllByRole('link').map(link => link.getAttribute('href'))).toContain('/games')
  expect(mockReport).not.toHaveBeenCalled()
})

it('treats a reserved word as «not found» on the client too', () => {
  show('kids')
  expect(testDom.screen.getByTestId('game-not-found')).toBeTruthy()
})

it.each(['Kids', 'QUIZ-BELARUS', 'foo_bar'])('shows «not found» for %s with a header that does not echo the address (#4391)', (segment) => {
  const { container } = show(segment, { kind: 'not_found', slug: segment })
  expect(testDom.screen.getByTestId('game-not-found')).toBeTruthy()
  // Заголовок шапки (и крошка, которая его читает) — «Игры», как в оболочке `games/[slug].html`.
  expect(mockHeaders.at(-1)?.title).toBe('gamesStatic:title')
  expect(container.textContent).not.toContain(segment)
})

// #4392: на телефоне строка шапки — h1, только если h1 нет в содержании страницы (`titleInContent`).
describe('one main heading for a screen reader in every page state (#4392)', () => {
  const h1Count = () => testDom.screen.queryAllByRole('heading', { level: 1 }).length

  it('leaves the main heading to the header row while the page has none', () => {
    mockCatalog = { data: undefined, isPending: true, isError: false, refetch: jest.fn() }
    show('quiz-poland')
    expect(h1Count()).toBe(0)
    expect(mockHeaders.at(-1)).toMatchObject({ title: 'gamesStatic:title', titleInContent: false })
  })

  it('moves it into the page for the description, the driver notice gap and the round', () => {
    const { screen, fireEvent } = testDom
    show('quiz-poland')
    expect(h1Count()).toBe(1)
    expect(mockHeaders.at(-1)).toMatchObject({ titleInContent: true })

    // Предупреждение водителю h1 не рисует — строка шапки снова главный заголовок.
    fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:play' }))
    expect(screen.getByTestId('game-driver-notice')).toBeTruthy()
    expect(h1Count()).toBe(0)
    expect(mockHeaders.at(-1)).toMatchObject({ titleInContent: false })

    fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:safetyOk' }))
    expect(screen.getByTestId('game-round')).toBeTruthy()
    expect(h1Count()).toBe(1)
    expect(mockHeaders.at(-1)).toMatchObject({ titleInContent: true })
  })

  it('keeps it in the page on «not found»', () => {
    show('no-such-game', { kind: 'not_found', slug: 'no-such-game' })
    expect(h1Count()).toBe(1)
    expect(mockHeaders.at(-1)).toMatchObject({ titleInContent: true })
  })
})

// #4306: каталог отвечает через несколько секунд после того, как раунд уже открыт по данным
// loader'а. Страница ждёт оба источника (без `manifestFirst`) и держит раунд на той же записи:
// ни перемонтирования, ни сброса начатого раунда.
describe('an open round survives a catalog that answers seconds later (#4306)', () => {
  const pending = () => ({ data: undefined, isPending: true, isError: false, refetch: jest.fn() })
  const fromCatalog = (id: string): GameActivity => ({ ...byId(id), origin: 'api', edition: 3 })

  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  const arrive = (rerender: (ui: React.ReactElement) => void, activity: GameActivity, client: InstanceType<typeof QueryClient>) => {
    testDom.act(() => { jest.advanceTimersByTime(3_000) })
    mockCatalog = { data: [...catalog.filter(item => item.id !== activity.id), { ...activity }], isPending: false, isError: false, refetch: jest.fn() }
    rerender(createElement(QueryClientProvider, { client }, createElement(GameActivityScreen, { slug: activity.id, loaderData: { kind: 'activity', activity } })))
  }

  it('keeps an answered quiz question', () => {
    const quiz = fromCatalog('quiz-poland')
    mockCatalog = pending()
    const { screen, fireEvent } = testDom
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const { rerender } = testDom.render(createElement(QueryClientProvider, { client },
      createElement(GameActivityScreen, { slug: quiz.id, loaderData: { kind: 'activity', activity: quiz } })))
    fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:play' }))
    fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:safetyOk' }))
    fireEvent.click(screen.getByRole('button', { name: 'Варшава' }))
    const round = screen.getByTestId('game-round')
    expect(screen.queryByRole('button', { name: 'Варшава' })).toBeNull()

    arrive(rerender, quiz, client)

    expect(screen.getByTestId('game-round')).toBe(round)
    expect(screen.queryByRole('button', { name: 'Варшава' })).toBeNull()
    expect(mockReport.mock.calls.filter(([, event]) => event === 'open')).toHaveLength(1)
    // Страница не берёт предварительный список хаба: запись манифеста сменила бы редакцию.
    expect(mockCatalogArgs.every(args => !(args[0] as { manifestFirst?: boolean } | undefined)?.manifestFirst)).toBe(true)
  })

  it('keeps the card of an open deck', () => {
    const deck = fromCatalog('gorodskie-sledopyty')
    mockCatalog = pending()
    const { screen, fireEvent } = testDom
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const { rerender } = testDom.render(createElement(QueryClientProvider, { client },
      createElement(GameActivityScreen, { slug: deck.id, loaderData: { kind: 'activity', activity: deck } })))
    fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:play' }))
    const card = screen.getByTestId('walk-game-active-card')
    const text = card.textContent

    arrive(rerender, deck, client)

    expect(screen.getByTestId('walk-game-active-card')).toBe(card)
    expect(screen.getByTestId('walk-game-active-card').textContent).toBe(text)
  })
})

it('records bingo only on a winning line and preserves the first win on replay', () => {
  const bingo: GameActivity = {
    ...byId('quiz-poland'), id: 'road-bingo', legacyId: '', kind: 'bingo', origin: 'api',
    payload: { schemaVersion: 1, cards: [{
      id: 'card', title: 'В дороге', age: 'all',
      cells: Array.from({ length: 16 }, (_, index) => ({ text: 'Cell ' + index, symbol: 'tree' })),
    }] },
  }
  mockCatalog = { ...mockCatalog, data: [bingo] }
  const store = require('@/stores/gameProgressStore').useGameProgressStore
  const completion = () => store.getState().byOwner.guest?.activities['bingo:road-bingo']?.firstCompletedAt
  show(bingo.id)
  const toggle = (index: number) => testDom.fireEvent.click(testDom.screen.getByRole('button', { name: 'Cell ' + index }))
  ;[0, 1, 2].forEach(toggle)
  expect(store.getState().byOwner.guest.activities['bingo:road-bingo'].status).toBe('started')
  expect(completion()).toBeNull()
  toggle(3)
  const first = completion()
  expect(first).toEqual(expect.any(String))
  toggle(3)
  toggle(3)
  expect(completion()).toBe(first)
})

it('recommends an age-compatible coloring activity from a single verified public context, with explicit relation', () => {
  const placeId = '0ca158ba-db48-5f30-8a17-cea8ab3ec29c'
  const source = { ...byId('raskraska-belarus-polsha'), id: 'raskraska-mir-6-10', legacyId: 'mir-6-10', origin: 'api' as const, sheetCount: null, ageMin: 6, ageMax: 10,
    bindings: [{ targetType: 'place' as const, targetId: placeId, travelSlug: null, questCityId: null, label: 'Мир' }] }
  const other = { ...source, id: 'raskraska-other-6-10', title: 'Другая раскраска', bindings: [] }
  const same = { ...source, id: 'raskraska-mir-other-6-10', title: 'Ещё в Мире', bindings: null, match: { level: 'place' as const, targetId: placeId } }
  mockDetailData = source
  mockCatalog.data = [source, other]
  mockRelatedQuery.mockImplementation(() => ({ data: { activities: [same] }, isPending: false, isError: false, fetchStatus: 'idle' }))
  try {
    show(source.id, { kind: 'activity', activity: source })
    const step = testDom.screen.getByTestId('game-next-step')
    expect(step.textContent).toContain('gamesStatic:nextColoringSamePlace')
    expect(step.textContent).toContain('Ещё в Мире')
    expect(testDom.within(step).getByRole('link').getAttribute('href')).toBe('/games/raskraska-mir-other-6-10?from=catalog')
    expect([...new Set(mockRelatedQuery.mock.calls.map(([context]) => JSON.stringify(context)))]).toEqual([JSON.stringify({ type: 'place', id: placeId })])
  } finally { mockRelatedQuery.mockImplementation(() => ({ isPending: false, isError: false, fetchStatus: 'idle' })) }
})

it('waits for the public detail and then related response before offering a selectable coloring recommendation', () => {
  const placeId = '0ca158ba-db48-5f30-8a17-cea8ab3ec29c'
  const source: GameActivity = { ...byId('raskraska-belarus-polsha'), id: 'raskraska-mir-6-10', legacyId: 'mir-6-10',
    origin: 'api', sheetCount: null, ageMin: 6, ageMax: 10,
    bindings: [{ targetType: 'place', targetId: placeId, travelSlug: null, questCityId: null, label: 'Мир' }] }
  const other: GameActivity = { ...source, id: 'raskraska-other-6-10', title: 'Другая раскраска', bindings: null }
  const same: GameActivity = { ...source, id: 'raskraska-mir-other-6-10', title: 'Ещё в Мире', bindings: null,
    match: { level: 'place', targetId: placeId } }
  mockCatalog.data = [{ ...source, bindings: null }, other]
  mockDetailPending = true
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const ui = () => createElement(QueryClientProvider, { client }, createElement(GameActivityScreen, { slug: source.id, loaderData: null }))
  mockRelatedQuery.mockImplementation(() => ({ isPending: true, isError: false, fetchStatus: 'fetching' }))
  try {
    const { rerender } = testDom.render(ui())
    expect(testDom.screen.queryByTestId('game-next-step')).toBeNull()
    expect(mockRelatedQuery.mock.calls.every(([context]) => context === null)).toBe(true)
    mockDetailData = source
    mockDetailPending = false
    rerender(ui())
    expect(testDom.screen.queryByTestId('game-next-step')).toBeNull()
    expect(mockRelatedQuery).toHaveBeenLastCalledWith({ type: 'place', id: placeId })
    mockRelatedQuery.mockImplementation(() => ({ data: { activities: [same] }, isPending: false, isError: false, fetchStatus: 'idle' }))
    rerender(ui())
    const step = testDom.screen.getByTestId('game-next-step')
    expect(step.textContent).toContain('gamesStatic:nextColoringSamePlace')
    expect(step.textContent).toContain('Ещё в Мире')
    expect(step.textContent).not.toContain('Другая раскраска')
  } finally { mockRelatedQuery.mockImplementation(() => ({ isPending: false, isError: false, fetchStatus: 'idle' })) }
})

it('allows a clearly labelled age-only fallback after the unresolved public detail terminates with failure', () => {
  const source: GameActivity = { ...byId('raskraska-belarus-polsha'), id: 'raskraska-mir-6-10', legacyId: 'mir-6-10',
    origin: 'api', sheetCount: null, ageMin: 6, ageMax: 10, bindings: null }
  const other = { ...source, id: 'raskraska-other-6-10', title: 'Другой лист' }
  mockCatalog.data = [source, other]
  mockDetailPending = false
  show(source.id)
  const step = testDom.screen.getByTestId('game-next-step')
  expect(step.textContent).toContain('gamesStatic:nextColoringAge')
  expect(testDom.within(step).getByRole('link').getAttribute('href')).toBe('/games/raskraska-other-6-10?from=catalog')
  expect(mockRelatedQuery.mock.calls.every(([context]) => context === null)).toBe(true)
})
