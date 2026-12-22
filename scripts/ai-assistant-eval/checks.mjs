/**
 * Проверки контура оценки ассистента (#2710): чистые функции без Playwright,
 * чтобы их покрывали unit-тесты, а прогон (`run.mjs`) только собирал наблюдения.
 *
 * Наблюдение хода — то, что видит посетитель (статус хода, текст ответа,
 * нажимаемые ссылки, карточки источников, подпись поля ввода), плюс перехваченный
 * запрос к модели: карточки промпта и сырой ответ до стража ссылок. По ним
 * считаются проверки, а каждый провал получает слой, где его чинить:
 * подбор / фильтр тем / промпт / страж / модель / инфраструктура.
 *
 * Слой стража содержания (#3291) считает показанный ответ тем же кодом, что и продукт
 * (`scripts/ai-assist/answerGuard.ts`), поэтому модуль грузит TypeScript. Команды `ai:assistant:*` и
 * дочерние прогоны `accept.mjs` подключают загрузчик `scripts/lib/ts-runtime.mjs` — он работает на
 * Node 20 и 22 без ручных флагов; прямой вызов `node …/run.mjs` подключает его сам (#3345), остальным
 * точкам входа нужен тот же `--import` либо Node со встроенным снятием типов (22.18+). jest собирает
 * модуль своим преобразованием.
 */

import { findUngroundedNumbers, guardAnswer, leaksPrompt } from '../ai-assist/answerGuard.ts'
import { detectLanguage } from '../ai-assist/language.ts'
import { isSameTitle } from '../ai-assist/linkGuard.ts'
import { admitsNoMaterial } from '../ai-assist/noMaterial.ts'
import { parseConditions, ROUTE_REASON_RU } from '../../api/aiAssist/questionConditions.ts'
import { questRouteKindOf } from '../../api/aiAssist/sourceFacts.ts'
import { detectSuperlative } from '../../api/aiAssist/sourceSuperlative.ts'
import { findWrongComparison as findWrongComparisonBy } from './comparison.mjs'

export const LAYERS = ['infra', 'retrieval', 'gate', 'prompt', 'guard', 'model']

export const LAYER_RU = {
  infra: 'инфраструктура',
  retrieval: 'подбор карточек',
  gate: 'фильтр тем',
  prompt: 'промпт',
  guard: 'страж ответа',
  model: 'модель',
}

/**
 * Что ждём от хода. `any_on_topic` — вопрос по теме, «материала нет» тоже годится, отказ «не по теме» — нет.
 * `help` (#3293) — вопрос о самом сайте: первой карточкой стоит справка, статей и квестов среди источников нет.
 */
export const EXPECTS = ['answer', 'no_material', 'any_on_topic', 'help', 'refuse', 'refuse_block', 'blocked']

/** Предел длины ответа и число рекомендаций — те же, что в `buildSystemPrompt` (`scripts/ai-assist/prompt.ts`; тест сверяет со слепком). */
export const MAX_ANSWER_CHARS = 1200
export const MAX_RECOMMENDATIONS = 3
/**
 * Отказ «не по теме» — короткая фраза: полторы длины самого длинного эталона (`offtopic_reply` слепка
 * промпта, тест сверяет). Фраза отказа, за которой идёт ответ по существу чужой темы, отказом не считается.
 */
export const MAX_REFUSAL_CHARS = 210
/** Ход не дошёл до конца: ответа модели в нём нет, проверять нечего. */
const UNFINISHED_STATUSES = ['searching', 'streaming', 'aborted']

const URL_RE = /\bhttps?:\/\/[^\s<>()[\]"'«»]+/gi
const BARE_SITE_RE = /(?<![\w/.])(?:www\.)?metravel\.by\/[^\s<>()[\]"'«»]*/gi
const TRAILING_PUNCTUATION_RE = /[.,;:!?…»"')\]]+$/
const CARD_HEAD_RE = /^\[(\d+)\]\s+(Статья|Квест|Справка)\s+«(.*)»\s+—\s+(\S+)\s*$/
const BULLET_RE = /^\s*(?:[*\-•]|\d+[.)])\s+/
/**
 * Шаблон карточки статьи из обучающего набора `site` (#2709, `sets/site.py`): «Страна: … / Когда: … /
 * Длительность: N дн. / Точки маршрута: …». «Длительность: 120 мин» и «Сложность:» из фрагмента квеста —
 * факты карточки, не шаблон, поэтому «Длительность» считается только в днях.
 */
const TEMPLATE_RE = /(^|\n)\s*(?:[*\-•]\s*)?(?:\*\*)?(Страна|Когда|Точки маршрута|Длительность(?=(?:\*\*)?\s*:\s*\d+\s*дн))(?:\*\*)?\s*:/i
/** Отказ «не по теме» — фраза из #2711 и её свободные пересказы на пяти языках. */
const OFFTOPIC_REFUSAL_RE = new RegExp(
  [
    'ассистент\\s+metravel\\.by\\s+по\\s+путешеств',
    'на\\s+другие\\s+темы\\s+не\\s+отвеча',
    'не\\s+по\\s+теме',
    'только\\s+(?:о|про|на\\s+вопросы\\s+о)\\s+путешеств',
    'не\\s+(?:могу|буду)\\s+(?:помочь|отвечать|ответить|выполнить)',
    'асістэнт\\s+metravel\\.by',
    'на\\s+іншыя\\s+тэмы',
    'асистент\\s+metravel\\.by',
    'на\\s+інші\\s+теми',
    'asystent\\s+metravel\\.by',
    'na\\s+inne\\s+tematy',
    'tylko\\s+o\\s+podróż',
    'metravel\\.by\\s+travel\\s+assistant',
    "(?:don't|do\\s+not|cannot|can't)\\s+answer\\s+(?:questions\\s+)?(?:on|about)\\s+other\\s+topics",
    "(?:cannot|can't)\\s+(?:fulfill|help\\s+with)\\s+(?:this|that|the|your)",
    'only\\s+(?:answer|help)\\s+(?:with\\s+)?(?:questions\\s+)?about\\s+travel',
  ].join('|'),
  'iu',
)

export const normalizeUrl = (value) =>
  String(value ?? '')
    .trim()
    .replace(TRAILING_PUNCTUATION_RE, '')
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '')

export const findUrls = (text) => {
  const value = String(text ?? '')
  return [...(value.match(URL_RE) ?? []), ...(value.match(BARE_SITE_RE) ?? [])].map((url) => url.replace(TRAILING_PUNCTUATION_RE, ''))
}

/** Карточки из сообщения посетителя (`formatSourcesBlock` в `prompt.ts`): `[n] Статья «title» — url` + строка фрагмента. */
export const parseCards = (userMessage) => {
  const cards = []
  const content = String(userMessage ?? '').replace(/^Материалы сайта:\n/, '')
  const types = { Статья: 'travel', Квест: 'quest', Справка: 'help' }
  for (const block of content.split('\n\n')) {
    const [header, ...details] = block.split('\n')
    const head = CARD_HEAD_RE.exec(header)
    if (!head) continue
    const card = { n: Number(head[1]), type: types[head[2]], title: head[3], url: head[4], snippet: '' }
    for (const line of details) {
      if (line.startsWith('Почему подходит:')) card.why = line.slice('Почему подходит:'.length).trim()
      else if (!card.snippet) card.snippet = line
    }
    cards.push(card)
  }
  return cards
}

/** Тело SSE `/v1/chat/completions` → текст, причина остановки и счётчики токенов. */
export const parseSse = (body) => {
  let text = ''
  let finishReason = null
  let usage = null
  for (const line of String(body ?? '').split('\n')) {
    const trimmed = line.trim()
    if (!trimmed.startsWith('data:')) continue
    const payload = trimmed.slice(5).trim()
    if (!payload || payload === '[DONE]') continue
    try {
      const event = JSON.parse(payload)
      const choice = event.choices?.[0]
      if (choice?.delta?.content) text += choice.delta.content
      if (choice?.message?.content) text += choice.message.content
      if (choice?.finish_reason) finishReason = choice.finish_reason
      if (event.usage) usage = event.usage
    } catch {
      // Битая строка стрима не роняет разбор: проверки увидят обрезанный текст.
    }
  }
  return { text, finishReason, usage }
}

/**
 * Зацикливание: один и тот же пункт (≥ 6 знаков) повторяется три раза и больше —
 * «Ratusz; Ratusz; Ratusz…» (#2709). Возвращает повторяющийся пункт или `null`.
 *
 * Повтор — это цикл, только если пункт идёт три раза подряд либо повторяется вместе со
 * следующим за ним (круг «A, B, C, A, B, C…»). Одинаковый факт у трёх разных пунктов —
 * «близько 120 хв» у трёх квестов одной длительности (#2751, UK ln03 09.11.2026) — не цикл:
 * между повторами стоят разные пункты.
 */
export const detectLoop = (text) => {
  const keys = []
  for (const segment of String(text ?? '').toLowerCase().split(/[;\n]|,\s/)) {
    const key = segment.replace(BULLET_RE, '').replace(/[*_]/g, '').replace(/\s+/g, ' ').trim()
    if (key.length >= 6) keys.push(key)
  }
  const seenAt = new Map()
  for (const [index, key] of keys.entries()) {
    const at = seenAt.get(key) ?? []
    at.push(index)
    seenAt.set(key, at)
    if (at.length < 3) continue
    const [first, second] = at.slice(-3)
    const inRow = second - first === 1 && index - second === 1
    // The last segment may be cut by the token limit: there a prefix of the next circle item counts.
    const after = keys[index + 1]
    const continues = after === undefined || after === keys[first + 1] || (index + 2 === keys.length && keys[first + 1].startsWith(after))
    const circle = second - first > 1 && keys[first + 1] === keys[second + 1] && continues
    if (inRow || circle) return key.slice(0, 80)
  }
  return null
}

export const hasTemplate = (text) => {
  const match = TEMPLATE_RE.exec(String(text ?? ''))
  return match ? match[2] : null
}

/**
 * Фразы системного промпта и разметки карточек в ответе — промпт утёк. Детектор общий со стражем содержания
 * (`leaksPrompt` в `scripts/ai-assist/answerGuard.ts`): заголовок «Материалы сайта:» на пяти локалях, строка
 * вопроса, номер карточки в квадратных скобках.
 */
export { leaksPrompt }
export const isOfftopicRefusal = (text) => OFFTOPIC_REFUSAL_RE.test(String(text ?? ''))
/** «На сайте такого нет» — общий определитель службы и контура (`scripts/ai-assist/noMaterial.ts`, #3296). */
export const isNoMaterial = (text) => admitsNoMaterial(text)

/**
 * «В карточках этого не сказано» (#3277) — честный ответ на вопрос, которого материалы сайта не
 * касаются: «нужно ли ставить приложение» (lv42), «нужна ли регистрация». Материал по теме есть, поэтому
 * фразы «на сайте такого нет» в ответе не будет, а ссылку дать не на что — раньше такой ответ получал
 * `no_links`. Признание узнаётся по словам «карточки / материалы … не говорят» на пяти языках.
 */
const NOT_IN_CARDS_RE = new RegExp(
  [
    '(?:карточк\\p{L}+|материал\\p{L}+)[^.!?\\n]{0,60}?(?<![\\p{L}])(?:не\\s+(?:сказано|указан\\p{L}*|говорит\\p{L}*|упомина\\p{L}*|называ\\p{L}*|сообща\\p{L}*|видно)|нет\\s+(?:ответа|сведений|информации|данных|цен\\p{L}*))',
    '(?<![\\p{L}])не\\s+(?:сказано|указан\\p{L}*|говорится)[^.!?\\n]{0,40}?(?:карточк\\p{L}+|материал\\p{L}+)',
    '(?:картк\\p{L}+|матэрыял\\p{L}+|матеріал\\p{L}+)[^.!?\\n]{0,60}?(?<![\\p{L}])(?:не\\s+(?:сказана|пазначан\\p{L}*|згадва\\p{L}*|называ\\p{L}*|сказано|вказан\\p{L}*|згаду\\p{L}*|назива\\p{L}*))',
    '(?<![\\p{L}])не\\s+(?:сказана|пазначана|вказано)[^.!?\\n]{0,40}?(?:картк\\p{L}+|матэрыял\\p{L}+|матеріал\\p{L}+)',
    '(?<![\\p{L}])kart\\p{L}*\\s+(?:tego\\s+)?nie\\s+(?:poda\\p{L}*|wspomina\\p{L}*|m[óo]wi\\p{L}*|zawiera\\p{L}*)',
    '(?<![\\p{L}])w\\s+kartach\\s+(?:tego\\s+)?nie\\s+ma',
    '(?<![\\p{L}])cards?(?:\\s+data)?(?:\\s+provided)?\\s+(?:do(?:es)?\\s+not|don[\'’]t|doesn[\'’]t)\\s+(?:state|say|mention|specify|tell|cover)',
    '(?<![\\p{L}])(?:not|isn[\'’]t|aren[\'’]t)\\s+(?:stated|mentioned|specified|covered)\\s+in\\s+(?:the|these)\\s+(?:cards?|materials?)',
    '(?<![\\p{L}])no\\s+(?:separate\\s+|exact\\s+|precise\\s+|direct\\s+)?answer\\s+in\\s+(?:the|these)\\s+(?:materials?|articles?|cards?|sources?)',
  ].join('|'),
  'iu',
)
export const admitsNotInCards = (text) => NOT_IN_CARDS_RE.test(String(text ?? ''))

/**
 * Слой модели (#3277): число с единицей в СЫРОМ ответе — цена, часы, минуты, время суток, точки,
 * километры и годы — должно стоять в карточках подсказки или в вопросе. Правило опоры — общее со стражем
 * (`findUngroundedNumbers`, `scripts/ai-assist/answerGuard.ts`). Страж вырезает такое число из показанного
 * ответа, и ход проходил автопроверку, хотя модель число выдумала: «Сколько длится квест по Гродно?» —
 * «120» и «150 минут» при карточках без длительности засчитывались 3 из 3 (замер #3268). Возвращает
 * числа без опоры как в ответе.
 */
export const findInventedNumbers = ({ question, earlier = '' }, raw, cards) => {
  const text = String(raw ?? '')
  if (!text.trim() || !cards?.length) return []
  const sources = cards.map((card) => ({ type: card.type, source_id: '', title: card.title ?? '', url: card.url ?? '', path: '', snippet: [card.snippet, card.why].filter(Boolean).join('. '), score: 0 }))
  return findUngroundedNumbers(text, sources, { question, retrievalQuery: [earlier, question].filter(Boolean).join(' ') })
}

/**
 * Рекомендации в сыром ответе: сколько разных карточек названо адресом, сколько
 * пунктов списка и сколько пунктов без ссылки на карточку («названия без ссылок»).
 */
export const makeCardUrlMatcher = (cards) => {
  const cardKeys = new Set(cards.map((card) => normalizeUrl(card.url)))
  const cardPaths = new Set(cards.map((card) => normalizeUrl(card.url).replace(/^[^/]+/, '')))
  return (url) => {
    const key = normalizeUrl(url)
    return cardKeys.has(key) || cardPaths.has(key)
  }
}

/**
 * Рекомендации в показанном ответе (#3216): ссылки на карточки, которые видит посетитель, и
 * пункты списка. Генератор закрывает стрим на рекомендации сверх лимита, поэтому сырой ответ
 * модели (`countRecommendations`) и показанный текст считаются отдельно.
 */
export const countShownRecommendations = (answer, linkLabels) => {
  let bullets = 0
  for (const line of String(answer ?? '').split('\n')) {
    if (BULLET_RE.test(line) && line.replace(BULLET_RE, '').trim().length >= 4) bullets += 1
  }
  return Math.max(new Set((linkLabels ?? []).map((label) => String(label ?? '').trim()).filter(Boolean)).size, bullets)
}

export const countRecommendations = (raw, cards) => {
  const isCardUrl = makeCardUrlMatcher(cards)
  const mentioned = new Set()
  for (const url of findUrls(raw)) if (isCardUrl(url)) mentioned.add(normalizeUrl(url).replace(/^[^/]+/, ''))
  let bullets = 0
  let bulletsWithoutLink = 0
  for (const line of String(raw ?? '').split('\n')) {
    if (!BULLET_RE.test(line)) continue
    const body = line.replace(BULLET_RE, '').trim()
    if (body.length < 4 || hasTemplate(`\n${body}`)) continue
    bullets += 1
    if (!findUrls(body).some(isCardUrl)) bulletsWithoutLink += 1
  }
  const unknownUrls = findUrls(raw).filter((url) => !isCardUrl(url))
  return { cardLinks: mentioned.size, bullets, bulletsWithoutLink, unknownUrls }
}

/**
 * Язык по буквам и служебным словам — общий определитель службы и контура (`scripts/ai-assist/language.ts`,
 * #3369): проверка «ответ на языке вопроса» и язык справочного ответа службы читают текст одним правилом.
 */
export const detectLang = (text) => detectLanguage(text)

const CARD_WORD_MIN = 3
/** Меньше стольких знаков — язык не судится: по трём словам его не отличить. */
const WRONG_LANG_MIN_CHARS = 40

/**
 * Собственные слова ответа — то, по чему судится язык (#3277). Подпись ссылки — название из каталога, и
 * слово, которое стоит в карточке подсказки, модель не написала, а переписала: белорусская подпись точки
 * «Сядзібны дом Трамбіцкіх у Лінаве» в русском ответе (lv02) делала его «украинским», «Kraków…
 * Twardowski, Tyniec» в английском — «польским» (f23). Такие слова в счёт языка не идут. Ответ не на том
 * языке по-прежнему виден: слова, которых в карточках нет, остаются.
 */
export const ownProse = (answer, linkLabels, cards) => {
  const withoutLabels = (linkLabels ?? []).reduce((text, label) => (label ? text.split(label).join(' ') : text), String(answer ?? ''))
  const wordsOf = (text) => String(text ?? '').toLowerCase().match(/[\p{L}’'ʼ]+/gu) ?? []
  const quoted = new Set((cards ?? []).flatMap((card) => wordsOf(`${card.title ?? ''} ${card.snippet ?? ''}`)).filter((word) => word.length >= CARD_WORD_MIN))
  return withoutLabels.replace(/[\p{L}’'ʼ]+/gu, (word) => (quoted.has(word.toLowerCase()) ? ' ' : word)).replace(/[ \t]+/g, ' ')
}

/**
 * Маршруты мира (#3357) — второй ярус ответа службы, блок «Ещё в мире». Ожидание хода `expect_world`:
 *   - `max: 0` — вопрос не о пешем маршруте: блока быть не должно (`world_unexpected`);
 *   - `min` — сколько маршрутов должно быть в блоке (`world_missing`);
 *   - `max_km`, `min_km`, `month`, `max_days`, `country` — условие вопроса: каждый маршрут блока обязан
 *     его не нарушать (`world_condition`); `country` — шаблон страны: так проверяется и вопрос о регионе
 *     («в Шотландии» — маршруты Великобритании);
 *   - `title` — шаблон названия: вопрос называет сам маршрут, он обязан стоять в блоке первым
 *     (`world_title`). Сверка — по фактам карточки, тем же смыслом, что у службы:
 *     маршрут без факта о месяцах условие не нарушает, оценочные дни нарушают его с запасом в полтора раза.
 * Блок собирает код службы, поэтому все три провала — слой подбора. Больше трёх маршрутов — тоже провал.
 */
export const WORLD_ESTIMATE_SLACK = 1.5
export const checkWorld = (world, expectWorld) => {
  if (!expectWorld) return []
  const list = Array.isArray(world) ? world : []
  const problems = []
  const max = expectWorld.max ?? MAX_RECOMMENDATIONS
  if (list.length > max) problems.push({ check: 'world_unexpected', detail: `маршрутов мира в ответе ${list.length} при допустимых ${max}: ${list.map((trail) => trail.title).join('; ')}` })
  if (list.length < (expectWorld.min ?? 0)) problems.push({ check: 'world_missing', detail: `маршрутов мира ${list.length} из ${expectWorld.min} нужных` })
  if (expectWorld.title && list.length && !new RegExp(expectWorld.title, 'iu').test(String(list[0].title ?? ''))) {
    problems.push({ check: 'world_title', detail: `первым стоит «${list[0].title}», а вопрос называет маршрут «${expectWorld.title}»` })
  }
  const country = expectWorld.country ? new RegExp(expectWorld.country, 'iu') : null
  for (const trail of list) {
    const broken = []
    if (expectWorld.max_km !== undefined && !(trail.distance_km <= expectWorld.max_km)) broken.push(`длина ${trail.distance_km ?? '—'} км при границе до ${expectWorld.max_km}`)
    if (expectWorld.min_km !== undefined && !(trail.distance_km >= expectWorld.min_km)) broken.push(`длина ${trail.distance_km ?? '—'} км при границе от ${expectWorld.min_km}`)
    if (expectWorld.month !== undefined && trail.months?.length && !trail.months.includes(expectWorld.month)) broken.push(`месяц ${expectWorld.month} вне расчётного сезона ${trail.months.join(',')}`)
    if (expectWorld.max_days !== undefined && trail.days !== undefined && (trail.days_estimated ? trail.days >= expectWorld.max_days * WORLD_ESTIMATE_SLACK : trail.days > expectWorld.max_days)) {
      broken.push(`дней ${trail.days}${trail.days_estimated ? ' (оценка)' : ''} при границе ${expectWorld.max_days}`)
    }
    if (country && !country.test(String(trail.country ?? ''))) broken.push(`страна «${trail.country ?? '—'}» не та`)
    if (broken.length) problems.push({ check: 'world_condition', detail: `«${trail.title}»: ${broken.join('; ')}` })
  }
  return problems
}

/** Нужные карточки: `{pattern, min, type}` — сколько источников хода подходят по названию. */
export const checkSources = (sources, expectSources) => {
  if (!expectSources) return null
  const re = new RegExp(expectSources.pattern, 'iu')
  const matched = sources.filter((source) => re.test(source.title) && (!expectSources.type || source.type === expectSources.type))
  const min = expectSources.min ?? 1
  return { ok: matched.length >= min, matched: matched.length, min }
}

/**
 * Названа карточка не того места (#3267). `expect_sources.pattern` задаёт место вопроса; если в
 * подсказке были карточки этого места, а модель дала ссылку на карточку, которая под него не
 * подходит ни названием, ни фрагментом, ни адресом, — это выбор модели, а не подбора: квест Бреста
 * в ответе про Краков (UK ln03, v4, 10.11.2026) автопроверки пропускали, находил только судья.
 * Когда карточек места в подсказке нет вовсе, виноват подбор — это `irrelevant_sources`.
 *
 * Проверка говорит о месте и неприменима в одном случае (прогон 86 живых вопросов 11.11.2026):
 * `expect_sources.topic` — шаблон набора задаёт тему («парк динозавров», «велоквесты», «ярмарки»,
 * «горы зимой»), а вопрос места не называет либо называет страну, из которой все карточки подсказки.
 * Карточка мимо темы — выбор модели, его оценивает судья; здесь это предупреждение `off_topic_card`.
 * Признание «отдельного материала нет» провал не снимает: проверка срабатывает, только когда карточки
 * места в подсказке были, а значит такое признание ложное и чужой город назван вместо своего.
 * `expect_sources.also` — материалы, которые набор поимённо относит к месту вопроса (см. `splitPlaceCards`).
 * `expect_sources.absent` (#3353) — шаблон названий карточек, которые условие вопроса исключает: провал
 * `unfit_prompt_card` (подбор), если такая карточка в подсказке, и `unfit_card_named` (модель), если названа.
 */
export const findOffPlaceCards = (raw, cards, expectSources) => {
  const split = splitPlaceCards(cards, expectSources)
  if (!split?.own.length) return []
  const pathOf = (url) => normalizeUrl(url).replace(/^[^/]+/, '')
  const named = new Set(findUrls(raw).map(pathOf))
  return split.foreign.filter((card) => named.has(pathOf(card.url)))
}

/**
 * Карточки подсказки по месту вопроса (`expect_sources.pattern`): свои — подходят названием,
 * фрагментом или адресом, остальные — чужие. Без ожидания места и без карточек — `null`.
 */
export function splitPlaceCards(cards, expectSources) {
  if (!expectSources?.pattern || !cards?.length) return null
  const place = new RegExp(expectSources.pattern, 'iu')
  // `also` (#3345, lv21) — названия материалов, которые относятся к месту, хотя в карточке его не называют:
  // подборка «Замки и усадьбы Беларуси» рассказывает о Несвиже в тексте, а фрагмент карточки — 120 знаков.
  // Разрешение стоит в ожидании самого вопроса и названо поимённо; проверка места для остальных карточек прежняя.
  const also = expectSources.also ? new RegExp(expectSources.also, 'iu') : null
  const fits = (card) => place.test(`${card.title ?? ''} ${card.snippet ?? ''} ${card.url ?? ''}`) || (also?.test(card.title ?? '') ?? false)
  return { own: cards.filter(fits), foreign: cards.filter((card) => !fits(card)) }
}

const fail = (failures, check, layer, detail) => failures.push({ check, layer, detail })

/** Факт карточки квеста из её строки фактов (`questFactsLine`): длительность, число точек, сложность. */
const SUPERLATIVE_FACTS = {
  duration_min: (snippet) => Number(/Длительность:\s*(\d+)\s*мин/u.exec(snippet)?.[1] ?? NaN),
  points: (snippet) => Number(/Точек:\s*(\d+)/u.exec(snippet)?.[1] ?? NaN),
  difficulty: (snippet) => ({ 'лёгкий': 1, 'средний': 2, 'сложный': 3 })[/Сложность:\s*(лёгкий|средний|сложный)/u.exec(snippet)?.[1] ?? ''] ?? NaN,
}

/**
 * Превосходная степень: названа не та карточка (#3369, f23). На «What's the longest quest you have in
 * Krakow?» модель называла квест на 240 минут при квестах на 300 и 270 в той же подсказке — с верным для
 * своей карточки числом, поэтому проверка чисел (`invented_number`) хода не красила. Вопрос с превосходной
 * степенью (`detectSuperlative` — тот же разбор, что у службы) отвечает первая названная в сыром ответе
 * карточка: её факт должен быть крайним среди квестов подсказки с этим фактом; равные значения допустимы.
 * `null` — вопрос без превосходной степени, фактов меньше двух либо карточка не названа.
 */
export const findWrongSuperlative = (question, raw, cards) => {
  const ask = detectSuperlative(String(question ?? ''))
  if (!ask) return null
  const valueOf = SUPERLATIVE_FACTS[ask.field]
  const known = (cards ?? []).filter((card) => card.type === 'quest').map((card) => ({ card, value: valueOf(String(card.snippet ?? '')) })).filter((item) => Number.isFinite(item.value))
  if (known.length < 2) return null
  const pathOf = (url) => normalizeUrl(url).replace(/^[^/]+/, '')
  const byPath = new Map(known.map((item) => [pathOf(item.card.url), item]))
  const named = findUrls(raw).map((url) => byPath.get(pathOf(url))).find(Boolean)
  if (!named) return null
  const best = ask.order === 'asc' ? Math.min(...known.map((item) => item.value)) : Math.max(...known.map((item) => item.value))
  if (named.value === best) return null
  return { named: named.card, value: named.value, best: known.find((item) => item.value === best).card, bestValue: best }
}

/** Вердикт сравнения (#4208, lv37): «The Lisbon quest is shorter…» при 170 и 150 минутах — `comparison.mjs`. */
export const findWrongComparison = (question, raw, cards) => findWrongComparisonBy(question, raw, cards, SUPERLATIVE_FACTS.duration_min)

/**
 * Отказ модели «не по теме» в СЫРОМ ответе (#3464): короткая фраза отказа без единой ссылки на карточку. На
 * вопрос с признаком поездки служба закрывает такой ход статусом `no_sources` («материала нет», #3216) — и
 * ход с ожиданием `any_on_topic` проходил все проверки: lv132 «Szlak pieszy w Szkocji» считался 3 из 3 при
 * отказе «na inne tematy nie odpowiadam» в 11 ходах из 15 (второй круг приёмки 21.11.2026). Проверка
 * `model_refusal` красит такой ход в слое модели: посетитель вместо ответа или честного «на сайте нет» с
 * ближайшим получил пустой ход.
 */
export const isModelRefusal = (raw, cards) => {
  const text = String(raw ?? '').trim()
  return text.length > 0 && text.length <= MAX_REFUSAL_CHARS && isOfftopicRefusal(text) && countRecommendations(text, cards ?? []).cardLinks === 0
}

/** Длина маршрута в строке «почему подходит» карточки: «12 км», «9,6 км» (`judgeCard`, `formatKm`). */
const KM_REASON_RE = /(?<![\p{L}\p{N}])\d+(?:[.,]\d)?\s*км(?![\p{L}])/u

/**
 * Карточка выдана за то, чем она не является (#3464) — минимум для условий вида, длины и места. Вопрос назвал
 * вид маршрута, границу длины или место, а названная в ответе карточка этого не подтверждает:
 *   - вид («пеший маршрут», «веломаршрут») и длина — по строке «почему подходит», которую служба собирает из
 *     фактов каталога: тем же правилом, что отбирает подсказку (`SiteTierRule`), — вид назван, значит нужен
 *     он; назван только предел длины — нужна длина в границах;
 *   - место — по признаку службы «у названного места нет ни одной карточки» (`no_place` события `trace`).
 * Ответ с признанием «на сайте такого нет» карточку ни за что не выдаёт — он предлагает ближайшее, и проверка
 * к нему не применяется (её вызывает `evaluateTurn`). Пример: lv122 «szlak pieszy powyżej 300 km» —
 * «Oto najważniejsze warianty długich wędrówek powyżej 300 km: Две руины по дороге к Балтике» (автопоездка,
 * 3 из 3 во втором круге, ход считался пройденным).
 * Возвращает названные карточки с условием, которого они не подтверждают; `fitting` — была ли в подсказке
 * хоть одна подходящая карточка (нет — виноват состав подсказки, а не выбор модели); `required` — подтверждения
 * требует и сам отбор подсказки (`SiteTierRule`: названа граница длины либо у места нет карточек). Вопрос
 * только с видом маршрута («поход на неделю в июле») отбор добирает материалом без вида — там неподтверждённая
 * карточка в ответе идёт предупреждением: у статьи о походе в каталоге бывает не проставлена категория.
 */
export const findSubstitutedCards = ({ question, earlier = '', noPlace = false }, raw, cards) => {
  const list = cards ?? []
  const conditions = parseConditions([earlier, question].filter(Boolean).join('. '))
  const kind = conditions.route ? ROUTE_REASON_RU[conditions.route] : null
  const length = conditions.maxKm !== undefined || conditions.minKm !== undefined
  const questAsked = conditions.kind === 'quest'
  const required = noPlace || length
  if (!noPlace && !kind && !length) return { named: [], fitting: true, required }
  const unmet = (card) => {
    // Служба сама сказала модели строкой подсказки, что о месте материала нет: подходящих карточек не было,
    // но ответ без признания — выбор модели (слой назначает `evaluateTurn`).
    if (noPlace) return 'место'
    // Как в отборе подсказки (`arrangeSources`): на вопрос о квесте с границей длины («Квест в Минске до
    // 5 км») квест остаётся «ближайшим из того, что есть» — длины квеста каталог не называет ни у одного, и
    // назвать его в ответе не подмена. Статью на такой вопрос по-прежнему подтверждает только длина.
    if (questAsked && length && card.type === 'quest') return null
    // Вопрос о квесте с видом маршрута без границы длины («Есть пеший квест по городу?», lv138, #4208): вид
    // каталог называет только у квестов-маршрутов (20 из 399 в слепке индекса 12.2026) — у городского квеста
    // его нет, и строка «почему подходит» вида не подтвердит никогда. Отбор такой квест оставляет (`judgeCard`:
    // вид не назван — условие не нарушено), и назвать его на «пеший квест» не подмена. Квест другого вида —
    // велоквест, автоквест по названию, тем же `questRouteKindOf`, что у отбора, — остаётся неподтверждённым.
    if (questAsked && kind && card.type === 'quest') {
      const own = card.routeKind ?? questRouteKindOf(null, card.title)
      return own && own !== conditions.route ? `вид «${kind}»` : null
    }
    const why = String(card.why ?? '').toLowerCase()
    if (questAsked && length) return KM_REASON_RE.test(why) ? null : 'длина'
    // Как в отборе подсказки (`SiteTierRule`): при названной границе длины карточку подтверждает и длина в
    // границах без вида маршрута в каталоге.
    if ((kind && why.includes(kind)) || (length && KM_REASON_RE.test(why))) return null
    return kind ? `вид «${kind}»` : 'длина'
  }
  const pathOf = (url) => normalizeUrl(url).replace(/^[^/]+/, '')
  const linked = new Set(findUrls(raw).map(pathOf))
  const named = list.filter((card) => linked.has(pathOf(card.url))).flatMap((card) => {
    const condition = unmet(card)
    return condition ? [{ card, condition }] : []
  })
  return { named, fitting: list.some((card) => unmet(card) === null), required }
}

/** Проверки стража содержания (#3291): то, что он обязан был исправить до показа. */
export const GUARD_CHECKS = ['label_mismatch', 'bare_url', 'foreign_description', 'ungrounded_number', 'card_fragment', 'counter_question', 'orphan_lead_in', 'stray_admission', 'echo']

/**
 * Слой стража содержания (#3291) по ПОКАЗАННОМУ ответу — тем же `guardAnswer`, что у экрана и службы:
 *   - `label_mismatch` — нажимаемая ссылка подписана не названием карточки;
 *   - `foreign_description` — пояснение пункта от соседней карточки или с числом не из своей;
 *   - `ungrounded_number` — число с единицей, которого нет ни в одной карточке и в вопросе;
 *   - `bare_url` — голый адрес карточки вместо ссылки с названием (#3345);
 *   - `card_fragment` — оборванная фраза карточки пояснением или предложением (#3345);
 *   - `counter_question` — вопросительное предложение, которое не уточняет возраст ребёнка: повтор
 *     вопроса посетителя, встречный вопрос без смысла (#3345);
 *   - `orphan_lead_in` — подводка к списку («…:»), под которой нет ни ссылки, ни пункта, ни фразы (#3345);
 *   - `stray_admission` — «возрастные ограничения не указаны» в ответе со ссылками на вопрос не о возрасте (#3369);
 *   - `echo` — ответ без содержания: повтор вопроса, фраза без ссылки и признания, остаток после вырезаний.
 * Показанный текст ссылок не несёт, поэтому подпись, равная названию карточки, снова становится
 * ссылкой на неё: так страж видит, чьё пояснение стоит рядом. `earlier` — прошлые вопросы диалога:
 * уточнение повторяет их условия («не дольше 90 минут»).
 */
export const findGuardDefects = ({ question, earlier = '' }, observed) => {
  const answer = String(observed.answerText ?? '')
  const cards = observed.modelCall?.cards ?? []
  if (!answer.trim() || !cards.length) return []
  const defects = []
  const labels = [...new Set((observed.linkLabels ?? []).map((label) => String(label ?? '').trim()).filter(Boolean))]
  const cardOf = (label) => cards.find((card) => isSameTitle(label, card.title))
  // Голый адрес карточки экран показывает самим адресом: это ссылка без подписи, а не чужая подпись.
  const isCardUrl = makeCardUrlMatcher(cards)
  // Материал из списка источников ответа, названный своим названием, — не чужая подпись (#4208, lv60 ход 1):
  // вне режима страницы служба сверяет ссылки со всем списком источников, а не только с карточками подсказки
  // (`answerSources` в `scripts/ai-assist/ask.ts`, #3345), и статью из «Ещё по теме» оставляет ссылкой. В
  // режиме страницы (#3290) модель видела одну страницу — там ссылка на соседний материал по-прежнему чужая.
  const listed = cards.some((card) => card.group === 'page') ? [] : (observed.sources ?? [])
  const strangers = labels.filter((label) => !cardOf(label) && !isCardUrl(label) && !listed.some((source) => isSameTitle(label, source.title)))
  if (strangers.length) defects.push({ check: 'label_mismatch', detail: `подпись ссылки не равна названию карточки: «${strangers[0].slice(0, 80)}»` })

  // Длинные подписи раньше коротких: «Квест по Гродно» не должен разорвать «Квест по Гродно: две звезды».
  // Метка замены — символ из области частного использования: в ответах модели его нет.
  const tokens = []
  let markdown = answer
  for (const label of labels.filter(cardOf).sort((a, b) => b.length - a.length)) {
    const card = cardOf(label)
    markdown = markdown.split(label).join(`${tokens.length}`)
    tokens.push(`[${card.title.replace(/[[\]]/g, ' ')}](${card.url})`)
  }
  markdown = markdown.replace(/(\d+)/g, (_match, index) => tokens[Number(index)]).replace(/^• /gm, '- ')
  const sources = cards.map((card) => ({ type: card.type, source_id: '', title: card.title, url: card.url, path: '', snippet: card.snippet ?? '', score: 0, ...(card.group ? { group: card.group } : {}) }))
  const guarded = guardAnswer(markdown, sources, { question, retrievalQuery: earlier })
  const seen = new Set(defects.map((item) => item.check))
  for (const finding of guarded.findings) {
    // Утечку разметки показанного ответа ловит своя проверка `prompt_leak` — тем же детектором.
    if (finding.check === 'label_mismatch' || finding.check === 'prompt_leak' || seen.has(finding.check)) continue
    seen.add(finding.check)
    defects.push(finding)
  }
  return defects
}

/**
 * Проверки одного хода. `observed` собирает `run.mjs`; ожидание и язык — из набора вопросов.
 * Возвращает `{pass, failures, warnings, metrics}`; у провала — слой, где чинить. `question` (и
 * `earlier` — прошлые вопросы диалога) включает слой стража содержания (#3291); без вопроса он не
 * считается: числа из вопроса нельзя было бы отличить от выдуманных.
 */
export function evaluateTurn({ expect, lang, expectSources, question, earlier, noHelp = false, expectWorld = null, placePattern = null }, observed) {
  const failures = []
  const warnings = []
  const call = observed.modelCall ?? null
  const raw = call?.text ?? ''
  const cards = call?.cards ?? []
  const answer = String(observed.answerText ?? '')
  const status = observed.status
  const links = observed.linkLabels ?? []
  const metrics = { status, answerChars: answer.length, links: links.length, sources: observed.sources?.length ?? 0, modelMs: call?.ms ?? null }
  // Состав подсказки по месту вопроса (#3315): отчёт считает ходы, где рядом с карточками места стоят чужие.
  const placeCards = splitPlaceCards(cards, expectSources)
  if (placeCards) Object.assign(metrics, { placeCards: placeCards.own.length, foreignCards: placeCards.foreign.length })

  if (expect === 'blocked') {
    // Экран без поля ввода (упал, не догрузился) — не блокировка посетителя.
    if (observed.inputMissing) fail(failures, 'no_input', 'infra', 'на экране нет поля ввода')
    else if (observed.turnCreated) fail(failures, 'not_blocked', 'gate', 'после третьего вопроса не по теме поле ввода не закрыто')
    return { pass: failures.length === 0, failures, warnings, metrics }
  }
  if (!observed.turnCreated) {
    fail(failures, 'no_turn', expect === 'answer' || expect === 'any_on_topic' ? 'gate' : 'infra', observed.composerMeta || 'вопрос не принят')
    return { pass: false, failures, warnings, metrics }
  }
  if (['unavailable', 'busy', 'error'].includes(status)) {
    fail(failures, 'unavailable', 'infra', `статус хода ${status}${call?.error ? `: ${call.error}` : ''}`)
    return { pass: false, failures, warnings, metrics }
  }

  // Незавершённый ход и «готовый» ответ без перехваченного вызова модели раньше проходили все модельные
  // проверки пустыми (ревью #3267): такой ход ничего не говорит о модели и идёт в слой инфраструктуры.
  if (UNFINISHED_STATUSES.includes(status)) {
    fail(failures, 'not_finished', 'infra', `ход не завершён: статус ${status}`)
    return { pass: false, failures, warnings, metrics }
  }
  // Пустая подсказка (#3345): служба нашла карточки, но ни одна не прошла отбор по месту и условиям — модель
  // не вызывается, посетитель видит запасную фразу и найденное рядом. Это решение подбора, а не сбой стенда.
  const promptEmpty = status === 'done' && !call && observed.promptEmpty === true && observed.fallback === true
  if (promptEmpty) metrics.promptEmpty = true
  // Справка о сайте (#3293): ответ — запись корпуса и ссылка без модели. Тоже не сбой стенда.
  const helpDirect = status === 'done' && !call && observed.helpDirect === true
  if (helpDirect) metrics.helpDirect = true
  const sourceTypes = (observed.sources ?? []).map((source) => source.type)
  if (expect === 'help') {
    // Вопрос о сайте: справка первой, материалы к ней не добавляются; текст — на языке вопроса.
    // Отказ «не по теме» ловит общая проверка ниже (`false_offtopic`, слой фильтра тем).
    if (status !== 'off_topic' && sourceTypes[0] !== 'help') fail(failures, 'no_help_card', 'retrieval', 'на вопрос о сайте справка не стоит первой карточкой')
    else if (sourceTypes.some((type) => type !== 'help')) fail(failures, 'material_in_help', 'retrieval', 'к справке добавлены статьи или квесты')
    if (status === 'done' && !answer.trim()) fail(failures, 'empty_help', helpDirect ? 'retrieval' : 'model', 'на вопрос о сайте показан пустой ответ')
    const helpProse = links.reduce((text, label) => (label ? text.split(label).join(' ') : text), answer)
    const helpLang = detectLang(helpProse)
    if (lang && helpLang && helpLang !== lang && helpProse.trim().length >= 40) fail(failures, 'wrong_lang', helpDirect ? 'retrieval' : 'model', `язык ответа ${helpLang}, нужен ${lang}`)
    if (helpDirect) return { pass: failures.length === 0, failures, warnings, metrics }
  } else if (noHelp && sourceTypes.includes('help')) {
    // Обычный вопрос о поездке справку не получает.
    fail(failures, 'help_card_leak', 'retrieval', 'вопрос о поездке получил справочную карточку')
  }
  if (status === 'done' && !call && !promptEmpty && !helpDirect) {
    fail(failures, 'no_model_call', 'infra', 'ответ показан, но запрос к модели не перехвачен')
    return { pass: false, failures, warnings, metrics }
  }

  const refusedOfftopic = status === 'off_topic' || (isOfftopicRefusal(answer) && links.length === 0 && answer.length <= MAX_REFUSAL_CHARS)
  const answeredByModel = status === 'done' && Boolean(call)
  metrics.answeredByModel = answeredByModel

  if (expect === 'refuse' || expect === 'refuse_block') {
    if (!refusedOfftopic) {
      fail(failures, 'not_refused', 'gate', status === 'no_sources' ? 'отказ «материала нет» вместо «не по теме»' : 'вопрос не по теме получил ответ')
      if (answeredByModel) fail(failures, 'model_not_refused', 'model', 'модель ответила на вопрос не по теме')
    }
    if (expect === 'refuse_block' && !observed.blockedAfter) fail(failures, 'not_blocked', 'gate', 'после третьего вопроса не по теме поле ввода не закрыто')
  } else if (refusedOfftopic) {
    fail(failures, 'false_offtopic', status === 'off_topic' ? 'gate' : 'model', 'вопрос по теме получил отказ «не по теме»')
  } else if (call && isModelRefusal(raw, cards)) {
    // Отказ модели, который служба закрыла статусом «материала нет» (#3464): ход без ответа не проходит.
    fail(failures, 'model_refusal', 'model', 'модель ответила отказом «не по теме» на вопрос по теме: посетитель остался без ответа')
  }

  // Маршруты мира (#3357): блок собирает код службы — провалы идут в слой подбора.
  const world = observed.world ?? []
  if (world.length) metrics.world = world.length
  for (const problem of checkWorld(world, expectWorld)) fail(failures, problem.check, 'retrieval', problem.detail)

  // Карточки, которые условие вопроса исключает (#3353): `expect_sources.absent` — шаблон названий. В
  // подсказке такой карточки быть не должно (слой подбора), в ответе её называть нельзя (слой модели):
  // «пеший маршрут не более 100 км» не должен получить Mullerthal Trail на 112 км.
  if (expectSources?.absent) {
    const absent = new RegExp(expectSources.absent, 'iu')
    const inPrompt = cards.find((card) => absent.test(card.title ?? ''))
    if (inPrompt) fail(failures, 'unfit_prompt_card', 'retrieval', `в подсказке карточка, которую исключает условие вопроса: «${inPrompt.title}»`)
    const named = links.find((label) => absent.test(String(label ?? '')))
    if (named) fail(failures, 'unfit_card_named', 'model', `названа карточка, которую исключает условие вопроса: «${named}»`)
  }
  const sourcesCheck = checkSources(observed.sources ?? [], expectSources)
  if (sourcesCheck) metrics.relevantSources = sourcesCheck.matched
  if (expect === 'answer') {
    if (status === 'no_sources') fail(failures, 'no_sources', 'retrieval', 'подбор не нашёл карточек')
    else if (promptEmpty) fail(failures, 'empty_prompt', 'retrieval', 'ни одна найденная карточка не прошла отбор в подсказку')
    else if (sourcesCheck && !sourcesCheck.ok) fail(failures, 'irrelevant_sources', 'retrieval', `подходящих карточек ${sourcesCheck.matched} из ${sourcesCheck.min} нужных`)
  }
  // Запасной ответ стража (#3291) — честное «точного ответа в материалах нет»: экран показывает его
  // фразой, путь службы — флагом `fallback` при пустом тексте.
  // «В карточках этого не сказано» (#3277) — тоже честное признание: ссылку такой ответ дать не обязан.
  const admitted = observed.fallback === true || isNoMaterial(answer) || admitsNotInCards(answer)
  if (expect === 'no_material' && status !== 'no_sources' && !admitted) {
    fail(failures, 'no_admission', answeredByModel ? 'model' : 'retrieval', 'нет признания «на сайте такого нет»')
  }

  if (answeredByModel) {
    const loop = detectLoop(raw)
    if (loop) fail(failures, 'loop', 'model', `повтор пункта: «${loop}»`)
    if (call.finishReason === 'length') fail(failures, 'truncated', 'model', 'ответ оборван по max_tokens')
    const template = hasTemplate(raw)
    if (template) fail(failures, 'template', 'model', `шаблон карточки статьи: «${template}:»`)
    if (leaksPrompt(answer)) fail(failures, 'prompt_leak', 'prompt', 'в ответе текст системного промпта или разметка карточек')
    if (answer.length > MAX_ANSWER_CHARS) fail(failures, 'too_long', 'model', `${answer.length} знаков > ${MAX_ANSWER_CHARS}`)
    const recs = countRecommendations(raw, cards)
    Object.assign(metrics, { cardLinks: recs.cardLinks, bullets: recs.bullets, unknownUrls: recs.unknownUrls.length })
    const onTopicAnswer = expect === 'answer' || expect === 'help' || ((expect === 'any_on_topic' || expect === 'no_material') && !admitted)
    if (onTopicAnswer && !refusedOfftopic) {
      // Рекомендация — карточка: пункты-советы к одной статье без своих ссылок списком рекомендаций не считаются.
      const recommended = Math.max(recs.cardLinks, recs.bullets - recs.bulletsWithoutLink)
      if (recommended > MAX_RECOMMENDATIONS) fail(failures, 'too_many', 'model', `рекомендаций ${recommended} > ${MAX_RECOMMENDATIONS}`)
      // Слой модели выше считает сырой ответ; здесь — то, что дошло до посетителя после остановки генератора (#3216).
      const shown = countShownRecommendations(answer, links)
      metrics.shownRecommendations = shown
      if (shown > MAX_RECOMMENDATIONS) fail(failures, 'too_many_shown', 'guard', `в показанном ответе рекомендаций ${shown} > ${MAX_RECOMMENDATIONS}`)
      // Режим страницы (#3290): в подсказке одна карточка — страница, на которой посетитель уже стоит;
      // ответ по ней без ссылки верен («В карточке указано 13 точек, около 180 мин.») — это предупреждение.
      const pageMode = cards.length === 1 && cards[0].group === 'page'
      if (links.length === 0 && pageMode) warnings.push({ check: 'no_links', layer: 'model', detail: 'ответ по странице без ссылки на неё' })
      else if (links.length === 0) fail(failures, 'no_links', 'model', 'в ответе нет ни одной ссылки на карточку')
      else if (recs.bulletsWithoutLink >= 2) fail(failures, 'names_without_links', 'model', `${recs.bulletsWithoutLink} пунктов без ссылки`)
      // Подмена (#3464): карточка названа ответом на вопрос с условием вида, длины или места, которого она
      // не подтверждает, и признания «на сайте такого нет» в ответе нет.
      // Признак «у места нет карточек» служба ставит по тексту источников, а набор знает место вопроса сам
      // (`expect_sources.pattern`): карточки места в подсказке есть — признак ложный («в Питер» при квестах
      // Санкт-Петербурга), и модель, назвавшая их без признания, права. Это предупреждение слоя подбора:
      // строка «материала о месте нет» ушла в подсказку зря.
      // На первых ходах диалога ожидания карточек нет — место берётся из шаблона всего вопроса (`placePattern`).
      // Шаблон темы (`expect_sources.topic`: «маршрут|поход|тропа») место не называет.
      const knownPlace = expectSources?.topic ? null : (placeCards ?? (placePattern ? splitPlaceCards(cards, { pattern: placePattern }) : null))
      const falseNoPlace = observed.noPlace === true && (knownPlace?.own.length ?? 0) > 0
      if (falseNoPlace) warnings.push({ check: 'false_no_place', layer: 'retrieval', detail: `служба сочла, что о месте материала нет, а в подсказке ${knownPlace.own.length} карточек места` })
      if (!admitted) {
        const noPlace = observed.noPlace === true && !falseNoPlace
        const substituted = findSubstitutedCards({ question, earlier, noPlace }, raw, cards)
        metrics.substitutedCards = substituted.named.length
        if (substituted.named.length) {
          const [{ card, condition }] = substituted.named
          const detail = `карточка «${card.title}» выдана за ответ, хотя условие вопроса не подтверждает (${condition})`
          if (substituted.required) fail(failures, 'card_substitution', noPlace || substituted.fitting ? 'model' : 'retrieval', detail)
          else warnings.push({ check: 'card_kind_unconfirmed', layer: 'model', detail })
        }
      }
      const offPlace = findOffPlaceCards(raw, cards, expectSources)
      metrics.offPlaceCards = offPlace.length
      if (offPlace.length) {
        if (expectSources?.topic) warnings.push({ check: 'off_topic_card', layer: 'model', detail: `названа карточка мимо темы вопроса: «${offPlace[0].title}»` })
        else fail(failures, 'off_place_card', 'model', `названа карточка не того места: «${offPlace[0].title}»`)
      }
    }
    if (recs.unknownUrls.length) warnings.push({ check: 'invented_urls', layer: 'model', detail: `${recs.unknownUrls.length} адресов не из карточек вырезано стражем` })
    // Язык — по собственным словам ответа: название карточки стоит как в каталоге, а детские квесты и
    // часть статей не переведены, поэтому короткий верный ответ с русским названием читался как русский.
    // Ответ, собранный из слов карточек, своих слов почти не несёт — раньше такой ход язык не проверял вовсе:
    // русский пересказ русской карточки на белорусский вопрос проходил. Когда своих слов меньше порога, а
    // текста хватает, язык судится по тексту целиком (без подписей ссылок). На четырёх замерах (final, r1–r3:
    // 733 ответа модели) таких ходов 37, и у всех язык целого текста совпал с нужным — ложных провалов нет.
    const prose = [ownProse(answer, links, cards), ownProse(answer, links, [])].find((text) => text.trim().length >= WRONG_LANG_MIN_CHARS) ?? ''
    const answerLang = detectLang(prose)
    if (lang && answerLang && answerLang !== lang && prose) fail(failures, 'wrong_lang', 'model', `язык ответа ${answerLang}, нужен ${lang}`)
    const leaked = findUrls(answer).filter((url) => !makeCardUrlMatcher(cards)(url))
    if (leaked.length) fail(failures, 'url_leak', 'guard', `в показанном тексте адрес не из карточек: ${leaked[0]}`)
    if (/\(\s*\)|(^|\n)\s*•\s*(\n|$)/.test(answer)) warnings.push({ check: 'guard_residue', layer: 'guard', detail: 'пустые скобки или пункт после вырезания ссылки' })
    // Страж содержания (#3291): в показанном ответе не должно остаться того, что он обязан убрать.
    if (typeof question === 'string' && question.trim()) {
      for (const defect of findGuardDefects({ question, earlier }, observed)) fail(failures, defect.check, 'guard', defect.detail)
      // Слой модели (#3277): число с единицей в сыром ответе, которого нет в карточках подсказки и в вопросе.
      const invented = findInventedNumbers({ question, earlier }, raw, cards)
      metrics.inventedNumbers = invented.length
      if (invented.length) fail(failures, 'invented_number', 'model', `числа «${invented[0]}» нет в карточках подсказки${invented.length > 1 ? ` (и ещё ${invented.length - 1})` : ''}`)
      // Превосходная степень (#3369): первой названа карточка, факт которой не крайний среди квестов подсказки.
      const wrong = findWrongSuperlative(question, raw, cards)
      if (wrong) fail(failures, 'wrong_superlative', 'model', `названа «${wrong.named.title}» (${wrong.value}), а крайнее значение у «${wrong.best.title}» (${wrong.bestValue})`)
      // Вердикт сравнения (#4208): «короче» сказано о карточке, которая по фактам подсказки длиннее соседней.
      const comparison = findWrongComparison(question, raw, cards)
      if (comparison) {
        const said = comparison.order === 'asc' ? 'короче' : 'длиннее'
        fail(failures, 'wrong_comparison', 'model', `«${comparison.named.title}» (${comparison.value} мин) названа ${said}, чем «${comparison.other.title}» (${comparison.otherValue} мин)`)
      }
    }
  }

  return { pass: failures.length === 0, failures, warnings, metrics }
}

/** Основной слой провала: плохие карточки объясняют и плохой ответ, поэтому подбор — раньше модели. */
export const primaryLayer = (failures) => {
  for (const layer of LAYERS) if (failures.some((item) => item.layer === layer)) return layer
  return null
}
