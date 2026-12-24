import { act, renderHook } from '@testing-library/react-native'
import { onlineManager } from '@tanstack/react-query'
import * as appResume from '@/utils/appResume'
import { useAdventTimeZone } from '@/hooks/useAdventTimeZone'
import { apiClient } from '@/api/client'
import { fetchAdventCampaign, fetchAdventProgress, fetchYearInReview, sendAdventGuestHandoff, syncAdventProgress } from '@/api/advent'
import { queryKeys } from '@/api/queryKeys'
import { assertCurrentAdventTimeZone, resolveAdventTimeZone } from '@/utils/advent/adventTimezone'

jest.mock('@/api/client', () => ({ apiClient: { get: jest.fn(), post: jest.fn(), request: jest.fn() } }))

const get = jest.mocked(apiClient.get)
const post = jest.mocked(apiClient.post)
const request = jest.mocked(apiClient.request)
const maps = { opened: { '1': '2026-12-01' }, tasksDone: {} }
const options = Intl.DateTimeFormat().resolvedOptions()
const mockZone = (timeZone: string | undefined) =>
  jest.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
    .mockReturnValue({ ...options, timeZone: timeZone as string })

describe('#4723 Advent device-local day timezone transport', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    get.mockResolvedValue({ opened: {}, tasks_done: {}, streak: 2 })
    post.mockResolvedValue({ opened: {}, tasks_done: {}, streak: 2 })
    request.mockResolvedValue(null)
  })
  afterEach(() => jest.restoreAllMocks())

  it.each(['America/New_York', 'Asia/Tokyo', 'Europe/Warsaw', 'UTC'])('uses actual IANA %s on all private requests', async zone => {
    mockZone(zone)
    expect(resolveAdventTimeZone()).toBe(zone)
    const signal = new AbortController().signal
    await fetchAdventProgress(signal)
    await syncAdventProgress(maps)
    await fetchYearInReview(2026, signal)
    const encoded = encodeURIComponent(zone)
    expect(get).toHaveBeenNthCalledWith(1, `/advent/progress/?timezone=${encoded}`, 10000, { signal })
    expect(post).toHaveBeenCalledWith(`/advent/progress/?timezone=${encoded}`, { opened: maps.opened, tasks_done: {} }, 10000)
    expect(get).toHaveBeenNthCalledWith(2, `/advent/year-in-review/?year=2026&timezone=${encoded}`, 10000, { signal })
  })

  it.each([undefined, '', '+01:00', '+0100', '-0800', 'Bad/Zone', 'localtime', 'posixrules', 'Factory'])('omits unavailable or invalid zone %p', async zone => {
    mockZone(zone)
    expect(resolveAdventTimeZone()).toBeNull()
    await fetchAdventProgress()
    await syncAdventProgress(maps)
    await fetchYearInReview(2026)
    expect(get).toHaveBeenNthCalledWith(1, '/advent/progress/', 10000, { signal: undefined })
    expect(post).toHaveBeenCalledWith('/advent/progress/', { opened: maps.opened, tasks_done: {} }, 10000)
    expect(get).toHaveBeenNthCalledWith(2, '/advent/year-in-review/?year=2026', 10000, { signal: undefined })
  })

  it('uses the captured zone instead of reading the device again for a query key or delayed mutation', async () => {
    mockZone('Asia/Tokyo')
    const captured = 'America/New_York'
    await fetchAdventProgress(undefined, captured)
    await syncAdventProgress(maps, captured)
    await fetchYearInReview(2026, undefined, captured)
    expect(get.mock.calls.map(([endpoint]) => endpoint)).toEqual([
      '/advent/progress/?timezone=America%2FNew_York',
      '/advent/year-in-review/?year=2026&timezone=America%2FNew_York',
    ])
    expect(post.mock.calls[0]?.[0]).toBe('/advent/progress/?timezone=America%2FNew_York')
    expect(queryKeys.adventProgress('owner-a', captured)).not.toEqual(queryKeys.adventProgress('owner-a', 'Asia/Tokyo'))
    expect(queryKeys.adventProgress('owner-a', captured)).not.toEqual(queryKeys.adventProgress('owner-b', captured))
    expect(queryKeys.adventYearInReview('owner-a', 2026, captured))
      .not.toEqual(queryKeys.adventYearInReview('owner-a', 2026, 'Asia/Tokyo'))
    expect(queryKeys.adventYearInReview('owner-a', 2026, null)).not.toEqual(queryKeys.adventYearInReview('owner-a', 2026, 'UTC'))
  })

  it('omits unsupported explicitly supplied zone instead of falling back to a guessed device zone', async () => {
    mockZone('UTC')
    await fetchAdventProgress(undefined, '+0100')
    await syncAdventProgress(maps, 'Bad/Zone')
    await fetchYearInReview(2026, undefined, 'Factory')
    expect(get.mock.calls.map(([endpoint]) => endpoint)).toEqual([
      '/advent/progress/', '/advent/year-in-review/?year=2026',
    ])
    expect(post.mock.calls[0]?.[0]).toBe('/advent/progress/')
  })

  it('refreshes zone on resume and reconnect and refuses old captured keys before their requests', async () => {
    const zone = mockZone('America/New_York')
    let resume!: () => void
    let network!: (online: boolean) => void
    const removeResume = jest.fn()
    const removeOnline = jest.fn()
    jest.spyOn(appResume, 'subscribeAppResume').mockImplementation(({ onResume }) => {
      resume = onResume
      return removeResume
    })
    jest.spyOn(onlineManager, 'subscribe').mockImplementation(listener => {
      network = listener
      return removeOnline
    })
    const { result, unmount } = await renderHook(() => useAdventTimeZone(true))
    expect(result.current).toBe('America/New_York')
    expect(() => assertCurrentAdventTimeZone(result.current)).not.toThrow()
    zone.mockReturnValue({ ...options, timeZone: 'Europe/Warsaw' })
    expect(() => assertCurrentAdventTimeZone(result.current)).toThrow('Advent timezone changed before request')
    await act(async () => { resume() })
    expect(result.current).toBe('Europe/Warsaw')
    zone.mockReturnValue({ ...options, timeZone: 'Asia/Tokyo' })
    await act(async () => { network(false) })
    expect(result.current).toBe('Europe/Warsaw')
    await act(async () => { network(true) })
    expect(result.current).toBe('Asia/Tokyo')
    expect(() => assertCurrentAdventTimeZone(result.current)).not.toThrow()
    await unmount()
    expect(removeResume).toHaveBeenCalledTimes(1)
    expect(removeOnline).toHaveBeenCalledTimes(1)
    expect(get).not.toHaveBeenCalled()
  })

  it('leaves public campaign and guest handoff endpoints and authorization unchanged', async () => {
    mockZone('Europe/Warsaw')
    const payload = { session_key: 'synthetic', progress: { opened: {}, tasks_done: {} } }
    await fetchAdventCampaign()
    await sendAdventGuestHandoff(payload)
    expect(get).toHaveBeenCalledWith('/advent/campaigns/current/', 10000, { skipAuth: true, signal: undefined })
    expect(request).toHaveBeenCalledWith('/advent/progress/guest-handoff/',
      { method: 'POST', body: JSON.stringify(payload), skipAuth: true }, 5000)
  })
})
