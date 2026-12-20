import type React from 'react'

import { manifestToGameActivities, type GameActivity } from '@/components/games/gameActivity'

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
let mockParams: Record<string, string> = {}
let mockCatalog: { data: GameActivity[] | undefined; isPending: boolean; isError: boolean; refetch: jest.Mock }

jest.mock('expo-router', () => ({ useLocalSearchParams: () => mockParams, router: { push: jest.fn(), replace: jest.fn() } }))
jest.mock('@/components/seo/LazyInstantSEO', () => (props: Record<string, unknown>) => {
  mockSeo.push(props)
  return null
})
jest.mock('@/components/layout/ScreenHeaderContext', () => ({ useScreenHeader: () => undefined }))
jest.mock('@/components/layout/bottomChromeInset', () => ({
  ...jest.requireActual('@/components/layout/bottomChromeInset'),
  useScrollBottomPadding: () => 0, asBottomDimension: (value: number) => value,
}))
jest.mock('@/components/ui/LinkPressable', () => ({ href, children }: { href: string; children: React.ReactNode }) =>
  require('react').createElement('a', { href }, children))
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
jest.mock('@/components/games/gameActivityApi', () => ({
  ...jest.requireActual('@/components/games/gameActivityApi'),
  reportGameActivityEvent: (...args: unknown[]) => mockReport(...args),
}))
jest.mock('@/components/games/useGameActivities', () => ({
  useGameCatalog: () => mockCatalog,
  useGameActivity: () => ({ data: undefined, isPending: false, isError: true }),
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
  require('@/stores/gameProgressStore').useGameProgressStore.setState({ byOwner: {} })
})

afterEach(() => {
  testDom.cleanup()
  mockSeo.length = 0
  mockPdf.length = 0
  mockRouteTasks.length = 0
  mockReport.mockReset()
})

const show = (slug: string, loaderData: import('@/components/games/gameActivityRouteLoader').GameActivityLoaderPayload = null) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return testDom.render(createElement(QueryClientProvider, { client }, createElement(GameActivityScreen, { slug, loaderData })))
}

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

it('opens a deck as a playable round on its address', () => {
  const { screen, fireEvent } = testDom
  show('gorodskie-sledopyty')
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:play' }))
  expect(screen.getByTestId('walk-game-active-card').textContent).toContain('Первая')
  expect(screen.getByRole('button', { name: 'gamesStatic:complete' })).toBeTruthy()
})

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
