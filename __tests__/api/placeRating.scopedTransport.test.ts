import { getPlaceRating, ratePlace } from '@/api/placeRating'
import { fetchStatusWithTimeout, fetchWithTimeout } from '@/utils/fetchWithTimeout'
import { readSecureItem, removeSecureItems } from '@/utils/secureStorage'
import { setAuthInvalidationHandler } from '@/api/client'

let mockCookie = false
jest.mock('@/utils/fetchWithTimeout', () => ({ fetchWithTimeout: jest.fn(), fetchStatusWithTimeout: jest.fn() }))
jest.mock('@/utils/secureStorage', () => ({ getSecureItem: jest.fn(), readSecureItem: jest.fn(), setSecureItem: jest.fn(), removeSecureItems: jest.fn() }))
jest.mock('@/utils/authPlatform', () => ({
  ACCESS_TOKEN_STORAGE_KEY: 'fixture-token', shouldUseStoredAuthToken: () => !mockCookie,
  usesWebCookieAuth: () => mockCookie, getApiRequestCredentials: () => ({ credentials: mockCookie ? 'include' : 'omit' }),
}))
jest.mock('@/utils/logger', () => ({ devWarn: jest.fn(), devError: jest.fn() }))

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(res => { resolve = res })
  return { promise, resolve }
}
const unauthorized = () => ({ ok: false, status: 401, text: async () => JSON.stringify({ detail: 'Invalid token' }), headers: { get: () => null } }) as unknown as Response
beforeEach(() => { jest.clearAllMocks(); mockCookie = false })
afterEach(() => setAuthInvalidationHandler(null))

it('no rating request/body dispatched if owner retires while native credentials are read', async () => {
  let current = true
  const entered = deferred<void>(), credentials = deferred<{ value: string; unavailable: boolean }>()
  jest.mocked(readSecureItem).mockImplementationOnce(() => { entered.resolve(); return credentials.promise })
  const pending = ratePlace({ placeId: 900001, rating: 5 }, { owner: '900001', beforeFetch: () => {
    if (!current) throw Object.assign(new Error('retired'), { name: 'AbortError' })
  } })
  await entered.promise
  current = false
  credentials.resolve({ value: 'synthetic-B', unavailable: false })
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  expect(fetchWithTimeout).not.toHaveBeenCalled()
  expect(fetchStatusWithTimeout).not.toHaveBeenCalled()
  expect(removeSecureItems).not.toHaveBeenCalled()
})

it.each([false, true])('stale HTTP 401 does not retry, probe, clear or downgrade credentials (cookie=%s)', async (cookie) => {
  mockCookie = cookie
  let current = true
  const entered = deferred<void>(), response = deferred<Response>(), invalidate = jest.fn()
  setAuthInvalidationHandler(invalidate)
  jest.mocked(readSecureItem).mockResolvedValueOnce({ value: 'synthetic-A', unavailable: false })
  jest.mocked(fetchWithTimeout).mockImplementationOnce(() => { entered.resolve(); return response.promise })
  const pending = getPlaceRating(900002, { owner: '900001', beforeFetch: () => {
    if (!current) throw Object.assign(new Error('retired'), { name: 'AbortError' })
  } })
  await entered.promise
  current = false
  response.resolve(unauthorized())
  await expect(pending).rejects.toMatchObject({ status: 401 })
  expect(fetchWithTimeout).toHaveBeenCalledTimes(1)
  expect(fetchWithTimeout).toHaveBeenCalledWith(expect.stringContaining('/places/900002/rating/'), expect.objectContaining({ method: 'GET', headers: expect.objectContaining({ 'X-MeTravel-Expected-Owner': '900001' }), credentials: cookie ? 'include' : 'omit' }), expect.any(Number), { retry: false })
  expect(fetchStatusWithTimeout).not.toHaveBeenCalled()
  expect(removeSecureItems).not.toHaveBeenCalled()
  expect(invalidate).not.toHaveBeenCalled()
})
