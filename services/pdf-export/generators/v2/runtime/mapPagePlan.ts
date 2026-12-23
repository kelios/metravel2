import type { ParsedRoutePreview } from '@/types/travelRoutes'

export function mapHasElevation(preview?: ParsedRoutePreview | null): boolean {
  return !!preview && Array.isArray(preview.elevationProfile) && preview.elevationProfile.length >= 2
}

function mapPageCapacity(locationCount: number, hasElevation: boolean) {
  const first = Math.min(Math.max(0, locationCount), hasElevation ? 0 : 6)
  const continuation = 10
  const pageCount = locationCount > 0 ? 1 + Math.ceil((locationCount - first) / continuation) : 0
  return { first, continuation, pageCount }
}

export function getMapPageCount(locationCount: number, hasElevation = false): number {
  return mapPageCapacity(locationCount, hasElevation).pageCount
}

export function planMapPages<T>(locations: readonly T[], hasElevation: boolean) {
  const capacity = mapPageCapacity(locations.length, hasElevation)
  const firstPageCards = locations.slice(0, capacity.first)
  const continuations: T[][] = []
  for (let start = capacity.first; start < locations.length; start += capacity.continuation) {
    continuations.push(locations.slice(start, start + capacity.continuation))
  }
  return {
    firstPageCards,
    continuations,
    pageCount: capacity.pageCount,
  }
}
