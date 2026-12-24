import { API_BASE_URL } from '@/api/apiConfig'
import { fetchJsonWithTimeout } from '@/utils/fetchWithTimeout'
import { buildQuestPath, buildTravelPath } from '@/utils/routePaths'
import { GAME_SLUG_PATTERN } from './gameActivityAddress'
import { parseGameActivityDetail } from './gameActivityDetail'
import type { GameActivity } from './gameActivity'
import { parseHunt, type HuntDetail } from './huntActivity'
import { huntApproachMapUrl, parseHuntApproaches } from './huntApproaches'

export type HuntApproach = { latitude: number; longitude: number }
export type HuntApproachResult = { point: HuntApproach | null; fallback: string | null }

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
}

function coordinate(value: unknown, limit: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit
}

/** Separate live DTO; malformed or unknown proof does not make the game unplayable. */
export function parseHuntApproach(raw: unknown, details: HuntDetail[], detailId: string): HuntApproach | null {
  const items = parseHuntApproaches(raw)
  if (!items) return null
  const allowed = new Set(details.map(detail => detail.id))
  if (items.some(item => !allowed.has(item.detailId))) return null
  const point = items.find(item => item.detailId === detailId)
  return point ? { latitude: point.latitude, longitude: point.longitude } : null
}

/** Only an unambiguous canonical PUBLIC route/article binding, not a landmark point or answer label. */
export function huntRouteFallback(activity: Pick<GameActivity, 'bindings'>): string | null {
  const bindings = activity.bindings ?? []
  const quests = new Set(bindings.flatMap(binding => {
    if (binding.targetType !== 'quest' || !Number.isSafeInteger(binding.questCityId) ||
        !binding.questCityId || binding.questCityId < 1 || !/^[a-z0-9][a-z0-9_-]{0,159}$/i.test(binding.targetId)) return []
    const path = buildQuestPath(binding.questCityId, binding.targetId)
    return path ? [path] : []
  }))
  if (quests.size === 1) return [...quests][0]
  if (quests.size > 1) return null
  const travels = new Set(bindings.flatMap(binding => {
    if (binding.targetType !== 'travel' || !binding.travelSlug ||
        !/^[a-z0-9][a-z0-9_-]{0,255}$/i.test(binding.travelSlug)) return []
    const path = buildTravelPath(binding.travelSlug)
    return path ? [path] : []
  }))
  return travels.size === 1 ? [...travels][0] : null
}

export function approachMapUrl(point: HuntApproach): string | null {
  if (!coordinate(point.latitude, 90) || !coordinate(point.longitude, 180)) return null
  // No origin/current location or request to geolocation. The destination is
  // only the independently reviewed exterior meeting point, not the answer.
  return huntApproachMapUrl(point.latitude, point.longitude) || null
}

export async function fetchHuntApproach(activity: Pick<GameActivity, 'id' | 'edition' | 'contentLocale'>,
  detail: HuntDetail, signal?: AbortSignal): Promise<HuntApproachResult> {
  if (!GAME_SLUG_PATTERN.test(activity.id) || !['ru', 'be', 'uk', 'pl', 'en'].includes(activity.contentLocale)) throw new Error('Invalid public hunt')
  const query = new URLSearchParams({ lang: activity.contentLocale, hunt_approaches: '1' })
  const raw = await fetchJsonWithTimeout(
    `${API_BASE_URL.replace(/\/$/, '')}/games/activities/${activity.id}/?${query}`,
    { credentials: 'omit', cache: 'no-store', redirect: 'error', signal, headers: { Accept: 'application/json' } }, 6000, { retry: false }, response => {
      if (!response.ok || !response.headers.get('Cache-Control')?.toLowerCase().split(',').some(value => value.trim() === 'no-store')) throw new Error('Current exterior approach unavailable')
    },
  )
  const current = parseGameActivityDetail(raw)
  const details = current?.kind === 'hunt' ? parseHunt(current.payload) : null
  if (!current || current.id !== activity.id || current.edition !== activity.edition ||
      current.contentLocale !== activity.contentLocale || !details ||
      !details.some(step => step.id === detail.id && step.questStepId === detail.questStepId &&
          step.prompt === detail.prompt && step.imageUrl === detail.imageUrl)) throw new Error('Current hunt changed')
  return {
    point: parseHuntApproach(record(raw)?.hunt_approaches, details, detail.id),
    fallback: huntRouteFallback(current),
  }
}
