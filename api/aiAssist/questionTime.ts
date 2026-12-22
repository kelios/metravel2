/**
 * Время в вопросе: число дней, месяц и сезон, числительные — на RU/BE/UK/PL/EN.
 *
 * Вынесено из `questionConditions.ts` (#4262). Эти правила читают три потребителя: разбор условий подбора
 * (`parseConditions`), выбор «вопрос или план» (`planIntent.ts`, `daysOf`) и разбор места вопроса
 * (`questionPlace.ts`, `namesMonth`: «in March» — месяц, а не место). Два последних идут в браузер вместе с
 * экраном ассистента, а остальной разбор условий (собака, дети, километры, сверка с фактами карточки) нужен
 * только службе и в сборку сайта попадать не должен. Страж состава сборки —
 * `__tests__/api/aiAssist/clientGraph.test.ts`.
 *
 * Модуль без импортов: его грузят служба (`node --experimental-strip-types`), экран и тесты.
 */

// `\b` не знает кириллицы: граница слова — по букве и цифре с обеих сторон.
export const word = (...alternatives: string[]): RegExp => new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives.join('|')})(?![\\p{L}\\p{N}])`, 'iu')

/** «9-летний», «9-letni» — возраст, а не лето. */
const NOT_AGE = '(?<!\\d[-–\\s]?)'
const EN_MONTH_CONTEXT = '(?:in|early|late|mid|during|this|next)[\\s-]+'

const SEASONS: ReadonlyArray<[readonly number[], RegExp]> = [
  [
    [12, 1, 2],
    word('зим(?:а|у|ой|ою|е|ы|н\\p{L}+)', 'зім\\p{L}+', '[уў]зімку', '[ву]зимку', 'зимов\\p{L}+', 'zim(?:a|[ąa]|ie|y|[ęe]|ow\\p{L}+)', 'winter\\p{L}*'),
  ],
  [
    [3, 4, 5],
    word(
      'весн(?:а|у|ой|ою|е|ы)', 'весенн\\p{L}+', 'вясн\\p{L}+', 'вясенн\\p{L}+', '[уў]весну', 'навесні', 'весня\\p{L}+',
      'wiosn(?:a|[ąa]|[ęe]|ie|y)', 'wiosenn\\p{L}+', `${EN_MONTH_CONTEXT}(?:the\\s+)?spring`, 'spring\\s+(?:trip|break|holiday|weekend)\\p{L}*', 'springtime',
    ),
  ],
  [
    [6, 7, 8],
    word(
      'лет(?:ом|о)', `${NOT_AGE}летн(?:ий|яя|ее|ие|его|ей|ем|им|их|юю|ими|і|яе|ія)`, '[уў]летку', 'летам', '[ву]літку', 'літ(?:о|ом)', `${NOT_AGE}літн\\p{L}+`,
      'lat(?:em|o)', `${NOT_AGE}letni\\p{L}*`, 'summer\\p{L}*',
    ),
  ],
  [
    [9, 10, 11],
    word('осен\\p{L}+', '[уў]?восен\\p{L}+', 'осін\\p{L}+', 'jesie[ńn]', 'jesieni[ąa]?', 'jesienn\\p{L}+', 'autumn\\p{L}*', '(?:in|this|next)\\s+(?:the\\s+)?fall'),
  ],
]

// Формы перечислены: «октябрьская площадь», «Августов», BE «мая сям'я» и UK «я маю» месяцем не считаются.
const MONTHS: readonly RegExp[] = [
  word('январ(?:ь|я|е|ю|[её]м)', 'студзен\\p{L}*', 'січ(?:ень|ня|ні|нем)', 'stycz(?:e[ńn]|nia|niu|niem)', 'january'),
  word('феврал(?:ь|я|е|ю|[её]м)', 'лют(?:ы|ага|ым|ий|ого|ому|им)', 'lut(?:y|ego|ym)', 'february'),
  word('март(?:а|е|у|ом)?', 'сакавік\\p{L}*', 'берез(?:ень|ня|ні|нем)', 'mar(?:zec|ca|cu|cem)', `${EN_MONTH_CONTEXT}march`),
  word('апрел(?:ь|я|е|ю|[её]м)', 'красавік\\p{L}*', 'квіт(?:ень|ня|ні|нем)', 'kwie(?:cie[ńn]|tnia|tniu|tniem)', 'april'),
  word(
    'май', '(?:в|у|ў)\\s+ма[еі]', 'майск\\p{L}+', '(?:начал\\p{L}+|конц\\p{L}+|середин\\p{L}+|\\d{1,2})\\s+мая',
    'трав(?:ень|ня|ні|нем)', 'maj(?:a|u|em)?', `${EN_MONTH_CONTEXT}may`,
  ),
  word('июн(?:ь|я|е|ю|ем)', 'чэрвен\\p{L}*', 'черв(?:ень|ня|ні|нем)', 'czerw(?:iec|ca|cu|cem)', 'june'),
  word('июл(?:ь|я|е|ю|ем)', 'ліпен\\p{L}*', 'лип(?:ень|ня|ні|нем)', 'lip(?:iec|ca|cu|cem)', 'july'),
  word('август(?:а|е|у|ом)?', 'жнів(?:ень|ня|ні|нем)', 'серп(?:ень|ня|ні|нем)', 'sierp(?:ie[ńn]|nia|niu|niem)', `${EN_MONTH_CONTEXT}august`),
  word('сентябр(?:ь|я|е|ю|[её]м)', 'верас(?:ень|ня|ні|нем)', 'верес(?:ень|ня|ні|нем)', 'wrze(?:sie[ńn]|[śs]nia|[śs]niu|[śs]niem)', 'september'),
  word('октябр(?:ь|я|е|ю|[её]м)', 'кастрычнік\\p{L}*', 'жовт(?:ень|ня|ні|нем)', 'pa[źz]dziernik\\p{L}*', 'october'),
  word('ноябр(?:ь|я|е|ю|[её]м)', 'лістапад\\p{L}*', 'листопад\\p{L}*', 'listopad\\p{L}*', 'november'),
  word('декабр(?:ь|я|е|ю|[её]м)', 'снеж(?:ань|ня|ні|нем)', 'груд(?:ень|ня|ні|нем)', 'grud(?:zie[ńn]|nia|niu|niem)', 'december'),
]

// Числительные вопроса: «на два часа», «девяти лет», «na trzy dni», «a couple of hours».
export const NUMBER_WORDS: ReadonlyArray<[number, string]> = [
  [1, 'один|одну|одного|одной|адзін|адну|аднаго|одна|jeden|jedn[ąa]|jednego|one'],
  [2, 'два|две|двух|пару|дзве|двох|дві|dwa|dwie|dw[óo]ch|par[ęe]|two|(?:a\\s+)?couple(?:\\s+of)?'],
  [3, 'три|тр[её]х|тры|трох|трьох|trzy|trzech|three'],
  [4, 'четыре|четыр[её]х|чатыры|чатырох|чотири|чотирьох|cztery|czterech|four'],
  [5, 'пять|пяти|пяць|пяці|п[\'’ʼ]ять|п[\'’ʼ]яти|pi[ęe][ćc]|pi[ęe]ciu|five'],
  [6, 'шесть|шести|шэсць|шасці|шість|sze[śs][ćc]|sze[śs]ciu|six'],
  [7, 'семь|семи|сем|сямі|сім|siedem|siedmiu|seven'],
  [8, 'восемь|восьми|восем|васьмі|вісім|osiem|o[śs]miu|eight'],
  [9, 'девять|девяти|дзевяць|дзевяці|дев[\'’ʼ]ять|дев[\'’ʼ]яти|dziewi[ęe][ćc]|dziewi[ęe]ciu|nine'],
  [10, 'десять|десяти|дзесяць|дзесяці|dziesi[ęe][ćc]|dziesi[ęe]ciu|ten'],
  [11, 'одиннадцат[ьи]|адзінаццац[ьі]|одинадцят[ьи]|jedena[śs]cie|jedenastu|eleven'],
  [12, 'двенадцат[ьи]|дванаццац[ьі]|дванадцят[ьи]|dwana[śs]cie|dwunastu|twelve'],
]
const NUMBER_WORD_RES: ReadonlyArray<[number, RegExp]> = NUMBER_WORDS.map(([value, pattern]) => [value, new RegExp(`^(?:${pattern})$`, 'iu')])
export const NUM = `(\\d{1,3}(?:[.,]\\d)?|${NUMBER_WORDS.map(([, pattern]) => pattern).join('|')})`

export const numberOf = (token: string | undefined): number | null => {
  const text = String(token ?? '').trim()
  if (!text) return null
  if (/^\d/.test(text)) {
    const value = Number(text.replace(',', '.'))
    return Number.isFinite(value) ? value : null
  }
  return NUMBER_WORD_RES.find(([, pattern]) => pattern.test(text))?.[0] ?? null
}

const DAYS_RE = word(`${NUM}\\s*(?:дн(?:я|ей|і|ів|ями)|дзён|дні|dni|days?)`, '(\\d{1,2})[-\\s]?(?:дневн\\p{L}+|дз[её]нн\\p{L}+|денн\\p{L}+|dniow\\p{L}+|day)')
const ONE_DAY_RE = word(
  '(?:1|один|адзін|jeden|one)\\s+(?:день|дзень|dzie[ńn]|day)',
  '(?:на|за)\\s+(?:весь\\s+|целый\\s+|увесь\\s+|цэлы\\s+|цілий\\s+)?(?:день|дзень)', 'одним\\s+дн[её]м', 'однодневн\\p{L}+', 'аднадз[её]нн\\p{L}+', 'одноденн\\p{L}+',
  'na\\s+(?:ca[łl]y\\s+)?dzie[ńn]', 'jednodniow\\p{L}+', '(?:for|in)\\s+(?:a|the|a\\s+single)\\s+day', 'day[\\s-]?trips?', 'one-day', 'single[\\s-]day', 'full[\\s-]day',
)
const WEEKEND_RE = word(
  'выходн(?:ые|ых|ым|ыми|ого\\s+дня)', 'уик-?энд\\p{L}*', 'выхадн(?:ыя|ых|ым|ымі|ога\\s+дня)', '[уў]ікэнд\\p{L}*', 'вихідн(?:і|их|им|ими|ого\\s+дня)', 'в?ікенд\\p{L}*', 'weekend\\p{L}*',
)
const WEEK_RE = word(
  '(?:на|за)\\s+(?:одну\\s+)?недел[юи]', 'недельн\\p{L}+', '(?:на|за)\\s+тыдзень', '(?:на|за)\\s+тиждень', '(?:na|w)\\s+tydzie[ńn]', '(?:for\\s+)?a\\s+week', 'one\\s+week', 'week-?long',
)
export const WEEKEND_DAYS = 2
const WEEK_DAYS = 7
const MAX_TRIP_DAYS = 60

export const daysOf = (text: string): number | undefined => {
  const counted = DAYS_RE.exec(text)
  const days = counted ? numberOf(counted[1] ?? counted[2]) : null
  if (days !== null && Number.isInteger(days) && days >= 1 && days <= MAX_TRIP_DAYS) return days
  if (ONE_DAY_RE.test(text)) return 1
  if (WEEKEND_RE.test(text)) return WEEKEND_DAYS
  if (WEEK_RE.test(text)) return WEEK_DAYS
  return undefined
}

export const monthsOf = (text: string): number[] => {
  const months = new Set<number>()
  for (const [season, pattern] of SEASONS) if (pattern.test(text)) season.forEach((month) => months.add(month))
  MONTHS.forEach((pattern, index) => {
    if (pattern.test(text)) months.add(index + 1)
  })
  return [...months].sort((a, b) => a - b)
}

/**
 * Слово после предлога места — месяц или сезон, а не место (#3464): «in March», «w lipcu», «в Январе». Английский
 * месяц, совпадающий с обычным словом («March», «May», «August»), разбор условий узнаёт только с предлогом —
 * поэтому слово проверяется и само, и с предлогом («in <слово>», «в <слово>»). До правки «A hiking trail under 100 km in March»
 * получал «место March», которого никто не знает: блок маршрутов мира закрывался, а подсказка сайта несла
 * строку «материала о месте нет».
 */
export const namesMonth = (word: string): boolean => [word, `in ${word}`, `в ${word}`].some((text) => monthsOf(text).length > 0)
