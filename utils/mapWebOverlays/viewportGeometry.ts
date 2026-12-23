import type { BBox } from '@/utils/overpass'
import { bboxAreaKm2, normalizeBBox } from '@/utils/overpass'

type Corner = { lat: number; lng: number }
type MapBounds = { getSouthWest?: () => Corner | null; getNorthEast?: () => Corner | null }
type MapViewport = { getBounds?: () => MapBounds | null }
export type ViewportPolicy = 'raw' | 'normalize'

/** One immutable snapshot of the Leaflet viewport, in degrees. No DOM movement.
 * OSM routes/POI/camping historically cap the raw viewport; feature and WFS
 * adapters clamp/sort before capping. Neither policy splits across ±180:
 * we preserve the existing provider bbox contract, not infer a wrapped query.
 */
export function readOverlayViewport(map: MapViewport): BBox | null {
  try {
    const bounds = map.getBounds?.()
    const sw = bounds?.getSouthWest?.()
    const ne = bounds?.getNorthEast?.()
    if (!sw || !ne || ![sw.lat, sw.lng, ne.lat, ne.lng].every(Number.isFinite)) return null
    return { south: sw.lat, west: sw.lng, north: ne.lat, east: ne.lng }
  } catch { return null }
}

/** Area is estimated in km² using the existing shared Overpass calculation.
 * Degenerate rectangles remain degenerate; rounding is for keys only.
 */
export function capOverlayViewport(input: Readonly<BBox>, maxAreaKm2: number, policy: ViewportPolicy = 'raw'): BBox | null {
  if (!Number.isFinite(maxAreaKm2) || maxAreaKm2 <= 0 ||
    ![input.south, input.west, input.north, input.east].every(Number.isFinite)) return null
  const bbox = policy === 'normalize' ? normalizeBBox(input) : { ...input }
  const area = bboxAreaKm2(bbox)
  if (!Number.isFinite(area) || area < 0) return null
  if (!(area > maxAreaKm2)) return bbox
  const factor = Math.sqrt(maxAreaKm2 / area)
  const centerLat = (bbox.north + bbox.south) / 2
  const centerLng = (bbox.east + bbox.west) / 2
  const halfLat = Math.abs(bbox.north - bbox.south) / 2 * factor
  const halfLng = Math.abs(bbox.east - bbox.west) / 2 * factor
  return { south: centerLat - halfLat, west: centerLng - halfLng, north: centerLat + halfLat, east: centerLng + halfLng }
}

/** Adapter-defined decimal quantization; never changes outgoing bbox. */
export function overlayViewportKey(bbox: Readonly<BBox>, decimals = 2): string {
  const scale = 10 ** decimals
  const round = (value: number) => Math.round(value * scale) / scale
  return [bbox.south, bbox.west, bbox.north, bbox.east].map(round).join('|')
}
