/**
 * scripts/lib/questBundles.js
 * Единая загрузка бандлов квестов для аудит-скриптов (`quest-geocheck`,
 * `scan-quest-hint-leak`, …).
 *
 * До выделения каждый инструмент нёс свою копию «список квестов → бандл по
 * quest_id → массив шагов», и копии успели разойтись: одна обходила страницы
 * списка, другая читала только первую и на клампе `page_size` молча
 * отчиталась бы по неполной базе. Для инструмента, который существует ради
 * ответа «нарушений нет», неполный обход — это ложное зелёное, поэтому обход
 * страниц живёт здесь в одном экземпляре.
 *
 * Сеть идёт через `scripts/lib/fetchJson` — свип по всем квестам это ~140
 * последовательных прод-запросов, и один транзиентный 502/429 не должен
 * ронять весь прогон (#1394: у прод-nginx есть rate limit на `/api`).
 */

const path = require('path')

const { getQuestIntro } = require('../../utils/questStoryText')
const { fetchJson } = require('./fetchJson')
const { QUEST_PROTOCOL_HEADERS } = require('./questProtocol')
const { metadataOnly } = require('./questTranslation/editorSource')

const DEFAULT_USER_AGENT = 'metravel-quest-audit/1.0 (+https://metravel.by)'

/** Шаги бандла как есть: API отдаёт их массивом или JSON-строкой. Фильтрацию `is_intro` делает вызывающий. */
function parseSteps(bundle) {
  const raw = Array.isArray(bundle.steps) ? bundle.steps : JSON.parse(bundle.steps || '[]')
  return raw
}

// The route audit uses the exact Django paginator contract. Rebuild each URL
// locally and accept only the two orderings of the expected page parameters.
async function strictRouteCatalog(root, userAgent, readJson) {
  const size = 200
  const maxPages = 8
  const path = '/api/quests/?'
  const first = path + 'page_size=' + size
  const rows = []
  const ids = new Set()
  let count
  for (let n = 1; n <= maxPages; n++) {
    const page = await readJson(root + first + (n === 1 ? '' : '&page=' + n), { userAgent })
    if (!Number.isSafeInteger(page?.count) || page.count < 0 || page.count > size * maxPages ||
        !Array.isArray(page.results) || page.data !== undefined || page.next_page_url !== undefined) {
      throw new Error('неполный или слишком большой каталог квестов')
    }
    count ??= page.count
    if (page.count !== count || page.results.length !== Math.min(size, count - rows.length)) {
      throw new Error('неполный обход каталога квестов')
    }
    for (const row of page.results) {
      const id = row?.quest_id
      if (typeof id !== 'string' || !id || id.trim() !== id || ['.', '..'].includes(id)
          || /[/\\]/.test(id) || ids.has(id)) throw new Error('неоднозначный каталог')
      ids.add(id)
      rows.push(row)
    }
    if (rows.length === count) {
      if (page.next != null) throw new Error('неполный или противоречивый обход каталога')
      return rows
    }
    const links = [first + '&page=' + (n + 1), path + 'page=' + (n + 1) + '&page_size=' + size]
    if (!links.some(link => page.next === link || page.next === root + link)) {
      throw new Error('неполный обход каталога: неверная ссылка продолжения')
    }
  }
  throw new Error('превышено число страниц каталога')
}

/**
 * Строки каталога `/api/quests/` целиком. Список пагинируется (`{ data | results, next_page_url | next }`),
 * поэтому идём по страницам, а не берём первую: `page_size` на этом API кламится.
 */
async function fetchQuestCatalog(base, userAgent = DEFAULT_USER_AGENT, { pageSize, readJson = fetchJson, strict = false } = {}) {
  const root = base.replace(/\/+$/, '')
  if (strict) return strictRouteCatalog(root, userAgent, readJson)
  const rows = []
  const seen = new Set()
  // Остальные потребители выбирают свой размер страницы или оставляют серверный.
  let url = pageSize ? `${root}/api/quests/?page_size=${pageSize}` : `${root}/api/quests/`
  while (url && !seen.has(url)) {
    seen.add(url)
    const page = await readJson(url, { userAgent })
    rows.push(...(Array.isArray(page) ? page : page.data || page.results || []))
    const next = Array.isArray(page) ? null : page.next_page_url || page.next || null
    url = next ? (next.startsWith('http') ? next : `${root}${next}`) : null
  }
  return rows
}

/** Все `quest_id` каталога — поверх `fetchQuestCatalog`. */
async function fetchAllQuestIds(base, userAgent = DEFAULT_USER_AGENT) {
  const rows = await fetchQuestCatalog(base, userAgent)
  return rows.filter((quest) => quest?.quest_id).map((quest) => quest.quest_id)
}

class InvalidPublishedRouteData extends Error {}

function getPublicBundleJson(base, id, query, userAgent, readJson) {
  const url = `${base}/api/quests/by-quest-id/${encodeURIComponent(id)}/${query}`
  return readJson(url, { userAgent, headers: QUEST_PROTOCOL_HEADERS })
}

/**
 * Бандлы квестов с API: один `questId` или весь каталог. `lang` — локаль
 * перевода (`?lang=`): сервер отдаёт опубликованный перевод, а где его нет —
 * русский источник (какой текст пришёл, говорит `content_locale` бандла);
 * без `lang` приходит источник.
 *
 * Это публичная мета: `answer_pattern` вырезан, даже если сервер его ещё отдаёт
 * (#5265). Правила ответа — только `lib/questEditorBundles.js`.
 */
async function fetchQuestBundles(apiUrl, questId, userAgent = DEFAULT_USER_AGENT, { lang, readJson = fetchJson } = {}) {
  const base = apiUrl.replace(/\/+$/, '')
  const ids = questId ? [questId] : await fetchAllQuestIds(base, userAgent)
  const query = lang ? `?lang=${encodeURIComponent(lang)}` : ''
  const bundles = []
  for (const id of ids) {
    bundles.push(metadataOnly(await getPublicBundleJson(base, id, query, userAgent, readJson)))
  }
  return bundles
}

/**
 * Публичный источник сверки длины. Теги берём только из каталога, а вступление
 * и точки читаем по одному квесту, когда аудит дойдёт до него в рамках лимита.
 * Не передаём в гейт целый бандл или задания отдельных точек.
 */
async function fetchPublishedRouteCatalog(apiUrl, userAgent, readJson) {
  if (typeof readJson !== 'function') throw new Error('нужен публичный загрузчик маршрутов')
  const rows = await fetchQuestCatalog(apiUrl, userAgent, { strict: true, readJson })
  const catalog = rows.map(({ quest_id, tags }) => ({ quest_id, tags }))

  async function loadBundle(id) {
    if (typeof id !== 'string' || !id.trim()) throw new Error('нет идентификатора маршрута')
    const raw = await getPublicBundleJson(apiUrl.replace(/\/+$/, ''), id, '?lang=ru', userAgent, readJson)
    try {
      const bundle = metadataOnly(raw)
      const intro = getQuestIntro(bundle)
      // metadataOnly decodes JSON steps. The presentation helper drops falsy rows,
      // which would silently shorten the route being verified.
      const { steps = [] } = bundle
      if (!Array.isArray(steps) || steps.some(step =>
        !step || typeof step !== 'object' || Array.isArray(step) ||
        (step.is_intro !== undefined && typeof step.is_intro !== 'boolean')
      )) throw new Error('некорректный шаг маршрута')
      return {
        quest_id: bundle?.quest_id,
        source_locale: bundle?.source_locale,
        content_locale: bundle?.content_locale,
        intro: intro ? { story: intro.story } : null,
        steps: steps.map(({ step_id, is_intro, story, point_role, lat, lng }) =>
          is_intro || step_id === 'intro' ? { step_id, is_intro, story } : { step_id, point_role, lat, lng }),
      }
    } catch {
      // The response was read. Never echo step values or retry this row as a failed GET.
      throw new InvalidPublishedRouteData('некорректные данные прочитанного маршрута')
    }
  }

  return { catalog, loadBundle }
}

/**
 * Бандлы из локального `scripts/<city>-quest-data.js` — та же проверка ДО заливки.
 * Форма совпадает с тем, что отдаёт `fetchQuestBundles`; `is_intro` не фильтруется.
 *
 * `intro` и `finale` проносятся отдельными ключами, ровно как их отдаёт
 * `GET /api/quests/by-quest-id/{id}/`: интро НЕ лежит внутри `steps` ни в API, ни
 * в локальном файле. Скан, который обходит только `steps`, интро не видит и
 * молча отчитывается «чисто» — на этом поймана первая редакция
 * `scan-quest-mixed-script-text.js` (#1464).
 */
function loadLocalBundles(sourceFile, questId) {
  const data = require(path.resolve(process.cwd(), sourceFile))
  const quests = Array.isArray(data) ? data : [data]
  const picked = questId ? quests.filter((q) => q?.quest_id === questId) : quests
  if (questId && picked.length === 0) {
    throw new Error(`quest_id "${questId}" not found in ${sourceFile}`)
  }
  return picked.map((quest) => ({
    id: quest.id ?? null,
    quest_id: quest.quest_id,
    title: quest.title,
    city: quest.city,
    meta: quest.meta ?? null,
    intro: quest.intro ?? null,
    finale: quest.finale ?? null,
    steps: quest.steps || [],
  }))
}

/**
 * Есть ли у квеста на сервере вступление. `GET /api/quests/by-quest-id/<id>/`
 * отдаёт его отдельным полем `intro`, а `steps` приходят уже без него
 * (`QuestBundleSerializer.get_intro` / `get_steps` бэкенда); строки
 * `/api/quest-steps/` несут вступление шагом с `is_intro`. Миграции читали
 * только шаги, не находили вступление существующего квеста и слали его POST
 * повторно — бэкенд отвечал отказом по уникальности `(quest, step_id)`, а
 * повторный запуск «идемпотентной» миграции краснел (#3314).
 */
function questBundleHasIntro(bundle) {
  if (!bundle || typeof bundle !== 'object') return false
  if (bundle.intro && typeof bundle.intro === 'object') return true
  return Array.isArray(bundle.steps) && bundle.steps.some((step) => step?.is_intro === true || step?.step_id === 'intro')
}

module.exports = {
  InvalidPublishedRouteData,
  DEFAULT_USER_AGENT,
  fetchAllQuestIds,
  fetchQuestBundles,
  fetchQuestCatalog,
  fetchPublishedRouteCatalog,
  loadLocalBundles,
  parseSteps,
  questBundleHasIntro,
}
