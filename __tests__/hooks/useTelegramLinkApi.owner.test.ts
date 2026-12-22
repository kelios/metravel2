import { useLayoutEffect } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { onlineManager } from '@tanstack/react-query'
import { useMyTelegramLink, useUpdateTelegramLink, useConfirmTelegramAuth, useStartTelegramAuth } from '@/hooks/useTelegramLinkApi'
import { captureSettingsOwnerScope } from '@/utils/settingsOwnerScope'
import { queryKeys } from '@/api/queryKeys'
import { dropQueryCacheForIdentityChange } from '@/api/identityQueryCache'
import { createQueryWrapper } from '../helpers/testQueryClient'

let mockOwner: string | null = '42'
let mockGeneration = 0
const mockReadTransport = jest.fn()
const mockPatchTransport = jest.fn()
const mockStartTransport = jest.fn()
const mockConfirmTransport = jest.fn()
jest.mock('@/stores/authStore', () => ({
  useAuthStore: { getState: () => ({ isAuthenticated: mockOwner !== null, userId: mockOwner }) },
  getAuthSessionGeneration: () => mockGeneration,
}))
jest.mock('@/hooks/useQueryOwner', () => ({ useQueryOwner: () => mockOwner }))
jest.mock('@/api/telegramLink', () => ({
  fetchMyTelegramLink: (beforeFetch: () => void) => {
    beforeFetch()
    return mockReadTransport(mockOwner)
  },
  updateTelegramLink: (input: unknown, beforeFetch: () => void) => {
    beforeFetch()
    return mockPatchTransport(input)
  },
  startTelegramAuth: (beforeFetch: () => void) => {
    beforeFetch()
    return mockStartTransport()
  },
  confirmTelegramAuth: (token: string, beforeFetch: () => void) => {
    beforeFetch()
    return mockConfirmTransport(token)
  },
}))

const link = (name: string) => ({
  telegramUsername: name, telegramUserId: null, telegramVerified: false, preferredMessenger: null,
})

const switchOwner = (owner: string | null) => { mockOwner = owner; mockGeneration += 1 }

describe('#4807 Telegram mutations', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockOwner = '42'
    mockGeneration = 0
  })
  afterEach(() => { onlineManager.setOnline(true) })

  it('does not resume paused A update/start/confirm under B', async () => {
    onlineManager.setOnline(false)
    const { queryClient, Wrapper } = createQueryWrapper()
    const { result, rerender } = renderHook(() => ({
      patch: useUpdateTelegramLink(), start: useStartTelegramAuth(), confirm: useConfirmTelegramAuth(),
    }), { wrapper: Wrapper })
    const scope = captureSettingsOwnerScope('42')!
    act(() => {
      result.current.patch.mutate({ input: { telegramUsername: 'synthetic-a' }, scope })
      result.current.start.mutate(scope)
      result.current.confirm.mutate({ token: 'synthetic-a', scope })
    })
    expect(mockPatchTransport).not.toHaveBeenCalled()
    expect(mockStartTransport).not.toHaveBeenCalled()
    expect(mockConfirmTransport).not.toHaveBeenCalled()
    switchOwner('43')
    rerender()
    onlineManager.setOnline(true)
    await act(async () => { await queryClient.resumePausedMutations() })
    expect(mockPatchTransport).not.toHaveBeenCalled()
    expect(mockStartTransport).not.toHaveBeenCalled()
    expect(mockConfirmTransport).not.toHaveBeenCalled()
    expect(queryClient.getQueryData(queryKeys.myTelegramLink('43'))).toBeUndefined()
  })

  it('late A update cannot populate B cache; same-owner B control writes only B', async () => {
    const { queryClient, Wrapper } = createQueryWrapper()
    queryClient.setQueryData(queryKeys.myTelegramLink('42'), link('a-original'))
    queryClient.setQueryData(queryKeys.myTelegramLink('43'), link('b-original'))
    let resolve!: (value: ReturnType<typeof link>) => void
    mockPatchTransport.mockReturnValueOnce(new Promise((done) => { resolve = done }))
    const { result, rerender } = renderHook(useUpdateTelegramLink, { wrapper: Wrapper })
    act(() => result.current.mutate({
      input: { telegramUsername: 'a-draft' }, scope: captureSettingsOwnerScope('42')!,
    }))
    await waitFor(() => expect(mockPatchTransport).toHaveBeenCalledTimes(1))
    switchOwner('43')
    rerender()
    await act(async () => { resolve(link('a-draft')) })
    await waitFor(() => expect(queryClient.getMutationCache().getAll()[0].state.status).toBe('success'))
    expect(queryClient.getQueryData(queryKeys.myTelegramLink('42'))).toEqual(link('a-original'))
    expect(queryClient.getQueryData(queryKeys.myTelegramLink('43'))).toEqual(link('b-original'))

    mockPatchTransport.mockResolvedValueOnce(link('b-draft'))
    await act(async () => { await result.current.mutateAsync({
      input: { telegramUsername: 'b-draft' }, scope: captureSettingsOwnerScope('43')!,
    }) })
    expect(queryClient.getQueryData(queryKeys.myTelegramLink('42'))).toEqual(link('a-original'))
    expect(queryClient.getQueryData(queryKeys.myTelegramLink('43'))).toEqual(link('b-draft'))
  })
})


describe('#4807 Telegram owner read recovery after identity cache sweep', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockReadTransport.mockReset()
    mockOwner = '42'
    mockGeneration = 0
  })

  it('rebuilds the B observer removed by the second identity sweep, not the old A query', async () => {
    const { queryClient, Wrapper } = createQueryWrapper()
    mockReadTransport.mockResolvedValueOnce(link('a-original'))
    const { result, rerender } = renderHook(useMyTelegramLink, { wrapper: Wrapper })
    await waitFor(() => expect(result.current.data).toEqual(link('a-original')))

    let releaseSweep!: () => void
    const delayedCredentials = new Promise<void>(resolve => { releaseSweep = resolve })
    let cleanup!: Promise<void>
    let resolveOldB!: (value: ReturnType<typeof link>) => void
    mockReadTransport
      .mockReturnValueOnce(new Promise(resolve => { resolveOldB = resolve }))
      .mockResolvedValueOnce(link('b-original'))
    act(() => {
      switchOwner('43')
      cleanup = dropQueryCacheForIdentityChange(queryClient, () => mockOwner === '43', delayedCredentials)
      rerender()
    })
    await waitFor(() => expect(mockReadTransport.mock.calls.map(([owner]) => owner)).toEqual(['42', '43']))
    expect(queryClient.getQueryCache().find({ queryKey: queryKeys.myTelegramLink('43'), exact: true })?.getObserversCount()).toBe(1)
    await act(async () => { releaseSweep(); await cleanup; resolveOldB(link('b-orphaned')) })
    await waitFor(() => expect(result.current.data).toEqual(link('b-original')))
    expect(queryClient.getQueryData(queryKeys.myTelegramLink('43'))).toEqual(link('b-original'))
    expect(queryClient.getQueryData(queryKeys.myTelegramLink('42'))).toBeUndefined()
    expect(mockReadTransport.mock.calls.map(([owner]) => owner)).toEqual(['42', '43', '43'])
  })

  it('recovers when the current query was removed before the passive listener mounted', async () => {
    const { queryClient, Wrapper } = createQueryWrapper()
    mockReadTransport.mockResolvedValue(link('a-original'))
    const { result } = renderHook(() => {
      const query = useMyTelegramLink()
      useLayoutEffect(() => {
        queryClient.removeQueries({ queryKey: queryKeys.myTelegramLink('42'), exact: true })
      }, [])
      return query
    }, { wrapper: Wrapper })
    await waitFor(() => expect(result.current.data).toEqual(link('a-original')))
    expect(queryClient.getQueryData(queryKeys.myTelegramLink('42'))).toEqual(link('a-original'))
  })

  it('never restores an old or guest query after owner change or unmount', async () => {
    const { queryClient, Wrapper } = createQueryWrapper()
    mockReadTransport.mockResolvedValue(link('a-original'))
    const { rerender, unmount } = renderHook(useMyTelegramLink, { wrapper: Wrapper })
    await waitFor(() => expect(mockReadTransport).toHaveBeenCalledTimes(1))
    act(() => {
      queryClient.removeQueries({ queryKey: queryKeys.myTelegramLink('42'), exact: true })
      switchOwner(null)
      rerender()
    })
    await act(async () => {})
    expect(mockReadTransport.mock.calls.map(([owner]) => owner)).toEqual(['42'])
    expect(queryClient.getQueryData(queryKeys.myTelegramLink('42'))).toBeUndefined()
    switchOwner('43')
    rerender()
    await waitFor(() => expect(mockReadTransport).toHaveBeenCalledTimes(2))
    act(() => {
      queryClient.removeQueries({ queryKey: queryKeys.myTelegramLink('43'), exact: true })
      unmount()
    })
    await act(async () => {})
    expect(mockReadTransport.mock.calls.map(([owner]) => owner)).toEqual(['42', '43'])
    expect(queryClient.getQueryData(queryKeys.myTelegramLink('43'))).toBeUndefined()
  })
})
