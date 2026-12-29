import { act, renderHook } from '@testing-library/react-native'
import { readAllMapPointsOffline, startLatestOfflineMapIndexReader, useOfflineMapIndex } from '@/hooks/map/useOfflineMapIndex'
import { offlineCatalog } from '@/services/offline/offlineCatalog'
import type { OfflineMapRegionSnapshot } from '@/services/offline/mapOfflineAdapter'
import type { OfflinePackageManifest } from '@/services/offline/types'

jest.mock('@/services/offline/offlineCatalog', () => ({ offlineCatalog: { subscribe: jest.fn(), list: jest.fn(), read: jest.fn() } }))
const deferred = <T,>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}
const point = (id: string) => ({
  id, title: id, lat: 50, lng: 20, address: id, categoryName: 'Castle', thumb: 'photo', urlTravel: '/travel/direct', slug: 'sample',
})
const snapshot = (...points: ReturnType<typeof point>[]) => ({ points }) as OfflineMapRegionSnapshot
const manifest = (key: string, type = 'map-region', status = 'ready') => ({ key, type, status }) as OfflinePackageManifest

beforeEach(() => {
  jest.mocked(offlineCatalog.subscribe).mockReset()
  jest.mocked(offlineCatalog.list).mockReset().mockResolvedValue([manifest('map-region:sample')])
  jest.mocked(offlineCatalog.read).mockReset()
})

it('reads only ready map snapshots without touching recency, deduplicates exact points and preserves mapped fields', async () => {
  jest.mocked(offlineCatalog.list).mockResolvedValue([
    manifest('map-region:one'), manifest('map-region:two'),
    manifest('map-region:pending', 'map-region', 'downloading'), manifest('article:other', 'article'),
  ])
  const second = { ...point('other'), lat: 51, urlTravel: '' }
  jest.mocked(offlineCatalog.read).mockResolvedValueOnce(snapshot(point('same')))
    .mockResolvedValueOnce(snapshot(point('same'), second))
  const result = await readAllMapPointsOffline()
  expect(jest.mocked(offlineCatalog.read).mock.calls).toEqual([
    ['map-region:one', undefined, { markOpened: false }],
    ['map-region:two', undefined, { markOpened: false }],
  ])
  expect(result).toHaveLength(2)
  expect(result[0]).toEqual({
    id: 'same', name: 'same', address: 'same', fullAddress: 'same', categoryName: 'Castle',
    coord: '50,20', lat: '50', lng: '20', travelImageThumbUrl: 'photo', imageUrl: 'photo',
    urlTravel: '/travel/direct', slug: 'sample',
  })
  expect(result[1]).toMatchObject({ id: 'other', coord: '51,20', slug: 'sample' })
  expect(result[1].urlTravel).not.toBe('')
})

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
  const old = deferred<OfflineMapRegionSnapshot>(), fresh = deferred<OfflineMapRegionSnapshot>()
  const unsubscribe = jest.fn()
  const read = jest.mocked(offlineCatalog.read).mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise)
  jest.mocked(offlineCatalog.subscribe).mockReturnValue(unsubscribe)
  const hook = await renderHook(({ online }: { online: boolean }) => useOfflineMapIndex(online), { initialProps: { online: false } })
  await act(async () => {})
  expect(read).toHaveBeenCalledTimes(1)
  await hook.rerender({ online: true })
  expect(unsubscribe).toHaveBeenCalledTimes(1)
  await act(async () => old.resolve(snapshot(point('old'))))
  expect(hook.result.current).toBeNull()
  expect(read).toHaveBeenCalledTimes(1)
  await hook.rerender({ online: false })
  expect(hook.result.current).toBeNull()
  await act(async () => fresh.resolve(snapshot(point('fresh'))))
  expect(hook.result.current?.map(item => item.id)).toEqual(['fresh'])
  await hook.unmount()
  expect(unsubscribe).toHaveBeenCalledTimes(2)
})
