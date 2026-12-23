// #2134: блок — оптимистичный вырез, откат при ошибке, инвалидация реестра;
// разблокировка — мгновенное снятие из списка и возврат контента.
import React from 'react'
import { act, renderHook, waitFor } from '@testing-library/react-native'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

jest.mock('@/hooks/useQueryOwner', () => ({ useQueryOwner: () => '1' }))
jest.mock('@/utils/toast', () => ({ showToast: jest.fn() }))
jest.mock('@/api/userSafety', () => ({
  __esModule: true,
  blockUser: jest.fn(),
  unblockUser: jest.fn(),
  reportContent: jest.fn(),
  fetchReportReasons: jest.fn(() => Promise.resolve([])),
  fetchBlockedUsers: jest.fn(() => new Promise(() => {})),
}))

import { useBlockUser, useUnblockUser } from '@/hooks/useUserSafety'
import { blockUser, unblockUser } from '@/api/userSafety'
import {
  installBlockedAuthorGuard,
  resetBlockedAuthorStateForTests,
} from '@/api/blockSensitiveQueries'
import { queryKeys } from '@/api/queryKeys'
import { showToast } from '@/utils/toast'

const BLOCKED = 7
const nearKey = queryKeys.travelsNear(1)
const profileKey = queryKeys.userProfile(String(BLOCKED))
const blockedKey = queryKeys.myBlockedUsers('1')
// Refetch-only запись реестра: деталь статьи режет бэк (списки статей с #2169 вырезаются сразу).
const articlesKey = ['article', 5]
const favoritesKey = queryKeys.favorites('1')

const setup = (getOwner = () => '1') => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } })
  const stop = installBlockedAuthorGuard(qc, { getOwner })
  qc.setQueryData(nearKey, [{ id: 1, userIds: '7' }, { id: 2, userIds: '3' }])
  qc.setQueryData(profileKey, { user: BLOCKED, is_blocked_by_me: false })
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  )
  return { qc, stop, wrapper }
}

const deferred = () => {
  let resolve!: () => void
  let reject!: (error: unknown) => void
  const promise = new Promise<void>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

beforeEach(() => {
  jest.clearAllMocks()
  resetBlockedAuthorStateForTests()
})

describe('useBlockUser', () => {
  it('hides the author before the server answers and invalidates the registry on settle', async () => {
    const { qc, stop, wrapper } = setup()
    qc.setQueryData(articlesKey, { id: 5 })
    qc.setQueryData(favoritesKey, [{ id: 3 }])
    const request = deferred()
    ;(blockUser as jest.Mock).mockReturnValue(request.promise)
    const invalidate = jest.spyOn(qc, 'invalidateQueries')
    const { result } = await renderHook(() => useBlockUser(), { wrapper })

    await act(() => result.current.mutate(BLOCKED))
    await waitFor(() => expect((qc.getQueryData(nearKey) as any[]).map((t) => t.id)).toEqual([2]))
    expect((qc.getQueryData(profileKey) as any).is_blocked_by_me).toBe(true)
    expect(invalidate).not.toHaveBeenCalled()

    await act(async () => request.resolve())
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    const invalidatedRoots = invalidate.mock.calls.map(([filters]) => (filters as any)?.queryKey?.[0])
    expect(invalidatedRoots).toEqual(expect.arrayContaining(['travels', 'comments', 'travels-near', 'articles', 'user-blocked']))
    expect(invalidate.mock.calls.every(([filters]) => (filters as any)?.refetchType !== 'all')).toBe(true)
    // Refetch-only копия без наблюдателя сносится; вырезанная лента и офлайн-домен остаются.
    expect(qc.getQueryData(articlesKey)).toBeUndefined()
    expect(qc.getQueryData(favoritesKey)).toEqual([{ id: 3 }])
    expect((qc.getQueryData(nearKey) as any[]).map((t) => t.id)).toEqual([2])

    // Refetch после блока снова принёс автора — guard режет его.
    await act(() => {
      qc.setQueryData(nearKey, [{ id: 1, userIds: '7' }, { id: 2, userIds: '3' }])
    })
    expect((qc.getQueryData(nearKey) as any[]).map((t) => t.id)).toEqual([2])
    stop()
  })

  it('rolls the cache back and shows an error toast when the request fails', async () => {
    const { qc, stop, wrapper } = setup()
    qc.setQueryData(articlesKey, { id: 5 })
    ;(blockUser as jest.Mock).mockRejectedValue(new Error('network'))
    const { result } = await renderHook(() => useBlockUser(), { wrapper })

    await act(() => result.current.mutate(BLOCKED))
    await waitFor(() => expect(result.current.isError).toBe(true))
    // Сервер ничего не менял: кэш вне экрана не сносится (в том числе без сети).
    expect(qc.getQueryData(articlesKey)).toEqual({ id: 5 })

    expect((qc.getQueryData(nearKey) as any[]).map((t) => t.id)).toEqual([1, 2])
    expect((qc.getQueryData(profileKey) as any).is_blocked_by_me).toBe(false)
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }))

    // Откат держится: следующий ответ с автором не режется.
    await act(() => {
      qc.setQueryData(nearKey, [{ id: 1, userIds: '7' }])
    })
    expect(qc.getQueryData(nearKey)).toHaveLength(1)
    stop()
  })
})

it('does not roll back a previous owner snapshot or notify callbacks after an account switch', async () => {
  let owner = '1'
  const { qc, stop, wrapper } = setup(() => owner)
  const pending = deferred()
  ;(blockUser as jest.Mock).mockReturnValueOnce(pending.promise)
  const { result } = await renderHook(() => useBlockUser(), { wrapper })
  const callback = jest.fn()
  await act(() => result.current.mutate(BLOCKED, { onError: callback }))
  await waitFor(() => expect((qc.getQueryData(nearKey) as any[]).map(t => t.id)).toEqual([2]))
  owner = '2'
  qc.setQueryData(nearKey, [{ id: 99, userIds: '9' }])
  await act(async () => pending.reject(new Error('late rejection')))
  await waitFor(() => expect(result.current.isError).toBe(true))
  expect(qc.getQueryData(nearKey)).toEqual([{ id: 99, userIds: '9' }])
  expect(callback).not.toHaveBeenCalled()
  stop()
})

describe('useUnblockUser', () => {
  it('removes the user from the blocked list at once and refetches or drops stale copies on success', async () => {
    const { qc, stop, wrapper } = setup()
    qc.setQueryData(blockedKey, [{ id: 100, user: BLOCKED }, { id: 101, user: 9 }])
    expect((qc.getQueryData(nearKey) as any[]).map((t) => t.id)).toEqual([2])
    ;(unblockUser as jest.Mock).mockResolvedValue(undefined)
    const invalidate = jest.spyOn(qc, 'invalidateQueries')
    const { result } = await renderHook(() => useUnblockUser(), { wrapper })

    await act(() => result.current.mutate(String(BLOCKED)))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(qc.getQueryData(blockedKey)).toEqual([{ id: 101, user: 9 }])
    expect((qc.getQueryData(profileKey) as any).is_blocked_by_me).toBe(false)
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['travels'], refetchType: 'active' })
    // Вырезанная копия без наблюдателя сносится, а не перечитывается залпом.
    expect(qc.getQueryData(nearKey)).toBeUndefined()

    await act(() => {
      qc.setQueryData(nearKey, [{ id: 1, userIds: '7' }])
    })
    expect(qc.getQueryData(nearKey)).toHaveLength(1)
    stop()
  })

  it('keeps content hidden during a pending unblock and releases only after success', async () => {
    const { qc, stop, wrapper } = setup()
    qc.setQueryData(blockedKey, [{ id: 100, user: BLOCKED }])
    let finish!: () => void
    ;(unblockUser as jest.Mock).mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve }))
    const { result } = await renderHook(() => useUnblockUser(), { wrapper })
    await act(() => result.current.mutate(BLOCKED))
    await waitFor(() => expect(unblockUser).toHaveBeenCalled())
    expect(qc.getQueryData(blockedKey)).toEqual([])
    qc.setQueryData(nearKey, [{ id: 1, userIds: '7' }])
    expect(qc.getQueryData(nearKey)).toEqual([])
    await act(async () => { finish() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    qc.setQueryData(nearKey, [{ id: 1, userIds: '7' }])
    expect(qc.getQueryData(nearKey)).toHaveLength(1)
    stop()
  })

  it('restores the block when unblocking fails', async () => {
    const { qc, stop, wrapper } = setup()
    qc.setQueryData(blockedKey, [{ id: 100, user: BLOCKED }])
    ;(unblockUser as jest.Mock).mockRejectedValue(new Error('network'))
    const { result } = await renderHook(() => useUnblockUser(), { wrapper })

    await act(() => result.current.mutate(BLOCKED))
    await waitFor(() => expect(result.current.isError).toBe(true))

    expect(qc.getQueryData(blockedKey)).toEqual([{ id: 100, user: BLOCKED }])
    expect((qc.getQueryData(profileKey) as any).is_blocked_by_me).toBe(true)
    await act(() => {
      qc.setQueryData(nearKey, [{ id: 1, userIds: '7' }])
    })
    expect(qc.getQueryData(nearKey)).toEqual([])
    stop()
  })
})
