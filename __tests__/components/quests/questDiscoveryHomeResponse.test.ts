/** @jest-environment node */
// #3927: на главной квесты — вторичный блок. Публикация недоступна — документ главной
// отдаётся 200 без блока и не хранится; каталог, сценарий и хабы остаются отказом 503.
import { AsyncLocalStorage } from 'node:async_hooks'
import type { ImmutableRequest } from 'expo-server'
import { createNodeRequestScope } from 'expo-server/adapter/environment/node'
import type { RequestAPI } from 'expo-server/runtime/scope'
import { loadQuestDiscovery } from '@/components/quests/runtime/questDiscoveryLoader'
import { loader as homeLoader } from '@/app/(tabs)/index.web'
import { readQuestDiscoveryLoaderData } from '@/utils/questDiscoveryWire'
import { questPrivateSnapshot } from '../../fixtures/questPublicProjection'

// The route module is loaded for its loader only; the screen is not under test.
jest.mock('@/app/(tabs)/index.tsx', () => ({ __esModule: true, default: () => null, generateMetadata: () => ({}) }))
jest.mock('@/components/quests/runtime/QuestDiscoveryLoaderBoundary.web', () => ({ __esModule: true, default: () => null }))

// The same real request scope used by expo-server's Node HTTP adapter applies
// the loader's queued headers to the final Response. Only the API is mocked.
const store = new AsyncLocalStorage<RequestAPI>()
const run = createNodeRequestScope(store, { build: '', environment: 'production' })
const marker = 'X-Metravel-Quest-Discovery-State'
const quest = questPrivateSnapshot().catalog[0]
const envelope = (view: string) => ({ schema_version: 2, state: 'available', locale: 'ru', view, cities: [], countries: [],
  publication_id: 'a'.repeat(64), corpus_revision: 'b'.repeat(64), source_revision: 'c'.repeat(64), content_revision: 'd'.repeat(64),
  quests: [quest] })
const fetchMock = jest.fn()
const oldFetch = global.fetch
const oldEnv = {
  api: process.env.EXPO_PUBLIC_API_URL,
  transport: process.env.SSR_API_ORIGIN,
  ssr: process.env.EXPO_PUBLIC_QUEST_WEB_RUNTIME_SSR,
}
const expoRuntime = (globalThis as typeof globalThis & Record<symbol, { current: unknown }>)[Symbol.for('expoServerRuntime')]
const oldScope = expoRuntime.current

const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const renderHome = () => run(async (request) => {
  // The route loader and a second reader share a signal and one API result in a real render.
  const [payload, again] = await Promise.all([
    homeLoader(request as unknown as ImmutableRequest),
    loadQuestDiscovery(request as unknown as ImmutableRequest, 'home'),
  ])
  expect(again).toBe(payload)
  return Response.json(payload)
}, new Request('https://metravel.by/'))

const renderView = (view: 'catalog' | 'scenario', locale: 'ru' | 'en' = 'ru') => run(async (request) =>
  Response.json(await loadQuestDiscovery(request as unknown as ImmutableRequest, view, locale)),
new Request('https://metravel.by/quests'))

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = 'http://localhost:8000'
  process.env.EXPO_PUBLIC_QUEST_WEB_RUNTIME_SSR = 'true'
  delete process.env.SSR_API_ORIGIN
  global.fetch = fetchMock
  fetchMock.mockReset().mockImplementation(async (url: string) =>
    answer(200, envelope(new URL(url).searchParams.get('view')!)))
})

afterAll(() => {
  global.fetch = oldFetch
  for (const [name, value] of Object.entries({
    EXPO_PUBLIC_API_URL: oldEnv.api,
    SSR_API_ORIGIN: oldEnv.transport,
    EXPO_PUBLIC_QUEST_WEB_RUNTIME_SSR: oldEnv.ssr,
  })) {
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
  }
  store.disable()
  expoRuntime.current = oldScope
})

describe('home quest discovery loader → renderer response', () => {
  it.each([
    ['publication 503', () => answer(503, { schema_version: 2, state: 'temporary_failure', error_code: 'publication_unavailable' })],
    ['bare gateway 503', () => new Response('<html>503</html>', { status: 503 })],
    ['withdrawn 404', () => answer(404, {})],
    ['another view in the answer', () => answer(200, envelope('catalog'))],
    ['invalid JSON', () => new Response('{', { status: 200 })],
  ])('keeps the home document on %s: 200 without quests, never stored', async (_name, failure) => {
    fetchMock.mockResolvedValueOnce(failure())
    const response = await renderHome()
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(response.headers.get(marker)).toBe('degraded')
    // The route boundary keeps the server-rendered home layout and seeds no quests.
    const data = readQuestDiscoveryLoaderData(await response.json())
    expect(data).toMatchObject({ view: 'home', locale: 'ru', quests: [], cities: [], countries: [] })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:8000/api/quests/web/discovery/?lang=ru&view=home')
  })

  it('keeps the home document when the API is unreachable', async () => {
    fetchMock.mockRejectedValueOnce(new Error('API unavailable'))
    const response = await renderHome()
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(response.headers.get(marker)).toBe('degraded')
    expect(readQuestDiscoveryLoaderData(await response.json())?.quests).toEqual([])
  })

  it('serves the published quests with unchanged headers when the publication is available', async () => {
    const response = await renderHome()
    expect(response.status).toBe(200)
    expect(response.headers.has('Cache-Control')).toBe(false)
    expect(response.headers.has(marker)).toBe(false)
    const payload = await response.json()
    expect(payload).not.toHaveProperty('degraded')
    expect(readQuestDiscoveryLoaderData(payload)).toMatchObject({ view: 'home', publication_id: 'a'.repeat(64),
      quests: [{ quest_id: quest.quest_id }] })
  })

  it.each([['catalog', 'ru'], ['scenario', 'ru'], ['catalog', 'en']] as const)(
    'still refuses the %s page (%s) with 503 and no degraded marker', async (view, locale) => {
      fetchMock.mockResolvedValueOnce(answer(503, {}))
      await expect(renderView(view, locale)).rejects.toMatchObject({ httpStatus: 503 })
    })

  it('isolates an interleaved healthy render and the next healthy render from a degraded render', async () => {
    let release!: (value: Response) => void
    fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => { release = resolve }))
    const degraded = renderHome()
    // The first memoized fetch starts after the route's dynamic import.
    while (!release) await new Promise((resolve) => setImmediate(resolve))
    const healthy = renderHome()
    release(answer(503, {}))
    const [failedResponse, healthyResponse] = await Promise.all([degraded, healthy])
    expect(failedResponse.headers.get(marker)).toBe('degraded')
    expect(healthyResponse.headers.has(marker)).toBe(false)
    expect(healthyResponse.headers.has('Cache-Control')).toBe(false)
    expect((await renderHome()).headers.has(marker)).toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('does not touch the response when the quest SSR runtime is off', async () => {
    process.env.EXPO_PUBLIC_QUEST_WEB_RUNTIME_SSR = 'false'
    const response = await renderHome()
    expect(await response.json()).toBeNull()
    expect(response.headers.has(marker)).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
