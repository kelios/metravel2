'use strict'

// Предпубликация редактуры существующего RU-квеста. План указывает обе
// версии по байтам. Отпечаток самого плана берут из независимой рецензии.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { isDeepStrictEqual: same } = require('node:util')
const { ExpectedFailureError, UsageError } = require('./cli-contract')
const { QUEST_LEVEL_CONTENT_KEYS, QUEST_META_FIELDS, diffQuestMeta, finaleText, normalizeField } = require('./questProdDiff')
const { fetchQuestBundles, parseSteps } = require('./questBundles')
const { fetchEditorQuestBundles } = require('./questEditorBundles')
const { metadataOnly, requireEditorPattern } = require('./questTranslation/editorSource')

const SHA = /^[a-f0-9]{64}$/
const positive = value => Number.isSafeInteger(value) && value > 0
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const nonempty = value => typeof value === 'string' && value.trim().length > 0
const stepFields = new Set(['story', 'task', 'hint', 'poi_info', 'answer_pattern'])

function validatePrepublish(args) {
  const values = [args.prepublishBaseline, args.prepublishPlan, args.prepublishPlanSha256,
    args.prepublishCityId, args.prepublishAlias]
  if (!values.some(Boolean)) return
  if (args.offline || !args.source || !values.every(Boolean) || !SHA.test(args.prepublishPlanSha256) ||
      !positive(args.prepublishCityId) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(args.prepublishAlias)) {
    throw new UsageError('предпубликация требует --source, все пять --prepublish-* и доступ к сети')
  }
}

function check(ok, reason) {
  if (!ok) throw new ExpectedFailureError('предпубликация: ' + reason)
}

function verifiedBytes(file, expected) {
  const bytes = fs.readFileSync(file)
  check(SHA.test(expected) && createHash('sha256').update(bytes).digest('hex') === expected,
    'не совпал SHA-256 файла ' + file)
  return bytes
}

// Поддерживаем только декларативные CJS-источники. Вычисляемый экспорт
// может вернуть разный набор квестов загрузчику и дочерним процессам.
function readData(bytes) {
  const text = bytes.toString('utf8').trim().replace(/^(?:\/\/[^\n]*\n\s*)*/, '')
  const prefix = /^module\.exports\s*=\s*/.exec(text)
  check(prefix, 'нужен module.exports с JSON-данными')
  let data
  try {
    data = JSON.parse(text.slice(prefix[0].length).replace(/;$/, ''), (key, value) => {
      if (key === '__proto__' || (typeof value === 'number' && !Number.isFinite(value))) throw new Error()
      return value
    })
  } catch {
    throw new ExpectedFailureError('предпубликация: требуется статический JSON в module.exports')
  }
  return data
}

function validateQuests(quests) {
  check(quests.length && new Set(quests.map(q => q?.quest_id)).size === quests.length, 'пустой файл или повтор квеста')
  for (const q of quests) {
    check(nonempty(q?.quest_id) && nonempty(q.city?.name) && record(q.meta) &&
      QUEST_META_FIELDS.some(field => q.meta[field] != null) &&
      Array.isArray(q.steps) && q.steps.length, 'не хватает квеста, города, меты или шагов')
    const keys = q.steps.map(s => s?.step_id)
    check(keys.every(nonempty) && !keys.includes('intro') && !keys.includes('finale') && new Set(keys).size === keys.length, 'неоднозначные step_id')
  }
}

// В плане значения правил остаются строками JSON. Для old важно точное
// совпадение, включая пробелы и порядок внутри строки.
function checkPattern(pattern) {
  check(record(pattern) && same(Object.keys(pattern).sort(), ['type', 'value']) &&
    ['exact_any', 'any_text'].includes(pattern.type) && nonempty(pattern.value), 'неверный формат правила')
  requireEditorPattern(pattern)
  const value = JSON.parse(pattern.value)
  if (pattern.type === 'exact_any') {
    check(value.every(nonempty), 'нужен список текстовых ответов')
  } else {
    check(same(Object.keys(value), ['min_length']) && Number.isInteger(value.min_length) &&
      value.min_length >= 4 && value.min_length <= 10, 'неверный порог свободного ответа')
  }
}

function replay(quest, changes) {
  check(Array.isArray(changes) && changes.length, 'пустой план')
  const seen = new Set()
  const dbIds = new Map()
  for (const change of changes) {
    check(record(change) && same(Object.keys(change).sort(), ['field', 'new', 'old', 'step_db_id', 'step_id']),
      'нужна точная замена old → new с идентификаторами шага')
    const { step_id: key, step_db_id: id, field, old, new: next } = change
    const finale = key === 'finale'
    const intro = key === 'intro'
    const target = finale ? quest.finale : intro ? quest.intro : quest.steps.find(step => step.step_id === key)
    if (intro) check(target?.step_id === 'intro' && field === 'story', 'допускается только история вступления')
    check(target && (finale ? field === 'text' && id === null : stepFields.has(field) && positive(id)),
      'недопустимый шаг, ID или поле замены')
    if (!finale) {
      check(!dbIds.has(key) || dbIds.get(key) === id, 'разные ID одного шага')
      dbIds.set(key, id)
    }
    const pair = JSON.stringify([key, field])
    check(!seen.has(pair) && Object.hasOwn(target, field) && same(target[field], old) && !same(old, next),
      'повтор поля, пустая замена или несовпадение old')
    if (field === 'answer_pattern') {
      checkPattern(old)
      checkPattern(next)
    } else {
      check(field === 'poi_info' ? record(next) : nonempty(next), 'неверный тип нового значения')
    }
    seen.add(pair)
    target[field] = next
  }
  check(new Set(dbIds.values()).size === dbIds.size, 'повтор ID для разных шагов')
  return dbIds
}

// Проверяем до первого require и повторно после последнего сетевого запроса.
function preparePrepublish(args) {
  validatePrepublish(args)
  const { prepublishPlan: planFile, prepublishBaseline: baseline, source } = args
  const bytes = verifiedBytes(planFile, args.prepublishPlanSha256)
  let plan
  try { plan = JSON.parse(bytes.toString('utf8')) } catch {
    throw new ExpectedFailureError('предпубликация: неверный JSON плана')
  }
  check(plan?.locale === 'ru' && positive(plan.pk) && nonempty(plan.quest_id), 'неверный квест или локаль плана')
  const previous = verifiedBytes(baseline, plan.source_sha256)
  const candidate = readData(verifiedBytes(source, plan.proposed_sha256))
  const verify = () => {
    verifiedBytes(planFile, args.prepublishPlanSha256)
    verifiedBytes(baseline, plan.source_sha256)
    verifiedBytes(source, plan.proposed_sha256)
  }
  const restored = readData(previous)
  const quests = Array.isArray(restored) ? restored : [restored]
  validateQuests(quests)
  const quest = quests.find(q => q.quest_id === plan.quest_id)
  check(quest && (quest.id == null || quest.id === plan.pk), 'квест плана отсутствует или неверный ID')
  // replay меняет секции. Сверяем опубликованные поля до подстановки.
  const baselineSections = { quest_id: quest.quest_id, intro: quest.intro && { ...quest.intro }, finale: quest.finale && { ...quest.finale } }
  const dbIds = replay(quest, plan.changes)
  check(same(restored, candidate), 'план не воспроизводит весь кандидат')
  // Относительный путь сохраняет привязку scan-quest-prod-drift к записям baseline меты.
  return {
    quests: Array.isArray(candidate) ? candidate : [candidate], verify, dbIds, plan, baselineSections,
    baseline: path.relative(process.cwd(), fs.realpathSync(baseline)),
    cityId: String(args.prepublishCityId), alias: args.prepublishAlias, apiUrl: args.apiUrl,
  }
}

function verifyDrift(run, quests) {
  const count = quests.length
  check(run.status === 0 && !run.error && !run.signal, 'ошибка scan-quest-prod-drift')
  let result
  try { result = JSON.parse(run.stdout) } catch { throw new ExpectedFailureError('не разобран JSON scan-quest-prod-drift') }
  check(result?.files === 1 && positive(count) && result.compared === count, 'не все квесты сопоставлены с продом')
  check(same(result.checkedSections, quests.map(q => q.quest_id)), 'не сверены вступления и финалы всех квестов')
  // rows содержит и некритичные для обычного скана отличия состава шагов,
  // пропущенные квесты, известную или несверенную мету. Здесь они все критичны.
  for (const key of ['rows', 'metaDrift', 'metaKnown', 'staleBaseline']) {
    check(Array.isArray(result[key]) && !result[key].length, 'неполное совпадение исходника с продом (' + key + ')')
  }
}

// В обычном diff отсутствие секции не считается расхождением. Перед
// публикацией сверяем обе стороны, включая пустые значения и правила
// из уже прочитанного редакторского бандла. Публичный бандл правил не несёт.
function verifySections(quest, bundle, steps, { editor }) {
  const { intro, finale } = bundle
  const verify = (ok, reason) => check(ok, quest.quest_id + ': ' + reason)
  verify(bundle.quest_id === quest.quest_id && bundle.source_locale === 'ru' && bundle.content_locale === 'ru',
    'идентификатор или язык источника изменился')
  verify(quest.intro == null ? intro == null : intro?.is_intro === true && positive(intro.id) &&
    intro.step_id === (quest.intro.step_id || 'intro') &&
    !steps.some(step => step.id === intro.id || step.step_id === intro.step_id),
    'вступление отсутствует, лишнее или с неверным ID')
  if (intro) {
    for (const field of QUEST_LEVEL_CONTENT_KEYS) {
      if (field === 'answer_pattern' && !editor) continue
      const local = quest.intro[field]
      const published = intro[field]
      const equal = field === 'answer_pattern'
        ? normalizeField(field, local) === normalizeField(field, published)
        : (local ?? null) === (published ?? null)
      verify(equal, 'изменилось поле вступления ' + field)
    }
  }
  verify(quest.finale == null ? finale == null : nonempty(finale?.text) && finale.text === finaleText(quest.finale),
    'финал отсутствует, лишний, пустой или изменён')
}

function checkIdentity(bundle, { plan, cityId, alias }) {
  check(bundle?.quest_id === plan.quest_id && bundle.id === plan.pk && bundle.content_locale === 'ru' &&
    bundle.source_locale === 'ru' && String(bundle.city?.id) === cityId && bundle.city_alias === alias,
    'идентификаторы или локаль бандла изменились')
}

async function verifyPatterns(pre, steps, changes) {
  if (!changes.length) return
  const bundles = await fetchEditorQuestBundles(pre.apiUrl, pre.plan.quest_id, { confirm: true })
  check(bundles.length === 1, 'нужен один редакторский бандл')
  const [editor] = bundles
  checkIdentity(editor, pre)
  check(Array.isArray(editor.steps) && editor.steps.every(step => step?.is_intro === false) &&
    same(metadataOnly(editor).steps, steps), 'редакторские шаги отличаются от опубликованных')
  for (const change of changes) {
    const current = editor.steps.find(step => step.id === change.step_db_id && step.step_id === change.step_id)
    check(current && same(current.answer_pattern, change.old), 'поле old изменилось в редакторском правиле')
  }
}

async function verifyPublishedIdentity(pre, catalog, aliases, userAgent, readJson) {
  const { plan, dbIds, cityId, alias } = pre
  for (const quest of pre.quests) {
    const rows = catalog.filter(row => row.quest_id === quest.quest_id)
    const row = rows[0]
    const name = quest.city.name.trim()
    check(rows.length === 1 && positive(row.id) && String(row.city_id).match(/^[1-9]\d*$/) &&
      row.city_name === name && nonempty(row.city_alias) && aliases.has(row.city_alias),
      'нет однозначного квеста, города или alias в sitemap')
    check(diffQuestMeta(quest.meta, row).length === 0, 'мета в каталоге изменилась')
    check(catalog.every(other => {
      const match = String(other.city_id) === String(row.city_id)
      return (other.city_name === name) === match && (other.city_alias === row.city_alias) === match
    }), 'неоднозначный город или alias')
    if (quest.quest_id !== plan.quest_id) continue
    check(row.id === plan.pk && String(row.city_id) === cityId && row.city_alias === alias, 'изменился ID или alias')
    const [bundle] = await fetchQuestBundles(pre.apiUrl, quest.quest_id, userAgent, { lang: 'ru', readJson })
    checkIdentity(bundle, pre)
    const steps = parseSteps(bundle)
    check(Array.isArray(steps) && steps.length === quest.steps.length &&
      new Set(steps.map(step => step.id)).size === steps.length &&
      steps.every((step, i) => positive(step.id) && step.step_id === quest.steps[i].step_id &&
        (!dbIds.has(step.step_id) || dbIds.get(step.step_id) === step.id)), 'изменились шаги, их порядок или ID')
    verifySections(pre.baselineSections, bundle, steps, { editor: false })
    for (const change of plan.changes) {
      if (change.field === 'answer_pattern') continue
      const current = change.step_id === 'finale' ? bundle.finale
        : change.step_id === 'intro' ? bundle.intro : steps.find(s => s.id === change.step_db_id)
      if (change.step_id === 'intro') check(current?.id === change.step_db_id, 'изменился ID вступления')
      check(current && same(current[change.field], change.old), 'поле old изменилось на сервере')
    }
    await verifyPatterns(pre, steps, plan.changes.filter(change => change.field === 'answer_pattern'))
  }
}

module.exports = { preparePrepublish, validatePrepublish, verifyDrift, verifyPublishedIdentity, verifySections }
