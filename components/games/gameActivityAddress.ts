/**
 * Адрес занятия `/games/<slug>` (#4272): чистые правила — их читают и экран,
 * и серверный loader, и хаб.
 */

import {
  GAME_CATEGORY_SLUGS, GAME_RESERVED_SLUGS, GAME_SLUG_MAX_LENGTH, GAME_SLUG_PATTERN,
} from '@/utils/games/gameRoutePath'

export { GAME_CATEGORY_SLUGS, GAME_RESERVED_SLUGS, GAME_SLUG_PATTERN }

/**
 * Публичные адреса занятий первого выпуска, пока они живут только в манифесте. Те же значения
 * кладёт в каталог импорт манифеста: `metravel/games/data/manifest_v1.json` (design D, «Proposed
 * slugs»). Адрес не меняется, когда занятие публикуется в каталоге, и колода `kids` не попадает
 * на адрес рубрики. Остальные занятия манифеста адресуются своим идентификатором.
 */
const FIRST_RELEASE_SLUGS: Record<string, string> = {
  'quiz:belarus': 'quiz-belarus',
  'quiz:poland': 'quiz-poland',
  'quiz:world': 'quiz-world',
  'deck:kids': 'gorodskie-sledopyty',
  'deck:adults': 'gorod-na-dvoih',
  'coloring:belarus-poland-01': 'raskraska-belarus-polsha',
}
/** Листы раскраски импорт называет `raskraska-<id листа>` (`sheet_slug_prefix`). */
const SHEET_SLUG_PREFIX = 'raskraska-'

/** Адрес занятия манифеста; `sheet` — отдельный лист раскраски (у книжки — своя строка таблицы). */
export function manifestActivitySlug(kind: string, legacyId: string, { sheet = false }: { sheet?: boolean } = {}): string {
  if (sheet) return `${SHEET_SLUG_PREFIX}${legacyId}`
  return FIRST_RELEASE_SLUGS[`${kind}:${legacyId}`] ?? legacyId
}

/**
 * `slug` занятия из сегмента адреса или `null` — такого занятия быть не может: пустой сегмент,
 * не тот формат или зарезервированное слово. `null` означает «не найдено», не «ждём данных».
 */
export function parseGameActivitySlug(value: unknown): string | null {
  const raw = Array.isArray(value) ? value[0] : value
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > GAME_SLUG_MAX_LENGTH) return null
  if (!GAME_SLUG_PATTERN.test(raw) || GAME_RESERVED_SLUGS.has(raw)) return null
  return raw
}

/**
 * Старый адрес викторины `/games?quiz=<тема>` (#3630): тема первого выпуска уходит на свой адрес,
 * адрес каталога — как есть; всё остальное — в каталог `/games`.
 */
export function legacyQuizAddress(quiz: unknown): string {
  const raw = Array.isArray(quiz) ? quiz[0] : quiz
  if (typeof raw !== 'string') return '/games'
  const slug = parseGameActivitySlug(FIRST_RELEASE_SLUGS[`quiz:${raw}`] ?? raw)
  return slug ? `/games/${slug}` : '/games'
}

/**
 * Откуда пришли на страницу занятия: каталог, статья или блок занятий другой поверхности —
 * квест, город квестов, место, планировщик (`from` в адресе, ставит `gameActivityHref`).
 */
export type GameEntry = { source: 'catalog' } | { source: 'slot' } | { source: 'article'; travelSlug: string | null }

export function parseGameEntry(from: unknown, travel?: unknown): GameEntry | null {
  const value = Array.isArray(from) ? from[0] : from
  if (value === 'catalog') return { source: 'catalog' }
  if (value === 'slot') return { source: 'slot' }
  if (value !== 'article') return null
  const slug = Array.isArray(travel) ? travel[0] : travel
  return { source: 'article', travelSlug: typeof slug === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(slug) ? slug : null }
}
