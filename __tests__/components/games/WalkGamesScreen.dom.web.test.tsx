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
let mockCatalog: { data: GameActivity[] | undefined; isError: boolean; isPending: boolean; refetch: jest.Mock }

jest.mock('@/i18n/format', () => ({ ...jest.requireActual('@/i18n/format'), getActiveLocale: () => mockLocale }))

jest.mock('expo-router', () => ({ useLocalSearchParams: () => mockParams }))
jest.mock('@/components/seo/LazyInstantSEO', () => (props: Record<string, unknown>) => {
  mockSeo.push(props)
  return null
})
jest.mock('@/components/layout/ScreenHeaderContext', () => ({ useScreenHeader: () => undefined }))
jest.mock('@/components/layout/bottomChromeInset', () => ({ useScrollBottomPadding: () => 0, asBottomDimension: (value: number) => value }))
const mockLinks: string[] = []
jest.mock('@/components/ui/LinkPressable', () => ({ href }: { href: string }) => {
  mockLinks.push(href)
  return null
})
jest.mock('@/hooks/useHydrationReady', () => ({ useHydrationReady: () => true }))
jest.mock('@/components/games/useGameActivities', () => ({ useGameCatalog: () => mockCatalog }))
jest.doMock('@/components/games/GamesPdfButton', () => () => null)
const mockQuizScreens: { quiz?: GameActivity }[] = []
jest.doMock('@/components/games/RoadQuizScreen', () => (props: (typeof mockQuizScreens)[number]) => {
  mockQuizScreens.push(props)
  return null
})
const mockQuizSections: { quizzes: GameActivity[] }[] = []
jest.doMock('@/components/games/RoadQuizSection', () => (props: (typeof mockQuizSections)[number]) => {
  mockQuizSections.push(props)
  return null
})
const mockDeckPanels: { deck: GameActivity; onLeaveRound?: (id: string) => void; focusRequest?: number }[] = []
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
  mockCatalog = { data: mockManifestActivities, isError: false, isPending: false, refetch: jest.fn() }
})

afterEach(() => {
  testDom.cleanup()
  mockSeo.length = 0
  mockLinks.length = 0
  mockQuizScreens.length = 0
  mockQuizSections.length = 0
  mockDeckPanels.length = 0
  mockParams = {}
  mockLocale = 'ru'
  progressStore.setState({ byOwner: {} })
})

it('sets the games head on client navigation from the same static route entry as SSR (#4296)', () => {
  const expected = resolveStaticRouteSeo('/games', translate)!
  for (const params of [{}, { quiz: 'poland' }]) {
    mockParams = params
    testDom.render(createElement(WalkGamesScreen))
    expect(mockSeo.at(-1)).toMatchObject({
      title: expected.title,
      description: expected.description,
      canonical: 'https://metravel.by/games',
    })
    testDom.cleanup()
  }
  expect(expected.title).toBe(translate('gamesStatic:seoTitle'))
})

it('offers to continue a deck round left in progress at the top of the hub (#4297, #4274)', () => {
  const { render, screen, fireEvent } = testDom
  const empty = render(createElement(WalkGamesScreen))
  expect(screen.queryByRole('button', { name: /Продолжить игру/ })).toBeNull()
  empty.unmount()

  progressStore.getState().saveDeckView('guest', 'deck:adults', '/adults.json', 'round')
  render(createElement(WalkGamesScreen))
  const resume = screen.getByRole('button', { name: 'Продолжить игру: Город на двоих' })
  expect(resume.compareDocumentPosition(screen.getByRole('heading', { level: 2, name: translate('gamesStatic:walkTitle') })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(mockDeckPanels.at(-1)!.focusRequest).toBe(0)
  // Колода сама прокручивается к себе и принимает фокус (WalkDeckPanel, `focusRequest`).
  fireEvent.click(resume)
  expect(mockDeckPanels.at(-1)).toMatchObject({ focusRequest: 1 })
  fireEvent.click(resume)
  expect(mockDeckPanels.at(-1)).toMatchObject({ focusRequest: 2 })

  // #3731: ушёл из раунда к описанию — «Продолжить игру: <колода>» остаётся только у колоды.
  testDom.act(() => mockDeckPanels.at(-1)!.onLeaveRound!('adults'))
  expect(screen.queryByRole('button', { name: /Продолжить игру/ })).toBeNull()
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

  expect(mockQuizSections.at(-1)!.quizzes.map(quiz => quiz.id)).toEqual(['poland'])
  // Экран перерисовывается, когда готов владелец прогресса: важны колоды, а не число рендеров.
  expect([...new Set(mockDeckPanels.map(panel => panel.deck.id))]).toEqual(['adults'])
  // Задания маршрута открываются на странице своей статьи.
  expect([...new Set(mockLinks)]).toEqual(['/travels/nesvizh#description'])
  // Книжка показана с числом листов; отдельный лист в каталог первого выпуска не попадает.
  expect(testDom.screen.getAllByRole('heading', { level: 3 }).map(node => node.textContent)).toEqual(['Книжка'])
  expect(testDom.screen.getByText(translate('gamesStatic:bookFormat', { count: '4' }))).toBeTruthy()
})

it('opens a quiz by its catalog address or by the address of the first release (#4267)', () => {
  const fromApi: GameActivity = { ...mockManifestActivities[0], id: 'quiz-poland', origin: 'api' }
  mockCatalog = { ...mockCatalog, data: [fromApi] }
  for (const quiz of ['poland', 'quiz-poland']) {
    mockParams = { quiz }
    testDom.render(createElement(WalkGamesScreen))
    expect(mockQuizScreens.at(-1)!.quiz).toBe(fromApi)
    testDom.cleanup()
  }

  mockParams = { quiz: 'unknown' }
  testDom.render(createElement(WalkGamesScreen))
  expect(mockQuizScreens.at(-1)!.quiz).toBeUndefined()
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
