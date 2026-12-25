import { createElement, type ReactNode } from 'react'
import { AppState } from 'react-native'
import { act, render, renderHook, waitFor } from '@testing-library/react-native'
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import * as appResume from '@/utils/appResume'
import { useAdventClock } from '@/hooks/useAdventTimeZone'
import { apiClient } from '@/api/client'
import { fetchAdventCampaign, fetchAdventProgress, fetchYearInReview, sendAdventGuestHandoff, syncAdventProgress } from '@/api/advent'
import { queryKeys } from '@/api/queryKeys'
import { assertCurrentAdventTimeZone, resolveAdventLocalDay, resolveAdventTimeZone, withAdventTimeZone } from '@/utils/advent/adventTimezone'
import { getCatalogMatchScopeKey } from '@/utils/catalogMatchScope'
import { beginAuthPublication } from '@/utils/authTransition'
import { useAuthStore } from '@/stores/authStore'
import { fetchWithTimeout, fetchStatusWithTimeout } from '@/utils/fetchWithTimeout'
import { readSecureItem, removeSecureItems } from '@/utils/secureStorage'
import { useAdventServerSync } from '@/hooks/useAdventApi'
import { useYearInReviewQuery } from '@/hooks/useYearInReviewQuery'
import { useAdventProgressStore } from '@/stores/adventProgressStore'
import { fakeToday } from './fakeToday'
import AdventYearInReviewCard from '@/components/advent/AdventYearInReviewCard'

jest.mock('@/utils/fetchWithTimeout', () => ({ fetchWithTimeout: jest.fn(), fetchStatusWithTimeout: jest.fn() }))
jest.mock('@/utils/secureStorage', () => ({ getSecureItem: jest.fn(), readSecureItem: jest.fn(), setSecureItem: jest.fn(), removeSecureItems: jest.fn() }))
jest.mock('@/utils/authPlatform', () => ({
  ACCESS_TOKEN_STORAGE_KEY: 'fixture-token', shouldUseStoredAuthToken: () => true,
  usesWebCookieAuth: () => false, getApiRequestCredentials: () => ({ credentials: 'omit' }),
}))
jest.mock('@/utils/logger', () => ({ devWarn: jest.fn(), devError: jest.fn() }))
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }))
jest.mock('@/utils/analytics', () => ({ sendAnalyticsEvent: jest.fn(), queueAnalyticsEvent: jest.fn() }))

const maps = { opened: { '19': '2026-12-19', '20': '2026-12-20' }, tasksDone: {} }
const options = Intl.DateTimeFormat().resolvedOptions()
const mockZone = (timeZone: string | undefined) => jest.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
  .mockReturnValue({ ...options, timeZone: timeZone as string })
const ok = (body: unknown) => ({ ok: true, status: 200, text: async () => JSON.stringify(body), headers: { get: () => null } }) as unknown as Response
const deferred = <T,>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(res => { resolve = res })
  return { promise, resolve }
}
const actions = [
  ['progress GET', (zone: string | null, session: string | null) => fetchAdventProgress(undefined, zone, session)],
  ['progress POST', (zone: string | null, session: string | null) => syncAdventProgress(maps, zone, session)],
  ['year-review GET', (zone: string | null, session: string | null) => fetchYearInReview(2026, undefined, zone, session)],
] as const

describe('#4723 Advent device-local day timezone transport', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    useAuthStore.setState({ isAuthenticated: true, userId: '7', authReady: true })
    jest.mocked(readSecureItem).mockResolvedValue({ value: 'synthetic-A', unavailable: false })
    jest.mocked(fetchWithTimeout).mockResolvedValue(ok({ opened: maps.opened, tasks_done: {}, streak: 2, advent: { opened: 2, streak: 2 } }))
  })
  afterEach(() => {
    jest.restoreAllMocks()
    jest.useRealTimers()
    useAdventProgressStore.setState({ byOwner: {} })
    useAuthStore.setState({ isAuthenticated: false, userId: null, authReady: true })
  })

  it.each(['America/New_York', 'Asia/Tokyo', 'Europe/Warsaw', 'UTC'])('uses actual IANA %s on all private requests', async zone => {
    mockZone(zone)
    expect(resolveAdventTimeZone()).toBe(zone)
    expect((await fetchAdventProgress()).streak).toBe(2)
    expect((await syncAdventProgress(maps)).streak).toBe(2)
    expect((await fetchYearInReview(2026)).advent.streak).toBe(2)
    const encoded = encodeURIComponent(zone)
    const calls = jest.mocked(fetchWithTimeout).mock.calls
    expect(calls.map(([url]) => url)).toEqual([
      expect.stringContaining(`/advent/progress/?timezone=${encoded}`),
      expect.stringContaining(`/advent/progress/?timezone=${encoded}`),
      expect.stringContaining(`/advent/year-in-review/?year=2026&timezone=${encoded}`),
    ])
    expect(calls[1]?.[1]).toMatchObject({ method: 'POST', body: JSON.stringify({ opened: maps.opened, tasks_done: {} }) })
    for (const [, init, , config] of calls) {
      expect(init?.headers).toMatchObject({ 'X-MeTravel-Expected-Owner': '7' })
      expect(config).toEqual({ retry: false })
    }
  })

  it.each([undefined, '', '+01:00', '+0100', '-0800', 'Bad/Zone', 'localtime', 'posixrules', 'Factory'])('omits unavailable or invalid zone %p', async zone => {
    mockZone(zone)
    expect(resolveAdventTimeZone()).toBeNull()
    await fetchAdventProgress()
    await syncAdventProgress(maps)
    await fetchYearInReview(2026)
    const urls = jest.mocked(fetchWithTimeout).mock.calls.map(([url]) => url)
    expect(urls).toEqual([expect.stringContaining('/advent/progress/'), expect.stringContaining('/advent/progress/'), expect.stringContaining('/advent/year-in-review/?year=2026')])
    expect(urls.every(url => !url.includes('timezone='))).toBe(true)
  })

  it.each(actions)('does not send %s after timezone changes during native credential lookup', async (_label, action) => {
    const zone = mockZone('America/New_York')
    const entered = deferred<void>(), credentials = deferred<{ value: string; unavailable: boolean }>()
    jest.mocked(readSecureItem).mockImplementationOnce(() => { entered.resolve(); return credentials.promise })
    const pending = action('America/New_York', getCatalogMatchScopeKey())
    await entered.promise
    zone.mockReturnValue({ ...options, timeZone: 'Europe/Warsaw' })
    credentials.resolve({ value: 'synthetic-A', unavailable: false })
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetchWithTimeout).not.toHaveBeenCalled()
  })

  it.each(actions)('does not send %s after account A→B→A during credential lookup', async (_label, action) => {
    mockZone('America/New_York')
    const entered = deferred<void>(), credentials = deferred<{ value: string; unavailable: boolean }>()
    jest.mocked(readSecureItem).mockImplementationOnce(() => { entered.resolve(); return credentials.promise })
    const pending = action('America/New_York', getCatalogMatchScopeKey())
    await entered.promise
    const publishB = beginAuthPublication()!
    useAuthStore.setState({ userId: '8' })
    publishB.finish(true)
    const publishA = beginAuthPublication()!
    useAuthStore.setState({ userId: '7' })
    publishA.finish(true)
    credentials.resolve({ value: 'synthetic-B', unavailable: false })
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetchWithTimeout).not.toHaveBeenCalled()
  })

  it('discards a late successful response after a timezone change, without retry or account reset', async () => {
    const zone = mockZone('America/New_York')
    const entered = deferred<void>(), response = deferred<Response>()
    jest.mocked(fetchWithTimeout).mockImplementationOnce(() => { entered.resolve(); return response.promise })
    const pending = fetchAdventProgress()
    await entered.promise
    zone.mockReturnValue({ ...options, timeZone: 'Asia/Tokyo' })
    response.resolve(ok({ streak: 2 }))
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetchWithTimeout).toHaveBeenCalledTimes(1)
    expect(fetchStatusWithTimeout).not.toHaveBeenCalled()
    expect(removeSecureItems).not.toHaveBeenCalled()
  })

  it('keeps the query key scoped to owner, timezone and exact verified session', () => {
    expect(queryKeys.adventProgress('7', 'UTC', 'a', '2026-12-21')).not.toEqual(queryKeys.adventProgress('7', 'Asia/Tokyo', 'a', '2026-12-21'))
    expect(queryKeys.adventProgress('7', 'UTC', 'a', '2026-12-21')).not.toEqual(queryKeys.adventProgress('8', 'UTC', 'a', '2026-12-21'))
    expect(queryKeys.adventProgress('7', 'UTC', 'a', '2026-12-21')).not.toEqual(queryKeys.adventProgress('7', 'UTC', 'b', '2026-12-21'))
    expect(queryKeys.adventYearInReview('7', 2026, null, 'a', '2026-12-21')).not.toEqual(queryKeys.adventYearInReview('7', 2026, 'UTC', 'a', '2026-12-21'))
    expect(queryKeys.adventProgress('7', 'UTC', 'a', '2026-12-21')).not.toEqual(queryKeys.adventProgress('7', 'UTC', 'a', '2026-12-22'))
    expect(queryKeys.adventYearInReview('7', 2026, 'UTC', 'a', '2026-12-21')).not.toEqual(queryKeys.adventYearInReview('7', 2026, 'UTC', 'a', '2026-12-22'))
    expect(withAdventTimeZone('/advent/progress/', '+0100')).toBe('/advent/progress/')
  })

  it('refreshes zone on resume and reconnect and refuses old captured keys before their requests', async () => {
    const zone = mockZone('America/New_York')
    let resume!: () => void
    let network!: (online: boolean) => void
    const removeResume = jest.fn(), removeOnline = jest.fn()
    jest.spyOn(appResume, 'subscribeAppResume').mockImplementation(({ onResume }) => { resume = onResume; return removeResume })
    jest.spyOn(onlineManager, 'subscribe').mockImplementation(listener => { network = listener; return removeOnline })
    const { result, unmount } = await renderHook(() => useAdventClock(true))
    expect(result.current.timeZone).toBe('America/New_York')
    zone.mockReturnValue({ ...options, timeZone: 'Europe/Warsaw' })
    expect(() => assertCurrentAdventTimeZone(result.current.timeZone)).toThrow('Advent timezone changed before request')
    await act(async () => { resume() })
    expect(result.current.timeZone).toBe('Europe/Warsaw')
    zone.mockReturnValue({ ...options, timeZone: 'Asia/Tokyo' })
    await act(async () => { network(false) })
    expect(result.current.timeZone).toBe('Europe/Warsaw')
    await act(async () => { network(true) })
    expect(result.current.timeZone).toBe('Asia/Tokyo')
    await unmount()
    expect(removeResume).toHaveBeenCalledTimes(1)
    expect(removeOnline).toHaveBeenCalledTimes(1)
  })

  const mountedViews = async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
    const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children)
    return { client, ...(await renderHook(() => ({
      progress: useAdventServerSync({ ownerKey: 'u7', localProgress: maps, enabled: true, isFocused: true }),
      year: useYearInReviewQuery(2026),
    }), { wrapper })) }
  }

  it('refreshes both mounted private views at civil midnight and never displays yesterday while new requests are pending', async () => {
    mockZone('America/New_York')
    // Date-only fake: the mounted civil-midnight timeout and React's scheduler
    // are both real, avoiding fake-timer deadlocks in async native rendering.
    fakeToday(new Date(2026, 11, 21, 23, 59, 59))
    const previousAppState = AppState.currentState
    AppState.currentState = 'active'
    const { client, result, unmount } = await mountedViews()
    try {
      await waitFor(() => {
        expect(result.current.progress.serverStreak).toBe(2)
        expect(result.current.year.data?.advent.streak).toBe(2)
      })
      const response = deferred<Response>()
      jest.mocked(fetchWithTimeout).mockImplementation(() => response.promise)
      jest.setSystemTime(new Date(2026, 11, 22, 0, 0, 0))
      await waitFor(() => expect(fetchWithTimeout).toHaveBeenCalledTimes(4), { timeout: 2500 })
      expect(resolveAdventLocalDay()).toBe('2026-12-22')
      expect(result.current.progress.serverStreak).toBeNull()
      expect(result.current.year.data).toBeUndefined()
      expect(result.current.year.isLoading).toBe(true)
      await act(async () => { response.resolve(ok({ opened: maps.opened, tasks_done: {}, streak: 0, advent: { opened: 2, streak: 0 } })) })
      await waitFor(() => {
        expect(result.current.progress.serverStreak).toBe(0)
        expect(result.current.year.data?.advent.streak).toBe(0)
      })
      expect(jest.mocked(fetchWithTimeout).mock.calls.every(([url, init]) => !url.includes('local_today') && init?.method === 'GET')).toBe(true)
    } finally { await unmount(); client.clear(); AppState.currentState = previousAppState }
  })

  it('gates stale rendered zone before resume and rejects a pending old-zone success after new views load', async () => {
    const zone = mockZone('America/New_York')
    const resumes: (() => void)[] = []
    jest.spyOn(appResume, 'subscribeAppResume').mockImplementation(({ onResume }) => {
      resumes.push(onResume)
      return () => undefined
    })
    const { client, result, rerender, unmount } = await mountedViews()
    try {
      await waitFor(() => {
        expect(result.current.progress.serverStreak).toBe(2)
        expect(result.current.year.data?.advent.streak).toBe(2)
      })
      const late = deferred<Response>()
      jest.mocked(fetchWithTimeout).mockImplementation(() => late.promise)
      void client.refetchQueries({ queryKey: ['advent'] })
      await waitFor(() => expect(fetchWithTimeout).toHaveBeenCalledTimes(4))
      zone.mockReturnValue({ ...options, timeZone: 'Asia/Tokyo' })
      await rerender()
      expect(result.current.progress.serverStreak).toBeNull()
      expect(result.current.year.data).toBeUndefined()
      expect(result.current.year.isLoading).toBe(true)
      jest.mocked(fetchWithTimeout).mockResolvedValue(ok({ opened: maps.opened, tasks_done: {}, streak: 1, advent: { opened: 2, streak: 1 } }))
      await act(async () => { resumes.forEach(resume => resume()) })
      await waitFor(() => {
        expect(result.current.progress.serverStreak).toBe(1)
        expect(result.current.year.data?.advent.streak).toBe(1)
      })
      await act(async () => { late.resolve(ok({ opened: maps.opened, tasks_done: {}, streak: 9, advent: { opened: 2, streak: 9 } })) })
      expect(result.current.progress.serverStreak).toBe(1)
      expect(result.current.year.data?.advent.streak).toBe(1)
    } finally { await unmount(); client.clear() }
  })

  it.each(actions)('does not send %s after civil midnight during credential lookup', async (_label, action) => {
    mockZone('America/New_York')
    fakeToday(new Date(2026, 11, 21, 23, 59, 59))
    const entered = deferred<void>(), credentials = deferred<{ value: string; unavailable: boolean }>()
    jest.mocked(readSecureItem).mockImplementationOnce(() => { entered.resolve(); return credentials.promise })
    const pending = action('America/New_York', getCatalogMatchScopeKey())
    await entered.promise
    jest.setSystemTime(new Date(2026, 11, 22, 0, 0, 1))
    credentials.resolve({ value: 'synthetic-A', unavailable: false })
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetchWithTimeout).not.toHaveBeenCalled()
  })

  it.each(actions)('discards a successful %s receipt crossing local midnight without retry', async (_label, action) => {
    mockZone('America/New_York')
    fakeToday(new Date(2026, 11, 21, 23, 59, 59))
    const entered = deferred<void>(), response = deferred<Response>()
    jest.mocked(fetchWithTimeout).mockImplementationOnce(() => { entered.resolve(); return response.promise })
    const pending = action('America/New_York', getCatalogMatchScopeKey())
    await entered.promise
    jest.setSystemTime(new Date(2026, 11, 22, 0, 0, 1))
    response.resolve(ok({ opened: maps.opened, tasks_done: {}, streak: 2, advent: { opened: 2, streak: 2 } }))
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetchWithTimeout).toHaveBeenCalledTimes(1)
    expect(fetchStatusWithTimeout).not.toHaveBeenCalled()
  })

  it.each([false, true])('mounted year card at offline midnight waits for actual result (empty=%s)', async empty => {
    mockZone('America/New_York')
    fakeToday(new Date(2026, 11, 21, 23, 59, 59))
    const previousAppState = AppState.currentState
    const previouslyOnline = onlineManager.isOnline()
    AppState.currentState = 'active'
    onlineManager.setOnline(true)
    const full = { visited: { countries: ['Poland'], cities: 1 }, advent: { opened: 2, streak: 2 } }
    jest.mocked(fetchWithTimeout).mockResolvedValue(ok(full))
    const onDone = jest.fn()
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
    const screen = await render(createElement(QueryClientProvider, { client },
      createElement(AdventYearInReviewCard, { year: 2026, onDone })))
    try {
      await waitFor(() => expect(screen.getByTestId('advent-yir-stat-countries')).toBeTruthy())
      expect(onDone).not.toHaveBeenCalled()
      await act(async () => { onlineManager.setOnline(false) })
      jest.setSystemTime(new Date(2026, 11, 22, 0, 0, 0))
      // Actual useYearInReviewQuery changes local-day key. TanStack stays paused
      // (pending=true, loading=false), with no second transport call offline.
      await waitFor(() => expect(screen.getByTestId('advent-yir-loading')).toBeTruthy(), { timeout: 2500 })
      expect(client.getQueryState(queryKeys.adventYearInReview('7', 2026, 'America/New_York', getCatalogMatchScopeKey(), '2026-12-22')))
        .toMatchObject({ status: 'pending', fetchStatus: 'paused' })
      expect(fetchWithTimeout).toHaveBeenCalledTimes(1)
      expect(onDone).not.toHaveBeenCalled()
      expect(screen.queryByTestId('advent-yir-unavailable')).toBeNull()
      jest.mocked(fetchWithTimeout).mockResolvedValue(ok(empty ? {} : full))
      await act(async () => { onlineManager.setOnline(true) })
      await waitFor(() => expect(screen.getByTestId(empty ? 'advent-yir-empty' : 'advent-yir-stat-countries')).toBeTruthy())
      expect(fetchWithTimeout).toHaveBeenCalledTimes(2)
      if (empty) {
        expect(onDone).toHaveBeenCalledTimes(1)
        expect(onDone).toHaveBeenCalledWith('empty')
      } else {
        expect(onDone).not.toHaveBeenCalled()
      }
    } finally { await screen.unmount(); client.clear(); AppState.currentState = previousAppState; onlineManager.setOnline(previouslyOnline) }
  })

  it('leaves public campaign and guest handoff endpoints and authorization unchanged', async () => {
    mockZone('Europe/Warsaw')
    const get = jest.spyOn(apiClient, 'get').mockResolvedValue(null)
    const request = jest.spyOn(apiClient, 'request').mockResolvedValue(null)
    const payload = { session_key: 'synthetic', progress: { opened: {}, tasks_done: {} } }
    await fetchAdventCampaign()
    await sendAdventGuestHandoff(payload)
    expect(get).toHaveBeenCalledWith('/advent/campaigns/current/', 10000, { skipAuth: true, signal: undefined })
    expect(request).toHaveBeenCalledWith('/advent/progress/guest-handoff/', { method: 'POST', body: JSON.stringify(payload), skipAuth: true }, 5000)
  })
})
