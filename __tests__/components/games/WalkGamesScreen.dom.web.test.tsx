import type React from 'react'

import { manifestToGameActivities, parseGameActivityCard, type GameActivity } from '@/components/games/gameActivity'
import { translate } from '@/i18n'
import { gamesStaticResources as ru } from '@/i18n/locales/ru/static/games_static'
import { resolveStaticRouteSeo } from '@/utils/seoRoutes/staticRoutes'

let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let WalkGamesScreen: typeof import('@/components/games/WalkGamesScreen').default
let progressStore: typeof import('@/stores/gameProgressStore').useGameProgressStore

const mockSeo: Record<string, unknown>[] = []
let mockParams: Record<string, string | string[]> = {}
let mockLocale = 'ru'
let mockOnline = true
const mockQueryData = jest.fn()
jest.mock('@tanstack/react-query', () => ({ ...jest.requireActual('@tanstack/react-query'),
  useQueryClient: () => ({ getQueryData: mockQueryData }),
}))
jest.mock('@/hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isConnected: mockOnline }) }))
const mockManifestActivities = manifestToGameActivities({
  revision: 'test',
  coloringIndexUrl: '/coloring.json',
  quizzes: [{ id: 'poland', dataUrl: '/poland.json', meta: {} }],
  decks: [{ id: 'adults', dataUrl: '/adults.json', pdfUrl: '/adults.pdf', meta: {} }],
  routeTasks: [{
    id: 'route', travelId: 7, travelSlug: 'nesvizh', travelPath: '/travels/nesvizh', title: 'Наблюдения', locale: 'ru',
    dataUrl: '/route.json',
  }],
  collections: [{ id: 'book', title: 'Книжка', sheetCount: 4, pdfUrl: '/travel-games-media/test/book.pdf' }],
}, [{ id: 'sheet', travelId: 7, placeTitle: 'Замок', previewUrl: '/sheet.webp', pdfUrl: '/sheet.pdf' }])
let mockCatalog: { data: GameActivity[] | undefined; isError: boolean; isPending: boolean; complete?: boolean; coverage?: 'loading' | 'partial' | 'complete'; refetch: jest.Mock }
const mockCatalogArgs: unknown[][] = []

jest.mock('@/i18n/format', () => ({ ...jest.requireActual('@/i18n/format'), getActiveLocale: () => mockLocale }))

const mockReplace = jest.fn()
const mockSetParams = jest.fn()
jest.mock('expo-router', () => ({ useLocalSearchParams: () => mockParams, router: { replace: (href: string) => mockReplace(href), setParams: (params: unknown) => mockSetParams(params) } }))
jest.mock('@/components/seo/LazyInstantSEO', () => (props: Record<string, unknown>) => {
  mockSeo.push(props)
  return null
})
const mockHeaders: { title: string; titleInContent?: boolean }[] = []
jest.mock('@/components/layout/ScreenHeaderContext', () => ({
  useScreenHeader: (config: (typeof mockHeaders)[number]) => {
    mockHeaders.push(config)
    return config
  },
}))
jest.mock('@/components/layout/bottomChromeInset', () => ({ useScrollBottomPadding: () => 0, asBottomDimension: (value: number) => value }))
const mockLinks: string[] = []
jest.mock('@/components/ui/LinkPressable', () => ({ href, children }: { href: string; children: React.ReactNode }) => {
  mockLinks.push(href)
  return require('react').createElement('a', { href }, children)
})
jest.mock('@/hooks/useHydrationReady', () => ({ useHydrationReady: () => true }))
jest.mock('@/components/games/useGameActivities', () => ({
  useGameCatalog: (...args: unknown[]) => {
    mockCatalogArgs.push(args)
    return mockCatalog
  },
}))
const mockPdfButtons: { url: string; compact?: boolean; accessibilityLabel?: string }[] = []
jest.doMock('@/components/games/GamesPdfButton', () => (props: (typeof mockPdfButtons)[number]) => {
  mockPdfButtons.push(props)
  return null
})
const mockQuizSections: { quizzes: GameActivity[]; completionLabel?: (activity: GameActivity) => string | undefined }[] = []
jest.doMock('@/components/games/RoadQuizSection', () => ({
  ...jest.requireActual('@/components/games/RoadQuizSection'),
  __esModule: true,
  default: (props: (typeof mockQuizSections)[number]) => { mockQuizSections.push(props); return null },
}))
const mockDeckPanels: { deck: GameActivity; resumable?: boolean; completion?: string }[] = []
jest.doMock('@/components/games/WalkDeckPanel', () => (props: (typeof mockDeckPanels)[number]) => {
  mockDeckPanels.push(props)
  return null
})

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ createElement } = require('react'))
  testDom = require('@testing-library/react/pure')
  WalkGamesScreen = require('@/components/games/WalkGamesScreen').default
  progressStore = require('@/stores/gameProgressStore').useGameProgressStore
  require('@/stores/authStore').useAuthStore.setState({ authReady: true, isAuthenticated: false, userId: null })
})

beforeEach(() => {
  mockCatalog = { data: mockManifestActivities, isError: false, isPending: false, complete: true, refetch: jest.fn() }
  mockCatalogArgs.length = 0
})

afterEach(() => {
  testDom.cleanup()
  mockSeo.length = 0
  mockHeaders.length = 0
  mockLinks.length = 0
  mockQuizSections.length = 0
  mockDeckPanels.length = 0
  mockParams = {}
  mockLocale = 'ru'
  mockOnline = true
  mockQueryData.mockReset()
  mockReplace.mockReset()
  mockSetParams.mockReset()
  progressStore.setState({ byOwner: {} })
})

// #4401: на телефоне строка шапки — h1, если экран не сказал, что h1 у него в содержании.
it('keeps one main heading: the hub h1 tells the screen header it is in the content', () => {
  testDom.render(createElement(WalkGamesScreen))
  const headings = testDom.screen.getAllByRole('heading', { level: 1 })
  expect(headings.map(node => node.textContent)).toEqual([translate('gamesStatic:catalogTitle')])
  expect(mockHeaders.at(-1)).toMatchObject({ title: translate('gamesStatic:catalogTitle'), titleInContent: true })
})

it('shows a mini-game section only when the catalog offers a playable kind', () => {
  const { screen, render } = testDom
  const view = render(createElement(WalkGamesScreen))
  const section = { level: 2, name: translate('gamesStatic:miniTitle') }
  expect(screen.queryByRole('heading', section)).toBeNull()
  mockCatalog.data = [{ ...mockManifestActivities[0], origin: 'api', kind: 'mini-game', engine: 'truefalse', id: 'short-game', legacyId: '', title: 'Short game' }]
  view.rerender(createElement(WalkGamesScreen))
  expect(screen.getByRole('heading', section)).toBeTruthy()
  expect(screen.getByRole('heading', { level: 3, name: 'Short game' }).closest('a')?.getAttribute('href')).toBe('/games/short-game?from=catalog')
})

it('sets the games head on client navigation from the same static route entry as SSR (#4296)', () => {
  const expected = resolveStaticRouteSeo('/games', translate)!
  testDom.render(createElement(WalkGamesScreen))
  expect(mockSeo.at(-1)).toMatchObject({
    title: expected.title,
    description: expected.description,
    canonical: 'https://metravel.by/games',
  })
  expect(expected.title).toBe(translate('gamesStatic:seoTitle'))
})

it('offers to continue a deck round left in progress at the top of the hub, on the deck address (#4297, #4272)', () => {
  const { render, screen } = testDom
  const empty = render(createElement(WalkGamesScreen))
  expect(screen.queryByRole('link', { name: /Продолжить игру/ })).toBeNull()
  // Без начатой колоды над фильтрами нет пустого места под кнопку.
  expect(screen.queryByTestId('games-resume-reserve')).toBeNull()
  expect(mockDeckPanels.at(-1)).toMatchObject({ resumable: false })
  empty.unmount()

  progressStore.getState().saveDeckView('guest', 'deck:adults', '/adults.json', 'round')
  render(createElement(WalkGamesScreen))
  const resume = screen.getByRole('link', { name: 'Продолжить игру: Город на двоих' })
  expect(resume.getAttribute('href')).toBe('/games/gorod-na-dvoih?from=catalog')
  expect(resume.compareDocumentPosition(screen.getByRole('heading', { level: 2, name: translate('gamesStatic:walkTitle') })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  // У самой колоды «Играть» становится «Продолжить игру».
  expect(mockDeckPanels.at(-1)).toMatchObject({ resumable: true })

  // #3731: ушёл из раунда к описанию — кнопки «Продолжить» нет.
  testDom.cleanup()
  progressStore.getState().saveDeckView('guest', 'deck:adults', '/adults.json', 'description')
  render(createElement(WalkGamesScreen))
  expect(screen.queryByRole('link', { name: /Продолжить игру/ })).toBeNull()
})

it('states the Russian content language once, only when the interface is in another language (#4297)', () => {
  const languageNotes = () => screen().queryAllByText(/на русском|in Russian|по-русски/i)
  const screen = () => testDom.screen
  testDom.render(createElement(WalkGamesScreen))
  expect(languageNotes()).toHaveLength(0)
  testDom.cleanup()

  mockLocale = 'en'
  testDom.render(createElement(WalkGamesScreen))
  // Одна строка на весь каталог, а не подпись в каждом разделе.
  expect(screen().getAllByText(translate('gamesStatic:languageNote'))).toHaveLength(1)
  // Русские тексты, которые хаб и статья показывают всегда, о языке не говорят.
  const alwaysShown = Object.entries(ru).filter(([key]) => key !== 'languageNote')
  expect(alwaysShown.filter(([, text]) => /русск/i.test(typeof text === 'string' ? text : ''))).toEqual([])
})

it('lists the playable kinds of the catalog and leaves single colouring sheets to their articles (#4267)', () => {
  testDom.render(createElement(WalkGamesScreen))

  expect(mockQuizSections.at(-1)!.quizzes.map(quiz => quiz.id)).toEqual(['quiz-poland'])
  // Экран перерисовывается, когда готов владелец прогресса: важны колоды, а не число рендеров.
  expect([...new Set(mockDeckPanels.map(panel => panel.deck.id))]).toEqual(['gorod-na-dvoih'])
  // A manifest-only booklet must not link to a game document the gateway will reject.
  expect([...new Set(mockLinks.filter(link => link.includes('?from=catalog')))]).toEqual(['/games/route?from=catalog'])
  expect(mockLinks).toContain('https://metravel.by/travel-games-media/test/book.pdf')
  expect(mockLinks.filter(link => !link.includes('?'))).toEqual(expect.arrayContaining([
    '/games/kids', '/games/couples', '/games/friends', '/games/car', '/games/walk', '/games/print',
  ]))
  expect(mockPdfButtons.find(props => props.url.endsWith('/book.pdf'))).toMatchObject({ compact: true,
    analytics: { activityId: 'book', kind: 'coloring', source: 'catalog', asset: 'book' },
  })
  // Книжка показана с числом листов; отдельный лист в каталог первого выпуска не попадает.
  expect(testDom.screen.getAllByRole('heading', { level: 3 }).map(node => node.textContent)).toContain('Книжка')
  expect(testDom.screen.queryByText('Замок')).toBeNull()
  expect(testDom.screen.getByText(translate('gamesStatic:bookFormat', { count: '4' }))).toBeTruthy()
})

it('links published bingo and standalone colouring sheets from the main catalog', () => {
  const sheet = mockManifestActivities.find(activity => activity.kind === 'coloring' && activity.sheetCount === null)!
  const bingo: GameActivity = {
    ...mockManifestActivities[0], id: 'road-bingo', legacyId: '', origin: 'api', kind: 'bingo',
    title: 'Дорожное бинго', summary: 'Ищи предметы за окном.', situations: ['car'],
  }
  mockCatalog.data = [...mockManifestActivities, bingo, { ...sheet, id: 'new-coloring', legacyId: '', origin: 'api', title: 'Новый лист' }]
  testDom.render(createElement(WalkGamesScreen))
  expect(mockLinks).toContain('/games/road-bingo?from=catalog')
  expect(mockLinks).toContain('/games/new-coloring?from=catalog')
  expect(testDom.screen.getByRole('heading', { level: 3, name: 'Дорожное бинго' })).toBeTruthy()
  expect(testDom.screen.getByRole('heading', { level: 3, name: 'Новый лист' })).toBeTruthy()
  expect(testDom.screen.queryByText('Замок')).toBeNull()
})

it('keeps canonical navigation and the separate PDF for a published booklet', () => {
  mockCatalog.data = mockManifestActivities.map(activity => activity.legacyId === 'book'
    ? { ...activity, origin: 'api', id: 'published-book' }
    : activity)
  testDom.render(createElement(WalkGamesScreen))
  expect(mockLinks).toContain('/games/published-book?from=catalog')
  expect(mockPdfButtons.find(props => props.url.endsWith('/book.pdf'))).toMatchObject({ compact: true })
})

it('lists a published print worksheet by its canonical detail, not by an unchecked card PDF or playable action', () => {
  const url = 'https://metravel.by/travel-games-media/worksheet-release-0123456789ab/navigator-a4.pdf'
  const worksheet = parseGameActivityCard({ slug: 'worksheet-navigator', kind: 'worksheet', edition: 1,
    title: 'Штурманский лист', content_locale: 'ru', print_locale: 'ru', print_url: url })!
  mockCatalog.data = [...mockManifestActivities, worksheet]
  const { render, screen, fireEvent } = testDom
  render(createElement(WalkGamesScreen))
  expect(screen.getByRole('heading', { level: 3, name: 'Штурманский лист' })).toBeTruthy()
  expect(mockLinks).toContain('/games/worksheet-navigator?from=catalog')
  expect(mockLinks).not.toContain(url)
  expect(mockPdfButtons.find(props => props.url === url)).toBeUndefined()
  fireEvent.click(screen.getByRole('button', { name: 'Распечатать' }))
  expect(screen.getByRole('heading', { level: 3, name: 'Штурманский лист' })).toBeTruthy()
})

it('replaces the old quiz address with the address of the quiz (#4272)', () => {
  for (const [quiz, address] of [['poland', '/games/quiz-poland'], ['quiz-poland', '/games/quiz-poland'], ['kids', '/games'], ['unknown', '/games/unknown']]) {
    mockParams = { quiz }
    testDom.render(createElement(WalkGamesScreen))
    expect(mockReplace).toHaveBeenLastCalledWith(address)
    // Пока идёт переход, каталог под старым адресом не рисуется.
    expect(mockQuizSections).toHaveLength(0)
    testDom.cleanup()
  }
  expect(mockReplace).toHaveBeenCalledTimes(4)

  mockParams = {}
  testDom.render(createElement(WalkGamesScreen))
  expect(mockReplace).toHaveBeenCalledTimes(4)
  expect(mockQuizSections.at(-1)!.quizzes.map(item => item.id)).toEqual(['quiz-poland'])
})

it('offers to retry when neither the catalog nor the manifest answered (#4267)', () => {
  mockCatalog = { data: undefined, isError: true, isPending: false, refetch: jest.fn() }
  testDom.render(createElement(WalkGamesScreen))

  expect(testDom.screen.getByRole('alert').textContent).toBe(translate('gamesStatic:loadError'))
  testDom.fireEvent.click(testDom.screen.getByRole('button', { name: translate('gamesStatic:retry') }))
  expect(mockCatalog.refetch).toHaveBeenCalledTimes(1)
})

it('shows the loading line and no sections while the catalog is being read (#4267)', () => {
  mockCatalog = { data: undefined, isError: false, isPending: true, refetch: jest.fn() }
  testDom.render(createElement(WalkGamesScreen))

  expect(testDom.screen.getByText(translate('gamesStatic:loading'))).toBeTruthy()
  expect(testDom.screen.queryByRole('alert')).toBeNull()
  expect(mockQuizSections).toHaveLength(0)
})

it('lists the manifest games without waiting for a slow catalog, and offers «continue» only on the full list (#4306)', () => {
  progressStore.getState().saveDeckView('guest', 'deck:adults', '/adults.json', 'round')
  mockCatalog = { data: mockManifestActivities, isError: false, isPending: false, complete: false, refetch: jest.fn() }
  const { rerender } = testDom.render(createElement(WalkGamesScreen))

  expect(mockCatalogArgs.at(-1)).toEqual([{ manifestFirst: true }])
  expect(testDom.screen.queryByText(translate('gamesStatic:loading'))).toBeNull()
  expect(mockQuizSections.at(-1)!.quizzes.map(quiz => quiz.id)).toEqual(['quiz-poland'])
  // Редакция записи ещё может смениться с приходом каталога: метки «Продолжить» пока нет,
  // но место под неё уже держится — кнопка не сдвинет каталог.
  expect(testDom.screen.queryByRole('link', { name: /Продолжить игру/ })).toBeNull()
  expect(testDom.screen.getByTestId('games-resume-reserve')).toBeTruthy()
  expect(mockDeckPanels.at(-1)).toMatchObject({ resumable: false })

  mockCatalog = { ...mockCatalog, complete: true }
  rerender(createElement(WalkGamesScreen))
  expect(testDom.screen.getByRole('link', { name: 'Продолжить игру: Город на двоих' })).toBeTruthy()
  expect(mockDeckPanels.at(-1)).toMatchObject({ resumable: true })
})

it('offers two real alternatives and resets filters after an empty intersection (#4271)', () => {
  const { render, screen, fireEvent } = testDom
  render(createElement(WalkGamesScreen))
  fireEvent.click(screen.getByRole('button', { name: 'В машине' }))
  expect(screen.getByText('Найдено: 1')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Без интернета' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Вдвоём' }))
  expect(screen.getByText('Найдено: 0')).toBeTruthy()
  expect(screen.getAllByRole('button', { name: 'На прогулке' })).toHaveLength(2)
  expect(screen.getAllByRole('button', { name: 'Распечатать' })).toHaveLength(2)
  fireEvent.click(screen.getByRole('button', { name: 'Сбросить фильтры' }))
  expect(screen.getByText('Найдено: 4')).toBeTruthy()
})

it('does not present an unloaded game as playable offline (#4271)', () => {
  mockOnline = false
  mockQueryData.mockImplementation((key: string[]) => key.includes('quiz-poland') ? {} : undefined)
  testDom.render(createElement(WalkGamesScreen))
  expect(testDom.screen.getByRole('alert').textContent).toBe(translate('gamesStatic:catalogOffline'))
  expect(mockQuizSections.at(-1)?.quizzes.map(game => game.id)).toEqual(['quiz-poland'])
  expect(mockDeckPanels).toHaveLength(0)
  expect(testDom.screen.getAllByText('Нужен интернет')).toHaveLength(3)
  expect(testDom.screen.queryByRole('link', { name: /книжка/i })).toBeNull()
})


it('reacts to merged progress without remounting and only marks a matching edition (#4428)', () => {
  const { render, act } = testDom
  render(createElement(WalkGamesScreen))
  const quiz = mockQuizSections.at(-1)!.quizzes[0]
  expect(mockQuizSections.at(-1)!.completionLabel?.(quiz)).toBeUndefined()
  act(() => progressStore.getState().completeGame('guest', 'quiz:poland', 'old', 4, '2026-12-20T10:00:00Z'))
  expect(mockQuizSections.at(-1)!.completionLabel?.(quiz)).toBeUndefined()
  act(() => progressStore.getState().completeGame('guest', 'quiz:poland', '/poland.json', 8, '2026-12-20T10:00:00Z'))
  expect(mockQuizSections.at(-1)!.completionLabel?.(quiz)).toBe('Пройдено · 8/10')
  act(() => progressStore.getState().saveDeckView('guest', 'deck:adults', '/adults.json', 'round'))
  expect(mockDeckPanels.at(-1)?.resumable).toBe(true)
})

it('allows offline bingo only with a valid locale and edition-specific cached detail', () => {
  mockOnline = false
  const bingo: GameActivity = {
    ...mockManifestActivities[0], id: 'road-bingo', legacyId: '', origin: 'api', kind: 'bingo',
    title: 'Дорожное бинго', situations: ['car'],
  }
  mockCatalog.data = [bingo]
  const valid = { schemaVersion: 1, cards: [{
    id: 'all', title: 'Карточка', age: 'all',
    cells: Array.from({ length: 16 }, (_, index) => ({ text: `Предмет ${index}`, symbol: 'tree' })),
  }] }
  mockQueryData.mockReturnValue({ ...bingo, payload: valid, edition: bingo.edition + 1 })
  const { rerender } = testDom.render(createElement(WalkGamesScreen))
  expect(mockLinks).not.toContain('/games/road-bingo?from=catalog')
  mockQueryData.mockReturnValue({ ...bingo, payload: valid })
  rerender(createElement(WalkGamesScreen))
  expect(mockQueryData).toHaveBeenCalledWith(['games', 'activity', 'road-bingo', 'ru'])
  expect(mockLinks).toContain('/games/road-bingo?from=catalog')
})

it('links a published hunt from the online hub but does not claim cached hunts work offline', () => {
  const hunt: GameActivity = {
    ...mockManifestActivities[0], id: 'hunt-kolozha', legacyId: '', origin: 'api', kind: 'hunt',
    title: 'Детали Коложи', summary: 'Найди деталь на месте.', situations: ['walk'], worksOffline: false,
  }
  mockCatalog.data = [hunt]
  const { rerender } = testDom.render(createElement(WalkGamesScreen))
  expect(mockLinks).toContain('/games/hunt-kolozha?from=catalog')
  expect(testDom.screen.getByRole('heading', { level: 2, name: translate('gamesStatic:huntKind') })).toBeTruthy()
  expect(testDom.screen.getByRole('heading', { level: 3, name: 'Детали Коложи' })).toBeTruthy()
  mockLinks.length = 0
  mockOnline = false
  mockQueryData.mockReturnValue(hunt)
  rerender(createElement(WalkGamesScreen))
  expect(mockLinks).not.toContain('/games/hunt-kolozha?from=catalog')
  expect(testDom.screen.getByText('Нужен интернет')).toBeTruthy()
})


it('restores a shared selection without pushing an unrelated route, lets filter changes update the current URL and resets all catalog keys (#4547)', () => {
  mockParams = { situation: 'car', mechanic: 'quiz', sort: 'duration' }
  const { render, screen, fireEvent } = testDom
  render(createElement(WalkGamesScreen))
  expect(screen.getByText(translate('gamesStatic:catalogFound', { count: '1' }))).toBeTruthy()
  expect(mockReplace).not.toHaveBeenCalled()
  expect(mockSetParams).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: translate('gamesStatic:catalogReset') }))
  expect(mockSetParams).toHaveBeenLastCalledWith({
    q: undefined, mechanic: undefined, situation: undefined, audience: undefined, options: undefined, sort: undefined,
  })
  expect(mockReplace).not.toHaveBeenCalled()
})

it('renders ascending known duration and labels the unknown mini-game last (#4548)', () => {
  mockParams = { sort: 'duration' }
  const base = { ...mockManifestActivities[0], origin: 'api' as const, kind: 'mini-game' as const, engine: 'memory' as const }
  mockCatalog.data = [
    { ...base, id: 'unknown-game', title: 'Unknown game', minutes: { min: null, max: null } },
    { ...base, id: 'long-game', title: 'Long game', minutes: { min: 25, max: 45 } },
    { ...base, id: 'short-game', title: 'Short game', minutes: { min: 5, max: 12 } },
  ]
  const { render, screen } = testDom
  render(createElement(WalkGamesScreen))
  expect(screen.getAllByRole('heading', { level: 3 }).map(node => node.textContent)).toEqual([
    'Short game', 'Long game', 'Unknown game',
  ])
  expect(screen.getByText(translate('gamesStatic:catalogDurationUnknown'))).toBeTruthy()
})


it('ignores repeated malformed catalog params without re-render loops and follows a later URL selection', () => {
  mockParams = { q: ['one', 'two'], situation: ['car', 'walk'], mechanic: ['quiz', 'deck'] }
  const { render, screen } = testDom
  const view = render(createElement(WalkGamesScreen))
  expect(screen.getByText(translate('gamesStatic:catalogFound', { count: '4' }))).toBeTruthy()
  mockParams = { mechanic: 'quiz', situation: 'car' }
  view.rerender(createElement(WalkGamesScreen))
  expect(screen.getByText(translate('gamesStatic:catalogFound', { count: '1' }))).toBeTruthy()
  expect(mockSetParams).not.toHaveBeenCalled()
})


it('sorts mixed mechanics globally, not only within fixed sections (#4548)', () => {
  mockParams = { sort: 'duration' }
  const base = { ...mockManifestActivities[0], origin: 'api' as const, legacyId: '' }
  mockCatalog.data = [
    { ...base, id: 'quiz-long', title: 'Long quiz', minutes: { min: 40, max: 50 } },
    { ...base, id: 'quiz-unknown', title: 'Unknown quiz', minutes: { min: null, max: null } },
    { ...base, id: 'short-memory', kind: 'mini-game', engine: 'memory', title: 'Short memory', minutes: { min: 5, max: 9 } },
  ]
  const { render, screen } = testDom
  render(createElement(WalkGamesScreen))
  const short = screen.getByText('Short memory')
  const long = screen.getByText('Long quiz')
  const unknown = screen.getByText('Unknown quiz')
  expect(short.compareDocumentPosition(long) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(long.compareDocumentPosition(unknown) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(screen.getByText(translate('gamesStatic:catalogDurationUnknown'))).toBeTruthy()
})

it('does not claim zero total matches while catalog data is still provisional or fallback (#4545)', () => {
  mockParams = { q: 'a-game-not-in-manifest' }
  mockCatalog = { ...mockCatalog, complete: false }
  const { render, screen } = testDom
  const view = render(createElement(WalkGamesScreen))
  expect(screen.queryByText('Найдено: 0')).toBeNull()
  expect(screen.queryByText(translate('gamesStatic:catalogNoMatches'))).toBeNull()
  expect(screen.getByText(translate('gamesStatic:catalogPartialLoading', { count: '0' }))).toBeTruthy()
  mockCatalog = { ...mockCatalog, complete: true, coverage: 'partial' }
  view.rerender(createElement(WalkGamesScreen))
  expect(screen.queryByText('Найдено: 0')).toBeNull()
  expect(screen.getByText(translate('gamesStatic:catalogPartialError', { count: '0' }))).toBeTruthy()
  expect(screen.getByRole('button', { name: translate('gamesStatic:retry') })).toBeTruthy()
})

it('interleaves published kinds globally instead of keeping hunt ahead of shorter memory', () => {
  mockParams = { sort: 'duration' }
  const base = { ...mockManifestActivities[0], origin: 'api' as const, legacyId: '' }
  mockCatalog.data = [
    { ...base, id: 'long-hunt', kind: 'hunt', title: 'Long hunt', minutes: { min: 40, max: 50 } },
    { ...base, id: 'short-memory', kind: 'mini-game', engine: 'memory', title: 'Short memory', minutes: { min: 5, max: 9 } },
  ]
  const { render, screen } = testDom
  render(createElement(WalkGamesScreen))
  expect(screen.getAllByRole('heading', { level: 3 }).map(node => node.textContent)).toEqual(['Short memory', 'Long hunt'])
})
