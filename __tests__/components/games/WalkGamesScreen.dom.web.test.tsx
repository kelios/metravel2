import type React from 'react'

import { manifestToGameActivities, type GameActivity } from '@/components/games/gameActivity'
import { translate } from '@/i18n'
import { gamesStaticResources as ru } from '@/i18n/locales/ru/static/games_static'
import { resolveStaticRouteSeo } from '@/utils/seoRoutes/staticRoutes'

let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let WalkGamesScreen: typeof import('@/components/games/WalkGamesScreen.web').default
let progressStore: typeof import('@/stores/gameProgressStore').useGameProgressStore

const mockSeo: Record<string, unknown>[] = []
let mockParams: Record<string, string> = {}
let mockLocale = 'ru'
const mockManifestActivities = manifestToGameActivities({
  revision: 'test',
  coloringIndexUrl: '/coloring.json',
  quizzes: [{ id: 'poland', dataUrl: '/poland.json', meta: {} }],
  decks: [{ id: 'adults', dataUrl: '/adults.json', pdfUrl: '/adults.pdf', meta: {} }],
  routeTasks: [{
    id: 'route', travelId: 7, travelSlug: 'nesvizh', travelPath: '/travels/nesvizh', title: 'Наблюдения', locale: 'ru',
    dataUrl: '/route.json',
  }],
  collections: [{ id: 'book', title: 'Книжка', sheetCount: 4, pdfUrl: '/book.pdf' }],
}, [{ id: 'sheet', travelId: 7, placeTitle: 'Замок', previewUrl: '/sheet.webp', pdfUrl: '/sheet.pdf' }])
let mockCatalog: { data: GameActivity[] | undefined; isError: boolean; isPending: boolean; complete?: boolean; refetch: jest.Mock }
const mockCatalogArgs: unknown[][] = []

jest.mock('@/i18n/format', () => ({ ...jest.requireActual('@/i18n/format'), getActiveLocale: () => mockLocale }))

const mockReplace = jest.fn()
jest.mock('expo-router', () => ({ useLocalSearchParams: () => mockParams, router: { replace: (href: string) => mockReplace(href) } }))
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
const mockQuizSections: { quizzes: GameActivity[] }[] = []
jest.doMock('@/components/games/RoadQuizSection', () => (props: (typeof mockQuizSections)[number]) => {
  mockQuizSections.push(props)
  return null
})
const mockDeckPanels: { deck: GameActivity; resumable?: boolean }[] = []
jest.doMock('@/components/games/WalkDeckPanel', () => (props: (typeof mockDeckPanels)[number]) => {
  mockDeckPanels.push(props)
  return null
})

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ createElement } = require('react'))
  testDom = require('@testing-library/react/pure')
  WalkGamesScreen = require('@/components/games/WalkGamesScreen.web').default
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
  mockReplace.mockReset()
  progressStore.setState({ byOwner: {} })
})

// #4401: на телефоне строка шапки — h1, если экран не сказал, что h1 у него в содержании.
it('keeps one main heading: the hub h1 tells the screen header it is in the content', () => {
  testDom.render(createElement(WalkGamesScreen))
  const headings = testDom.screen.getAllByRole('heading', { level: 1 })
  expect(headings.map(node => node.textContent)).toEqual([translate('gamesStatic:title')])
  expect(mockHeaders.at(-1)).toMatchObject({ title: translate('gamesStatic:title'), titleInContent: true })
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
  expect(alwaysShown.filter(([, text]) => /русск/i.test(text))).toEqual([])
})

it('lists the playable kinds of the catalog and leaves single colouring sheets to their articles (#4267)', () => {
  testDom.render(createElement(WalkGamesScreen))

  expect(mockQuizSections.at(-1)!.quizzes.map(quiz => quiz.id)).toEqual(['quiz-poland'])
  // Экран перерисовывается, когда готов владелец прогресса: важны колоды, а не число рендеров.
  expect([...new Set(mockDeckPanels.map(panel => panel.deck.id))]).toEqual(['gorod-na-dvoih'])
  // #4272: задания маршрута открываются на своём адресе, со ссылкой на статью; #4410: карточка
  // книжки — тоже ссылка на её страницу, а PDF качается пилюлей рядом.
  expect([...new Set(mockLinks)]).toEqual(['/games/route?from=catalog', '/games/book?from=catalog'])
  expect(mockPdfButtons.find(props => props.accessibilityLabel === translate('gamesStatic:deckAction', {
    action: translate('gamesStatic:downloadBook'), deck: 'Книжка',
  }))).toMatchObject({ compact: true })
  // Книжка показана с числом листов; отдельный лист в каталог первого выпуска не попадает.
  expect(testDom.screen.getAllByRole('heading', { level: 3 }).map(node => node.textContent)).toContain('Книжка')
  expect(testDom.screen.queryByText('Замок')).toBeNull()
  expect(testDom.screen.getByText(translate('gamesStatic:bookFormat', { count: '4' }))).toBeTruthy()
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
  // Редакция записи ещё может смениться с приходом каталога: метки «Продолжить» пока нет.
  expect(testDom.screen.queryByRole('link', { name: /Продолжить игру/ })).toBeNull()
  expect(mockDeckPanels.at(-1)).toMatchObject({ resumable: false })

  mockCatalog = { ...mockCatalog, complete: true }
  rerender(createElement(WalkGamesScreen))
  expect(testDom.screen.getByRole('link', { name: 'Продолжить игру: Город на двоих' })).toBeTruthy()
  expect(mockDeckPanels.at(-1)).toMatchObject({ resumable: true })
})
