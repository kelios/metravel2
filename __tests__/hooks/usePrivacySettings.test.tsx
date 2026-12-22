import React from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query'
import { ApiError } from '@/api/client'
import { queryKeys } from '@/api/queryKeys'
import { usePrivacySettings } from '@/hooks/usePrivacySettings'
import { PRIVACY_SETTINGS_DEFAULTS, type PrivacySettingsDto } from '@/api/privacy'

const mockFetch = jest.fn()
const mockUpdate = jest.fn()
const mockToast = jest.fn()
let mockOwner: string | null = '42'
let mockGeneration = 0
jest.mock('@/api/privacy', () => ({
  ...jest.requireActual('@/api/privacy'),
  fetchPrivacySettings: () => mockFetch(),
  updatePrivacySettings: (payload: unknown, beforeFetch: () => void) => {
    beforeFetch()
    return mockUpdate(payload)
  },
}))
jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: mockOwner !== null }) }))
jest.mock('@/hooks/useQueryOwner', () => ({ useQueryOwner: () => mockOwner }))
jest.mock('@/stores/authStore', () => ({
  useAuthStore: { getState: () => ({ isAuthenticated: mockOwner !== null, userId: mockOwner }) },
  getAuthSessionGeneration: () => mockGeneration,
}))
jest.mock('@/utils/toast', () => ({ showToast: (...args: unknown[]) => mockToast(...args) }))

const key = queryKeys.privacySettings('42')
const privateSettings: PrivacySettingsDto = { ...PRIVACY_SETTINGS_DEFAULTS, trips: 'only_me', routes: 'followers' }
const setup = (initial?: PrivacySettingsDto) => {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 }, mutations: { retry: false } } })
  if (initial) client.setQueryData(key, initial)
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  return { client, ...renderHook(usePrivacySettings, { wrapper }) }
}

describe('#4711 privacy read trust boundary', () => {
  beforeEach(() => {
    jest.resetAllMocks()
    mockOwner = '42'
    mockGeneration = 0
    onlineManager.setOnline(true)
  })
  afterEach(() => onlineManager.setOnline(true))

  it.each([new ApiError(503, 'unavailable'), new ApiError(401, 'unauthorized'), new Error('offline')])(
    'does not invent settings or write when the first read fails: %s',
    async error => {
      mockFetch.mockRejectedValue(error)
      const { result, client } = setup()
      await waitFor(() => expect(result.current.isError).toBe(true))
      expect(result.current.settings).toBeUndefined()
      act(() => result.current.setAudience('trips', 'only_me'))
      expect(mockUpdate).not.toHaveBeenCalled()
      expect(client.getQueryData(key)).toBeUndefined()
      mockFetch.mockResolvedValue(privateSettings)
      await act(async () => { await result.current.refetch() })
      await waitFor(() => expect(result.current.settings).toEqual(privateSettings))
    },
  )

  it('does not expose defaults before the first offline/paused load', async () => {
    onlineManager.setOnline(false)
    const { result, client } = setup()
    expect(result.current.settings).toBeUndefined()
    act(() => result.current.setAudience('trips', 'only_me'))
    expect(mockUpdate).not.toHaveBeenCalled()
    expect(client.getQueryData(key)).toBeUndefined()
  })

  it('keeps the actual cached setting on refetch failure and rolls back a failed write', async () => {
    const { result, client } = setup(privateSettings)
    mockFetch.mockRejectedValue(new ApiError(503, 'unavailable'))
    await act(async () => { await result.current.refetch() })
    expect(result.current.settings).toEqual(privateSettings)
    await waitFor(() => expect(result.current.isError).toBe(true))
    mockUpdate.mockRejectedValue(new ApiError(503, 'write failed'))
    act(() => result.current.setAudience('trips', 'followers'))
    await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(1))
    expect(mockUpdate).toHaveBeenCalledWith({ trips: 'followers' })
    expect(client.getQueryData(key)).toEqual(privateSettings)
    await waitFor(() => expect(result.current.settings).toEqual(privateSettings))
  })

  it('does not create an optimistic default or issue a write after losing the previous snapshot during cancellation', async () => {
    const { result, client } = setup(privateSettings)
    jest.spyOn(client, 'cancelQueries').mockImplementationOnce(async () => { client.removeQueries({ queryKey: key, exact: true }) })
    mockFetch.mockRejectedValue(new ApiError(401, 'unknown after cache removal'))
    mockUpdate.mockRejectedValue(new ApiError(503, 'write failed'))
    act(() => result.current.setAudience('trips', 'followers'))
    await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(1))
    expect(mockUpdate).not.toHaveBeenCalled()
    expect(client.getQueryData(key)).toBeUndefined()
  })

  it('never sends a paused A write under B even if stale A cache reappears', async () => {
    onlineManager.setOnline(false)
    const { result, client, rerender } = setup(privateSettings)
    act(() => result.current.setAudience('trips', 'followers'))
    await waitFor(() => expect(client.getMutationCache().getAll()[0].state.isPaused).toBe(true))
    expect(mockUpdate).not.toHaveBeenCalled()
    const bKey = queryKeys.privacySettings('43')
    const b = { ...privateSettings, trips: 'registered' as const }
    mockOwner = '43'
    mockGeneration += 1
    client.removeQueries({ queryKey: key, exact: true })
    client.setQueryData(key, privateSettings)
    client.setQueryData(bKey, b)
    rerender()
    onlineManager.setOnline(true)
    await act(async () => { await client.resumePausedMutations() })
    expect(mockUpdate).not.toHaveBeenCalled()
    expect(client.getQueryData(bKey)).toEqual(b)
    expect(client.getQueryData(key)).toEqual(privateSettings)
    expect(mockToast).not.toHaveBeenCalled()
  })

  it('ignores a late A success after switching to B', async () => {
    const { result, client, rerender } = setup(privateSettings)
    let resolve!: (value: PrivacySettingsDto) => void
    mockUpdate.mockReturnValueOnce(new Promise<PrivacySettingsDto>(done => { resolve = done }))
    act(() => result.current.setAudience('trips', 'followers'))
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1))
    mockOwner = '43'
    mockGeneration += 1
    client.removeQueries({ queryKey: key, exact: true })
    const bKey = queryKeys.privacySettings('43')
    client.setQueryData(bKey, privateSettings)
    rerender()
    await act(async () => { resolve({ ...privateSettings, trips: 'followers' }) })
    await waitFor(() => expect(client.getMutationCache().getAll()[0].state.status).toBe('success'))
    expect(client.getQueryData(key)).toBeUndefined()
    expect(client.getQueryData(bKey)).toEqual(privateSettings)
  })

  it('uses the fetched settings and persists only actual successful response', async () => {
    mockFetch.mockResolvedValue(privateSettings)
    const { result, client } = setup()
    await waitFor(() => expect(result.current.settings).toEqual(privateSettings))
    const saved = { ...privateSettings, trips: 'registered' as const }
    mockUpdate.mockResolvedValue(saved)
    act(() => result.current.setAudience('trips', 'registered'))
    await waitFor(() => expect(client.getQueryData(key)).toEqual(saved))
    expect(mockUpdate).toHaveBeenCalledWith({ trips: 'registered' })
    await waitFor(() => expect(result.current.settings).toEqual(saved))
  })
})
