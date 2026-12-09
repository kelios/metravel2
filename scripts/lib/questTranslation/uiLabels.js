'use strict'

/**
 * scripts/lib/questTranslation/uiLabels.js
 * Подписи кнопок мастера в тексте перевода квеста (#3799).
 *
 * Русский источник цитирует кнопку («Нажми «Начать квест»»), перевод обязан
 * процитировать ту подпись, которую игрок видит на экране на своём языке
 * (`ui_labels[].target`). Когда интерфейс переименовывает кнопку, уже
 * опубликованные переводы продолжают звать прежнюю подпись: так в PL-интро
 * ~119 квестов осталось «Rozpocznij zadanie» после #3372 («Rozpocznij quest»).
 *
 * Здесь три вещи: проверка «цитата кнопки = target» (её зовёт
 * `runStructuralChecks`), детерминированная замена прежней подписи на
 * действующую (`planUiLabelFix`) и доказательство, что замена ничего, кроме
 * подписи, не тронула (`verifyUiLabelOnlyDiff`): обратная подстановка
 * возвращает принятый текст байт в байт, значит смысловой вердикт, вынесенный
 * по принятому тексту, остаётся в силе.
 */

const crypto = require('crypto')

const LABEL_FIELDS = ['story', 'task', 'hint']
const COMPARED_STEP_FIELDS = ['title', 'location', 'story', 'task', 'hint', 'poi_opening_hours', 'poi_ticket_price']

// Кавычки всех пяти локалей: «ёлочки» (ru/be/uk), „…” (pl), “…” и ‘…’ (en), прямые.
const LABEL_QUOTED = /«([^«»\n]*)»|„([^„“”"\n]*)[“”"]|“([^“”\n]*)”|‘([^‘’\n]*)’|"([^"\n]*)"/g
// «tap “Next.”»: точка внутри кавычек — пунктуация фразы, а не часть подписи.
const TRAILING_PUNCTUATION = /[\s.,;:!?…]+$/u

const asText = (value) => (typeof value === 'string' ? value : '')
const foldLabel = (value) => asText(value).normalize('NFC').toLocaleLowerCase().replace(/\s+/g, ' ').trim()

/** Цитаты текста: позиция ядра (подпись без пробелов и хвостовой пунктуации) и само ядро. */
function quotedLabels(text) {
  const source = asText(text)
  return [...source.matchAll(LABEL_QUOTED)].map((match) => {
    const inner = match.slice(1).find((group) => group !== undefined) || ''
    const lead = inner.length - inner.trimStart().length
    const core = inner.trim().replace(TRAILING_PUNCTUATION, '')
    const start = match.index + 1 + lead
    return { start, end: start + core.length, core }
  })
}

const countLabel = (quotes, label) => quotes.filter((quote) => foldLabel(quote.core) === foldLabel(label)).length
const formerOf = (label) => (Array.isArray(label.former) ? label.former : [])

/**
 * Расхождения подписей кнопок в одном шаге перевода. Кнопка, процитированная в
 * поле источника, должна быть процитирована в том же поле перевода подписью
 * `target` не реже, чем в источнике; прежняя подпись интерфейса (`former`) —
 * отказ в любом поле, даже если источник кнопку в кавычки не взял.
 * @returns {{ field: string, source: string, target: string, found: string[] }[]}
 */
function findUiLabelMismatches(sourceStep, step, uiLabels) {
  const mismatches = []
  for (const field of LABEL_FIELDS) {
    const sourceQuotes = quotedLabels(sourceStep && sourceStep[field])
    const quotes = quotedLabels(step && step[field])
    for (const label of uiLabels) {
      const former = new Set(formerOf(label).map(foldLabel))
      const stale = quotes.filter((quote) => former.has(foldLabel(quote.core))).map((quote) => quote.core)
      const missing = countLabel(sourceQuotes, label.source) > countLabel(quotes, label.target)
      if (!missing && !stale.length) continue
      const found = stale.length ? stale : quotes.map((quote) => quote.core)
      mismatches.push({ field, source: label.source, target: label.target, found })
    }
  }
  return mismatches
}

const describeMismatch = ({ field, source, target, found }) =>
  `${field}: кнопка «${source}» в интерфейсе называется «${target}»` +
  (found.length ? `, в переводе — ${found.map((quote) => `«${quote}»`).join(', ')}` : ', в переводе её цитаты нет')

/**
 * Замена прежних подписей кнопок на действующие в принятом переводе. Меняется
 * только ядро цитаты и только в поле, где источник цитирует эту кнопку; шаги
 * `origin: human` не трогаются (их правит человек или `--force` обычным путём).
 * @returns {{ translation: object, replacements: object[], unresolved: object[], human: number[] }}
 */
function planUiLabelFix({ source, accepted, uiLabels }) {
  const sourceById = new Map(source.steps.map((step) => [step.step_id, step]))
  const replacements = []
  const unresolved = []
  const human = []
  const steps = accepted.steps.map((step) => {
    const sourceStep = sourceById.get(step.step_id)
    if (!sourceStep || !findUiLabelMismatches(sourceStep, step, uiLabels).length) return step
    if (step.origin === 'human') {
      human.push(step.step_id)
      return step
    }
    const fixed = { ...step }
    for (const field of LABEL_FIELDS) {
      const sourceQuotes = quotedLabels(sourceStep[field])
      let text = asText(step[field])
      const edits = []
      for (const quote of quotedLabels(text)) {
        const label = uiLabels.find(
          (entry) => formerOf(entry).some((former) => foldLabel(former) === foldLabel(quote.core)) &&
            countLabel(sourceQuotes, entry.source) > 0,
        )
        if (label) edits.push({ ...quote, to: label.target })
      }
      // С конца строки: смещения ещё не сдвинуты предыдущими заменами.
      for (const edit of edits.reverse()) {
        text = text.slice(0, edit.start) + edit.to + text.slice(edit.end)
      }
      let shift = 0
      for (const edit of edits.reverse()) {
        replacements.push({ step_id: step.step_id, field, offset: edit.start + shift, from: edit.core, to: edit.to })
        shift += edit.to.length - edit.core.length
      }
      if (edits.length) fixed[field] = text
    }
    for (const left of findUiLabelMismatches(sourceStep, fixed, uiLabels)) unresolved.push({ step_id: step.step_id, ...left })
    return fixed
  })
  return { translation: { ...accepted, steps }, replacements, unresolved, human }
}

/** Обратная подстановка: из исправленного текста — тот, что был до замены. */
function revertReplacements(translation, replacements) {
  const steps = translation.steps.map((step) => {
    const own = replacements.filter((entry) => entry.step_id === step.step_id)
    if (!own.length) return step
    const restored = { ...step }
    for (const field of LABEL_FIELDS) {
      const edits = own.filter((entry) => entry.field === field).sort((a, b) => b.offset - a.offset)
      let text = asText(step[field])
      for (const edit of edits) text = text.slice(0, edit.offset) + edit.from + text.slice(edit.offset + edit.to.length)
      if (edits.length) restored[field] = text
    }
    return restored
  })
  return { ...translation, steps }
}

const documentDigest = (translation) =>
  crypto
    .createHash('sha256')
    .update(JSON.stringify({
      title: asText(translation.title),
      finale: translation.finale ? asText(translation.finale.text) : null,
      steps: translation.steps.map((step) => [
        step.step_id,
        step.origin,
        ...COMPARED_STEP_FIELDS.map((field) => asText(step[field])),
        Array.isArray(step.answer_variants) ? step.answer_variants : [],
      ]),
    }))
    .digest('hex')

/**
 * Гейт «diff — только подпись кнопки». Каждая замена: прежняя подпись → действующая
 * у кнопки, которую источник цитирует в этом поле, ровно на месте цитаты; после
 * обратной подстановки документ побайтно совпадает с принятым (все поля шагов,
 * origin, варианты ответа, название, финал). Пустой список — смысловую проверку
 * повторять не нужно.
 */
function verifyUiLabelOnlyDiff({ source, accepted, candidate, replacements, uiLabels }) {
  const problems = []
  const sourceById = new Map(source.steps.map((step) => [step.step_id, step]))
  const candidateById = new Map(candidate.steps.map((step) => [step.step_id, step]))
  for (const edit of replacements) {
    const step = candidateById.get(edit.step_id)
    const label = uiLabels.find((entry) => entry.target === edit.to)
    const at = `шаг ${edit.step_id}, ${edit.field}`
    if (!step || !LABEL_FIELDS.includes(edit.field)) {
      problems.push(`${at}: замена вне полей подписи кнопки`)
      continue
    }
    if (!label || !formerOf(label).some((former) => foldLabel(former) === foldLabel(edit.from))) {
      problems.push(`${at}: «${edit.from}» → «${edit.to}» — не замена прежней подписи кнопки на действующую`)
      continue
    }
    if (!countLabel(quotedLabels(sourceById.get(edit.step_id) && sourceById.get(edit.step_id)[edit.field]), label.source)) {
      problems.push(`${at}: источник не цитирует кнопку «${label.source}» в этом поле`)
    }
    if (!quotedLabels(step[edit.field]).some((quote) => quote.start === edit.offset && quote.core === edit.to)) {
      problems.push(`${at}: «${edit.to}» не стоит цитатой на месте замены`)
    }
  }
  if (documentDigest(revertReplacements(candidate, replacements)) !== documentDigest(accepted)) {
    problems.push('после обратной подстановки текст не совпадает с принятым переводом — diff не сводится к подписи кнопки')
  }
  return problems
}

module.exports = {
  LABEL_FIELDS,
  describeMismatch,
  documentDigest,
  findUiLabelMismatches,
  planUiLabelFix,
  quotedLabels,
  revertReplacements,
  verifyUiLabelOnlyDiff,
}
