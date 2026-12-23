import type { PlannedTrip, RoutePoint, RouteGeometry, RouteSummary, RoutingState } from '@/api/plannedTrips'
import { previewStopsCount, routablePreviewPoints } from './tripRoutePreview'
import type { TripRouteDisplayState } from './useTripRouteDisplay'

/** One immutable presentation snapshot, derived from the resolved route tuple. */
export interface TripRoutePresentation {
  readonly geometry: RouteGeometry | null
  readonly routingState: RoutingState | null
  readonly summary: RouteSummary | null
  readonly pointCount: number
  readonly routablePointCount: number
  readonly parentState: Readonly<{
    summary: RouteSummary | null
    routingState: RoutingState | null
    routablePointCount: number
  }>
  readonly exportTrip: Readonly<PlannedTrip>
}

export function buildTripRoutePresentation(
  trip: PlannedTrip,
  route: RoutePoint[],
  display: Pick<TripRouteDisplayState, 'geometry' | 'routingState' | 'summary'>,
): TripRoutePresentation {
  const { geometry, routingState } = display
  const pointCount = previewStopsCount(route)
  const routablePointCount = routablePreviewPoints(route).length
  // Coordinate-less stops still count as stops, but do not change the road.
  const summary = display.summary && display.summary.stopsCount !== pointCount
    ? { ...display.summary, stopsCount: pointCount }
    : display.summary
  return {
    geometry,
    routingState,
    summary,
    pointCount,
    routablePointCount,
    parentState: { summary, routingState, routablePointCount },
    exportTrip: { ...trip, route, routeGeometry: geometry, routingState, routeSummary: summary },
  }
}
