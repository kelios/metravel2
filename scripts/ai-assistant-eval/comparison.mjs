/**
 * Вердикт сравнения (#4208, lv37). На «Which is shorter, the Lisbon quest or the Porto one?» модель отвечала
 * «The Lisbon quest is shorter than the Porto one. The Lisbon route takes about 170 minutes, while the Porto
 * route is approximately 150 minutes long» — оба числа верны для своих карточек, поэтому проверка чисел
 * (`invented_number`) хода не красила, а превосходной степени («самый короткий») в вопросе нет. Ход проходил
 * с неверным ответом на сам вопрос (приёмка 13.12.2026, повтор 1 из 3).
 *
 * Проверка читает фразу со словом сравнения в сыром ответе: о какой карточке она сказана (ближайшее к слову
 * упоминание слева, иначе первое справа) и с какой сравнивается (названные в той же фразе, иначе в ответе).
 * Утверждение сверяется с длительностью квестов подсказки. Карточка узнаётся по своему городу — тем же общим
 * разбором места, что у службы (`mentionsAnyPlace`: «Лиссабону» и «в Лиссабоне» — одно место), — когда город
 * у неё среди квестов подсказки свой, и по названию целиком, как оно стоит в ссылке. Не узнано, о чём фраза,
 * либо слово стоит под отрицанием («не короче») или между двумя карточками через границу оборота («Lisbon takes
 * 170 minutes, so the shorter one is Porto») — проверка молчит: она ловит неверное утверждение, а не
 * отсутствие верного.
 */
import { sentencesOf } from '../ai-assist/answerGuardRules.ts'
import { mentionsAnyPlace } from '../../api/aiAssist/promptPlace.ts'

const SHORTER = ['короче', 'покороче', 'быстрее', 'карацей\\p{L}*', 'хутчэй\\p{L}*', 'коротш\\p{L}*', 'швидш\\p{L}*', 'kr[óo]tsz\\p{L}*', 'kr[óo]cej', 'szybsz\\p{L}*', 'szybciej', 'shorter', 'quicker', 'faster']
const LONGER = ['длиннее', 'дольше', 'даўжэй\\p{L}*', 'довш\\p{L}*', 'd[łl]u[żz]sz\\p{L}*', 'd[łl]u[żz]ej', 'longer']
const COMPARATIVE_RE = new RegExp(`(?<![\\p{L}\\p{N}])(?:(${SHORTER.join('|')})|(${LONGER.join('|')}))(?![\\p{L}\\p{N}])`, 'iu')
/** «Не короче», «is not much shorter», «nie jest krótszy» — утверждение обратное либо уклончивое. */
const NEGATED_RE = /(?<![\p{L}])(?:не|ня|nie|not|no|isn['’]t|aren['’]t|wasn['’]t)\s+(?:\p{L}+\s+)?$/iu
const THAN_FIRST_RE = /^\s*(?:than|чем|чым|ніж|ni[żz]|od)(?![\p{L}])/iu
/** Город квеста — из строки фактов карточки (`questFactsLine`): «Городской квест по городу Lisbon (Португалия)». */
const CITY_RE = /по\s+городу\s+([^()]+?)\s+\(/u
/** «The shorter of the two», «короче из них» — о какой карточке речь, порядок слов не говорит. */
const OF_THESE_RE = /^\s*(?:(?:one|quest|квест)\s+)?(?:of|из|з|ze?)(?![\p{L}])/iu
/** Граница оборота между карточкой и словом сравнения либо «the shorter one»: подлежащим может быть карточка справа. */
const DETACHED_RE = /[,;:—–]|(?<![\p{L}])the\s+$/iu
const LINK_RE = /\[([^\]]*)\]\([^)\s]*\)/gu
const WORD_RE = /[\p{L}\p{N}]+(?:[-'’][\p{L}\p{N}]+)*/gu

const fold = (text) => String(text ?? '').toLowerCase().replace(/ё/g, 'е')

/**
 * Места упоминаний карточек во фразе. Город — по словам фразы и парам соседних слов («Нови Сад») общим
 * разбором места; квесты одного города городом не различить — их узнаёт только название целиком.
 */
const mentionsIn = (options, sentence) => {
  const text = fold(sentence)
  const words = [...sentence.matchAll(WORD_RE)].map((match) => ({ text: match[0], at: match.index }))
  const spans = words.flatMap((word, index) => (words[index + 1] ? [word, { text: `${word.text} ${words[index + 1].text}`, at: word.at }] : [word]))
  return options.map((option) => {
    const title = fold(option.card.title)
    const at = []
    for (let from = text.indexOf(title); title && from >= 0; from = text.indexOf(title, from + title.length)) at.push(from)
    if (option.city) for (const span of spans) if (mentionsAnyPlace([option.city], span.text)) at.push(span.at)
    return { option, at }
  })
}

/** Текст между упоминанием карточки и словом сравнения; знаки внутри её собственного названия — не граница оборота. */
const betweenOf = (options, sentence, from, to) => {
  const text = fold(sentence)
  const ends = options.map((option) => fold(option.card.title)).map((title) => [text.lastIndexOf(title, from), title.length]).filter(([at, length]) => at >= 0 && at + length > from).map(([at, length]) => at + length)
  return sentence.slice(Math.min(Math.max(from, ...ends), to), to)
}

/**
 * Неверное утверждение сравнения в сыром ответе либо `null`. `valueOf` читает сравниваемый факт из фрагмента
 * карточки — длительность квеста в минутах; вопрос без слова сравнения и подсказка, где факт известен меньше
 * чем у двух квестов, проверку не включают. Равные значения утверждения не опровергают.
 */
export const findWrongComparison = (question, raw, cards, valueOf) => {
  if (!COMPARATIVE_RE.test(String(question ?? ''))) return null
  const quests = (cards ?? []).filter((card) => card.type === 'quest').map((card) => ({ card, value: valueOf(String(card.snippet ?? '')), city: CITY_RE.exec(String(card.snippet ?? ''))?.[1] ?? '' })).filter((option) => Number.isFinite(option.value))
  if (quests.length < 2) return null
  const shared = (city) => quests.filter((other) => fold(other.city) === fold(city)).length > 1
  const options = quests.map((option) => (shared(option.city) ? { ...option, city: '' } : option))
  // Ссылка читается подписью: адрес несёт двоеточие и слаг города.
  const answer = String(raw ?? '').replace(LINK_RE, '$1')
  const named = mentionsIn(options, answer).filter((mention) => mention.at.length).map((mention) => mention.option)
  // Границу фразы `sentencesOf` узнаёт по заглавной букве — фразы режутся до приведения регистра.
  for (const sentence of answer.split('\n').flatMap((line) => sentencesOf(line))) {
    const match = COMPARATIVE_RE.exec(sentence)
    // Повторённый вопрос («Which is shorter, the Lisbon quest or the Porto one?») — не утверждение.
    if (!match || /\?\s*$/u.test(sentence) || NEGATED_RE.test(sentence.slice(0, match.index))) continue
    const after = match.index + match[0].length
    if (OF_THESE_RE.test(sentence.slice(after))) continue
    const mentions = mentionsIn(options, sentence).filter((mention) => mention.at.length)
    const before = mentions.map((mention) => ({ ...mention, last: Math.max(...mention.at.filter((at) => at < match.index), -1) })).filter((mention) => mention.last >= 0).sort((a, b) => b.last - a.last)[0]
    const first = THAN_FIRST_RE.test(sentence.slice(after)) ? undefined : mentions.map((mention) => ({ ...mention, first: Math.min(...mention.at.filter((at) => at >= after)) })).filter((mention) => Number.isFinite(mention.first)).sort((a, b) => a.first - b.first)[0]
    if (before && first && DETACHED_RE.test(betweenOf(options, sentence, before.last, match.index))) continue
    const subject = (before ?? first)?.option
    if (!subject) continue
    const inSentence = mentions.map((mention) => mention.option).filter((option) => option !== subject)
    const elsewhere = named.filter((option) => option !== subject)
    // Сравнивают с названным в той же фразе, иначе — в ответе; при двух квестах подсказки второй ясен и без названия.
    const others = inSentence.length ? inSentence : elsewhere.length ? elsewhere : options.length === 2 ? options.filter((option) => option !== subject) : []
    const order = match[1] ? 'asc' : 'desc'
    const beaten = others.find((other) => (order === 'asc' ? subject.value > other.value : subject.value < other.value))
    if (beaten) return { named: subject.card, value: subject.value, other: beaten.card, otherValue: beaten.value, order, sentence: sentence.trim() }
  }
  return null
}
