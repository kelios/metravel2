import React from 'react'
import { renderHook, act, waitFor } from '@testing-library/react-native'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { getUserQuestReview, submitQuestReview } from '@/api/questReview'
import { apiClient } from '@/api/client'
import { useAuthStore } from '@/stores/authStore'
import { useQuestReview } from '@/hooks/useQuestReview'
import { trackQuestReviewSubmit } from '@/utils/questReviewAnalytics'
import { createOptimizedQueryClient } from '@/utils/reactQueryConfig'
import { authTransitionAbort } from '@/utils/authTransition'
import { getCatalogMatchScopeKey } from '@/utils/catalogMatchScope'
import { queryKeys } from '@/api/queryKeys'

let mockAuthState: { isAuthenticated: boolean; userId: string | null } = {
  isAuthenticated: true,
  userId: '77',
}

// Keep the real auth-aware QueryClient; native host subscriptions are not part of this fixture.
jest.mock('@/utils/queryFocusManager', () => ({ setupQueryFocusManager: jest.fn() }))
jest.mock('@/utils/queryOnlineManager', () => ({ setupQueryOnlineManager: jest.fn() }))

jest.mock('@/api/client', () => ({
  apiClient: {
    request: jest.fn(),
  },
  ApiError: class ApiError extends Error {
    status: number
    data: unknown

    constructor(status: number, message?: string, mockData?: unknown) {
      super(message ?? String(status))
      this.status = status
      this.data = mockData
      this.name = 'ApiError'
    }
  },
}))

jest.mock('@/utils/logger', () => ({
  devError: jest.fn(),
}))

jest.mock('@/context/AuthContext', () => ({
  useAuth: () => mockAuthState,
}))

jest.mock('@/utils/questReviewAnalytics', () => ({
  trackQuestReviewSubmit: jest.fn(),
}))

const absentReview = () => new (jest.requireMock('@/api/client').ApiError)(404, 'Not found', { code: 'quest_review_absent' })
const mockPost = jest.fn()
const mockGet = jest.fn()
const scope = { owner: '77', beforeFetch: jest.fn() }
const mockRequests = () => {
  (apiClient.request as jest.Mock).mockImplementation((_path, options) => options.method === 'POST' ? mockPost(_path, options) : mockGet(_path, options))
}

describe('api/questReview', () => {
  beforeEach(() => {
    jest.resetAllMocks()
    mockRequests()
    mockAuthState = { isAuthenticated: true, userId: '77' }
    useAuthStore.setState({ userId: '77', isAuthenticated: true, authReady: true })
  })

  it('posts quest review with the current user id', async () => {
    const record = { id: 1, user: 77, quest: 42, rating: 5, liked: 'Сюжет', disliked: '' }
    const post = mockPost
    post.mockResolvedValue(record)

    await expect(
      submitQuestReview({
        questId: 42,
        rating: 5,
        liked: 'Сюжет',
        disliked: '',
      }, scope),
    ).resolves.toBe(record)

    expect(apiClient.request).toHaveBeenCalledWith('/quest-reviews/create-only/', expect.objectContaining({ method: 'POST', expectedStatus: 200, scopedMutation: true, headers: { 'X-MeTravel-Expected-Owner': '77', 'If-None-Match': '*' }, body: JSON.stringify({user: '77', quest: 42, rating: 5, liked: 'Сюжет', disliked: ''}) }))
  })

  it('only accepts the exact absence marker and requests a fresh owner read', async () => {
    mockGet.mockRejectedValueOnce(absentReview())
    await expect(getUserQuestReview(42, scope)).resolves.toBeNull()
    expect(apiClient.request).toHaveBeenCalledWith('/quests/quest42/review/users/77/', expect.objectContaining({
      method: 'GET', cache: 'no-store', scopedMutation: true, headers: { 'X-MeTravel-Expected-Owner': '77' },
    }))
  })

  it.each([undefined, null, {}, { detail: 'Not found' }, { code: 'other' }])(
    'does not treat an unmarked 404 as absence (%j)', async data => {
      const error = new (jest.requireMock('@/api/client').ApiError)(404, 'Not found', data)
      mockGet.mockRejectedValueOnce(error)
      await expect(getUserQuestReview(42, scope)).rejects.toBe(error)
      expect(mockPost).not.toHaveBeenCalled()
    },
  )

  it('does not fall back to the legacy upsert if the new route does not exist', async () => {
    const error = new (jest.requireMock('@/api/client').ApiError)(404)
    mockPost.mockRejectedValueOnce(error)
    await expect(submitQuestReview({ questId: 42, rating: 5, liked: '', disliked: '' }, scope)).rejects.toBe(error)
    expect(mockPost).toHaveBeenCalledTimes(1)
    expect(mockPost.mock.calls[0][0]).toBe('/quest-reviews/create-only/')
  })

  it.each([
    { id: 0 }, { id: 1.5 }, { liked: null }, { user: '77' }, { user: 12 }, { quest: 41 }, { rating: 4 }, { liked: 'Different' }, { disliked: 'Different' },
  ])('does not confirm malformed or nonmatching receipt (%j)', async overrides => {
    mockPost.mockResolvedValueOnce({ id: 5, user: 77, quest: 42, rating: 5, liked: 'Сюжет', disliked: '', ...overrides })
    await expect(submitQuestReview({ questId: 42, rating: 5, liked: 'Сюжет', disliked: '' }, scope)).rejects.toThrow()
    expect(mockPost).toHaveBeenCalledTimes(1)
  })

  it.each([0, 2.5, 6, Number.NaN])(
    'rejects invalid rating %s before calling the API',
    async (rating) => {
      await expect(
        submitQuestReview({
          questId: 42,
          rating,
          liked: '',
          disliked: '',
        }, scope),
      ).rejects.toThrow('от 1 до 5')

      expect(apiClient.request).not.toHaveBeenCalled()
    },
  )
})

// #1486: событие отправки отзыва должно сходиться со строками в базе, поэтому
// стреляет только подтверждённый сервером успех — не нажатие кнопки.
describe('hooks/useQuestReview analytics', () => {
  beforeEach(() => {
    jest.resetAllMocks()
    mockRequests()
    mockAuthState = { isAuthenticated: true, userId: '77' }
    useAuthStore.setState({ userId: '77', isAuthenticated: true, authReady: true })
    const get = mockGet
    get.mockRejectedValue(absentReview())
  })

  const makeWrapper = (client: QueryClient) =>
    function Wrapper({ children }: { children: React.ReactNode }) {
      return React.createElement(QueryClientProvider, { client }, children)
    }

  const renderReviewHook = async (client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) => ({
    client,
    ...await renderHook(
      () => useQuestReview({ questId: 42, questSlug: 'minsk-cmok', cityId: 'minsk' }),
      { wrapper: makeWrapper(client) },
    ),
  })

  it('sends quest_review_submit once the server confirms the save', async () => {
    const post = mockPost
    post.mockResolvedValue({ id: 1, user: 77, quest: 42, rating: 5, liked: 'Сюжет', disliked: '' })

    const { result } = await renderReviewHook()

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })

    await act(() => {
      result.current.submit({ rating: 5, liked: 'Сюжет', disliked: '' })
    })

    await waitFor(() => {
      expect(trackQuestReviewSubmit).toHaveBeenCalledTimes(1)
    })
    expect(trackQuestReviewSubmit).toHaveBeenCalledWith({
      questId: 'minsk-cmok',
      cityId: 'minsk',
      rating: 5,
      hasText: true,
    })
  })

  it('reports an empty review as text-free', async () => {
    const post = mockPost
    post.mockResolvedValue({ id: 2, user: 77, quest: 42, rating: 4, liked: '', disliked: '' })

    const { result } = await renderReviewHook()

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })

    await act(() => {
      result.current.submit({ rating: 4, liked: '', disliked: '' })
    })

    await waitFor(() => {
      expect(trackQuestReviewSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ rating: 4, hasText: false }),
      )
    })
  })

  it('updates personal data and invalidates public, detail, and catalog data after save', async () => {
    const post = mockPost
    post.mockResolvedValue({ id: 3, user: 77, quest: 42, rating: 5, liked: '', disliked: '' })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const invalidate = jest.spyOn(client, 'invalidateQueries')
    const { result } = await renderReviewHook(client)

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })

    await act(() => {
      result.current.submit({ rating: 5, liked: '', disliked: '' })
    })

    await waitFor(() => {
      expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.quests() })
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: queryKeys.questReviews('minsk-cmok'),
        exact: true,
      })
    })
    expect(client.getQueryData(queryKeys.questUserReview('77', 42, getCatalogMatchScopeKey()))).toEqual({
      id: 3,
      user: 77,
      quest: 42,
      rating: 5,
      liked: '',
      disliked: '',
    })
    expect(invalidate).not.toHaveBeenCalledWith({
      queryKey: queryKeys.questUserReview('77', 42, getCatalogMatchScopeKey()),
    })
  })

  it('does not reuse another account\'s cached review', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const otherReview = {
      id: 8,
      user: 12,
      quest: 42,
      rating: 1,
      liked: 'Другой пользователь',
      disliked: '',
    }
    client.setQueryData(queryKeys.questUserReview('12', 42, 'other-session'), otherReview)

    const { result } = await renderReviewHook(client)

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })
    expect(result.current.review).toBeNull()
    expect(client.getQueryData(queryKeys.questUserReview('12', 42, 'other-session'))).toEqual(otherReview)
  })

  it('keeps #5435 verification cancellation out of private review auto-rerun', async () => {
    mockGet.mockRejectedValueOnce(authTransitionAbort())
    const client = createOptimizedQueryClient(undefined, { enableStaticPrefetch: false })
    const { result, unmount } = await renderReviewHook(client)
    await waitFor(() => expect(result.current.hasLoadError).toBe(true))
    expect(mockGet).toHaveBeenCalledTimes(1)
    await unmount()
    client.clear()
  })

  it('blocks submit when the existing-review request fails unexpectedly', async () => {
    const get = mockGet
    const post = mockPost
    get.mockRejectedValue(new Error('network down'))

    const { result } = await renderReviewHook()

    await waitFor(() => {
      expect(result.current.hasLoadError).toBe(true)
    })

    await act(() => {
      result.current.submit({ rating: 5, liked: '', disliked: '' })
    })

    expect(post).not.toHaveBeenCalled()
  })

  it('does not fetch or submit personal data without an authenticated identity', async () => {
    mockAuthState = { isAuthenticated: false, userId: null }
    useAuthStore.setState({ isAuthenticated: false, userId: null, authReady: true })
    const get = mockGet
    const post = mockPost

    const { result } = await renderReviewHook()

    await act(() => {
      result.current.submit({ rating: 5, liked: '', disliked: '' })
    })

    expect(get).not.toHaveBeenCalled()
    expect(post).not.toHaveBeenCalled()
  })

  it('does not reuse a null from the old visibility-filtered cache protocol', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    client.setQueryData(['questUserReview', '77', 42, getCatalogMatchScopeKey()], null)
    mockGet.mockRejectedValue(new (jest.requireMock('@/api/client').ApiError)(404))
    const { result } = await renderReviewHook(client)
    await waitFor(() => expect(result.current.hasLoadError).toBe(true))
    await act(() => result.current.submit({ rating: 5, liked: '', disliked: '' }))
    expect(mockGet).toHaveBeenCalledTimes(1)
    expect(mockPost).not.toHaveBeenCalled()
  })

  it('reconciles an unknown failure before a deliberate retry; never retries automatically', async () => {
    const record = { id: 10, user: 77, quest: 42, rating: 5, liked: 'Сюжет', disliked: '' }
    let rejectRead!: (reason: unknown) => void
    const pendingRead = new Promise((_, reject) => { rejectRead = reject })
    mockGet.mockRejectedValueOnce(absentReview()).mockReturnValueOnce(pendingRead)
    mockPost.mockRejectedValueOnce(new Error('unknown receipt')).mockResolvedValueOnce(record)
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: 3 } } })
    const { result } = await renderReviewHook(client)
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    const retainedSubmit = result.current.submit
    const input = { rating: 5, liked: 'Сюжет', disliked: '' }
    await act(() => retainedSubmit(input))
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2))
    await act(() => retainedSubmit(input))
    expect(mockPost).toHaveBeenCalledTimes(1)
    expect(trackQuestReviewSubmit).not.toHaveBeenCalled()
    await act(() => rejectRead(absentReview()))
    await waitFor(() => expect(result.current.hasError).toBe(true))
    expect(result.current.submittedReview).toBeNull()
    await act(() => result.current.submit(input))
    await waitFor(() => expect(result.current.submittedReview).toEqual(record))
    expect(mockPost).toHaveBeenCalledTimes(2)
    expect(trackQuestReviewSubmit).toHaveBeenCalledTimes(1)
  })

  it('does not repeat a save when an existing record is found after the unknown response', async () => {
    const existing = { id: 99, user: 77, quest: 42, rating: 2, liked: 'Existing', disliked: '' }
    mockGet.mockRejectedValueOnce(absentReview()).mockResolvedValueOnce(existing)
    mockPost.mockRejectedValueOnce(new Error('unknown receipt'))
    const { result } = await renderReviewHook()
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    const retainedSubmit = result.current.submit
    const input = { rating: 5, liked: 'New', disliked: '' }
    await act(() => retainedSubmit(input))
    await waitFor(() => expect(result.current.review).toEqual(existing))
    await act(() => retainedSubmit(input))
    await act(() => result.current.submit(input))
    expect(mockPost).toHaveBeenCalledTimes(1)
    expect(result.current.submittedReview).toBeNull()
    expect(result.current.isSubmitted).toBe(false)
    expect(trackQuestReviewSubmit).not.toHaveBeenCalled()
  })

  it.each([new Error('read failed'), new (jest.requireMock('@/api/client').ApiError)(404)])(
    'does not retry after an unknown save when the reconciliation read is unconfirmed', async error => {
      mockGet.mockRejectedValueOnce(absentReview()).mockRejectedValueOnce(error)
      mockPost.mockRejectedValueOnce(new Error('unknown receipt'))
      const { result } = await renderReviewHook()
      await waitFor(() => expect(result.current.isLoading).toBe(false))
      const retainedSubmit = result.current.submit
      const input = { rating: 5, liked: '', disliked: '' }
      await act(() => retainedSubmit(input))
      await waitFor(() => expect(result.current.hasLoadError).toBe(true))
      await act(() => retainedSubmit(input))
      await act(() => result.current.submit(input))
      expect(mockPost).toHaveBeenCalledTimes(1)
      expect(trackQuestReviewSubmit).not.toHaveBeenCalled()
    },
  )

  it('does not reconcile or let a retained submit through a replaced session', async () => {
    let failPost!: (reason: unknown) => void
    mockPost.mockReturnValueOnce(new Promise((_, reject) => { failPost = reject }))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const invalidate = jest.spyOn(client, 'invalidateQueries')
    const { result } = await renderReviewHook(client)
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    const retainedSubmit = result.current.submit
    const input = { rating: 5, liked: '', disliked: '' }
    const oldKey = queryKeys.questUserReview('77', 42, getCatalogMatchScopeKey())
    await act(() => retainedSubmit(input))
    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1))
    await act(() => {
      mockAuthState = { isAuthenticated: true, userId: '88' }
      useAuthStore.setState({ userId: '88', isAuthenticated: true, authReady: true })
    })
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2))
    await act(() => failPost(new Error('old receipt')))
    await act(() => retainedSubmit(input))
    expect(mockPost).toHaveBeenCalledTimes(1)
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: oldKey, exact: true, refetchType: 'active' })
    expect(result.current.submittedReview).toBeNull()
    expect(trackQuestReviewSubmit).not.toHaveBeenCalled()
  })

  it('stays silent when the save fails', async () => {
    const post = mockPost
    post.mockRejectedValue(new Error('boom'))

    const { result } = await renderReviewHook()

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })

    await act(() => {
      result.current.submit({ rating: 3, liked: '', disliked: '' })
    })

    await waitFor(() => {
      expect(result.current.hasError).toBe(true)
    })
    expect(trackQuestReviewSubmit).not.toHaveBeenCalled()
  })
  it('binds draft confirmation only inside the actually accepted current POST, not duplicate or stale callback', async () => {
    let finish!: (value: { id: number; user: number; quest: number; rating: number; liked: string; disliked: string }) => void
    mockPost.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const { result } = await renderReviewHook()
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    const retainedSubmit = result.current.submit
    const input = { rating: 5, liked: 'text', disliked: '' }
    const confirmFirst = jest.fn(), confirmDuplicate = jest.fn()
    const prepareFirst = jest.fn(() => confirmFirst), prepareDuplicate = jest.fn(() => confirmDuplicate)
    await act(() => { retainedSubmit(input, prepareFirst); retainedSubmit(input, prepareDuplicate) })
    await waitFor(() => expect(finish).toBeDefined())
    expect(mockPost).toHaveBeenCalledTimes(1)
    expect(prepareFirst).toHaveBeenCalledTimes(1)
    expect(prepareDuplicate).not.toHaveBeenCalled()
    const saved = { id: 3, user: 77, quest: 42, ...input }
    await act(() => finish(saved))
    await waitFor(() => expect(confirmFirst).toHaveBeenCalledWith(saved))
    await act(() => retainedSubmit(input, prepareDuplicate))
    expect(prepareDuplicate).not.toHaveBeenCalled()
    expect(confirmDuplicate).not.toHaveBeenCalled()
    expect(mockPost).toHaveBeenCalledTimes(1)
  })

  it.each([{ id: 0 }, { rating: 4 }, { liked: 'different' }, { disliked: 'different' }])(
    'mismatched receipt %j never publishes success, analytics, photos or draft clear; only authoritative absence permits explicit retry', async patch => {
      const input = { rating: 5, liked: 'text', disliked: '' }
      const valid = { id: 9, user: 77, quest: 42, ...input }
      mockPost.mockResolvedValueOnce({ ...valid, ...patch }).mockResolvedValueOnce(valid)
      let finishRead!: (value: unknown) => void
      mockGet.mockRejectedValueOnce(absentReview())
        .mockImplementationOnce(() => new Promise((_resolve, reject) => { finishRead = reject }))
      const { result, client } = await renderReviewHook()
      await waitFor(() => expect(result.current.isLoading).toBe(false))
      const confirmDraft = jest.fn(), prepare = jest.fn(() => confirmDraft)
      await act(() => result.current.submit(input, prepare))
      await waitFor(() => expect(finishRead).toBeDefined())
      expect(result.current.isSubmitting).toBe(true)
      await act(() => result.current.submit(input, prepare))
      expect(mockPost).toHaveBeenCalledTimes(1)
      expect(result.current.submittedReview).toBeNull()
      expect(result.current.isSubmitted).toBe(false)
      expect(trackQuestReviewSubmit).not.toHaveBeenCalled()
      expect(confirmDraft).not.toHaveBeenCalled()
      await act(() => finishRead(absentReview()))
      await waitFor(() => expect(result.current.hasError).toBe(true))
      expect(client.getQueryData(queryKeys.questUserReview('77', 42, getCatalogMatchScopeKey()))).toBeNull()
      expect(result.current.isSubmitted).toBe(false)
      expect(result.current.submittedReview).toBeNull()
      expect(mockPost).toHaveBeenCalledTimes(1)
      await act(() => result.current.submit(input, prepare))
      await waitFor(() => expect(result.current.isSubmitted).toBe(true))
      expect(mockPost).toHaveBeenCalledTimes(2)
      expect(trackQuestReviewSubmit).toHaveBeenCalledTimes(1)
      expect(confirmDraft).toHaveBeenCalledTimes(1)
      expect(confirmDraft).toHaveBeenCalledWith(valid)
    },
  )

  it('existing authoritative review after uncertain POST is not a submission confirmation and blocks duplicate create', async () => {
    const input = { rating: 5, liked: 'text', disliked: '' }
    const existing = { id: 12, user: 77, quest: 42, rating: 3, liked: 'another device', disliked: '' }
    mockPost.mockResolvedValueOnce({ ...existing, rating: 4 })
    mockGet.mockRejectedValueOnce(absentReview()).mockResolvedValueOnce(existing)
    const { result } = await renderReviewHook()
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    const confirmation = jest.fn()
    await act(() => result.current.submit(input, () => confirmation))
    await waitFor(() => expect(result.current.hasError).toBe(true))
    expect(result.current.review).toEqual(existing)
    expect(result.current.isSubmitted).toBe(false)
    expect(result.current.submittedReview).toBeNull()
    expect(confirmation).not.toHaveBeenCalled()
    expect(trackQuestReviewSubmit).not.toHaveBeenCalled()
    await act(() => result.current.submit(input, () => confirmation))
    expect(mockPost).toHaveBeenCalledTimes(1)
    expect(mockGet).toHaveBeenCalledTimes(2)
  })

  it('failed reconciliation cannot permit explicit POST until a later authoritative absence', async () => {
    const input = { rating: 5, liked: 'text', disliked: '' }
    mockPost.mockRejectedValueOnce(new Error('uncertain network'))
    mockGet.mockRejectedValueOnce(absentReview()).mockRejectedValueOnce(Error('read unavailable'))
    const { result } = await renderReviewHook()
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    await act(() => result.current.submit(input))
    await waitFor(() => expect(result.current.hasLoadError).toBe(true))
    await act(() => result.current.submit(input))
    expect(mockPost).toHaveBeenCalledTimes(1)
    mockGet.mockRejectedValueOnce(absentReview())
    await act(() => result.current.retryRead())
    await waitFor(() => expect(result.current.hasLoadError).toBe(false))
    expect(mockPost).toHaveBeenCalledTimes(1)
    expect(mockGet).toHaveBeenCalledTimes(3)
  })

})
