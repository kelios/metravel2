// #5331: every published translation replaces the whole document. Compare the
// actual admin GET, including metadata/stale flags, not the content-only digest.
const crypto = require('crypto')
const { ExpectedFailureError } = require('../cli-contract')
const { sourceDigest } = require('./checks')
const { sourceFromBundle } = require('./task')

const canonicalize = (value) => Array.isArray(value) ? value.map(canonicalize)
  : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonicalize(value[key])]))
    : value
const snapshotDigest = (document) => crypto.createHash('sha256')
  .update(JSON.stringify(canonicalize(document))).digest('hex')

class FreshnessError extends ExpectedFailureError {}

// Both status and GET may catch stale flags. A newer GET cannot hide an older
// reported problem. Patch emulation supplies expected stale IDs via status.
function patchFreshnessProblems({ accepted, statusRow, expected = [], source }) {
  const stale = [...new Set([...(statusRow.stale_step_ids || []),
    ...accepted.steps.filter((step) => step.stale === true).map((step) => step.step_id)])].sort((a, b) => a - b)
  const expectedIds = [...expected].sort((a, b) => a - b)
  const problems = []
  if (stale.join(',') !== expectedIds.join(',')) {
    problems.push(`б: устаревшие шаги [${stale.join(', ')}] ≠ шаги патча [${expectedIds.join(', ')}]`)
  }
  const have = new Set(accepted.steps.map((step) => step.step_id))
  const missing = [...new Set([...(statusRow.missing_step_ids || []),
    ...(source?.steps || []).filter((step) => !have.has(step.step_id)).map((step) => step.step_id)])]
  if (missing.length) problems.push(`б: в переводе нет шагов [${missing.join(', ')}]`)
  if (statusRow.finale === 'missing' || statusRow.finale === 'stale') problems.push(`б: финал перевода ${statusRow.finale}`)
  else if (accepted.finale?.stale === true) problems.push('б: финал перевода stale')
  else if (source?.finale && !accepted.finale) problems.push('б: финал перевода missing')
  return problems
}

// A human-reviewed upload may intentionally repair stale translated steps and
// the finale, but must never silently bless a stale step outside its plan.
function reviewedFreshnessProblems({ accepted, translatedIds, force }) {
  if (!accepted) return []
  const allowed = new Set(translatedIds)
  const unreviewed = accepted.steps.filter((step) => step.stale === true &&
    (!allowed.has(step.step_id) || (!force && step.origin === 'human')))
  return unreviewed.length ? [`непроверенные устаревшие шаги [${unreviewed.map((step) => step.step_id).join(', ')}]`] : []
}

// prepare reads a full admin snapshot before normalizing its existing text.
function verifyPreparedSnapshot({ task, accepted, quest, locale }) {
  if (!/^[a-f0-9]{64}$/.test(task.accepted_sha256 || '')) {
    throw new FreshnessError(`${quest} → ${locale}: в задании нет снимка перевода — prepare заново с токеном администратора, PUT не выполнен`)
  }
  if (task.accepted_sha256 !== snapshotDigest(accepted)) {
    throw new FreshnessError(`${quest} → ${locale}: перевод изменился после prepare — prepare заново, PUT не выполнен`)
  }
}

async function verifyFreshBeforePut({ api, quest, locale, questPk, accepted, source, check }) {
  const reject = (reason) => { throw new FreshnessError(`${quest} → ${locale}: ${reason} — prepare заново, PUT не выполнен`) }
  if (sourceDigest(sourceFromBundle(await api.getEditorBundle(quest))) !== sourceDigest(source)) {
    reject('русский источник изменился перед записью')
  }
  const current = await api.getTranslation(questPk, locale)
  if (snapshotDigest(current) !== snapshotDigest(accepted)) reject('перевод изменился перед записью')
  const problems = check(current)
  if (problems.length) reject(problems.join('; '))
}

module.exports = { FreshnessError, snapshotDigest, patchFreshnessProblems, reviewedFreshnessProblems, verifyPreparedSnapshot, verifyFreshBeforePut }
