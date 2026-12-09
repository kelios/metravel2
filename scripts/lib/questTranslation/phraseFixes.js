'use strict'

/**
 * scripts/lib/questTranslation/phraseFixes.js
 * Перенос принятой правки русского текста в опубликованные переводы словарём
 * фраз (#3800).
 *
 * Правка источника, повторяющаяся в сотнях шагов одной формулой («нажми «Далее»»
 * → «продолжай маршрут» на 365 точках по желанию), делает устаревшими ~1100 пар
 * «шаг + локаль». Прогон каждой через переводчика и проверяющего — сотни агентов
 * ради одной фразы. Здесь фраза перевода меняется по словарю локали, который
 * один раз проверяет переводчик, а публикация без смысловой проверки пары
 * разрешена только гейтом (`verifyPhraseFixGate`), где все условия сразу:
 *
 *   а) русский источник шага изменился ровно на diff принятого патча: текущие
 *      поля = `changes`, а `source_hash` перевода — хеш источника с полями
 *      `before` (тот же расчёт, что `step_source_hash` бэкенда);
 *   б) устаревшие шаги пары = ровно шаги патча, финал и состав шагов актуальны;
 *   в) diff перевода — только применения словаря: каждое — совпадение записи
 *      словаря на своём месте, их число в поле = числу убранных из источника
 *      кнопок, обратная подстановка даёт принятый перевод байт в байт;
 *   г) структурные проверки не добавили отказов;
 *   д) в исправленных полях не осталось упоминания кнопки «Далее» на локали.
 *
 * Пара, не прошедшая гейт, идёт обычным путём (prepare → переводчик →
 * проверяющий); причина — в отчёте `quest:translate -- fix-phrases`.
 */

const crypto = require('crypto')
const fs = require('fs')
const path = require('path')

const { runStructuralChecks } = require('./checks')
const { documentDigest, quotedLabels, revertReplacements } = require('./uiLabels')

const ROOT = path.resolve(__dirname, '..', '..', '..')
const PHRASE_FIELDS = ['story', 'task', 'hint']
// Поля, по которым бэкенд считает `source_hash` шага (`step_source_hash`).
const HASHED_FIELDS = ['title', 'location', 'story', 'task', 'hint']
const SOURCE_BUTTON = '«Далее»'

const asText = (value) => (typeof value === 'string' ? value : '')
const sha256 = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex')
const fold = (value) => asText(value).normalize('NFC').toLocaleLowerCase().trim()
const countOf = (text, needle) => asText(text).split(needle).length - 1

/** `json.dumps(value, ensure_ascii=False)` Python: разделители `, ` и `: `, порядок ключей как есть. */
function pythonDumps(value, compact = false) {
  const [item, pair] = compact ? [',', ':'] : [', ', ': ']
  if (Array.isArray(value)) return `[${value.map((entry) => pythonDumps(entry, compact)).join(item)}]`
  if (value && typeof value === 'object') {
    return `{${Object.entries(value).map(([key, entry]) => `${JSON.stringify(key)}${pair}${pythonDumps(entry, compact)}`).join(item)}}`
  }
  return JSON.stringify(value === undefined ? null : value)
}

/**
 * Каким текстом `answer_pattern` мог лежать в базе. Публичный API отдаёт его
 * разобранным (а `value` не-строкой — сериализованным заново), поэтому сырой
 * текст восстанавливается перебором: запись через admin-API (`json.dumps` с
 * разделителями по умолчанию), компактная запись, пустое поле.
 */
function rawPatternCandidates(pattern) {
  if (pattern === null || pattern === undefined || pattern === '') return [null, '']
  if (typeof pattern === 'string') return [pattern]
  const variants = [pattern]
  if (typeof pattern.value === 'string') {
    try {
      const parsed = JSON.parse(pattern.value)
      if (parsed && typeof parsed === 'object') variants.push({ ...pattern, value: parsed })
    } catch {
      // value — обычная строка, другой формы у неё нет
    }
  }
  return [...new Set(variants.flatMap((variant) => [pythonDumps(variant), pythonDumps(variant, true)]))]
}

/** `step_source_hash` бэкенда для полей шага и сырого `answer_pattern`. */
const stepSourceHash = (step, rawPattern) =>
  sha256(JSON.stringify([...HASHED_FIELDS.map((field) => (step[field] === undefined ? null : step[field])), rawPattern]))

/** Совпадает ли хеш источника `step` с `sourceHash` хотя бы при одной форме `answer_pattern`. */
const matchesSourceHash = (step, sourceHash) =>
  Boolean(sourceHash) && rawPatternCandidates(step.answer_pattern).some((raw) => stepSourceHash(step, raw) === sourceHash)

/** Шаги бандла как есть (без приведения `null` → `''`): так их хеширует бэкенд. */
function rawSourceSteps(bundle) {
  const raw = Array.isArray(bundle.steps) ? bundle.steps : JSON.parse(bundle.steps || '[]')
  const byId = new Map()
  for (const step of [...(bundle.intro ? [bundle.intro] : []), ...raw]) {
    if (step && Number.isInteger(step.id) && !byId.has(step.id)) byId.set(step.id, step)
  }
  return byId
}

/**
 * Принятый русский патч квеста: `step_db_id → { step_id, fields: { поле: { before, after } } }`.
 * Запись патча — формат `apply-quest-patches.js` (`changes`) плюс `before` по тем же полям.
 */
function indexAcceptedPatch(entries) {
  const byQuest = new Map()
  for (const entry of entries) {
    const fields = {}
    for (const [field, after] of Object.entries(entry.changes || {})) {
      if (!PHRASE_FIELDS.includes(field)) throw new Error(`патч ${entry.quest_id}/${entry.step_id}: поле ${field} вне ${PHRASE_FIELDS.join(', ')}`)
      if (!entry.before || typeof entry.before[field] !== 'string') throw new Error(`патч ${entry.quest_id}/${entry.step_id}: нет before.${field}`)
      fields[field] = { before: entry.before[field], after }
    }
    if (!byQuest.has(entry.quest_id)) byQuest.set(entry.quest_id, new Map())
    byQuest.get(entry.quest_id).set(entry.step_db_id, { step_id: entry.step_id, fields })
  }
  return byQuest
}

/** Словарь локали: записи `{ from: регэксп, to: замена }`; `$1…$9` — группы, `$^1` — группа с заглавной буквы. */
function compilePhraseDict(dict) {
  if (!dict || !Array.isArray(dict.entries) || !dict.entries.length) throw new Error('словарь фраз: нет entries')
  if (!dict.locale) throw new Error('словарь фраз: нет locale')
  return {
    ...dict,
    entries: dict.entries.map((entry, index) => {
      if (typeof entry.from !== 'string' || typeof entry.to !== 'string') throw new Error(`словарь фраз: запись ${index} без from/to`)
      return { ...entry, index, re: new RegExp(entry.from, 'gu') }
    }),
  }
}

function loadPhraseDict(filePath) {
  const absolute = path.resolve(ROOT, filePath)
  const dict = compilePhraseDict(JSON.parse(fs.readFileSync(absolute, 'utf8')))
  const patchFile = dict.patch ? path.resolve(ROOT, dict.patch) : null
  if (!patchFile || !fs.existsSync(patchFile)) throw new Error(`словарь фраз: принятый русский патч ${dict.patch || '(не указан)'} не найден`)
  return { dict, patch: indexAcceptedPatch(JSON.parse(fs.readFileSync(patchFile, 'utf8'))) }
}

const upperFirst = (text) => text.replace(/^(\P{L}*)(\p{L})/u, (_match, lead, letter) => lead + letter.toLocaleUpperCase())

function expand(template, match) {
  return template.replace(/\$(\^?)(\d|&)/g, (_token, upper, group) => {
    const value = (group === '&' ? match[0] : match[Number(group)]) || ''
    return upper ? upperFirst(value) : value
  })
}

/** Применения словаря к тексту: раньше стоящая в словаре запись побеждает на пересечении. */
function matchDict(text, dict) {
  const taken = []
  for (const entry of dict.entries) {
    for (const match of text.matchAll(entry.re)) {
      const start = match.index
      const end = start + match[0].length
      if (end === start || taken.some((other) => start < other.end && other.start < end)) continue
      taken.push({ start, end, from: match[0], to: expand(entry.to, match), entry: entry.index })
    }
  }
  return taken.sort((a, b) => a.start - b.start)
}

/**
 * Замена фраз словаря в принятом переводе — только в полях, которые меняет
 * русский патч, и только в шагах патча. Шаги `origin: human` не трогаются.
 * @returns {{ translation: object, replacements: object[], human: number[] }}
 */
function planPhraseFix({ accepted, patchSteps, dict }) {
  const replacements = []
  const human = []
  const steps = accepted.steps.map((step) => {
    const patched = patchSteps.get(step.step_id)
    if (!patched) return step
    if (step.origin === 'human') {
      human.push(step.step_id)
      return step
    }
    const fixed = { ...step }
    for (const field of Object.keys(patched.fields)) {
      const text = asText(step[field])
      const edits = matchDict(text, dict)
      if (!edits.length) continue
      let out = ''
      let cursor = 0
      for (const edit of edits) {
        out += text.slice(cursor, edit.start)
        replacements.push({ step_id: step.step_id, field, offset: out.length, from: edit.from, to: edit.to, entry: edit.entry })
        out += edit.to
        cursor = edit.end
      }
      fixed[field] = out + text.slice(cursor)
    }
    return fixed
  })
  return { translation: { ...accepted, steps }, replacements, human }
}

/** Упоминания кнопки «Далее» на локали: цитата подписи или фраза из `residual` словаря. */
function buttonMentions(text, { label, residual = [] }) {
  const found = quotedLabels(text).filter((quote) => fold(quote.core) === fold(label)).map((quote) => quote.core)
  for (const pattern of residual) found.push(...[...asText(text).matchAll(new RegExp(pattern, 'gu'))].map((match) => match[0]))
  return found
}

const structuralTask = ({ locale, source, translation }) => ({ locale, source, translate_step_ids: [], existing: translation })
const failureKey = (entry) => `${entry.check}:${entry.step_id}`

/** Источник с полями патча: `side` — `before` или `after`. */
function sourceAtPatch(source, patchSteps, side) {
  return {
    ...source,
    steps: source.steps.map((step) => {
      const patched = patchSteps.get(step.step_id)
      if (!patched) return step
      const values = Object.fromEntries(Object.entries(patched.fields).map(([field, pair]) => [field, pair[side]]))
      return { ...step, ...values }
    }),
  }
}

/**
 * Гейт записи без смысловой проверки. Пустой список — пару можно публиковать;
 * иначе каждая строка — условие, по которому пара уходит обычным путём.
 *
 * @param rawSteps    шаги бандла как есть (`rawSourceSteps`), текущий опубликованный RU
 * @param source      тот же источник в форме конвейера (`sourceFromBundle`)
 * @param statusRow   строка status API пары
 * @param accepted    опубликованный перевод (GET, с `source_hash` шагов)
 * @param patchSteps  шаги принятого патча квеста (`indexAcceptedPatch`)
 * @param plan        результат `planPhraseFix`
 * @param button      `{ label, residual }` — подпись «Далее» на локали и фразы-упоминания
 */
function verifyPhraseFixGate({ locale, rawSteps, source, statusRow, accepted, patchSteps, dict, plan, button, uiLabels }) {
  const problems = []
  const acceptedById = new Map(accepted.steps.map((step) => [step.step_id, step]))
  const candidateById = new Map(plan.translation.steps.map((step) => [step.step_id, step]))

  // (а) источник изменился ровно на патч
  for (const [stepId, patched] of patchSteps) {
    const raw = rawSteps.get(stepId)
    const at = `шаг ${patched.step_id} (${stepId})`
    if (!raw) {
      problems.push(`а: ${at} нет в опубликованном источнике`)
      continue
    }
    const drift = Object.entries(patched.fields).filter(([field, pair]) => raw[field] !== pair.after).map(([field]) => field)
    if (drift.length) problems.push(`а: ${at}: русский ${drift.join(', ')} не равен принятому патчу`)
    const before = { ...raw, ...Object.fromEntries(Object.entries(patched.fields).map(([field, pair]) => [field, pair.before])) }
    const translated = acceptedById.get(stepId)
    if (translated && !matchesSourceHash(before, translated.source_hash)) {
      problems.push(`а: ${at}: перевод сделан не с текста before патча (source_hash не сходится) — источник менялся ещё чем-то`)
    }
  }

  // (б) устаревшие шаги = шаги патча
  const stale = [...new Set(statusRow.stale_step_ids || [])].sort((a, b) => a - b)
  const expected = [...patchSteps.keys()].filter((id) => acceptedById.has(id)).sort((a, b) => a - b)
  if (stale.join(',') !== expected.join(',')) {
    problems.push(`б: устаревшие шаги [${stale.join(', ')}] ≠ шаги патча [${expected.join(', ')}]`)
  }
  if ((statusRow.missing_step_ids || []).length) problems.push(`б: в переводе нет шагов [${statusRow.missing_step_ids.join(', ')}]`)
  if (statusRow.finale === 'missing' || statusRow.finale === 'stale') problems.push(`б: финал перевода ${statusRow.finale}`)

  // (в) diff — только применения словаря, по одному на убранную из источника кнопку
  problems.push(...plan.human.map((id) => `в: шаг ${id}: ручной перевод (origin: human) — правит человек`))
  for (const edit of plan.replacements) {
    const at = `в: шаг ${edit.step_id}, ${edit.field}`
    const patched = patchSteps.get(edit.step_id)
    const entry = dict.entries[edit.entry]
    if (!patched || !patched.fields[edit.field] || !entry) {
      problems.push(`${at}: замена вне полей патча`)
      continue
    }
    const shift = plan.replacements
      .filter((other) => other.step_id === edit.step_id && other.field === edit.field && other.offset < edit.offset)
      .reduce((sum, other) => sum + other.to.length - other.from.length, 0)
    const sticky = new RegExp(entry.re.source, 'uy')
    sticky.lastIndex = edit.offset - shift
    const match = sticky.exec(asText(acceptedById.get(edit.step_id)[edit.field]))
    if (!match || match[0] !== edit.from || expand(entry.to, match) !== edit.to) {
      problems.push(`${at}: «${edit.from}» → «${edit.to}» не совпадение записи словаря на своём месте`)
    }
  }
  for (const [stepId, patched] of patchSteps) {
    if (!candidateById.has(stepId) || plan.human.includes(stepId)) continue
    for (const [field, pair] of Object.entries(patched.fields)) {
      const removed = countOf(pair.before, SOURCE_BUTTON) - countOf(pair.after, SOURCE_BUTTON)
      const applied = plan.replacements.filter((edit) => edit.step_id === stepId && edit.field === field).length
      if (applied !== removed) {
        problems.push(`в: шаг ${patched.step_id} (${stepId}), ${field}: словарь применён ${applied} раз, из источника убрано кнопок ${removed}`)
      }
    }
  }
  if (documentDigest(revertReplacements(plan.translation, plan.replacements)) !== documentDigest(accepted)) {
    problems.push('в: после обратной подстановки текст не совпадает с принятым переводом')
  }

  // (г) структурные проверки не добавили отказов
  const before = runStructuralChecks({
    task: structuralTask({ locale, source: sourceAtPatch(source, patchSteps, 'before'), translation: accepted }),
    translation: accepted,
    uiLabels,
  }).filter((entry) => !entry.ok)
  const known = new Set(before.map(failureKey))
  const after = runStructuralChecks({
    task: structuralTask({ locale, source: sourceAtPatch(source, patchSteps, 'after'), translation: plan.translation }),
    translation: plan.translation,
    uiLabels,
  })
  problems.push(...after.filter((entry) => !entry.ok && !known.has(failureKey(entry))).map((entry) => `г: добавлен отказ ${entry.check}: ${entry.detail}`))

  // (д) кнопки «Далее» в исправленных полях не осталось
  for (const [stepId, patched] of patchSteps) {
    const step = candidateById.get(stepId)
    if (!step) continue
    for (const field of Object.keys(patched.fields)) {
      const left = buttonMentions(step[field], button)
      if (left.length) problems.push(`д: шаг ${patched.step_id} (${stepId}), ${field}: осталась кнопка ${left.map((text) => `«${text}»`).join(', ')}`)
    }
  }
  return problems
}

module.exports = {
  PHRASE_FIELDS,
  buttonMentions,
  compilePhraseDict,
  indexAcceptedPatch,
  loadPhraseDict,
  matchesSourceHash,
  planPhraseFix,
  pythonDumps,
  rawPatternCandidates,
  rawSourceSteps,
  sourceAtPatch,
  stepSourceHash,
  verifyPhraseFixGate,
}
