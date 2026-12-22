/**
 * Источники хода в режиме страницы (#3290): вопрос со страницы статьи или квеста (`/assistant?source=…`).
 *
 * Вынесено из `sourceRef.ts` (#4262): там остался разбор самой ссылки `type:id` — он нужен экрану и идёт в
 * браузер. Здесь то, что решает служба `/ai/ask`: уводит ли вопрос со страницы (место вопроса против текста
 * страницы, `mentionsAnyPlace`) и как сложить карточку страницы с найденным подбором. Этот модуль тянет общий
 * разбор места с газеттиром стран и в сборку сайта попадать не должен — страж
 * `__tests__/api/aiAssist/clientGraph.test.ts`.
 *
 * Модуль без `@/`-импортов: службу грузит `node --experimental-strip-types`.
 */

import { AI_PAGE_NEARBY_LIMIT, AI_SOURCES_LIMIT } from './policy.ts'
import { mentionsAnyPlace } from './promptPlace.ts'
import { askedDestinationWords } from './questionPlace.ts'
import type { AiSource } from './types'

const sourceKeyOf = (source: Pick<AiSource, 'type' | 'source_id'>): string => `${source.type}:${source.source_id}`

/**
 * Вопрос уводит со страницы (#3290): в нём названо место, которого нет ни в названии, ни в тексте
 * страницы — «а что в Гданьске?» со страницы статьи о Гродно. Такой вопрос идёт общим подбором, страница
 * остаётся первой карточкой. Место, которое на странице есть («парковка у ярмарки в Гданьске» в статье о
 * ярмарках Польши), режим страницы не снимает. Название места на другом письме («w Gdańsku» при русском
 * тексте) на странице не узнаётся — такой вопрос тоже уходит в общий подбор. Место вопроса читает общий
 * разбор (`askedDestinations`, #3464): месяц («what is open in March?») со страницы не уводит.
 */
export const leavesPage = (query: string, pageText: string): boolean => {
  const places = askedDestinationWords(query, { topic: true, broad: true })
  return places.length > 0 && !mentionsAnyPlace(places, pageText)
}

/**
 * Источники хода, когда вопрос уводит со страницы (#3290, `leavesPage`): общий подбор как у обычного
 * вопроса, а карточка страницы — последней, группой `nearby`: посетитель видит её под ответом, в
 * подсказку модели она не идёт. Пока страница стояла в подсказке первой, модель называла её ответом на
 * вопрос о другом месте — «Вот главное в Гданьске: Гродно за 1 день…» (замер 11.11.2026: страница
 * первой — 3 верных ответа из 9, последней — 7, вне подсказки — 9). Страница, которую нашёл и подбор,
 * остаётся его карточкой на своём месте.
 */
export const leftPageSources = (page: AiSource, found: readonly AiSource[], limit: number = AI_SOURCES_LIMIT): AiSource[] => {
  const key = sourceKeyOf(page)
  const general = found.slice(0, Math.max(0, limit))
  return general.some((source) => sourceKeyOf(source) === key) ? general : [...general, { ...page, group: 'nearby' }]
}

/**
 * Источники хода в режиме страницы (#3290): карточка страницы — группа `page`, найденное общим
 * подбором — группа `nearby` (без самой страницы, не больше `limit`). В подсказку модели идёт только
 * страница (`selectPromptSources`), соседние материалы посетитель видит под ответом как «Ещё по теме».
 */
export const pageSources = (page: AiSource, found: readonly AiSource[], limit: number = AI_PAGE_NEARBY_LIMIT): AiSource[] => {
  const key = sourceKeyOf(page)
  const nearby = found.filter((source) => sourceKeyOf(source) !== key).slice(0, Math.max(0, limit))
  return [{ ...page, group: 'page' }, ...nearby.map((source): AiSource => ({ ...source, group: 'nearby' }))]
}
