import { act, renderHook, waitFor } from '@testing-library/react-native'
import { useSubscriptionsData } from '@/hooks/useSubscriptionsData'
import { useSubscriptionMutation } from '@/hooks/useSubscription'
import { queryKeys } from '@/api/queryKeys'
import { apiClient } from '@/api/client'
import { confirmAction } from '@/utils/confirmAction'
import { showToast } from '@/utils/toast'
import { createQueryWrapper } from '../helpers/testQueryClient'

let mockOwner = '1'
let mockGeneration = 0
jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true, authReady: true }) }))
jest.mock('@/hooks/useQueryOwner', () => ({ useQueryOwner: () => mockOwner }))
jest.mock('@/stores/authStore', () => ({
  useAuthStore: { getState: () => ({ isAuthenticated: true, userId: mockOwner }) },
  getAuthSessionGeneration: () => mockGeneration,
}))
jest.mock('@/api/client', () => ({ apiClient: { get: jest.fn(), delete: jest.fn(), post: jest.fn() } }))
jest.mock('@/utils/confirmAction', () => ({ confirmAction: jest.fn() }))
jest.mock('@/utils/toast', () => ({ showToast: jest.fn() }))
jest.mock('@/utils/haptics', () => ({ hapticImpact: jest.fn(), hapticNotification: jest.fn() }))

const page = (present: boolean) => ({
  count: present ? 1 : 0, next: null, previous: null,
  results: present ? [{ user: 2, display_name: 'Synthetic author', avatar_url: null, travels_total: 0, travels_preview: [] }] : [],
})
const confirm = jest.mocked(confirmAction)
const remove = jest.mocked(apiClient.delete)
const toast = jest.mocked(showToast)

beforeEach(() => {
  jest.clearAllMocks()
  mockOwner = '1'; mockGeneration = 0
  jest.mocked(apiClient.get).mockResolvedValue(page(true))
})

it('preserves the row and shows failure after 503, cancellation never mutates, success refetches and offers undo', async () => {
  const { result } = await renderHook(() => useSubscriptionsData({ readSubscribers: false }), { wrapper: createQueryWrapper().Wrapper })
  await waitFor(() => expect(result.current.authors).toHaveLength(1))
  confirm.mockResolvedValueOnce(false)
  await act(async () => { await result.current.handleUnsubscribe(2) })
  expect(remove).not.toHaveBeenCalled()
  confirm.mockResolvedValue(true)
  remove.mockRejectedValueOnce(new Error('synthetic 503'))
  await act(async () => { await result.current.handleUnsubscribe(2) })
  expect(result.current.authors).toHaveLength(1)
  expect(remove).toHaveBeenCalledTimes(1)
  expect(remove).toHaveBeenCalledWith('/user/2/unsubscribe/', undefined, { beforeFetch: expect.any(Function), scopedMutation: true })
  expect(toast).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'error', text2: 'Не удалось отписаться. Попробуйте позже.' }))
  jest.mocked(apiClient.get).mockResolvedValue(page(false))
  remove.mockResolvedValueOnce(null)
  await act(async () => { await result.current.handleUnsubscribe(2) })
  await waitFor(() => expect(result.current.authors).toHaveLength(0))
  expect(toast).toHaveBeenLastCalledWith(expect.objectContaining({ text1: 'Вы отписались', action: expect.objectContaining({ onPress: expect.any(Function) }) }))
  const undo = toast.mock.calls.at(-1)?.[0].action?.onPress
  const add = jest.mocked(apiClient.post)
  add.mockResolvedValueOnce(null)
  jest.mocked(apiClient.get).mockResolvedValue(page(true))
  await act(async () => { undo?.(); undo?.() })
  await waitFor(() => expect(result.current.authors).toHaveLength(1))
  expect(add).toHaveBeenCalledTimes(1)
  expect(add).toHaveBeenCalledWith('/user/2/subscribe/', undefined, undefined, { beforeFetch: expect.any(Function), scopedMutation: true })
})

it('does not dispatch a confirmation that settles after the owner changed', async () => {
  let settle!: (accepted: boolean) => void
  confirm.mockImplementationOnce(() => new Promise(resolve => { settle = resolve }))
  const { result, rerender } = await renderHook(() => useSubscriptionsData({ readSubscribers: false }), { wrapper: createQueryWrapper().Wrapper })
  await waitFor(() => expect(result.current.authors).toHaveLength(1))
  let work!: Promise<void>
  await act(async () => { work = result.current.handleUnsubscribe(2) })
  mockOwner = '3'; mockGeneration++
  await rerender()
  await act(async () => { settle(true); await work })
  expect(remove).not.toHaveBeenCalled()
})

it('a rejected native confirmation releases the lock and produces no mutation or feedback', async () => {
  confirm.mockRejectedValueOnce(new Error('synthetic confirmation closed')).mockResolvedValueOnce(false)
  const { result } = await renderHook(() => useSubscriptionsData({ readSubscribers: false }), { wrapper: createQueryWrapper().Wrapper })
  await act(async () => { await result.current.handleUnsubscribe(2) })
  await act(async () => { await result.current.handleUnsubscribe(2) })
  expect(confirm).toHaveBeenCalledTimes(2)
  expect(remove).not.toHaveBeenCalled()
  expect(toast).not.toHaveBeenCalled()
})

it('prevents duplicate confirmations and suppresses late success/undo after a same-owner session replacement', async () => {
  let settle!: (accepted: boolean) => void
  confirm.mockImplementationOnce(() => new Promise(resolve => { settle = resolve }))
  const { result } = await renderHook(() => useSubscriptionsData({ readSubscribers: false }), { wrapper: createQueryWrapper().Wrapper })
  await waitFor(() => expect(result.current.authors).toHaveLength(1))
  let first!: Promise<void>
  await act(async () => { first = result.current.handleUnsubscribe(2); await result.current.handleUnsubscribe(2) })
  expect(confirm).toHaveBeenCalledTimes(1)
  let finish!: (value: null) => void
  remove.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  await act(async () => { settle(true) })
  await waitFor(() => expect(remove).toHaveBeenCalledTimes(1))
  mockGeneration++
  await act(async () => { finish(null); await first })
  expect(toast).not.toHaveBeenCalled()
  expect(jest.mocked(apiClient.post)).not.toHaveBeenCalled()
})

it('retired successful operation cannot undo in a replacement same-owner session', async () => {
  confirm.mockResolvedValue(true)
  remove.mockResolvedValue(null)
  const { result } = await renderHook(() => useSubscriptionsData({ readSubscribers: false }), { wrapper: createQueryWrapper().Wrapper })
  await waitFor(() => expect(result.current.authors).toHaveLength(1))
  await act(async () => { await result.current.handleUnsubscribe(2) })
  const undo = toast.mock.calls.at(-1)?.[0].action?.onPress
  expect(undo).toEqual(expect.any(Function))
  mockGeneration++
  await act(async () => { undo?.() })
  expect(jest.mocked(apiClient.post)).not.toHaveBeenCalled()
})


it.each(['unmount', 'same-owner session retirement'])('preserves the authoritative status cache when a scoped list rejection follows %s', async (retirement) => {
  const { queryClient, Wrapper } = createQueryWrapper()
  const statusKey = queryKeys.subscriptionStatus('1', 2)
  queryClient.setQueryData(statusKey, true)
  confirm.mockResolvedValue(true)
  let reject!: (error: Error) => void
  remove.mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail }))
  const { result, unmount } = await renderHook(() => useSubscriptionsData({ readSubscribers: false }), { wrapper: Wrapper })
  await waitFor(() => expect(result.current.authors).toHaveLength(1))
  let work!: Promise<void>
  await act(async () => { work = result.current.handleUnsubscribe(2) })
  await waitFor(() => expect(remove).toHaveBeenCalledTimes(1))
  // The list action must not publish an unconfirmed status into another screen.
  const pendingStatus = queryClient.getQueryData(statusKey)
  if (retirement === 'unmount') await unmount()
  else mockGeneration++
  await act(async () => { reject(new Error('synthetic 503')); await work })
  expect(pendingStatus).toBe(true)
  expect(queryClient.getQueryData(statusKey)).toBe(true)
  expect(remove).toHaveBeenCalledTimes(1)
  expect(toast).not.toHaveBeenCalled()
})

it.each([false, true])('keeps the existing unscoped button transport, optimistic status and rejection rollback (subscribe=%s)', async (subscribe) => {
  const { queryClient, Wrapper } = createQueryWrapper()
  const statusKey = queryKeys.subscriptionStatus('1', 2)
  queryClient.setQueryData(statusKey, !subscribe)
  const add = jest.mocked(apiClient.post)
  const mutation = subscribe ? add : remove
  let reject!: (error: Error) => void
  mutation.mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail }))
  const { result } = await renderHook(() => useSubscriptionMutation(), { wrapper: Wrapper })
  let work!: Promise<unknown>
  await act(async () => { work = result.current.mutateAsync({ owner: '1', target: 2, subscribe }).catch(error => error) })
  await waitFor(() => expect(mutation).toHaveBeenCalledTimes(1))
  // Ordinary buttons still pass the owner guard, but do not use the separately
  // scoped list-only transport or its confirmed-only cache policy.
  const options = { beforeFetch: expect.any(Function) }
  if (subscribe) expect(add).toHaveBeenCalledWith('/user/2/subscribe/', undefined, undefined, options)
  else expect(remove).toHaveBeenCalledWith('/user/2/unsubscribe/', undefined, options)
  expect(queryClient.getQueryData(statusKey)).toBe(subscribe)
  await act(async () => { reject(new Error('synthetic 503')); await work })
  expect(queryClient.getQueryData(statusKey)).toBe(!subscribe)
  expect(mutation).toHaveBeenCalledTimes(1)
})
