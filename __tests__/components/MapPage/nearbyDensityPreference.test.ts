import { createNearbyDensityPreference } from '@/components/MapPage/TravelListPanel/nearbyDensityPreference'
it('#4508 defaults to photos and ignores delayed hydration after an explicit selection', async () => {
  let resolve!: (value: string | null) => void
  const storage = { getItem: jest.fn(() => new Promise<string | null>(done => { resolve = done })), setItem: jest.fn(async () => {}) }
  const pref = createNearbyDensityPreference(storage)
  expect(pref.read()).toBe('photos')
  const hydrated = pref.hydrate()
  await Promise.resolve()
  await pref.set('compact')
  resolve('photos'); await hydrated
  expect(pref.read()).toBe('compact')
  expect(storage.setItem).toHaveBeenLastCalledWith('metravel-map-nearby-density-v1', 'compact')
})
it('restores a valid compact preference on a new mount and writes ordered toggles', async () => {
  const storage = { getItem: jest.fn(async () => 'compact'), setItem: jest.fn(async () => {}) }
  const pref = createNearbyDensityPreference(storage)
  await pref.hydrate()
  expect(pref.read()).toBe('compact')
  await Promise.all([pref.set('photos'), pref.set('compact')])
  expect(storage.setItem.mock.calls).toEqual([['metravel-map-nearby-density-v1','photos'],['metravel-map-nearby-density-v1','compact']])
})
