import { readOverlayViewport, capOverlayViewport, overlayViewportKey } from '@/utils/mapWebOverlays/viewportGeometry'
import { bboxAreaKm2, normalizeBBox, type BBox } from '@/utils/overpass'

const oldCap = (bbox: BBox, limit: number) => {
  const area = bboxAreaKm2(bbox)
  if (!(area > limit)) return bbox
  const factor = Math.sqrt(limit / area)
  const lat = (bbox.north + bbox.south) / 2, lng = (bbox.east + bbox.west) / 2
  const h = Math.abs(bbox.north - bbox.south) / 2, w = Math.abs(bbox.east - bbox.west) / 2
  return { south: lat - h * factor, west: lng - w * factor, north: lat + h * factor, east: lng + w * factor }
}
it('reads finite corners only, no map mutation', () => {
  expect(readOverlayViewport({})).toBeNull()
  expect(readOverlayViewport({ getBounds: () => { throw Error('unready') } })).toBeNull()
  expect(readOverlayViewport({ getBounds: () => ({ getSouthWest: () => ({ lat: NaN, lng: 0 }), getNorthEast: () => ({ lat: 1, lng: 1 }) }) })).toBeNull()
  const map = { getBounds: () => ({ getSouthWest: () => ({ lat: 0, lng: 0 }), getNorthEast: () => ({ lat: 1, lng: 2 }) }), setView: jest.fn() }
  expect(readOverlayViewport(map)).toEqual({ south: 0, west: 0, north: 1, east: 2 })
  expect(map.setView).not.toHaveBeenCalled()
})
it.each([
  { south: 50.123, west: 19.456, north: 50.124, east: 19.456 },
  { south: 40, west: -15, north: 65, east: 40 },
  { south: 78, west: -30, north: 85, east: 50 },
  { south: -5, west: 179, north: 5, east: -179 },
  { south: -5, west: 179, north: 5, east: 181 },
])('preserves legacy raw and normalized bbox caps and quantization %j', bbox => {
  const before = { ...bbox }
  for (const limit of [1500, 2500, 5000]) {
    expect(capOverlayViewport(bbox, limit)).toEqual(oldCap(bbox, limit))
    expect(capOverlayViewport(bbox, limit, 'normalize')).toEqual(oldCap(normalizeBBox(bbox), limit))
  }
  expect(overlayViewportKey(bbox)).toBe([bbox.south, bbox.west, bbox.north, bbox.east].map(n => Math.round(n * 100) / 100).join('|'))
  expect(bbox).toEqual(before)
})
it('rejects invalid cap and non-finite rectangle', () => {
  expect(capOverlayViewport({ south: 0, west: 0, north: 1, east: 1 }, 0)).toBeNull()
  expect(capOverlayViewport({ south: 0, west: 0, north: Infinity, east: 1 }, 1500)).toBeNull()
})
