import { GAME_BINDING_TARGETS, parseGameActivityCard, type GameActivity, type GameActivityBinding, type GameActivityKind } from './gameActivity'
import { parseWorksheetPayload } from './gameWorksheet'
import { parseRoadBingo } from './roadBingo'
import { parseHunt } from './huntActivity'

/** API detail and SSR share strict payload validation, separate from list-card normalization. */
const PAYLOAD_VERSIONS: Record<GameActivityKind, readonly number[]> = {
  quiz: [1, 2], deck: [1], coloring: [1], 'route-tasks': [1], bingo: [1], hunt: [1], worksheet: [1],
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function positiveInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 ? value : null
}

function parseBindings(value: unknown): GameActivityBinding[] {
  if (!Array.isArray(value)) return []
  return value.flatMap(entry => {
    const binding = record(entry)
    const targetType = GAME_BINDING_TARGETS.find(target => target === binding?.target_type)
    if (!binding || !targetType || !text(binding.target_id)) return []
    return [{ targetType, targetId: text(binding.target_id), label: text(binding.label) || null,
      travelSlug: text(binding.travel_slug) || null, questCityId: positiveInt(binding.quest_city_id) }]
  })
}

/** `GET /api/games/activities/{slug}/`: validate the published payload and bindings. */
export function parseGameActivityDetail(value: unknown): GameActivity | null {
  const activity = parseGameActivityCard(value)
  const dto = record(value)
  if (!activity || !dto) return null
  const payload = record(dto.payload)
  if (payload ? !PAYLOAD_VERSIONS[activity.kind].includes(positiveInt(payload.schemaVersion) ?? 0) : activity.kind !== 'coloring') return null
  if (activity.kind === 'bingo' && !parseRoadBingo(payload)) return null
  if (activity.kind === 'hunt' && !parseHunt(payload)) return null
  const sheets = payload && activity.kind === 'coloring' && Array.isArray(payload.sheets) ? payload.sheets.length : 0
  const detail = { ...activity, payload, bindings: parseBindings(dto.bindings), sheetCount: sheets > 0 ? sheets : null }
  if (activity.kind === 'worksheet' && !parseWorksheetPayload(detail)) return null
  return detail
}
