import React from 'react'
import { act, renderHook, waitFor } from '@testing-library/react-native'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { usePlaceRating } from '@/hooks/usePlaceRating'
import { useAuthStore } from '@/stores/authStore'
import { createOptimizedQueryClient } from '@/utils/reactQueryConfig'
import { authTransitionAbort, beginAuthPublication } from '@/utils/authTransition'
import { queryKeys } from '@/api/queryKeys'
import { getCatalogMatchScopeKey } from '@/utils/catalogMatchScope'
import type { PlaceRatingResponse } from '@/api/placeRating'
import { showToast } from '@/utils/toast'

const mockGet = jest.fn()
const mockRate = jest.fn()
jest.mock('@/api/placeRating', () => ({ getPlaceRating: (...args: unknown[]) => mockGet(...args), ratePlace: (...args: unknown[]) => mockRate(...args) }))
jest.mock('@/hooks/useRequireAuth', () => ({ useRequireAuth: () => ({ requireAuth: jest.fn() }) }))
// Keep the real auth-aware QueryClient; native host subscriptions are not part of this fixture.
jest.mock('@/utils/queryFocusManager', () => ({ setupQueryFocusManager: jest.fn() }))
jest.mock('@/utils/queryOnlineManager', () => ({ setupQueryOnlineManager: jest.fn() }))

jest.mock('@/utils/toast', () => ({ showToast: jest.fn() }))

const aggregate = { rating: 4, rating_count: 7, user_rating: 3 }
const setOwner = (owner: string | null) => {
  const transition = beginAuthPublication()!
  useAuthStore.setState({ authReady: true, isAuthenticated: !!owner, userId: owner })
  transition.finish(true)
}
const deferred = () => {
  let resolve!: (value: PlaceRatingResponse) => void
  const promise = new Promise<PlaceRatingResponse>(res => { resolve = res })
  return { promise, resolve }
}
const makeWrapper = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  return { wrapper, client }
}

describe('place rating exact session and target', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    setOwner('77')
    mockGet.mockResolvedValue(aggregate)
    mockRate.mockResolvedValue({ ...aggregate, user_rating: 5 })
  })

  it('does not expose late personal GET after A→B and does not infer a vote from a catalog hint', async () => {
    const old = deferred()
    mockGet.mockImplementationOnce(() => old.promise)
    mockGet.mockResolvedValueOnce({ rating: 4.1, rating_count: 7, user_rating: 2 })
    const { wrapper } = makeWrapper()
    const { result } = await renderHook(() => usePlaceRating({ placeId: 10, initialRating: 4, initialUserRating: 5 }), { wrapper })
    expect(result.current.userRating).toBeNull()
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(1))
    await act(() => setOwner('88'))
    await waitFor(() => expect(result.current.userRating).toBe(2))
    await act(() => old.resolve({ ...aggregate, user_rating: 5 }))
    expect(result.current.userRating).toBe(2)
  })

  it('deduplicates rapid mutation and ignores response after target and owner ABA', async () => {
    const pending = deferred()
    mockRate.mockImplementationOnce(() => pending.promise)
    const { wrapper, client } = makeWrapper()
    const { result, rerender } = await renderHook(({ placeId }) => usePlaceRating({ placeId }), { wrapper, initialProps: { placeId: 1 } })
    await waitFor(() => expect(result.current.userRating).toBe(3))
    const oldKey = queryKeys.placeRating(1, '77', getCatalogMatchScopeKey())
    const oldCallback = result.current.handleRate
    await act(() => { result.current.handleRate(4); result.current.handleRate(5) })
    await waitFor(() => expect(mockRate).toHaveBeenCalledTimes(1))
    await rerender({ placeId: 2 })
    await rerender({ placeId: 1 })
    await act(() => { setOwner('88'); setOwner('77') })
    const newKey = queryKeys.placeRating(1, '77', getCatalogMatchScopeKey())
    expect(newKey).not.toEqual(oldKey)
    await act(() => { oldCallback(5); pending.resolve({ ...aggregate, user_rating: 4 }) })
    expect(mockRate).toHaveBeenCalledTimes(1)
    expect(showToast).not.toHaveBeenCalled()
    expect(client.getQueryData(newKey)).not.toEqual({ ...aggregate, user_rating: 4 })
    await waitFor(() => expect(result.current.userRating).toBe(3))
  })

  it('does not use the #5435 automatic verification retry for a generation-bound private GET', async () => {
    mockGet.mockRejectedValueOnce(authTransitionAbort())
    const client = createOptimizedQueryClient(undefined, { enableStaticPrefetch: false })
    const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
    const { result, unmount } = await renderHook(() => usePlaceRating({ placeId: 10 }), { wrapper })
    await waitFor(() => expect(result.current.error?.name).toBe('AbortError'))
    expect(mockGet).toHaveBeenCalledTimes(1)
    await unmount()
    client.clear()
  })

  it('guest ignores own vote hint and compact authenticated mode skips GET but allows genuine POST', async () => {
    setOwner(null)
    const { wrapper } = makeWrapper()
    const { result } = await renderHook(() => usePlaceRating({ placeId: 10, initialRating: 4, initialCount: 7, initialUserRating: 5, enabled: false }), { wrapper })
    expect(result.current.userRating).toBeNull()
    expect(result.current.canRate).toBe(false)
    expect(mockGet).not.toHaveBeenCalled()
    await act(() => setOwner('77'))
    await waitFor(() => expect(result.current.canRate).toBe(true))
    await act(() => result.current.handleRate(5))
    await waitFor(() => expect(result.current.userRating).toBe(5))
    expect(mockGet).not.toHaveBeenCalled()
  })
})
