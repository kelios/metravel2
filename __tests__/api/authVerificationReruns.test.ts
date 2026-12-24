import { apiClient } from '@/api/client'
import { fetchArticle } from '@/api/articles'
import { fetchFiltersMap } from '@/api/map/filters'
import { fetchAllCountriesOptimized, fetchFiltersCountryOptimized, fetchFiltersOptimized, clearFiltersCache } from '@/api/miscOptimized'
import { fetchPublicWithSession } from '@/api/publicFetchWithSession'
import { downloadTravelRouteFileBlob, listTravelRouteFiles } from '@/api/travelRoutes'
import { fetchWithTimeout } from '@/utils/fetchWithTimeout'
import { authTransitionAbort } from '@/utils/authTransition'

jest.mock('@/utils/fetchWithTimeout', () => ({ fetchWithTimeout: jest.fn() }))
jest.mock('@/services/offline/articleOfflineAdapter', () => ({ readArticleOffline: jest.fn(), saveArticleOffline: jest.fn() }))

const request = jest.mocked(fetchWithTimeout)
const answer = (body: unknown) => ({
  ok: true, status: 200, statusText: 'OK', headers: new Headers(),
  text: async () => JSON.stringify(body), json: async () => body,
}) as unknown as Response

const dictionaries = Object.fromEntries(
  ['categories', 'categoryTravelAddress', 'companions', 'complexity', 'month', 'over_nights_stay', 'sortings', 'transports'].map(key => [key, []]),
)

// #5435: экраны, которые читают API мимо React Query, переживают проверку сессии на уровне самого чтения.
describe('direct reads survive the start-up session check', () => {
  beforeEach(() => {
    clearFiltersCache()
    request.mockReset().mockRejectedValueOnce(authTransitionAbort())
  })
  afterEach(() => jest.restoreAllMocks())

  it('article page', async () => {
    request.mockResolvedValue(answer({ id: 9, name: 'Мир' }))
    await expect(fetchArticle(9, { throwOnError: true })).resolves.toMatchObject({ id: 9 })
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('map dictionary', async () => {
    request.mockResolvedValue(answer({ categories: [{ id: '43', name: 'Замок' }] }))
    await expect(fetchFiltersMap({ throwOnError: true })).resolves.toMatchObject({ categories: [{ id: '43', name: 'Замок' }] })
    expect(request).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['travel dictionary', () => fetchFiltersOptimized({ lang: 'ru' })],
    ['search countries', () => fetchFiltersCountryOptimized()],
    ['all countries', () => fetchAllCountriesOptimized()],
  ])('%s', async (name, read) => {
    request.mockResolvedValue(answer(name === 'travel dictionary' ? dictionaries : []))
    await expect(read()).resolves.toBeDefined()
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('route file', async () => {
    const download = jest.spyOn(apiClient, 'download')
      .mockRejectedValueOnce(authTransitionAbort())
      .mockResolvedValue({ blob: { text: async () => '<gpx/>' } } as never)
    await expect(downloadTravelRouteFileBlob(1, 2)).resolves.toMatchObject({ text: '<gpx/>' })
    expect(download).toHaveBeenCalledTimes(2)
  })

  it('route file list', async () => {
    const get = jest.spyOn(apiClient, 'get').mockRejectedValueOnce(authTransitionAbort()).mockResolvedValue([])
    await expect(listTravelRouteFiles(1)).resolves.toEqual([])
    expect(get).toHaveBeenCalledTimes(2)
  })

  it('stays canceled once the caller has left', async () => {
    const controller = new AbortController()
    controller.abort()
    await expect(fetchPublicWithSession('/x/', { signal: controller.signal }, 1000)).rejects.toMatchObject({ authTransitionCanceled: true })
    expect(request).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['a command', { method: 'POST' }, {}],
    ['a single-attempt read', {}, { retry: false as const }],
  ])('never replays %s', async (_name, init, policy) => {
    await expect(fetchPublicWithSession('/x/', init, 1000, policy)).rejects.toMatchObject({ authTransitionCanceled: true })
    expect(request).toHaveBeenCalledTimes(1)
  })
})
