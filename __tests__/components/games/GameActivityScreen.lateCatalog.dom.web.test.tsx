import type React from 'react'

// #4306, дефект приёмки 20.12.2026: хаб `/games` (`manifestFirst`) запросил каталог, игрок
// перешёл на `/games/quiz-belarus`, страница открылась по детали каталога, раунд дошёл до
// второго вопроса — и ответ списка через 6 с (таймаут `GAMES_API_TIMEOUT_MS`) возвращал его
// к первому: список без каталога — это записи манифеста, у которых другая метка редакции.
// Здесь настоящие хуки каталога и кэш запросов; подменены только сеть и оболочка экрана.

let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let GameActivityScreen: typeof import('@/components/games/GameActivityScreen').default
let useGameCatalog: typeof import('@/components/games/useGameActivities').useGameCatalog
let QueryClientProvider: typeof import('@tanstack/react-query').QueryClientProvider
let QueryClient: typeof import('@tanstack/react-query').QueryClient

const revision = 'route-tasks-01-ac2549851e0c'
const root = `/travel-games-media/${revision}`
const manifest = {
  schemaVersion: 1, revision, coloringIndexUrl: `${root}/coloring-index.json`,
  collections: [], decks: [], routeTasks: [],
  quizzes: [{ id: 'belarus', dataUrl: `${root}/belarus.json` }, { id: 'world', dataUrl: `${root}/world.json` }],
}
const card = (slug: string, legacyId: string) => ({
  slug, legacy_id: legacyId, kind: 'quiz', engine: '', edition: 1,
  title: slug, summary: '', content_locale: 'ru', source_locale: 'ru', available_locales: ['ru'],
  language_neutral: false, audience: [], age_min: null, age_max: null, players_min: 1, players_max: null,
  situations: [], minutes_min: null, minutes_max: null, works_offline: false, plays_aloud: false, quiet_mode: false,
  cover_url: null, cover_origin: '', print_url: null, print_locale: null, country_codes: [],
})
const choices = [{ id: 'a', label: 'Сапеги' }, { id: 'b', label: 'Радзивиллы' }, { id: 'c', label: 'Огинские' }]
const question = (id: string, prompt: string) => ({
  id, prompt, choices, correctChoiceId: 'b', explanation: 'Объяснение.', sourceUrl: 'https://example.com/a',
})
const payload = {
  schemaVersion: 1, id: 'belarus', locale: 'ru', title: 'Беларусь',
  questions: [question('q-1', 'Первый вопрос'), question('q-2', 'Второй вопрос'), question('q-3', 'Третий вопрос')],
}
const detail = { ...card('quiz-belarus', 'belarus'), payload, bindings: [] }
const list = { count: 2, next: null, previous: null, results: [card('quiz-world', 'world'), card('quiz-belarus', 'belarus')] }

const json = (body: unknown) => ({ ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }), json: async () => body })

let settleList: { resolve: (value: unknown) => void; reject: (error: unknown) => void }
const mockApiGet = jest.fn()
jest.mock('@/utils/games/gameMediaLocation', () => jest.requireActual('@/utils/games/gameMediaLocation.web'))
jest.mock('@/api/client', () => ({
  apiClient: { get: (...args: unknown[]) => mockApiGet(...args), post: () => Promise.resolve(null) },
}))
const mockFetch = jest.fn()
jest.mock('@/utils/fetchWithTimeout', () => ({ fetchWithTimeout: (...args: unknown[]) => mockFetch(...args) }))
jest.mock('@/utils/analytics', () => ({ queueAnalyticsEvent: () => undefined, sendAnalyticsEvent: () => undefined }))
jest.mock('expo-router', () => ({ useLocalSearchParams: () => ({ from: 'catalog' }), router: { push: jest.fn(), replace: jest.fn() } }))
jest.mock('@/components/seo/LazyInstantSEO', () => () => null)
jest.mock('@/components/layout/ScreenHeaderContext', () => ({ useScreenHeader: (config: unknown) => config }))
jest.mock('@/components/layout/bottomChromeInset', () => ({
  ...jest.requireActual('@/components/layout/bottomChromeInset'),
  useScrollBottomPadding: () => 0, asBottomDimension: (value: number) => value,
}))
jest.mock('@/components/ui/LinkPressable', () => ({ href, children }: { href: string; children: React.ReactNode }) =>
  require('react').createElement('a', { href }, children))
jest.mock('@/i18n/LocaleProvider', () => ({
  ...jest.requireActual('@/i18n/LocaleProvider'),
  useTranslation: () => ({
    t: (key: string, params?: { current?: string }) => params?.current ? `${key} ${params.current}` : key,
  }),
}))

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@/utils/viewFocus', () => jest.requireActual('@/utils/viewFocus.web'))
  ;({ createElement } = require('react'))
  testDom = require('@testing-library/react/pure')
  ;({ QueryClientProvider, QueryClient } = require('@tanstack/react-query'))
  GameActivityScreen = require('@/components/games/GameActivityScreen').default
  ;({ useGameCatalog } = require('@/components/games/useGameActivities'))
  require('@/stores/authStore').useAuthStore.setState({ authReady: true, isAuthenticated: false, userId: null })
  HTMLElement.prototype.scrollIntoView = () => undefined
})

beforeEach(() => {
  require('@/stores/gameProgressStore').useGameProgressStore.setState({ byOwner: {} })
  mockApiGet.mockImplementation((path: string) => {
    if (path.startsWith('/games/activities/?')) return new Promise((resolve, reject) => { settleList = { resolve, reject } })
    if (path.startsWith('/games/activities/quiz-belarus/?')) return Promise.resolve(detail)
    return Promise.reject(new Error(`unexpected ${path}`))
  })
  mockFetch.mockImplementation(async (path: string) => {
    if (path === '/travel-games-media/manifest.json') return json(manifest)
    throw new Error(`no file ${path}`)
  })
})

afterEach(() => {
  testDom.cleanup()
  mockApiGet.mockReset()
  mockFetch.mockReset()
})

/** Хаб `/games`: его хук наполняет кэш каталога и показывает занятия манифеста до ответа. */
function Hub() {
  const { data } = useGameCatalog({ manifestFirst: true })
  return createElement('p', { 'data-testid': 'hub' }, data ? data.map(activity => activity.id).join(',') : '')
}

async function playUntilSecondQuestion() {
  const { screen, fireEvent, waitFor } = testDom
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const view = testDom.render(createElement(QueryClientProvider, { client }, createElement(Hub)))
  await waitFor(() => expect(screen.getByTestId('hub').textContent).toBe('quiz-belarus,quiz-world'))

  // Клиентский переход: loader'а нет, список каталога ещё в пути, деталь отвечает сразу.
  view.rerender(createElement(QueryClientProvider, { client },
    createElement(GameActivityScreen, { slug: 'quiz-belarus', loaderData: null })))
  fireEvent.click(await screen.findByRole('button', { name: 'gamesStatic:play' }))
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:safetyOk' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Сапеги' }))
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:quizNext' }))
  expect(screen.getByText('Второй вопрос')).toBeTruthy()
  expect(screen.getByText('gamesStatic:quizProgress 2')).toBeTruthy()
  return screen.getByTestId('game-round')
}

it.each([
  ['times out, leaving only the manifest records', () => settleList.reject(new Error('Request timeout'))],
  ['answers with the same records', () => settleList.resolve(list)],
])('keeps a started quiz round when the catalog list %s after the round began', async (_case, answer) => {
  const { screen, act } = testDom
  const round = await playUntilSecondQuestion()

  // Кэш запросов оповещает подписчиков макрозадачей: ждём, пока страница получит ответ списка.
  await act(async () => {
    answer()
    await new Promise(resolve => setTimeout(resolve, 50))
  })

  expect(screen.getByTestId('game-round')).toBe(round)
  expect(screen.getByText('Второй вопрос')).toBeTruthy()
  expect(screen.getByText('gamesStatic:quizProgress 2')).toBeTruthy()
  expect(screen.queryByText('gamesStatic:quizProgress 1')).toBeNull()
})

describe('content of the round is fixed for the page view (#4306)', () => {
  const { manifestToGameActivities: fromManifest } = jest.requireActual('@/components/games/gameActivity') as typeof import('@/components/games/gameActivity')
  const { keepGameContent } = jest.requireActual('@/components/games/useGameActivityPage') as typeof import('@/components/games/useGameActivityPage')
  const twin = fromManifest({ ...manifest, quizzes: [{ ...manifest.quizzes[0], meta: {} }] })[0]
  const shown = { ...twin, origin: 'api' as const, edition: 1, payloadUrl: null, payload }

  it('keeps the edition and content of the first record when a later one comes from the other source', () => {
    const later = { ...twin, title: 'Беларусь, уточнено', payload }
    expect(keepGameContent(shown, later)).toEqual({ ...later, origin: 'api', edition: 1, payloadUrl: null, payload })
  })

  it('takes a later record of the same edition as is and does not carry content to another activity', () => {
    const refined = { ...shown, title: 'Новое название', payload: null }
    expect(keepGameContent(shown, refined)).toBe(refined)
    const other = { ...twin, id: 'quiz-world', legacyId: 'world' }
    expect(keepGameContent(shown, other)).toBe(other)
    expect(keepGameContent(null, twin)).toBe(twin)
  })
})
