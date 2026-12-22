/**
 * Место назначения вопроса — один разбор для материалов сайта и маршрутов мира (#3464).
 *
 * «Слово с заглавной буквы после предлога места» (`topicGate.ts`) — сырой сигнал: в него попадают месяц
 * («in March», «in June»), часть света («в Европе» — у сайта местом не служит, у маршрутов мира отбирает по
 * странам), «весь мир» и уточнение перед названием («в Северной Европе», «в Нижней Саксонии»: место — слово
 * за уточнением). Раньше каждый потребитель отсеивал своё: отбор карточек сайта (`sourceSelection.ts`) —
 * ничего, и «in March» давал строку «материала о месте нет»; маршруты мира (`worldTrails.ts`) — списком начал
 * слов `BROAD_PLACE_RE`, по которому «в Миргороде» и «в Светлогорске» читались как «в мире», а «in March»
 * закрывал блок. Здесь это одно правило, и оба яруса и план по дням читают место вопроса отсюда.
 *
 * Формы слов разбирает `promptPlace.ts` (закрытый список окончаний), месяц — `questionConditions.ts`.
 * Модуль без `@/`-импортов: службу грузит `node --experimental-strip-types`.
 */

import { isContinentWord, isOriginPreposition, isWorldWord, type PlaceQualifier, qualifierOf } from './promptPlace.ts'
import { namesMonth } from './questionConditions.ts'
import { DESTINATION_PREPOSITIONS, PLACE_OR_TOPIC_PREPOSITIONS, placesWithPrepositions } from './topicGate.ts'

export type AskedDestination = {
  /** Название как в вопросе, в его падеже: «Шотландии», «Szkocji», «Саксонии». */
  word: string
  /** Слово стоит после предлога «откуда»: «из Польши в Альпы» — место вопроса не оно, пока названо другое. */
  origin: boolean
  /** Уточнение перед названием: «в Нижней Саксонии» — `lower`. */
  qualifier: PlaceQualifier | null
}

const fold = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()

/** Название сразу за уточнением: «в Северной Европе» → «Европе», «in Lower Saxony» → «Saxony», «в Нови-Сад» → «Сад». */
const NAME_AFTER_QUALIFIER_RE = /^[\s-]+(\p{Lu}\p{Ll}{2,})/u

export type AskedOptions = {
  /** Считать и предлоги темы («про Брест», «about Riga»): вопрос со страницы материала называет место и так. */
  topic?: boolean
  /** Оставить части света и «весь мир»: со страницы о Гродно вопрос «а что в Европе?» уводит так же, как город. */
  broad?: boolean
}

/**
 * Места, названные в вопросе словом с заглавной буквы после предлога места, — без того, что местом не
 * является: месяца и сезона, части света и «всего мира». Уточнение («Северной», «Lower») заменяется названием
 * за ним и остаётся признаком `qualifier`; уточнение без названия за ним местом не считается.
 */
export const askedDestinations = (question: string | null | undefined, options: AskedOptions = {}): AskedDestination[] => {
  const text = String(question ?? '')
  const out: AskedDestination[] = []
  for (const place of placesWithPrepositions(text, options.topic ? PLACE_OR_TOPIC_PREPOSITIONS : DESTINATION_PREPOSITIONS)) {
    const qualifier = qualifierOf(place.name)
    const word = qualifier ? NAME_AFTER_QUALIFIER_RE.exec(text.slice(place.end))?.[1] : place.name
    if (!word || namesMonth(word)) continue
    const folded = fold(word)
    if (!options.broad && (isContinentWord(folded) || isWorldWord(folded))) continue
    out.push({ word, origin: isOriginPreposition(place.preposition), qualifier })
  }
  return out
}

/** Те же места словами — для сверки с текстом карточек (`mentionsAnyPlace`). */
export const askedDestinationWords = (question: string | null | undefined, options: AskedOptions = {}): string[] => askedDestinations(question, options).map((place) => place.word)
