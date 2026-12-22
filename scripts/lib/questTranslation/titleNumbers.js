'use strict'

/**
 * scripts/lib/questTranslation/titleNumbers.js
 * Срез порядкового номера из названий точек в опубликованных переводах (#5271).
 *
 * Номер точки рисует интерфейс, и из русских названий он убран патчем
 * «N. Название» → «Название». Патч делает устаревшим каждый такой шаг в четырёх
 * локалях, хотя переводить заново нечего: в переводе нужно срезать тот же
 * префикс. Здесь он срезается механически, а публикация без смысловой проверки
 * разрешена только гейтом (`verifyTitleNumberGate`), где все условия сразу:
 *
 *   а) русский источник шага изменился ровно на срез префикса: текущее название
 *      = `changes.title` патча, `before.title` = тот же текст с префиксом, а
 *      `source_hash` шага перевода — хеш источника с названием `before` (тот же
 *      расчёт, что `step_source_hash` бэкенда);
 *   б) устаревшие шаги пары = ровно шаги патча, недостающих шагов нет, финал
 *      актуален — запись отмечает актуальным весь перевод. Сводка статуса
 *      читается один раз на прогон, поэтому сверяются и признаки `stale` самого
 *      перевода, прочитанного перед записью: источник могли править между ними;
 *   в) перевод отличается только названиями шагов патча и только срезанным
 *      префиксом с тем же номером, что убран из источника; возврат префикса
 *      даёт принятый перевод байт в байт. Название перевода без номера
 *      (переводчик его не перенёс) остаётся как есть; название с другим номером
 *      или ручной перевод (`origin: human`) — обычный путь;
 *   г) структурные проверки не добавили отказов;
 *   д) в названиях шагов патча порядкового префикса не осталось.
 *
 * Что считается префиксом — `scripts/lib/questStepTitleNumber.js`, то же
 * определение, что у скана `quest:scan-step-numbering`.
 */

const fs = require('fs')
const path = require('path')

const { leadingOrdinal } = require('../questStepTitleNumber')
const { runStructuralChecks } = require('./checks')
const { matchesSourceHash } = require('./phraseFixes')
const { documentDigest } = require('./uiLabels')

const ROOT = path.resolve(__dirname, '..', '..', '..')
const asText = (value) => (typeof value === 'string' ? value : '')

/**
 * Принятый русский патч: `quest_id → Map(step_db_id → { step_id, before, after, number })`.
 * Запись — формат `apply-quest-patches.js` (`changes.title`) плюс `before.title`.
 * Патч обязан быть срезом префикса и ничем больше: иное поле или иная правка
 * названия — ошибка файла, а не повод для гейта.
 */
function indexTitlePatch(entries) {
  if (!Array.isArray(entries)) throw new Error('патч названий: нужен массив записей')
  const byQuest = new Map()
  for (const entry of entries) {
    const at = `патч ${entry && entry.quest_id}/${entry && entry.step_id}`
    if (!entry || !entry.quest_id || !Number.isInteger(entry.step_db_id)) throw new Error(`${at}: нужны quest_id и step_db_id`)
    const fields = Object.keys(entry.changes || {})
    if (fields.length !== 1 || fields[0] !== 'title') throw new Error(`${at}: патч названий меняет только title`)
    const before = entry.before && entry.before.title
    const after = entry.changes.title
    if (typeof before !== 'string' || typeof after !== 'string') throw new Error(`${at}: нет before.title или changes.title`)
    const ordinal = leadingOrdinal(before)
    if (!ordinal || ordinal.rest !== after) throw new Error(`${at}: «${before}» → «${after}» — не срез порядкового префикса`)
    if (!byQuest.has(entry.quest_id)) byQuest.set(entry.quest_id, new Map())
    byQuest.get(entry.quest_id).set(entry.step_db_id, { step_id: entry.step_id, before, after, number: ordinal.number })
  }
  return byQuest
}

function loadTitlePatch(filePath) {
  const absolute = path.resolve(ROOT, filePath)
  if (!fs.existsSync(absolute)) throw new Error(`патч ${filePath} не найден`)
  return indexTitlePatch(JSON.parse(fs.readFileSync(absolute, 'utf8')))
}

/**
 * Срез префикса в принятом переводе — только в названиях шагов патча.
 * @returns {{ translation, replacements, human: number[], foreign: object[], kept: number[] }}
 *   `replacements` — `{ step_id, field: 'title', offset: 0, from: префикс, to: '' }`;
 *   `human` — шаги ручного перевода с префиксом (не трогаются);
 *   `foreign` — шаги, где номер перевода не равен номеру, убранному из источника;
 *   `kept` — шаги, где в переводе префикса не было.
 */
function planTitleNumberFix({ accepted, patchSteps }) {
  const replacements = []
  const human = []
  const foreign = []
  const kept = []
  const steps = accepted.steps.map((step) => {
    const patched = patchSteps.get(step.step_id)
    if (!patched) return step
    const ordinal = leadingOrdinal(step.title)
    if (!ordinal) {
      kept.push(step.step_id)
      return step
    }
    if (ordinal.number !== patched.number) {
      foreign.push({ step_id: step.step_id, number: ordinal.number, expected: patched.number })
      return step
    }
    if (step.origin === 'human') {
      human.push(step.step_id)
      return step
    }
    replacements.push({ step_id: step.step_id, field: 'title', offset: 0, from: ordinal.prefix, to: '' })
    return { ...step, title: ordinal.rest }
  })
  return { translation: { ...accepted, steps }, replacements, human, foreign, kept }
}

/** Возврат срезанных префиксов: из исправленного перевода — принятый. */
function revertTitleNumbers(translation, replacements) {
  const prefixById = new Map(replacements.map((edit) => [edit.step_id, edit.from]))
  return {
    ...translation,
    steps: translation.steps.map((step) => (prefixById.has(step.step_id) ? { ...step, title: prefixById.get(step.step_id) + asText(step.title) } : step)),
  }
}

/** Источник с названиями патча: `side` — `before` или `after`. */
function sourceAtTitlePatch(source, patchSteps, side) {
  return {
    ...source,
    steps: source.steps.map((step) => {
      const patched = patchSteps.get(step.step_id)
      return patched ? { ...step, title: patched[side] } : step
    }),
  }
}

const structuralTask = ({ locale, source, translation }) => ({ locale, source, translate_step_ids: [], existing: translation })
const failureKey = (entry) => `${entry.check}:${entry.step_id}`

/**
 * Гейт записи без смысловой проверки. Пустой список — пару можно публиковать;
 * иначе каждая строка — условие, по которому пара уходит обычным путём
 * (`prepare` → переводчик → проверяющий).
 *
 * @param rawSteps    шаги бандла как есть (`rawSourceSteps`), текущий опубликованный RU
 * @param source      тот же источник в форме конвейера (`sourceFromBundle`)
 * @param statusRow   строка status API пары
 * @param accepted    опубликованный перевод (GET, с `source_hash` шагов)
 * @param patchSteps  шаги принятого патча квеста (`indexTitlePatch`)
 * @param plan        результат `planTitleNumberFix`
 */
function verifyTitleNumberGate({ locale, rawSteps, source, statusRow, accepted, patchSteps, plan, uiLabels }) {
  const problems = []
  const acceptedById = new Map(accepted.steps.map((step) => [step.step_id, step]))
  const candidateById = new Map(plan.translation.steps.map((step) => [step.step_id, step]))

  // (а) источник изменился ровно на срез префикса
  for (const [stepId, patched] of patchSteps) {
    const raw = rawSteps.get(stepId)
    const at = `шаг ${patched.step_id} (${stepId})`
    if (!raw) {
      problems.push(`а: ${at} нет в опубликованном источнике`)
      continue
    }
    if (raw.title !== patched.after) problems.push(`а: ${at}: русское название не равно принятому патчу`)
    const translated = acceptedById.get(stepId)
    if (translated && !matchesSourceHash({ ...raw, title: patched.before }, translated.source_hash)) {
      problems.push(`а: ${at}: перевод сделан не с названия before патча (source_hash не сходится) — источник менялся ещё чем-то`)
    }
  }

  // (б) устаревшие шаги = шаги патча
  const staleNow = accepted.steps.filter((step) => step.stale === true).map((step) => step.step_id)
  const stale = [...new Set([...(statusRow.stale_step_ids || []), ...staleNow])].sort((a, b) => a - b)
  const expected = [...patchSteps.keys()].filter((id) => acceptedById.has(id)).sort((a, b) => a - b)
  if (stale.join(',') !== expected.join(',')) {
    problems.push(`б: устаревшие шаги [${stale.join(', ')}] ≠ шаги патча [${expected.join(', ')}]`)
  }
  if ((statusRow.missing_step_ids || []).length) problems.push(`б: в переводе нет шагов [${statusRow.missing_step_ids.join(', ')}]`)
  if (statusRow.finale === 'missing' || statusRow.finale === 'stale') problems.push(`б: финал перевода ${statusRow.finale}`)
  else if (accepted.finale && accepted.finale.stale === true) problems.push('б: финал перевода stale')

  // (в) diff — только срезанный префикс с номером источника
  problems.push(...plan.human.map((id) => `в: шаг ${id}: ручной перевод (origin: human) с номером — правит человек`))
  problems.push(...plan.foreign.map((entry) => `в: шаг ${entry.step_id}: в переводе номер ${entry.number}, из источника убран ${entry.expected}`))
  for (const edit of plan.replacements) {
    const at = `в: шаг ${edit.step_id}`
    const patched = patchSteps.get(edit.step_id)
    const ordinal = leadingOrdinal(asText(acceptedById.get(edit.step_id) && acceptedById.get(edit.step_id).title))
    if (!patched || edit.field !== 'title') {
      problems.push(`${at}: правка вне названий шагов патча`)
      continue
    }
    if (!ordinal || ordinal.prefix !== edit.from || ordinal.number !== patched.number || edit.to !== '') {
      problems.push(`${at}: «${edit.from}» — не порядковый префикс ${patched.number} в начале названия`)
    }
  }
  if (documentDigest(revertTitleNumbers(plan.translation, plan.replacements)) !== documentDigest(accepted)) {
    problems.push('в: после возврата префиксов текст не совпадает с принятым переводом')
  }

  // (г) структурные проверки не добавили отказов
  const before = runStructuralChecks({
    task: structuralTask({ locale, source: sourceAtTitlePatch(source, patchSteps, 'before'), translation: accepted }),
    translation: accepted,
    uiLabels,
  }).filter((entry) => !entry.ok)
  const known = new Set(before.map(failureKey))
  const after = runStructuralChecks({
    task: structuralTask({ locale, source: sourceAtTitlePatch(source, patchSteps, 'after'), translation: plan.translation }),
    translation: plan.translation,
    uiLabels,
  })
  problems.push(...after.filter((entry) => !entry.ok && !known.has(failureKey(entry))).map((entry) => `г: добавлен отказ ${entry.check}: ${entry.detail}`))

  // (д) порядкового префикса в названиях шагов патча не осталось
  for (const [stepId, patched] of patchSteps) {
    const step = candidateById.get(stepId)
    if (step && leadingOrdinal(step.title)) problems.push(`д: шаг ${patched.step_id} (${stepId}): в названии остался порядковый номер`)
  }
  return problems
}

module.exports = {
  indexTitlePatch,
  loadTitlePatch,
  planTitleNumberFix,
  revertTitleNumbers,
  sourceAtTitlePatch,
  verifyTitleNumberGate,
}
