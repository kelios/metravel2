/**
 * Место назначения вопроса — один разбор для материалов сайта и маршрутов мира (#3464).
 *
 * «Слово с заглавной буквы после предлога места» (`placePrepositions.ts`) — сырой сигнал: в него попадают месяц
 * («in March», «in June»), часть света («в Европе» — у сайта местом не служит, у маршрутов мира отбирает по
 * странам), «весь мир» и уточнение перед названием («в Северной Европе», «в Нижней Саксонии»: место — слово
 * за уточнением). Раньше каждый потребитель отсеивал своё: отбор карточек сайта (`sourceSelection.ts`) —
 * ничего, и «in March» давал строку «материала о месте нет»; маршруты мира (`worldTrails.ts`) — списком начал
 * слов `BROAD_PLACE_RE`, по которому «в Миргороде» и «в Светлогорске» читались как «в мире», а «in March»
 * закрывал блок. Здесь это одно правило, и оба яруса и план по дням читают место вопроса отсюда.
 *
 * Формы слов разбирает нижний слой `placeWords.ts` (закрытый список окончаний, `startsWithName`), месяц —
 * `questionTime.ts`, слова после предлога — `placePrepositions.ts`.
 *
 * Модуль идёт в браузер вместе с экраном ассистента (#4262): экран сам решает, вопрос это или просьба о
 * плане (`planIntent.ts`), и для этого ему нужно место вопроса — но не страны, газеттир и карточки. Поэтому
 * здесь только то, что разбор знает о вопросе без карточек, а `promptPlace.ts` (место против карточек и
 * стран) модуль не читает: наоборот, тот берёт отсюда формы частей света. Вторым разбором это не становится —
 * сверка слова с названием остаётся в `placeWords.ts`; страж `__tests__/api/aiAssist/placeParsingGuard.test.ts`
 * держит оба условия, состав сборки сайта — `__tests__/api/aiAssist/clientGraph.test.ts`.
 *
 * Модуль без `@/`-импортов: службу грузит `node --experimental-strip-types`.
 */

import { DESTINATION_PREPOSITIONS, PLACE_OR_TOPIC_PREPOSITIONS, placesWithPrepositions } from './placePrepositions.ts'
import { CONTINENT_NAMES, type PlaceQualifier, WORLD_NAMES } from './placeRegions.ts'
import { adjectiveStem, foldName, MAX_ENDING_LENGTH, MIN_WORD_LENGTH, ORIGIN_PREPOSITIONS, qualifierOf, startsWithName, wordsOf } from './placeWords.ts'
import { namesMonth } from './questionTime.ts'

export type AskedDestination = {
  /**
   * Название как в вопросе, в его падеже: «Шотландии», «Szkocji», «Саксонии». Составное — оба слова через
   * пробел («Саксонской Швейцарии», #5281): по одному прилагательному место в тексте не ищется.
   */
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

/** Формы названий частей света — одна таблица для слова вопроса и для стороны части света (`namedRegion`, `promptPlace.ts`). */
export const CONTINENT_FORMS = CONTINENT_NAMES.map(([continents, names]) => ({ continents, names: names.map(foldName) }))
const WORLD_FORMS = WORLD_NAMES.map(foldName)

/** Слово — название части света в любом падеже («europie», «азии», «америки»); как после `fold`. */
export const isContinentWord = (word: string): boolean =>
  word.length >= MIN_WORD_LENGTH && CONTINENT_FORMS.some(({ names }) => names.some((name) => startsWithName(word, name, MAX_ENDING_LENGTH)))

/**
 * Слово — «весь мир» в любом падеже («мире», «свеце», «świecie», «world»); как после `fold`. Список
 * закрытый: «Миргород» и «Светлогорск» миром не считаются.
 */
export const isWorldWord = (word: string): boolean => word.length >= MIN_WORD_LENGTH && WORLD_FORMS.some((name) => startsWithName(word, name, MAX_ENDING_LENGTH))

/** Предлог «откуда» («из», «з», «from») — как в разборе слов вопроса (`wordsOf`); слово в любом регистре. */
export const isOriginPreposition = (word: string): boolean => ORIGIN_PREPOSITIONS.has(fold(word))

/**
 * Вопрос называет место только как точку отправления — по форме слов, без карточек: «маршрут на выходные из
 * Минска», «plan a weekend trip from Minsk», «z Krakowa na weekend». Место отправления — слово с заглавной
 * буквы после предлога «откуда»; названо и другое место после предлога («из Минска в Вильнюс») — это маршрут
 * туда, а не вопрос «куда поехать из X». Вопрос без заглавных букв так не читается: без карточек не отличить
 * «из минска» от «на выходные».
 */
export const namesOriginOnly = (query: string | null | undefined): boolean => {
  const named = wordsOf(query).filter((word) => word.capital && word.afterPreposition)
  return named.length > 0 && named.every((word) => word.origin)
}

/** Название сразу за уточнением: «в Северной Европе» → «Европе», «in Lower Saxony» → «Saxony», «в Нови-Сад» → «Сад». */
const NAME_AFTER_QUALIFIER_RE = /^[\s-]+(\p{Lu}\p{Ll}{2,})/u
/** Название сразу за прилагательным через пробел: «в Саксонской Швейцарии» → «Швейцарии». */
const NAME_AFTER_ADJECTIVE_RE = /^[^\S\n]+(\p{Lu}\p{Ll}{2,})/u
/**
 * Падеж существительного, который `adjectiveStem` читает прилагательным: «в Минске», «в Карелии», «из Смоленска», «z
 * Gdańska», «у Мінску», «под Минском». Слово за ним — другое название («Есть ли в Минске Макдональдс?»), а не
 * продолжение этого. Украинское «у Саксонську Швейцарію» — прилагательное: окончание то же, что у названия.
 * Сверяется «предлог слово название», как в вопросе.
 */
const NOUN_BEFORE_NAME_RE = /\s(?:\p{L}*(?:[сцз](?:ке|ь?ка)|ии|[scz]ka)\s|\p{L}*[сцз]ь?ку\s\p{L}*[^ую]$)|^под\s\p{L}*[ое]м\s/iu

export type AskedOptions = {
  /** Считать и предлоги темы («про Брест», «about Riga»): вопрос со страницы материала называет место и так. */
  topic?: boolean
  /** Оставить части света и «весь мир»: со страницы о Гродно вопрос «а что в Европе?» уводит так же, как город. */
  broad?: boolean
}

/**
 * Места, названные в вопросе словом с заглавной буквы после предлога места, — без того, что местом не
 * является: месяца и сезона, части света и «всего мира». Уточнение («Северной», «Lower») заменяется названием
 * за ним и остаётся признаком `qualifier`; уточнение без названия за ним местом не считается. Название в
 * кавычках («Пеший маршрут в «Чешской Швейцарии»», #5281) — место вопроса, как без кавычек: неизвестное место
 * закрывает блок маршрутов мира, а не отдаёт весь индекс. С предлогами темы (`topic`, режим страницы) оно не
 * читается: «расскажи о «Ночи музеев»» со страницы не уводит.
 */
export const askedDestinations = (question: string | null | undefined, options: AskedOptions = {}): AskedDestination[] => {
  const text = String(question ?? '')
  const out: AskedDestination[] = []
  for (const place of placesWithPrepositions(text, options.topic ? PLACE_OR_TOPIC_PREPOSITIONS : DESTINATION_PREPOSITIONS)) {
    if (place.quoted && options.topic) continue
    const qualifier = qualifierOf(place.name)
    const word = qualifier ? NAME_AFTER_QUALIFIER_RE.exec(text.slice(place.end))?.[1] : place.name
    if (!word || namesMonth(word)) continue
    const folded = fold(word)
    if (!options.broad && (isContinentWord(folded) || isWorldWord(folded))) continue
    // Прилагательное с заглавной и название с заглавной вплотную за ним — одно составное название (#5281, п.6):
    // «в Саксонской Швейцарии», «в Карловых Варах». По одному слову «Саксонской» местом считался квест Дрездена
    // с «Саксонской государственной оперой».
    const next = !qualifier && adjectiveStem(folded) !== null ? NAME_AFTER_ADJECTIVE_RE.exec(text.slice(place.end))?.[1] : undefined
    const compound = next !== undefined && qualifierOf(next) === null && !NOUN_BEFORE_NAME_RE.test(`${place.preposition} ${word} ${next}`)
    out.push({ word: compound ? `${word} ${next}` : word, origin: isOriginPreposition(place.preposition), qualifier })
  }
  return out
}

/** Те же места словами — для сверки с текстом карточек (`mentionsAnyPlace`). */
export const askedDestinationWords = (question: string | null | undefined, options: AskedOptions = {}): string[] => askedDestinations(question, options).map((place) => place.word)
