import { findArticleBySlugFallback, scoreArticleSlugSimilarity } from '@/api/articleSlugFallback'
import type { Article } from '@/types/types'

const candidate = (id: number, slug = 'harkiv-city') => ({ id, slug, name: 'City' } as Article)
const firstPage = [candidate(1), ...Array.from({ length: 49 }, (_, i) => candidate(i + 2, 'castle'))]

it('scores legacy spelling and URL candidates independently of transport', () => {
  expect(scoreArticleSlugSimilarity('kharkiv-city', candidate(1))).toBeCloseTo(1.3)
  expect(scoreArticleSlugSimilarity('kharkiv-city', { url: '/article/harkiv-city-1' } as Article)).toBeCloseTo(1.3)
  expect(scoreArticleSlugSimilarity('kharkiv-city', candidate(2, 'castle'))).toBe(0)
})

it.each(['', '%zz', '../city', 'city%20xx', '123'])('does not search malformed/empty input %s', async slug => {
  const search = jest.fn()
  await expect(findArticleBySlugFallback(slug, search)).resolves.toBeNull()
  expect(search).not.toHaveBeenCalled()
})

it('rejects ties across pages but not duplicates across spellings', async () => {
  const search = jest.fn().mockResolvedValue({ items: [candidate(1)], total: 1 })
    .mockResolvedValueOnce({ items: firstPage, total: 51 })
    .mockResolvedValueOnce({ items: [candidate(51)], total: 51 })
  await expect(findArticleBySlugFallback('kharkiv-city', search)).resolves.toBeNull()
  await expect(findArticleBySlugFallback('kharkiv-city', search)).resolves.toEqual(candidate(1))
})

it('forwards cancellation during pagination without leaking a partial match', async () => {
  const controller = new AbortController()
  const search = jest.fn().mockResolvedValueOnce({ items: firstPage, total: 51 })
    .mockImplementationOnce(() => { controller.abort(); return new Promise(() => {}) })
  await expect(findArticleBySlugFallback('kharkiv-city', search, controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
  expect(search.mock.calls[1][2].aborted).toBe(true)
  expect(search).toHaveBeenCalledTimes(2)
})

it('bounds all pages together even when the response body never resolves', async () => {
  jest.useFakeTimers()
  try {
    const search = jest.fn().mockImplementationOnce(() => {
      jest.advanceTimersByTime(6000)
      return Promise.resolve({ items: firstPage, total: 51 })
    }).mockImplementationOnce(() => new Promise(() => {}))
    const result = findArticleBySlugFallback('kharkiv-city', search)
    await jest.advanceTimersByTimeAsync(4000)
    await expect(result).resolves.toBeNull()
    expect(search.mock.calls[1][3]).toBe(4000)
    expect(search.mock.calls[1][2].aborted).toBe(true)
  } finally { jest.useRealTimers() }
})

it('rejects repeated pages within one query even when lengths add up to the advertised total', async () => {
  const search = jest.fn().mockResolvedValue({ items: firstPage, total: 100 })
  await expect(findArticleBySlugFallback('harkiv', search)).resolves.toBeNull()
  expect(search).toHaveBeenCalledTimes(2)
})
