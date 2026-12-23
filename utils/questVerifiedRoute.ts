import type { TranslationKey } from '@/i18n'
import { translate as i18nT } from '@/i18n'
import { formatDistanceMeters } from '@/utils/distanceCalculator'

/**
 * Public projection of `quests/services/verified_route.py`.
 * A null field is unknown. It is not a default of “no obstacle”.
 */
export const VERIFIED_ROUTE_MODES = ['walk', 'bike', 'mixed'] as const
export const VERIFIED_ROUTE_SOURCES = ['survey', 'verified_trace', 'official_route'] as const
export const VERIFIED_ROUTE_SCOPE = 'full_numbered_route'
/** Same bound as `VerifiedQuestRoute.MAX_DISTANCE_M`. */
export const VERIFIED_ROUTE_MAX_DISTANCE_M = 10_000_000
/**
 * Filter bands, not measured routes. The synthetic fixtures 1.4 km and 39 km
 * fall on opposite sides; a null length matches neither.
 */
export const VERIFIED_ROUTE_CITY_MAX_M = 5_000
export const VERIFIED_ROUTE_LONG_MIN_M = 20_000

export type VerifiedRouteMode = (typeof VERIFIED_ROUTE_MODES)[number]
export type VerifiedRouteSource = (typeof VERIFIED_ROUTE_SOURCES)[number]
export type VerifiedRouteChoice = 'any' | 'yes' | 'no'
export type VerifiedRouteLength = 'any' | 'to5km' | 'from20km'

export type VerifiedQuestRoute = {
  distanceM: number | null
  mode: VerifiedRouteMode
  sourceKind: VerifiedRouteSource
  checkedOn: string
  scope: typeof VERIFIED_ROUTE_SCOPE
  routeRevision: string
  stairs: boolean | null
  steepSlope: boolean | null
  stepFree: boolean | null
}

export type VerifiedRouteFilter = {
  length: VerifiedRouteLength
  mode: 'any' | VerifiedRouteMode
  stairs: VerifiedRouteChoice
  steepSlope: VerifiedRouteChoice
  stepFree: VerifiedRouteChoice
}

export const EMPTY_VERIFIED_ROUTE_FILTER: VerifiedRouteFilter = {
  length: 'any',
  mode: 'any',
  stairs: 'any',
  steepSlope: 'any',
  stepFree: 'any',
}

const ROW_KEYS = ['distance_m', 'mode', 'source_kind', 'checked_on', 'scope', 'route_revision', 'stairs', 'steep_slope', 'step_free'] as const
const DATE = /^\d{4}-\d{2}-\d{2}$/
const REVISION = /^[1-9]\d*$/

const MODE_KEYS: Record<VerifiedRouteMode, TranslationKey> = {
  walk: 'questRouteStatic:modeWalk',
  bike: 'questRouteStatic:modeBike',
  mixed: 'questRouteStatic:modeMixed',
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
}

function optionalBoolean(value: unknown): boolean | null | undefined {
  if (value === null) return null
  return typeof value === 'boolean' ? value : undefined
}

function optionalDistance(value: unknown): number | null | undefined {
  if (value === null) return null
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= VERIFIED_ROUTE_MAX_DISTANCE_M
    ? value
    : undefined
}

/** `null` — the quest has no confirmed route, or the payload is not the public contract. */
export function parseVerifiedQuestRoute(value: unknown): VerifiedQuestRoute | null {
  if (value == null) return null
  const row = record(value)
  if (!row) return null
  const keys = Object.keys(row)
  if (keys.length !== ROW_KEYS.length || ROW_KEYS.some(key => !keys.includes(key))) return null
  const distanceM = optionalDistance(row.distance_m)
  const stairs = optionalBoolean(row.stairs)
  const steepSlope = optionalBoolean(row.steep_slope)
  const stepFree = optionalBoolean(row.step_free)
  const mode = VERIFIED_ROUTE_MODES.find(item => item === row.mode)
  const sourceKind = VERIFIED_ROUTE_SOURCES.find(item => item === row.source_kind)
  const checkedOn = typeof row.checked_on === 'string' && DATE.test(row.checked_on) ? row.checked_on : null
  const routeRevision = typeof row.route_revision === 'string' && REVISION.test(row.route_revision) ? row.route_revision : null
  if (distanceM === undefined || stairs === undefined || steepSlope === undefined || stepFree === undefined
    || !mode || !sourceKind || row.scope !== VERIFIED_ROUTE_SCOPE || !checkedOn || !routeRevision) return null
  if (distanceM === null && stairs === null && steepSlope === null && stepFree === null) return null
  return { distanceM, mode, sourceKind, checkedOn, scope: VERIFIED_ROUTE_SCOPE, routeRevision, stairs, steepSlope, stepFree }
}

export function verifiedRouteFilterActive(filter: VerifiedRouteFilter): boolean {
  return filter.length !== 'any' || filter.mode !== 'any' || filter.stairs !== 'any'
    || filter.steepSlope !== 'any' || filter.stepFree !== 'any'
}

function choiceMatches(value: boolean | null, choice: VerifiedRouteChoice): boolean {
  if (choice === 'any') return true
  if (value === null) return false
  return choice === 'yes' ? value : !value
}

/** Active constraints require a confirmed value. Unknown and null are excluded. */
export function questMatchesVerifiedRoute(route: VerifiedQuestRoute | null | undefined, filter: VerifiedRouteFilter): boolean {
  if (!verifiedRouteFilterActive(filter)) return true
  if (!route) return false
  if (filter.mode !== 'any' && route.mode !== filter.mode) return false
  if (filter.length === 'to5km' && (route.distanceM === null || route.distanceM > VERIFIED_ROUTE_CITY_MAX_M)) return false
  if (filter.length === 'from20km' && (route.distanceM === null || route.distanceM < VERIFIED_ROUTE_LONG_MIN_M)) return false
  return choiceMatches(route.stairs, filter.stairs)
    && choiceMatches(route.steepSlope, filter.steepSlope)
    && choiceMatches(route.stepFree, filter.stepFree)
}

export function applyVerifiedRouteFilter<T extends { verifiedRoute?: VerifiedQuestRoute | null }>(
  quests: readonly T[],
  filter: VerifiedRouteFilter,
): T[] {
  if (!verifiedRouteFilterActive(filter)) return quests as T[]
  return quests.filter(quest => questMatchesVerifiedRoute(quest.verifiedRoute, filter))
}

/** Confirmed facts only. A null obstacle is omitted, never rendered as “none” or “accessible”. */
export function verifiedRouteFacts(route: VerifiedQuestRoute | null | undefined): string[] {
  if (!route) return []
  const mode = i18nT(MODE_KEYS[route.mode])
  const facts = [route.distanceM === null
    ? mode
    : i18nT('questRouteStatic:distanceWithMode', { distance: formatDistanceMeters(route.distanceM), mode })]
  if (route.stairs !== null) facts.push(i18nT(route.stairs ? 'questRouteStatic:stairsYes' : 'questRouteStatic:stairsNo'))
  if (route.steepSlope !== null) facts.push(i18nT(route.steepSlope ? 'questRouteStatic:steepYes' : 'questRouteStatic:steepNo'))
  if (route.stepFree !== null) facts.push(i18nT(route.stepFree ? 'questRouteStatic:stepFreeYes' : 'questRouteStatic:stepFreeNo'))
  return facts
}

export function verifiedRouteSummary(route: VerifiedQuestRoute | null | undefined): string {
  return verifiedRouteFacts(route).join(' · ')
}
