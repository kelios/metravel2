import { parseGameActivityCard } from '@/components/games/gameActivity'
import {
  collectTravelActivities, gameAssetSources, prepareGameActivities,
} from '@/services/offline/gameOfflineSources.native'
import type { Travel } from '@/types/types'

const mockApiGet = jest.fn()
const mockFetch = jest.fn()
jest.mock('@/api/client', () => ({ apiClient: { get: (...args: unknown[]) => mockApiGet(...args) } }))
jest.mock('@/utils/fetchWithTimeout', () => ({ fetchWithTimeout: (...args: unknown[]) => mockFetch(...args) }))

const base = '/travel-games-media/v1'
const origin = 'https://metravel.by'
const signal = new AbortController().signal
const quiz = { kind: 'quiz', slug: 'quiz-road', title: 'В дорогу', edition: 1, match_level: 'travel' }
const manifest = {
  schemaVersion: 1, revision: 'v1', coloringIndexUrl: base + '/index.json', collections: [],
  routeTasks: [{
    id: 'walk', travelId: 201, travelSlug: 'route', title: 'Маршрут', locale: 'ru', dataUrl: base + '/walk.json',
  }],
}
const sheet = {
  id: 'sheet', travelId: 201, placeTitle: 'Лист', previewUrl: base + '/sheet.webp', pdfUrl: base + '/sheet.pdf',
}
const json = (body: unknown) => ({
  ok: true, headers: new Headers({ 'content-type': 'application/json' }), json: async () => body,
})

beforeEach(() => {
  mockApiGet.mockReset()
  mockFetch.mockReset()
    .mockResolvedValueOnce(json(manifest))
    .mockResolvedValueOnce(json({ schemaVersion: 1, sheets: [sheet, { ...sheet, id: 'other', travelId: 133 }] }))
})

it('skips both sources for an article without games', async () => {
  await expect(collectTravelActivities({ id: 1234 } as Travel, signal)).resolves.toEqual([])
  expect(mockApiGet).not.toHaveBeenCalled()
  expect(mockFetch).not.toHaveBeenCalled()
})

it('respects quiet articles and the catalog language and context', async () => {
  mockApiGet.mockResolvedValue({ quiet: true, results: [quiz] })
  await expect(collectTravelActivities({ id: 201, activities_count: 1 } as Travel, signal)).resolves.toEqual([])
  expect(mockApiGet).toHaveBeenCalledWith(
    '/games/activities/for/?travel=201&lang=ru', expect.any(Number), { skipAuth: true, signal },
  )
})

it('selects only the article sheets, retains the matched route edition, and deduplicates all files', async () => {
  mockApiGet.mockResolvedValueOnce({
    results: [{ ...quiz, slug: 'walk', kind: 'route-tasks', legacy_id: 'walk' }, { ...quiz, match_level: 'universal' }],
  })
  const cards = await collectTravelActivities({ id: 201, activities_count: 2 } as Travel, signal)
  const games = await prepareGameActivities(cards, signal)
  expect(games.map(game => game.id)).toEqual(['walk', 'raskraska-sheet'])
  expect(mockApiGet).toHaveBeenCalledTimes(1)
  expect(gameAssetSources([...games, ...games])).toEqual([base + '/walk.json', sheet.pdfUrl, sheet.previewUrl]
    .map(id => ({ id, url: origin + id })))
})

it('never offers unvalidated bingo or the server-checked hunt as saved native activities', async () => {
  const hunt = { ...quiz, slug: 'hunt', kind: 'hunt' }
  const bingo = { ...quiz, slug: 'bingo', kind: 'bingo' }
  mockApiGet.mockResolvedValueOnce({ results: [hunt, bingo, { ...quiz, match_level: 'travel' }] })
  const cards = await collectTravelActivities({ id: 1234, activities_count: 3 } as Travel, signal)
  expect(cards.map(game => game.id)).toEqual(['quiz-road'])
  const unsupported = [hunt, bingo].map(entry => parseGameActivityCard(entry)!)
  expect(unsupported.map(game => game.kind)).toEqual(['hunt', 'bingo'])
  await expect(prepareGameActivities(unsupported, signal)).resolves.toEqual([])
  expect(mockApiGet).toHaveBeenCalledTimes(1)
})

it('reads the API payload for a standalone game and preserves an absolute PDF id', async () => {
  const payload = { schemaVersion: 1, questions: [] }
  const url = origin + '/travel-games-media/v1/cards.pdf'
  mockApiGet.mockResolvedValue({ ...quiz, payload, print_url: url })
  const card = parseGameActivityCard(quiz)!
  const games = await prepareGameActivities([{ ...card, payloadUrl: base + '/fallback.json' }], signal)
  expect(games[0]).toMatchObject({ payload, match: card.match, payloadUrl: null })
  expect(gameAssetSources(games)).toEqual([{ id: url, url }])
})

it('bounds concurrent detail requests and preserves the catalog order', async () => {
  const cards = Array.from({ length: 10 }, (_, index) => parseGameActivityCard({ ...quiz, slug: 'quiz-' + index })!)
  let pending = 0
  let peak = 0
  mockApiGet.mockImplementation(async (path: string) => {
    pending++
    peak = Math.max(peak, pending)
    await Promise.resolve()
    pending--
    return { ...quiz, slug: path.split('/')[3], payload: { schemaVersion: 1 } }
  })
  const prepared = await prepareGameActivities(cards, signal)
  expect(peak).toBeLessThanOrEqual(4)
  expect(prepared.map(card => card.id)).toEqual(cards.map(card => card.id))
})

it('falls back to the edition file on detail failure and never treats cancellation as fallback', async () => {
  const card = parseGameActivityCard(quiz)!
  const twin = { ...card, payloadUrl: base + '/fallback.json' }
  mockApiGet.mockRejectedValue(new Error('unavailable'))
  await expect(prepareGameActivities([twin], signal)).resolves.toEqual([twin])
  await expect(prepareGameActivities([card], signal)).rejects.toThrow('unavailable')
  const controller = new AbortController()
  controller.abort()
  await expect(prepareGameActivities([twin], controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
  expect(mockApiGet).toHaveBeenCalledTimes(2)
})

it.each([
  'file:///local.pdf', origin + '.example' + sheet.pdfUrl, base + '/../a.pdf', sheet.previewUrl, sheet.pdfUrl + '?token=x',
])('rejects unsafe or mismatched game asset %s', printUrl => {
  expect(() => gameAssetSources([{ ...parseGameActivityCard(quiz)!, printUrl }])).toThrow('OFFLINE_GAME_ASSET_INVALID')
})
