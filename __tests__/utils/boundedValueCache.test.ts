import { BoundedValueCache } from '@/utils/boundedValueCache'
import { optimizeImageUrl } from '@/utils/imageProxy'
import { strToLatLng } from '@/components/MapPage/Map/utils'

it('#5222 FIFO retains null, zero, empty keys and exact batch order', () => {
  const cache = new BoundedValueCache<string, number | null>(4, 'fifo', 2)
  cache.set('', 0); cache.set('null', null); cache.set('c', 3); cache.set('d', 4)
  expect(cache.has('null')).toBe(true)
  expect(cache.get('null')).toBeNull()
  expect(cache.get('missing')).toBeUndefined()
  cache.set('e', 5)
  expect(cache.size).toBe(3)
  expect(cache.has('')).toBe(false); expect(cache.has('null')).toBe(false); expect(cache.get('c')).toBe(3)
})
it('LRU promotes hits independently of FIFO', () => {
  const cache = new BoundedValueCache<string, number>(3, 'lru', 1)
  cache.set('a', 1); cache.set('b', 2); cache.set('c', 3)
  expect(cache.get('a')).toBe(1)
  cache.set('d', 4)
  expect(cache.has('b')).toBe(false); expect(cache.get('a')).toBe(1)
  cache.set('a', 5)
  expect(cache.size).toBe(3); expect(cache.get('a')).toBe(5)
})
it.each([[400, 50], [6000, 1200]])('bounded under ten thousand distinct keys: cap %s batch %s', (capacity, batch) => {
  const cache = new BoundedValueCache<number, number>(capacity, 'fifo', batch)
  for (let i = 0; i < 10_000; i++) {
    cache.set(i, i)
    expect(cache.size).toBeLessThanOrEqual(capacity)
  }
  expect(cache.has(0)).toBe(false); expect(cache.get(9999)).toBe(9999)
})
it('existing optimization and coordinate parser outputs remain stable across repeated derived keys', () => {
  const previous = process.env.EXPO_PUBLIC_API_URL
  try {
    process.env.EXPO_PUBLIC_API_URL = 'https://metravel.by/api'
    const source = 'https://metravel.by/gallery/682/gallery/sample.webp'
    const actual = optimizeImageUrl(source, { width: 300 })
    expect(new URL(actual!).searchParams.get('w')).toBe('320')
    expect(optimizeImageUrl(source, { width: 300 })).toBe(actual)
    expect(strToLatLng('50,19', { lat: 50, lng: 19 })).toEqual([19, 50])
    expect(strToLatLng('50,19', { lat: 19, lng: 50 })).toEqual([50, 19])
    expect(strToLatLng('50,19', { lat: 50, lng: 19 })).toEqual([19, 50])
    expect(strToLatLng('invalid')).toBeNull()
  } finally { process.env.EXPO_PUBLIC_API_URL = previous }
})
