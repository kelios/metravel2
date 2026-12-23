import { buildGoogleMapsUrl } from '@/components/MapPage/Map/mapLinks'
import type { GameActivity } from './gameActivity'
import { buildQuestPath } from '@/utils/routePaths'

/** Public exterior point from `hunt_approaches` schema 1. Not the hidden answer. */
export type HuntApproach = {
  detailId: string
  latitude: number
  longitude: number
}

const DETAIL_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/
const ROOT_KEYS = ['schema_version', 'items'] as const
const ITEM_KEYS = ['detail_id', 'latitude', 'longitude'] as const

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
}

function sameKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const present = Object.keys(value)
  return present.length === keys.length && keys.every(key => present.includes(key))
}

function coordinate(value: unknown, min: number, max: number): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : null
}

/**
 * `null` — the field is absent or is not schema 1.
 * `[]` — the server confirmed there is no verified exterior point.
 */
export function parseHuntApproaches(value: unknown): HuntApproach[] | null {
  const data = record(value)
  if (!data || data.schema_version !== 1 || !sameKeys(data, ROOT_KEYS) || !Array.isArray(data.items) || data.items.length > 8) return null
  const seen = new Set<string>()
  const items: HuntApproach[] = []
  for (const raw of data.items) {
    const row = record(raw)
    const latitude = row ? coordinate(row.latitude, -90, 90) : null
    const longitude = row ? coordinate(row.longitude, -180, 180) : null
    const detailId = row && typeof row.detail_id === 'string' ? row.detail_id : ''
    if (!row || !sameKeys(row, ITEM_KEYS) || !DETAIL_ID.test(detailId) || seen.has(detailId) || latitude === null || longitude === null) return null
    seen.add(detailId)
    items.push({ detailId, latitude, longitude })
  }
  return items
}

/** HTTPS pin of the verified point. A navigation app must not be asked for the device location. */
export function huntApproachMapUrl(latitude: number, longitude: number): string {
  return buildGoogleMapsUrl(`${latitude},${longitude}`)
}

/** Published quest bound to the hunt. Numeric city id is the quest address, not a guessed alias. */
export function huntQuestRoute(bindings: GameActivity['bindings']): { href: string; title: string | null } | null {
  const binding = bindings?.find(item => item.targetType === 'quest' && item.questCityId != null && item.targetId)
  if (!binding?.questCityId) return null
  const href = buildQuestPath(binding.questCityId, binding.targetId)
  return href ? { href, title: binding.label } : null
}
