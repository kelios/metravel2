import type { GameActivity, GameMatchLevel } from '../gameActivity'

/**
 * Правила блока «В дорогу» (#4275, макет `docs/design/games-in-trip.md` → раздел 3).
 * Чистые функции: что из подобранных занятий показать на поверхности и показывать ли блок
 * вообще. Источник занятий (каталог API или манифест первого выпуска) правилам безразличен.
 */

/** Поверхность, на которой стоит блок. От неё зависят разрешённые уровни совпадения. */
export type ActivitySlotSurface = 'article' | 'quest' | 'quest-city' | 'place' | 'trip' | 'home'

/** Уровень макета: точное совпадение, местное, страна, общее. */
export type ActivityMatchTier = 'exact' | 'local' | 'country' | 'universal'

export const ACTIVITY_SLOT_MAX = 3

const TIER_ORDER: readonly ActivityMatchTier[] = ['exact', 'local', 'country', 'universal']

const TIER_BY_LEVEL: Record<GameMatchLevel, ActivityMatchTier> = {
  point: 'exact',
  travel: 'exact',
  place: 'exact',
  quest: 'exact',
  city: 'local',
  country: 'country',
  universal: 'universal',
}

const ALL_TIERS: readonly ActivityMatchTier[] = TIER_ORDER
const ANCHORED_TIERS: readonly ActivityMatchTier[] = ['exact', 'local', 'country']

/**
 * Какие уровни разрешены на поверхности и обязателен ли «якорь» — точное или местное
 * совпадение. Без якоря блок на чужой поверхности превращается в одинаковый баннер под каждой
 * страницей; планировщик и главная — свои поверхности раздела, им якорь не нужен.
 */
const SURFACE_RULES: Record<ActivitySlotSurface, { tiers: readonly ActivityMatchTier[]; anchored: boolean }> = {
  article: { tiers: ANCHORED_TIERS, anchored: true },
  quest: { tiers: ANCHORED_TIERS, anchored: true },
  'quest-city': { tiers: ANCHORED_TIERS, anchored: true },
  place: { tiers: ['exact'], anchored: true },
  trip: { tiers: ALL_TIERS, anchored: false },
  home: { tiers: ALL_TIERS, anchored: false },
}

export function activityMatchTier(activity: GameActivity): ActivityMatchTier | null {
  return activity.match ? TIER_BY_LEVEL[activity.match.level] : null
}

/**
 * Занятие понятно читателю этой страницы: оно не зависит от языка (раскраска, игра с
 * картинками), у него есть содержание на языке интерфейса либо оно написано на языке самой
 * страницы — задания по русской статье читает тот, кто читает эту статью. Лист раскраски
 * считается языконезависимым по виду: манифест первого выпуска этого признака не несёт.
 */
export function isActivityShownInLocale(activity: GameActivity, uiLocale: string, pageLocale?: string | null): boolean {
  return activity.languageNeutral || activity.kind === 'coloring' ||
    activity.contentLocale === uiLocale || activity.availableLocales.includes(uiLocale) ||
    (Boolean(pageLocale) && activity.contentLocale === pageLocale)
}

export type ActivitySlotSelection = {
  /** Что показать, в порядке «точное → местное → страна → общее»; внутри уровня — порядок источника. */
  items: GameActivity[]
  /** Подходящих занятий больше, чем показано: нужна ссылка «Все игры в дорогу». */
  hasMore: boolean
  /** Сколько занятий прошло правила до ограничения числа. */
  total: number
}

const EMPTY: ActivitySlotSelection = { items: [], hasMore: false, total: 0 }

/**
 * Отбор для блока. Пустой результат значит «блока нет»: поверхность не рисует ни строку-вход,
 * ни панель и не резервирует под них место.
 */
export function selectSlotActivities(
  activities: readonly GameActivity[],
  { surface, uiLocale, pageLocale, max = ACTIVITY_SLOT_MAX, quiet = false }: {
    surface: ActivitySlotSurface
    uiLocale: string
    /** Язык содержания страницы, на которой стоит блок (статьи, квеста). */
    pageLocale?: string | null
    max?: number
    /** Тихий режим контекста (мемориал, храм): блок не показывается. */
    quiet?: boolean
  },
): ActivitySlotSelection {
  if (quiet) return EMPTY
  const rules = SURFACE_RULES[surface]
  const seen = new Set<string>()
  const allowed = activities.filter(activity => {
    const tier = activityMatchTier(activity)
    const key = `${activity.kind}:${activity.id}`
    if (!tier || !rules.tiers.includes(tier) || !isActivityShownInLocale(activity, uiLocale, pageLocale) || seen.has(key)) return false
    seen.add(key)
    return true
  })
  if (rules.anchored && !allowed.some(activity => {
    const tier = activityMatchTier(activity)
    return tier === 'exact' || tier === 'local'
  })) return EMPTY
  // Сортировка устойчивая: внутри уровня занятия остаются в порядке источника.
  const ordered = [...allowed].sort((left, right) =>
    TIER_ORDER.indexOf(activityMatchTier(left) ?? 'universal') - TIER_ORDER.indexOf(activityMatchTier(right) ?? 'universal'))
  return { items: ordered.slice(0, Math.max(0, max)), hasMore: ordered.length > max, total: ordered.length }
}

/**
 * Занятия первого выпуска для статьи: записи манифеста, привязанные к ней, с уровнем
 * совпадения «статья». Каталог API отдаёт уровень и порядок сам; манифест их не знает,
 * поэтому порядок задан здесь: сначала листы раскраски (их видно и можно скачать сразу),
 * затем остальное в порядке манифеста.
 */
export function manifestActivitiesForTravel(activities: readonly GameActivity[], travelId: number): GameActivity[] {
  const targetId = String(travelId)
  const bound = activities
    .filter(activity => activity.bindings?.some(binding => binding.targetType === 'travel' && binding.targetId === targetId))
    .map(activity => ({ ...activity, match: { level: 'travel' as const, targetId } }))
  return [...bound.filter(activity => activity.kind === 'coloring'), ...bound.filter(activity => activity.kind !== 'coloring')]
}

/** Элемент блока: занятие или строка-переход к квесту города. */
export type ActivitySlotEntry<Quest> =
  | { type: 'activity'; activity: GameActivity }
  | { type: 'quest'; quest: Quest }

/**
 * Состав блока вместе с квестом города (макет, правило 8). Квест — местное совпадение: он
 * идёт после точных занятий и перед занятиями города и страны. Место квеста в блоке
 * гарантировано: строка-вход уже назвала его, а прежняя строка квестов над текстом убрана,
 * поэтому лишними отбрасываются занятия, а не квест. Принимает занятия, уже отобранные
 * `selectSlotActivities` без ограничения числа; ограничивает общий список.
 */
export function composeSlotEntries<Quest>(
  activities: readonly GameActivity[],
  quest: Quest | null,
  max: number = ACTIVITY_SLOT_MAX,
): { entries: ActivitySlotEntry<Quest>[]; hasMore: boolean } {
  const limit = Math.max(0, max)
  const room = quest === null ? limit : Math.max(0, limit - 1)
  const shown = activities.slice(0, room)
  const entries: ActivitySlotEntry<Quest>[] = shown.map(activity => ({ type: 'activity', activity }))
  if (quest !== null) {
    const firstNotExact = shown.findIndex(activity => activityMatchTier(activity) !== 'exact')
    entries.splice(firstNotExact === -1 ? entries.length : firstNotExact, 0, { type: 'quest', quest })
  }
  return { entries: entries.slice(0, limit), hasMore: activities.length > room }
}
