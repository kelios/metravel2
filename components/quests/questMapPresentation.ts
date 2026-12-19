import { haversineKm } from '@/utils/geo'
import { isBikeQuest, normalizeQuestTag } from '@/utils/questAudience'
import { formatDistanceMeters, ROUTE_DISTANCE_FORMAT } from '@/utils/distanceCalculator'
import { translate as i18nT } from '@/i18n'
import { readQuestTransportMode } from '@/utils/questTransportMode'

// Driving quests show markers only until an explicit, consecutive walking
// section is known. Never use a driving POI as a pedestrian transfer point.

export type QuestMapRouteMode = 'foot' | 'bike' | 'points'

export type QuestMapPointInput = {
  lat: number
  lng: number
  transportMode?: unknown
  id?: string
}

export type QuestWalkTail = {
  /** Index of the first explicitly pedestrian stop. */
  fromIndex: number
}

export type QuestMapPresentation =
  | { kind: 'routed'; routeMode: 'foot' | 'bike' }
  | { kind: 'points' }
  | { kind: 'split'; walkTail: QuestWalkTail }

/** A marked walk longer than this, as the crow flies, is not a confirmed short tail. */
const SHORT_WALK_TAIL_MAX_M = 5_000

export function isDrivingQuest(tags?: readonly string[] | null): boolean {
  if (isBikeQuest(tags ? [...tags] : tags)) return false
  return (tags ?? []).some((tag) => normalizeQuestTag(tag) === 'roadtrip')
}

/**
 * A `roadtrip` tag alone does not make a quest a drive: some walks carry it as
 * a theme (lepel-tsmok: citywalk + roadtrip, longest leg 0.56 km). A drive has
 * at least one leg no one walks between stops. Published roadtrip quests split
 * cleanly at this value (19.12.2026: walks ≤0.6 km, drives 7.2–34.9 km).
 */
const DRIVING_LEG_MIN_M = 3_000

/**
 * Every consecutive leg is known and walkable, and no stop is marked as driven —
 * the only case a roadtrip stays on foot. An author's `car` mark always wins.
 */
function allLegsWalkable(points: readonly QuestMapPointInput[]): boolean {
  if (points.length < 2 || !points.every(hasQuestCoordinate)) return false
  if (points.some((point) => readQuestTransportMode(point.transportMode) === 'car')) return false
  for (let index = 1; index < points.length; index += 1) {
    if (straightMeters([points[index - 1], points[index]]) >= DRIVING_LEG_MIN_M) return false
  }
  return true
}

function hasQuestCoordinate(point: { lat: number; lng: number }): boolean {
  return Number.isFinite(point.lat)
    && Number.isFinite(point.lng)
    && point.lat >= -90
    && point.lat <= 90
    && point.lng >= -180
    && point.lng <= 180
    && !(point.lat === 0 && point.lng === 0)
}

function straightMeters(points: readonly { lat: number; lng: number }[]): number {
  let sum = 0
  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1]
    const to = points[index]
    sum += haversineKm(from.lat, from.lng, to.lat, to.lng) * 1000
  }
  return sum
}

// The published Hel introduction explicitly identifies the last three stops
// as pedestrian. Match the exact suffix so an editorial reorder fails closed.
export const HEL_DRIVING_QUEST_ID = 'hel-jurata-amber'
const HEL_WALK_IDS = ['hel-fokarium', 'hel-latarnia', 'hel-kopiec-kaszubow']

function verifiedWalkTail(points: readonly QuestMapPointInput[], questId?: string): QuestWalkTail | null {
  let firstFoot: number
  if (questId === HEL_DRIVING_QUEST_ID && points.length > HEL_WALK_IDS.length) {
    firstFoot = points.length - HEL_WALK_IDS.length
    if (!HEL_WALK_IDS.every((id, index) => points[firstFoot + index].id === id)) return null
  } else {
    const modes = points.map((point) => readQuestTransportMode(point.transportMode))
    firstFoot = modes.indexOf('foot')
    if (firstFoot <= 0 || modes.slice(0, firstFoot).some((mode) => mode !== 'car')
      || modes.slice(firstFoot).some((mode) => mode !== 'foot')) return null
  }
  const line = points.slice(firstFoot)
  if (line.length < 2 || !line.every(hasQuestCoordinate)) return null
  const meters = straightMeters(line)
  return meters > 0 && meters <= SHORT_WALK_TAIL_MAX_M ? { fromIndex: firstFoot } : null
}

export function resolveQuestMapPresentation(input: {
  tags?: readonly string[] | null
  questId?: string
  points: readonly QuestMapPointInput[]
}): QuestMapPresentation {
  const isHelDrive = input.questId === HEL_DRIVING_QUEST_ID
  if (!isHelDrive && isBikeQuest(input.tags ? [...input.tags] : input.tags)) return { kind: 'routed', routeMode: 'bike' }
  if (!isHelDrive && (!isDrivingQuest(input.tags) || allLegsWalkable(input.points))) {
    return { kind: 'routed', routeMode: 'foot' }
  }
  const walkTail = verifiedWalkTail(input.points, input.questId)
  return walkTail ? { kind: 'split', walkTail } : { kind: 'points' }
}

/** Router options for the shared quest line. Driving presentations never enable it. */
export function questRouteGeometryRequest(presentation: QuestMapPresentation | null): {
  enabled: boolean
  routeMode: 'foot' | 'bike'
} {
  if (!presentation || presentation.kind !== 'routed') return { enabled: false, routeMode: 'foot' }
  return { enabled: true, routeMode: presentation.routeMode }
}

export function questMapRouteMode(presentation: QuestMapPresentation | null): QuestMapRouteMode | undefined {
  if (!presentation) return undefined
  return presentation.kind === 'routed' ? presentation.routeMode : 'points'
}

export function questPointsMapStatus(walkMeters?: number | null): string {
  if (typeof walkMeters === 'number' && Number.isFinite(walkMeters) && walkMeters > 0) {
    const distance = formatDistanceMeters(walkMeters, ROUTE_DISTANCE_FORMAT)
    if (distance) {
      return i18nT('quests:components.quests.QuestFullMap.routeStatus.drivePointsWalkTail', { value1: distance })
    }
  }
  return i18nT('quests:components.quests.QuestFullMap.routeStatus.pointsOnly')
}
