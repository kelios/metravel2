import type { RoutePoint, TransportMode } from '@/types/route'
import { TRIP_PLAN_DRAFT_MAX_POINTS, type TripPlanDraftInput } from './tripPlanDraft'
import { translate as i18nT } from '@/i18n'

/** Preserve actual stops and transport, never infer article/place ids or geometry. */
export function buildMapTripPlanDraft(points: readonly RoutePoint[], transport: TransportMode): TripPlanDraftInput | null {
  if (points.length < 2 || points.length > TRIP_PLAN_DRAFT_MAX_POINTS ||
      !['car', 'foot', 'bike'].includes(transport)) return null
  const draftPoints: TripPlanDraftInput['points'] = []
  for (const point of points) {
    const title = point.address.trim().replace(/\s+/g, ' ')
    const lat = point.coordinates.lat
    const lng = point.coordinates.lng
    if (!title || title.length > 160 || !Number.isFinite(lat) || Math.abs(lat) > 90 ||
        !Number.isFinite(lng) || Math.abs(lng) > 180) return null
    draftPoints.push({ type: 'map', title, lat, lng })
  }
  return { title: i18nT('map:mapPlanDraft.title'), description: '', days: 1, transport, points: draftPoints }
}
