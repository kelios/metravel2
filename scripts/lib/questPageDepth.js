/**
 * scripts/lib/questPageDepth.js
 * Сколько собственного текста несёт catalog-derived страница квестов — и хватает
 * ли его, чтобы претендовать на место в выдаче.
 *
 * Правило одно. Сейчас его спрашивает SSR-проекция квестов
 * (`questWebProjection.js` → `scoreQuestPageLevel`: «индексировать ли страницу»).
 * До #2766 спрашивали двое: статический генератор до записи страницы («ставить
 * ли `noindex, follow`») и статический гвард квестов после сборки («не ушла
 * ли индексируемая страница ниже порога»). Пока мерка
 * жила только в гварде, генератор решал индексируемость своей, структурной
 * меркой («городов в стране ≥ 2»), и две мерки разошлись: 18 стран считались
 * индексируемыми при 112–270 словах прозы и нулевой собственной лексике, а
 * гвард молчал, потому что уровень держали строкой исключения (#1929).
 *
 * Поэтому измерение живёт здесь в одном экземпляре: набор, который отобрал
 * `selectIndexableQuestPages`, гвард тем же кодом пройдёт зелёным, а любое
 * изменение порога двигает обе стороны сразу.
 */

const { htmlToPlainText } = require('../../utils/seoText')
const { isNoindex: questPageIsNoindex } = require('./htmlRobots')

/**
 * #1930: сколько текста несёт catalog-derived страница квестов и какая его доля
 * — своя.
 *
 * Три тонких шаблона за три недели — город (#1569), деталь квеста (#1763),
 * страна (#1929) — и каждая починка учила гвард только своему уровню: «секция на
 * месте». Секция может быть на месте и держать одно предложение, поэтому
 * presence не ловил четвёртый случай.
 *
 * Разбор HTML ключуется на маркер `data-ssg-quest*`, который статический
 * генератор (до #2766) писал на каждый crawlable-блок под `/quests`, так что уровень, которого ещё
 * нет — регион, тема, что угодно следующее — меряется в день выпуска, а не
 * после очередного отчёта GSC.
 *
 * Считаются оба написания, которые генератор использовал:
 * `data-ssg-quest-<level>` для страничных шаблонов и `data-ssg-quests-<level>`
 * для хаба (`data-ssg-quests-listing` на `/quests`).
 *
 * Пороги калиброваны по живому каталогу. Замер 15.09.2026, слов прозы на
 * crawlable-секцию (подписи ссылок не в счёт), все страницы каталога:
 *   quest-city    n=132  min 352  median 677  max 994   своей лексики 38,8–79,4%
 *   quest-country n=34   min 112  median 115  max 270   своей лексики ≤21,1%
 *   quest-intro   n=182  min 318  median 721  max 1226  берёт порог
 *   quests-listing     1  737                           берёт порог
 *   quest-scenario     1  493                           берёт порог
 * Город взял порог собственными заметками (#1569), страна — нет и потому ушла
 * из выдачи целиком (#1929).
 */
const MIN_QUEST_PAGE_WORDS = 300
const MIN_QUEST_PAGE_DISTINCT_RATIO = 0.3
const QUEST_PAGE_SHINGLE_SIZE = 5
const QUEST_SSG_SECTION_PATTERN = '<section[^>]*\\bdata-ssg-(quests?(?:-[a-z0-9]+)*)="true"[^>]*>'

/**
 * Тело одной `<section>` с учётом вложенных. Нежадный поиск до первой
 * `</section>` обрезал бы текст и ронял страницу, которой длины хватает.
 */
function sliceBalancedSection(html, openTagStart) {
  const source = String(html)
  const openTagEnd = source.indexOf('>', openTagStart)
  if (openTagEnd === -1) return null

  const tagRegex = /<(\/?)section\b/gi
  tagRegex.lastIndex = openTagEnd + 1
  let depth = 1
  let match
  while ((match = tagRegex.exec(source)) !== null) {
    depth += match[1] ? -1 : 1
    if (depth === 0) return source.slice(openTagEnd + 1, match.index)
  }
  return source.slice(openTagEnd + 1)
}

/**
 * Тот же текст без подписей ссылок.
 *
 * Catalog-derived посадочная — это в основном список ссылок на другие страницы,
 * а их подписи (названия городов и квестов) уникальны по построению. Их подсчёт
 * делал `/quests/country/belarus` страницей на 755 слов при 270 словах прозы и
 * заставлял две посадочные одного шаблона выглядеть непохожими только потому,
 * что у них разные списки ссылок. Тонкой странице не хватает именно текста —
 * значит текст и меряем.
 */
function sectionProseText(sectionHtml) {
  return htmlToPlainText(String(sectionHtml || '').replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, ' '))
}

/** Каждый catalog-derived блок страницы вместе с уровнем, к которому он относится. */
function extractQuestSsgSections(html) {
  const source = String(html || '')
  const openRegex = new RegExp(QUEST_SSG_SECTION_PATTERN, 'gi')
  const sections = []
  let match
  while ((match = openRegex.exec(source)) !== null) {
    const body = sliceBalancedSection(source, match.index)
    if (body === null) continue
    sections.push({ kind: match[1].toLowerCase(), text: sectionProseText(body) })
  }
  return sections
}

/**
 * Единственная форма, которую меряет глубина текста.
 *
 * Общая, чтобы проба не померила страницу, собранную иначе, чем меряет сборка:
 * меняется способ свернуть страницу в текст здесь — и гвард, и генератор, и их
 * тесты едут следом.
 */
function questPageFromHtml(html, routePath, precomputedSections = null) {
  const sections = precomputedSections || extractQuestSsgSections(html)
  return {
    path: routePath,
    kind: sections.length > 0 ? sections[0].kind : '',
    text: sections.map((section) => section.text).join(' '),
    noindex: questPageIsNoindex(html),
  }
}

function countWords(text) {
  const words = String(text || '').match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)
  return words ? words.length : 0
}

/**
 * Формулировки страницы без того, что всегда различается — чисел и слов с
 * заглавной, где живут названия городов и стран. Остаётся сам шаблон, поэтому
 * две посадочные, отличающиеся только именем и счётчиками, сводятся к одним и
 * тем же токенам.
 */
function templateSkeleton(text) {
  return String(text || '')
    .split(/\s+/)
    .map((token) => token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter((token) => token.length > 0 && !/\d/.test(token) && !/^\p{Lu}/u.test(token))
    .map((token) => token.toLowerCase())
}

const rotl32 = (value, bits) => (value << bits) | (value >>> (32 - bits))

function fmix32(value) {
  let hash = value
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b)
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35)
  return (hash ^ (hash >>> 16)) >>> 0
}

function tokenHash(token, seed) {
  let hash = seed
  for (let index = 0; index < token.length; index += 1) hash = Math.imul(hash ^ token.charCodeAt(index), 0x01000193)
  return fmix32(hash ^ token.length)
}

function mixWindow(hashes, start, size, seed) {
  let hash = seed
  for (let index = start; index < start + size; index += 1) {
    const block = Math.imul(rotl32(Math.imul(hashes[index], 0xcc9e2d51), 15), 0x1b873593)
    hash = (Math.imul(rotl32(hash ^ block, 13), 5) + 0xe6546b64) | 0
  }
  return fmix32(hash ^ size)
}

/**
 * Формулировки страницы (окна по `size` токенов) — отсортированный набор без
 * повторов 53-битных хешей кортежей токенов в Float64Array. Не строки в Set:
 * 5-граммы когорты строками в куче исчерпали фиксированную кучу сборщика
 * quest-web на проде (OOM в `Map.grow`, 05.12.2026); типизированный массив живёт
 * вне кучи V8. Токены не содержат пробелов, поэтому кортеж однозначен, как
 * прежняя строка через пробел; коллизия на 2^53 при сотнях тысяч окон — ~1e-5.
 */
function textShingles(tokens, size = QUEST_PAGE_SHINGLE_SIZE) {
  const windows = Math.max(0, tokens.length - size + 1)
  const first = new Uint32Array(tokens.length)
  const second = new Uint32Array(tokens.length)
  tokens.forEach((token, index) => {
    first[index] = tokenHash(token, 0x811c9dc5)
    second[index] = tokenHash(token, 0x9747b28c)
  })
  const shingles = new Float64Array(windows)
  for (let index = 0; index < windows; index += 1) {
    shingles[index] = mixWindow(first, index, size, 0x2d358dcc) * 0x200000
      + (mixWindow(second, index, size, 0x3c6ef372) >>> 11)
  }
  shingles.sort()
  let unique = 0
  for (let index = 0; index < windows; index += 1) {
    if (index === 0 || shingles[index] !== shingles[index - 1]) shingles[unique++] = shingles[index]
  }
  return shingles.subarray(0, unique)
}

/** Первая позиция `value` в отсортированном массиве или позиция вставки. */
function lowerBound(sorted, value) {
  let low = 0
  let high = sorted.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if (sorted[middle] < value) low = middle + 1
    else high = middle
  }
  return low
}

/**
 * Вниз, чтобы строка отказа не читалась как «only 30% ... minimum 30%»:
 * страница с 29,7% своей лексики округлилась бы вверх ровно до порога, который
 * только что не взяла, и лог спорил бы сам с собой.
 */
function formatPercent(ratio) {
  return `${Math.floor(ratio * 100)}%`
}

/**
 * Доля формулировок страницы, которых не повторяет ни одна другая страница её
 * уровня. `null`, когда сравнивать не с чем: уровень из одной страницы не может
 * быть шаблоном самого себя.
 */
function distinctShingleRatio(page, kindPageCount, levelShingles) {
  if (kindPageCount < 2 || page.shingleCount === 0) return null
  const { shingles } = page
  // `levelShingles` — отсортированные наборы всех страниц уровня подряд: формулировка
  // своя, когда в уровне она встречается один раз (у каждой страницы без повторов).
  let distinct = 0
  for (const shingle of shingles) {
    const at = lowerBound(levelShingles, shingle)
    if (levelShingles[at + 1] !== shingle) distinct += 1
  }
  return distinct / shingles.length
}

/**
 * Всё, что вердикту уровня нужно от одной страницы. Текст после этого можно
 * отпустить, а набор формулировок — отложить на диск: вердикт читает `shingles`
 * по одной странице, поэтому память не растёт с числом страниц (#5430).
 */
function measureQuestPage(page) {
  const text = String(page?.text || '')
  const shingles = textShingles(templateSkeleton(text))
  return {
    path: String(page?.path || '').trim() || '(unknown quest page)',
    kind: String(page?.kind || '').trim().toLowerCase(),
    words: countWords(text),
    shingleCount: shingles.length,
    shingles,
  }
}

/**
 * Страницы одного уровня, померенные против заданных порогов.
 *
 * Уникальность — величина относительная, поэтому уровень меряется целиком, а не
 * страница за страницей: одна и та же страница в наборе из одного и в наборе из
 * восемнадцати даёт разный ответ, и это не дефект, а смысл правила.
 */
function scoreQuestPageLevel(pages, options = {}) {
  return scoreMeasuredQuestPages((Array.isArray(pages) ? pages : []).map(measureQuestPage), options)
}

function questPageScoreThresholds(options = {}) {
  return {
    minWords: Number.isFinite(options.minWords) ? options.minWords : MIN_QUEST_PAGE_WORDS,
    minDistinctRatio: Number.isFinite(options.minDistinctRatio) ? options.minDistinctRatio : MIN_QUEST_PAGE_DISTINCT_RATIO,
  }
}

function scoreQuestPageFeatures(page, ratio, options = {}) {
  const { minWords, minDistinctRatio } = questPageScoreThresholds(options)
  const issues = []
  if (page.words < minWords) issues.push(`${page.words} words of crawlable text, minimum ${minWords}`)
  if (ratio !== null && ratio < minDistinctRatio) {
    issues.push(
      `only ${formatPercent(ratio)} of its wording is its own, minimum ${formatPercent(minDistinctRatio)}` +
      ' — reads as a shared template',
    )
  }
  return { path: page.path, kind: page.kind, words: page.words, ratio, issues }
}

/** Тот же вердикт для страниц, которые уже прошли `measureQuestPage`. */
function scoreMeasuredQuestPages(prepared, options = {}) {
  const levelShingles = new Float64Array(prepared.reduce((total, page) => total + page.shingleCount, 0))
  let offset = 0
  for (const page of prepared) {
    levelShingles.set(page.shingles, offset)
    offset += page.shingleCount
  }
  levelShingles.sort()

  return prepared.map((page) => scoreQuestPageFeatures(page,
    distinctShingleRatio(page, prepared.length, levelShingles), options))
}

/** Страницы по уровням — уникальность меряется внутри уровня, а не по всему сайту. */
function groupQuestPagesByKind(pages) {
  const byKind = new Map()
  for (const page of Array.isArray(pages) ? pages : []) {
    const kind = String(page?.kind || '').trim().toLowerCase()
    if (!kind) continue
    if (!byKind.has(kind)) byKind.set(kind, [])
    byKind.get(kind).push(page)
  }
  return byKind
}

/**
 * Пути страниц, чей собственный текст оплачивает место в выдаче.
 *
 * Отбор за один проход, и этого достаточно: выброшенная страница только
 * уменьшает счётчики повторов, то есть поднимает долю собственной лексики у
 * оставшихся. Страница, прошедшая на полном наборе, не может провалиться на
 * усечённом — поэтому гвард, меряющий уже только отобранные, не покраснеет на
 * наборе, который сам же отбор и построил.
 */
function selectIndexableQuestPages(pages, options = {}) {
  return scoreIndexableQuestPages(pages, options).indexable
}

/**
 * Тот же отбор, но с причинами отбраковки. Страницу снимают с выдачи и за
 * объём, и за долю шаблонных формулировок, и лечатся они по-разному: лог
 * сборки обязан назвать причину, иначе оператор пойдёт дописывать истории
 * там, где надо расшивать шаблон.
 */
function scoreIndexableQuestPages(pages, options = {}) {
  const indexable = new Set()
  const rejected = new Map()
  for (const [, kindPages] of groupQuestPagesByKind(pages)) {
    for (const scored of scoreQuestPageLevel(kindPages, options)) {
      if (scored.issues.length === 0) indexable.add(scored.path)
      else rejected.set(scored.path, scored.issues)
    }
  }
  return { indexable, rejected }
}

module.exports = {
  MIN_QUEST_PAGE_DISTINCT_RATIO,
  MIN_QUEST_PAGE_WORDS,
  QUEST_PAGE_SHINGLE_SIZE,
  QUEST_SSG_SECTION_PATTERN,
  countWords,
  distinctShingleRatio,
  extractQuestSsgSections,
  formatPercent,
  groupQuestPagesByKind,
  lowerBound,
  measureQuestPage,
  questPageFromHtml,
  questPageIsNoindex,
  questPageScoreThresholds,
  scoreQuestPageFeatures,
  scoreIndexableQuestPages,
  scoreMeasuredQuestPages,
  scoreQuestPageLevel,
  sectionProseText,
  selectIndexableQuestPages,
  sliceBalancedSection,
  templateSkeleton,
  textShingles,
}
