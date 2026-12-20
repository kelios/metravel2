/**
 * Есть ли у статьи занятия — ответ без единого запроса (#4275). Его читает первый
 * экран статьи, поэтому модуль не тянет ни API игр, ни манифест: статья без игр не
 * грузит игровой чанк и не ходит за играми в сеть.
 *
 * Источника два:
 * - `activities_count` в детали статьи — число опубликованных занятий каталога,
 *   привязанных к ней (бэкенд #4277);
 * - указатель первого выпуска ниже — пока его занятия не опубликованы в каталоге,
 *   `activities_count` у этих статей равен нулю.
 */
export type ArticleSlotSource = {
  travelId: number
  /** Занятий каталога, привязанных к статье. */
  catalogCount: number
  /** Виды занятий первого выпуска (манифест v1) у этой статьи. */
  firstRelease: readonly FirstReleaseKind[]
}

/** Виды занятий первого выпуска: лист раскраски и задания по маршруту. */
export type FirstReleaseKind = 'coloring' | 'route-tasks'

const SHEET: readonly FirstReleaseKind[] = ['coloring']

/**
 * Статьи первого выпуска: номер статьи → виды её занятий в манифесте v1
 * (`https://metravel.by/travel-games-media/manifest.json`, выпуск
 * `route-tasks-01`). Выпуск закрыт: новые занятия публикуются в каталоге и приходят
 * через `activities_count`, сюда они не добавляются.
 */
const FIRST_RELEASE_TRAVEL_KINDS: Readonly<Record<number, readonly FirstReleaseKind[]>> = {
  133: SHEET,
  169: SHEET,
  197: SHEET,
  200: SHEET,
  201: ['coloring', 'route-tasks'],
  203: SHEET,
  461: SHEET,
  498: SHEET,
  563: SHEET,
}

const NONE: readonly FirstReleaseKind[] = []

/** `null` — у статьи нет занятий: блок «В дорогу» не рисуется и ничего не запрашивает. */
export function articleSlotSource(travel: { id?: unknown; activities_count?: unknown } | null | undefined): ArticleSlotSource | null {
  const travelId = Number(travel?.id)
  if (!Number.isSafeInteger(travelId) || travelId <= 0) return null
  const count = travel?.activities_count
  const catalogCount = typeof count === 'number' && Number.isSafeInteger(count) && count > 0 ? count : 0
  const firstRelease = FIRST_RELEASE_TRAVEL_KINDS[travelId] ?? NONE
  return catalogCount > 0 || firstRelease.length > 0 ? { travelId, catalogCount, firstRelease } : null
}

/** Слово строки-входа: вид занятия, «игры» (виды каталога до ответа неизвестны) или квест. */
export type SlotLineWord = FirstReleaseKind | 'games' | 'quest'

/**
 * Что перечисляет строка-вход до загрузки блока. Виды первого выпуска известны сразу; у
 * статьи только с занятиями каталога известно лишь их число — строка говорит «игры».
 */
export function articleSlotLineWords(source: ArticleSlotSource, withQuest: boolean): SlotLineWord[] {
  const words: SlotLineWord[] = source.firstRelease.length > 0 ? [...source.firstRelease] : ['games']
  return withQuest ? [...words, 'quest'] : words
}

/** DOM-идентификатор панели: строка-вход ведёт к нему. */
export const ARTICLE_SLOT_PANEL_ID = 'travel-in-trip'
