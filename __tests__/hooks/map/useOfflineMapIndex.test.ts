import { act, renderHook } from '@testing-library/react-native'
import { startLatestOfflineMapIndexReader, useOfflineMapIndex } from '@/hooks/map/useOfflineMapIndex'
import { offlineCatalog } from '@/services/offline/offlineCatalog'
import { readAllMapPointsOffline } from '@/services/offline/mapOfflineAdapter'
import type { TravelCoords } from '@/types/types'

jest.mock('@/services/offline/offlineCatalog', () => ({ offlineCatalog: { subscribe: jest.fn() } }))
jest.mock('@/services/offline/mapOfflineAdapter', () => ({ readAllMapPointsOffline: jest.fn() }))
const deferred = <T,>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}
const point = (id: string) => [{ id }] as unknown as TravelCoords[]

it('serializes reads and coalesces catalog bursts, dropping superseded results', async () => {
  const first = deferred<string>(), latest = deferred<string>()
  const publish = jest.fn(), unsubscribe = jest.fn()
  let event!: () => void
  const read = jest.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(latest.promise)
  const stop = startLatestOfflineMapIndexReader({ read, publish, subscribe: listener => { event = listener; return unsubscribe } })
  event(); event(); event()
  expect(read).toHaveBeenCalledTimes(1)
  first.resolve('old'); await first.promise; await Promise.resolve()
  expect(publish).not.toHaveBeenCalled()
  expect(read).toHaveBeenCalledTimes(2)
  latest.resolve('latest'); await latest.promise; await Promise.resolve()
  expect(publish.mock.calls).toEqual([['latest']])
  stop(); stop(); event()
  expect(unsubscribe).toHaveBeenCalledTimes(1)
  expect(read).toHaveBeenCalledTimes(2)
})

it('offline→online discards in-flight commit, reactivating offline reads new catalog only', async () => {
  const old = deferred<TravelCoords[]>(), fresh = deferred<TravelCoords[]>()
  const unsubscribe = jest.fn()
  const read = jest.mocked(readAllMapPointsOffline).mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise)
  jest.mocked(offlineCatalog.subscribe).mockReturnValue(unsubscribe)
  const hook = await renderHook(({ online }: { online: boolean }) => useOfflineMapIndex(online), { initialProps: { online: false } })
  expect(read).toHaveBeenCalledTimes(1)
  await hook.rerender({ online: true })
  expect(unsubscribe).toHaveBeenCalledTimes(1)
  await act(async () => old.resolve(point('old')))
  expect(hook.result.current).toBeNull()
  expect(read).toHaveBeenCalledTimes(1)
  await hook.rerender({ online: false })
  expect(hook.result.current).toBeNull()
  await act(async () => fresh.resolve(point('fresh')))
  expect(hook.result.current).toEqual(point('fresh'))
  await hook.unmount()
  expect(unsubscribe).toHaveBeenCalledTimes(2)
})
