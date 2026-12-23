import { Platform } from 'react-native'

import { apiClient } from '@/api/client'
import { hasGameCounterConsent, type GameSource } from '@/utils/gameAnalytics'
import {
  parseGameActivitiesFor, type GameActivity,
} from './gameActivity'
import { GAME_SLUG_PATTERN } from './gameActivityAddress'
import { parseGameActivityDetail } from './gameActivityDetail'
import { fetchGameCatalogPages, gameCatalogPath } from './gameCatalogPages'

/**
 * Чтение каталога занятий (`/api/games/activities/…`, бэкенд #4277). Чтение анонимное и
 * одинаковое для гостя и аккаунта, кроме контекста поездки. Контракт —
 * `openspec/changes/add-game-activity-catalog/design.md`, D2.
 */

/** Каталог не должен держать экран: при молчащем сервере занятия берутся из манифеста. */
const GAMES_API_TIMEOUT_MS = 6000

export type GameActivityContext = {
  type: 'travel' | 'point' | 'place' | 'quest' | 'city' | 'trip'
  id: string
}

export async function fetchGameActivities(lang: string, signal?: AbortSignal): Promise<GameActivity[]> {
  return fetchGameCatalogPages(page => apiClient.get<unknown>(
    `/${gameCatalogPath(lang, page)}`, GAMES_API_TIMEOUT_MS, { skipAuth: true, signal },
  ))
}

/** `null` — занятие этой сборке недоступно; неизвестный или снятый `slug` приходит ошибкой 404. */
export async function fetchGameActivity(slug: string, lang: string, signal?: AbortSignal): Promise<GameActivity | null> {
  if (!GAME_SLUG_PATTERN.test(slug)) throw new Error('Invalid game activity slug')
  const query = new URLSearchParams({ lang })
  const detail = await apiClient.get<unknown>(`/games/activities/${slug}/?${query}`, GAMES_API_TIMEOUT_MS, { skipAuth: true, signal })
  const activity = parseGameActivityDetail(detail)
  return activity?.id === slug ? activity : null
}

/**
 * Opt-in exterior points (`?hunt_approaches=1`). The body is not parsed here and
 * is not written into the activity cache: the response is `no-store`.
 */
export async function fetchHuntApproaches(slug: string, lang: string, signal?: AbortSignal): Promise<unknown> {
  if (!GAME_SLUG_PATTERN.test(slug)) return null
  const query = new URLSearchParams({ lang, hunt_approaches: '1' })
  return apiClient.get<unknown>(`/games/activities/${slug}/?${query}`, GAMES_API_TIMEOUT_MS, { skipAuth: true, signal })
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

/**
 * Анонимный счётчик `POST /api/games/activities/{slug}/events/` (#4277): открытие страницы и
 * завершённый раунд. Только у занятия из каталога (у занятия манифеста адреса в API нет) и,
 * пока владелица не решила иначе, только при согласии на аналитику (design D2). Сбой счётчика
 * игре не мешает: ответ не читается, повторов нет.
 */
export function reportGameActivityEvent(
  activity: Pick<GameActivity, 'id' | 'origin'>,
  event: 'open' | 'complete',
  source: GameSource,
): void {
  if (activity.origin !== 'api' || !GAME_SLUG_PATTERN.test(activity.id) || !hasGameCounterConsent()) return
  const platform = Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web'
  apiClient.post(`/games/activities/${activity.id}/events/`, { event, platform, source }, GAMES_API_TIMEOUT_MS)
    .catch(() => undefined)
}
