import { useAuthStore } from '@/stores/authStore'
import { queueAnalyticsEvent, sendAnalyticsEvent } from '@/utils/analytics'

/**
 * Воронка раздела игр (#4265): открытие → старт → финал, плюс скачивание PDF.
 * Модуль импортируют только игровые web-чанки (`components/games/*.web.tsx`),
 * не общие утилиты и не `_layout`: стартовый бандл главной не растёт.
 * Словарь и условия отправки — `docs/features/analytics-events.md` → «Игры».
 */

export type GameKind = 'quiz' | 'deck' | 'coloring' | 'route-tasks'
/** Откуда игрок пришёл: известно сегодня только каталог, статья и прямой заход. */
export type GameSource = 'catalog' | 'article' | 'direct'
export type GamePdfAsset = 'sheet' | 'book' | 'deck'

/** События, которые код отправляет. */
export const GAME_ANALYTICS_EVENTS = ['game_open', 'game_start', 'game_complete', 'game_pdf_download'] as const
/** Запланированы словарём, но UI для них нет: фильтра в каталоге игр пока нет. */
export const GAME_ANALYTICS_PLANNED_EVENTS = ['game_catalog_filter'] as const

type GameEvent = (typeof GAME_ANALYTICS_EVENTS)[number]

type GameRef = { activityId: string; kind: GameKind; source: GameSource }

const ARTICLE_PATH = /^\/(?:travels?|articles?)\/[^/]/

/**
 * Источник входа на страницу игры по `document.referrer`: каталог `/games`,
 * статья или прямой заход (закладка, поиск, другой сайт). Викторина открывается
 * из каталога в новой вкладке, и referrer — единственное, что о входе известно.
 */
export function gameEntrySource(referrer: string = typeof document === 'undefined' ? '' : document.referrer): GameSource {
  if (!referrer || typeof window === 'undefined') return 'direct'
  try {
    const url = new URL(referrer)
    if (url.origin !== window.location.origin) return 'direct'
    if (url.pathname.replace(/\/+$/, '') === '/games') return 'catalog'
    return ARTICLE_PATH.test(url.pathname) ? 'article' : 'direct'
  } catch {
    return 'direct'
  }
}

/** Длительность раунда корзиной, без точного времени. */
export function gameDurationBucket(ms: number): string {
  const minutes = ms / 60_000
  if (minutes < 2) return 'lt_2m'
  if (minutes < 5) return '2_5m'
  if (minutes < 15) return '5_15m'
  if (minutes < 30) return '15_30m'
  return 'gte_30m'
}

function isGuest(): boolean {
  return !useAuthStore.getState().isAuthenticated
}

/** Шаги игры — отложенно (`queueAnalyticsEvent`); клик скачивания — синхронно с действием. */
function emit(event: GameEvent, { activityId, kind, source }: GameRef, params: Record<string, unknown>, immediate = false): void {
  const deliver = immediate ? (name: string, payload: Record<string, unknown>) => { void sendAnalyticsEvent(name, payload) } : queueAnalyticsEvent
  deliver(event, {
    event_category: 'games',
    event_label: source,
    activity_id: activityId,
    kind,
    source,
    ...params,
  })
}

export function trackGameOpen(game: GameRef, contentLocale: string): void {
  emit('game_open', game, { content_locale: contentLocale, auth_state: isGuest() ? 'guest' : 'authenticated' })
}

export function trackGameStart(game: GameRef, edition: string, resumed: boolean): void {
  emit('game_start', game, { edition, resumed })
}

export function trackGameComplete(
  game: GameRef,
  { edition, score, total, durationMs, replay }: { edition: string; score?: number; total?: number; durationMs: number; replay: boolean },
): void {
  emit('game_complete', game, {
    edition,
    ...(score === undefined ? null : { score }),
    ...(total === undefined ? null : { total }),
    duration_bucket: gameDurationBucket(durationMs),
    replay,
    guest: isGuest(),
  })
}

export function trackGamePdfDownload(game: GameRef, asset: GamePdfAsset): void {
  emit('game_pdf_download', game, { asset, method: 'download' }, true)
}
