/**
 * Слова вопроса и формы названий — нижний слой общего разбора места (#3416, #3431, #3464, #3683).
 *
 * Здесь то, что разбор знает о слове само по себе: слова фразы с признаками «заглавная буква», «после
 * предлога места», «откуда», «с кем» и соседями (`wordsOf`); закрытый список падежных окончаний и сверка
 * слова с названием (`stemsOf`, `startsWithName`, `sameNameForm`); прилагательное от названия
 * (`adjectiveStem`, `relates`); уточнение («Северной», `qualifierOf`). Что слово называет, решают два
 * читателя слоя: `questionPlace.ts` — место самого вопроса без карточек (часть света, «весь мир», место
 * отправления; идёт в браузер с экраном, #4262), `promptPlace.ts` — город, страну и составное название
 * против карточек и газеттира (только служба). Остальные потребители берут место через их экспорт. Это одна
 * реализация разбора, разложенная по слоям; страж `__tests__/api/aiAssist/placeParsingGuard.test.ts` не даёт
 * завести вторую и не даёт читать этот слой в обход этих двух модулей.
 *
 * Модуль без `@/`-импортов: службу грузит `node --experimental-strip-types`.
 */

import { type PlaceQualifier, QUALIFIER_FORMS } from './placeRegions.ts'

export const MIN_WORD_LENGTH = 3
/** Сколько букв окончания может отличаться: «Гродно» — «в Гродне», «Kraków» — «w Krakowie». */
export const MAX_ENDING_LENGTH = 3
/** В тексте статьи место стоит и прилагательным: «Несвижский замок», «Брестская крепость», «zamek krakowski». */
export const MAX_ADJECTIVE_ENDING_LENGTH = 6
/** Название не длиннее этого («Мир», «Лида», «Рига») совпадает с обычным словом: нужна заглавная буква. */
export const SHORT_NAME_LENGTH = 4

/**
 * Слова названия, которые местом не являются: «с. Вашково (Ушацький район)», «Vashkovo (Ushachy
 * District)». Строчные слова названия отбрасываются и без списка; здесь — те, что пишут с заглавной.
 * Записаны как после `normalize` («й» → «и», «ё» → «е», «ó» → «o»). Сюда же — общие слова городов и
 * природных мест каталога («Старый Орхей», «Нова-Слупя», «Кутна-Гора», «Blue Spring», «Lake
 * Svityaz», «Puszcza Nalibocka»): иначе «Старые замки Беларуси», «Новые квесты?», «Горы рядом» или
 * «Spring trips» оставляли в подсказке одну карточку этого места.
 */
export const GENERIC_NAME_WORDS = new Set([
  'раион', 'раен', 'область', 'вобласць', 'округ', 'краи', 'город', 'горад', 'село', 'деревня',
  'district', 'region', 'county', 'city', 'town', 'village', 'old', 'new',
  'rejon', 'powiat', 'gmina', 'miasto', 'wies', 'stare', 'nowe',
  'старыи', 'стары', 'старии', 'стара', 'новыи', 'новы', 'нова', 'нові', 'нови', 'нижнии', 'великии', 'вялікі',
  'stary', 'stara', 'nowa', 'nowy', 'novi', 'wielki', 'veliky', 'saint',
  'гора', 'гура', 'hora', 'gora', 'lake', 'spring', 'blue', 'forest', 'tract', 'bog', 'puszcza', 'uroczysko',
])

/**
 * Предлоги места на RU/BE/UK/PL/EN — как после `normalize` ниже («ў» → «у»). Слово вопроса со
 * строчной буквы называет место только после предлога: «квесты в гродно» — да, «приезжаем глубокой
 * ночью» — нет, хотя Глубокое есть в каталоге (то же «берёзой» — Берёза, «мосты» — Мосты).
 */
export const PLACE_PREPOSITIONS = new Set([
  'в', 'во', 'у', 'ув', 'из', 'із', 'з', 'зі', 'по', 'па', 'под', 'пад', 'під', 'до', 'да', 'около', 'возле', 'каля', 'біля',
  'от', 'ад', 'від', 'вокруг', 'вакол', 'навколо', 'к', 'ко', 'на', 'про', 'пра',
  'w', 'we', 'do', 'z', 'ze', 'od', 'po', 'pod', 'koło', 'obok', 'na', 'przez', 'wokoł',
  'in', 'to', 'from', 'near', 'around', 'at', 'of', 'about', 'through', 'via',
])

/**
 * Предлоги «откуда» (#3277): «из Минска в Заславль», «з Мінска да Нясвіжа», «z Krakowa do Zakopanego»,
 * «from Minsk to Brest». Место вопроса — куда едут: город отправления назван, но спрашивают не о нём,
 * а его карточек в каталоге обычно больше («из Минска в Заславль» отдавал восемь квестов Минска).
 * «З», «z» — ещё и «с кем» («з дзецьмі», «z psem»): местом отправления слово становится, только когда
 * оно называет известное место каталога. Записаны как после `normalize`.
 */
export const ORIGIN_PREPOSITIONS = new Set(['из', 'із', 'з', 'зі', 'от', 'ад', 'від', 'z', 'ze', 'od', 'from'])

/**
 * Предлоги «с кем» (#3416, п.6): «в поход с Викторией», «з Лідай», «z Wiktorią», «with Jordan» — имя
 * человека совпадает с местом каталога (Лида) и газеттира маршрутов мира (штат Виктория, Иордания,
 * Каролина). Слово после такого предлога в творительном падеже — спутник, а не место; родительный после
 * тех же «с», «з», «z» — место отправления («с Корсики», «з Мінска», «z Krakowa») и местом остаётся.
 * Записаны как после `normalize`.
 */
const COMPANION_PREPOSITIONS = new Set(['с', 'со', 'з', 'із', 'зі', 'z', 'ze', 'with'])
/**
 * Окончания творительного падежа, как после `normalize` («й» → «и»): «Викторией», «Лідай», «Вікторією»,
 * «Иорданом», «Jordanem». Родительный падеж места отправления так не кончается: «с Корсики», «з Расіі».
 */
const INSTRUMENTAL_CYRILLIC_RE = /(?:[оеая]и|[оеая]ю|єю|[оеа]м|[ыиі]м|[ая]ми|[ая]мі)$/u
const INSTRUMENTAL_LATIN_RE = /(?:em|im|ym|ami)$/u

/**
 * Числительные местом не бывают (#3345, lv23): «километров на сорок-пятьдесят» и «квест на сорок минут»
 * после предлога совпадали с городом Сороки, «на сто» — со Столбцами по первым буквам не совпадёт, но
 * правило одно на все: слово-числительное в любом падеже место не называет. Записаны как после `normalize`
 * (без диакритики, «й» → «и»), на RU/BE/UK/PL/EN.
 */
export const NUMERAL_RE = new RegExp(
  `^(?:${[
    'од(?:ин|на|но|ни|ного|ну|нои|ному|ним)', 'дв(?:а|е|ух|ум|умя|ое|оих)', 'тр(?:и|ех|ем|емя|ое)', 'четыр(?:е|ех|ем|ьмя)', 'пят(?:ь|и|ью|еро)', 'шест(?:ь|и|ью|еро)', 'сем(?:ь|и|ью|еро)',
    'восемь|восьми|восьмью', 'девят(?:ь|и|ью)', 'десят(?:ь|и|ью)', '(?:один|две|три|четыр|пят|шест|сем|восем|девят)надцат(?:ь|и|ью)', 'двадцат(?:ь|и|ью)', 'тридцат(?:ь|и|ью)',
    'сорок|сорока', 'пят(?:ь|и)десят(?:и|ью)?', 'шест(?:ь|и)десят(?:и|ью)?', 'сем(?:ь|и)десят(?:и|ью)?', 'восем(?:ь|и)десят(?:и|ью)?', 'девяност(?:о|а)', 'сто|ста|сотн(?:я|и|ю)', 'двести|триста', 'тысяч(?:а|и|у|е)?', 'полтор(?:а|ы)|полутора',
    'адзін|адна|адну|дзве|дзвюх|тры|трох|чатыр(?:ы|ох)|пяц(?:ь|і)|шэсць|шасці|сем|сямі|восем|васьмі|дзевяц(?:ь|і)|дзесяц(?:ь|і)|дваццац(?:ь|і)|трыццац(?:ь|і)|пяцьдзесят|паутар(?:ы|а)',
    'одна|одну|дві|двох|трьох|чотир(?:и|ьох)|п.?ят(?:ь|и)|шіст(?:ь)?|шести|сім|семи|вісім|восьми|дев.?ят(?:ь|и)|двадцят(?:ь|и)|тридцят(?:ь|и)|п.?ятдесят|півтор(?:а|и)',
    'jed(?:en|na|no|nego|nej|ną)', 'dw(?:a|ie|och|oma)', 'trzy|trzech', 'czter(?:y|ech)', 'piec|pieciu', 'szesc|szesciu', 'siedem|siedmiu', 'osiem|osmiu', 'dziewiec|dziewieciu', 'dziesiec|dziesieciu',
    'dwadziescia|trzydziesci|czterdziesci|piecdziesiat|sto|tysiac(?:e|y)?|po[łl]tor(?:a|ej)',
    'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|sixty|hundred|thousand',
  ].join('|')})$`,
  'u',
)

/**
 * Названия каталога, которые совпадают с обычным словом: «на мост» — не Мосты, «под берёзой» — не Берёза,
 * «в глубоком озере» — не Глубокое, «на ветке» — не Ветка, «у червні» / «у чэрвені» (в июне) — не Червень.
 * Местом такое название становится только словом с заглавной буквы не в начале фразы. Записаны как после
 * `normalize`.
 */
const COMMON_WORD_NAMES = new Set(['мосты', 'масты', 'mosty', 'береза', 'бяроза', 'глубокое', 'глыбокае', 'горки', 'горкі', 'ветка', 'круглое', 'круглае', 'высокое', 'высокае', 'столбцы', 'стоубцы', 'червень', 'чэрвень'])

export type Word = {
  text: string
  capital: boolean
  afterPreposition: boolean
  /**
   * Признак «после предлога» дошёл до слова через прилагательное со строчной («в саксонской швейцарии», «в
   * красивой швейцарии», #4205). Местом такое слово называет только закрытый список (страна, часть света) или
   * составное название карточки: «по живописным местам» — не город Место.
   */
  afterAdjective: boolean
  origin: boolean
  /** Слово стоит после предлога «с кем» (`COMPANION_PREPOSITIONS`); спутник ли оно, решает падеж — `isCompanion`. */
  companion: string | null
  /** Первое слово фразы: заглавная буква там — правило письма, а не признак названия. */
  initial: boolean
  /** Слово сразу за открывающей кавычкой — начало названия в кавычках: «квест „Тайная Польша“» (#4205). */
  quoted: boolean
  /** Слово вплотную перед этим — между ними только пробел (`gap: 'space'`) или дефис («Алма-Ата», `gap: 'hyphen'`). */
  before: Word | null
  gap: 'space' | 'hyphen' | null
  /** Слово вплотную за этим через пробел: польский порядок «Szwajcaria Saksońska». */
  after: Word | null
}

// NFD снимает диакритику («Kraków» → «krakow», «ё» → «е»): город в вопросе и в каталоге пишут по-разному.
export const normalize = (value: unknown): string =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')

export const foldName = (value: string): string => normalize(value).toLowerCase().replace(/\s+/g, ' ').trim()

/**
 * Какое уточнение называет слово («Северной», «Dolna», «Lower»); `null` — слово не уточнение. Одно правило
 * для стороны части света («в Северной Европе», `namedRegion`) и для уточнённого названия места («в Нижней
 * Саксонии» — не Саксония, `worldTrails.ts`).
 */
export const qualifierOf = (word: string): PlaceQualifier | null => {
  const folded = foldName(word)
  return QUALIFIER_FORMS.find(([, pattern]) => pattern.test(folded))?.[0] ?? null
}

/** Открывающая кавычка вплотную перед словом: «„Тайная», «"Secret». Закрывающая стоит перед пробелом. */
export const OPENING_QUOTE_RE = /[«„“"]$/u

export const wordsOf = (value: unknown): Word[] => {
  const words: Word[] = []
  let afterPreposition = false
  let afterAdjective = false
  let origin = false
  let companion: string | null = null
  // Фразы делятся знаком конца предложения и переводом строки; слова — всем, что не буква и не цифра.
  // Точка после одной буквы — сокращение («в г. Минске», «с. Вашково»), фразу она не делит.
  for (const sentence of normalize(value).split(/(?<=[\p{L}\p{N}]{2}|[)»"”])[.!?…]+\s+|[!?…]+\s+|\n+/u)) {
    let initial = true
    let previous: Word | null = null
    // Слова и разделители идут через один: по разделителю видно, стоят ли два слова вплотную (#3683).
    const parts = sentence.split(/([^\p{L}\p{N}]+)/u)
    for (let at = 0; at < parts.length; at += 2) {
      const raw = parts[at]
      if (!raw) continue
      const text = raw.toLowerCase()
      // Английский артикль — не слово (#4206): «in the Pamirs», «from the Alps» — название стоит после того же
      // предлога, а заглавная буква за артиклем — уже признак названия, а не начала фразы.
      if (text === 'the') {
        initial = false
        continue
      }
      let word: Word | null = null
      if (raw.length >= MIN_WORD_LENGTH && !NUMERAL_RE.test(text)) {
        const separator = at >= 2 ? parts[at - 1] : ''
        const gap: Word['gap'] = !previous ? null : /^\s+$/u.test(separator) ? 'space' : separator === '-' ? 'hyphen' : null
        word = { text, capital: /^\p{Lu}/u.test(raw), afterPreposition, afterAdjective, origin, companion, initial, quoted: OPENING_QUOTE_RE.test(separator), before: gap ? previous : null, gap, after: null }
        if (gap === 'space' && previous) previous.after = word
        words.push(word)
      }
      previous = word
      initial = false
      // Уточнение между предлогом и названием («в нижней саксонии», «из северной италии», «в новой зеландии»)
      // предлог не отменяет: название за ним стоит после того же предлога (#3464). То же прилагательное со
      // строчной («в саксонской швейцарии», «в красивой швейцарии», #4205); слово с заглавной — само название.
      const adjective: boolean = afterPreposition && qualifierOf(text) === null && word !== null && !word.capital && adjectiveStem(text) !== null
      const qualifies: boolean = afterPreposition && (adjective || qualifierOf(text) !== null)
      afterAdjective = qualifies && (afterAdjective || adjective)
      afterPreposition = qualifies || PLACE_PREPOSITIONS.has(text)
      origin = qualifies ? origin : ORIGIN_PREPOSITIONS.has(text)
      companion = COMPANION_PREPOSITIONS.has(text) ? text : null
    }
    // Предлог в конце фразы к следующей не относится.
    afterPreposition = false
    afterAdjective = false
    origin = false
    companion = null
  }
  return words
}

/**
 * Автор вопроса заглавными буквами названий не выделяет: ни одного слова с заглавной, кроме первых слов
 * фраз («пеший маршрут в шотландии», «Куда съездить в польше?»). Регистр тогда ничего не говорит, и место
 * узнаётся по предлогу даже там, где обычно нужна заглавная буква (поиск по всему каталогу и газеттиру).
 */
export const isCaseless = (words: readonly Word[]): boolean => !words.some((word) => word.capital && !word.initial)

/** Польский местный падеж названия на «-a»: последняя согласная чередуется («Praga — w Pradze», «Malta — na Malcie»). */
const SOFTENED_ENDINGS: Readonly<Record<string, string>> = { ka: 'ce', ga: 'dze', ta: 'cie', da: 'dzie', ra: 'rze', ła: 'le' }

/**
 * Беглая гласная: «Новогрудок» — «в Новогрудке», «Навагрудак» — «па Навагрудку», «Лунинец» — «в
 * Лунинце». У названия на «-ок / -ак / -ек / -ец» вторая основа — без этой гласной.
 */
const stemsOf = (name: string): string[] => {
  // То же по-польски (#4205): «Królewiec» — «w Królewcu», «Nowogródek» — «w Nowogródku», «Sosnowiec» — «z Sosnowca».
  const fleeting = /^(.{3,}?)(?:[оаеэ]|i?e)([кцkc])$/u.exec(name)
  if (fleeting) return [name, fleeting[1] + fleeting[2]]
  // Украинские чередования (#3369): «Відень — до Відня», «Львів — зі Львова», «Київ — з Києва» (после
  // `normalize` «ї» читается как «і»), «Тернопіль — до Тернополя».
  const softFleeting = /^(.{3,})ень$/u.exec(name)
  if (softFleeting) return [name, `${softFleeting[1]}н`]
  const closed = /^(.{2,})і(в|ль)$/u.exec(name)
  if (closed) return closed[2] === 'в' ? [name, `${closed[1]}ов`, `${closed[1]}ев`, `${closed[1]}єв`] : [name, `${closed[1]}ол`]
  // Польское чередование последней согласной в местном падеже (#3357, #4205): «Polska — w Polsce», «Korsyka —
  // na Korsyce», «Praga — w Pradze», «Ałma-Ata — w Ałma-Acie», «Kanada — w Kanadzie», «Andora — w Andorze»,
  // «Wisła — w Wiśle». Вторая основа — форма целиком; только у названий латиницей на «-a» («ł» после
  // `normalize` остаётся собой). Кириллицей чередование не выводится: «Мальта» совпала бы с «мальцы».
  const softened = /^(\p{Script=Latin}{2,})(ka|ga|ta|da|ra|ła)$/u.exec(name)
  if (softened) return [name, softened[1] + SOFTENED_ENDINGS[softened[2]]]
  return [name]
}

/** Слова названия места: с заглавной буквы и не служебные («болото Ельня (Миорский район)» → «ельня», «миорский»). */
export const namesOf = (values: ReadonlyArray<string | null | undefined> | undefined): string[] => {
  const names = new Set<string>()
  for (const value of values ?? []) {
    for (const word of wordsOf(value)) {
      if (word.capital && !GENERIC_NAME_WORDS.has(word.text) && qualifierOf(word.text) !== 'new') names.add(word.text)
    }
  }
  return [...names]
}

const sharedPrefix = (a: string, b: string): number => {
  let length = 0
  while (length < a.length && length < b.length && a[length] === b[length]) length += 1
  return length
}

/**
 * Падежные окончания названия на пяти языках — как после `normalize` («й» → «и», «ў» → «у», «ą» → «a»).
 * Список закрытый (#3357, приёмка на полном индексе): раньше окончанием считались любые три буквы после
 * общего начала, и «в Нарнии» читалось как «Нара» + «нии», «в Альпах» — как «Альб» + «пах» (Швабский Альб,
 * Альберта, Альфёльд в ответе об Альпах). Последние три записи — формы названий-прилагательных
 * («Глубокое — в Глубоком», «Zakopane — z Zakopanego»).
 */
const CASE_ENDINGS: readonly string[] = [
  ...'а|я|у|ю|е|и|і|ы|о|ои|еи|аи|яи|ою|ею|єю|аю|яю|ом|ем|ам|ям|ах|ях|ами|ями|амі|ямі|ов|ев|ау|яу|оу|еу|ів|ью'.split('|'),
  // Латиница: польские падежи, в том числе мягкая основа («Poznań — do Poznania»), и английское
  // множественное число названия («Tatra — the Tatras»).
  ...'a|u|e|y|i|o|ie|iu|ia|ii|em|iem|im|ym|om|ach|ami|ow|owi|ej|s'.split('|'),
]
/** Формы названий-прилагательных: «Глубокое — в Глубоком», «Zakopane — z Zakopanego». */
const ADJECTIVE_CASE_ENDINGS: readonly string[] = 'м|го|га|му|m|go|ego|mu|emu'.split('|')
const CASE_ENDING_RE = new RegExp(`^(?:${[...CASE_ENDINGS, ...ADJECTIVE_CASE_ENDINGS].join('|')})?$`, 'u')
/** Последняя буква названия, которую падежное окончание заменяет: гласная, «ь» и «й» (после `normalize` — «и»). */
const REPLACED_LAST_RE = /[аеиоуыэюяіїєьaeiouy]$/u
/**
 * Чередование последней согласной названия: «Брэст — у Брэсце», «Budapeszt — w Budapeszcie», «Egipt — w
 * Egipcie». Другой замены последней согласной у падежной формы нет.
 */
const CONSONANT_SHIFT_RE = /^(?:це|зе|cie|sie|zie|rze|ce|dze)$/u
/** Белорусское «ў — в»: «Кракаў — у Кракаве», «Магілёў — з Магілёва». */
const V_FOR_U_RE = /^в(?:а|е|у|ам|ом)$/u
/**
 * Окончания, которых у названия латиницей на «-a» нет: «po polsku» — «по-польски», а не Польша (её формы —
 * «Polski», «Polsce», «Polskę»); «-u», «-em», «-owi» — мужской и средний род.
 */
const NOT_FEMININE_LATIN_RE = /^(?:u|iu|em|iem|im|ym|ow|owi|go|ego|mu|emu|m)$/u
/**
 * То же у названия кириллицей на «-а / -я»: к целому названию окончание прилагательного не приставляется
 * («Азия» + «го» формой Азии не бывает).
 */
const NOT_FEMININE_CYRILLIC_RE = /^(?:м|го|га|му)$/u
/**
 * К целому названию на «-а / -я» окончание мужского рода и прилагательного не приставляется (#3464): «в
 * Asiago» — город в Италии, а не «Asia» + «go»; до правки вопрос о нём получал маршруты Азии.
 */
const notFeminineTail = (stem: string, rest: string): boolean =>
  (stem.endsWith('a') && NOT_FEMININE_LATIN_RE.test(rest)) || (/[ая]$/u.test(stem) && NOT_FEMININE_CYRILLIC_RE.test(rest))
/** Прилагательное и название края от названия: «Несвижский», «Гродненская», «Навагрудскі», «Гродненщина», «krakowskiego». */
const ADJECTIVE_ENDING_RE = /^(?:[а-яіїє]{0,2}(?:с|сь|ц|ць|з|зь)к[а-яіїє]{1,3}|[а-яіїє]{0,2}(?:щ|шч)[иы]н[а-яіїє]{1,2}|[a-zł]{0,2}[sc]k[a-zł]{1,4})$/u

const SHIFTED_FORMS: Readonly<Record<string, readonly string[]>> = { та: ['це'], ка: ['цы', 'ці'], га: ['зе', 'зі'] }

/**
 * Слово — форма названия: падежная либо (когда `maxEnding` допускает длинное окончание) прилагательное.
 * От основы совпадает всё или всё, кроме последней буквы («Лида» — «в Лиду»); остаток слова обязан быть
 * окончанием из списка, а не любыми буквами.
 */
export const startsWithName = (word: string, name: string, maxEnding: number): boolean =>
  stemsOf(name).some((stem) => {
    const shared = sharedPrefix(word, stem)
    // Белорусское и украинское чередование в местном падеже — только сама форма (#4205): «Ялта — у Ялце»,
    // «Афрыка — у Афрыцы», «Африка — в Африці», «Прага — у Празе, у Празі». «Мальцы» — не Мальта.
    if (shared === stem.length - 2 && shared >= 2 && SHIFTED_FORMS[stem.slice(-2)]?.some((tail) => word === stem.slice(0, -2) + tail)) return true
    if (shared < Math.max(MIN_WORD_LENGTH, stem.length - 1) || word.length - shared > maxEnding) return false
    // У названия на «-а» падежной формы на «-о» нет: «Лидо» (ресторан в статье о Риге) — не Лида (#3369).
    if (shared === stem.length - 1 && /[аa]$/u.test(stem) && word.length === stem.length && /[оo]$/u.test(word)) return false
    const rest = word.slice(shared)
    if (maxEnding > MAX_ENDING_LENGTH && ADJECTIVE_ENDING_RE.test(rest)) return true
    // «Cypr — na Cyprze», «Kaliningrad — w Kaliningradzie»: польские «r — rz», «d — dzi» перед окончанием.
    if (shared === stem.length) return !notFeminineTail(stem, rest) && (CASE_ENDING_RE.test(rest) || (rest === 'ze' && stem.endsWith('r')) || (rest === 'zie' && stem.endsWith('d')))
    // Последняя буква названия заменена: гласную заменяет окончание, согласную — только чередование.
    if (!REPLACED_LAST_RE.test(stem)) return CONSONANT_SHIFT_RE.test(rest)
    if (stem.endsWith('a') && NOT_FEMININE_LATIN_RE.test(rest)) return false
    // «Ліда — у Лідзе»: белорусское «д — дз» перед окончанием.
    return CASE_ENDING_RE.test(rest) || rest === 'зе' || (stem.endsWith('у') && V_FOR_U_RE.test(rest))
  })

/** Слово — падежная форма названия («tatras» — «tatra», «францыі» — «францыя»); оба — как после `foldWord`. */
export const isPlaceForm = (word: string, name: string): boolean => startsWithName(word, name, MAX_ENDING_LENGTH)

/**
 * Основы падежной формы: само слово и слово без окончания из закрытого списка («татрах» → «татр», «szkocji» →
 * «szkocj», «гданьске» → «гданьск»). От них форма названия считается тем же `startsWithName`, что и от
 * названия в именительном падеже.
 */
export const formStems = (form: string): string[] => {
  const stems = new Set([form])
  for (const ending of CASE_ENDINGS) {
    if (form.length - ending.length >= MIN_WORD_LENGTH && form.endsWith(ending)) stems.add(form.slice(0, -ending.length))
  }
  return [...stems]
}

/**
 * Первая основа — само слово (`formStems`): у него последнюю гласную заменяет окончание, как у названия. Основа
 * без окончания на «-и / -і / -ы / -i / -y» («лидия» → «лиди») — не название: её последнюю букву другое
 * окончание не заменяет (слово без неё — форма: «Слуцкие» — «Слуцк»), иначе окончание снималось бы дважды и
 * «Лидия» читалась бы формой «Лиды» и «Лиде».
 * Названия на «-ия / -ia» сходятся и так: «шотландии» начинается с «шотланди». Основа на «-а» («Гданьская» →
 * «гданьска») заменяется, как у короткого прилагательного: «в Гданьске» — то же место.
 */
const STRIPPED_I_STEM_RE = /[иіыiy]$/u
export const formOfStems = (word: string, stems: readonly string[]): boolean =>
  stems.some((stem, at) => (at === 0 || !STRIPPED_I_STEM_RE.test(stem) || word.startsWith(stem) || word === stem.slice(0, -1)) && startsWithName(word, stem, MAX_ENDING_LENGTH))

/**
 * Два слова — падежные формы одного названия (#3464): «Szkocji» — «Szkocja», «в Татрах» — «Татры», «под
 * Минском» — «Минска», «w Budapeszcie» — «Budapesztu». Оба — как после `foldWord`. Разбор — тот же закрытый
 * список окончаний и чередований, что у места вопроса: одно слово обязано быть формой основы другого. Общего
 * начала для этого мало: «szkołę» («школу») — не «Szkocji», «Кубани» — не «Куба», «азимут» — не «Азии».
 * Прилагательное от названия формой не считается («szkocki», «львівський», «альпийский»), кроме короткого,
 * которое само читается падежной формой («Гданьская» — как «Гданьска»): для вопроса «есть ли об этом месте
 * хоть что-то» это упоминание того же места.
 */
export const sameNameForm = (a: string, b: string): boolean => formOfStems(b, formStems(a)) || formOfStems(a, formStems(b))

/**
 * Окончания прилагательного (#3683) — как после `normalize` («й» → «и», «ї» → «і», «ą» → «a»): «Саксонская —
 * Саксонской — Саксонскую», BE «Саксонскай», UK «Саксонської», PL «Saksońska — Saksońskiej». Список закрытый,
 * как у падежей названия. Окончание из одной буквы читается только после суффикса («-ск-», «-цк-», «-зк-»,
 * BE «-н-»): иначе прилагательным стало бы любое существительное на «-а». Латиницей — только польские
 * «-ski / -cki / -dzki»: у английского прилагательного окончаний нет.
 */
const ADJECTIVE_TAIL_RE =
  /(?:ыми|ими|ымі|імі|ого|его|ому|ему|ага|ога|яга|аму|яму|ьоі|ыи|ии|іи|ои|аи|яи|еи|ая|яя|ое|ее|ае|яе|ые|ие|ыя|ія|ую|юю|ым|им|ім|ых|их|іх|ом|ем|оі|ою|ею|(?<=[сцз]ь?к)[аеуіы]|(?<=н)[іы])$/u
const LATIN_ADJECTIVE_TAIL_RE = /(?<=[scz]k)(?:iego|iemu|iej|imi|ich|im|ie|i|a)$/u
export const isCyrillic = (word: string): boolean => /\p{Script=Cyrillic}/u.test(word)
/** Основа прилагательного — слово без окончания из списка; `null` — слово прилагательным не читается. */
export const adjectiveStem = (word: string): string | null => {
  const tail = (isCyrillic(word) ? ADJECTIVE_TAIL_RE : LATIN_ADJECTIVE_TAIL_RE).exec(word)
  return tail && tail.index >= MIN_WORD_LENGTH ? word.slice(0, tail.index) : null
}
/**
 * Слово относится к названию — оно же в другом падеже или прилагательное от него: «Саксонской» — «Саксонская»,
 * «Карловых» — «Карловы», «Навагрудскі» — «Новогрудок». Оба — как после `foldWord`.
 */
export const relates = (modifier: string, name: string): boolean => {
  if (modifier === name) return true
  const stem = adjectiveStem(modifier)
  if (stem && (adjectiveStem(name) === stem || (name.startsWith(stem) && CASE_ENDING_RE.test(name.slice(stem.length))))) return true
  // Прилагательное на «-ск-» от названия на «-ия / -ia» (#4205): «Саксонской» — «Саксония», «Saksońskiej» — «Saksonia».
  const base = stem && /^(.{4,})(?:ск|sk)$/u.exec(stem)?.[1]
  if (base && name.startsWith(base) && /^(?:[иіы]я|[ij]a)$/u.test(name.slice(base.length))) return true
  return startsWithName(modifier, name, MAX_ADJECTIVE_ENDING_LENGTH) || sameNameForm(modifier, name)
}

/**
 * Слово после предлога «с кем» — спутник: «with Victoria» всегда; после «с», «з», «z» — только в творительном
 * падеже. Польское «-ą» после `normalize` читается как «-a», поэтому творительным считается и слово, равное
 * названию на «-a» («z Wiktorią»): место отправления стояло бы в родительном («z Wiktorii», «z Krakowa»).
 */
const isCompanion = (word: Word, name: string): boolean => {
  if (!word.companion) return false
  if (word.companion === 'with') return true
  if (/\p{Script=Cyrillic}/u.test(word.text)) return INSTRUMENTAL_CYRILLIC_RE.test(word.text)
  return INSTRUMENTAL_LATIN_RE.test(word.text) || (word.text === name && name.endsWith('a'))
}

/**
 * Название — прилагательное во множественном числе (#4207): «Скалистые (горы)», BE «Скалістыя», UK «Скелясті»,
 * PL «Skaliste». Его косвенные падежи — «в Скалистых», «у Скалістых», «у Скелястих», «w Skalistych» — окончанием
 * существительного не читаются, и «в Скалистых горах» место не называло: слово «горы» общее, в газеттир идёт одно
 * прилагательное. Списки закрытые, как у падежей названия; основа обязана совпасть целиком.
 */
const PLURAL_NAME_TAIL_RE = /(?:ые|ие|ыя|ія|і|ie|e)$/u
const PLURAL_FORM_TAIL_RE = /(?:ыми|ими|ымі|імі|ых|их|іх|ым|им|ім|ymi|imi|ych|ich|ym|im)$/u
const MIN_PLURAL_STEM_LENGTH = 4
const isPluralNameForm = (word: string, name: string): boolean => {
  const tail = PLURAL_NAME_TAIL_RE.exec(name)
  const form = PLURAL_FORM_TAIL_RE.exec(word)
  return tail !== null && form !== null && tail.index >= MIN_PLURAL_STEM_LENGTH && tail.index === form.index && word.startsWith(name.slice(0, tail.index))
}

/**
 * Слово вопроса называет место: падежная форма названия с заглавной буквы или после предлога места.
 * «Гродненская» и «варшавские» (прилагательные со строчной) названием не считаются. `anyLength` — короткое
 * название после предлога читается и со строчной («в азии»): так сверяется только список частей света, где
 * омонимов обычных слов нет.
 */
export const asksAbout = (word: Word, name: string, anyLength = false): boolean => {
  // Название-прилагательное во множественном числе — только с заглавной буквы: «в высоких горах», «по высоким
  // горам» и «po skalistym terenie» со строчной — обычные слова, а не Высокие Татры и не Скалистые горы.
  const plural = isPluralNameForm(word.text, name)
  if (plural && word.capital && (!word.initial || word.afterPreposition)) return true
  if (!startsWithName(word.text, name, MAX_ENDING_LENGTH) || isCompanion(word, name)) return false
  const common = COMMON_WORD_NAMES.has(name) || plural
  // Строчная буква после предлога места («квесты в гродно»); название-омоним обычного слова так не читается.
  if (word.afterPreposition && !common && (anyLength || name.length > SHORT_NAME_LENGTH)) return true
  if (!word.capital) return false
  // Заглавная в начале фразы — правило письма (#3369): «Глубокой ночью приезжаем…» — не Глубокое, «Most
  // interesting quests» — не Мосты. Первым словом место называет только само название («Гродно за день?»)
  // или слово после предлога; название-омоним в начале фразы местом не считается вовсе.
  if (!word.initial || word.afterPreposition) return true
  return !common && word.text === name
}

/** Слово текста статьи называет место — в том числе прилагательным; короткое название — только с заглавной. */
export const mentions = (word: Word, name: string): boolean =>
  startsWithName(word.text, name, MAX_ADJECTIVE_ENDING_LENGTH) && (word.capital || name.length > SHORT_NAME_LENGTH)
