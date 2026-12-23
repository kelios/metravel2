import type { TripBikeType } from '@/api/plannedTripsTypes'
import type { TransportMode } from '@/types/route'

/** Actual backend bike_type choices. No gravel or unsupported profile. */
export const TRIP_BIKE_TYPES: TripBikeType[] = ['regular', 'road', 'mountain', 'electric']
export const isTripBikeType = (value: unknown): value is TripBikeType =>
  TRIP_BIKE_TYPES.some(bikeType => bikeType === value)
export const normalizeMapBikeType = (value: unknown): TripBikeType =>
  isTripBikeType(value) ? value : 'regular'
export const ORS_BIKE_PROFILE = {
  regular: 'cycling-regular',
  road: 'cycling-road',
  mountain: 'cycling-mountain',
  electric: 'cycling-electric',
} as const satisfies Record<TripBikeType, string>

/** Explicit map bike profiles never reuse old generic-bike cached geometry. */
export function routeProfileKey(mode: TransportMode, bikeType?: TripBikeType): string {
  return mode === 'bike' && bikeType !== undefined ? `bike:${bikeType}` : mode
}
export function routingGeometryKey(mode: TransportMode, coords: readonly [number, number][], bikeType?: TripBikeType): string {
  return coords.length >= 2 ? `${routeProfileKey(mode, bikeType)}-${coords.map(point => point.join(',')).join('|')}` : ''
}
