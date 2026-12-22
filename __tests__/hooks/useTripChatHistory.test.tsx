import React from 'react'
import { act, renderHook, waitFor } from '@testing-library/react-native'
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query'
import type { TripChatMessage } from '@/api/tripChat'
import { queryKeys } from '@/api/queryKeys'
import { captureSettingsOwnerScope } from '@/utils/settingsOwnerScope'
import { installBlockedAuthorGuard, resetBlockedAuthorStateForTests } from '@/api/blockSensitiveQueries'

const mockAuth = { isAuthenticated: true, userId: '1' as string | null }
let mockGeneration = 0
const mockFetch = jest.fn()
const mockSend = jest.fn()
jest.mock('@/stores/authStore', () => ({
  useAuthStore: Object.assign((selector: (state: typeof mockAuth) => unknown) => selector(mockAuth), {
    getState: () => mockAuth,
  }),
  getAuthSessionGeneration: () => mockGeneration,
}))
jest.mock('@/api/tripChat', () => ({
  fetchTripChat: jest.fn(),
  fetchTripChatMessages: (...args: unknown[]) => mockFetch(...args),
  markTripChatRead: jest.fn(),
  sendTripMessage: (input: unknown, beforeFetch: () => void) => { beforeFetch(); return mockSend(input) },
}))
import { chronologicalTripChatMessages, useTripChatMessages, useSendTripMessage } from '@/hooks/useTripChatApi'

const item = (id: number, threadId = 7, senderId = 2): TripChatMessage => ({
  id, threadId, senderId, text: 'synthetic ' + id, createdAt: '',
})
const fixture = Array.from({ length: 120 }, (_, i) => item(120 - i))
const serverPage = (threadId: number, options: { cursor?: string; limit: number }) => Promise.resolve(
  fixture.filter(row => !options.cursor || row.id < Number(options.cursor))
    .slice(0, options.limit).map(row => ({ ...row, threadId })),
)
const setup = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  return { client, wrapper }
}
beforeEach(() => {
  jest.clearAllMocks()
  mockAuth.userId = '1'
  mockAuth.isAuthenticated = true
  mockGeneration = 0
  onlineManager.setOnline(true)
  resetBlockedAuthorStateForTests()
  mockFetch.mockImplementation(serverPage)
})
afterEach(() => { onlineManager.setOnline(true); resetBlockedAuthorStateForTests() })

const ids = (data: Parameters<typeof chronologicalTripChatMessages>[0]) => chronologicalTripChatMessages(data).map(row => row.id)

it('enters at latest 50 and explicitly prepends 50/20 in chronological order, no full-history scan', async () => {
  const { wrapper } = setup()
  const { result } = await renderHook(() => useTripChatMessages(7), { wrapper })
  await waitFor(() => expect(ids(result.current.data)).toEqual(Array.from({ length: 50 }, (_, i) => i + 71)))
  expect(mockFetch).toHaveBeenCalledTimes(1)
  await act(async () => { await result.current.fetchNextPage() })
  expect(ids(result.current.data)).toEqual(Array.from({ length: 100 }, (_, i) => i + 21))
  await act(async () => { await result.current.fetchNextPage() })
  expect(ids(result.current.data)).toEqual(Array.from({ length: 120 }, (_, i) => i + 1))
  expect(result.current.hasNextPage).toBe(false)
  expect(mockFetch.mock.calls.map(([, opts]) => [opts.direction, opts.cursor, opts.limit]))
    .toEqual([['desc', undefined, 50], ['desc', '71', 50], ['desc', '21', 50]])
})

it('strips blocked senders without losing the raw cursor or auto-scanning empty pages', async () => {
  const { client, wrapper } = setup()
  const cleanup = installBlockedAuthorGuard(client, { getOwner: () => '1' })
  client.setQueryData(queryKeys.myBlockedUsers('1'), [{ id: 10, user: 2 }])
  try {
    const { result } = await renderHook(() => useTripChatMessages(7), { wrapper })
    await waitFor(() => expect(result.current.data?.pages[0].items).toEqual([]))
    expect(result.current.hasNextPage).toBe(true)
    expect(result.current.data?.pages[0].nextCursor).toBe('71')
    expect(mockFetch).toHaveBeenCalledTimes(1)
    mockFetch.mockResolvedValueOnce([item(70, 7, 3)])
    await act(async () => { await result.current.fetchNextPage() })
    expect(ids(result.current.data)).toEqual([70])
    expect(mockFetch.mock.calls[1][1].cursor).toBe('71')
  } finally { cleanup() }
})

it('deduplicates overlap using the freshest page and never repeats visible rows', () => {
  expect(chronologicalTripChatMessages({
    pages: [{ items: [item(5), item(4)], nextCursor: '4' },
      { items: [item(4), item(3)], nextCursor: undefined }],
    pageParams: [undefined, '4'],
  }).map(row => row.id)).toEqual([3, 4, 5])
})

it('owner/thread change cancels delayed reads and rejects their obsolete transport scope', async () => {
  const { wrapper, client } = setup()
  let resolve!: (rows: TripChatMessage[]) => void
  mockFetch.mockImplementationOnce(() => new Promise<TripChatMessage[]>(r => { resolve = r }))
  const { result, rerender } = await renderHook(({ threadId }) => useTripChatMessages(threadId), { wrapper, initialProps: { threadId: 7 } })
  await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1))
  const old = mockFetch.mock.calls[0][1]
  mockAuth.userId = '2'; mockGeneration++
  await rerender({ threadId: 8 })
  await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(2))
  expect(old.signal.aborted).toBe(true)
  expect(() => old.beforeFetch()).toThrow('Settings owner changed')
  await act(async () => { resolve([item(120)]) })
  expect(client.getQueryData(queryKeys.tripChatMessages('1', 7))).toBeUndefined()
  await waitFor(() => expect(result.current.data?.pages[0].items[0].threadId).toBe(8))
})


it('does not replay twenty loaded pages on send or re-entry; newer cursor fills gaps one bounded page at a time', async () => {
  const { wrapper, client } = setup()
  let rows = Array.from({ length: 1050 }, (_, i) => item(i + 1))
  mockFetch.mockImplementation((_thread: number, options: { direction: 'asc' | 'desc'; cursor?: string; limit: number }) =>
    Promise.resolve(rows.filter(row => !options.cursor || (options.direction === 'asc'
      ? row.id > Number(options.cursor) : row.id < Number(options.cursor)))
      .sort((a, b) => options.direction === 'asc' ? a.id - b.id : b.id - a.id).slice(0, options.limit)))
  client.setQueryData(queryKeys.tripChat('1', 99), {
    tripId: 99, threadId: 7, status: 'active', canPost: true, participants: [1, 2], unreadCount: 0,
  })
  const useBoth = () => ({ history: useTripChatMessages(7), send: useSendTripMessage() })
  const first = await renderHook(useBoth, { wrapper })
  await waitFor(() => expect(ids(first.result.current.history.data)).toHaveLength(50))
  for (let index = 1; index < 20; index++) {
    await act(async () => { await first.result.current.history.fetchNextPage() })
  }
  expect(mockFetch).toHaveBeenCalledTimes(20)
  expect(ids(first.result.current.history.data)).toEqual(Array.from({ length: 1000 }, (_, i) => i + 51))

  mockSend.mockResolvedValueOnce(item(1055, 7, 1))
  const scope = captureSettingsOwnerScope('1')!
  await act(async () => { await first.result.current.send.mutateAsync({ threadId: 7, tripId: 99, text: 'synthetic', scope }) })
  expect(mockSend).toHaveBeenCalledTimes(1)
  // Mutation settlement updates the real cache synchronously; the React
  // Query observer may receive its batched notification on the next tick.
  const afterSend = client.getQueryData<Parameters<typeof chronologicalTripChatMessages>[0]>(queryKeys.tripChatMessages('1', 7))
  expect(ids(afterSend).at(-1)).toBe(1055)
  expect(afterSend?.pages[0].newestCursor).toBe('1050')
  await waitFor(() => expect(ids(first.result.current.history.data).at(-1)).toBe(1055))
  expect(mockFetch).toHaveBeenCalledTimes(20)
  expect(first.result.current.history.data?.pages[0].newestCursor).toBe('1050')

  rows = Array.from({ length: 1110 }, (_, i) => item(i + 1))
  await first.unmount()
  const second = await renderHook(useBoth, { wrapper })
  await waitFor(() => expect(ids(second.result.current.history.data).at(-1)).toBe(1100))
  expect(mockFetch).toHaveBeenCalledTimes(21)
  expect(mockFetch.mock.calls[20][1]).toEqual(expect.objectContaining({ direction: 'asc', cursor: '1050', limit: 50 }))
  expect(second.result.current.history.hasMoreNewer).toBe(true)
  expect(ids(second.result.current.history.data)).toEqual(Array.from({ length: 1050 }, (_, i) => i + 51))
  await act(async () => { await second.result.current.history.refreshLatest() })
  expect(mockFetch).toHaveBeenCalledTimes(22)
  expect(mockFetch.mock.calls[21][1].cursor).toBe('1100')
  expect(ids(second.result.current.history.data)).toEqual(Array.from({ length: 1060 }, (_, i) => i + 51))
  expect(second.result.current.history.hasMoreNewer).toBe(false)
})
