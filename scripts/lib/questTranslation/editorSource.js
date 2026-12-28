'use strict'

/**
 * scripts/lib/questTranslation/editorSource.js
 * Редакторский источник правил ответа (#5265).
 *
 * Публичный бандл — витрина: после переключения #4318 ключей ответа в нём нет.
 * Правила отдаёт только staff-список шагов `/api/quest-steps/?quest=<pk>`. Здесь
 * они сверяются с публичным бандлом шаг в шаг (состав, порядок, роли, текст).
 * Любое расхождение, отказ доступа или негодное правило — исключение, а не
 * «любой ответ» и не чтение ключей из публичного ответа. В тексте ошибок только
 * идентификаторы: ни правил, ни тел ответов.
 */
const { createHash } = require('node:crypto')

const { ExpectedFailureError } = require('../cli-contract')

const MAX_STEPS = 512
/** Потолок `perPage` у бэкенда (`metravel/common/view_paginator.py`). */
const PAGE_SIZE = 100
const STAFF_PATH = '/api/quest-steps/'
const PAGE_SIZE_PARAMS = ['perPage', 'page_size', 'per_page']
/** Ключи ответа, которых в публичных данных быть не должно. */
const RULE_KEYS = ['answer_pattern', 'answer_value', 'answer_variants']
/** Поля, которые обе выдачи берут из одной строки БД: расходиться им не с чего. */
const SOURCE_FIELDS = ['id', 'step_id', 'order', 'is_intro', 'point_role', 'title', 'location', 'story', 'task', 'hint', 'input_type', 'lat', 'lng', 'poi_info']

const fail = (code) => { throw new ExpectedFailureError(`editor quest source: ${code}`) }
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const isId = (value) => Number.isSafeInteger(value) && value > 0
const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key)
const decode = (value) => (typeof value === 'string' ? JSON.parse(value) : value)

// ===================== Правило ответа =====================
// Повторяет `parse_answer_rule` бэкенда (`quests/services/answer_verification.py`):
// правило, которое сервер не понимает, не засчитывает ответ никому.

const MAX_ANSWER_LENGTH = 512
const NUMERIC = /^[+-]?(?:[0-9]+(?:[.,][0-9]+)?|[.,][0-9]+)$/
/** Типы, которые понимает сервер, но не умеет описать задание на перевод. */
const UNTRANSLATABLE_TYPES = new Set(['one_of', 'number'])

const toNumber = (value) => {
  const raw = typeof value === 'number' || typeof value === 'string' ? String(value).trim() : ''
  return NUMERIC.test(raw) ? Number(raw.replace(',', '.')) : NaN
}
const isVariant = (value) =>
  (typeof value === 'string' || Number.isFinite(value)) &&
  [...String(value)].length <= MAX_ANSWER_LENGTH &&
  String(value).normalize('NFKD').replace(/[\p{M}\s.,;:!?«»“”„‘’"'–—-]/gu, '') !== ''

const RULE_CHECKS = {
  any: () => true,
  any_number: () => true,
  exact: ({ value }) => isVariant(value),
  exact_any: (rule) => {
    const variants = decode(own(rule, 'values') ? rule.values : rule.value)
    return Array.isArray(variants) && variants.length > 0 && variants.every(isVariant)
  },
  number: ({ value }) => Number.isFinite(toNumber(value)),
  any_text: ({ value }) => {
    const config = value == null || value === '' ? {} : decode(value)
    if (!isObject(config)) return false
    const minimum = own(config, 'min_length') ? String(config.min_length) : '1'
    return /^[0-9]+$/.test(minimum) && Number(minimum) >= 1 && Number(minimum) <= MAX_ANSWER_LENGTH
  },
  range: ({ value }) => {
    const config = decode(value)
    return isObject(config) && Math.ceil(toNumber(config.min)) <= toNumber(config.max)
  },
  approx: ({ value }) => {
    const config = decode(value)
    return isObject(config) && Number.isFinite(toNumber(config.target)) && toNumber(config.tolerance) > 0
  },
}
RULE_CHECKS.one_of = RULE_CHECKS.exact_any

/** Правило ответа как есть либо отказ. Отсутствие правила — не `any`. */
function requireEditorPattern(pattern, { translation = false } = {}) {
  if (!isObject(pattern) || typeof pattern.type !== 'string' || !own(RULE_CHECKS, pattern.type)) fail('missing_or_unsupported_rule')
  if (translation && UNTRANSLATABLE_TYPES.has(pattern.type)) fail('unsupported_translation_rule')
  let valid = false
  try { valid = RULE_CHECKS[pattern.type](pattern) } catch { /* битый JSON в value */ }
  if (!valid) fail('malformed_answer_rule')
  return pattern
}

/**
 * Правила ответа локальных квестов перед записью на прод. Вся партия — до первой
 * записи: подставленное `any` затёрло бы на проде настоящее правило. `intro` —
 * заливщик пишет правило и у вступления; `partial` — снимок несёт только меняемые
 * поля, и шаг без ключа `answer_pattern` правила на проде не трогает.
 */
function requireQuestRules(quests, { intro = false, partial = false } = {}) {
  const check = (step, label) => {
    if (partial && !own(step, 'answer_pattern')) return
    try { requireEditorPattern(step.answer_pattern) } catch (error) {
      throw new ExpectedFailureError(`${label}: ${error.message} — на прод ничего не записано`)
    }
  }
  for (const quest of quests) {
    if (intro && quest.intro) check(quest.intro, `${quest.quest_id}, вступление`)
    for (const [index, step] of (quest.steps || []).entries()) check(step, `${quest.quest_id}, шаг ${index + 1} (${step.step_id})`)
  }
}

// ===================== Публичный бандл =====================

function parseBundleSteps(bundle) {
  let steps
  try { steps = decode(bundle.steps) } catch { fail('invalid_bundle_steps') }
  if (!Array.isArray(steps)) fail('invalid_bundle_steps')
  return steps
}

/** Публичный бандл без ключей ответа — даже если сервер до переключения их ещё отдаёт. */
function metadataOnly(bundle) {
  if (!isObject(bundle)) return bundle
  const strip = (row) => (isObject(row) ? Object.fromEntries(Object.entries(row).filter(([key]) => !RULE_KEYS.includes(key))) : row)
  const result = { ...bundle }
  if (bundle.intro) result.intro = strip(bundle.intro)
  if (bundle.steps) result.steps = parseBundleSteps(bundle).map(strip)
  return result
}

/** Шаги публичного бандла (вступление первым) после проверки, что это тот квест и его источник. */
function publicRows(bundle, questId) {
  if (!isObject(bundle) || bundle.quest_id !== questId || !isId(bundle.id)) fail('bundle_identity')
  if (!bundle.source_locale || bundle.content_locale !== bundle.source_locale) fail('bundle_locale')
  const steps = parseBundleSteps(bundle)
  if (steps.some((step) => !isObject(step) || step.is_intro !== false)) fail('invalid_roles')
  if (bundle.intro != null && (!isObject(bundle.intro) || bundle.intro.is_intro !== true)) fail('invalid_roles')
  const rows = [...(bundle.intro ? [bundle.intro] : []), ...steps]
  if (!rows.length || rows.length > MAX_STEPS) fail('invalid_step_count')
  if (rows.some((row) => !isId(row.id) || !row.step_id || !Number.isSafeInteger(row.order))) fail('invalid_step_identity')
  if (new Set(rows.map((row) => row.id)).size !== rows.length || new Set(rows.map((row) => row.step_id)).size !== rows.length) fail('invalid_step_identity')
  return rows
}

// ===================== Staff-список шагов =====================

/** `next` ведёт на тот же origin, тот же квест и ровно на следующую страницу — иначе токен ушёл бы не туда. */
function nextPageEndpoint(next, origin, questPk, page) {
  let url
  try { url = new URL(next, origin) } catch { fail('invalid_staff_pagination') }
  if (url.origin !== origin || url.username || url.password || url.hash || url.pathname !== STAFF_PATH) fail('untrusted_staff_pagination')
  const params = [...url.searchParams]
  const expected = (key, value) =>
    key === 'quest' ? value === String(questPk) : key === 'page' ? value === String(page) : PAGE_SIZE_PARAMS.includes(key) && value === String(PAGE_SIZE)
  if (new Set(params.map(([key]) => key)).size !== params.length || !params.every(([key, value]) => expected(key, value))) fail('invalid_staff_pagination')
  if (!url.searchParams.has('quest') || !url.searchParams.has('page')) fail('invalid_staff_pagination')
  return `${url.pathname}${url.search}`
}

async function staffRows({ origin, questPk, readStaffPage }) {
  const rows = []
  const ids = new Set()
  let endpoint = `${STAFF_PATH}?quest=${questPk}&perPage=${PAGE_SIZE}`
  let total = null
  for (let page = 1; endpoint; page += 1) {
    const body = await readStaffPage(endpoint)
    if (!isObject(body) || !isId(body.count) || body.count > MAX_STEPS || !Array.isArray(body.results) || !body.results.length) fail('invalid_staff_page')
    if (total !== null && body.count !== total) fail('staff_count_changed')
    total = body.count
    for (const row of body.results) {
      if (!isObject(row) || !isId(row.id) || ids.has(row.id)) fail('invalid_staff_identity')
      if (own(row, 'quest') && row.quest !== questPk) fail('foreign_staff_step')
      // Учётная запись без прав редактора получает 200 и публичную форму шага.
      if (!own(row, 'answer_pattern')) fail('staff_rules_not_served (нужна учётная запись редактора)')
      try { requireEditorPattern(row.answer_pattern) } catch { fail(`invalid_staff_rule step ${row.id}`) }
      ids.add(row.id)
      rows.push(row)
    }
    if (rows.length > total || Boolean(body.next) !== rows.length < total) fail('incomplete_staff_steps')
    endpoint = body.next ? nextPageEndpoint(body.next, origin, questPk, page + 1) : null
  }
  return rows
}

// ===================== Сверка снимков =====================

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical)
  if (isObject(value)) return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]))
  return value
}
const digest = (value) => createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex')
const stepFields = (row) => Object.fromEntries(SOURCE_FIELDS.map((key) => [key, row[key]]))
const orderOf = (rows) => rows.filter((row) => !row.is_intro).map((row) => row.order).join()

async function readSnapshot({ questId, origin, readPublicBundle, readStaffPage }) {
  const bundle = await readPublicBundle(questId)
  const rows = publicRows(bundle, questId)
  const staff = await staffRows({ origin, questPk: bundle.id, readStaffPage })
  const byId = new Map(staff.map((row) => [row.id, row]))
  if (rows.length !== staff.length || rows.some((row) => !byId.has(row.id))) fail('staff_membership_mismatch')
  // Сравнивается ряд `order`, а не id: шаги с равным order БД и бандл вправе поставить по-разному.
  if (orderOf(rows) !== orderOf(staff)) fail('staff_order_mismatch')
  const changed = rows.find((row) => digest(stepFields(row)) !== digest(stepFields(byId.get(row.id))))
  if (changed) fail(`staff_step_mismatch step ${changed.id}`)
  return {
    bundle,
    byId,
    publicDigest: digest([bundle.id, bundle.title, bundle.source_locale, bundle.finale?.text ?? null, rows.map(stepFields)]),
    staffDigest: digest(staff.map((row) => [stepFields(row), row.answer_pattern])),
  }
}

/**
 * Публичный бандл квеста с правилами ответа из staff-списка.
 *
 * `confirm` (по умолчанию) читает оба источника второй раз и отказывает, если
 * что-то изменилось: общей ревизии у двух ручек нет, а по этим данным потом
 * пишут. Это окно стабильности, не атомарный снимок — свежесть перед записью
 * вызывающий проверяет сам. Читающему скану второй снимок ничего не добавляет:
 * правило и текст шага приходят одной строкой staff-ответа.
 */
async function readEditorQuestSource({ confirm = true, ...reader }) {
  try {
    const first = await readSnapshot(reader)
    const last = confirm ? await readSnapshot(reader) : first
    if (first.publicDigest !== last.publicDigest) fail('public_source_changed')
    if (first.staffDigest !== last.staffDigest) fail('staff_source_changed')
    const withRule = (row) => ({ ...row, answer_pattern: last.byId.get(row.id).answer_pattern })
    const { bundle } = last
    return { ...bundle, intro: bundle.intro ? withRule(bundle.intro) : null, steps: parseBundleSteps(bundle).map(withRule) }
  } catch (error) {
    // 404 публичного бандла вызывающий отличает по statusCode — его не заворачиваем.
    if (!(error instanceof ExpectedFailureError) || error.statusCode) throw error
    throw new ExpectedFailureError(`${reader.questId}: ${error.message}`)
  }
}

module.exports = { metadataOnly, readEditorQuestSource, requireEditorPattern, requireQuestRules }
