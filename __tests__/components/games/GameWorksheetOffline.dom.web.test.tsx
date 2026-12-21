import type React from 'react'

let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let QueryClient: typeof import('@tanstack/react-query').QueryClient
let QueryClientProvider: typeof import('@tanstack/react-query').QueryClientProvider
let onlineManager: typeof import('@tanstack/react-query').onlineManager
let useGameActivityPage: typeof import('@/components/games/useGameActivityPage').useGameActivityPage

const master = 'https://metravel.by/travel-games-media/rev/navigator-a4.pdf'
const worksheet = {
  slug: 'worksheet-navigator', kind: 'worksheet', title: 'Navigator', edition: 1,
  content_locale: 'ru', print_locale: 'ru', print_url: master,
  payload: { schemaVersion: 1, worksheetType: 'navigator', contentLocale: 'ru', printVariants: {
    a4: { url: master, pageCount: 1 }, a5: { url: master.replace('a4', 'a5'), pageCount: 1 },
  } },
  bindings: [{ target_type: 'travel', target_id: '201', travel_slug: 'nesvizh-i-mir' }],
}
const deck = { slug: 'deck-test', kind: 'deck', title: 'Deck', edition: 1, payload: { schemaVersion: 1, cards: [] }, bindings: [] }
const mockGet = jest.fn()
const mockFetch = jest.fn()
jest.mock('@/api/client', () => ({ apiClient: { get: (...args: unknown[]) => mockGet(...args) } }))
jest.mock('@/utils/fetchWithTimeout', () => ({ fetchWithTimeout: (...args: unknown[]) => mockFetch(...args) }))
jest.mock('@/utils/games/gameMediaLocation', () => jest.requireActual('@/utils/games/gameMediaLocation.web'))

let online = true
let originalNavigator: PropertyDescriptor | undefined
const changeOnline = (value: boolean) => {
  online = value
  window.dispatchEvent(new Event(value ? 'online' : 'offline'))
}
const manifest = { schemaVersion: 1, revision: 'release-01', coloringIndexUrl: '/travel-games-media/release-01/index.json', collections: [], decks: [], routeTasks: [], quizzes: [] }
const json = (body: unknown) => ({ ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }), json: async () => body })
const detailCalls = (slug: string) => mockGet.mock.calls.filter(([url]) => (url as string).startsWith(`/games/activities/${slug}/?`)).length

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@/utils/games/worksheetOnline', () => jest.requireActual('@/utils/games/worksheetOnline.web'))
  ;({ createElement } = require('react'))
  testDom = require('@testing-library/react/pure')
  ;({ QueryClient, QueryClientProvider, onlineManager } = require('@tanstack/react-query'))
  ;({ useGameActivityPage } = require('@/components/games/useGameActivityPage'))
})
beforeEach(() => {
  online = true
  onlineManager.setOnline(true)
  originalNavigator = Object.getOwnPropertyDescriptor(navigator, 'onLine')
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online })
  mockGet.mockReset()
  mockFetch.mockReset().mockResolvedValue(json(manifest))
})
afterEach(() => {
  testDom.cleanup()
  onlineManager.setOnline(true)
  if (originalNavigator) Object.defineProperty(navigator, 'onLine', originalNavigator)
  else Reflect.deleteProperty(navigator, 'onLine')
})

it.each(['fresh', 'invalid-source', 'withdrawn'] as const)('hides a loaded worksheet offline and waits for a fresh %s response on reconnect', async (outcome) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: React.ReactNode }) => createElement(QueryClientProvider, { client }, children)
  let finish: (value: unknown) => void = () => undefined
  let rejectDetail: (error: unknown) => void = () => undefined
  mockGet.mockImplementation((url: string) => {
    if (url.startsWith('/games/activities/?')) return Promise.resolve({ count: 1, results: [worksheet] })
    if (url.startsWith(`/games/activities/${worksheet.slug}/?`)) {
      if (detailCalls(worksheet.slug) === 1) return Promise.resolve(worksheet)
      return new Promise((resolve, reject) => { finish = resolve; rejectDetail = reject })
    }
    return Promise.reject(new Error(`unexpected ${url}`))
  })
  const page = testDom.renderHook(() => useGameActivityPage(worksheet.slug, null), { wrapper })
  await testDom.waitFor(() => expect(page.result.current.state.status).toBe('found'))
  expect(detailCalls(worksheet.slug)).toBe(1)
  testDom.act(() => changeOnline(false))
  expect(page.result.current.state).toEqual({ status: 'needs_network' })
  expect(detailCalls(worksheet.slug)).toBe(1)
  testDom.act(() => changeOnline(true))
  // The old A4/A5 payload cannot reappear while the new detail remains pending.
  expect(page.result.current.state).toEqual({ status: 'loading' })
  await testDom.waitFor(() => expect(detailCalls(worksheet.slug)).toBe(2))
  await testDom.act(async () => {
    if (outcome === 'withdrawn') rejectDetail({ status: 404 })
    else finish(outcome === 'fresh' ? { ...worksheet, edition: 2 } : { ...worksheet, bindings: [] })
  })
  if (outcome === 'fresh') {
    await testDom.waitFor(() => expect(page.result.current.state).toMatchObject({ status: 'found', activity: { edition: 2 } }))
  } else {
    await testDom.waitFor(() => expect(page.result.current.state).toEqual({ status: 'not_found' }))
  }
  page.unmount()
  client.clear()
})

it('does not close a cached non-worksheet round when the same browser event arrives', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: React.ReactNode }) => createElement(QueryClientProvider, { client }, children)
  mockGet.mockImplementation((url: string) => Promise.resolve(url.startsWith('/games/activities/?') ? { count: 1, results: [deck] } : deck))
  const page = testDom.renderHook(() => useGameActivityPage(deck.slug, null), { wrapper })
  await testDom.waitFor(() => expect(page.result.current.state.status).toBe('found'))
  testDom.act(() => changeOnline(false))
  expect(page.result.current.state.status).toBe('found')
  page.unmount()
  client.clear()
})
