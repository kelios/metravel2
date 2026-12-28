import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react-native'
import { useAuthStore } from '@/stores/authStore'
import { beginAuthPublication } from '@/utils/authTransition'
import { queryKeys } from '@/api/queryKeys'
import { applyAuthorBlock, installBlockedAuthorGuard, releaseAuthorBlock } from '@/api/blockSensitiveQueries'
import { fetchArticle, fetchArticleBySlug } from '@/api/articles'
import { articleRouteIdentity, useArticleRouteModel } from '@/hooks/useArticleRouteModel'
import { useArticleQuery } from '@/hooks/useArticleQuery'
import type { Article } from '@/types/types'

const mockHistory = jest.fn()
jest.mock('@/context/FavoritesContext', () => ({ useFavorites: () => ({ addToHistory: mockHistory }) }))
jest.mock('@/api/articles', () => ({ fetchArticle: jest.fn(), fetchArticleBySlug: jest.fn() }))

const detail = jest.mocked(fetchArticle)
const slug = jest.mocked(fetchArticleBySlug)
const story = { id: 8, slug: 'name-8', author_id: 79, name: 'Story', description: '<p>Story</p>' } as Article
const initialAuth = useAuthStore.getState()
let client: QueryClient

const wrapper = ({ children }: React.PropsWithChildren) =>
  <QueryClientProvider client={client}>{children}</QueryClientProvider>

beforeEach(() => {
  jest.resetAllMocks()
  client = new QueryClient()
  detail.mockResolvedValue(story)
})

afterEach(() => {
  client.clear()
  useAuthStore.setState(initialAuth)
})

it.each([
  ['12', '12', '12'], ['story', 'story', 'story'], [['%31%32-title#id', '9'], '12-title', '12'],
  [' old%2D8?track=2 ', 'old-8', '8'], ['invalid%zz', 'invalid%zz', 'invalid%zz'],
  [undefined, '', ''], [[], '', ''],
] as const)('normalizes %j once for all adapters', (raw, normalizedSlug, routeKey) => {
  expect(articleRouteIdentity(raw as string | string[] | undefined)).toEqual({ normalizedSlug, routeKey })
})

it('shares the article with the breadcrumb and tracks only the resolved canonical path', async () => {
  const view = await renderHook(() => ({
    page: useArticleRouteModel(['old%2D8', '9']), crumb: useArticleQuery('old-8'),
  }), { wrapper })
  await waitFor(() => expect(view.result.current.crumb.visible?.name).toBe('Story'))
  expect(view.result.current.page.articlePath).toBe('/article/name-8')
  expect(detail).toHaveBeenCalledTimes(1)
  expect(mockHistory).toHaveBeenCalledWith(expect.objectContaining({ url: '/article/name-8' }))
  await view.unmount()
})

it('cancels the old route and never starts a slug fallback after cancellation', async () => {
  let reject!: (e: Error) => void
  detail.mockImplementationOnce(() => new Promise((_, no) => { reject = no }))
  const view = await renderHook((id: string) => useArticleRouteModel(id), { initialProps: 'old-4', wrapper })
  await waitFor(() => expect(detail).toHaveBeenCalledTimes(1))
  const signal = detail.mock.calls[0][1]?.signal
  await view.rerender('8')
  expect(signal?.aborted).toBe(true)
  await act(async () => reject(new Error('late')))
  await waitFor(() => expect(view.result.current.article?.id).toBe(8))
  expect(slug).not.toHaveBeenCalled()
  await view.unmount()
})

it('does not publish another viewer’s history, SSR fallback, or cached result', async () => {
  useAuthStore.setState({ isAuthenticated: true, userId: '10', authReady: true })
  let resolve!: (article: Article) => void
  detail.mockImplementationOnce(() => new Promise(yes => { resolve = yes }))
    .mockResolvedValueOnce({ ...story, name: 'Viewer B' })
    .mockResolvedValueOnce({ ...story, name: 'Guest' })
  const view = await renderHook(() => useArticleRouteModel('alias', { article: story, routeKey: 'alias' }), { wrapper })
  await waitFor(() => expect(detail).toHaveBeenCalledWith(8, expect.anything()))
  expect(view.result.current.article).toBeNull()
  await act(async () => useAuthStore.setState({ userId: '11' }))
  await act(async () => resolve(story))
  await waitFor(() => expect(view.result.current.article?.name).toBe('Viewer B'))
  await act(async () => useAuthStore.setState({ isAuthenticated: false, userId: null }))
  await waitFor(() => expect(view.result.current.article?.name).toBe('Guest'))
  expect(mockHistory.mock.calls.map(([item]) => item.title)).toEqual(['Viewer B', 'Guest'])
  await view.unmount()
})

it('hides the page, SSR fallback and breadcrumb on optimistic or authoritative blocks, restoring on rollback', async () => {
  const dispose = installBlockedAuthorGuard(client, { getOwner: () => '10' })
  const view = await renderHook(() => ({
    page: useArticleRouteModel('8', { routeKey: '8', article: story }),
    crumb: useArticleQuery('8'),
  }), { wrapper })
  try {
    await waitFor(() => expect(view.result.current.crumb.visible?.id).toBe(8))
    await act(async () => applyAuthorBlock(client, 79))
    await waitFor(() => expect(view.result.current.page.isLoading).toBe(false))
    expect(view.result.current.crumb.visible).toBeNull()
    expect(view.result.current.page.article).toBeNull()
    await act(async () => releaseAuthorBlock(79))
    await waitFor(() => expect(view.result.current.crumb.visible?.id).toBe(8))
    await act(async () => { client.setQueryData(queryKeys.myBlockedUsers('10'), [{ user: 79 }]) })
    expect(view.result.current.crumb.visible).toBeNull()
    expect(view.result.current.page.article).toBeNull()
  } finally { await view.unmount(); dispose() }
})

it('waits for verification and drops the stale generation even for the same viewer', async () => {
  const view = await renderHook(() => useArticleRouteModel('8'), { wrapper })
  await waitFor(() => expect(view.result.current.article?.id).toBe(8))
  const start = () => beginAuthPublication('verification')
  let pending: ReturnType<typeof start> = null
  await act(async () => { pending = start() })
  const finish = () => pending?.finish(true)
  try {
    expect(view.result.current.article).toBeNull()
    expect(view.result.current.isLoading).toBe(true)
    expect(detail).toHaveBeenCalledTimes(1)
  } finally { await act(async () => finish()) }
  await waitFor(() => expect(view.result.current.article?.id).toBe(8))
  expect(detail).toHaveBeenCalledTimes(2)
  await view.unmount()
})

it.each(['8','name','old-7'])('reads only a public snapshot for %s when an offline launch cannot verify the owner', async param => {
  const { onlineManager } = jest.requireActual<typeof import('@tanstack/react-query')>('@tanstack/react-query')
  const offline = jest.requireActual<typeof import('@/services/offline/articleOfflineAdapter')>('@/services/offline/articleOfflineAdapter')
  const actual = jest.requireActual<typeof import('@/api/articles')>('@/api/articles')
  const cached = jest.spyOn(offline, 'readArticleOffline').mockImplementation(async id => id === 7 ? null : story)
  const online = onlineManager.isOnline()
  const verification = beginAuthPublication('verification')!
  verification.markVerificationUnavailable()
  verification.finish(false)
  onlineManager.setOnline(false)
  const view = await renderHook(() => useArticleRouteModel(param), { wrapper })
  try {
    await expect(actual.fetchArticle(8, { throwOnError: true })).resolves.toEqual(story)
    await waitFor(() => expect(view.result.current.isLoading).toBe(false))
    expect(view.result.current.article?.id).toBe(8)
    expect(cached).toHaveBeenCalledWith(param === '8' ? 8 : param)
    expect(detail).not.toHaveBeenCalled()
    expect(slug).not.toHaveBeenCalled()
    expect(mockHistory).not.toHaveBeenCalled()
  } finally {
    await view.unmount()
    cached.mockRestore()
    onlineManager.setOnline(online)
    beginAuthPublication('verification')?.finish(true)
  }
})
