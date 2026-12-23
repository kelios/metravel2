import { haversineMeters } from '@/utils/geoDistance'
import type { LocationSnapshot, Coordinates, MapLocationState } from './useMapCoordinates'

export type LocationFixReason = 'watch' | 'explicit' | 'cached'
type TrustedSnapshot = LocationSnapshot & { timestamp: number }
export type LocationTransitionState = {
  trusted: LocationSnapshot | null
  published: LocationSnapshot | null
}
type Command =
  | { kind: 'freshness'; receivedAt: number }
  | { kind: 'rememberTrusted'; fix: TrustedSnapshot }
  | { kind: 'viewport'; coordinates: Coordinates; source: 'cache' | 'geolocation' }
  | { kind: 'state'; state: MapLocationState }
  | { kind: 'clearRefreshing' }
  | { kind: 'clearError' }
  | { kind: 'persistAndPublish'; fix: TrustedSnapshot }

export function isValidCoordinate(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) &&
    lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180
}

/** Pure GPS policy. Watch movement is compared to the last published point, not the last tick. */
export function deriveLocationTransition(
  previous: LocationTransitionState,
  location: LocationSnapshot,
  reason: LocationFixReason,
  receivedAt: number,
): { commands: Command[]; anchored: boolean } {
  const latitude = Number(location.latitude)
  const longitude = Number(location.longitude)
  if (!isValidCoordinate(latitude, longitude)) return { commands: [], anchored: false }

  const coordinates = { latitude, longitude }
  const accuracy = typeof location.accuracy === 'number' ? location.accuracy : null
  if (reason === 'cached') return {
    anchored: true,
    commands: [
      { kind: 'viewport', coordinates, source: 'cache' },
      { kind: 'state', state: {
        status: 'cached', coordinates, accuracy,
        timestamp: typeof location.timestamp === 'number' ? location.timestamp : null,
        canAskAgain: true,
      } },
    ],
  }

  const fix = {
    ...coordinates,
    accuracy,
    timestamp: typeof location.timestamp === 'number' ? location.timestamp : receivedAt,
  }
  const commands: Command[] = [{ kind: 'freshness', receivedAt }, { kind: 'rememberTrusted', fix }]
  if (reason === 'watch' && previous.trusted) {
    const reference = previous.published ?? previous.trusted
    if (haversineMeters(reference.latitude, reference.longitude, latitude, longitude) >= 12) {
      commands.push({ kind: 'persistAndPublish', fix })
    }
    commands.push({ kind: 'clearRefreshing' })
    return { commands, anchored: false }
  }

  commands.push(
    { kind: 'viewport', coordinates, source: 'geolocation' },
    { kind: 'state', state: {
      status: 'current', coordinates, accuracy, timestamp: fix.timestamp, canAskAgain: true,
    } },
    { kind: 'clearError' },
    { kind: 'persistAndPublish', fix },
  )
  return { commands, anchored: true }
}
