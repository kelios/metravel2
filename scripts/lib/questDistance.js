'use strict'

const { createHash } = require('node:crypto')
const { getQuestIntro, getQuestSteps } = require('../../utils/questStoryText')
const { enabledQuestTags, hasBikeQuestTag, normalizeQuestTags } = require('../../utils/questTags')
const { prepareExpected, validateLiveFootResponse } = require('./questRouteEvidence')

const LIMITS = Object.freeze({ maxReceiptBytes: 524288, maxWaypoints: 32, maxVertices: 4096 })
const digest = value => createHash('sha256').update(value).digest('hex')

// #5335: only explicit whole-route claims in the introductory text. Distances
// to a landmark or in a game task are not the length of the player's walk.
const DISTANCE_WORDS = {
  один: 1, одного: 1, одна: 1, одной: 1, два: 2, двух: 2, две: 2, три: 3, трех: 3,
  четыре: 4, четырех: 4, пять: 5, пяти: 5, шесть: 6, шести: 6, семь: 7, семи: 7,
  восемь: 8, восьми: 8, девять: 9, девяти: 9, десять: 10, десяти: 10, полтора: 1.5, полутора: 1.5,
  сто: 100, ста: 100, двести: 200, трехсот: 300, триста: 300, четыреста: 400,
  пятьсот: 500, шестьсот: 600, семьсот: 700, восемьсот: 800, девятьсот: 900, тысяча: 1000, тысячи: 1000,
}
// Only digits may touch the unit. Otherwise «четырём» splits into «четыре» and «м».
const DISTANCE_NUMBER = `(?:(?:[0-9]{1,3}(?:[ \u00a0\u202f][0-9]{3})+|[0-9]+)(?:[.,][0-9]+)?|(?:${Object.keys(DISTANCE_WORDS).sort((a, b) => b.length - a.length).join('|')})(?:\\s+с\\s+половиной)?(?![\\p{L}\\p{N}]))`
const DISTANCE_UNIT = '(?:км|километр(?:а|ов)?|метр(?:а|ов)?|м)'
const DISTANCE_PATTERN = new RegExp(`(?<![\\p{L}\\p{N}.,])(?:(около|примерно|приблизительно|порядка|почти|чуть\\s+(?:больше|меньше)|больше|меньше|более|менее|не\\s+(?:больше|меньше|более|менее)|до|~|≈|≤|≥)\\s*)?(?:от\\s+)?(${DISTANCE_NUMBER})(?:\\s*(${DISTANCE_UNIT})?\\s*(?:[-–—]|до)\\s*(${DISTANCE_NUMBER}))?\\s*(${DISTANCE_UNIT})(?![\\p{L}\\p{N}])`, 'giu')
const ROUTE_CONTEXT = /(?<![\p{L}])(?:идти|впереди|кольцо|маршрут(?:а|е|ом|у)?|прогулк[а-я]*|путь|пути|длина\s+(?:пешком|маршрута)|пройд[её](?:м|шь)|пройти\s+(?:нужно|предстоит)|дорога\s+(?:займет|пройдет|тянется)|пешком)(?![\p{L}])/giu
const ONWARD_LEG = /(?<![\p{L}])(?:затем|потом|далее|после этого|еще)(?![\p{L}])/u

function distanceNumber(raw, unit) {
  const value = raw.toLowerCase().replace(/ё/g, 'е')
  const numeric = value.replace(/[ \u00a0\u202f]/g, '')
  let amount
  if (/^\d+(?:[.,]\d+)?$/.test(numeric)) amount = Number(numeric.replace(',', '.'))
  else {
    const half = /\s+с\s+половиной$/.test(value)
    const word = DISTANCE_WORDS[value.replace(/\s+с\s+половиной$/, '')]
    amount = word == null ? NaN : word + (half ? 0.5 : 0)
  }
  return amount * (unit === 'км' || unit.startsWith('километр') ? 1000 : 1)
}

// Published introductions often lead with the point count or an instruction
// label. Do not treat every trailing «пешком» (e.g. a parking transfer) as a total.
const SUMMARY_PREFIX = /^\s*(?:это|всего|как\s+(?:играть|проходить|пройти)\s*:|(?:всего\s+)?(?:\d+|[а-я]+)\s+точ(?:ка|ек|ки)\s*(?:,|—|и))?\s*$/u
const SUMMARY_TAIL = /^\s*(?:$|,|и\s|по\s|с\s|от\s|без\s+возвратов|пешком)/u
const STRAIGHT = /^\s*(?:пешком\s+)?по\s+прям(?:ой|ым)(?![а-я])/u
// Anchor to the current number so «по прямой 3 км, пешком 4 км» keeps 4 км.
const STRAIGHT_PREFIX = /(?<![а-я])по\s+прям(?:ой|ым)(?:\s+лини(?:и|ям))?(?:\s+(?:между\s+точками|от\s+первой\s+точки\s+до\s+последней(?:\s+точки)?))?(?:\s+(?:составит|составляет|выйдет|получится))?\s*[-–—:]?\s*$/u
const SEGMENT = /(?<![а-я])(?:перегон|участок|переход|высот[аы]|подъем|глубин[аы]|начинается|стартует)(?![а-я])/u

// Bind the trailing summary to an itinerary, never to an arbitrary comma.
// A single transfer has neither a list of stops nor a timed whole walk.
const LIST_TOTAL = /^\s*пойдем\s+[^:]+:[^,]+,[^:]+[,—–]\s*всего\s*$/u
const FROM_TO_SUMMARY = /^\s*пройди\s+от\s+[^,]+\s+до\s+[^,]+,\s*это\s*$/u
const DURATION = /^\s*и\s+(?:[а-я0-9.,]+\s+){0,4}(?:минут[аы]?|час(?:а|ов)?)(?![а-я])/u
// Distances to the start do not belong to the walk. A new, explicitly
// named walk after a comma starts a fresh clause even in the same sentence.
const NEW_WALK = /,\s*(?:а\s+)?(?=(?:(?:весь|сам|вся|сама)\s+)?(?:маршрут|прогулка|путь)(?![а-я]))/u
// «До первой точки» is an approach. «От первой точки» can introduce the whole walk.
const TRANSFER_TARGET = /(?<![а-я])(?:до\s+(?:старта|начала\s+маршрута|места\s+встречи|(?:первой|следующей)\s+точки)|к\s+(?:первой|следующей)\s+точке)(?![а-я])/u
const FIRST_LEG = /(?<![а-я])от\s+первой\s+точки\s+до\s+(?:второй|следующей)(?![а-я])/u
const TRANSFER_ORIGIN = /(?<![а-я])(?:от\s+(?:остановки|станции|вокзала)|парковк[аи]|стоянк[аи]|метро)(?![а-я])/u
const NAMED_WALK = /^\s*(?:(?:весь|сам|вся|сама)\s+)?(?:маршрут|прогулка)\s+от\s+[^,]+\s+до\s+[^,]+/u

function isApproach(text) {
  // An explicitly named walk can itself start at the station.
  return TRANSFER_TARGET.test(text) || FIRST_LEG.test(text) || (TRANSFER_ORIGIN.test(text) && !NAMED_WALK.test(text))
}

function itinerarySummary(before, after, next) {
  if (ONWARD_LEG.test(before) || ONWARD_LEG.test(after)) return false
  if (LIST_TOTAL.test(before)) return SUMMARY_TAIL.test(after)
  const following = next.trimStart()
  const continues = ONWARD_LEG.exec(following)?.index === 0 || /^дальше\s/u.test(following)
  return DURATION.test(after) && !(continues && following.matchAll(DISTANCE_PATTERN).next().value)
}

// Summaries can give the finish, the included stops or a time budget
// instead of explicitly naming the route. Bind them to the entire prefix.
const FIRST_TO_LAST = /(?<![а-я])от\s+первой\s+точки\s+до\s+последней(?:\s+точки)?\s*[-–—:]?\s*$/u
const FINISH_SUMMARY = /^\s*(?:до\s+(?:последней\s+точки|финиша)|от\s+первого\s+[^,]+\s+до\s+последнего\s+[^,]+|нас\s+жд[еу]т)\s*$/u
const INCLUDED_SUMMARY = /^\s*вместе\s+с\s+[^,]+\s+(?:получится|выйдет|будет)\s*$/u
const TIME_BUDGET = /(?<![а-я])(?:заложи|оставь|отведи)\s+[^,]*(?:час(?:а|ов)?|минут[ыа]?)(?:\s+с\s+четвертью)?\s+(?:и|на)\s*$/u
const STOP_COUNT = /^\s*(?:[а-я]+|\d+)\s+точ(?:ка|ек|ки),\s*[^,]+по\s+желанию,\s*$/u

function explicitSummary(before, after) {
  if (FIRST_TO_LAST.test(before) || FINISH_SUMMARY.test(before) || INCLUDED_SUMMARY.test(before)) return true
  if (TIME_BUDGET.test(before) || STOP_COUNT.test(before)) return true
  if (/^\s*на\s+$/u.test(before) && /^\s*(?:пешком\s+)?(?:оставь|заложи|отведи)\s/u.test(after)) return true
  if (/^\s*от\s+[^,]+\s+до\s+[^,]+\s+$/u.test(before) && /^\s*пешком\s*$/u.test(after)) return true
  return /(?:^|\s)от\s+[^,]+\s+к\s+[^,]+,\s*$/u.test(before) && /^\s*без\s+возвратов/u.test(after)
}

function routeContext(before, after, next) {
  const clause = before.split(NEW_WALK).at(-1)
  if (isApproach(clause)) return null
  if (STRAIGHT.test(after) || STRAIGHT_PREFIX.test(before) || SEGMENT.test(before) || /\(\s*без\s+[^)]*$/u.test(before)) return null
  // «Пешком до первой точки» is a transfer even with an explicit duration.
  if (FROM_TO_SUMMARY.test(before) || LIST_TOTAL.test(before)) {
    return itinerarySummary(before, after, next) ? { index: 0, 0: before } : null
  }
  if (explicitSummary(before, after)) return { index: 0, 0: before }
  const context = [...before.matchAll(ROUTE_CONTEXT)].at(-1)
  if (context) return context
  return SUMMARY_PREFIX.test(before) && SUMMARY_TAIL.test(after) ? { index: 0, 0: before } : null
}

function distanceSentences(text) {
  // Periods inside decimal numbers belong to the same sentence.
  return String(text || '').toLowerCase().replace(/ё/g, 'е').split(/[\n!?;]+|(?<!\d)\.|\.(?!\d)/u).filter(s => s.trim())
}

// Keep unresolved route-related measurements visible for review without
// presenting transfers or unrelated landmark distances as walking totals.
function unresolvedDistance(text) {
  return distanceSentences(text).some(sentence =>
    /(?<![а-я])(?:км|километр(?:а|ов)?|метр(?:а|ов)?|м)(?![а-я0-9])/u.test(sentence) &&
    !isApproach(sentence) &&
    /(?<![а-я])(?:маршрут[а-я]*|прогулк[а-я]*|путь|идти|пройти|пешком|по\s+прям(?:ой|ым)|от\s+[^,]+\s+(?:до|к)|по\s+улицам|на\s+улице|часть|заложи|оставь|точ(?:ка|ки|ек)|остановками)(?![а-я])/u.test(sentence))
}

// Normalize common spoken forms to the same numeric grammar as «2,8 км».
// A decimal denominator must have a single known tenths digit.
function normalizeSpokenDistance(sentence) {
  return sentence
    .replace(/(?<![а-я])([а-я]+)\s+цел(?:ая|ых)\s+([а-я]+)\s+десят(?:ая|ых)(?=\s+километр)/gu,
      (raw, whole, part) => {
        const a = DISTANCE_WORDS[whole], b = DISTANCE_WORDS[part]
        return Number.isInteger(a) && Number.isInteger(b) && b < 10 ? a + ',' + b : raw
      })
    .replace(/(?<![а-я])километра\s+полтора(?![а-я])/gu, 'примерно полтора километра')
    .replace(/(?<![а-я])километр\s+с\s+небольшим(?![а-я])/gu, 'чуть больше одного километра')
    .replace(/(?<![а-я])чуть\s+длиннее\s+километра(?![а-я])/gu, 'чуть больше одного километра')
    .replace(/(?<![а-я])([а-я]+)\s+с\s+небольшим(?=\s+километр)/gu,
      (raw, word) => DISTANCE_WORDS[word] ? 'чуть больше ' + DISTANCE_WORDS[word] : raw)
    .replace(/(?<![а-я0-9])((?:около|больше|меньше|почти|примерно|идти|пешком|пройдем|маршрут)\s+)(километр(?:а)?)(?![а-я])/gu,
      (_, lead, unit) => lead + (unit === 'километр' ? 'один ' : 'одного ') + unit)
}

function extractRouteDistanceClaims(text) {
  const claims = []
  const sentences = distanceSentences(text)
  for (const [i, sentence] of sentences.entries()) {
    const normalized = normalizeSpokenDistance(sentence)
    let usedContext = -1
    for (const match of normalized.matchAll(DISTANCE_PATTERN)) {
      const before = normalized.slice(0, match.index), after = normalized.slice(match.index + match[0].length)
      const context = routeContext(before, after, sentences[i + 1] || '')
      if (!context || context.index <= usedContext || before.length - (context.index + context[0].length) > 120) continue
      const lead = before.slice(context.index + context[0].length)
      // A sequence of leg directions is not an explicit total. A consumed
      // route context may not be reused to turn the next leg into a total.
      if (/^\s*(?:до|к)\s+[а-я]/u.test(after) || /(?:до|от)\s+[а-я]+\s*$/u.test(lead)) continue
      if (ONWARD_LEG.test(lead) || ONWARD_LEG.test(before.slice(0, context.index))) continue
      // A following direction must introduce another leg, not a later note
      // about time or about the distance left after the walk.
      const following = after.replace(/^\s*[,—:]?\s*(?:и\s+)?/u, '')
      if (ONWARD_LEG.exec(following)?.index === 0 && after.matchAll(DISTANCE_PATTERN).next().value) continue
      if (/^\s*от\s+[\p{L}]/u.test(after) && !/^\s*от.{1,120}\sдо\s/u.test(after)) continue
      if (/(?:^|\s)в\s*$/u.test(before) && /^\s*от/u.test(after)) continue
      const first = distanceNumber(match[2], match[3] || match[5]), second = match[4] ? distanceNumber(match[4], match[5]) : first
      if (!Number.isFinite(first) || !Number.isFinite(second) || first <= 0 || second < first) continue
      const qualifier = match[1] || ''
      const upperOnly = /^(?:меньше|менее|не\s+(?:более|больше)|до|≤)$/.test(qualifier)
      const lowerOnly = /^(?:больше|более|не\s+(?:менее|меньше)|≥)$/.test(qualifier)
      const approximate = /^(?:около|примерно|приблизительно|порядка|почти|~|≈|чуть)/.test(qualifier)
      claims.push({ text: match[0], minM: upperOnly ? null : first, maxM: lowerOnly ? null : second,
        toleranceM: Math.max(approximate ? 200 : 100, Math.round(second * (approximate ? 0.15 : 0.1))) })
      usedContext = context.index
    }
  }
  return claims
}

function introDistanceStory(quest) {
  const intro = getQuestIntro(quest) || getQuestSteps(quest).find((step) => step.is_intro || step.step_id === 'intro')
  return String(intro?.story || '')
}

function distanceRouteTags(quest) {
  return enabledQuestTags(quest.meta?.tags ?? quest.tags).map((tag) => tag.trim().toLowerCase())
}

function distanceQuestMode(quest) {
  const tags = distanceRouteTags(quest)
  if (quest.quest_id === 'hel-jurata-amber' || hasBikeQuestTag(tags)) return 'transport'
  // A roadtrip tag can be thematic rather than a drive. Do not duplicate the
  // runtime presentation heuristic or silently classify it as a non-walk.
  if (tags.includes('roadtrip')) return 'ambiguous-mode'
  return 'foot'
}

function expectedRoute(quest) {
  const tags = distanceRouteTags(quest).sort()
  const points = getQuestSteps(quest).filter(step => !step.is_intro && step.step_id !== 'intro')
    .map(step => ({ id: step.step_id, role: step.point_role ?? 'required', lat: step.lat, lng: step.lng }))
  return {
    questId: quest.quest_id, mode: 'foot', variantId: 'all-stops',
    sourceDigest: digest(JSON.stringify({ tags, points })), introDigest: digest(introDistanceStory(quest)),
    loop: tags.includes('loop') || tags.includes('circular'), points,
  }
}

function preparedRoute(quest) {
  const prepared = prepareExpected(expectedRoute(quest), LIMITS)
  if (prepared.status !== 'prepared') throw new Error(`некорректные точки маршрута: ${prepared.reason}`)
  return prepared
}

function distanceRoutePoints(quest) {
  return preparedRoute(quest).waypoints.map(([lng, lat]) => ({ lat, lng }))
}

function distanceExceptionFingerprint(quest) {
  return preparedRoute(quest).fingerprint
}

function readRoutedDistance(quest, status, data) {
  const result = validateLiveFootResponse(expectedRoute(quest), status, data, LIMITS)
  if (result.status !== 'verified-shape') {
    throw new Error(`сервер не подтвердил проложенный пеший маршрут: ${result.reason}`)
  }
  return result.distanceM
}

function skippedMode(mode) {
  return { ok: null, reason: mode, detail: mode === 'transport' ? 'не пеший маршрут целиком' : 'roadtrip: требуется ручная сверка пешего режима карты' }
}

async function checkRouteTextDistance(quest, { offline = false, routeDistance, allow = {} } = {}) {
  if (normalizeQuestTags(quest.meta?.tags ?? quest.tags) === null) throw new Error('некорректные теги')
  const story = introDistanceStory(quest)
  const claims = extractRouteDistanceClaims(story)
  const exception = allow[`${quest.quest_id}|distance`]
  if (exception !== undefined) {
    const expected = typeof exception === 'string' && /^sha256:([a-f0-9]{64})\s+#\d+\s+\S/.exec(exception)?.[1]
    try {
      if (!expected || expected !== distanceExceptionFingerprint(quest)) throw new Error('вступление или маршрут изменились')
      return { ok: null, reason: 'allow', claims, detail: `исключение: ${exception.slice(72)}` }
    } catch {
      return { ok: false, detail: 'исключение длины устарело или не подтверждено; нужна новая сверка' }
    }
  }
  const mode = distanceQuestMode(quest)
  if (mode !== 'foot') return skippedMode(mode)
  if (!claims.length && unresolvedDistance(story)) {
    return { ok: null, reason: 'manual', detail: 'расстояние во вступлении требует ручной сверки общей пешей длины' }
  }
  if (!claims.length) return { ok: null, reason: 'no-claim', detail: 'нет обещания общей длины во вступлении' }
  if (offline || !routeDistance) return { ok: null, reason: 'offline', claims, detail: `текст «${claims.map((c) => c.text).join('»; «')}»; нужен серверный пеший маршрут (--verify-routes и --route-check-limit)` }
  try {
    const distance = await routeDistance(quest)
    if (!Number.isFinite(distance) || distance <= 0) throw new Error('сервер не подтвердил проложенный пеший маршрут')
    const drift = claims.filter(({ minM, maxM, toleranceM }) =>
      (minM !== null && distance < minM - toleranceM) || (maxM !== null && distance > maxM + toleranceM))
    const detail = `текст «${claims.map((c) => c.text).join('»; «')}»; пеший сервер ${Math.round(distance)} м; допуск ${claims.map((c) => c.toleranceM).join('/')} м`
    return { ok: drift.length === 0, detail, distance, claims }
  } catch (error) {
    return { ok: false, reason: 'unverified', stopAudit: true, detail: `сверка длины не выполнена: ${error.message}` }
  }
}

/** The catalog—not guest detail—is authoritative for transport/loop tags. */
async function auditDistanceQuest(row, { loadBundle, routeDistance, allow, verify = false }) {
  const id = row.quest_id
  if (row.tags == null || normalizeQuestTags(row.tags) === null) throw new Error('теги каталога недоступны')
  const mode = distanceQuestMode({ quest_id: id, tags: row.tags })
  if (mode !== 'foot' && !Object.hasOwn(allow ?? {}, id + '|distance')) return skippedMode(mode)
  const bundle = await loadBundle(id)
  if (bundle?.quest_id !== id) throw new Error('идентификатор бандла не совпал')
  if (bundle.content_locale !== 'ru' || bundle.source_locale !== 'ru') throw new Error('нет русского источника')
  if (!introDistanceStory(bundle).trim()) throw new Error('нет текста вступления')
  const quest = { ...bundle, tags: row.tags, meta: { ...bundle.meta, tags: row.tags } }
  const census = await checkRouteTextDistance(quest, { offline: true, allow })
  if (verify && census.reason === 'offline') {
    // Invalid source points cannot be reported as a dispatched request.
    preparedRoute(quest)
    return { ...await checkRouteTextDistance(quest, { routeDistance, allow }), requested: true }
  }
  return census
}

module.exports = {
  LIMITS, extractRouteDistanceClaims, distanceRoutePoints, distanceExceptionFingerprint,
  readRoutedDistance, checkRouteTextDistance, auditDistanceQuest,
}
