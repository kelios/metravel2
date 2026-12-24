import { useLayoutEffect } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { onlineManager } from '@tanstack/react-query'
import { useMyTelegramLink, useUpdateTelegramLink, useConfirmTelegramAuth, useStartTelegramAuth, telegramLinkSessionQueryKey, getTelegramAuthorityRevision } from '@/hooks/useTelegramLinkApi'
import { captureSettingsOwnerScope } from '@/utils/settingsOwnerScope'
import { queryKeys } from '@/api/queryKeys'
import { getCatalogMatchScopeKey } from '@/utils/catalogMatchScope'
import { ApiError } from '@/api/clientErrors'
import { useSettingsProfileForm } from '@/hooks/useSettingsProfileForm'
import { openExternalUrl } from '@/utils/externalLinks'
import { dropQueryCacheForIdentityChange } from '@/api/identityQueryCache'
import { createQueryWrapper } from '../helpers/testQueryClient'

let mockOwner: string | null = '42'
let mockGeneration = 0
const mockAuthSubscribers = new Set<() => void>()
const mockReadTransport = jest.fn()
const mockPatchTransport = jest.fn()
const mockStartTransport = jest.fn()
const mockConfirmTransport = jest.fn()
jest.mock('@/stores/authStore', () => ({
  useAuthStore: { getState: () => ({ isAuthenticated: mockOwner !== null, userId: mockOwner, authReady: true }),
    subscribe: (listener: () => void) => { mockAuthSubscribers.add(listener); return () => mockAuthSubscribers.delete(listener) } },
  getAuthSessionGeneration: () => mockGeneration,
}))
jest.mock('@/hooks/useQueryOwner', () => ({ useQueryOwner: () => mockOwner }))
jest.mock('@/api/user', () => ({ updateUserProfile: jest.fn(), normalizeProfileName: (value: unknown) => String(value ?? '').trim() }))
jest.mock('@/utils/toast', () => ({ showToast: jest.fn() }))
jest.mock('@/utils/externalLinks', () => ({ openExternalUrl: jest.fn().mockResolvedValue(true) }))
jest.mock('@/api/telegramLink', () => ({
  fetchMyTelegramLink: (scope: { owner: string; beforeFetch: () => void }) => {
    scope.beforeFetch()
    return mockReadTransport(scope.owner)
  },
  updateTelegramLink: (input: unknown, scope: { owner: string; beforeFetch: () => void }) => {
    scope.beforeFetch()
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

const switchOwner = (owner: string | null) => { mockOwner = owner; mockGeneration += 1; mockAuthSubscribers.forEach(listener => listener()) }
const currentKey = (owner: string | null = mockOwner) => telegramLinkSessionQueryKey(owner, getCatalogMatchScopeKey())
const captureTelegramScope = (owner: string) => ({ ...captureSettingsOwnerScope(owner)!, sessionKey: getCatalogMatchScopeKey()!, authorityRevision: 0 })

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
    const scope = captureTelegramScope('42')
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
    const aKey = currentKey('42')
    queryClient.setQueryData(aKey, link('a-original'))
    queryClient.setQueryData(queryKeys.myTelegramLink('43'), link('legacy-b-unusable'))
    let resolve!: (value: ReturnType<typeof link>) => void
    mockPatchTransport.mockReturnValueOnce(new Promise((done) => { resolve = done }))
    const { result, rerender } = renderHook(useUpdateTelegramLink, { wrapper: Wrapper })
    act(() => result.current.mutate({
      input: { telegramUsername: 'a-draft' }, scope: captureTelegramScope('42'),
    }))
    await waitFor(() => expect(mockPatchTransport).toHaveBeenCalledTimes(1))
    act(() => switchOwner('43'))
    rerender()
    const bKey = currentKey('43')
    queryClient.setQueryData(bKey, link('b-original'))
    await act(async () => { resolve(link('a-draft')) })
    await waitFor(() => expect(queryClient.getMutationCache().getAll()[0].state.status).toBe('error'))
    expect(queryClient.getQueryData(aKey)).toEqual(link('a-original'))
    expect(queryClient.getQueryData(bKey)).toEqual(link('b-original'))

    mockPatchTransport.mockResolvedValueOnce(link('b-draft'))
    await act(async () => { await result.current.mutateAsync({
      input: { telegramUsername: 'b-draft' }, scope: captureTelegramScope('43'),
    }) })
    expect(queryClient.getQueryData(aKey)).toEqual(link('a-original'))
    expect(queryClient.getQueryData(bKey)).toEqual(link('b-draft'))
    expect(queryClient.getQueryData(queryKeys.myTelegramLink('43'))).toEqual(link('legacy-b-unusable'))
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
    const aKey = currentKey('42')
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
    expect(queryClient.getQueryCache().find({ queryKey: currentKey('43'), exact: true })?.getObserversCount()).toBe(1)
    await act(async () => { releaseSweep(); await cleanup; resolveOldB(link('b-orphaned')) })
    await waitFor(() => expect(result.current.data).toEqual(link('b-original')))
    expect(queryClient.getQueryData(currentKey('43'))).toEqual(link('b-original'))
    expect(queryClient.getQueryData(aKey)).toBeUndefined()
    expect(mockReadTransport.mock.calls.map(([owner]) => owner)).toEqual(['42', '43', '43'])
  })

  it('recovers when the current query was removed before the passive listener mounted', async () => {
    const { queryClient, Wrapper } = createQueryWrapper()
    mockReadTransport.mockResolvedValue(link('a-original'))
    const { result } = renderHook(() => {
      const query = useMyTelegramLink()
      useLayoutEffect(() => {
        queryClient.removeQueries({ queryKey: currentKey('42'), exact: true })
      }, [])
      return query
    }, { wrapper: Wrapper })
    await waitFor(() => expect(result.current.data).toEqual(link('a-original')))
    expect(queryClient.getQueryData(currentKey('42'))).toEqual(link('a-original'))
  })

  it('never restores an old or guest query after owner change or unmount', async () => {
    const { queryClient, Wrapper } = createQueryWrapper()
    mockReadTransport.mockResolvedValue(link('a-original'))
    const { rerender, unmount } = renderHook(useMyTelegramLink, { wrapper: Wrapper })
    await waitFor(() => expect(mockReadTransport).toHaveBeenCalledTimes(1))
    act(() => {
      queryClient.removeQueries({ queryKey: currentKey('42'), exact: true })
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
      queryClient.removeQueries({ queryKey: currentKey('43'), exact: true })
      unmount()
    })
    await act(async () => {})
    expect(mockReadTransport.mock.calls.map(([owner]) => owner)).toEqual(['42', '43'])
    expect(queryClient.getQueryData(queryKeys.myTelegramLink('43'))).toBeUndefined()
  })
})


describe('#4806 exact reactive credential generation', () => {
  beforeEach(() => { jest.clearAllMocks(); mockReadTransport.mockReset(); mockPatchTransport.mockReset(); mockOwner = '42'; mockGeneration = 0 })
  it('never hydrates a new same-owner session with a late old result, even if its timestamp is larger', async () => {
    const { queryClient, Wrapper } = createQueryWrapper()
    const oldKey = currentKey()
    queryClient.setQueryData(queryKeys.myTelegramLink('42'), link('legacy-never-hydrate'))
    let resolveOld!: (v: ReturnType<typeof link>) => void
    let resolveNew!: (v: ReturnType<typeof link>) => void
    mockReadTransport.mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve }))
      .mockReturnValueOnce(new Promise(resolve => { resolveNew = resolve }))
    const { result } = renderHook(useMyTelegramLink, { wrapper: Wrapper })
    await waitFor(() => expect(mockReadTransport).toHaveBeenCalledTimes(1))
    expect(result.current.data).toBeUndefined()
    act(() => switchOwner('42')) // subscription, deliberately no rerender
    await waitFor(() => expect(mockReadTransport).toHaveBeenCalledTimes(2))
    expect(result.current.data).toBeUndefined()
    expect(result.current.sessionKey).toBe(getCatalogMatchScopeKey())
    await act(async () => { resolveOld(link('late-old')); queryClient.setQueryData(oldKey, link('old-with-future-time'), { updatedAt: Date.now() + 100000 }) })
    expect(result.current.data).toBeUndefined()
    await act(async () => resolveNew(link('fresh-new')))
    await waitFor(() => expect(result.current.data).toEqual(link('fresh-new')))
    expect(queryClient.getQueryData(currentKey())).toEqual(link('fresh-new'))
  })
  it.each([401, 409])('retires warm cached data on owner denial without looping on a cold denied read: %s', async (status) => {
    const { queryClient, Wrapper } = createQueryWrapper()
    const sessionKey = getCatalogMatchScopeKey()!
    const refusal = new ApiError(status, 'Account changed.', status === 409 ? { code: 'session_owner_mismatch' } : undefined)
    mockReadTransport.mockResolvedValueOnce(link('a-original')).mockRejectedValueOnce(refusal).mockRejectedValueOnce(refusal)
    const { result } = renderHook(useMyTelegramLink, { wrapper: Wrapper })
    await waitFor(() => expect(result.current.data).toEqual(link('a-original')))
    await act(async () => { await result.current.refetch() })
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.data).toBeUndefined()
    expect(mockReadTransport).toHaveBeenCalledTimes(3) // one new authority read; cold refusal does not recurse
    expect(getTelegramAuthorityRevision(queryClient, sessionKey)).toBe(1)
    expect(queryClient.getQueryData(telegramLinkSessionQueryKey('42', sessionKey, 0))).toBeUndefined()
  })
  it('rejects late PATCH over A→B→A without replay, cache write or current-key invalidation', async () => {
    const { queryClient, Wrapper } = createQueryWrapper()
    const oldKey = currentKey()
    queryClient.setQueryData(oldKey, link('a-baseline'))
    const invalidate = jest.spyOn(queryClient, 'invalidateQueries')
    let resolve!: (v: ReturnType<typeof link>) => void
    mockPatchTransport.mockReturnValueOnce(new Promise(done => { resolve = done }))
    const { result } = renderHook(useUpdateTelegramLink, { wrapper: Wrapper })
    const oldScope = captureTelegramScope('42')
    act(() => result.current.mutate({ input: { telegramUsername: 'late-draft' }, scope: oldScope }))
    await waitFor(() => expect(mockPatchTransport).toHaveBeenCalledTimes(1))
    act(() => switchOwner('43'))
    act(() => switchOwner('42'))
    const newKey = currentKey()
    queryClient.setQueryData(newKey, link('a-new-session'))
    await act(async () => resolve(link('late-draft')))
    await waitFor(() => expect(queryClient.getMutationCache().getAll()[0].state.status).toBe('error'))
    expect(mockPatchTransport).toHaveBeenCalledTimes(1)
    expect(queryClient.getQueryData(oldKey)).toEqual(link('a-baseline'))
    expect(queryClient.getQueryData(newKey)).toEqual(link('a-new-session'))
    expect(invalidate).not.toHaveBeenCalled()
  })
})


describe('#4806 scoped PATCH owner refusal revokes warm read authority', () => {
  beforeEach(() => { jest.clearAllMocks(); mockReadTransport.mockReset(); mockPatchTransport.mockReset(); mockStartTransport.mockReset(); mockConfirmTransport.mockReset(); mockOwner = '42'; mockGeneration = 0 })
  it.each([401, 409])('revokes cached and in-flight read authority after real mutation rejects %s, then accepts only a fresh scoped GET', async (status) => {
    const { queryClient, Wrapper } = createQueryWrapper()
    const sessionKey = getCatalogMatchScopeKey()!
    const oldKey = telegramLinkSessionQueryKey('42', sessionKey, 0)
    let resolveOld!: (v: ReturnType<typeof link>) => void
    let resolveFresh!: (v: ReturnType<typeof link>) => void
    mockReadTransport.mockResolvedValueOnce(link('a-warm'))
      .mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve }))
      .mockReturnValueOnce(new Promise(resolve => { resolveFresh = resolve }))
    const args = { userId: '42', username: 'synthetic', profile: null, setProfile: jest.fn(), setAvatarPreviewUrl: jest.fn() }
    const { result } = renderHook(() => useSettingsProfileForm(args), { wrapper: Wrapper })
    await waitFor(() => expect(result.current.telegramUsername).toBe('a-warm'))
    mockStartTransport.mockResolvedValueOnce({ deeplink: 'https://t.me/metravel_bot?start=synthetic-token' })
    act(() => result.current.startTelegramAuth())
    await waitFor(() => expect(result.current.telegramAwaitingConfirm).toBe(true))
    const retained = { edit: result.current.setTelegramUsername, save: result.current.saveTelegramUsername, start: result.current.startTelegramAuth, confirm: result.current.confirmTelegramAuth, messenger: result.current.changePreferredMessenger }
    mockStartTransport.mockClear(); jest.mocked(openExternalUrl).mockClear()
    void queryClient.refetchQueries({ queryKey: oldKey, exact: true })
    await waitFor(() => expect(mockReadTransport).toHaveBeenCalledTimes(2))
    mockPatchTransport.mockRejectedValueOnce(new ApiError(status, 'Account changed.', status === 409 ? { code: 'session_owner_mismatch' } : undefined))
    act(() => { result.current.setTelegramUsername('a-unsent'); result.current.saveTelegramUsername() })
    await waitFor(() => expect(getTelegramAuthorityRevision(queryClient, sessionKey)).toBe(1))
    await waitFor(() => expect(mockReadTransport).toHaveBeenCalledTimes(3))
    expect(queryClient.getQueryData(oldKey)).toBeUndefined()
    expect(result.current.telegramUsername).toBe('')
    expect(result.current.telegramBusy).toBe(true)
    expect(result.current.telegramAwaitingConfirm).toBe(false)
    const tryRetained = () => { retained.edit('stale'); retained.save(); retained.start(); retained.confirm(); retained.messenger('whatsapp') }
    const tryCurrent = () => { result.current.setTelegramUsername('stale'); result.current.saveTelegramUsername(); result.current.startTelegramAuth(); result.current.confirmTelegramAuth(); result.current.changePreferredMessenger('whatsapp') }
    act(() => { tryRetained(); tryCurrent() })
    expect(mockPatchTransport).toHaveBeenCalledTimes(1); expect(mockStartTransport).not.toHaveBeenCalled(); expect(mockConfirmTransport).not.toHaveBeenCalled()
    await act(async () => resolveOld(link('old-in-flight-late')))
    expect(result.current.telegramUsername).toBe('')
    expect(queryClient.getQueryData(telegramLinkSessionQueryKey('42', sessionKey, 1))).toBeUndefined()
    await act(async () => resolveFresh(link('new-authority')))
    await waitFor(() => expect(result.current.telegramUsername).toBe('new-authority'))
    expect(result.current.telegramBusy).toBe(false)
    act(tryRetained)
    expect(mockPatchTransport).toHaveBeenCalledTimes(1); expect(mockStartTransport).not.toHaveBeenCalled(); expect(mockConfirmTransport).not.toHaveBeenCalled(); expect(openExternalUrl).not.toHaveBeenCalled()
    mockPatchTransport.mockResolvedValueOnce(link('new-draft'))
    mockReadTransport.mockResolvedValue(link('new-draft'))
    act(() => { result.current.setTelegramUsername('new-draft'); result.current.saveTelegramUsername() })
    await waitFor(() => expect(mockPatchTransport).toHaveBeenCalledTimes(2))
    expect(mockPatchTransport.mock.calls[1][0]).toEqual({ telegramUsername: 'new-draft' })
  })
  it.each([401, 409])('batched warm GET denial %s plus immediate fresh success cannot revive retained commands', async (status) => {
    const { queryClient, Wrapper } = createQueryWrapper()
    const sessionKey = getCatalogMatchScopeKey()!
    const key = telegramLinkSessionQueryKey('42', sessionKey, 0)
    mockReadTransport.mockResolvedValueOnce(link('a-warm')).mockRejectedValueOnce(new ApiError(status, 'Account changed.', status === 409 ? { code: 'session_owner_mismatch' } : undefined)).mockResolvedValueOnce(link('a-reacquired'))
    const args = { userId: '42', username: 'synthetic', profile: null, setProfile: jest.fn(), setAvatarPreviewUrl: jest.fn() }
    const { result } = renderHook(() => useSettingsProfileForm(args), { wrapper: Wrapper })
    await waitFor(() => expect(result.current.telegramUsername).toBe('a-warm'))
    const retained = { edit: result.current.setTelegramUsername, save: result.current.saveTelegramUsername, start: result.current.startTelegramAuth, confirm: result.current.confirmTelegramAuth, messenger: result.current.changePreferredMessenger }
    await act(async () => { await queryClient.refetchQueries({ queryKey: key, exact: true }); await Promise.resolve() })
    await waitFor(() => expect(result.current.telegramUsername).toBe('a-reacquired'))
    expect(getTelegramAuthorityRevision(queryClient, sessionKey)).toBe(1)
    expect(queryClient.getQueryData(key)).toBeUndefined()
    act(() => { retained.edit('stale'); retained.save(); retained.start(); retained.confirm(); retained.messenger('whatsapp') })
    expect(mockPatchTransport).not.toHaveBeenCalled(); expect(mockStartTransport).not.toHaveBeenCalled(); expect(mockConfirmTransport).not.toHaveBeenCalled()
    expect(mockReadTransport).toHaveBeenCalledTimes(3)
    mockPatchTransport.mockResolvedValueOnce(link('fresh-edit')); mockReadTransport.mockResolvedValue(link('fresh-edit'))
    act(() => { result.current.setTelegramUsername('fresh-edit'); result.current.saveTelegramUsername() })
    await waitFor(() => expect(mockPatchTransport).toHaveBeenCalledTimes(1))
  })
  it.each([401, 409])('pending PATCH denial %s after same-session remount revokes the new mount warm authority', async (status) => {
    const { queryClient, Wrapper } = createQueryWrapper()
    const sessionKey = getCatalogMatchScopeKey()!
    const key = telegramLinkSessionQueryKey('42', sessionKey, 0)
    let reject!: (e: unknown) => void
    let resolveFresh!: (v: ReturnType<typeof link>) => void
    mockReadTransport.mockResolvedValueOnce(link('a-warm')).mockReturnValueOnce(new Promise(resolve => { resolveFresh = resolve }))
    mockPatchTransport.mockReturnValueOnce(new Promise((_resolve, fail) => { reject = fail }))
    const args = { userId: '42', username: 'synthetic', profile: null, setProfile: jest.fn(), setAvatarPreviewUrl: jest.fn() }
    const old = renderHook(() => useSettingsProfileForm(args), { wrapper: Wrapper })
    await waitFor(() => expect(old.result.current.telegramUsername).toBe('a-warm'))
    act(() => { old.result.current.setTelegramUsername('old-draft'); old.result.current.saveTelegramUsername() })
    await waitFor(() => expect(mockPatchTransport).toHaveBeenCalledTimes(1))
    old.unmount()
    const { result } = renderHook(() => useSettingsProfileForm(args), { wrapper: Wrapper })
    await waitFor(() => expect(result.current.telegramUsername).toBe('a-warm'))
    expect(mockReadTransport).toHaveBeenCalledTimes(1) // same-session warm cache
    mockStartTransport.mockResolvedValueOnce({ deeplink: 'https://t.me/metravel_bot?start=fresh-mount-token' })
    act(() => result.current.startTelegramAuth())
    await waitFor(() => expect(result.current.telegramAwaitingConfirm).toBe(true))
    const retained = { edit: result.current.setTelegramUsername, save: result.current.saveTelegramUsername, start: result.current.startTelegramAuth, confirm: result.current.confirmTelegramAuth, messenger: result.current.changePreferredMessenger }
    mockStartTransport.mockClear(); jest.mocked(openExternalUrl).mockClear()
    await act(async () => reject(new ApiError(status, 'Account changed.', status === 409 ? { code: 'session_owner_mismatch' } : undefined)))
    await waitFor(() => expect(getTelegramAuthorityRevision(queryClient, sessionKey)).toBe(1))
    await waitFor(() => expect(mockReadTransport).toHaveBeenCalledTimes(2))
    expect(queryClient.getQueryData(key)).toBeUndefined()
    expect(result.current.telegramUsername).toBe(''); expect(result.current.telegramAwaitingConfirm).toBe(false); expect(result.current.telegramBusy).toBe(true)
    const attempt = () => { retained.edit('stale'); retained.save(); retained.start(); retained.confirm(); retained.messenger('whatsapp') }
    act(attempt)
    expect(mockPatchTransport).toHaveBeenCalledTimes(1); expect(mockStartTransport).not.toHaveBeenCalled(); expect(mockConfirmTransport).not.toHaveBeenCalled()
    await act(async () => resolveFresh(link('reacquired')))
    await waitFor(() => expect(result.current.telegramUsername).toBe('reacquired'))
    act(attempt)
    expect(mockPatchTransport).toHaveBeenCalledTimes(1); expect(mockStartTransport).not.toHaveBeenCalled(); expect(mockConfirmTransport).not.toHaveBeenCalled(); expect(openExternalUrl).not.toHaveBeenCalled()
  })
  it('late denial of an old credential generation cannot revoke the newer session authority', async () => {
    const { queryClient, Wrapper } = createQueryWrapper()
    let reject!: (e: unknown) => void
    mockPatchTransport.mockReturnValueOnce(new Promise((_resolve, fail) => { reject = fail }))
    const { result } = renderHook(useUpdateTelegramLink, { wrapper: Wrapper })
    const scope = captureTelegramScope('42')
    act(() => result.current.mutate({ input: { telegramUsername: 'old' }, scope }))
    await waitFor(() => expect(mockPatchTransport).toHaveBeenCalledTimes(1))
    act(() => switchOwner('42'))
    const newSession = getCatalogMatchScopeKey()!
    queryClient.setQueryData(telegramLinkSessionQueryKey('42', newSession, 0), link('new-session'))
    await act(async () => reject(new ApiError(409, 'Account changed.', { code: 'session_owner_mismatch' })))
    await waitFor(() => expect(queryClient.getMutationCache().getAll()[0].state.status).toBe('error'))
    expect(getTelegramAuthorityRevision(queryClient, newSession)).toBe(0)
    expect(queryClient.getQueryData(telegramLinkSessionQueryKey('42', newSession, 0))).toEqual(link('new-session'))
  })
})
