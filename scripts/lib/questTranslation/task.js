'use strict'

/**
 * scripts/lib/questTranslation/task.js
 * Задание агенту-переводчику и агенту-проверяющему (#2199).
 *
 * Скрипт сам текст не переводит: он снимает русский источник в файл задания,
 * агент `quest-translator` по нему пишет перевод, второй (независимый) проход
 * того же агента выносит смысловой вердикт. Всё, что агенту нужно знать о
 * квесте, лежит в файле задания — проверки потом работают по тому же снимку и
 * без сети, поэтому «источник изменился между prepare и check» не превращается
 * в ложный отказ.
 */

const fs = require('fs')
const path = require('path')

const { EXACT_ANSWER_TYPES, STEP_FIELDS, reviewDigest } = require('./checks')
const { requireEditorPattern } = require('./editorSource')

const ROOT = path.resolve(__dirname, '..', '..', '..')
const GUIDE_PATH = 'docs/QUEST_TRANSLATION_GUIDE.md'
const DEFAULT_WORK_DIR = path.join('.codex-temp', 'quest-translations')
const QUEST_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/
const GLOSSARY_BLOCK = /<!-- glossary:start -->([\s\S]*?)<!-- glossary:end -->/

function artifactPaths(workDir, locale, questId) {
  if (!QUEST_ID_PATTERN.test(questId)) throw new Error(`quest_id "${questId}" — не slug`)
  const base = path.join(path.resolve(ROOT, workDir), locale, questId)
  return {
    task: `${base}.task.json`,
    translation: `${base}.json`,
    reviewTask: `${base}.review-task.json`,
    review: `${base}.review.json`,
  }
}

const relative = (absolutePath) => path.relative(ROOT, absolutePath)

function readJsonFile(filePath) {
  if (!fs.existsSync(filePath)) return null
  return JSON.parse(fs.readFileSync(filePath, 'utf8'))
}

function writeJsonFile(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`)
}

/** Варианты ответа источника: у `exact` — строка, у `exact_any` — JSON-массив (или уже массив). */
function sourceAnswerVariants(pattern) {
  if (!pattern || !EXACT_ANSWER_TYPES.has(pattern.type)) return []
  const value = pattern.type === 'exact_any' ? pattern.values ?? pattern.value : pattern.value
  if (Array.isArray(value)) return value.map(String)
  if (pattern.type === 'exact') return value == null || value === '' ? [] : [String(value)]
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed.map(String) : [String(value)]
  } catch {
    return [String(value)]
  }
}

/** Параметры числового ответа: `value` приходит JSON-строкой либо уже объектом. */
function parsePatternObject(value) {
  if (value && typeof value === 'object') return value
  try {
    const parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

const finiteOrNull = (value) => (value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? null : Number(value))

/**
 * Какое число примет сервер у `range` и `approx` — словами. Список вариантов у
 * этих типов пуст, и без правила проверяющий не может решить, достижим ли ответ
 * («сосчитай башенки» → сколько именно сойдёт за верный ответ).
 */
function describeAnswerRule(pattern) {
  const value = parsePatternObject(pattern.value)
  if (!value) return ''
  if (pattern.type === 'range') {
    const [min, max] = [finiteOrNull(value.min), finiteOrNull(value.max)]
    return min !== null && max !== null ? `целое число от ${min} до ${max}` : ''
  }
  if (pattern.type === 'approx') {
    const [target, tolerance] = [finiteOrNull(value.target), finiteOrNull(value.tolerance)]
    return target !== null && tolerance !== null ? `число около ${target}, допуск ±${tolerance}` : ''
  }
  return ''
}

/**
 * Правило ответа у шагов без списка вариантов (`range`, `approx`, `any_text`,
 * `any_number`, `any`): границы числа или порог длины, как их хранит
 * `answer_pattern.value`. У `exact`/`exact_any` правила нет — там список.
 * Проверяющему без этого не оценить достижимость числа: задание «сколько
 * колонн» с `range` приходило к нему без единого принимаемого ответа
 * (lida-castle 153, luxembourg-melusina 1483, krakow-dragon 111; 07.10.2026).
 */
function sourceAnswerRule(pattern) {
  if (!pattern || EXACT_ANSWER_TYPES.has(pattern.type)) return null
  const { type } = pattern
  const parsed = parsePatternObject(pattern.value)
  const field = (name) => finiteOrNull(parsed?.[name])
  if (type === 'range') return { type, min: field('min'), max: field('max') }
  if (type === 'approx') return { type, target: field('target'), tolerance: field('tolerance') }
  if (type === 'any_text') return { type, min_length: field('min_length') }
  return { type }
}

/** Правило ответа одной строкой — то, что проверяющий читает в accepted_answers. */
function describeStructuredAnswerRule(rule) {
  if (!rule || !rule.type) return null
  switch (rule.type) {
    case 'range':
      if (rule.min === null || rule.max === null) return 'число в диапазоне (границы в источнике не заданы)'
      return rule.min === rule.max ? `число ${rule.min}` : `число от ${rule.min} до ${rule.max}`
    case 'approx':
      if (rule.target === null) return 'число около цели (цель в источнике не задана)'
      return rule.tolerance === null ? `число около ${rule.target}` : `число около ${rule.target} (±${rule.tolerance})`
    case 'any_number':
      return 'любое число'
    case 'any_text':
      return rule.min_length === null ? 'любой текст' : `любой текст не короче ${rule.min_length} символов`
    case 'any':
      return 'любой ответ (шаг без проверки)'
    default:
      return `тип ответа «${rule.type}»`
  }
}

function sourceStepFromBundle(step) {
  const pattern = requireEditorPattern(step.answer_pattern, { translation: true })
  const poi = step.poi_info || {}
  return {
    step_id: step.id,
    slug: step.step_id,
    is_intro: Boolean(step.is_intro),
    // Роль точки нужна проверке пометки «по желанию» (`optional_marker`, #5282);
    // в отпечаток источника она не входит — вердикты прежних переводов в силе.
    point_role: step.is_intro ? 'start' : typeof step.point_role === 'string' ? step.point_role : '',
    title: step.title || '',
    location: step.location || '',
    story: step.story || '',
    task: step.task || '',
    hint: step.hint || '',
    answer_type: pattern.type,
    answer_variants: sourceAnswerVariants(pattern),
    answer_rule: describeAnswerRule(pattern),
    answer_rule_parameters: sourceAnswerRule(pattern),
    poi_opening_hours: poi.opening_hours || '',
    poi_ticket_price: poi.ticket_price || '',
  }
}

/** Русский источник квеста в форме, по которой работают перевод и проверки. */
function sourceFromBundle(bundle) {
  const raw = Array.isArray(bundle.steps) ? bundle.steps : JSON.parse(bundle.steps || '[]')
  const byId = new Map()
  for (const step of [...(bundle.intro ? [bundle.intro] : []), ...raw]) {
    if (step && Number.isInteger(step.id) && !byId.has(step.id)) byId.set(step.id, step)
  }
  const ordered = [...byId.values()].sort(
    (a, b) => Number(Boolean(b.is_intro)) - Number(Boolean(a.is_intro)) || (a.order || 0) - (b.order || 0) || a.id - b.id,
  )
  const finaleText = bundle.finale && typeof bundle.finale.text === 'string' ? bundle.finale.text : ''
  return {
    title: bundle.title || '',
    finale: finaleText.trim() ? { text: finaleText } : null,
    steps: ordered.map(sourceStepFromBundle),
  }
}

/** Глоссарий из стайл-гайда: одна таблица `| ru | <локали…> |` между маркерами. */
function parseGlossary(guideText) {
  const block = GLOSSARY_BLOCK.exec(guideText)
  if (!block) throw new Error(`${GUIDE_PATH}: нет блока glossary:start … glossary:end`)
  const rows = block[1]
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('|'))
    .map((line) => line.slice(1, line.endsWith('|') ? -1 : undefined).split('|').map((cell) => cell.trim()))
  const [header, , ...body] = rows
  if (!header || header[0] !== 'ru') throw new Error(`${GUIDE_PATH}: первая колонка глоссария — не ru`)
  return body
    .filter((cells) => cells.length === header.length && cells[0])
    .map((cells) => Object.fromEntries(header.map((code, index) => [code, cells[index]])))
}

function loadGlossary(locale, guideFile = path.join(ROOT, GUIDE_PATH)) {
  const rows = parseGlossary(fs.readFileSync(guideFile, 'utf8'))
  if (rows.length && !(locale in rows[0])) throw new Error(`${GUIDE_PATH}: в глоссарии нет колонки ${locale}`)
  return rows.map((row) => ({ ru: row.ru, [locale]: row[locale] }))
}

const I18N_ENTRY = /^\s*"([^"]+)":\s*"((?:[^"\\]|\\.)*)",?\s*$/
// Подписи интерфейса квестов: только их квест вправе называть «кнопкой».
const QUEST_UI_KEY = /^(components\.quests\.|utils\.quest)/
// Кнопки карточки шага, которые упоминает почти каждый квест («нажми Далее»,
// «введи ответ и нажми Проверить») — в задании всегда, даже без кавычек в тексте:
// иначе переводчик ищет их по i18n сам и находит не ту подпись.
const WIZARD_UI_LABEL_KEYS = [
  'components.quests.questWizardStepCard.nachat_kvest_2847e749',
  'components.quests.questWizardStepCard.dalee_74add698',
  'components.quests.questWizardStepCard.proverit_otvet_76814505',
  'components.quests.questWizardStepCard.propustit_0358f4b6',
  'components.quests.questWizardStepCard.podskazka_e3530449',
  // Точка по желанию (#3727): вместо «Далее» — «Отметить посещение» и «Пропустить точку».
  'components.quests.questWizardStepCard.optionalStop.markVisited',
  'components.quests.questWizardStepCard.optionalStop.skip',
]

/**
 * Прежние подписи кнопок по локалям: интерфейс кнопку переименовал, а
 * опубликованные переводы ещё зовут старую. По этому списку проверка
 * `ui_labels` даёт отказ, а `fix-ui-labels` меняет подпись без повторного
 * перевода (#3799). Переименовал кнопку в i18n — допиши сюда прежнее значение.
 */
const FORMER_UI_LABELS = {
  pl: {
    // #3372: «Rozpocznij zadanie» → «Rozpocznij quest».
    'components.quests.questWizardStepCard.nachat_kvest_2847e749': ['Rozpocznij zadanie'],
  },
}

function readQuestUiStrings(locale, localesDir) {
  const strings = new Map()
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.name.endsWith('.ts')) {
        for (const line of fs.readFileSync(full, 'utf8').split('\n')) {
          const match = I18N_ENTRY.exec(line)
          if (match && QUEST_UI_KEY.test(match[1])) strings.set(match[1], JSON.parse(`"${match[2]}"`))
        }
      }
    }
  }
  walk(path.join(localesDir, locale))
  return strings
}

/**
 * Подписи кнопок, на которые ссылается текст квеста («Нажми «Начать квест»»), и
 * кнопки карточки шага — в том виде, в каком их показывает интерфейс на языке
 * перевода. Перевод, придумавший свою подпись, отправит игрока искать кнопку,
 * которой нет.
 */
function collectUiLabels({ source, sourceLocale, locale, localesDir = path.join(ROOT, 'i18n', 'locales') }) {
  const text = [source.title, source.finale ? source.finale.text : '', ...source.steps.flatMap((step) => STEP_FIELDS.map((field) => step[field]))].join('\n')
  const quoted = new Set([...text.matchAll(/«([^«»]{2,60})»/g)].map((match) => match[1].trim()))
  const origin = readQuestUiStrings(sourceLocale, localesDir)
  const target = readQuestUiStrings(locale, localesDir)
  const labels = new Map()
  const formerByKey = FORMER_UI_LABELS[locale] || {}
  const add = (key, value) => {
    if (!target.has(key) || labels.has(value)) return
    const former = formerByKey[key] || []
    labels.set(value, { source: value, target: target.get(key), ...(former.length ? { former } : {}) })
  }
  for (const key of WIZARD_UI_LABEL_KEYS) if (origin.has(key)) add(key, origin.get(key))
  for (const [key, value] of origin) if (quoted.has(value)) add(key, value)
  return [...labels.values()]
}

const TRANSLATION_SHAPE = {
  title: '<название квеста>',
  status: 'draft',
  finale: { text: '<финальный текст; null, если у источника финала нет>' },
  steps: [
    {
      step_id: '<число из source.steps[].step_id>',
      title: '…',
      location: '…',
      story: '…',
      task: '…',
      hint: '…',
      answer_variants: ['<только для exact/exact_any; иначе []>'],
      poi_opening_hours: '…',
      poi_ticket_price: '…',
      origin: 'machine',
    },
  ],
}

/**
 * Какие шаги переводить. Опубликованный перевод дополняется только недостающим
 * и устаревшим; ручной перевод (`origin: human`) без `--force` не трогается ни
 * в каком режиме.
 */
function planSteps({ source, statusRow, existing, force }) {
  const allIds = source.steps.map((step) => step.step_id)
  const existingById = new Map(((existing && existing.steps) || []).map((step) => [step.step_id, step]))
  const human = allIds.filter((id) => existingById.has(id) && existingById.get(id).origin === 'human')
  const locked = force ? [] : human
  const published = Boolean(statusRow && statusRow.state === 'published' && existing)
  if (!published || force) {
    return { mode: 'full', translate: allIds.filter((id) => !locked.includes(id)), locked, finaleOutdated: true }
  }
  const wanted = new Set([...statusRow.missing_step_ids, ...statusRow.stale_step_ids])
  for (const id of allIds) if (!existingById.has(id)) wanted.add(id)
  // Status finale selects the pair; prepare compares the actual source and
  // accepted finale as well, including removal and older servers without it.
  const finaleOutdated = source.finale
    ? !existing.finale || Boolean(existing.finale.stale)
    : Boolean(existing.finale)
  return {
    mode: 'incremental',
    translate: allIds.filter((id) => wanted.has(id) && !locked.includes(id)),
    locked,
    finaleOutdated,
  }
}

const apiStep = (step) => ({
  step_id: step.step_id,
  ...Object.fromEntries(STEP_FIELDS.map((field) => [field, step[field] || ''])),
  answer_variants: Array.isArray(step.answer_variants) ? step.answer_variants : [],
  origin: step.origin,
})

/** Принятый перевод с сервера без служебных полей (`source_hash`, `stale`). */
function existingForTask(existing) {
  if (!existing) return null
  return {
    title: existing.title,
    finale: existing.finale ? { text: existing.finale.text } : null,
    steps: existing.steps.map(apiStep),
  }
}

function buildTask({ bundle, locale, sourceLocale, plan, existing, glossary, acceptedNames, paths, notes }) {
  const source = sourceFromBundle(bundle)
  const uiLabels = collectUiLabels({ source, sourceLocale, locale })
  return {
    kind: 'quest-translation-task',
    version: 1,
    quest: { id: bundle.id, quest_id: bundle.quest_id, city: bundle.city ? bundle.city.name_canonical || bundle.city.name : '' },
    source_locale: sourceLocale,
    locale,
    mode: plan.mode,
    translate_step_ids: plan.translate,
    locked_step_ids: plan.locked,
    instructions: [
      `Прочитай ${GUIDE_PATH} и следуй ему.`,
      `Переведи квест с ${sourceLocale} на ${locale} целиком: название, финал и шаги из translate_step_ids.`,
      'Шаги вне translate_step_ids скопируй из existing без единого изменения.',
      `Запиши результат в ${relative(paths.translation)} в форме output_shape — ничего, кроме JSON.`,
      'Русский источник, код и другие файлы не меняй.',
    ],
    notes,
    output_path: relative(paths.translation),
    output_shape: TRANSLATION_SHAPE,
    glossary,
    accepted_names: acceptedNames,
    ui_labels: uiLabels,
    source,
    existing: existingForTask(existing),
  }
}

/** Задание смысловой проверки: источник и перевод рядом, плюс ответы, которые примет сервер. */
function buildReviewTask({ task, translation, paths }) {
  const translatedById = new Map(translation.steps.map((step) => [step.step_id, step]))
  return {
    kind: 'quest-translation-review-task',
    version: 1,
    quest: task.quest,
    source_locale: task.source_locale,
    locale: task.locale,
    translation_sha256: reviewDigest({ task, translation }),
    instructions: [
      `Ты независимый проверяющий: прочитай раздел «Смысловая проверка» в ${GUIDE_PATH}.`,
      'По каждому шагу реши: (1) по переведённым заданию и подсказке игрок на месте приходит к ответу из accepted_answers — у шагов без списка вариантов принимаемый ответ описывает правило в accepted_answers и answer_rule, числовые параметры — в answer_rule_parameters; (2) смысл истории и задания сохранён, надписи «как на табличке» не переведены.',
      'Перевод не правь. Отказ — это ok: false и одна фраза в detail, что именно не так.',
      `Запиши вердикт в ${relative(paths.review)} в форме output_shape; translation_sha256 перенеси без изменений.`,
    ],
    output_path: relative(paths.review),
    output_shape: {
      kind: 'quest-translation-review',
      translation_sha256: '<из этого задания>',
      verdicts: [{ step_id: '<число; null — для названия и финала>', ok: true, detail: '' }],
    },
    // Подписи кнопок интерфейса на языке перевода: по ним сверяются упоминания кнопок.
    ui_labels: task.ui_labels || [],
    title: { source: task.source.title, translation: translation.title },
    finale: task.source.finale
      ? { source: task.source.finale.text, translation: translation.finale ? translation.finale.text : '' }
      : null,
    steps: task.source.steps.map((sourceStep) => {
      const step = translatedById.get(sourceStep.step_id) || {}
      const rule = sourceStep.answer_rule_parameters || null
      return {
        step_id: sourceStep.step_id,
        slug: sourceStep.slug,
        answer_type: sourceStep.answer_type,
        source: sourceStep,
        translation: step,
        // Сервер отдаёт игроку объединение: варианты локали + варианты источника.
        accepted_answers: EXACT_ANSWER_TYPES.has(sourceStep.answer_type)
          ? [...new Set([...(step.answer_variants || []), ...sourceStep.answer_variants])]
          : [sourceStep.answer_rule || describeStructuredAnswerRule(rule)].filter(Boolean),
        // У range/approx вариантов нет — верное число задано правилом (задания до этого поля его не несут).
        answer_rule: sourceStep.answer_rule || '',
        answer_rule_parameters: rule,
      }
    }),
  }
}

module.exports = {
  DEFAULT_WORK_DIR,
  FORMER_UI_LABELS,
  GUIDE_PATH,
  QUEST_ID_PATTERN,
  ROOT,
  WIZARD_UI_LABEL_KEYS,
  apiStep,
  artifactPaths,
  buildReviewTask,
  buildTask,
  collectUiLabels,
  describeAnswerRule,
  describeStructuredAnswerRule,
  loadGlossary,
  parseGlossary,
  planSteps,
  readJsonFile,
  readQuestUiStrings,
  relative,
  sourceAnswerRule,
  sourceFromBundle,
  writeJsonFile,
}
