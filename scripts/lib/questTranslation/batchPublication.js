'use strict'

// #5421: batch receipt is evidence, not merely an HTTP 200. Only project the
// authored fields; server metadata must affirm freshness and preserve origin.
const { isTranslationVersion, isTranslationDocument } = require('./api')
const { ExpectedFailureError } = require('../cli-contract')
const { sourceFromBundle } = require('./task')
const { sourceDigest, STEP_FIELDS } = require('./checks')
const { snapshotDigest } = require('./writeFreshness')

const record = value => Boolean(value && typeof value === 'object' && !Array.isArray(value))
// DRF TranslationTextField inherits CharField(trim_whitespace=True), which
// uses Python str.strip(), not JavaScript's slightly different whitespace set.
const isDrfWhitespace = code => (code >= 0x09 && code <= 0x0d)
  || (code >= 0x1c && code <= 0x20) || code === 0x85 || code === 0xa0 || code === 0x1680
  || (code >= 0x2000 && code <= 0x200a) || code === 0x2028 || code === 0x2029
  || code === 0x202f || code === 0x205f || code === 0x3000
const trimDrf = value => {
  let start = 0
  let end = value.length
  while (start < end && isDrfWhitespace(value.charCodeAt(start))) start++
  while (end > start && isDrfWhitespace(value.charCodeAt(end - 1))) end--
  return value.slice(start, end)
}
const projectDocument = (document, text) => ({
  title: text(document.title),
  status: document.status,
  finale: document.finale ? { text: text(document.finale.text) } : null,
  steps: document.steps.map(step => ({
    step_id: step.step_id,
    ...Object.fromEntries(STEP_FIELDS.map(field => [field, text(step[field])])),
    origin: step.origin,
    answer_variants: step.answer_variants.map(text),
  })).sort((a, b) => a.step_id - b.step_id),
})

function isFreshPublishedDocument(document, source) {
  if (!isTranslationDocument(document, { server: true }) || document.status !== 'published' ||
      document.steps.some(step => step.stale !== false) || (document.finale && document.finale.stale !== false)) return false
  if (!source) return true
  const actual = document.steps.map(step => step.step_id).sort((a, b) => a - b)
  const expected = source.steps.map(step => step.step_id).sort((a, b) => a - b)
  return Boolean(document.finale) === Boolean(source.finale) && actual.length === expected.length &&
    actual.every((id, index) => id === expected[index])
}

function matchesPublishedDocument(actual, expected, source) {
  const planned = expected && { ...expected, status: 'published' }
  return isFreshPublishedDocument(actual, source) && isTranslationDocument(planned) &&
    snapshotDigest(projectDocument(actual, value => value)) === snapshotDigest(projectDocument(planned, trimDrf))
}

function verifyBatchReceipt(receipt, cityId, plans) {
  const ambiguous = () => {
    throw new ExpectedFailureError('неполное подтверждение batch PUT — результат неизвестен, проверьте сервер; повтор не выполнялся')
  }
  if (!record(receipt) || receipt.city_id !== cityId || !Array.isArray(receipt.translations) ||
      receipt.translations.length !== plans.length || !Array.isArray(receipt.city_names) || receipt.city_names.length) ambiguous()

  const expected = new Map(plans.map(plan => [plan.locale, plan]))
  const seen = new Set()
  for (const entry of receipt.translations) {
    if (!record(entry) || !expected.has(entry.locale) || seen.has(entry.locale) ||
        !isTranslationVersion(entry.version) || typeof entry.changed !== 'boolean') ambiguous()
    seen.add(entry.locale)
    const plan = expected.get(entry.locale)
    // This CLI never writes city_names. Locale fences are independent:
    // changed=false retains its expected token even if another locale changes.
    if (!isTranslationVersion(plan.expected_version) || entry.changed === (entry.version === plan.expected_version) ||
        !matchesPublishedDocument(entry.document, plan.document)) ambiguous()
  }
}

function sourceForBatch(bundle) {
  try {
    const source = sourceFromBundle(bundle)
    if (typeof source.title !== 'string' || !source.title.trim() || !source.steps.length ||
        !source.steps.every(step => Number.isSafeInteger(step.step_id) && step.step_id > 0)) throw new Error('incomplete source')
    return source
  } catch {
    throw new ExpectedFailureError('неполный или повреждённый русский источник — batch PUT не выполнен')
  }
}

function canonicalCity(bundle) {
  const id = bundle?.city?.id
  const name = bundle?.city?.name_canonical
  return Number.isSafeInteger(id) && id > 0 && typeof name === 'string' && name.trim()
    ? { id, name }
    : null
}

function matchesTaskIdentity(task, bundle, quest, locale) {
  const city = canonicalCity(bundle)
  return Boolean(city && Number.isSafeInteger(bundle.id) && bundle.id > 0 &&
    bundle.quest_id === quest && task?.quest?.id === bundle.id && task.quest.quest_id === quest &&
    task.quest.city === city.name && task.locale === locale)
}

function verifyBatchSource(bundle, quest, plans) {
  // Caller reads once for the whole ready set, AFTER obtaining every locale's
  // token. Server CAS also binds this source/city to close the final race.
  const digest = sourceDigest(sourceForBatch(bundle))
  const city = canonicalCity(bundle)
  if (!city || plans.some(plan => !matchesTaskIdentity(plan.task, bundle, quest, plan.locale) ||
      plan.cityId !== city.id || sourceDigest(plan.task.source) !== digest)) {
    throw new ExpectedFailureError('русский источник или город изменился перед batch PUT — prepare заново, запись не выполнена')
  }
  return { questPk: bundle.id, cityId: city.id }
}

module.exports = { sourceForBatch, canonicalCity, matchesTaskIdentity, isFreshPublishedDocument, matchesPublishedDocument, verifyBatchReceipt, verifyBatchSource }
