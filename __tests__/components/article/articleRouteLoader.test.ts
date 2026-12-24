/** @jest-environment node */
import type { ImmutableRequest } from 'expo-server'
import { loadArticleRoute } from '@/components/article/articleRouteLoader'

const realFetch = global.fetch
const oldEnv = { ...process.env }
const fetchMock = jest.fn()
const request = () => ({ signal: new AbortController().signal } as ImmutableRequest)
const ready = (location = '/article/demo-17', status = 204) => ({ status, ok: status === 204, headers: { get: () => location }, json: () => { throw new Error('Empty response') } })
const article = { id: 17, slug: 'demo-17', canonical_url: '/article/demo-17', publish: true, name: 'Public article', description: '<p>Legacy</p>', author_id: 1,
  rich_text: { description: { safe_html: '<p>Correct public body</p>', plain_text: 'Correct public body' } }, private_value: 'never expose' }
const detail = (data: unknown = article, status = 200) => ({ status, ok: status === 200, json: async () => data })

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = 'https://metravel.by'
  process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR = 'true'
  delete process.env.SSR_API_ORIGIN
  global.fetch = fetchMock
  fetchMock.mockReset().mockResolvedValueOnce(ready()).mockResolvedValueOnce(detail())
})
afterEach(() => { global.fetch = realFetch; process.env = { ...oldEnv } })

it('memoizes the authority and exact detail, projects only public fields and never follows redirects', async () => {
  const req = request()
  const [a, b] = await Promise.all([loadArticleRoute(req, { id: '17' }), loadArticleRoute(req, { id: '17' })])
  expect(a).toBe(b)
  expect(a?.article).toMatchObject({ id: 17, slug: 'demo-17', name: 'Public article', description: '<p>Correct public body</p>', author_id: 1 })
  expect(a?.article).not.toHaveProperty('private_value')
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['https://metravel.by/api/articles/document-readiness/17/', 'https://metravel.by/api/articles/17/'])
  for (const [, init] of fetchMock.mock.calls) expect(init).toMatchObject({ credentials: 'omit', redirect: 'error', headers: { Accept: 'application/json', 'X-Metravel-Render': 'ssr' } })
})
it.each(['https://other.invalid/article/demo-17', '//other.invalid/article/demo-17', '/article/../demo-17', '/article/demo-17?x=1', '/article/demo-0', '/article/demo-999999999999999999999', ''])('rejects invalid canonical authority (%s)', async location => {
  fetchMock.mockReset().mockResolvedValueOnce(ready(location))
  await expect(loadArticleRoute(request(), { id: 'demo' })).rejects.toMatchObject({ httpStatus: 503 })
  expect(fetchMock).toHaveBeenCalledTimes(1)
})
it.each([404, 503, 401, 403, 301, 200])('maps readiness HTTP %s truthfully', async status => {
  fetchMock.mockReset().mockResolvedValueOnce(ready('', status))
  await expect(loadArticleRoute(request(), { id: 'demo' })).rejects.toMatchObject({ httpStatus: status === 404 ? 404 : 503 })
})
it.each([{ ...article, id: 18 }, { ...article, slug: 'other-17' }, { ...article, canonical_url: '/article/17' }, { ...article, publish: false }, { ...article, name: '' }])('fails closed on inconsistent public detail', async wrong => {
  fetchMock.mockReset().mockResolvedValueOnce(ready()).mockResolvedValueOnce(detail(wrong))
  await expect(loadArticleRoute(request(), { id: 'demo' })).rejects.toMatchObject({ httpStatus: 503 })
})
it('does not convert a withdrawn detail or transport failure to authoritative 404', async () => {
  fetchMock.mockReset().mockResolvedValueOnce(ready()).mockResolvedValueOnce(detail(null, 404))
  await expect(loadArticleRoute(request(), { id: 'demo' })).rejects.toMatchObject({ httpStatus: 503 })
  fetchMock.mockReset().mockRejectedValueOnce(new Error('timeout'))
  await expect(loadArticleRoute(request(), { id: 'demo' })).rejects.toMatchObject({ httpStatus: 503 })
})
it('static export and invalid paths do not call production', async () => {
  await expect(loadArticleRoute(undefined, { id: '[id]' })).resolves.toBeNull()
  await expect(loadArticleRoute(request(), { id: '../private' })).rejects.toMatchObject({ httpStatus: 404 })
  expect(fetchMock).not.toHaveBeenCalled()
})
