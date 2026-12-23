import type { LngLat } from '@/utils/routeExport'
import {
  closeQuestRouteLoop,
  getQuestRoutePoints,
  type QuestRouteGeometrySource,
  type QuestRouteMode,
  type QuestRoutePoint,
} from './questRouteGeometry'

type TrackFields = { routeTrack?: LngLat[]; routeSource?: QuestRouteGeometrySource }
type ExportInput<Mode extends QuestRouteMode | undefined = QuestRouteMode> = {
  steps: QuestRoutePoint[]
  pointsOnly: boolean
  closeLoop?: boolean
  routeMode: Mode
  currentTrack?: LngLat[]
  currentSource?: QuestRouteGeometrySource
  walkTailTrack?: readonly LngLat[] | null
}
type ExportPlan<Mode extends QuestRouteMode | undefined = QuestRouteMode> =
  | { kind: 'ready'; fields: TrackFields }
  | { kind: 'needs-route'; points: QuestRoutePoint[]; routeMode: Mode }

export const QUEST_EXPORT_ROUTE_TIMEOUT_MS = 15_000
const supplied = (track?: LngLat[]) => Array.isArray(track) && track.length >= 2 ? track : null

/** GPX and GeoJSON use precisely the same track and original waypoint list. */
export function resolveQuestExportDocument(input: {
  steps: QuestRoutePoint[]
  closeLoop?: boolean
  pointsOnly?: boolean
  routeTrack?: LngLat[]
  routeSource?: QuestRouteGeometrySource
}) {
  const points = getQuestRoutePoints(input.steps)
  const suppliedTrack = supplied(input.routeTrack)
  const waypointTrack = (input.closeLoop ? closeQuestRouteLoop(points) : points)
    .map(point => [point.lng, point.lat] as LngLat)
  const track = input.pointsOnly
    ? (input.routeSource === 'routed' ? suppliedTrack ?? [] : [])
    : suppliedTrack ?? waypointTrack
  return { points, track, suppliedTrack, source: input.routeTrack && input.routeSource ? input.routeSource : 'direct' as const }
}

/** Synchronous points-only handling preserves browser download activation. */
export function questPointsOnlyExportFields(tail?: readonly LngLat[] | null): TrackFields {
  return tail && tail.length >= 2 ? { routeTrack: [...tail], routeSource: 'routed' } : {}
}

/** Explicit surface policy: the full map requires a verified routed track;
 * the established offline helper accepts a supplied direct/default track.
 * Offline dispatch checks points-only/requireRoutedTrack before this plan.
 * Neither policy invents a route, or calls the provider for a single offline point.
 */
export function planQuestExportTrack<Mode extends QuestRouteMode | undefined>(
  input: ExportInput<Mode>,
  policy: 'full-map' | 'legacy-offline',
): ExportPlan<Mode> {
  if (input.pointsOnly) return { kind: 'ready', fields: questPointsOnlyExportFields(input.walkTailTrack) }
  const track = supplied(input.currentTrack)
  if (track && (policy === 'legacy-offline' || input.currentSource === 'routed')) {
    return { kind: 'ready', fields: { routeTrack: track, routeSource: input.currentSource ?? 'routed' } }
  }
  const points = input.closeLoop ? closeQuestRouteLoop(input.steps)
    : policy === 'legacy-offline' ? getQuestRoutePoints(input.steps) : input.steps
  if (policy === 'legacy-offline' && points.length < 2) return { kind: 'ready', fields: {} }
  return { kind: 'needs-route', points, routeMode: input.routeMode }
}

export function planQuestMapExport(input: ExportInput): ExportPlan {
  return planQuestExportTrack(input, 'full-map')
}

type Provider = (points: QuestRoutePoint[], options: { signal: AbortSignal; routeMode: QuestRouteMode }) =>
  Promise<{ track: LngLat[]; source: QuestRouteGeometrySource }>

/** Platform-independent request boundary. A late provider after the deadline
 * cannot make a direct or expired route look like a verified export. */
export async function resolveQuestMapExportFields(input: ExportInput, provider: Provider): Promise<TrackFields | null> {
  const plan = planQuestMapExport(input)
  if (plan.kind === 'ready') return plan.fields
  const controller = new AbortController()
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    const expired = new Promise<null>(resolve => {
      timeout = setTimeout(() => { controller.abort(); resolve(null) }, QUEST_EXPORT_ROUTE_TIMEOUT_MS)
    })
    const response = await Promise.race([
      provider(plan.points, { signal: controller.signal, routeMode: plan.routeMode }), expired,
    ])
    if (controller.signal.aborted || response?.source !== 'routed' || !supplied(response.track)) return null
    return { routeTrack: response.track, routeSource: response.source }
  } finally { if (timeout !== undefined) clearTimeout(timeout) }
}
