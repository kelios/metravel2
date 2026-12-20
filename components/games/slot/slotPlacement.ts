import type { ActivitySlotSurface } from './activitySlotRules'

/**
 * Места показа блока занятий (#4275, #4278, #4281, #4282). Чистые правила без импортов кода:
 * модуль читают и рамки блока в чанках чужих страниц (квест, карта, планировщик), поэтому он
 * не тянет ни API игр, ни компоненты.
 *
 * Один источник занятий — `GET /api/games/activities/for/` по контексту поверхности; место
 * показа решает только, какие уровни совпадения допустимы, нужны ли наборы без привязки и
 * с какой меткой источника ссылка ведёт на страницу занятия.
 */

/** Где стоит блок; то же значение уходит параметром `placement` событий блока. */
export type ActivitySlotPlacement =
  | 'article_bottom'
  | 'quest_page'
  | 'quest_finale'
  | 'city_landing'
  | 'place_card'
  | 'trip_kit'

/** Контекст запроса `for/`: ровно один из параметров бэкенда (`games/params.py`, `CONTEXT_PARAMETERS`). */
export type SlotTargetType = 'travel' | 'quest' | 'city' | 'place' | 'trip'

export type SlotTarget = { type: SlotTargetType; id: string }

/** Метка источника на странице занятия: статья ведёт обратно к себе, остальные места — `slot`. */
export type SlotEntrySource = 'article' | 'slot'

type PlacementRule = {
  surface: ActivitySlotSurface
  /** Добавлять наборы без привязки (`universal=1`): только своя поверхность раздела. */
  universal: boolean
  entry: SlotEntrySource
}

export const SLOT_PLACEMENTS: Readonly<Record<ActivitySlotPlacement, PlacementRule>> = {
  article_bottom: { surface: 'article', universal: false, entry: 'article' },
  quest_page: { surface: 'quest', universal: false, entry: 'slot' },
  quest_finale: { surface: 'quest', universal: false, entry: 'slot' },
  city_landing: { surface: 'quest-city', universal: false, entry: 'slot' },
  place_card: { surface: 'place', universal: false, entry: 'slot' },
  trip_kit: { surface: 'trip', universal: true, entry: 'slot' },
}

const DECIMAL = /^[0-9]{1,18}$/
const QUEST_ID = /^[A-Za-z0-9_-]{1,100}$/
const UUID = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i

/**
 * Контекст запроса или `null`, если идентификатор бэкенд не примет — тогда блока нет и
 * запроса нет. Форматы — `normalize_target_id` бэкенда (`games/services/targets.py`):
 * статья, город и поездка — положительное десятичное число, квест — `[A-Za-z0-9_-]{1,100}`,
 * место — UUID. Неверный формат дал бы 400, а не пустой ответ.
 */
export function slotTarget(type: SlotTargetType, raw: unknown): SlotTarget | null {
  const text = typeof raw === 'number' ? (Number.isSafeInteger(raw) ? String(raw) : '') : typeof raw === 'string' ? raw.trim() : ''
  if (!text) return null
  if (type === 'quest') return QUEST_ID.test(text) ? { type, id: text } : null
  if (type === 'place') {
    if (!UUID.test(text)) return null
    const hex = text.replace(/-/g, '').toLowerCase()
    return { type, id: `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}` }
  }
  // Ведущие нули срезаются строкой: 18 знаков бэкенда не помещаются в точное число JS.
  if (!DECIMAL.test(text) || /^0+$/.test(text)) return null
  return { type, id: text.replace(/^0+/, '') }
}

/**
 * Место блока на странице квеста (#4278): интро до старта — «Пока едете к старту», финал за
 * засчитанное прохождение — «Продолжить день». Во время прохождения (любой шаг, кроме
 * интро) блока нет: игра не должна отвлекать от точки маршрута. Частичный финал ведёт
 * назад к пропущенным точкам, а не к играм.
 */
export function questSlotPlacement({ stepId, finaleShown, questCompleted }: {
  stepId: string | null | undefined
  finaleShown: boolean
  questCompleted: boolean
}): 'quest_page' | 'quest_finale' | null {
  if (finaleShown) return questCompleted ? 'quest_finale' : null
  return stepId === 'intro' ? 'quest_page' : null
}
