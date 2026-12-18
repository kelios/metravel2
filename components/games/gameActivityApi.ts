import { apiClient } from '@/api/client'
import {
  parseGameActivitiesFor, parseGameActivityDetail, parseGameActivityList, type GameActivity,
} from './gameActivity'

/**
 * Чтение каталога занятий (`/api/games/activities/…`, бэкенд #4277). Чтение анонимное и
 * одинаковое для гостя и аккаунта, кроме контекста поездки. Контракт —
 * `openspec/changes/add-game-activity-catalog/design.md`, D2.
 */

/** Каталог не должен держать экран: при молчащем сервере занятия берутся из манифеста. */
const GAMES_API_TIMEOUT_MS = 6000
/** Каталог помещается в одну страницу; серверный максимум `perPage` — 100. */
const CATALOG_PAGE_SIZE = 100
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export type GameActivityContext = {
  type: 'travel' | 'point' | 'place' | 'quest' | 'city' | 'trip'
  id: string
}

export async function fetchGameActivities(lang: string, signal?: AbortSignal): Promise<GameActivity[]> {
  const query = new URLSearchParams({ lang, perPage: String(CATALOG_PAGE_SIZE) })
  const page = await apiClient.get<unknown>(`/games/activities/?${query}`, GAMES_API_TIMEOUT_MS, { skipAuth: true, signal })
  return parseGameActivityList(page).activities
}

/** `null` — занятие этой сборке недоступно; неизвестный или снятый `slug` приходит ошибкой 404. */
export async function fetchGameActivity(slug: string, lang: string, signal?: AbortSignal): Promise<GameActivity | null> {
  if (!SLUG.test(slug)) throw new Error('Invalid game activity slug')
  const query = new URLSearchParams({ lang })
  const detail = await apiClient.get<unknown>(`/games/activities/${slug}/?${query}`, GAMES_API_TIMEOUT_MS, { skipAuth: true, signal })
  return parseGameActivityDetail(detail)
}

/**
 * Занятия для статьи, точки, места, квеста, города или поездки. Контекст поездки — единственное
 * чтение, которое зависит от доступа: запрос идёт с сессией пользователя.
 */
export async function fetchGameActivitiesFor(
  context: GameActivityContext,
  { lang, universal = false, limit }: { lang: string; universal?: boolean; limit?: number },
  signal?: AbortSignal,
): Promise<{ count: number; quiet: boolean; activities: GameActivity[] }> {
  const query = new URLSearchParams({ [context.type]: context.id, lang })
  if (universal) query.set('universal', '1')
  if (limit !== undefined) query.set('limit', String(limit))
  const result = await apiClient.get<unknown>(
    `/games/activities/for/?${query}`, GAMES_API_TIMEOUT_MS, { skipAuth: context.type !== 'trip', signal },
  )
  return parseGameActivitiesFor(result)
}
