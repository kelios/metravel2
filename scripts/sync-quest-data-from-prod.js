#!/usr/bin/env node
/**
 * Приводит локальный `scripts/<город>-quest-data.js` к тому, что уже стоит на
 * проде (#1554). Направление ровно одно: прод → файл. Обратное направление —
 * это `scripts/sync-quest-to-prod.js`, и именно его опасность породила задачу.
 *
 * Зачем инструмент, а не разовая правка. Контент квестов правится напрямую на
 * проде через `scripts/apply-quest-patches.js` — по одному полю одного шага, в
 * рамках конкретного тикета. Пункт «синхронизировать локальный файл» при этом
 * выполняется ПОШАГОВО: тикет чинит свой шаг и уходит, а соседние поля того же
 * файла отстают дальше. За несколько волн контента накопилось 68 разошедшихся
 * шагов в 26 квестах, и любой запуск `sync-quest-to-prod.js` на таком файле
 * молча вернул бы прод на устаревший текст.
 *
 * Почему правка текстовая, а не перегенерация файла. Data-файлы написаны
 * руками и у каждого свои идиомы записи (`JSON.stringify([...])` против готовой
 * JSON-строки, одинарные кавычки против двойных). Перегенерация дала бы
 * гарантированный паритет ценой полной перезаписи 26 файлов — diff, в котором
 * настоящую правку контента уже не разглядеть. Поэтому меняется только значение
 * разошедшегося поля, в той же форме записи, что и было; если форму опознать не
 * удалось, поле не трогается и попадает в отчёт как `не заменено`.
 *
 * Гарантия корректности не в самой замене, а в проверке после неё: файл
 * перечитывается с диска и сравнивается с продом заново. Пока сверка не даёт
 * ноль расхождений, работа не считается сделанной.
 *
 *   node scripts/sync-quest-data-from-prod.js --source scripts/pinsk-quest-data.js --dry-run
 *   node scripts/sync-quest-data-from-prod.js --source=scripts/pinsk-quest-data.js
 *   node scripts/sync-quest-data-from-prod.js --all --dry-run
 *   node scripts/sync-quest-data-from-prod.js --help
 *
 * Выборку нужно назвать явно: без `--source` и без `--all` прогон не начинается,
 * а неизвестное имя флага — отказ с кодом 2, а не тихий дефолт.
 */

const fs = require('fs')
const path = require('path')

const { parse } = require('@babel/parser')

const { parseSteps } = require('./lib/questBundles')
const { EDITOR_TOKEN_FLAG, EDITOR_TOKEN_USAGE, fetchEditorQuestBundles } = require('./lib/questEditorBundles')
const { localQuestDataFiles } = require('./lib/scanBaseline')
const { QUEST_DATA_FILE_PATTERN } = require('./scan-quest-answer-reachability')
const { comparableFields, diffOrder, diffStep, diffQuestLevel, DEFAULT_API } = require('./lib/questProdDiff')
const {
  parseCliArgs,
  parseCliTokens,
  requireNonEmptySelection,
  requireNoBatchFailures,
  runCli,
  UsageError,
} = require('./lib/cli-contract')

// ===================== Представление значения в исходнике =====================

/**
 * Формы записи значения в data-файле, в ФИКСИРОВАННОМ порядке стилей.
 *
 * Порядок важнее содержимого: старое значение ищется по стилю i, новое ставится
 * стилем того же i. Первая редакция строила список от структуры значения — и на
 * шаге `mir-castle/church`, где прод сменил тип ответа с `exact_any` на `range`,
 * индексы разъехались: под индексом старого массива у нового значения оказался
 * стиль от объекта. Поэтому стиль теперь не зависит от того, массив внутри,
 * объект или строка.
 */
function sourceShapes(field, value) {
  if (value == null) return []
  if (field === 'answer_pattern') {
    const ap = typeof value === 'string' ? JSON.parse(value) : value
    const raw = typeof ap.value === 'string' ? ap.value : JSON.stringify(ap.value)
    const inner = typeof ap.value === 'string' ? tryParse(ap.value) ?? ap.value : ap.value
    return [
      `{ type: 'REPL', value: INNER }`.replace('REPL', ap.type).replace('INNER', innerLiteral(inner, raw, "'", ', ')),
      `{ type: 'REPL', value: INNER }`.replace('REPL', ap.type).replace('INNER', innerLiteral(inner, raw, "'", ',')),
      `{ type: "REPL", value: INNER }`.replace('REPL', ap.type).replace('INNER', innerLiteral(inner, raw, '"', ', ')),
      `{ type: "REPL", value: INNER }`.replace('REPL', ap.type).replace('INNER', innerLiteral(inner, raw, '"', ',')),
      JSON.stringify({ type: ap.type, value: raw }),
    ]
  }
  // Число без якоря по имени поля неуникально: `0` и `52.1129` встречаются в
  // файле десятки раз, и замена попала бы в чужой шаг.
  if (field === 'lat' || field === 'lng') return [`${field}: ${value}`]
  return [jsString(String(value), "'"), jsString(String(value), '"')]
}

/** Внутреннее значение `answer_pattern`: массив форм, объект-параметры или готовая строка. */
function innerLiteral(inner, raw, quote, separator) {
  if (Array.isArray(inner)) {
    return `JSON.stringify([${inner.map((f) => jsString(String(f), quote)).join(separator)}])`
  }
  if (inner && typeof inner === 'object') {
    const body = Object.entries(inner).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(separator)
    return separator === ', ' ? `JSON.stringify({ ${body} })` : `JSON.stringify({${body}})`
  }
  return jsString(raw, quote)
}

function tryParse(s) { try { return JSON.parse(s) } catch { return null } }

/** JS-литерал строки в заданных кавычках — ровно так, как их пишут в data-файлах. */
function jsString(value, quote) {
  const escaped = String(value)
    .replace(/\\/g, '\\\\')
    .replace(new RegExp(quote, 'g'), `\\${quote}`)
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t')
  return `${quote}${escaped}${quote}`
}

/**
 * Точечная замена свойства шага по РАЗБОРУ исходника.
 *
 * Нужна там, где текстовый шаблон бессилен: `poi_info` записан многострочным
 * объектом, у каждого файла свой отступ, и однострочная форма его не находит.
 * AST даёт точные смещения значения свойства внутри объекта нужного шага —
 * значит замена не может попасть в чужой шаг даже когда одинаковый `poi_info`
 * стоит у нескольких точек.
 */
function replaceByAst(text, stepId, field, newValue) {
  let ast
  try {
    ast = parse(text, { sourceType: 'unambiguous', errorRecovery: true })
  } catch {
    return { text, ok: false }
  }

  let target = null
  const visit = (node) => {
    if (target || !node || typeof node !== 'object') return
    if (Array.isArray(node)) { node.forEach(visit); return }
    if (node.type === 'ObjectExpression') {
      const props = new Map()
      for (const prop of node.properties) {
        const key = prop.key?.name ?? prop.key?.value
        if (key) props.set(key, prop)
      }
      const idNode = props.get('step_id')?.value
      if (idNode?.type === 'StringLiteral' && idNode.value === stepId && props.has(field)) {
        target = props.get(field).value
        return
      }
    }
    for (const key of Object.keys(node)) {
      if (key === 'loc' || key === 'leadingComments' || key === 'trailingComments') continue
      visit(node[key])
    }
  }
  visit(ast.program ?? ast)
  if (!target) return { text, ok: false }

  // Значение обязано быть объектом. `replaceField` такой вход отбивал пустым
  // списком форм, а у AST-пути этой защиты не было: `null` ронял весь прогон
  // `--all`, а JSON-строка тихо писала в исходник `{ 0: '{', 1: '\"', … }`.
  const object = typeof newValue === 'string' ? tryParse(newValue) : newValue
  if (!object || typeof object !== 'object' || Array.isArray(object)) return { text, ok: false }

  // Отступ берём у строки, на которой начинается заменяемое значение.
  const lineStart = text.lastIndexOf('\n', target.start) + 1
  const indent = text.slice(lineStart, target.start).match(/^\s*/)[0]
  return { text: text.slice(0, target.start) + renderObject(object, indent) + text.slice(target.end), ok: true }
}

/**
 * Порядок точек квеста из прода: объекты шагов в массиве `steps` нужного квеста
 * переставляются целиком, исходным текстом, — разделители, отступы и
 * комментарии между элементами остаются на своих местах. Точки, которых нет на
 * проде, не двигаются. Шаг, записанный не литералом объекта (спред, вызов),
 * делает перестановку небезопасной — тогда `ok: false` и строка в отчёт.
 */
function reorderByAst(text, questId, prodOrder) {
  let ast
  try {
    ast = parse(text, { sourceType: 'unambiguous', errorRecovery: true })
  } catch {
    return { text, ok: false }
  }
  const keyOf = (prop) => prop.key?.name ?? prop.key?.value
  let steps = null
  const visit = (node) => {
    if (steps || !node || typeof node !== 'object') return
    if (Array.isArray(node)) { node.forEach(visit); return }
    if (node.type === 'ObjectExpression') {
      const idProp = node.properties.find((prop) => keyOf(prop) === 'quest_id')
      const stepsProp = node.properties.find((prop) => keyOf(prop) === 'steps')
      if (idProp?.value?.value === questId && stepsProp?.value?.type === 'ArrayExpression') {
        steps = stepsProp.value.elements
        return
      }
    }
    for (const key of Object.keys(node)) {
      if (key === 'loc' || key === 'leadingComments' || key === 'trailingComments') continue
      visit(node[key])
    }
  }
  visit(ast.program ?? ast)
  if (!steps) return { text, ok: false }

  const idOf = (el) => el?.type === 'ObjectExpression'
    ? el.properties.find((prop) => keyOf(prop) === 'step_id')?.value
    : null
  if (steps.some((el) => idOf(el)?.type !== 'StringLiteral')) return { text, ok: false }

  const onProd = new Set(prodOrder)
  const slots = steps.filter((el) => onProd.has(idOf(el).value))
  const byId = new Map(slots.map((el) => [idOf(el).value, el]))
  const wanted = prodOrder.filter((id) => byId.has(id)).map((id) => byId.get(id))
  let out = text
  for (let i = slots.length - 1; i >= 0; i -= 1) {
    out = out.slice(0, slots[i].start) + text.slice(wanted[i].start, wanted[i].end) + out.slice(slots[i].end)
  }
  return { text: out, ok: true }
}

/** Многострочный литерал объекта в стиле data-файлов. */
function renderObject(value, indent) {
  const inner = `${indent}    `
  const body = Object.entries(value)
    .map(([k, v]) => `${inner}${k}: ${typeof v === 'string' ? jsString(v, "'") : JSON.stringify(v)},`)
    .join('\n')
  return `{\n${body}\n${indent}}`
}

/**
 * Замена одного поля. Ищет старое значение в той форме, в какой оно записано, и
 * ставит новое в ТОЙ ЖЕ форме. Требует ровно одного вхождения: два вхождения
 * значат, что то же значение стоит ещё где-то, и слепая замена испортила бы
 * чужой шаг.
 */
function replaceField(text, field, oldValue, newValue) {
  const olds = sourceShapes(field, oldValue)
  for (let i = 0; i < olds.length; i++) {
    const old = olds[i]
    if (text.split(old).length !== 2) continue
    const fresh = sourceShapes(field, newValue)[i]
    if (fresh === undefined) continue
    // split/join, а не `replace`: у строкового шаблона `replace` трактует `$&`,
    // `$$`, '$`' и `$'` внутри ЗАМЕНЫ как подстановку, и прод-текст с долларом
    // («цена $5») уехал бы в файл искажённым. Проба: старое «старый текст»,
    // новое «цена $& за вход» давало «цена 'старый текст' за вход».
    return { text: text.split(old).join(fresh), ok: true }
  }
  return { text, ok: false }
}

// ===================== Синхронизация файла =====================

async function syncFile(file, { apiUrl, dryRun, token }) {
  const abs = path.resolve(process.cwd(), file)
  let text = fs.readFileSync(abs, 'utf8')
  delete require.cache[require.resolve(abs)]
  const data = require(abs)
  const quests = Array.isArray(data) ? data : [data]

  const applied = []
  const skipped = []
  const missingOnProd = []
  let compared = 0

  for (const quest of quests) {
    if (!quest?.quest_id) continue
    let bundle
    try {
      ;[bundle] = await fetchEditorQuestBundles(apiUrl, quest.quest_id, { token, confirm: !dryRun })
    } catch (error) {
      if (error?.statusCode !== 404) throw error
      missingOnProd.push(quest.quest_id)
      continue
    }
    if (!bundle || bundle.quest_id !== quest.quest_id || (
      !Array.isArray(bundle.steps) && !(typeof bundle.steps === 'string' && bundle.steps.trim())
    )) {
      throw new Error(`Некорректный ответ для квеста ${quest.quest_id}: ожидались quest_id и steps`)
    }
    const prodSteps = new Map(parseSteps(bundle).map((s) => [s.step_id, s]))
    compared += 1

    for (const step of quest.steps || []) {
      const prod = prodSteps.get(step.step_id)
      if (!prod) continue
      for (const field of diffStep(step, prod)) {
        // `poi_info` — многострочный объект, текстовый шаблон его не находит.
        const result = field === 'poi_info'
          ? replaceByAst(text, step.step_id, field, prod[field])
          : replaceField(text, field, step[field], prod[field])
        const row = { quest_id: quest.quest_id, step_id: step.step_id, field }
        if (result.ok) { text = result.text; applied.push(row) } else skipped.push(row)
      }
    }

    const order = diffOrder(quest.steps || [], parseSteps(bundle))
    if (order) {
      const result = reorderByAst(text, quest.quest_id, order.prod)
      const row = { quest_id: quest.quest_id, step_id: 'steps', field: 'order' }
      if (result.ok) { text = result.text; applied.push(row) } else skipped.push(row)
    }

    for (const { scope, field, local, prod } of diffQuestLevel(quest, bundle)) {
      const result = replaceField(text, field, local, prod)
      const row = { quest_id: quest.quest_id, step_id: scope, field }
      if (result.ok) { text = result.text; applied.push(row) } else skipped.push(row)
    }
  }

  if (!dryRun && applied.length) fs.writeFileSync(abs, text, 'utf8')
  return { file, applied, skipped, missingOnProd, compared }
}

// ===================== CLI =====================

const USAGE = `Перенос прод-контента квеста в локальный data-файл — #1554

Usage:
  node scripts/sync-quest-data-from-prod.js (--source <file> | --all) [--dry-run] [--api-url <url>] [--token <token>]

Options:
  --source <file>       один data-файл
  --all                 все локальные data-файлы корпуса
  --dry-run             репетиция: печатает правки, файлы не пишет
  --api-url <url>       адрес прода (по умолчанию METRAVEL_API_URL или https://metravel.by)
${EDITOR_TOKEN_USAGE}
  --help, -h            напечатать эту справку и выйти`

const CLI_SPEC = {
  name: 'sync-quest-data-from-prod',
  usage: USAGE,
  selection: 'quest data files',
  flags: {
    'api-url': { type: 'string', default: DEFAULT_API, stripTrailingSlash: true },
    ...EDITOR_TOKEN_FLAG,
    source: { type: 'string' },
    all: { type: 'boolean' },
    'dry-run': { type: 'boolean' },
  },
}

const parseArgs = (tokens) => parseCliTokens(tokens, CLI_SPEC)

async function main() {
  const args = parseCliArgs(process.argv, CLI_SPEC)
  if (!args.source && !args.all) {
    throw new UsageError('Укажи --source=scripts/<город>-quest-data.js или --all')
  }
  const files = requireNonEmptySelection(
    args.source ? [args.source] : localQuestDataFiles(process.cwd(), QUEST_DATA_FILE_PATTERN),
    {
      what: 'data-файлов квестов',
      source: args.source ? `--source ${args.source}` : '--all',
      message: 'синхронизация не выполнена: выборка пуста',
    },
  )

  let applied = 0
  let skipped = 0
  let missing = 0
  let compared = 0
  for (const file of files) {
    const result = await syncFile(file, args)
    compared += result.compared
    missing += result.missingOnProd.length
    if (!result.applied.length && !result.skipped.length && !result.missingOnProd.length) continue
    console.log(`\n${file}${args.dryRun ? ' [DRY]' : ''}`)
    for (const questId of result.missingOnProd) console.log(`  [${questId}] на проде нет — пропуск`)
    for (const row of result.applied) console.log(`  ← ${row.step_id} / ${row.field}`)
    for (const row of result.skipped) console.log(`  НЕ ЗАМЕНЕНО ${row.step_id} / ${row.field} — форма записи не опознана`)
    applied += result.applied.length
    skipped += result.skipped.length
  }

  if (!args.source && compared === 0) {
    throw new Error(`На ${args.apiUrl} не нашлось ни одного из ${missing} квестов корпуса. Проверь --api-url; синхронизация не выполнена.`)
  }
  console.log(`\nСравнено квестов: ${compared} из ${compared + missing}; на проде нет: ${missing}`)
  console.log(`\nПеренесено полей: ${applied}${args.dryRun ? ' (DRY RUN, файлы не тронуты)' : ''}`)
  if (skipped) {
    console.log(`Не заменено: ${skipped} — правь вручную и прогоняй сверку заново.`)
  }
  requireNoBatchFailures(skipped, {
    total: applied + skipped,
    message: `не заменено: ${skipped} — правь вручную и прогоняй сверку заново`,
  })
}

module.exports = { sourceShapes, jsString, replaceField, replaceByAst, reorderByAst, renderObject, comparableFields, parseArgs, syncFile, main }

if (require.main === module) {
  runCli(main, { name: CLI_SPEC.name, usage: USAGE })
}
