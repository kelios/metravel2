import { fetchArticleBySlug } from '@/api/articles'
import { fetchWithTimeout } from '@/utils/fetchWithTimeout'
import { safeJsonParse } from '@/utils/safeJsonParse'

jest.mock('@/utils/fetchWithTimeout', () => ({ fetchWithTimeout: jest.fn() }))
jest.mock('@/utils/safeJsonParse', () => ({ safeJsonParse: jest.fn() }))
jest.mock('@/services/offline/articleOfflineAdapter', () => ({
  readArticleOffline: jest.fn(async () => null),
  saveArticleOffline: jest.fn(),
}))

const request = jest.mocked(fetchWithTimeout)
const parse = jest.mocked(safeJsonParse)
const article = { id: 21, slug: 'harkiv-city-21', name: 'City' }
const read = (slug = 'kharkiv-city') => fetchArticleBySlug(slug, { throwOnError: true })

beforeEach(() => {
  jest.resetAllMocks()
  request.mockResolvedValueOnce({ ok: false, status: 503 } as Response)
    .mockResolvedValue({ ok: true, status: 200 } as Response)
})

it('preserves the unambiguous legacy spelling when the resolver is unavailable', async () => {
  parse.mockResolvedValue({ count: 1, results: [article] })
  await expect(read()).resolves.toEqual(article)
})

it('bounds broad search without fabricating a canonical 404', async () => {
  const unrelated = Array.from({ length: 100 }, (_, i) => ({ id: i + 1, name: 'Castle', slug: 'castle-' + (i + 1) }))
  request.mockImplementation(async url => ({ ok: true, status: 200, url } as Response))
  parse.mockImplementation(async response => {
    const page = Number(new URL(response.url).searchParams.get('page'))
    return { count: 100, results: unrelated.slice((page - 1) * 50, page * 50) }
  })
  await expect(read('a-kharkiv-travel-route-city')).rejects.not.toHaveProperty('status', 404)
  expect(request.mock.calls.slice(1)).toHaveLength(8)
  for (const [url, init, , policy] of request.mock.calls.slice(1)) {
    expect(url).toContain('perPage=50')
    expect(init?.signal).toBeDefined()
    expect(policy).toEqual({ retry: false })
  }
})

it.each([
  null, {}, { count: 2, results: [article] }, { next: 'page2', items: [article] },
  { total: -1, data: [article] }, { count: 1, results: [{ slug: article.slug }] },
])('does not redirect from a malformed or incomplete page %j', async payload => {
  parse.mockResolvedValue(payload)
  await expect(read()).rejects.toThrow()
  expect(request).toHaveBeenCalledTimes(2)
})

it('rejects a partial match if another candidate lookup fails', async () => {
  parse.mockResolvedValue([article])
  request.mockResolvedValueOnce({ ok: true, status: 200 } as Response)
    .mockResolvedValueOnce({ ok: false, status: 401 } as Response)
  await expect(read()).rejects.toThrow()
  expect(request).toHaveBeenCalledTimes(3)
})

it.each([401, 403, 410])('does not replace a terminal resolver status %s with a similar article', async status => {
  request.mockReset().mockResolvedValue({ ok: false, status } as Response)
  await expect(read()).rejects.toMatchObject({ status })
  // The canonical transport retries a 401 once as a guest. Neither attempt may use broad search.
  expect(request).toHaveBeenCalledTimes(status === 401 ? 2 : 1)
  for (const [url] of request.mock.calls) expect(url).toContain('/resolve-slug/')
})

it('does not guess when the direct endpoint fails after a canonical 404', async () => {
  request.mockReset().mockResolvedValueOnce({ ok: false, status: 404 } as Response)
    .mockRejectedValueOnce(new Error('offline'))
  await expect(read()).rejects.not.toHaveProperty('status', 404)
  expect(request).toHaveBeenCalledTimes(2)
})
