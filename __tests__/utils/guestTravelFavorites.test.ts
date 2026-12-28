import { Platform } from 'react-native'
import { QueryClient } from '@tanstack/react-query'
import { setActiveQueryClient } from '@/api/activeQueryClient'
import { queryKeys } from '@/api/queryKeys'
import { markTravelAsFavorite } from '@/api/travelsFavorites'
import { fetchAuthSessionIdentityApi } from '@/api/authIdentity'
import { captureGuestTravelAction, editGuestTravels, observeGuestTravels, transferGuestTravels, transferringGuestTravel } from '@/hooks/guestTravelTransfer'
import { shouldPersistQuery } from '@/utils/queryPersist'
import { armGuestTravelSync, takeGuestTravelGrant } from '@/utils/guestTravelFavorites'
import { beginAuthPublication } from '@/utils/authTransition'

let mockOwner: string | null = null
let mockGeneration = 0
const mockSignIns = new Set<string>()
jest.mock('@/stores/authStore', () => ({
  useAuthStore: { subscribe: () => () => undefined, getState: () => ({ isAuthenticated: !!mockOwner, userId: mockOwner }) },
  getAuthSessionGeneration: () => mockGeneration,
  takeGuestSignInHint: (owner: string) => mockSignIns.delete(owner),
}))
jest.mock('@/api/authIdentity', () => ({ fetchAuthSessionIdentityApi: jest.fn() }))
jest.mock('@/api/travelsFavorites', () => ({ markTravelAsFavorite: jest.fn() }))

const mark = jest.mocked(markTravelAsFavorite)
const identity = jest.mocked(fetchAuthSessionIdentityApi)
const originalOS = Platform.OS
const lockDescriptor = Object.getOwnPropertyDescriptor(navigator, 'locks')
const report = jest.fn()
const guest = queryKeys.favorites(null)
const account = queryKeys.favorites('42')
const item = (id: number | string) => ({
  id, type: 'travel' as const, title: 'Гродно', url: '/travels/grodno?returnTo=private#map', addedAt: 12,
})
let cache: QueryClient

beforeEach(() => {
  mockOwner = null
  mockGeneration++
  mockSignIns.add('42')
  mockSignIns.add('44')
  cache = new QueryClient()
  Platform.OS = 'web'
  setActiveQueryClient(cache)
  jest.clearAllMocks()
  identity.mockResolvedValue('42')
  mark.mockResolvedValue(undefined)
  window.localStorage.clear()
  window.sessionStorage.clear()
  takeGuestTravelGrant()
  Object.defineProperty(navigator, 'locks', { configurable: true, value: {
    request: (_key: string, run: () => void) => Promise.resolve().then(run),
  } })
})

afterEach(() => {
  if (lockDescriptor) Object.defineProperty(navigator, 'locks', lockDescriptor)
  else Reflect.deleteProperty(navigator, 'locks')
  jest.restoreAllMocks()
  cache.clear()
  window.localStorage.clear()
  setActiveQueryClient(null)
  Platform.OS = originalOS
})

it('restores a unique list after a reload and ignores an old persisted guest projection', async () => {
  await editGuestTravels(7, item(7))
  await editGuestTravels('7', item('7'))
  await editGuestTravels(8, item(8))
  await editGuestTravels('8')
  cache.clear()
  const stop = observeGuestTravels(report)
  expect(cache.getQueryData(guest)).toEqual([{ ...item(7), url: '/travels/grodno' }])
  expect(shouldPersistQuery(cache.getQueryCache().find({ queryKey: guest })!)).toBe(false)
  expect(identity).not.toHaveBeenCalled()
  expect(mark).not.toHaveBeenCalled()
  window.localStorage.clear()
  window.dispatchEvent(new StorageEvent('storage'))
  expect(cache.getQueryData(guest)).toEqual([])
  stop()
})

it.each(['/travels/null', '/travels/0', 'https://external.invalid/travels/1'])('uses the verified ID for an invalid path %s', async url => {
  await editGuestTravels(7, { ...item(7), url })
  expect(cache.getQueryData(guest)).toEqual([expect.objectContaining({ url: '/travels/7' })])
})

it('leaves cache unchanged on quota rejection and rejects path-like IDs', async () => {
  await expect(editGuestTravels('1/delete', item('1/delete'))).rejects.toThrow()
  jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
  await expect(editGuestTravels(7, item(7))).rejects.toThrow('quota')
  expect(cache.getQueryData(guest)).toBeUndefined()
})

it('claims once across concurrent effects without trusting optimistic cache or duplicating IDs', async () => {
  await editGuestTravels('7', item('7'))
  await editGuestTravels(8, item(8))
  mockOwner = '42'
  cache.setQueryData(account, [item('7')])
  await Promise.all([transferGuestTravels('42', report), transferGuestTravels('42', report)])
  expect(identity).toHaveBeenCalledTimes(1)
  expect(mark.mock.calls).toEqual([[7, expect.any(Function), '42'], [8, expect.any(Function), '42']])
  expect(cache.getQueryData(account)).toEqual([item('7'), expect.objectContaining({ id: 8 })])
  expect(cache.getQueryData(guest)).toEqual([])
  await transferGuestTravels('42', report)
  expect(identity).toHaveBeenCalledTimes(1)
  expect(report).not.toHaveBeenCalled()
})

it('pins the guest projection until the observer is disposed', async () => {
  jest.useFakeTimers()
  try {
    cache.setQueryDefaults(guest, { gcTime: 5 })
    const stop = observeGuestTravels(report)
    await editGuestTravels(7, item(7))
    jest.advanceTimersByTime(20)
    expect(cache.getQueryData(guest)).toHaveLength(1)
    stop()
    jest.advanceTimersByTime(20)
    expect(cache.getQueryData(guest)).toBeUndefined()
  } finally { jest.useRealTimers() }
})

it('preserves a readable guest list when Web Locks are unavailable', async () => {
  Reflect.deleteProperty(navigator, 'locks')
  await editGuestTravels(7, item(7))
  const write = jest.spyOn(Storage.prototype, 'setItem')
  const remove = jest.spyOn(Storage.prototype, 'removeItem')
  mockOwner = '42'
  await transferGuestTravels('42', report)
  expect(report).toHaveBeenCalledTimes(1)
  mockOwner = '44'
  await transferGuestTravels('44', report)
  expect(write).not.toHaveBeenCalled()
  expect(remove).not.toHaveBeenCalled()
  expect(identity).not.toHaveBeenCalled()
  expect(mark).not.toHaveBeenCalled()
  mockOwner = null
  const stop = observeGuestTravels(report)
  expect(cache.getQueryData(guest)).toEqual([expect.objectContaining({ id: 7 })])
  stop()
})

it.each(['remove', 'locks', 'both'])('quarantines owner A on %s failure before B signs in', async failure => {
  await editGuestTravels(7, item(7))
  mockOwner = '42'
  const locks = navigator.locks
  if (failure === 'both') jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
  if (failure === 'remove' || failure === 'both') {
    jest.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('quota') })
  }
  if (failure === 'locks') jest.spyOn(navigator.locks, 'request').mockRejectedValueOnce(new Error('lock'))
  await transferGuestTravels('42', report)
  jest.restoreAllMocks()
  Object.defineProperty(navigator, 'locks', { configurable: true, value: locks })
  expect(identity).not.toHaveBeenCalled()
  mockOwner = '44'
  identity.mockResolvedValue('44')
  await transferGuestTravels('44', report)
  expect(mark).not.toHaveBeenCalled()
  jest.isolateModules(() => {
    const restored = jest.requireActual<typeof import('@/utils/guestTravelFavorites')>('@/utils/guestTravelFavorites')
    expect(restored.takeGuestTravelGrant()).toBeUndefined()
    if (failure !== 'both') expect(restored.readGuestTravels()).toEqual([])
  })
  mockOwner = null
  const stop = observeGuestTravels(report)
  expect(cache.getQueryData(guest)).toEqual([])
  await editGuestTravels(8, item(8))
  expect(cache.getQueryData(guest)).toEqual([expect.objectContaining({ id: 8 })])
  stop()
})

it.each([false, true])('does not let B acquire A while the lock is pending, new revision: %s', async fresh => {
  await editGuestTravels(7, item(7))
  mockOwner = '42'
  let resume!: () => void
  const simple: { request: (name: string, callback: LockGrantedCallback<unknown>) => Promise<unknown> } = navigator.locks
  jest.spyOn(simple, 'request').mockImplementationOnce((_key, run) =>
    new Promise(resolve => { resume = () => resolve(Promise.resolve().then(() => run(null))) }))
  const transfer = transferGuestTravels('42', report)
  mockOwner = '44'
  identity.mockResolvedValue('44')
  await transferGuestTravels('44', report)
  mockOwner = null
  if (fresh) await editGuestTravels(8, item(8))
  resume()
  await transfer
  expect(mark).not.toHaveBeenCalled()
  const stop = observeGuestTravels(report)
  expect(cache.getQueryData(guest)).toEqual(fresh ? [expect.objectContaining({ id: 8 })] : [])
  stop()
})

it('rejects a wrong identity without making the reserved batch available to B', async () => {
  await editGuestTravels(7, item(7))
  mockOwner = '42'
  identity.mockResolvedValue('44')
  await transferGuestTravels('42', report)
  expect(identity).toHaveBeenCalledTimes(1)
  mockOwner = '44'
  await transferGuestTravels('44', report)
  expect(mark).not.toHaveBeenCalled()
  expect(cache.getQueryData(guest)).toEqual([])
})

it('only retries rejected IDs explicitly and guards against double retry', async () => {
  await editGuestTravels(7, item(7))
  await editGuestTravels(8, item(8))
  mockOwner = '42'
  mark.mockRejectedValueOnce(new Error('timeout'))
  await transferGuestTravels('42', report)
  expect(mark.mock.calls.map(([id]) => id)).toEqual([7, 8])
  expect(cache.getQueryData(account)).toEqual([expect.objectContaining({ id: 8 })])
  const retry = report.mock.calls[0][0]
  retry()
  retry()
  await new Promise(resolve => setTimeout(resolve, 0))
  expect(mark.mock.calls.map(([id]) => id)).toEqual([7, 8, 7])
  expect(cache.getQueryData(account)).toHaveLength(2)
})

it('invalidates an undo after login and rejects late ACKs across owner ABA', async () => {
  const guestAction = captureGuestTravelAction()
  await editGuestTravels(7, item(7))
  await editGuestTravels(8, item(8))
  beginAuthPublication()!.finish(true)
  mockOwner = '42'
  mark.mockImplementationOnce(async () => {
    expect(transferringGuestTravel('42', '7')).toBe(true)
    mockGeneration++
  })
  await transferGuestTravels('42', report)
  expect(mark).toHaveBeenCalledTimes(1)
  expect(cache.getQueryData(account)).toBeUndefined()
  expect(report).not.toHaveBeenCalled()
  mockOwner = null
  expect(guestAction()).toBe(false)
})

it.each(['fresh', 'expired', 'changed', 'cannot-retire'])('allows only a fresh explicit sync to offer cold confirmation: %s', async mode => {
  await editGuestTravels(7, item(7))
  armGuestTravelSync()
  if (mode === 'expired') jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 31 * 60_000)
  if (mode === 'changed') await editGuestTravels(8, item(8))
  if (mode === 'cannot-retire') jest.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('quota') })
  jest.isolateModules(() => {
    const restored = jest.requireActual<typeof import('@/utils/guestTravelFavorites')>('@/utils/guestTravelFavorites')
    const grant = restored.takeGuestTravelGrant()
    if (mode === 'fresh') expect(grant).toEqual({ revision: expect.any(String), confirm: true })
    else expect(grant).toBeUndefined()
    expect(restored.takeGuestTravelGrant()).toBeUndefined()
  })
})

it('does not silently sync a cold list and a confirmation cannot survive an owner change', async () => {
  await editGuestTravels(7, item(7))
  const grant = takeGuestTravelGrant(true)!
  const storage = jest.requireActual<typeof import('@/utils/guestTravelFavorites')>('@/utils/guestTravelFavorites')
  jest.spyOn(storage, 'takeGuestTravelGrant').mockReturnValueOnce({ ...grant, confirm: true })
  mockOwner = '42'
  const confirm = jest.fn()
  await transferGuestTravels('42', report, confirm)
  expect(confirm).toHaveBeenCalledTimes(1)
  expect(identity).not.toHaveBeenCalled()
  mockOwner = '44'
  confirm.mock.calls[0][0]()
  expect(identity).not.toHaveBeenCalled()
  expect(mark).not.toHaveBeenCalled()
})
