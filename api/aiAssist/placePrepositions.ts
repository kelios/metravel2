/**
 * Названия мест после предлога: «в Кракове», «под Гродно», «w Gdańsku», «in Vilnius», «а про Брест?».
 *
 * Вынесено из `topicGate.ts` (#4262). Это сырой список слов с заглавной буквы после предлога места или
 * темы: по нему фильтр тем узнаёт признак поездки (`topicGate.ts`), запрос подбора — своё место уточнения
 * (`retrievalQuery.ts`), а общий разбор места вопроса (`questionPlace.ts`) берёт из него названия и решает,
 * какие из них место. Разбор места вопроса идёт в браузер вместе с экраном ассистента, а фильтр тем и
 * правила справки нужны только службе и в сборку сайта попадать не должны. Страж состава сборки —
 * `__tests__/api/aiAssist/clientGraph.test.ts`.
 *
 * Модуль без импортов: его грузят служба (`node --experimental-strip-types`), экран и тесты.
 */

/**
 * Слово с большой буквы после предлога; вежливое «у Вас» местом не считается. Предлог в начале
 * фразы пишется с заглавной («В Катовице мы без машины», «По Дрездену…») — это тот же предлог
 * (#3270); флаг `i` сюда нельзя: он снял бы и требование заглавной у названия места. Английский артикль
 * между предлогом и названием («in the Pamirs», «from the Alps», #4206) название не отменяет.
 */
// «Do» с заглавной — ещё и английский вспомогательный глагол: «Do Americans vote for the president?»
// поездкой не становится. Польское «Do Zakopanego…» в начале фразы остаётся без этого признака.
const NOT_CAPITALIZED = new Set(['do'])
const withCapitalized = (prepositions: string): string =>
  prepositions.split('|').flatMap((word) => (NOT_CAPITALIZED.has(word) ? [word] : [word, word[0].toLocaleUpperCase() + word.slice(1)])).join('|')
const placeAfter = (prepositions: string, flags = 'u'): RegExp =>
  new RegExp(`(?<![\\p{L}])(?:${withCapitalized(prepositions)})\\s+(?:[Tt]he\\s+)?(?!(?:Вас|Вам|Вами|Ваш\\p{L}*|The)(?![\\p{L}]))(\\p{Lu}\\p{Ll}{2,})`, flags)
/** Предлоги места («где», «куда», «откуда») и предлоги темы («о чём») — один список на все правила ниже. */
const WHERE_PREPOSITIONS = 'в|во|из|по|под|до|около|возле|у|ў|w|we|z|do|pod|in|to|from|near|around'
const TOPIC_PREPOSITIONS = 'про|пра|о|об|на|nad|na|o|about'
/** Где: «в Кракове», «под Гродно», «w Gdańsku», «in Vilnius» — признак поездки. */
export const PLACE_AFTER_PREPOSITION_RE = placeAfter(WHERE_PREPOSITIONS)
/**
 * О чём: «А про Брест?», «на Нарочи» — своё место уточнения, но не признак поездки:
 * «анекдот про Лукашенко» поездкой не становится.
 */
const PLACE_AFTER_TOPIC_PREPOSITION_RE = placeAfter(TOPIC_PREPOSITIONS)

/** Вопрос сам называет место с большой буквы: «А в Бресте?», «А про Брест?», «and in Riga?». */
export const mentionsPlace = (question: string): boolean =>
  PLACE_AFTER_PREPOSITION_RE.test(question) || PLACE_AFTER_TOPIC_PREPOSITION_RE.test(question)

// С заглавной после предлога пишут и праздник («в Рождество», «на Новый год»), и сервис («из Instagram») — местом они не считаются.
const NOT_A_PLACE_RE = /^(?:рождеств|раство|різдв|нов(?:ый|ы|ий|ого|ага)$|пасх|вялікдз|великд|bo[żz]e|wielkanoc|sylwest|christmas|easter|instagram|google|telegram|youtube|facebook|tiktok)/iu
const placesAfter = (question: string, prepositions: string): string[] => placesWithPrepositions(question, prepositions).map((place) => place.name)

export type PlaceAfterPreposition = {
  name: string
  /** Предлог перед названием, как в вопросе: по нему общий разбор узнаёт место отправления («из», «from»). */
  preposition: string
  /** Позиция сразу за названием: за уточнением («в Северной …», «in Lower …») стоит само название. */
  end: number
}

/** Названия после предлогов вместе с предлогом и позицией — основа `namedPlaces`, `namedDestinations` и общего разбора `questionPlace.ts`. */
export const placesWithPrepositions = (question: string, prepositions: string): PlaceAfterPreposition[] => {
  const text = String(question ?? '')
  return [...text.matchAll(placeAfter(prepositions, 'gu'))]
    .filter((match) => !NOT_A_PLACE_RE.test(match[1]))
    .map((match) => ({ name: match[1], preposition: /^\p{L}+/u.exec(match[0])?.[0] ?? '', end: (match.index ?? 0) + match[0].length }))
}

/**
 * Названия мест из вопроса — слова с большой буквы после предлога места или темы (#3290): по ним видно,
 * что вопрос уводит со страницы. Праздник и сервис местом не считаются: «на Новый год» режим страницы не снимает.
 */
export const namedPlaces = (question: string): string[] => placesAfter(question, `${WHERE_PREPOSITIONS}|${TOPIC_PREPOSITIONS}`)

/**
 * Куда или где — названия мест после предлога места (#3289): по ним видно, что вопрос называет место,
 * которого в найденных карточках нет. Предлоги темы («о Беларуси») сюда не входят. Сырой список: месяц
 * («in March»), часть света и уточнение («в Северной …») в нём остаются — место вопроса для отбора карточек
 * и маршрутов мира читает общий разбор `askedDestinations` (`questionPlace.ts`, #3464).
 */
export const namedDestinations = (question: string): string[] => placesAfter(question, WHERE_PREPOSITIONS)

/**
 * Предлоги места для общего разбора `askedDestinations`: «где» и «куда» вместе с «на» («на Кубани», «na
 * Mazurach», «nad Bałtykiem»). «На» стоит и перед временем («на выходные») — такое слово пишут со строчной;
 * праздник с заглавной («на Рождество») отсекает `NOT_A_PLACE_RE`. Признаком поездки «на» не служит.
 */
export const DESTINATION_PREPOSITIONS = `${WHERE_PREPOSITIONS}|на|na|nad`
/** То же вместе с предлогами темы («а про Брест?», «about Riga») — для вопроса со страницы материала (`leavesPage`). */
export const PLACE_OR_TOPIC_PREPOSITIONS = `${WHERE_PREPOSITIONS}|${TOPIC_PREPOSITIONS}`
