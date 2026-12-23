import { act, renderHook } from '@testing-library/react-native'
import { useCatalogComparison } from '@/components/listTravel/planning/useCatalogComparison'
import type { Travel } from '@/types/types'
import { getCatalogMatchScopeKey } from '@/utils/catalogMatchScope'

let mockOwner: string | null = null
let mockGeneration = 1
let mockTransition = 0
let mockTransitionBlocked = false
const mockRequest = jest.fn()
let mockBlocked = new Set<number>()
let mockBlockListener: (() => void) | undefined
jest.mock('@/stores/authStore', () => ({ getAuthSessionGeneration: () => mockGeneration,
  useAuthStore: { getState: () => ({ authReady: true, isAuthenticated: mockOwner !== null, userId: mockOwner }) } }))
jest.mock('@/utils/authTransition', () => ({ getAuthTransitionRevision: () => mockTransition, isAuthTransitionBlocked: () => mockTransitionBlocked }))
jest.mock('@/utils/authTokenStore', () => ({ getSessionWriteMark: () => 1 }))
jest.mock('@/api/client', () => ({ apiClient: { request: (...args: unknown[]) => mockRequest(...args) } }))
jest.mock('@/api/blockSensitiveQueries', () => ({ getBlockedAuthorIds: () => mockBlocked, travelAuthorIds: (travel: Travel) => [travel.user?.id],
  subscribeAuthorBlock: (fn: () => void) => { mockBlockListener = fn; return () => { mockBlockListener = undefined; }; } }))
const travel = (id: number, status: Travel['publication_status'] = 'published') => ({ id, name:`Route ${id}`, publication_status:status, user:{id}, number_days: id, transports: [1] } as Travel)
const rows = [travel(1), travel(2), travel(3), travel(4), travel(5,'draft')]
beforeEach(() => { mockOwner = null; mockGeneration = 1; mockTransition = 0; mockTransitionBlocked = false; mockBlocked = new Set(); mockRequest.mockReset(); })

it('no prefetch; exact two/three selected public GETs, max three, no draft selection', async () => {
  const { result } = await renderHook(() => useCatalogComparison('guest:results', true, null, rows, getCatalogMatchScopeKey()))
  await act(async () => { result.current.start() })
  for (const row of rows) await act(async () => { result.current.toggle(row) })
  expect(result.current.ids).toEqual([1,2,3]); expect(mockRequest).not.toHaveBeenCalled()
  mockRequest.mockImplementation(async (path: string, options: { beforeFetch: () => void }) => { options.beforeFetch(); return rows.find(row=>path===`/travels/${row.id}/`) })
  await act(async () => { await result.current.compare() })
  expect(mockRequest.mock.calls.map(([path])=>path)).toEqual(['/travels/1/','/travels/2/','/travels/3/'])
  expect(result.current.rows?.map(row=>row.id)).toEqual([1,2,3])
})

it('owner or visibility change while detail requests are pending never renders the old rows', async () => {
  const { result, rerender } = await renderHook(({ owner, context }) => useCatalogComparison(context, true, owner, rows, getCatalogMatchScopeKey()), { initialProps: { owner: null as string | null, context: 'guest' } })
  await act(async () => { result.current.start() })
  await act(async () => { result.current.toggle(rows[0]) })
  await act(async () => { result.current.toggle(rows[1]) })
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  mockRequest.mockImplementation(async (path: string) => { await held; return rows.find(row=>path===`/travels/${row.id}/`) })
  let pending!: Promise<void>
  await act(async () => { pending = result.current.compare(); })
  expect(mockRequest).toHaveBeenCalledTimes(2)
  mockOwner = '42'; mockGeneration++
  await rerender({ owner: '42', context: 'user:42' })
  await act(async () => { release(); await pending })
  expect(result.current.rows).toBeNull(); expect(result.current.ids).toEqual([])
  await act(async () => { result.current.start() })
  await act(async () => { result.current.toggle(rows[0]) })
  await act(async () => { result.current.toggle(rows[1]) })
  mockBlocked = new Set([1])
  await act(async () => { mockBlockListener?.() })
  expect(result.current.rows).toBeNull(); expect(result.current.ids).toEqual([])
})


it('aborts sibling detail GETs when a comparison request fails, then allows a retry', async () => {
  const { result } = await renderHook(() => useCatalogComparison('guest:results', true, null, rows, getCatalogMatchScopeKey()))
  await act(async () => { result.current.start() })
  await act(async () => { result.current.toggle(rows[0]) })
  await act(async () => { result.current.toggle(rows[1]) })
  let siblingSignal: AbortSignal | undefined
  mockRequest.mockImplementation((path: string, options: { signal: AbortSignal }) => {
    if (path === '/travels/1/') return Promise.reject(new Error('Unavailable'))
    siblingSignal = options.signal
    return new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(new Error('Aborted')), { once: true }))
  })
  await act(async () => { await result.current.compare() })
  expect(siblingSignal?.aborted).toBe(true)
  expect(result.current.failed).toBe(true); expect(result.current.loading).toBe(false); expect(result.current.rows).toBeNull()
  mockRequest.mockImplementation(async (path: string) => rows.find(row=>path===`/travels/${row.id}/`))
  await act(async () => { await result.current.compare() })
  expect(result.current.rows?.map(row=>row.id)).toEqual([1,2])
})


it('rejects a retained signed comparison after same-mark transition and never allows signed guest fallback', async () => {
  mockOwner = '42'
  const { result, rerender } = await renderHook(() => useCatalogComparison(`owner:${getCatalogMatchScopeKey()}`, true, '42', rows, getCatalogMatchScopeKey()))
  await act(async () => { result.current.start() })
  await act(async () => { result.current.toggle(rows[0]) })
  await act(async () => { result.current.toggle(rows[1]) })
  const stale = result.current.compare
  mockTransition++; mockTransitionBlocked = true
  await act(async () => { await stale() })
  expect(mockRequest).not.toHaveBeenCalled()
  mockTransitionBlocked = false; mockTransition++
  await rerender({})
  await act(async () => { await stale() })
  expect(mockRequest).not.toHaveBeenCalled()
  await act(async () => { result.current.start() })
  await act(async () => { result.current.toggle(rows[0]) })
  await act(async () => { result.current.toggle(rows[1]) })
  mockRequest.mockImplementation(async (path: string, options: { beforeFetch: () => void }) => {
    options.beforeFetch(); return rows.find(row=>path===`/travels/${row.id}/`)
  })
  await act(async () => { await result.current.compare() })
  expect(mockRequest).toHaveBeenCalledTimes(2)
  expect(mockRequest.mock.calls[0][1]).toMatchObject({ scopedMutation: true, headers: { 'X-MeTravel-Expected-Owner': '42' } })
  expect(mockRequest.mock.calls[0][1].skipAuth).not.toBe(true)
})


it('a retained old comparison callback cannot dispatch or commit after selection changes in the same context', async () => {
  const { result } = await renderHook(() => useCatalogComparison('guest:results', true, null, rows, getCatalogMatchScopeKey()))
  await act(async () => { result.current.start() })
  await act(async () => { result.current.toggle(rows[0]) })
  await act(async () => { result.current.toggle(rows[1]) })
  const stale = result.current.compare
  await act(async () => { result.current.toggle(rows[1]) })
  await act(async () => { result.current.toggle(rows[2]) })
  await act(async () => { await stale() })
  expect(mockRequest).not.toHaveBeenCalled()
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  mockRequest.mockImplementation(async (path: string) => { await held; return rows.find(row=>path===`/travels/${row.id}/`) })
  let pending!: Promise<void>
  await act(async () => { pending = result.current.compare() })
  expect(mockRequest.mock.calls.map(([path])=>path)).toEqual(['/travels/1/','/travels/3/'])
  await act(async () => { result.current.clear() })
  await act(async () => { release(); await pending })
  expect(result.current.rows).toBeNull()
  expect(result.current.ids).toEqual([])
})
