import { CoordinateConverter } from './coordinateConverter'
import { RouteValidator } from './routeValidator'
import type { LatLng } from '@/types/coordinates'

export type NearbyWalkOrigin = LatLng & { accuracy?: number | null; timestamp?: number }
export type NearbyWalkEstimate = { distanceMeters: number; bearingDegrees: number; uncertain: boolean }

const MAX_TRUSTED_FIX_AGE_MS = 30_000

/** A geometric orientation only: no road/pedestrian access or obstacle claims. */
export function nearbyWalkEstimate(origin: NearbyWalkOrigin | null | undefined, target: LatLng | null | undefined, now: number): NearbyWalkEstimate | null {
  if (!origin || !target || !CoordinateConverter.isValid(origin) || !CoordinateConverter.isValid(target)) return null
  const distanceMeters = CoordinateConverter.distance(origin, target)
  // Below a metre is indistinguishable as a separate place; ordinary route
  // duplicate guard remains unchanged for every mode.
  if (!Number.isFinite(distanceMeters) || distanceMeters < 1 || distanceMeters >= RouteValidator.MIN_DISTANCE) return null
  const rad = Math.PI / 180
  const a = origin.lat * rad, b = target.lat * rad
  const d = (target.lng - origin.lng) * rad
  const bearingDegrees = (Math.atan2(Math.sin(d) * Math.cos(b), Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(d)) / rad + 360) % 360
  const accurate = typeof origin.accuracy === 'number' && Number.isFinite(origin.accuracy)
    && origin.accuracy >= 0 && origin.accuracy <= Math.min(20, distanceMeters / 2)
  const fresh = typeof origin.timestamp === 'number' && Number.isFinite(origin.timestamp)
    && origin.timestamp <= now && now - origin.timestamp <= MAX_TRUSTED_FIX_AGE_MS
  return { distanceMeters, bearingDegrees, uncertain: !accurate || !fresh }
}
