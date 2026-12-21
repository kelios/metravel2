import type { GameCatalogOption, GameCatalogSituation } from '@/components/games/gameCatalogFilters'
import { useAuthStore } from '@/stores/authStore'
import { queueAnalyticsEvent, sendAnalyticsEvent } from '@/utils/analytics'
import { readConsent } from '@/utils/consent'

/**
 * Воронка раздела игр (#4265): открытие → старт → финал, плюс скачивание PDF.
 * Модуль импортируют только игровые чанки (`components/games/*`),
 * не общие утилиты и не `_layout`: стартовый бандл главной не растёт.
 * Словарь и условия отправки — `docs/features/analytics-events.md` → «Игры».
 */

export type GameKind = 'quiz' | 'deck' | 'coloring' | 'route-tasks' | 'bingo' | 'hunt' | 'worksheet' | 'mini-game'
/**
 * Откуда игрок пришёл: каталог, статья, блок занятий другой поверхности (квест, город
 * квестов, место, планировщик — `slot`) или прямой заход. Тот же словарь, что `SOURCES`
 * серверного счётчика (`games/constants.py`).
 */
export type GameSource = 'catalog' | 'article' | 'slot' | 'direct'
export type GamePdfAsset = 'sheet' | 'book' | 'deck'

/** События, которые код отправляет. */
export const GAME_ANALYTICS_EVENTS = ['game_open', 'game_start', 'game_complete', 'game_pdf_download', 'game_catalog_filter'] as const

type GameEvent = Exclude<(typeof GAME_ANALYTICS_EVENTS)[number], 'game_catalog_filter'>

/** Значение возраста не входит даже в контракт вызова. Остальные значения — закрытые словари. */
export type GameCatalogFilterAction =
  | { filter: 'age'; value?: never }
  | { filter: 'situation'; value: GameCatalogSituation | 'none' }
  | { filter: 'audience'; value: 'couple' | 'friends' | 'none' }
  | { filter: GameCatalogOption; value: 'on' | 'off' }
  | { filter: 'reset'; value: 'all' }

const CATALOG_FILTER_VALUES = {
  situation: ['car', 'walk', 'museum', 'waiting', 'print', 'none'],
  audience: ['couple', 'friends', 'none'],
  offline: ['on', 'off'], aloud: ['on', 'off'], short: ['on', 'off'],
  reset: ['all'],
} as const

type GameRef = { activityId: string; kind: GameKind; source: GameSource }

const ARTICLE_PATH = /^\/(?:travels?|articles?)\/[^/]/

/**
 * Источник входа на страницу игры по `document.referrer`: каталог `/games`,
 * статья или прямой заход (закладка, поиск, другой сайт). Переход внутри сайта
 * `referrer` не меняет: ссылки каталога и статьи несут источник в адресе (`from`,
 * `gameActivityHref`), а `referrer` остаётся для входа загрузкой документа.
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

/**
 * Согласие на анонимный счётчик игр (`reportGameActivityEvent`): пока владелица не решила
 * иначе — то же согласие на аналитику (design D2). В приложениях согласия пока нет — `false`.
 */
export function hasGameCounterConsent(): boolean {
  return readConsent()?.analytics === true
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

/** Только действие пользователя каталога, с согласием уже в момент нажатия. */
export function trackGameCatalogFilter(action: GameCatalogFilterAction, resultsCount: number): void {
  if (!hasGameCounterConsent() || !Number.isSafeInteger(resultsCount) || resultsCount < 0) return
  if (action.filter !== 'age') {
    const values: readonly string[] | undefined = CATALOG_FILTER_VALUES[action.filter]
    if (!Array.isArray(values) || !values.includes(action.value)) return
  }
  queueAnalyticsEvent('game_catalog_filter', {
    event_category: 'games',
    event_label: 'catalog',
    source: 'catalog',
    filter: action.filter,
    // Не копируем action целиком: возраст не должен уйти даже из нетипизированного вызова.
    ...(action.filter === 'age' ? {} : { value: action.value }),
    results_count: resultsCount,
  })
}

/** События блока занятий (#4275, #4278, #4281, #4282): показ блока и переход из него. */
export const GAME_SLOT_ANALYTICS_EVENTS = ['game_slot_impression', 'game_slot_click'] as const

/**
 * Где стоит блок: панель под текстом статьи (строка-вход в начале статьи событий не шлёт),
 * интро и финал квеста, рельс города квестов, строка карточки места, набор планировщика,
 * строка «Ещё для детей» каталога квестов и секция «Игры в дорогу» на главной (#4283).
 * Значения — `ActivitySlotPlacement`, `quest_catalog_kids` и `home`; словарь —
 * `docs/features/analytics-events.md` → «Игры».
 */
export type GameSlotPlacement =
  | 'article_bottom'
  | 'quest_page'
  | 'quest_finale'
  | 'city_landing'
  | 'place_card'
  | 'trip_kit'
  | 'quest_catalog_kids'
  | 'home'

/**
 * Контекст блока: тип контекста запроса `for/`, у строки каталога квестов — срез `slice`;
 * у главной контекста нет — занятия из общего каталога (`catalog`, id пустой).
 */
export type GameSlotContextType = 'travel' | 'quest' | 'city' | 'place' | 'trip' | 'slice' | 'catalog'

export type GameSlotRef = {
  placement: GameSlotPlacement
  contextType: GameSlotContextType
  contextId: string
  /** Сколько элементов показано в блоке. */
  activitiesCount: number
  /** Виды показанных элементов без повторов, в порядке показа; квест — `quest`. */
  kinds: readonly string[]
}

function slotParams({ placement, contextType, contextId, activitiesCount, kinds }: GameSlotRef): Record<string, unknown> {
  return {
    event_category: 'games',
    event_label: placement,
    placement,
    context_type: contextType,
    context_id: contextId,
    activities_count: activitiesCount,
    kinds: kinds.join(','),
  }
}

/** Показ блока по правилу показа, один раз на ключ (`useTrackedImpression`). */
export function trackGameSlotImpression(slot: GameSlotRef): void {
  queueAnalyticsEvent('game_slot_impression', slotParams(slot))
}

/**
 * Нажатие на элемент блока. Уходит сразу: за нажатием следует переход на другую
 * страницу или скачивание. `position` — место элемента в блоке, с единицы; у квеста
 * города и у ссылки «Все игры в дорогу» `activity_id` пуст, а `kind` — `quest` и `catalog`.
 */
export function trackGameSlotClick(slot: GameSlotRef, target: { activityId: string; kind: string; position: number }): void {
  void sendAnalyticsEvent('game_slot_click', {
    ...slotParams(slot),
    activity_id: target.activityId,
    kind: target.kind,
    position: target.position,
  })
}
