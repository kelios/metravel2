import { nearbyWalkEstimate } from '@/utils/nearbyWalkDirection'
import { getLiveNavigationFix, recordLiveNavigationFix, resetLiveUserPosition, publishLiveUserPosition } from '@/hooks/map/liveUserPosition'
import { RouteValidator } from '@/utils/routeValidator'

const now = 100_000
const origin = { lat: 50, lng: 19, accuracy: 5, timestamp: now - 1000 }
const target = { lat: 50.00036, lng: 19 }

it('supports a geometrically distinct ~40m walking orientation without weakening ordinary route validation', () => {
  const result = nearbyWalkEstimate(origin, target, now)!
  expect(result.distanceMeters).toBeCloseTo(40, 0)
  expect(result.bearingDegrees).toBeCloseTo(0)
  expect(result.uncertain).toBe(false)
  expect(RouteValidator.MIN_DISTANCE).toBe(100)
  expect(nearbyWalkEstimate(origin, origin, now)).toBeNull()
  expect(nearbyWalkEstimate(origin, { lat: NaN, lng: 19 }, now)).toBeNull()
  expect(nearbyWalkEstimate(origin, { lat: 50.002, lng: 19 }, now)).toBeNull()
})

it('requires explicit uncertainty acknowledgement for coarse, unknown, old or future fix', () => {
  for (const fix of [{ ...origin, accuracy: 50 }, { ...origin, accuracy: null },
    { ...origin, timestamp: now - 31_000 }, { ...origin, timestamp: now + 1 }]) {
    expect(nearbyWalkEstimate(fix, target, now)?.uncertain).toBe(true)
  }
  expect(nearbyWalkEstimate({ lat: origin.lat, lng: origin.lng }, target, now)?.uncertain).toBe(true)
})

it('raw accepted navigation fix is separate from movement-filtered marker and clears on location loss', () => {
  resetLiveUserPosition()
  const fix = { latitude: 50, longitude: 19, timestamp: now, accuracy: 50 }
  recordLiveNavigationFix(fix)
  expect(getLiveNavigationFix()).toEqual(fix)
  publishLiveUserPosition(null)
  expect(getLiveNavigationFix()).toBeNull()
  resetLiveUserPosition()
})
