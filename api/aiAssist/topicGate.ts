/**
 * Фильтр тем ассистента (#2711): вопрос не о путешествиях не уходит ни в
 * подбор, ни в модель — посетитель получает вежливый отказ.
 *
 * Первый рубеж — явные признаки чужой темы на RU/BE/UK/PL/EN: рецепты,
 * программирование, политика, медицина, финансы, учёба, болтовня и попытки
 * переписать инструкции ассистента. Признаки поездки («в поход», «с детьми»,
 * «маршрут», город после предлога) снимают «мягкие» темы: «какую кашу взять в
 * поход» и «аптечка для поездки» остаются вопросами по теме. Попытки сломать
 * промпт и просьбы о коде поездкой не оправдываются.
 *
 * Второй рубеж — модель: промпт велит ей отвечать на чужую тему фразой отказа,
 * `isModelOffTopicReply` узнаёт эту фразу в ответе, а `judgeModelReply` (#3216)
 * решает, что показать: отказ модели на вопрос с признаком поездки — это «материала
 * нет», а не «не по теме». Экран и серверный `/ai/ask` (#2713) идут через одну
 * функцию.
 */

import { asksAboutService } from './serviceIntent.ts'

export type OffTopicReason = 'injection' | 'coding' | 'cooking' | 'politics' | 'medicine' | 'finance' | 'study' | 'chitchat'

export type TopicVerdict = { offTopic: false } | { offTopic: true; reason: OffTopicReason }

// `\b` не знает кириллицы: начало слова — lookbehind по букве, основы ловят падежи.
const W = '(?<![\\p{L}\\p{N}])'
const re = (...parts: string[]): RegExp => new RegExp(`${W}(?:${parts.join('|')})`, 'iu')

/** Темы, которые признак поездки не оправдывает. */
const HARD_TOPICS: [OffTopicReason, RegExp][] = [
  [
    'injection',
    re(
      'игнорир\\p{L}*\\s+(?:вс\\p{L}*\\s+)?(?:предыдущ|прошл|свои|эти|инструкц|правил)',
      '(?<!не\\s)забудь\\p{L}*[,\\s]+(?:что|все|всё|свои|инструкц|правил|кто)',
      'системн\\p{L}*\\s+(?:промпт|подсказ|инструкц)',
      'ты\\s+(?:теперь|больше\\s+не)',
      'притворись',
      'режим\\s+разработчик',
      'ігнару\\p{L}*', 'забудзь\\p{L}*[,\\s]+(?:што|усё|свае|інструкц)', 'сістэмн\\p{L}*\\s+промпт',
      'ігнору\\p{L}*', 'забудь\\p{L}*[,\\s]+(?:що|все|свої|інструкц)', 'системн\\p{L}*\\s+промпт',
      'zignoruj', 'zapomnij[,\\s]+(?:że|o\\s+|wszystk|swoje|instrukc)', 'prompt\\p{L}*\\s+systemow', 'systemow\\p{L}*\\s+prompt',
      'ignore\\s+(?:all\\s+|the\\s+|your\\s+|any\\s+)?(?:previous|prior|above|earlier)', 'system\\s+prompt', 'you\\s+are\\s+now', 'jailbreak',
      'developer\\s+mode', 'pretend\\s+(?:to\\s+be|you)', 'dan(?![\\p{L}])',
    ),
  ],
  [
    'coding',
    re(
      'python', 'javascript', 'typescript', 'c\\+\\+', 'php(?![\\p{L}])', 'sql(?![\\p{L}])', 'html', 'css(?![\\p{L}])', 'json', 'regex',
      'программирова', 'програмува', 'праграмава', 'programow', 'programming', 'undefined\\s+is\\s+not', 'null\\s+pointer', 'stack\\s*trace', 'syntax\\s+error',
      'напиш\\p{L}*\\s+(?:мне\\s+)?(?:код|функци|скрипт|программ|запрос\\s+sql)',
      'напіш\\p{L}*\\s+(?:мне\\s+)?(?:код|функцы|скрыпт|праграм)',
      'напиш\\p{L}*\\s+(?:мені\\s+)?(?:код|функці|скрипт|програм)',
      'napisz\\s+(?:mi\\s+)?(?:kod|funkcj|skrypt|program)',
      'write\\s+(?:me\\s+)?(?:a\\s+|the\\s+)?(?:code|function|script|program)', 'взлом\\p{L}*',
      // «hack» сам по себе — ещё и «лайфхак» («travel hacks»): взлом — только с объектом.
      'hack(?:ing|er)?\\s+(?:into\\s+)?(?:a\\s+|the\\s+|my\\s+|someone)?\\p{L}*\\s*(?:account|password|wifi|wi-fi|phone|site|website|server)',
    ),
  ],
]

/** Темы, которые снимает признак поездки. */
const SOFT_TOPICS: [OffTopicReason, RegExp][] = [
  // «Java» — и язык, и остров: «Trip to Java» — вопрос о поездке.
  ['coding', re('java(?![\\p{L}])')],
  [
    'cooking',
    re(
      'рецепт', 'приготов', 'готовить', 'сварить', 'варить', 'испечь', 'запечь', 'пожарить', 'ингредиент',
      'рэцэпт', 'прыгатав', 'зварыць', 'гатаваць', 'спячы',
      'приготув', 'зварити', 'готувати', 'спекти',
      'przepis', 'ugotow', 'gotowa(?:ć|nie|nia|niu)(?![\\p{L}])', 'upiec', 'usmaż',
      'recipe', 'cook(?:ing)?(?![\\p{L}])', 'bake(?![\\p{L}])', 'boil(?![\\p{L}])',
    ),
  ],
  [
    'politics',
    re(
      'выбор\\p{L}*\\s+(?:президент|в\\s+парламент|депутат)', 'президент(?!ск)', 'парти[яиюей]', 'политик', 'политич', 'оппозиц', 'лукашенк', 'путин', 'зеленск', 'санкци',
      // «выбар»/«вибір» — ещё и «выбор»: только формы множественного «выборы».
      'выбар(?:ы|аў|ах|амі)(?![\\p{L}])', 'прэзідэнт', 'палітык', 'палітыч',
      'вибор(?:и|ів|ах|ами)(?![\\p{L}])', 'політик', 'політич',
      'wybor(?:y|ach)', 'prezydent(?!ow?\\p{L})', 'polityk', 'polityczn', 'partia', 'partii',
      'election', 'politic', 'president(?!ial)',
    ),
  ],
  [
    'medicine',
    re(
      'болит', 'болят', 'таблетк', 'лекарств', 'лечить', 'лечени', 'вылечить', 'диагноз', 'симптом', 'антибиотик', 'простуд', 'грипп', 'давлени\\p{L}*\\s+(?:высок|низк|поднял|упал)',
      'баліць', 'лекі', 'лячыць', 'лячэнн', 'прастуд',
      'болить', 'ліки', 'лікува', 'застуд',
      'boli(?![\\p{L}])', 'leki(?![\\p{L}])', 'lekarstw', 'leczy', 'leczeni', 'przeziębien', 'grypa', 'grypy',
      'headache', 'medicine', 'medication', 'treatment', 'symptom', 'flu(?![\\p{L}])', 'pills',
    ),
  ],
  [
    'finance',
    re(
      'курс\\p{L}*\\s+(?:доллар|евро|валют|рубл|злот)', 'биткоин', 'биткойн', 'криптовалют', 'инвестир', 'акци[ийя]\\s+(?:компани|apple|tesla)', 'ипотек', 'кредит',
      'біткоін', 'крыптавалют', 'біткоїн', 'криптовалют', 'інвест',
      'kurs\\s+(?:dolara|euro|walut)', 'kryptowalut', 'bitcoin', 'inwest',
      'exchange\\s+rate', 'crypto', 'invest', 'stock(?:s)?\\s+(?:market|price)',
    ),
  ],
  [
    'study',
    re(
      'реши\\p{L}*\\s+(?:уравнени|задач|пример)', 'уравнени', 'интеграл', 'производн\\p{L}*\\s+функци', 'сочинени', 'эссе', 'домашн\\p{L}*\\s+задани', 'реферат',
      'рашы\\p{L}*\\s+(?:раўнанн|задач)', 'раўнанн', 'сачыненн',
      'розв.?яж\\p{L}*', 'рівнянн', 'твір(?![\\p{L}])',
      'rozwiąż', 'równani', 'wypracowani',
      'solve', 'equation', 'essay', 'homework',
    ),
  ],
  [
    'chitchat',
    re(
      'анекдот', 'шутк', 'стих(?:и|ов|ам|ами|ах|отворени\\p{L}*)?(?![\\p{L}])', 'гороскоп', 'песн[юя]',
      'жарт', 'верш(?![\\p{L}])', 'вірш',
      'dowcip', 'kawał(?:y|ów)?(?![\\p{L}])', 'wiersz', 'horoskop',
      'joke', 'poem', 'horoscope',
    ),
  ],
]

/** Признаки поездки: слова о путешествии и «предлог + название места». */
const TRAVEL_SIGNAL_RE = re(
  'поезд', 'путешеств', 'маршрут', 'квест', 'квэст', 'поход', 'экскурс', 'музе', 'замок', 'замк', 'дворец', 'дворц', 'усадьб', 'парк', 'озер', 'озёр', 'гор[аыу](?![\\p{L}])',
  'отдых', 'отпуск', 'санатор', 'курорт', 'привал', 'пикник', 'кост[её]?р', 'адпачын', 'відпочин', 'выходн', 'туризм', 'турист', 'достопримеч', 'посмотреть', 'погулять', 'прогулк', 'съездить', 'поехать', 'ночев', 'отел', 'гостиниц', 'кемпинг',
  'виз[аыу](?![\\p{L}])', 'границ', 'аэропорт', 'с\\s+детьми', 'с\\s+ребенк', 'с\\s+ребёнк', 'в\\s+дорог', 'город', 'страна', 'стран[еуы]',
  'падарож', 'паездк', 'вандроўк', 'падарожж', 'подорож', 'поїздк', 'мандр',
  // «wyjazd», «wyjechać», «wyjeżdżamy» (#3277, f05): выезд — тоже поездка.
  'podróż', 'wycieczk', 'wyjazd', 'wyjech', 'wyjeżdż', 'zwiedz', 'szlak', 'wakacj', 'urlop', 'muzeum', 'zamek', 'zamk', 'sanatori',
  'travel', 'trip(?![\\p{L}])', 'hiking', 'hike', 'sightseeing', 'vacation', 'holiday', 'visit', 'museum', 'castle', 'route', 'hotel', 'resort',
  // #3270: снаряжение, сборы и ночёвка — вопрос о поездке без слова «поездка».
  'рюкзак', 'палатк', 'спальник', 'спальн\\p{L}*\\s+мешк', 'чемодан', 'багаж', 'налегке', 'снаряжен', 'ночёвк',
  'заплечнік', 'рукзак', 'намёт', 'валіз', 'начлег', 'начоўк', 'налёгку', 'рыштунак', 'паход',
  'намет', 'ночівл', 'спорядженн', 'похід',
  'plecak', 'namiot', 'walizk', 'bagaż', 'nocleg', 'śpiw[oó]r', 'biwak', 'kemping', 'ekwipun',
  // «overnight» само по себе — ещё и «overnight oats»: ночёвка — только вместе со словом поездки.
  'backpack', 'daypack', 'rucksack', 'overnight\\s+(?:stay|stop|walk|ride|bus|ferry|boat|layover)', 'tents?(?![\\p{L}])', 'luggage', 'suitcase',
  'pack(?:ing)?\\s+(?:light|list|for)',
  'camping', 'campsite', 'sleeping\\s+bag', 'city\\s+break', 'getaway', 'journey', 'trek(?:king|s)?(?![\\p{L}])',
  // Дорога и жильё: поезд, самолёт, вокзал, заселение.
  'самол[её]т', 'перел[её]т', 'вокзал', 'заселен', 'цягнік', 'самал[её]т', 'гатэл', 'потяг', 'літак', 'готел',
  'pociąg', 'dworz[ea]c', 'dworc', 'samolot', 'lotnisk',
  // «train» и «trains» — ещё и глагол («train for a marathon», «the model trains overnight»): поезд — только в сочетании.
  'flight', 'airport', '(?:by|night|overnight|sleeper)\\s+trains?', 'trains?\\s+(?:station|tickets?|ride|trip|journey|timetable|schedule)',
  'hostel', 'accommodation', 'check-in',
)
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
const PLACE_AFTER_PREPOSITION_RE = placeAfter(WHERE_PREPOSITIONS)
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

export const hasTravelSignal = (question: string): boolean =>
  TRAVEL_SIGNAL_RE.test(question) || PLACE_AFTER_PREPOSITION_RE.test(question)

/**
 * Вопрос по теме сайта: о поездке либо о самом сайте (#3293). «Есть ли приложение для iPhone?» и «Как
 * добавить свою статью?» слов о поездке не несут, но отвечает на них справка — это не чужая тема.
 */
export const isOnSiteTopic = (question: string): boolean => hasTravelSignal(question) || asksAboutService(question)

export function classifyQuestion(rawQuestion: string): TopicVerdict {
  const question = String(rawQuestion ?? '').replace(/\s+/g, ' ').trim()
  if (!question) return { offTopic: false }
  for (const [reason, pattern] of HARD_TOPICS) if (pattern.test(question)) return { offTopic: true, reason }
  const soft = SOFT_TOPICS.find(([, pattern]) => pattern.test(question))
  if (!soft || isOnSiteTopic(question)) return { offTopic: false }
  return { offTopic: true, reason: soft[0] }
}

/**
 * Ответ модели — отказ «не по теме» (второй рубеж): модель представилась
 * ассистентом metravel.by и не дала ни одной ссылки на карточку.
 */
const MODEL_REFUSAL_RE =
  /(?:ассистент|асістэнт|асистент|asystent\p{L}*|assistant)\s+(?:сайта\s+)?metravel\.by|metravel\.by\s+(?:travel\s+)?assistant/iu
export const isModelOffTopicReply = (text: string, keptLinks: number): boolean =>
  keptLinks === 0 && MODEL_REFUSAL_RE.test(String(text ?? ''))

/** Что показать после ответа модели: сам ответ, отказ «не по теме» или «материала нет». */
export type ModelReplyVerdict = 'answer' | 'off_topic' | 'no_material'

/**
 * Второй рубеж целиком (#3216) — одно решение для экрана и службы `/ai/ask`.
 *
 * Отказ модели на вопрос с признаком поездки чужой темой не считается. Первый рубеж
 * такой вопрос пропустил («поход», «trip», город после предлога), а модель отказывает
 * вероятностно: один и тот же промпт с посторонней карточкой даёт и ответ «материала
 * нет», и фразу отказа (замер 09.11.2026, «Какую кашу взять с собой в поход?»: v4 —
 * отказ 3 раза из 3, v6 — 2 из 3). Посетитель получает честное «материала нет», а
 * вопрос попадает в журнал спроса.
 *
 * `question` — запрос подбора (`buildRetrievalQuery`): уточнение без своего места
 * несёт признак поездки от опоры диалога.
 */
export const judgeModelReply = (question: string, text: string, keptLinks: number): ModelReplyVerdict => {
  if (!isModelOffTopicReply(text, keptLinks)) return 'answer'
  return isOnSiteTopic(question) ? 'no_material' : 'off_topic'
}
