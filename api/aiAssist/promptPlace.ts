/**
 * Отбор карточек подсказки по месту вопроса (#3315).
 *
 * Подбор отдаёт до восьми карточек, и рядом с материалами города из вопроса в них стоят чужие:
 * в 75 из 104 ходов приёмки 11.11.2026 с известным местом. Модель добирала ими список — «три
 * квеста в Гродно» получали третьим квест Карловых Вар, детский квест Пинска — соседа из
 * Ушачского района, хотя карточек нужного места хватало. Выбирать «своих» среди восьми — работа
 * отбора, а не модели на 4 млрд параметров.
 *
 * Правило одно для экрана, службы `/ai/ask` и набора quality (все собирают подсказку через
 * `buildAssistantMessages`): место вопроса — слова запроса подбора, совпавшие с городом или
 * страной найденных карточек. Если у названного города есть карточки, в подсказку идут только
 * они; иначе то же для страны; иначе подсказка прежняя. Список источников посетителя и страж
 * ссылок работают с полным подбором.
 *
 * Общий разбор места (#3416, #3431) — один для материалов сайта и маршрутов мира (`worldTrails.ts`):
 * слова вопроса с признаками «заглавная буква», «после предлога места», «откуда», «с кем»; падежные формы
 * названия (`stemsOf`); страна на любом из пяти языков по таблице `placeCountries.ts`; «N км от места» в
 * разборе условий (`namesPlaceAfterFrom`). Правило о регистре одно: заглавная буква — признак названия,
 * пока автор вопроса ею пользуется; вопрос, набранный без заглавных, читается по предлогам. Часть света
 * (`namedContinents`) — отбор по странам только у маршрутов мира; карточки сайта по ней не отбираются.
 *
 * Место в ТЕКСТЕ карточки (#3464) разбирается тем же закрытым списком окончаний (`sameNameForm`,
 * `mentionsAnyPlace`): сравнения двух слов по общему началу в модуле нет. Оно принимало польское «szkołę» за
 * «Szkocji», «на Кубани» за Кубу — и чужие квесты вставали в подсказку карточками «места». Страж
 * `__tests__/api/aiAssist/placeParsingGuard.test.ts` не даёт завести второй разбор рядом.
 *
 * Модуль без `@/`-импортов: службу грузит `node --experimental-strip-types`.
 */

import { PLACE_NAME_GROUPS } from './placeAliases.ts'
import { LANDMARK_RE, VIEW_BEFORE_RE, VIEW_WINDOW_CHARS } from './placeContextWords.ts'
import { CONTINENT_COUNTRIES, COUNTRY_ADJECTIVES, COUNTRY_NAMES, EUROPE_SIDES } from './placeCountries.ts'
import type { Continent, ContinentSide, PlaceQualifier } from './placeRegions.ts'
import {
  adjectiveStem,
  asksAbout,
  foldName,
  formOfStems,
  formStems,
  GENERIC_NAME_WORDS,
  isCaseless,
  isCyrillic,
  MAX_ADJECTIVE_ENDING_LENGTH,
  MAX_ENDING_LENGTH,
  mentions,
  MIN_WORD_LENGTH,
  namesOf,
  normalize,
  NUMERAL_RE,
  OPENING_QUOTE_RE,
  PLACE_PREPOSITIONS,
  qualifierOf,
  relates,
  SHORT_NAME_LENGTH,
  startsWithName,
  type Word,
  wordsOf,
} from './placeWords.ts'
import { CONTINENT_FORMS } from './questionPlace.ts'
import type { AiSource } from './types'

export type { PlaceQualifier }
export { isPlaceForm, qualifierOf, sameNameForm } from './placeWords.ts'

/**
 * Вопрос исключает названное место («в Беларуси, кроме Минска»): карточки Минска оставлять нельзя,
 * а узнать, какое из мест исключено, по словам нельзя — подсказка остаётся прежней.
 */
const EXCLUSION_RE =
  /(?<![\p{L}])(?:кроме|помимо|не\s+считая|за\s+исключением|акрамя|апрача|крім|окрім|oprócz|poza|z\s+wyjątkiem|except|besides|other\s+than|apart\s+from|excluding)(?![\p{L}])/iu

/** Режим разбора: как читать регистр и уровень страны. Задаёт вызывающий — `matchPlaceSources`. */
type PlaceMode = {
  /** Поиск по всему каталогу или газеттиру: место называет слово с заглавной буквы, место отправления не в счёт. */
  strict: boolean
  /** В строгом поиске вопрос без заглавных букв читается по предлогу места. */
  lowercase: boolean
  /** Названия уровня `countries` — страны: к ним добавляются названия на остальных языках сайта. */
  countryForms: boolean
}

// Обычные прилагательные на «-ск-» (#5281): «в сельской беларуси» — та же страна, а не другое место.
const GENERIC_ADJECTIVE_STEMS = new Set([...[...GENERIC_NAME_WORDS].flatMap((word) => adjectiveStem(word) ?? []), 'вялік', 'стар', 'нов', 'сельск', 'городск', 'детск', 'морск', 'советск'])

type WordShape = Pick<Word, 'text' | 'capital' | 'initial'> & Partial<Pick<Word, 'quoted'>>

/** Суффикс прилагательного от названия: «саксонск-», «немецк-», «французск-», «saksońsk-». */
const RELATIONAL_RE = /[сцзscz]ь?[кk]$/u

/** Слово с заглавной буквы, которое может быть частью названия: не уточнение («Северной»), не общее слово («Старый») и не страна. */
const isNamePart = (word: WordShape): boolean =>
  word.capital &&
  qualifierOf(word.text) === null &&
  !GENERIC_NAME_WORDS.has(word.text) &&
  !PLACE_PREPOSITIONS.has(word.text) &&
  !GENERIC_ADJECTIVE_STEMS.has(adjectiveStem(word.text) ?? '') &&
  countryCodeOfWord(word.text) === null

/**
 * Прилагательное с заглавной буквы не в начале фразы — часть названия: в RU/BE/UK/PL прилагательное от имени
 * собственного пишут со строчной («польские Татры»), заглавная стоит только в самом названии («Саксонская
 * Швейцария», «Чешский рай», «Британская Колумбия»). Название в кавычках начинается с заглавной по правилу
 * письма (#4205): «квест „Тайная Польша“» — о Польше; прилагательное от названия и там — его часть
 * («„Саксонская Швейцария“»).
 */
const isNameAdjective = (word: WordShape): boolean => {
  const stem = word.initial || !isNamePart(word) ? null : adjectiveStem(word.text)
  return stem !== null && (!word.quoted || RELATIONAL_RE.test(stem))
}

type Modifier = { word: Word; strong: boolean }

/**
 * Соседние слова, которые вместе с этим могут составлять одно название (#3683): слово вплотную перед ним
 * («Саксонской Швейцарии», «Saxon Switzerland») и польское прилагательное вплотную за ним («Szwajcarii
 * Saksońskiej»). `strong` — прилагательное с заглавной буквы не в начале фразы: название составное наверняка.
 * Остальные соседи («Saxon», первое слово фразы) — только кандидаты: решает, знает ли такое название карточка.
 *
 * «Новый» перед названием (#4205) — всегда другое место: «Новая Шотландия» — не Шотландия, «New Mexico» — не
 * Мексика. Со строчной при заглавных в вопросе («в новой Польше») это обычное прилагательное.
 * `caseless` — вопрос набран без заглавных: регистр соседа ничего не говорит, и кандидатом служит слово со
 * строчной — кириллицей только прилагательное от названия («в саксонской швейцарии», но не «в красивой»); такое
 * прилагательное там — признак составного названия, как заглавная в остальных вопросах (#5281): «в чешской
 * швейцарии» — не Швейцария.
 */
const modifiersOf = (word: Word, caseless = false): Modifier[] => {
  const out: Modifier[] = []
  const shape = (near: Word): WordShape => (caseless ? { text: near.text, capital: true, initial: near.initial } : near)
  const before = word.gap === 'space' ? word.before : null
  if (word.before && qualifierOf(word.before.text) === 'new') {
    if (word.before.capital || caseless) out.push({ word: word.before, strong: true })
  } else if (before && isNamePart(shape(before))) {
    const relational = RELATIONAL_RE.test(adjectiveStem(before.text) ?? '')
    if (before.capital || !isCyrillic(before.text) || relational) out.push({ word: before, strong: isNameAdjective(before) || (caseless && relational) })
  }
  const after = word.after
  // «w Polsce Szklarska Poręba»: прилагательное в именительном падеже перед своим существительным начинает
  // следующее название, а не продолжает это.
  const leads = after?.after != null && /k(?:a|i|ie)$/u.test(after.text) && isNamePart(after.after)
  if (after && !leads && !isCyrillic(after.text) && isNameAdjective(shape(after))) out.push({ word: after, strong: after.capital })
  return out
}

export type PlaceLevel = 'cities' | 'countries'

/**
 * Вторые названия мест каталога (`placeAliases.ts`, #3683) в виде для сверки: слово названия → остальные
 * написания того же места, каждое — словами по порядку («алма», «ата»). `ALIAS_HEADS` — первое слово
 * составного написания: место вопроса читается первым словом после предлога («в Алма-Ату» — «Алма»).
 */
const ALIASES = new Map<string, string[][]>()
const ALIAS_HEADS = new Map<string, string[]>()
for (const group of PLACE_NAME_GROUPS) {
  const spellings = group.map((name) => foldName(name).split(/[^\p{L}\p{N}]+/u).filter(Boolean))
  const singles = [...new Set(spellings.filter((tokens) => tokens.length === 1).map((tokens) => tokens[0]))]
  for (const single of singles) ALIASES.set(single, spellings.filter((tokens) => tokens.length > 1 || tokens[0] !== single))
  for (const tokens of spellings) if (tokens.length > 1) ALIAS_HEADS.set(tokens[0], singles)
}

/**
 * Слово вопроса — второе название места. Составное («Алма-Ата», «Нур-Султан») читается целиком: последнее
 * слово — в любом падеже, слова перед ним — вплотную и без изменений. Список закрытый, омонимов обычных слов
 * в нём нет, поэтому короткое название («СПб») читается и после предлога со строчной.
 */
const asksAlias = (word: Word, alias: readonly string[]): boolean => {
  if (alias.length === 1) return asksAbout(word, alias[0], true)
  // Падежная форма считается от названия целиком: у «Ата» одной основы для сверки мало («в Алма-Ате»).
  if (!startsWithName(alias.slice(0, -1).join('') + word.text, alias.join(''), MAX_ENDING_LENGTH)) return false
  let head = word
  for (let at = alias.length - 2; at >= 0; at -= 1) {
    if (!head.before || head.before.text !== alias[at]) return false
    head = head.before
  }
  return head.capital || head.afterPreposition
}

/** Слово вопроса называет место — названием карточки (`asksAbout`) либо его вторым названием: «в Питер» — Санкт-Петербург. */
const asksName = (word: Word, name: string): boolean => asksAbout(word, name) || (ALIASES.get(name)?.some((alias) => asksAlias(word, alias)) ?? false)

const SPELLINGS_CACHE_LIMIT = 2000
const spellingsCache = new Map<string, string[]>()

/** Остальные написания места, которое называет слово в любом падеже («питере» → «петербург», «petersburg», «спб»…); как после `foldWord`. */
const otherSpellings = (word: string): string[] => {
  const cached = spellingsCache.get(word)
  if (cached) return cached
  const found = new Set<string>(ALIAS_HEADS.get(word) ?? [])
  for (const [name, aliases] of ALIASES) {
    if (name !== word && !startsWithName(word, name, MAX_ENDING_LENGTH)) continue
    found.add(name)
    for (const alias of aliases) if (alias.length === 1) found.add(alias[0])
  }
  const list = [...found]
  if (spellingsCache.size >= SPELLINGS_CACHE_LIMIT) spellingsCache.clear()
  spellingsCache.set(word, list)
  return list
}

/** Таблица стран в виде для сверки: запись (слово или название целиком) → код и слова каждой страны. */
const COUNTRY_CODE_BY_NAME = new Map<string, string>()
const COUNTRY_WORDS_BY_CODE = new Map<string, string[]>()
/** Все слова названий страны, включая записи из нескольких слов («Объединённые Арабские Эмираты»): по ним сверяется составное название. */
const COUNTRY_NAME_PARTS_BY_CODE = new Map<string, string[]>()
/** Записи из нескольких слов — словами по порядку («новая», «зеландия»): так вопрос называет страну целиком (#4205). */
const COUNTRY_PHRASES: Array<readonly [code: string, tokens: readonly string[]]> = []
for (const [code, names] of Object.entries(COUNTRY_NAMES)) {
  const words: string[] = []
  const parts = new Set<string>()
  for (const name of names) {
    const folded = foldName(name)
    COUNTRY_CODE_BY_NAME.set(folded, code)
    if (/^[\p{L}\p{N}]+$/u.test(folded)) words.push(folded)
    const tokens = folded.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
    for (const part of tokens) parts.add(part)
    // Короткие слова записи («и», «д») словами вопроса не бывают: «Босния и Герцеговина» — «босния», «герцеговина».
    const long = tokens.filter((token) => token.length >= MIN_WORD_LENGTH)
    if (long.length > 1) COUNTRY_PHRASES.push([code, long])
  }
  COUNTRY_WORDS_BY_CODE.set(code, words)
  COUNTRY_NAME_PARTS_BY_CODE.set(code, [...parts])
}

type CountryPhrase = { code: string; first: Word }

/**
 * Слова вопроса, которые вместе называют страну записью таблицы из нескольких слов (#4205): «в Новой
 * Зеландии», «w Nowej Zelandii», «in the United States», «в Южной Африке», «в Папуа — Новой Гвинее». Слова идут
 * подряд в одной фразе, в порядке записи, каждое — в любом падеже; из подходящих записей берётся самая длинная.
 * По отдельности такие слова ничего не называют: «Зеландии» здесь — не датская Зеландия, «Африке» — не часть света.
 */
const countryPhrases = (words: readonly Word[]): Map<Word, CountryPhrase> => {
  const found = new Map<Word, CountryPhrase>()
  for (let end = 1; end < words.length; end += 1) {
    let best: readonly [code: string, tokens: readonly string[]] | null = null
    for (const phrase of COUNTRY_PHRASES) {
      const [, tokens] = phrase
      const start = end - tokens.length + 1
      if (start < 0 || (best && best[1].length >= tokens.length)) continue
      if (tokens.every((token, at) => words[start + at].text[0] === token[0] && (at === 0 || !words[start + at].initial) && relates(words[start + at].text, token))) best = phrase
    }
    if (!best) continue
    const start = end - best[1].length + 1
    for (let at = start; at <= end; at += 1) found.set(words[at], { code: best[0], first: words[start] })
  }
  return found
}

/**
 * Прилагательное перед названием страны делает из него другое место (#3683), кроме слова из названия самой
 * страны: «в Арабских Эмиратах», «w Emiratach Arabskich» — это ОАЭ. Оба слова — как после `foldWord`.
 */
const isOtherPlaceAdjective = (country: string, adjective: string): boolean => {
  const code = countryCodeOfWord(country)
  return !(code !== null && (COUNTRY_NAME_PARTS_BY_CODE.get(code) ?? []).some((part) => relates(adjective, part)))
}
const namesOtherPlace = (word: Word, caseless = false): boolean => modifiersOf(word, caseless).some((modifier) => modifier.strong && isOtherPlaceAdjective(word.text, modifier.word.text))

/** Вопрос называет место именем страны с чужим прилагательным («в Чешской Швейцарии», «в чешской швейцарии»): сама страна не названа, место — другое. */
export const namesPlaceByCountryName = (query: string | null | undefined): boolean => {
  const words = wordsOf(String(query ?? ''))
  const lower = isCaseless(words)
  return words.some((word) => (word.capital || word.afterPreposition) && countryCodeOfWord(word.text) !== null && namesOtherPlace(word, lower))
}

/**
 * Коды стран по названиям карточки — точным совпадением с таблицей: значение целиком («Южная Корея»,
 * «United Kingdom»), его части через запятую («Польша, Словакия») и отдельные слова («Bosnia»).
 */
export const countryCodesOf = (values: ReadonlyArray<string | null | undefined> | undefined): string[] => {
  const codes = new Set<string>()
  // Совпало целиком — на части не раскладывается (#3464): «Республіка Китай» — Тайвань, и слово «Китай» в
  // нём кода CN не даёт; до правки маршрут Тайваня нёс оба кода и шёл в ответ на «в Китае».
  const take = (text: string): boolean => {
    const code = COUNTRY_CODE_BY_NAME.get(foldName(text))
    if (code) codes.add(code)
    return code !== undefined
  }
  for (const value of values ?? []) {
    const whole = String(value ?? '')
    if (take(whole)) continue
    for (const part of whole.split(/[,;/]+/u)) {
      if (!take(part)) for (const word of part.split(/[^\p{L}\p{N}]+/u)) take(word)
    }
  }
  return [...codes]
}

/** Слова названия страны вместе с её названиями на остальных языках сайта: «Польша» → «polska», «poland», «польща»… */
const countryNamesOf = (values: ReadonlyArray<string | null | undefined> | undefined): string[] => [
  ...new Set([...namesOf(values), ...countryCodesOf(values).flatMap((code) => COUNTRY_WORDS_BY_CODE.get(code) ?? [])]),
]

const COUNTRY_WORD_CACHE_LIMIT = 8000
const countryWordCache = new Map<string, string | null>()

/**
 * Код страны, которую называет слово в любом падеже («polsce», «niemczech», «польщі»); оба — как после
 * `foldWord`. Регистр и предлог здесь не смотрятся — это дело вызывающего.
 */
export const countryCodeOfWord = (word: string): string | null => {
  const cached = countryWordCache.get(word)
  if (cached !== undefined) return cached
  const found = findCountryCode(word, MAX_ENDING_LENGTH)
  if (countryWordCache.size >= COUNTRY_WORD_CACHE_LIMIT) countryWordCache.clear()
  countryWordCache.set(word, found)
  return found
}

const findCountryCode = (word: string, maxEnding: number): string | null => {
  if (word.length < MIN_WORD_LENGTH || NUMERAL_RE.test(word)) return null
  for (const [code, names] of COUNTRY_WORDS_BY_CODE) {
    if (names.some((name) => startsWithName(word, name, maxEnding))) return code
  }
  return null
}

/**
 * Код страны, от названия которой образовано слово, — падежная форма либо прилагательное («китайская» —
 * Китай, «chińska» — Chiny); как после `foldWord`. Нужен газеттиру маршрутов мира (#3464): слово «Китайская» в
 * названии «Китайская Республика (Тайвань)» — не слово Тайваня. Считается при загрузке индекса, без кэша.
 */
export const countryCodeOfNameWord = (word: string): string | null => findCountryCode(word, MAX_ADJECTIVE_ENDING_LENGTH)

/** Два слова называют одну страну — на разных языках и в разных падежах: «Niemcy» — «Niemczech», «Польша» — «Polsce». */
export const sameCountryWord = (a: string, b: string): boolean => {
  const code = countryCodeOfWord(a)
  return code !== null && code === countryCodeOfWord(b)
}

/**
 * Страны, названные в вопросе, — кодами таблицы: слово с заглавной буквы либо после предлога места в
 * любом регистре (таблица — закрытый список, слово со строчной здесь с чужим городом не совпадёт).
 * Короткое название («Куба», «Кипр», «США») — только с заглавной, как в `asksAbout`. Вопрос с исключением
 * («в Европе, кроме Польши») страну не называет — как и для отбора карточек. `origins: false` — без стран
 * после предлога «откуда» (#3464): в «из Польши в Альпы» место вопроса — Альпы.
 */
export const namedCountryCodes = (query: string | null | undefined, options: { origins?: boolean } = {}): string[] => {
  const text = String(query ?? '')
  if (!text.trim() || EXCLUSION_RE.test(text)) return []
  const codes = new Set<string>()
  const words = wordsOf(text)
  const lower = isCaseless(words)
  // Страна, названная записью из нескольких слов целиком; её слова по отдельности стран не называют (#4205).
  const phrases = countryPhrases(words)
  for (const phrase of new Set(phrases.values())) if (options.origins !== false || !phrase.first.origin) codes.add(phrase.code)
  for (const word of words) {
    if (phrases.has(word) || (options.origins === false && word.origin)) continue
    const adjectives = modifiersOf(word, lower).filter((modifier) => modifier.strong)
    for (const [code, names] of COUNTRY_WORDS_BY_CODE) {
      if (codes.has(code) || !names.some((name) => asksAbout(word, name))) continue
      // Название страны с прилагательным — другое место (#3683): «в Саксонской Швейцарии» — не Швейцария, «в
      // Британской Колумбии» — не Колумбия. Своё прилагательное страны остаётся: «в Арабских Эмиратах».
      const own = COUNTRY_NAME_PARTS_BY_CODE.get(code) ?? []
      if (adjectives.length && !adjectives.some((modifier) => own.some((part) => relates(modifier.word.text, part)))) continue
      codes.add(code)
    }
  }
  return [...codes]
}

const COUNTRY_BY_ADJECTIVE = new Map<string, string>()
for (const [code, forms] of Object.entries(COUNTRY_ADJECTIVES)) for (const form of forms.split(' ')) COUNTRY_BY_ADJECTIVE.set(foldName(form), code)

/** Код страны по её прилагательному («итальянских», «włoskich», «Italian»). «Szlaki Polski» — сама страна в родительном падеже, а не прилагательное. */
const countryOfAdjective = (text: string): string | null => {
  const stem = adjectiveStem(text)
  return stem && countryCodeOfWord(text) !== null ? null : (COUNTRY_BY_ADJECTIVE.get(stem ?? text) ?? null)
}

/**
 * Страны, чьим прилагательным уточнено названное место (#4207): «в Итальянских Альпах», «в итальянских
 * Альпах», «у Швейцарскіх Альпах», «in the French Alps», «w Tatrach Polskich» — Италия, Швейцария, Франция,
 * Польша. Прилагательное стоит вплотную перед названием (в польском — и за ним); название — слово с заглавной
 * буквы, а в вопросе без заглавных — любое соседнее. Название-страна не считается: «в Чешской Швейцарии» —
 * составное название, а не Швейцария в Чехии. Страну вопроса прилагательное не называет (`namedCountryCodes`):
 * им сужают уже найденное место, и только потребитель, у которого у материала записаны страны. `words` — сами
 * прилагательные, как после `foldWord`: без них вопрос называет место целиком («в Альпах»). `isPlace` — сверка
 * потребителя, что соседнее слово и есть место («в альпах для украинских туристов» — не Украина).
 */
export const placeCountryAdjectives = (query: string | null | undefined, isPlace: (head: Word) => boolean = () => true): { codes: string[]; words: string[] } => {
  const words = wordsOf(String(query ?? ''))
  const caseless = isCaseless(words)
  const found = new Map<string, string>()
  words.forEach((word, at) => {
    const code = countryOfAdjective(word.text)
    if (!code) return
    const heads = adjectiveStem(word.text) && !isCyrillic(word.text) ? [words[at + 1], words[at - 1]] : [words[at + 1]]
    if (heads.some((head) => head && (head.capital || caseless) && countryCodeOfWord(head.text) === null && isPlace(head))) found.set(word.text, code)
  })
  return { codes: [...new Set(found.values())], words: [...found.keys()] }
}

const CONTINENT_BY_COUNTRY = new Map<string, Continent>()
for (const [continent, codes] of Object.entries(CONTINENT_COUNTRIES) as Array<[Continent, readonly string[]]>) {
  for (const code of codes) CONTINENT_BY_COUNTRY.set(code, continent)
}

type RegionSide = ContinentSide | 'central'
const isRegionSide = (qualifier: PlaceQualifier | null): qualifier is RegionSide => qualifier !== null && qualifier !== 'upper' && qualifier !== 'lower' && qualifier !== 'new'

/**
 * Части света стран по кодам таблицы (`countryCodesOf`): у маршрута по нескольким странам их бывает две.
 * Пустой список — страну определить нельзя: под отбор по части света такая карточка не проходит.
 */
export const continentsOfCodes = (codes: readonly string[]): Continent[] => [...new Set(codes.flatMap((code) => CONTINENT_BY_COUNTRY.get(code) ?? []))]

/**
 * Части света, названные в вопросе (#3357); `null` — не названа. Слово с заглавной буквы либо после
 * предлога места в любом регистре: список закрытый, омонимов обычных слов в нём нет («в европе», «в азии»).
 * «Америка» — обе, пока рядом нет «Северная» или «Южная»: «в Южной Америке», «w Ameryce Północnej», «in North
 * America». Пустой список — названа часть света без стран (Антарктида). Вопрос с исключением («в мире, кроме
 * Европы») часть света не называет — как страну и город.
 */
export const namedContinents = (query: string | null | undefined): Continent[] | null => namedRegion(query)?.continents ?? null

export type NamedRegion = {
  continents: Continent[]
  /**
   * Страны названной стороны части света (#3464): «в Северной Европе» — страны севера Европы по таблице
   * `EUROPE_SIDES`. `null` — сторона не названа: отбор по всей части света. Пустой список — сторона названа, а
   * таблица её не знает («в Центральной Европе», «в Юго-Восточной Азии»): маршрутов под неё нет.
   */
  codes: readonly string[] | null
}

/**
 * Часть света вопроса вместе с её стороной — `namedContinents` и уточнение рядом («Северной», «Południowej»,
 * «Eastern»; перед словом или после него). У Америки «Северная» и «Южная» — сами части света; у Европы сторона —
 * список стран; у остальных сторона таблице неизвестна. Названы две части света — сторона не сужает ни одну.
 */
export const namedRegion = (query: string | null | undefined): NamedRegion | null => {
  const text = String(query ?? '')
  if (!text.trim() || EXCLUSION_RE.test(text)) return null
  const words = wordsOf(text)
  const phrases = countryPhrases(words)
  const found = new Set<Continent>()
  const sided: Array<readonly string[]> = []
  let named = 0
  for (let at = 0; at < words.length; at += 1) {
    // «В Южной Африке» — страна ЮАР, а не юг Африки (#4205).
    if (phrases.has(words[at])) continue
    const before = words[at - 1]
    const sideOf = (side: Word | undefined): RegionSide | null => {
      const qualifier = side ? qualifierOf(side.text) : null
      return isRegionSide(qualifier) ? qualifier : null
    }
    const sides = [sideOf(before), sideOf(words[at + 1])].filter((side): side is RegionSide => side !== null)
    // Предлог перед уточнением («в северной америке», «in north america») относится и к слову за ним — `wordsOf`.
    const word = words[at]
    for (const { continents, names } of CONTINENT_FORMS) {
      if (!names.some((name) => asksAbout(word, name, true))) continue
      named += 1
      const north = sides.includes('north')
      const south = sides.includes('south')
      if (continents.includes('north-america')) {
        for (const continent of north !== south ? ([north ? 'north-america' : 'south-america'] as const) : continents) found.add(continent)
        continue
      }
      for (const continent of continents) found.add(continent)
      if (!sides.length) continue
      const europe = continents.length === 1 && continents[0] === 'europe'
      sided.push(europe ? sides.flatMap((side) => (side === 'central' ? [] : EUROPE_SIDES[side])) : [])
    }
  }
  if (!named) return null
  return { continents: [...found], codes: sided.length && named === 1 ? sided[0] : null }
}

/**
 * Названия места карточки для сверки. У страны к словам карточки добавляются её названия на остальных
 * языках сайта (#3416, п.4): русская «Польша» находится на «w Polsce», «in Poland», «у Польшчы».
 */
const placeNamesOf = (values: ReadonlyArray<string | null | undefined> | undefined, level: PlaceLevel, countryForms: boolean): string[] =>
  level === 'countries' && countryForms ? countryNamesOf(values) : namesOf(values)

/**
 * Карточка относится к названному месту. Квест — по городу каталога: в его названии бывает другой
 * город («…из Минска в Заславль»). Статья — по названию и фрагменту: её `cityName` в каталоге —
 * точка маршрута («Нижняя станция канатной дороги…»), а не город; страна у статьи надёжна.
 */
const isOfPlace = (source: AiSource, names: readonly string[], level: PlaceLevel, { countryForms }: PlaceMode): boolean => {
  // Своё место карточки — то же название или его прилагательное: квест на озере «Свіцязь (Навагрудскі раён)» — место Новогрудка.
  const own = placeNamesOf(source.place?.[level], level, countryForms)
  if (own.some((word) => names.some((name) => word === name || startsWithName(word, name, MAX_ADJECTIVE_ENDING_LENGTH)))) return true
  if (source.type !== 'travel') return false
  const text = wordsOf(`${source.title} ${source.snippet}`)
  // Страна в тексте с прилагательным перед ней — место, названное её именем (#3683): статья о «Саксонской
  // Швейцарии» Швейцарию не упоминает.
  const country = level === 'countries' && countryForms
  return names.some((name) => text.some((word) => mentions(word, name) && !(country && namesOtherPlace(word))))
}

/** Все названия места карточки — города и страны: с ними сверяется соседнее слово составного названия. */
const allPlaceNames = (source: Pick<AiSource, 'place'>, countryForms: boolean): string[] => [...namesOf(source.place?.cities), ...placeNamesOf(source.place?.countries, 'countries', countryForms)]

/**
 * Карточка относится к составному названию (#3683): несёт название `name` и вместе с ним — слово, к которому
 * относится соседнее слово вопроса («Саксонской» при «Саксонская Швейцария»). Статья — ещё и по тексту: оба
 * слова стоят в нём вплотную.
 */
const carriesCompound = (source: Pick<AiSource, 'place'> & Partial<Pick<AiSource, 'type' | 'title' | 'snippet'>>, name: string, modifiers: readonly string[], level: PlaceLevel, { countryForms }: PlaceMode): boolean => {
  // «Новое» название (#4205) карточка несёт вплотную: «Новая Зеландия», «New Mexico», «Nowy Sącz». Слово «новый»
  // в названия места не идёт (`namesOf`), поэтому сверяется запись места как есть.
  const fresh = modifiers.some((modifier) => qualifierOf(modifier) === 'new')
  const names = (word: Word): boolean => word.before !== null && qualifierOf(word.before.text) === 'new' && (word.text === name || startsWithName(word.text, name, MAX_ENDING_LENGTH))
  if (fresh && [source.place?.cities, source.place?.countries].some((values) => values?.some((value) => wordsOf(value).some(names)))) return true
  const own = placeNamesOf(source.place?.[level], level, countryForms)
  if (own.some((word) => word === name || startsWithName(word, name, MAX_ADJECTIVE_ENDING_LENGTH))) {
    const all = allPlaceNames(source, countryForms)
    if (modifiers.some((modifier) => all.some((word) => word !== name && relates(modifier, word)))) return true
  }
  if (source.type !== 'travel') return false
  return wordsOf(`${source.title ?? ''} ${source.snippet ?? ''}`).some(
    (word) => mentions(word, name) && [word.gap === 'space' ? word.before : null, word.after].some((near) => near !== null && modifiers.some((modifier) => relates(modifier, near.text))),
  )
}

/** Названные города вместе с остальными написаниями тех же городов из карточек квестов. */
const withSpellings = (direct: readonly string[], sources: readonly AiSource[]): string[] => {
  const names = new Set(direct)
  for (const source of sources) {
    const own = namesOf(source.place?.cities)
    if (own.some((name) => direct.includes(name))) own.forEach((name) => names.add(name))
  }
  return [...names]
}

const PLACE_LEVELS = ['cities', 'countries'] as const

type NamedPlaces = {
  level: PlaceLevel
  names: string[]
  origins: string[]
  /** `names` названы только после предлога «откуда»: места назначения среди этих названий нет. */
  originOnly: boolean
  /**
   * Названия, которые вопрос называет только вместе с соседним словом (#3683): «Швейцария» в «в Саксонской
   * Швейцарии» — название → соседние слова. Карточка такого названия обязана нести и соседнее слово.
   */
  bound: Map<string, string[]>
  /** Страны, названные записью таблицы из нескольких слов («в Новой Зеландии», #4205), — кодами; только на уровне стран. */
  codes: string[]
  /** Однословные названия этих стран, которыми их пишет сам вопрос («Эмиратах» → «эмираты»): по ним сверяется текст статьи без поля страны. */
  spelled: string[]
}

/**
 * Места запроса среди названий, известных карточкам, по уровням «город → страна». В маршруте «из X в
 * Y» место вопроса — Y: названия, стоящие только после предлога «откуда», уходят в `origins`, если в
 * запросе названо и другое место (на любом уровне: «из Минска в Польшу» — это Польша). Названо одно
 * место отправления («Куда поехать из Минска на выходные?») — оно и есть место вопроса.
 */
const DEFAULT_MODE: PlaceMode = { strict: false, lowercase: false, countryForms: true }

const namedPlacesOf = (query: string, sources: ReadonlyArray<Pick<AiSource, 'place'>>, levels: readonly PlaceLevel[], mode: PlaceMode = DEFAULT_MODE): NamedPlaces[] => {
  const { strict, countryForms } = mode
  const words = wordsOf(query)
  // Строгий поиск читает место по заглавной букве; вопрос без заглавных (`lowercase`) — по предлогу места.
  // Страна из таблицы узнаётся после предлога в любом регистре: список закрытый, с чужим городом слово не совпадёт.
  const lower = isCaseless(words)
  const caseless = strict && mode.lowercase && lower
  // Слова названия страны из нескольких слов и слово «новый» сами места не называют (#4205).
  const phrases = countryPhrases(words)
  const whole = [...new Set(phrases.values())]
  const asked = words.filter((word) => !phrases.has(word) && qualifierOf(word.text) !== 'new' && (!strict || word.capital || (word.afterPreposition && (caseless || countryCodeOfWord(word.text) !== null))))
  const ownNames = new Map<Pick<AiSource, 'place'>, string[]>()
  const allNamesOf = (source: Pick<AiSource, 'place'>): string[] => {
    let names = ownNames.get(source)
    if (!names) ownNames.set(source, (names = allPlaceNames(source, countryForms)))
    return names
  }
  const found = levels.map((level) => {
    const known = placeNamesOf(sources.flatMap((source) => source.place?.[level] ?? []), level, countryForms)
    const askers = new Map<string, Word[]>()
    // Составное название побеждает совпадение по одному слову (#3683). Соседнее слово связывает название, когда
    // карточка с обоими словами есть («Саксонская Швейцария», «Высокие Татры», «Saxon Switzerland»). Нет такой
    // карточки — связывает только прилагательное с заглавной перед названием страны: «в Чешской Швейцарии» —
    // не Швейцария. Исключения — соседнее слово само называет другое место подбора («Минска Беларусь») либо
    // входит в название самой страны («в Арабских Эмиратах» — ОАЭ).
    const binds = (modifier: Modifier, head: Word, name: string): boolean => {
      // «Новое» название — другое место, есть его карточка или нет (#4205): «в Новой Шотландии» — не Шотландия.
      // Первым словом фразы заглавная у «New» — правило письма (#5281): «New Lisbon quests» — новые квесты
      // Лиссабона. Там оно часть названия, только когда такое название несёт карточка («New Mexico hiking trails»)
      // или за ним страна («New Guinea»: не Гвинея).
      if (qualifierOf(modifier.word.text) === 'new') {
        return !modifier.word.initial || countryCodeOfWord(head.text) !== null || sources.some((source) => carriesCompound(source, name, [modifier.word.text], level, mode))
      }
      if (!isOtherPlaceAdjective(head.text, modifier.word.text)) return false
      if (sources.some((source) => carriesCompound(source, name, [modifier.word.text], level, mode))) return true
      if (!modifier.strong || countryCodeOfWord(head.text) === null) return false
      return !sources.some((source) => allNamesOf(source).some((word) => asksAbout(modifier.word, word)))
    }
    const bound = new Map<string, string[]>()
    for (const name of known) {
      const asking = asked.filter((word) => asksName(word, name))
      const ties = asking.map((word) => modifiersOf(word, lower).filter((modifier) => binds(modifier, word, name)))
      // Слово после прилагательного со строчной («в саксонской швейцарии») называет место, только когда оно
      // страна из таблицы или вместе с прилагательным — составное название карточки (#4205). Прилагательное
      // страны место не отменяет, а уточняет (#5281): «в итальянских альпах» — Альпы, как «в Итальянских Альпах».
      const kept = asking.map((word, at) => !word.afterAdjective || word.capital || ties[at].length > 0 || countryCodeOfWord(word.text) !== null || (word.before !== null && countryOfAdjective(word.before.text) !== null))
      const by = asking.filter((_, at) => kept[at])
      if (!by.length) continue
      askers.set(name, by)
      const tied = ties.filter((_, at) => kept[at])
      if (tied.every((modifiers) => modifiers.length > 0)) bound.set(name, [...new Set(tied.flat().map((modifier) => modifier.word.text))])
    }
    const direct = [...askers.keys()]
    const destinations = direct.filter((name) => askers.get(name)?.some((word) => !word.origin))
    return { level, direct, destinations, bound }
  })
  // Строгий поиск (каталог целиком) место отправления местом вопроса не считает никогда.
  const route = strict || found.some((entry) => entry.destinations.length > 0) || whole.some((phrase) => !phrase.first.origin)
  const codes = [...new Set(whole.filter((phrase) => !route || !phrase.first.origin).map((phrase) => phrase.code))]
  const spelled = codes.flatMap((code) => (COUNTRY_WORDS_BY_CODE.get(code) ?? []).filter((name) => [...phrases].some(([word, phrase]) => phrase.code === code && startsWithName(word.text, name, MAX_ENDING_LENGTH))))
  return found.map(({ level, direct, destinations, bound }) => ({
    level,
    names: route ? destinations : direct,
    origins: route ? direct.filter((name) => !destinations.includes(name)) : [],
    originOnly: !route && direct.length > 0,
    bound,
    ...(level === 'countries' && countryForms ? { codes, spelled } : { codes: [], spelled: [] }),
  }))
}

/**
 * Среди мест `sources` запрос называет только место отправления (#3277): «из Минска в Заславль», а
 * карточек Заславля в подборе нет. Отбор по месту тогда держится за город отправления — вызывающий
 * сначала ищет место назначения в каталоге (`arrangeSources`).
 */
export const namesOnlyOrigin = (query: string | null | undefined, sources: ReadonlyArray<Pick<AiSource, 'place'>>): boolean => {
  const text = String(query ?? '')
  if (!text.trim() || EXCLUSION_RE.test(text)) return false
  return namedPlacesOf(text, sources, PLACE_LEVELS).some((entry) => entry.originOnly)
}

/**
 * Карточки места, названного в запросе; `null` — место не названо, его карточек нет или названо
 * исключение («кроме Минска»). Порядок карточек сохраняется. Что делать без места, решает вызывающий —
 * цепочка `arrangeSources` (`sourceSelection.ts`): подбор как есть, отбор по упоминанию, сортировка по фактам.
 * `levels` — на каких уровнях искать место; по умолчанию город, затем страна. `strict` — поиск по
 * всему каталогу, где названий сотни: место называет только слово с заглавной буквы (слово со строчной
 * после предлога — «на берёзе», «в мире» — совпало бы с чьим-нибудь городом) и только место, куда едут
 * или где находятся: город отправления («недалеко от Минска», «из Минска на выходные») квестов этого
 * города не просит. `lowercase` (только вместе со `strict`) — вопрос, набранный без заглавных букв («пеший
 * маршрут в шотландии»), читать по предлогу места: регистр в нём ничего не говорит. Включают маршруты мира;
 * каталог квестов сайта остаётся строгим — ошибка там ставит в подсказку модели квесты чужого города (lv23).
 * `countryForms: false` — названия уровня `countries` странами не считать: маршруты мира передают этим
 * уровнем и места ниже страны.
 */
export const matchPlaceSources = <T extends AiSource>(
  query: string | null | undefined,
  sources: readonly T[],
  levels: readonly PlaceLevel[] = PLACE_LEVELS,
  options: Partial<PlaceMode> = {},
): T[] | null => {
  const text = String(query ?? '')
  if (!text.trim() || EXCLUSION_RE.test(text)) return null
  const mode: PlaceMode = { strict: options.strict === true, lowercase: options.lowercase === true, countryForms: options.countryForms !== false }
  for (const { level, names, bound, codes, spelled } of namedPlacesOf(text, sources, levels, mode)) {
    if (!names.length && !codes.length) continue
    // Название, связанное соседним словом вопроса (#3683), находит только карточки составного названия.
    const tied = names.filter((name) => bound.has(name))
    const free = names.filter((name) => !bound.has(name))
    // Город назван одним написанием («w Grodnie»), а статья о нём — другим («Гродно за выходные»): написания
    // одного города берутся из карточки квеста. У страны так нельзя — у статьи их бывает несколько.
    const named = level === 'cities' ? withSpellings(free, sources) : free
    // Страна, названная целиком (#4205), — по коду карточки; статья без поля страны — по слову страны в тексте.
    const kept = sources.filter(
      (source) =>
        (named.length > 0 && isOfPlace(source, named, level, mode)) ||
        tied.some((name) => carriesCompound(source, name, bound.get(name) ?? [], level, mode)) ||
        (codes.length > 0 && (countryCodesOf(source.place?.countries).some((code) => codes.includes(code)) || (spelled.length > 0 && isOfPlace(source, spelled, level, mode)))),
    )
    if (kept.length) return kept
  }
  return null
}

/**
 * Вопрос называет составное название целиком (#3683): одно его слово — форма названия из `names`, соседнее
 * слово относится к другому названию из того же списка («в Саксонской Швейцарии» при словах места «Саксонская»
 * и «Швейцария»). По этому признаку место, названное именем страны, побеждает саму страну (`worldTrails.ts`).
 */
export const namesCompound = (query: string | null | undefined, names: ReadonlyArray<string | null | undefined>): boolean => {
  const known = [...new Set(names.map((name) => foldWord(String(name ?? ''))).filter((name) => name.length >= MIN_WORD_LENGTH))]
  if (known.length < 2) return false
  const words = wordsOf(query)
  const lower = isCaseless(words)
  return words.some((word) => {
    const heads = known.filter((name) => startsWithName(word.text, name, MAX_ENDING_LENGTH))
    return heads.length > 0 && modifiersOf(word, lower).some((modifier) => known.some((name) => !heads.includes(name) && relates(modifier.word.text, name)))
  })
}

/**
 * Карточка без служебных полей — для списка источников, который уходит посетителю: место (#3315),
 * запись фактов и строка «почему подходит» (#3289) нужны только отбору и подсказке.
 */
export const withoutPlace = <T extends AiSource>(source: T): Omit<T, 'place' | 'facts' | 'why'> => {
  const { place: _place, facts: _facts, why: _why, ...rest } = source
  return rest
}

const foldWord = (value: string): string => normalize(value).toLowerCase()

const NEIGHBOUR_WINDOW_CHARS = 48
const SENTENCE_START_RE = /(?:^|[.!?…:;]|\n)[\s«"“(]*$/u

/**
 * Слово текста на позиции `[start, end)` — часть составного названия: вплотную перед ним стоит прилагательное
 * с заглавной буквы не в начале фразы либо вплотную за ним — польское («Szwajcaria Saksońska»). Тот же признак,
 * что у слова вопроса (`modifiersOf`), для текста карточки без разбора на слова.
 */
const namedAfterCountry = (text: string, start: number, end: number): boolean => {
  const country = foldWord(text.slice(start, end))
  const lead = text.slice(Math.max(0, start - NEIGHBOUR_WINDOW_CHARS), start)
  const before = /(\p{L}+)[^\S\n]+$/u.exec(lead)
  if (before && before.index > 0) {
    const head = lead.slice(0, before.index)
    const adjective = foldWord(before[1])
    const shape = { text: adjective, capital: /^\p{Lu}/u.test(before[1]), initial: SENTENCE_START_RE.test(head), quoted: OPENING_QUOTE_RE.test(head) }
    if (isNameAdjective(shape) && isOtherPlaceAdjective(country, adjective)) return true
  }
  const after = /^[^\S\n]+(\p{L}+)/u.exec(text.slice(end, end + NEIGHBOUR_WINDOW_CHARS))?.[1]
  return after !== undefined && !isCyrillic(after) && isNameAdjective({ text: foldWord(after), capital: /^\p{Lu}/u.test(after), initial: false }) && isOtherPlaceAdjective(country, foldWord(after))
}

/**
 * Текст упоминает хотя бы одно из названных мест — словом в любом падеже. Грубее отбора по месту
 * (предлог не смотрится; упоминание места как вида с другой точки не считается): отвечает на вопрос «есть ли об этом месте хоть что-то» для режима
 * страницы (#3290) и признака «материала о месте нет» (#3289). Город на другом письме («w Gdańsku»
 * при русском тексте) не узнаётся; страна узнаётся на любом из пяти языков сайта (`placeCountries.ts`).
 *
 * Слова сверяются общим разбором падежной формы (`sameNameForm`, #3464), а не по общему началу. Короткое
 * название («в Мире», «в Риге») засчитывается только словом с заглавной буквы — как в отборе по месту
 * (`mentions`): «мира» и «миру» в тексте — обычные слова.
 */
export const mentionsAnyPlace = (places: readonly string[], text: string): boolean => {
  const value = String(text ?? '')
  // Составное название («Саксонской Швейцарии», «Карловых Варах», #5281) — оба слова вплотную, каждое в любом
  // падеже; второе слово — страна («Саксонскай Швейцарыі» в русском тексте) — сверяется по таблице стран.
  const pairs = places.map((place) => foldWord(place).split(' ')).filter((pair) => pair.length === 2)
  const sameHead = (a: string, b: string): boolean => formOfStems(a, formStems(b)) || formOfStems(b, formStems(a)) || (countryCodeOfWord(a) !== null && countryCodeOfWord(a) === countryCodeOfWord(b))
  if (pairs.length && [...value.matchAll(/(\p{L}+)[^\S\n]+(?=(\p{L}+))/gu)].some((match) => pairs.some(([first, second]) => (relates(first, foldWord(match[1])) || relates(foldWord(match[1]), first)) && sameHead(foldWord(match[2]), second)))) return true
  // Прилагательное страны и «старый» место уточняют, а не называют: «в Итальянских Альпах» — и текст об Альпах, «в Старом Таллине» — о Таллине.
  const heads = pairs.filter(([first, second]) => countryCodeOfWord(second) === null && (countryOfAdjective(first) !== null || adjectiveStem(first) === 'стар')).map(([, second]) => second)
  const direct = [...places.map(foldWord).filter((name) => !name.includes(' ')), ...heads].filter((name) => name.length >= MIN_WORD_LENGTH)
  if (!direct.length) return false
  // Место названо вторым именем («в Питер»), а текст — названием каталога («Санкт-Петербург»), и наоборот (#3683).
  const asked = [...new Set(direct.flatMap((name) => [name, ...otherSpellings(name)]))]
  // Страна названа на языке вопроса («w Polsce»), а текст — на своём («Польша»): сверяются все её названия —
  // от именительного падежа таблицы, без угадывания основы («po polsku» упоминанием Польши не станет).
  const countries = [...new Set(asked.flatMap((name) => COUNTRY_WORDS_BY_CODE.get(countryCodeOfWord(name) ?? '') ?? []))]
  const forms = asked.filter((name) => countryCodeOfWord(name) === null).map((name) => ({ name, stems: formStems(name), short: name.length <= SHORT_NAME_LENGTH + 1 || heads.includes(name) }))
  const seen = new Map<string, 'form' | 'country' | null>()
  for (const match of value.matchAll(/\p{L}+/gu)) {
    const raw = match[0]
    if (raw.length < MIN_WORD_LENGTH) continue
    let named = seen.get(raw)
    if (named === undefined) {
      const word = foldWord(raw)
      const capital = /^\p{Lu}/u.test(raw)
      let stems: string[] | null = null
      named = forms.some((form) => (capital || !form.short) && (formOfStems(word, form.stems) || formOfStems(form.name, (stems ??= formStems(word)))))
        ? 'form'
        : countries.some((name) => startsWithName(word, name, MAX_ENDING_LENGTH))
          ? 'country'
          : null
      seen.set(raw, named)
    }
    if (!named) continue
    const at = match.index ?? 0
    // Страна с прилагательным перед ней — место, названное её именем (#3683): «в Саксонской Швейцарии» — не Швейцария.
    if (named === 'country' && namedAfterCountry(value, at, at + raw.length)) continue
    // Место, на которое только смотрят, — не место материала (#3369): «виды на Татры», «панорама Татр».
    if (!VIEW_BEFORE_RE.test(value.slice(Math.max(0, at - VIEW_WINDOW_CHARS), at))) return true
  }
  return false
}

/**
 * «N км от …» — расстояние от места, а не длина маршрута (#3416, п.2). `after` — текст сразу за предлогом
 * «от», «ад», «від», «od», «from». Место называет слово с заглавной буквы («от Минска») и слово со
 * строчной, если это не ориентир: «от минска», «od krakowa» — место; «от вокзала», «from the station» —
 * ориентир, и «20 км» там — длина маршрута. Незнакомое слово со строчной считается местом: ошибка в эту
 * сторону лишь не добавляет условие длины, обратная убирала бы подходящие карточки как «слишком длинные».
 */
export const namesPlaceAfterFrom = (after: string): boolean => {
  const first = /^\s*([\p{L}\p{N}][\p{L}\p{N}'’ʼ-]*)/u.exec(String(after ?? ''))?.[1]
  if (!first) return false
  return /^\p{Lu}/u.test(first) || !LANDMARK_RE.test(foldWord(first))
}
