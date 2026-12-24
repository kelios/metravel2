import { Platform } from 'react-native'
import { apiClient } from '@/api/client'
import { fetchPublicWithSession } from '@/api/publicFetchWithSession'
import { fetchFilters, fetchFiltersCountry, fetchAllCountries } from '@/api/misc'
import { allowsUnverifiedPublicRead } from '@/api/publicCatalogReadPaths'
import { beginAuthPublication, canReadPublicAsGuest, isAuthTransitionBlocked, resetAuthTransitionForTests } from '@/utils/authTransition'

const originalFetch = global.fetch
const originalOS = Platform.OS
const network = jest.fn()
const answer = (value: unknown = []) => ({ ok: true, status: 200, statusText: 'OK', headers: new Headers({ 'Content-Type': 'application/json' }), json: async () => value, text: async () => JSON.stringify(value) }) as Response
const failure = () => {
  const check = beginAuthPublication('verification')!
  check.markVerificationUnavailable()
  check.finish(false)
}

beforeEach(() => {
  resetAuthTransitionForTests()
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
  document.cookie = 'csrftoken=fixture-csrf; path=/'
  network.mockReset().mockResolvedValue(answer())
  global.fetch = network
})
afterEach(() => {
  resetAuthTransitionForTests()
  global.fetch = originalFetch
  Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS })
  document.cookie = 'csrftoken=; Max-Age=0; path=/'
})

it('settled unavailable identity leaves writes/private reads blocked but places and home read without any owner header', async () => {
  failure()
  expect(isAuthTransitionBlocked()).toBe(true)
  for (const path of ['/api/places/catalog/', '/api/travels/of-month/']) {
    await expect(fetchPublicWithSession(path, { headers: { Authorization: 'Token secret', Cookie: 'secret', 'X-CSRFToken': 'secret', 'X-Expected-Owner': '2', 'If-None-Match': 'signed-variant', 'If-Modified-Since': 'old', Accept: 'application/json' } }, 500)).resolves.toMatchObject({ status: 200 })
    const init = network.mock.calls.at(-1)?.[1]
    expect(init).toMatchObject({ credentials: 'omit', cache: 'no-store', headers: { Accept: 'application/json' } })
    expect(Object.keys(init.headers)).toEqual(['Accept'])
  }
  await expect(apiClient.get('/user/me/')).rejects.toMatchObject({ name: 'AbortError' })
  await expect(apiClient.post('/ratings/', { id: 1 })).rejects.toMatchObject({ name: 'AbortError' })
  await expect(fetchPublicWithSession('/api/places/catalog/', { method: 'POST' }, 1000)).rejects.toMatchObject({ name: 'AbortError' })
  expect(network).toHaveBeenCalledTimes(2)
})

it.each(['web', 'android', 'ios'])('trips catalog strips cookie and CSRF on %s while private trip detail remains blocked', async platform => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: platform })
  failure()
  await expect(apiClient.getPublicCatalog('/public-trips/?type=car')).resolves.toEqual([])
  expect(network.mock.calls[0][1]).toMatchObject({ credentials: 'omit', headers: { 'Content-Type': 'application/json' } })
  expect(network.mock.calls[0][1].headers).not.toHaveProperty('X-CSRFToken')
  await expect(apiClient.get('/public-trips/42/')).rejects.toMatchObject({ name: 'AbortError' })
  await expect(apiClient.getPublicCatalog('/trips/planned/me/')).rejects.toMatchObject({ name: 'AbortError' })
  expect(network).toHaveBeenCalledTimes(1)
})

it.each(['issuance', 'verification'] as const)('does not open public allowance for %s without unavailable verification proof', async kind => {
  const lease = beginAuthPublication(kind)!
  if (kind === 'issuance') lease.markVerificationUnavailable()
  lease.finish(false)
  expect(canReadPublicAsGuest()).toBe(false)
  await expect(fetchPublicWithSession('/api/places/catalog/', {}, 500)).rejects.toMatchObject({ name: 'AbortError' })
  expect(network).not.toHaveBeenCalled()
})

it('reruns a public read interrupted by a failed verification as a guest, never replay a private request', async () => {
  let release: (response: Response) => void = () => undefined
  network.mockImplementationOnce(() => new Promise(resolve => { release = resolve }))
  const initial = fetchPublicWithSession('/api/places/catalog/', {}, 1000)
  failure()
  release(answer())
  await expect(initial).resolves.toMatchObject({ status: 200 })
  expect(network.mock.calls.map(([, options]) => options.credentials)).toEqual(['include', 'omit'])
})

it('slow guest read survives another unavailable proof for the same credentials', async () => {
  failure()
  let release: (response: Response) => void = () => undefined
  network.mockImplementationOnce(() => new Promise(resolve => { release = resolve }))
  const pending = fetchPublicWithSession('/api/places/catalog/', {}, 1000)
  const check = beginAuthPublication('verification')!
  release(answer())
  check.markVerificationUnavailable()
  check.finish(false)
  await expect(pending).resolves.toMatchObject({ status: 200 })
  expect(network).toHaveBeenCalledTimes(1)
})

it('drops an anonymous answer that arrives after recovery, and uses the verified cookie on the next read', async () => {
  failure()
  let release: (response: Response) => void = () => undefined
  network.mockImplementationOnce(() => new Promise(resolve => { release = resolve }))
  const old = fetchPublicWithSession('/api/places/catalog/', {}, 1000)
  const proof = beginAuthPublication('verification')!
  proof.finish(true)
  release(answer())
  await expect(old).rejects.toMatchObject({ name: 'AbortError' })
  expect(canReadPublicAsGuest()).toBe(false)
  await expect(fetchPublicWithSession('/api/places/catalog/', {}, 1000)).resolves.toMatchObject({ status: 200 })
  expect(network.mock.calls.map(([, options]) => options.credentials)).toEqual(['omit', 'include'])
})

it('never reruns a pre-issuance catalogue read as guest under a later failed proof', async () => {
  let release: (response: Response) => void = () => undefined
  network.mockImplementationOnce(() => new Promise(resolve => { release = resolve }))
  const old = fetchPublicWithSession('/api/places/catalog/', {}, 1000)
  const issuance = beginAuthPublication('issuance')!
  issuance.finish(true)
  failure()
  release(answer())
  await expect(old).rejects.toMatchObject({ name: 'AbortError' })
  expect(network).toHaveBeenCalledTimes(1)
})

it.each([true, false])('no guest result crosses a settled non-transient proof (%s) even if a subsequent probe fails', async proven => {
  failure()
  let release: (response: Response) => void = () => undefined
  network.mockImplementationOnce(() => new Promise(resolve => { release = resolve }))
  const old = fetchPublicWithSession('/api/places/catalog/', {}, 1000)
  beginAuthPublication('verification')!.finish(proven)
  failure()
  release(answer())
  await expect(old).rejects.toMatchObject({ name: 'AbortError' })
  expect(network).toHaveBeenCalledTimes(1)
})

it('dictionary reads are always genuinely public, even while identity proof failed', async () => {
  failure()
  network.mockResolvedValue(answer(Object.fromEntries(
    ['categories', 'categoryTravelAddress', 'companions', 'complexity', 'month', 'over_nights_stay', 'sortings', 'transports'].map(key => [key, []]),
  )))
  await fetchFilters({ throwOnError: true })
  network.mockResolvedValue(answer([]))
  await fetchFiltersCountry({ throwOnError: true })
  await fetchAllCountries({ throwOnError: true })
  expect(network.mock.calls.map(([, options]) => options.credentials)).toEqual(['omit', 'omit', 'omit'])
})

it('only known catalogue GET/HEAD paths can opt in, not private detail, mutations or owner proofs', () => {
  expect(allowsUnverifiedPublicRead('/api/places/catalog/', 'HEAD')).toBe(true)
  for (const path of ['/api/places/42/?viewer=session', '/api/places/catalog/?viewer=session', '/api/public-trips/42/', '/api/trips/planned/me/', '/api/user/me/', '/api/travels/?include_match_reason=1']) {
    expect(allowsUnverifiedPublicRead(path, 'GET')).toBe(false)
  }
  expect(allowsUnverifiedPublicRead('/api/public-trips/', 'POST')).toBe(false)
})
