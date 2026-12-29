#!/usr/bin/env node
'use strict'
// Конвейер перевода квестов (#2199, серия QUEST-L10N).
//
// ЗАЧЕМ. Квесты написаны по-русски: 220 квестов, 2 186 шагов, 2,72 млн знаков
// (замер 04.10.2026). Перевод на четыре языка — около 11 млн знаков, и это не
// перевод статьи: надпись, которую игрок читает на месте, переводить нельзя;
// ответ, который он называет сам, обязан получить варианты на языке перевода;
// подсказка не должна выдать ответ. Без общих проверок ошибка подхода
// размножается на 880 пар «квест + язык».
//
// ЧТО ДЕЛАЕТ. Сам текст не переводит — переводит агент `quest-translator`
// (решение владельца 04.10.2026: агентские сессии, внешних платных API нет).
// Скрипт готовит агенту задание, проверяет результат и пишет его в базу через
// admin-API переводов (#2194). Источник правды — база, не git: файлы живут в
// игнорируемом `.codex-temp/quest-translations/<locale>/`.
//
//     npm run quest:translate -- next --count 10
//     npm run quest:translate -- prepare --quest krakow-dragon --locale pl
//     npm run quest:translate -- check --quest krakow-dragon --locale pl
//     npm run quest:translate -- upload --quest krakow-dragon --locale pl [--publish]
//     npm run quest:translate -- sweep krakow-dragon warsaw-mermaid … | --from-next 10
//     npm run quest:translate -- city-name --city 1 --locale pl --name Kraków
//     npm run quest:translate -- fix-ui-labels --locale pl [quest_id…] [--apply]
//     npm run quest:translate -- fix-phrases --locale pl --dict <словарь.json> [quest_id…] [--emulate-patch | --apply]
//     npm run quest:translate -- fix-title-numbers --locale pl --patch <патч.json> [quest_id…] [--emulate-patch | --apply]
//     npm run quest:translations:status -- [--locale pl]
//
// Волна «10 квестов × 4 локали» — это 40 пар, и без `sweep` оператор гонял
// `check` и `upload --publish` по 40 раз, ведя учёт состояний вручную (сессия
// 07.10.2026 закрывала это одноразовым shell-скриптом). `sweep` проходит все пары
// списка, публикует готовые и печатает состояние остальных одной строкой на пару.
//
// Переименование кнопки в интерфейсе (#3372: PL «Rozpocznij zadanie» →
// «Rozpocznij quest») оставляет прежнюю подпись в сотне опубликованных пар, и
// прогон каждой через переводчика и проверяющего — сотни агентов ради одной
// цитаты. `fix-ui-labels` меняет прежнюю подпись на действующую сам и
// публикует без повторной смысловой проверки только тогда, когда обратная
// подстановка возвращает принятый перевод байт в байт (#3799).
//
// Та же беда у массовой правки русского текста: патч одной формулы на 365
// шагов (#3800: «нажми «Далее»» → «продолжай маршрут» на точках по желанию)
// делает устаревшими ~1100 пар «шаг + локаль». `fix-phrases` переносит правку
// словарём фраз локали, который один раз проверяет переводчик, и публикует
// пару без повторной проверки только через гейт `phraseFixes.verifyPhraseFixGate`.
//
// Номер точки рисует интерфейс, и из русских названий он убран (#5271:
// «2. Букет у каменного бортика» → «Букет у каменного бортика»). Переводить
// заново нечего — `fix-title-numbers` срезает тот же префикс в названии
// перевода и публикует пару только через гейт `titleNumbers.verifyTitleNumberGate`.
//
// Правила перевода и порядок работы — docs/QUEST_TRANSLATION_GUIDE.md.

const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

const {
  ExpectedFailureError,
  UsageError,
  parseCliArgs,
  parseCliTokens,
  requireNoBatchFailures,
  requireNonEmptySelection,
  runCli,
} = require('./lib/cli-contract')
const { createApi, resolveToken } = require('./lib/questTranslation/api')
const { sourceForBatch, canonicalCity, matchesTaskIdentity, isFreshPublishedDocument, matchesPublishedDocument, verifyBatchReceipt, verifyBatchSource } = require('./lib/questTranslation/batchPublication')
const { isCityNameInOtherScript } = require('../utils/questSeo')
const { targetPolicy, TokenError, formatTokenError } = require('./lib/metravel-token')
const {
  mergeReview,
  reviewState,
  runStructuralChecks,
  sourceDigest,
  uploadBlockers,
} = require('./lib/questTranslation/checks')
const { FreshnessError, snapshotDigest, patchFreshnessProblems, reviewedFreshnessProblems, verifyPreparedSnapshot, verifyFreshBeforePut } = require('./lib/questTranslation/writeFreshness')
const { getQuestContentLocales } = require('./lib/questTranslation/locales')
const { describeMismatch, documentDigest, planUiLabelFix, verifyUiLabelOnlyDiff } = require('./lib/questTranslation/uiLabels')
const {
  loadPhraseDict,
  planPhraseFix,
  rawSourceSteps,
  sourceAtPatch,
  verifyPhraseFixGate,
} = require('./lib/questTranslation/phraseFixes')
const {
  loadTitlePatch,
  planTitleNumberFix,
  sourceAtTitlePatch,
  verifyTitleNumberGate,
} = require('./lib/questTranslation/titleNumbers')
const {
  DEFAULT_WORK_DIR,
  QUEST_ID_PATTERN,
  ROOT,
  apiStep,
  artifactPaths,
  buildReviewTask,
  buildTask,
  collectUiLabels,
  loadGlossary,
  planSteps,
  readJsonFile,
  relative,
  sourceFromBundle,
  writeJsonFile,
} = require('./lib/questTranslation/task')

const NAME = 'quest-translate'
const STARTS_WINDOW_DAYS = 90
// Сколько уже переведённых квестов того же города читать ради согласованных имён.
const ACCEPTED_NAMES_QUESTS = 3
// План читает источник одним снимком; перед записью его сверяют заново: verifyFreshBeforePut или publishSweepBatch.
const PLAN_READ = { confirm: false }
const ORDERS = ['starts', 'catalog']

// Какие флаги понимает каждая подкоманда: флаг чужой подкоманды — ошибка вызова,
// а не молча проигнорированный аргумент (`check --publish` ничего не публикует).
const COMMANDS = {
  next: { required: ['count'], optional: ['order', 'json'] },
  prepare: { required: ['quest', 'locale'], optional: ['force'] },
  check: { required: ['quest', 'locale'], optional: [] },
  upload: { required: ['quest', 'locale'], optional: ['publish', 'force', 'unpublish'] },
  sweep: { required: [], optional: ['from-next', 'order', 'json'] },
  status: { required: [], optional: ['locale', 'json'] },
  'city-name': { required: ['city', 'locale', 'name'], optional: [] },
  'fix-ui-labels': { required: ['locale'], optional: ['apply', 'json'] },
  'fix-phrases': { required: ['locale', 'dict'], optional: ['apply', 'emulate-patch', 'json'] },
  'fix-title-numbers': { required: ['locale', 'patch'], optional: ['apply', 'emulate-patch', 'json'] },
}
// Подкоманды, которые принимают список quest_id операндами.
const QUEST_LIST_COMMANDS = new Set(['sweep', 'fix-ui-labels', 'fix-phrases', 'fix-title-numbers'])
const SHARED_FLAGS = ['api-url', 'token', 'work-dir']

// Состояния пары «квест + локаль» в отчёте `sweep` — в порядке конвейера.
const SWEEP = {
  NO_TASK: 'no_task',
  AWAITING_TRANSLATION: 'awaiting_translation',
  STRUCT_FAIL: 'struct_fail',
  NEEDS_REVIEW: 'needs_review',
  REVIEW_REFUSED: 'review_refused',
  UPLOAD_FAILED: 'upload_failed',
  // Пара не дошла до вердикта: сервер не отдал источник или перевод, битый task.json.
  ERROR: 'error',
  PUBLISHED: 'published',
}
// Отказы: пара требует правки, а не ожидания агента. Они и дают ненулевой выход.
const SWEEP_FAILURES = new Set([SWEEP.STRUCT_FAIL, SWEEP.REVIEW_REFUSED, SWEEP.UPLOAD_FAILED, SWEEP.ERROR])
// Сколько причин отказа показывать в строке отчёта; полный список — в --json.
const SWEEP_DETAILS_SHOWN = 2

const USAGE = `Usage:
  node scripts/quest-translate.js next --count <n> [--order starts|catalog] [--json]
  node scripts/quest-translate.js prepare --quest <quest_id> --locale <код> [--force]
  node scripts/quest-translate.js check --quest <quest_id> --locale <код>
  node scripts/quest-translate.js upload --quest <quest_id> --locale <код> [--publish | --unpublish] [--force]
  node scripts/quest-translate.js sweep <quest_id>… | --from-next <n> [--order starts|catalog] [--json]
  node scripts/quest-translate.js status [--locale <код>] [--json]
  node scripts/quest-translate.js city-name --city <id> --locale <код> --name <название>
  node scripts/quest-translate.js fix-ui-labels --locale <код> [<quest_id>…] [--apply] [--json]
  node scripts/quest-translate.js fix-phrases --locale <код> --dict <файл> [<quest_id>…] [--emulate-patch | --apply] [--json]
  node scripts/quest-translate.js fix-title-numbers --locale <код> --patch <файл> [<quest_id>…] [--emulate-patch | --apply] [--json]

Подкоманды:
  next        следующие квесты без полного перевода и города без названия на локали
  prepare     задание агенту quest-translator: <work-dir>/<locale>/<quest_id>.task.json
  check       структурные проверки <quest_id>.json и вердикт смысловой проверки
  upload      запись перевода через API: черновик, с --publish — публикация
  sweep       волна: по каждой паре «квест + локаль» — состояние, готовые публикуются
  status      сводка published/draft/missing/stale по локалям
  city-name   название города квеста на локали
  fix-ui-labels  прежняя подпись кнопки → действующая в опубликованных переводах;
              без --apply только отчёт, публикуется лишь diff из одной подписи
  fix-phrases  принятая правка русского текста → перевод по словарю фраз локали;
              без --apply только отчёт, публикуется лишь пара, прошедшая гейт
  fix-title-numbers  порядковый номер, убранный из русских названий точек, срезается
              и в названиях перевода; без --apply только отчёт, публикуется лишь
              пара, прошедшая гейт

Опции:
  --count <n>          сколько квестов вернуть (next)
  --from-next <n>      sweep по первым <n> квестам выборки next вместо списка quest_id
  --order <порядок>    starts — по числу стартов (по умолчанию), catalog — по каталогу
  --publish            опубликовать: только при зелёных структурных и смысловой проверках
  --unpublish          записать черновик поверх опубликованного перевода: игроки вернутся на русский
  --force              переводить и перезаписывать шаги с ручным переводом (origin: human)
  --apply              fix-ui-labels, fix-phrases, fix-title-numbers: записать исправленные пары (без флага — dry-run)
  --dict <файл>        fix-phrases: словарь фраз локали (scripts/lib/questTranslation/phrase-fixes/)
  --patch <файл>       fix-title-numbers: принятый русский патч названий (формат apply-quest-patches + before.title)
  --emulate-patch      fix-phrases, fix-title-numbers, dry-run: считать русский патч уже опубликованным
  --api-url <url>      API (по умолчанию https://metravel.by)
  --token <token>      токен QA104; METRAVEL_TOKEN, выделенный кэш QA104 или прежний общий кэш
  --work-dir <путь>    каталог артефактов (по умолчанию ${DEFAULT_WORK_DIR})
  --json               машиночитаемый результат на stdout`

const CLI_SPEC = {
  name: NAME,
  usage: USAGE,
  // Подкоманды работают с одной названной парой «квест + локаль» либо печатают
  // отчёт (пустой `next` — законный итог серии, а не ошибка выборки); выборку
  // делает только `sweep`: список квестов — явный или первые n из `next`.
  selection: 'квесты волны sweep (аргументы или --from-next)',
  flags: {
    quest: { type: 'string', valueName: 'quest_id' },
    locale: { type: 'string', valueName: 'код локали' },
    count: { type: 'int', min: 1 },
    'from-next': { type: 'int', min: 1 },
    city: { type: 'int', min: 1 },
    name: { type: 'string', allowLeadingDash: true },
    order: { type: 'string', valueName: 'starts|catalog' },
    publish: { type: 'boolean' },
    force: { type: 'boolean' },
    unpublish: { type: 'boolean' },
    apply: { type: 'boolean' },
    dict: { type: 'string', valueName: 'путь' },
    patch: { type: 'string', valueName: 'путь' },
    'emulate-patch': { type: 'boolean' },
    json: { type: 'boolean' },
    'api-url': { type: 'string', default: 'https://metravel.by', stripTrailingSlash: true },
    token: { type: 'string', allowLeadingDash: true },
    'work-dir': { type: 'string', default: DEFAULT_WORK_DIR },
  },
  positionals: { key: 'commands', min: 1, valueName: 'подкоманда' },
}

const camel = (flag) => flag.replace(/-([a-z])/g, (_match, char) => char.toUpperCase())
const isSet = (value) => value !== null && value !== false && value !== undefined

/**
 * Разбор и проверка вызова: одна подкоманда, только её флаги, известная локаль.
 * Операнды после подкоманды принимает только `sweep` — это quest_id волны.
 */
function resolveInvocation(args) {
  const [command, ...operands] = args.commands
  if (!Object.hasOwn(COMMANDS, command) || (operands.length && !QUEST_LIST_COMMANDS.has(command))) {
    throw new UsageError(`нужна одна подкоманда: ${Object.keys(COMMANDS).join(', ')}`)
  }
  if (command === 'sweep') {
    if (operands.length && isSet(args.fromNext)) throw new UsageError('sweep: либо список quest_id, либо --from-next')
    if (!operands.length && !isSet(args.fromNext)) throw new UsageError('sweep: нужен список quest_id или --from-next <n>')
    if (operands.length && isSet(args.order)) throw new UsageError('sweep: --order имеет смысл только с --from-next')
  }
  if ((command === 'fix-phrases' || command === 'fix-title-numbers') && args.apply && args.emulatePatch) {
    throw new UsageError(`${command}: --emulate-patch только для dry-run — записывать пару по непубликованному источнику нельзя`)
  }
  const bad = operands.find((questId) => !QUEST_ID_PATTERN.test(questId))
  if (bad) throw new UsageError(`${command}: "${bad}" — не quest_id (slug вида krakow-dragon)`)
  const { required, optional } = COMMANDS[command]
  const allowed = new Set([...required, ...optional, ...SHARED_FLAGS])
  for (const flag of Object.keys(CLI_SPEC.flags)) {
    if (!allowed.has(flag) && isSet(args[camel(flag)])) throw new UsageError(`--${flag} не относится к ${command}`)
  }
  for (const flag of required) {
    if (!isSet(args[camel(flag)])) throw new UsageError(`${command}: нужен --${flag}`)
  }
  const { targets } = getQuestContentLocales()
  if (args.locale !== null && !targets.includes(args.locale)) {
    throw new UsageError(`--locale ${args.locale}: локали перевода — ${targets.join(', ')}`)
  }
  if (args.order !== null && !ORDERS.includes(args.order)) {
    throw new UsageError(`--order ${args.order}: допустимо ${ORDERS.join(' | ')}`)
  }
  return command
}

const parseArgs = (tokens) => parseCliTokens(tokens, CLI_SPEC)

const isIncomplete = (row) =>
  !row || row.state !== 'published' || row.missing_step_ids.length > 0 || row.stale_step_ids.length > 0 ||
  row.finale === 'missing' || row.finale === 'stale'

/** Статус переводов, сгруппированный по квесту: `Map<quest_id, Map<locale, row>>`. */
function indexStatus(rows) {
  const byQuest = new Map()
  for (const row of rows) {
    if (!byQuest.has(row.quest_id)) byQuest.set(row.quest_id, new Map())
    byQuest.get(row.quest_id).set(row.locale, row)
  }
  return byQuest
}

/**
 * Число стартов по квестам из серверной воронки (`quest:funnel`, топ за окно).
 * Порядок перевода — приоритет, а не корректность: воронка ходит в прод-базу по
 * SSH, и её сбой не должен останавливать ежедневную пачку — порядок падает до
 * каталожного с предупреждением в stderr.
 */
function readStartsRanking() {
  const run = spawnSync(
    process.execPath,
    [path.join(ROOT, 'scripts', 'quest-funnel.js'), '--json', '--days', String(STARTS_WINDOW_DAYS)],
    { encoding: 'utf8', timeout: 120000 },
  )
  try {
    if (run.status !== 0) throw new Error((run.stderr || '').trim().split('\n').pop() || `exit ${run.status}`)
    const report = JSON.parse(run.stdout)
    return new Map(report.topQuests.map((row) => [row.slug, row.answered]))
  } catch (error) {
    console.error(`[${NAME}] воронка стартов недоступна (${error.message}) — порядок по каталогу`)
    return null
  }
}

/** Квесты без полного перевода в порядке приоритета; первые `count` — пачка. */
async function selectPending({ count, order }, api) {
  const { targets } = getQuestContentLocales()
  const [statusRows, catalog] = [await api.getStatus(), await api.getCatalog()]
  const status = indexStatus(statusRows)
  const pending = catalog
    .map((quest) => {
      const rows = status.get(quest.quest_id) || new Map()
      const locales = targets.filter((code) => isIncomplete(rows.get(code)))
      return { quest, rows, locales }
    })
    .filter((entry) => entry.locales.length > 0)

  const starts = (order || 'starts') === 'starts' ? readStartsRanking() : null
  const startsOf = (entry) => (starts && starts.get(entry.quest.quest_id)) || 0
  pending.sort(
    (a, b) =>
      startsOf(b) - startsOf(a) ||
      (b.quest.completions_count || 0) - (a.quest.completions_count || 0) ||
      a.quest.id - b.quest.id,
  )
  return { order: starts ? 'starts' : 'catalog', remaining: pending.length, batch: pending.slice(0, count), status }
}

/** Города пачки без названия на локали: под `?lang=` сервер отдаёт каноническое имя. */
async function collectCitiesWithoutName(api, batch) {
  const cities = new Map()
  if (!batch.length) return []
  const wanted = new Set(batch.map((entry) => entry.quest.quest_id))
  for (const code of getQuestContentLocales().targets) {
    for (const quest of await api.getCatalog(code)) {
      if (!wanted.has(quest.quest_id) || quest.city_name !== quest.city_name_canonical) continue
      const cityId = Number(quest.city_id)
      if (!cities.has(cityId)) cities.set(cityId, { city_id: cityId, name: quest.city_name_canonical, locales: [] })
      if (!cities.get(cityId).locales.includes(code)) cities.get(cityId).locales.push(code)
    }
  }
  return [...cities.values()]
}

async function commandNext(args, api) {
  const { order, remaining, batch } = await selectPending(args, api)
  const cities = await collectCitiesWithoutName(api, batch)

  const describe = (row) => {
    if (!row) return 'missing'
    const stale = row.stale_step_ids.length ? `, stale ${row.stale_step_ids.length}` : ''
    const missing = row.state !== 'missing' && row.missing_step_ids.length ? `, без ${row.missing_step_ids.length} шагов` : ''
    const finale = row.finale === 'missing' || row.finale === 'stale' ? `, finale ${row.finale}` : ''
    return `${row.state}${stale}${missing}${finale}`
  }
  const result = {
    order,
    remaining,
    quests: batch.map(({ quest, rows, locales }) => ({
      id: quest.id,
      quest_id: quest.quest_id,
      title: quest.title,
      city_id: Number(quest.city_id),
      locales: Object.fromEntries(locales.map((code) => [code, describe(rows.get(code))])),
    })),
    cities,
  }
  if (args.json) return process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)

  console.log(`Квестов без полного перевода: ${result.remaining}; в пачке ${result.quests.length} (порядок: ${result.order})`)
  for (const quest of result.quests) {
    const locales = Object.entries(quest.locales).map(([code, state]) => `${code}: ${state}`).join('; ')
    console.log(`  ${quest.quest_id} (id ${quest.id}) — ${locales}`)
  }
  if (result.cities.length) {
    console.log('Города без названия на локали (совпадает с русским — перевести командой city-name):')
    for (const city of result.cities) console.log(`  ${city.name} (city ${city.city_id}): ${city.locales.join(', ')}`)
  }
  return undefined
}

/** Имена, уже принятые в опубликованных переводах квестов того же города. */
async function collectAcceptedNames(api, bundle, locale, statusRows) {
  const published = new Set(
    statusRows.filter((row) => row.state === 'published' && row.quest_id !== bundle.quest_id).map((row) => row.quest_id),
  )
  if (!published.size || !bundle.city) return []
  const sameCity = (await api.getCatalog())
    .filter((quest) => published.has(quest.quest_id) && Number(quest.city_id) === Number(bundle.city.id))
    .slice(0, ACCEPTED_NAMES_QUESTS)
  const names = new Map()
  for (const quest of sameCity) {
    const [bundleSteps, translation] = [rawSourceSteps(await api.getBundle(quest.quest_id)), await api.getTranslation(quest.id, locale)]
    if (!translation) continue
    const translated = new Map(translation.steps.map((step) => [step.step_id, step]))
    for (const [stepPk, step] of bundleSteps) {
      const target = translated.get(stepPk)
      if (step.location && target && target.location && !names.has(step.location)) {
        names.set(step.location, { source: step.location, target: target.location, from_quest: quest.quest_id })
      }
    }
  }
  return [...names.values()]
}

async function commandPrepare(args, api) {
  const { sourceLocale } = getQuestContentLocales()
  const paths = artifactPaths(args.workDir, args.locale, args.quest)
  const bundle = await api.getEditorBundle(args.quest)
  const source = sourceFromBundle(bundle)

  // Без входа задание не создаётся: в нём не было бы снимка принятого перевода,
  // и публикация отказала бы уже после перевода и смысловой проверки.
  const statusRows = await api.getStatus(args.locale)
  const statusRow = statusRows.find((row) => row.quest_id === args.quest) || null
  // The status summary may already be stale, including state=missing.
  let existing = await api.getTranslation(bundle.id, args.locale)
  const acceptedSha256 = snapshotDigest(existing)
  const acceptedNames = await collectAcceptedNames(api, bundle, args.locale, statusRows)
  const notes = []

  const plan = planSteps({ source, statusRow, existing, force: args.force })
  if (plan.locked.length) notes.push(`Шаги с ручным переводом не трогать: ${plan.locked.join(', ')}.`)
  if (plan.mode === 'incremental' && !plan.translate.length && !plan.finaleOutdated) {
    console.log(`${args.quest} → ${args.locale}: перевод опубликован и актуален, переводить нечего — задание не создано`)
    return
  }
  // Шаг вне задания копируется без изменений: с прежней подписью кнопки он навсегда
  // держал бы проверку ui_labels красной, поэтому подпись меняется уже в existing.
  if (existing) {
    const uiLabels = collectUiLabels({ source, sourceLocale, locale: args.locale })
    const migrated = planUiLabelFix({ source, accepted: existing, uiLabels })
    if (migrated.replacements.length) {
      existing = migrated.translation
      const ids = [...new Set(migrated.replacements.map((entry) => entry.step_id))]
      notes.push(`В existing прежняя подпись кнопки заменена на действующую (шаги ${ids.join(', ')}).`)
    }
  }

  const task = buildTask({
    bundle,
    locale: args.locale,
    sourceLocale,
    plan,
    existing,
    glossary: loadGlossary(args.locale),
    acceptedNames,
    paths,
    notes,
  })
  task.accepted_sha256 = acceptedSha256
  writeJsonFile(paths.task, task)
  console.log(`Задание: ${relative(paths.task)}`)
  console.log(`  режим ${plan.mode}; шагов к переводу ${plan.translate.length} из ${source.steps.length}; результат → ${relative(paths.translation)}`)
}

/** Файл артефакта пары: битый JSON — отказ с путём, а не стек посреди волны `sweep`. */
function readAgentJson(filePath) {
  try {
    return readJsonFile(filePath)
  } catch (error) {
    throw new ExpectedFailureError(`${relative(filePath)} — не JSON: ${error.message}`)
  }
}

function loadArtifacts(args) {
  const paths = artifactPaths(args.workDir, args.locale, args.quest)
  const task = readJsonFile(paths.task)
  if (!task) throw new ExpectedFailureError(`нет задания ${relative(paths.task)} — сначала prepare`)
  const translation = readAgentJson(paths.translation)
  if (!translation) throw new ExpectedFailureError(`нет файла перевода ${relative(paths.translation)}`)
  return { paths, task, translation }
}

/** Проверки одного перевода; итог записывается в `checks` файла перевода. */
function evaluate(args) {
  const { paths, task, translation } = loadArtifacts(args)
  // Подписи кнопок — по интерфейсу сейчас, а не по снимку prepare: кнопку могли переименовать.
  const uiLabels = collectUiLabels({ source: task.source, sourceLocale: task.source_locale, locale: task.locale })
  const structural = runStructuralChecks({ task, translation, uiLabels })
  const structuralOk = structural.every((entry) => entry.ok)
  const review = structuralOk ? readAgentJson(paths.review) : null
  const semantic = structuralOk ? mergeReview({ task, translation, review }) : []
  const checks = [...structural, ...semantic]
  if (translation && typeof translation === 'object' && !Array.isArray(translation)) {
    writeJsonFile(paths.translation, { ...translation, checks })
  }
  // Задание проверяющему пересобирается каждый раз: после правки перевода старый
  // вердикт недействителен, и проверять нужно уже новую версию.
  if (structuralOk) writeJsonFile(paths.reviewTask, buildReviewTask({ task: { ...task, ui_labels: uiLabels }, translation, paths }))
  return {
    paths,
    task,
    translation,
    checks,
    structuralOk,
    reviewed: semantic.length > 0,
    reviewState: structuralOk ? reviewState({ task, translation, review }) : 'none',
  }
}

function printCheckReport({ task, checks }) {
  const scopes = [{ id: null, label: 'квест (название, финал, набор шагов)' }]
  for (const step of task.source.steps) scopes.push({ id: step.step_id, label: `шаг «${step.slug}»` })
  for (const scope of scopes) {
    const entries = checks.filter((entry) => entry.step_id === scope.id)
    if (!entries.length) {
      console.log(`  нет   ${scope.label}`)
      continue
    }
    const failed = entries.filter((entry) => !entry.ok)
    console.log(`  ${failed.length ? 'ОТКАЗ' : 'ok   '} ${scope.label}: ${entries.length - failed.length}/${entries.length}`)
    for (const entry of failed) console.log(`        ${entry.check}: ${entry.detail}`)
  }
}

function commandCheck(args) {
  const result = evaluate(args)
  console.log(`Проверки ${args.quest} → ${args.locale}:`)
  printCheckReport(result)
  const failed = result.checks.filter((entry) => !entry.ok).length
  if (failed) throw new ExpectedFailureError(`${args.quest} → ${args.locale}: не пройдено проверок: ${failed}`)
  console.log(
    result.reviewed
      ? 'Структурные и смысловая проверки зелёные — можно upload --publish.'
      : `Структурные проверки зелёные. Смысловая проверка: задание ${relative(result.paths.reviewTask)} — без её вердикта публикация закрыта.`,
  )
}

/** Тело PUT: шаги с ручным переводом на сервере без --force остаются серверными. */
function buildDocument({ translation, existing, publish, force }) {
  const human = new Map(
    force ? [] : ((existing && existing.steps) || []).filter((step) => step.origin === 'human').map((step) => [step.step_id, step]),
  )
  return {
    document: {
      title: translation.title,
      status: publish ? 'published' : 'draft',
      finale: translation.finale ? { text: translation.finale.text } : null,
      steps: translation.steps.map((step) => apiStep(human.get(step.step_id) || step)),
    },
    keptHuman: [...human.keys()],
  }
}

/**
 * Запись проверенного перевода: гейт публикации, защита опубликованного от
 * черновика, PUT и разбор отказа сервера. Общее ядро `upload` и `sweep`.
 * `existing` — перевод с сервера, если вызывающий его уже прочитал.
 */
const TRANSLATION_ERROR_CODES = new Set([
  'source_locale', 'unsupported_locale', 'unknown_step_id', 'duplicate_step_id', 'missing_steps',
  'missing_finale', 'unknown_finale', 'required', 'invalid', 'null', 'blank', 'empty',
  'max_length', 'min_length', 'max_value', 'min_value', 'invalid_choice', 'does_not_exist',
  'incorrect_type', 'not_a_list',
])
const TRANSLATION_ERROR_FIELDS = new Set([
  'locale', 'status', 'steps', 'finale', 'step_id', 'title', 'location', 'story', 'task', 'hint',
  'answer_variants', 'answer_pattern', 'description', 'text', 'non_field_errors',
])

// Server error strings can reflect Authorization or secret-bearing URLs. Only
// known structural codes/field names and bounded numeric ids may reach output.
function safeTranslationRejection(document) {
  const errors = document && Array.isArray(document.errors) ? document.errors.slice(0, 20) : []
  const shown = errors.flatMap((error) => {
    if (!error || typeof error !== 'object' || !TRANSLATION_ERROR_CODES.has(error.code)) return []
    const step = Number.isSafeInteger(error.step_id) && error.step_id > 0 ? ` step ${error.step_id}` : ''
    let field = TRANSLATION_ERROR_FIELDS.has(error.field) ? error.field : ''
    if (!field && typeof error.field === 'string') {
      const match = /^steps\.[0-9]{1,6}\.([a-z_]+)$/.exec(error.field)
      if (match && TRANSLATION_ERROR_FIELDS.has(match[1])) field = error.field
    }
    return [`${error.code}${step}${field ? ` (${field})` : ''}`]
  })
  if (!shown.length) return formatTokenError(new TokenError('response', { status: 400 }))
  const missing = document && Array.isArray(document.missing_step_ids)
    ? document.missing_step_ids.filter((id) => Number.isSafeInteger(id) && id > 0).slice(0, 50) : []
  return `сервер отклонил перевод: ${shown.join('; ')}` + (missing.length ? `; missing_step_ids: ${missing.join(', ')}` : '')
}

/**
 * #4364: каталог локали — один запрос на волну, а не на пару «квест + локаль».
 * Обещание кэшируется, чтобы параллельные пары не повторяли запрос.
 */
const catalogCache = new WeakMap()
function catalogOf(api, locale) {
  if (!catalogCache.has(api)) catalogCache.set(api, new Map())
  const byLocale = catalogCache.get(api)
  if (!byLocale.has(locale)) byLocale.set(locale, api.getCatalog(locale))
  return byLocale.get(locale)
}

/**
 * #4364: город без названия на локали сервер отдаёт по-русски, и опубликованная
 * страница получает русский префикс в title («Хельсинки — Helsinki Quest: …»).
 * Публикация ждёт `city-name`, пока имя города не в письменности перевода.
 */
async function untranslatedCityBlocker(api, quest, locale, translation) {
  const row = (await catalogOf(api, locale)).find((entry) => entry.quest_id === quest)
  if (!row) return null
  const name = row.city_name_localized ?? row.city_name
  if (!isCityNameInOtherScript(name, translation && translation.title)) return null
  return `у города «${name}» нет названия на ${locale} — сначала city-name --city ${row.city_id} --locale ${locale} --name <название>`
}

async function uploadEvaluated({ api, result, quest, locale, publish, unpublish = false, force = false, existing }) {
  const blockers = uploadBlockers(result.checks, { publish })
  if (blockers.length) {
    throw new ExpectedFailureError(
      `${quest} → ${locale}: ${publish ? 'публикация' : 'запись черновика'} закрыта — ${blockers[0]}` +
        (blockers.length > 1 ? ` (и ещё ${blockers.length - 1})` : ''),
    )
  }
  if (publish) {
    const cityBlocker = await untranslatedCityBlocker(api, quest, locale, result.translation)
    if (cityBlocker) throw new ExpectedFailureError(`${quest} → ${locale}: публикация закрыта — ${cityBlocker}`)
  }
  const questPk = result.task.quest.id
  const server = existing === undefined ? await api.getTranslation(questPk, locale) : existing
  if (server && server.status === 'published' && !publish && !unpublish) {
    throw new ExpectedFailureError(
      `${quest} → ${locale}: перевод опубликован, запись черновиком снимет его с показа — нужен --publish (или --unpublish)`,
    )
  }
  if (publish) verifyPreparedSnapshot({ task: result.task, accepted: server, quest, locale })
  const { document, keptHuman } = buildDocument({ translation: result.translation, existing: server, publish, force })
  if (publish) {
    await verifyFreshBeforePut({
      api, quest, locale, questPk, accepted: server, source: result.task.source,
      check: (accepted) => reviewedFreshnessProblems({ accepted, translatedIds: result.task.translate_step_ids, force }),
    })
  }
  const response = await api.putTranslation(questPk, locale, document)
  if (response.status === 400) throw new ExpectedFailureError(safeTranslationRejection(response.json))
  if (response.status !== 200) {
    throw new ExpectedFailureError(formatTokenError(new TokenError(
      response.status === 401 || response.status === 403 ? 'authentication' : 'response', { status: response.status },
    )))
  }
  return { document, keptHuman }
}

async function commandUpload(args, api) {
  if (args.publish && args.unpublish) throw new UsageError('--publish и --unpublish исключают друг друга')
  const result = evaluate(args)
  const blockers = uploadBlockers(result.checks, { publish: args.publish })
  if (blockers.length) printCheckReport(result)
  else if (sourceDigest(result.task.source) !== sourceDigest(sourceFromBundle(await api.getEditorBundle(args.quest)))) {
    throw new ExpectedFailureError(`${args.quest} → ${args.locale}: задание от прежней версии источника — prepare заново`)
  }
  const { quest, locale, publish, unpublish, force } = args
  const { document, keptHuman } = await uploadEvaluated({ api, result, quest, locale, publish, unpublish, force })
  const failed = result.checks.filter((entry) => !entry.ok).length
  console.log(
    `${args.quest} → ${args.locale}: записан как ${document.status}, шагов ${document.steps.length}` +
      (keptHuman.length ? `; ручной перевод сохранён в шагах ${keptHuman.join(', ')}` : '') +
      (failed ? `; не пройдено проверок: ${failed} — остаётся черновиком` : ''),
  )
}

const failedChecks = (checks) => checks.filter((entry) => !entry.ok).map((entry) => `${entry.check}: ${entry.detail}`)

// A status summary is a hint, not proof: confirm the actual versioned,
// complete, non-stale document and recheck the source before reporting it.
function reconciledPublication(bundle, source, details = ['уже опубликован на сервере']) {
  return { status: SWEEP.PUBLISHED, details, reconciled: {
    questPk: bundle.id, cityId: canonicalCity(bundle).id, cityName: canonicalCity(bundle).name, source: sourceDigest(source),
  } }
}

/**
 * Состояние одной пары волны; готовит план, но НИКОГДА не пишет на сервер.
 * `currentBundle` — кэшированный канонический источник для всех локалей квеста.
 */
async function sweepPair({ api, workDir, quest, locale, statusRow, currentBundle }) {
  const paths = artifactPaths(workDir, locale, quest)
  // Сервер считает перевод полным и актуальным: на нём `prepare` задания не создаёт
  // («переводить нечего»), поэтому локальные файлы такой пары — прошлая работа.
  const serverDone = !isIncomplete(statusRow)
  const task = readAgentJson(paths.task)
  if (!task && !serverDone) return { status: SWEEP.NO_TASK, details: [`нет ${relative(paths.task)} — prepare`] }
  const bundle = await currentBundle(quest)
  const source = sourceForBatch(bundle)
  if (!canonicalCity(bundle) || !Number.isSafeInteger(bundle.id) || bundle.id <= 0 || bundle.quest_id !== quest) {
    return { status: SWEEP.ERROR, details: ['не подтверждён канонический квест и город'] }
  }
  if (task && !matchesTaskIdentity(task, bundle, quest, locale)) {
    return { status: SWEEP.NO_TASK, details: ['задание относится к другому квесту, городу или локали — prepare заново'] }
  }
  // Reconciliation is a strict, versioned read, never a content-only comparison
  // against the old status summary. Keep its snapshot if publication is needed.
  let snapshot
  if (serverDone) snapshot = await api.getVersionedTranslation(bundle.id, locale)
  if (!task) {
    return isFreshPublishedDocument(snapshot?.document, source)
      ? reconciledPublication(bundle, source)
      : { status: SWEEP.NO_TASK, details: [`нет ${relative(paths.task)} — prepare`] }
  }
  // The old artifact may refer to a superseded source. A separately accepted
  // fresh server document is still an observed publication, never our write.
  if (sourceDigest(task.source) !== sourceDigest(source)) {
    const why = `${relative(paths.task)} — задание от прежней версии источника`
    if (isFreshPublishedDocument(snapshot?.document, source)) {
      return reconciledPublication(bundle, source, [`уже опубликован на сервере; ${why}`])
    }
    return { status: SWEEP.NO_TASK, details: [`${why}: prepare заново`] }
  }
  const hasTranslation = fs.existsSync(paths.translation)
  if (snapshot && hasTranslation) {
    let local = null
    try { local = readJsonFile(paths.translation) } catch { /* not evidence */ }
    if (matchesPublishedDocument(snapshot.document, local, source)) return reconciledPublication(bundle, source)
  }
  if (!hasTranslation) {
    return { status: SWEEP.AWAITING_TRANSLATION, details: [`нет ${relative(paths.translation)} — quest-translator по ${relative(paths.task)}`] }
  }

  let result
  try {
    result = evaluate({ workDir, quest, locale })
  } catch (error) {
    if (!(error instanceof ExpectedFailureError)) throw error
    return { status: SWEEP.STRUCT_FAIL, details: [error.message] }
  }
  if (!result.structuralOk) return { status: SWEEP.STRUCT_FAIL, details: failedChecks(result.checks) }
  if (result.reviewState !== 'current') {
    const why = result.reviewState === 'stale' ? 'вердикт от другой версии перевода или источника' : 'нет вердикта'
    return { status: SWEEP.NEEDS_REVIEW, details: [`${why} — quest-translator по ${relative(result.paths.reviewTask)}`] }
  }
  const refused = failedChecks(result.checks)
  if (refused.length) return { status: SWEEP.REVIEW_REFUSED, details: refused }

  try {
    // All ready documents must pass the same publish gate as upload, without
    // using the legacy single-locale writer. A failed preflight blocks the ready
    // set rather than silently sending a smaller, partially approved batch.
    const blockers = uploadBlockers(result.checks, { publish: true })
    if (blockers.length) throw new ExpectedFailureError(`публикация закрыта — ${blockers[0]}`)
    if (!matchesTaskIdentity(result.task, bundle, quest, locale) ||
        sourceDigest(result.task.source) !== sourceDigest(sourceForBatch(bundle))) {
      throw new FreshnessError('задание изменилось после проверки источника — prepare заново')
    }
    const city = canonicalCity(bundle)
    if (!snapshot) snapshot = await api.getVersionedTranslation(bundle.id, locale)
    const { document, keptHuman } = buildDocument({ translation: result.translation,
      existing: snapshot.document, publish: true, force: false })
    // Exact already-published content requires no mutation; stale or incomplete
    // status still needs the reviewed document to be written afresh.
    if (matchesPublishedDocument(snapshot.document, document, source)) return reconciledPublication(bundle, source)
    const localizedCity = await api.getVersionedCity(city.id, locale)
    if (localizedCity?.id !== city.id || localizedCity.name_canonical !== city.name ||
        typeof localizedCity.name !== 'string' || !localizedCity.name.trim()) {
      throw new ExpectedFailureError('канонический город квеста не подтверждён на локали — batch PUT не выполнен')
    }
    if (isCityNameInOtherScript(localizedCity.name, result.translation.title)) {
      throw new ExpectedFailureError(`публикация закрыта — у города «${city.name}» нет названия на ${locale} — сначала city-name --city ${city.id} --locale ${locale} --name <название>`)
    }
    verifyPreparedSnapshot({ task: result.task, accepted: snapshot.document, quest, locale })
    const problems = reviewedFreshnessProblems({ accepted: snapshot.document,
      translatedIds: result.task.translate_step_ids, force: false })
    if (problems.length) throw new FreshnessError(`${problems.join('; ')} — prepare заново, batch PUT не выполнен`)
    return { ready: { locale, expected_version: snapshot.version, document, keptHuman,
      task: result.task, cityId: city.id } }
  } catch (error) {
    if (!(error instanceof ExpectedFailureError)) throw error
    return { status: SWEEP.UPLOAD_FAILED, details: [error.message], blocksBatch: true }
  }
}

// One write for the ready set of ONE quest. No retry or individual PUT fallback
// on conflict, network ambiguity, malformed response or unsupported endpoint.
async function publishSweepBatch(api, quest, outcomes) {
  const ready = outcomes.filter(pair => pair.ready)
  const observed = outcomes.filter(pair => pair.reconciled)
  if (!ready.length && !observed.length) return
  const plans = ready.map(pair => pair.ready)
  const failReady = (detail) => {
    for (const pair of ready) {
      pair.status = SWEEP.UPLOAD_FAILED
      pair.details = [detail]
    }
  }
  const failObserved = (pair, detail) => { pair.status = SWEEP.ERROR; pair.details = [detail] }
  const blocked = () => outcomes.some(pair => pair.blocksBatch || pair.status === SWEEP.ERROR)
  if (blocked() && !observed.length) {
    failReady('проверка другой пары квеста не пройдена — batch PUT не выполнен')
    return
  }
  let observationsVerified = false
  try {
    const bundle = await api.getEditorBundle(quest)
    const source = sourceDigest(sourceForBatch(bundle))
    const city = canonicalCity(bundle)
    for (const pair of observed) {
      const expected = pair.reconciled
      if (bundle.quest_id !== quest || bundle.id !== expected.questPk ||
          city?.id !== expected.cityId || city.name !== expected.cityName || source !== expected.source) {
        failObserved(pair, 'источник или город изменился во время сверки опубликованного перевода')
      }
    }
    observationsVerified = true
    if (!ready.length) return
    if (blocked()) {
      failReady('проверка другой пары квеста не пройдена — batch PUT не выполнен')
      return
    }
    const { questPk, cityId } = verifyBatchSource(bundle, quest, plans)
    let response
    try {
      response = await api.putTranslationBatch(questPk, {
        expected_city_id: cityId,
        translations: plans.map(({ locale, expected_version, document }) => ({ locale, expected_version, document })),
      })
    } catch (error) {
      if (!(error instanceof ExpectedFailureError)) throw error
      throw new ExpectedFailureError(`batch PUT не подтверждён: ${error.message} — проверьте сервер; повтор не выполнялся`)
    }
    if (response.status === 400) throw new ExpectedFailureError(safeTranslationRejection(response.json))
    if (response.status === 409) throw new ExpectedFailureError('batch PUT отклонён (HTTP 409) — проверьте свежесть и prepare заново; повтор не выполнялся')
    if (response.status !== 200) throw new ExpectedFailureError(
      `batch PUT не подтверждён (HTTP ${response.status}) — проверьте сервер; повтор не выполнялся`)
    verifyBatchReceipt(response.json, cityId, plans)
    for (const pair of ready) {
      const plan = pair.ready
      const kept = plan.keptHuman.length ? `; ручной перевод сохранён в шагах ${plan.keptHuman.join(', ')}` : ''
      pair.status = SWEEP.PUBLISHED
      pair.details = [`опубликован, шагов ${plan.document.steps.length}${kept}`]
    }
  } catch (error) {
    if (!(error instanceof ExpectedFailureError)) throw error
    if (!observationsVerified) for (const pair of observed) failObserved(pair, error.message)
    failReady(error.message)
  }
}

function printSweepReport({ quests, pairs, summary }) {
  const width = Math.max(...pairs.map((pair) => pair.quest_id.length))
  const statusWidth = Math.max(...Object.values(SWEEP).map((name) => name.length))
  console.log(`Волна: квестов ${quests.length}, пар ${pairs.length}`)
  for (const pair of pairs) {
    const shown = pair.details.slice(0, SWEEP_DETAILS_SHOWN)
    const more = pair.details.length > shown.length ? ` (и ещё ${pair.details.length - shown.length})` : ''
    console.log(`  ${pair.quest_id.padEnd(width)}  ${pair.locale}  ${pair.status.padEnd(statusWidth)}  ${shown.join('; ')}${more}`)
  }
  console.log(`Итого: ${Object.entries(summary).map(([status, count]) => `${status} ${count}`).join(', ')}`)
}

async function commandSweep(args, api) {
  const { targets } = getQuestContentLocales()
  let quests = [...new Set(args.commands.slice(1))]
  let status = null
  if (isSet(args.fromNext)) {
    const pending = await selectPending({ count: args.fromNext, order: args.order }, api)
    quests = pending.batch.map((entry) => entry.quest.quest_id)
    status = pending.status
  }
  requireNonEmptySelection(quests, { message: 'next: квестов без полного перевода не осталось — волне нечего делать' })
  if (!status) status = indexStatus(await api.getStatus())

  // Кэш по обещанию, а не по результату: отказ сервера по квесту тоже один на
  // все его локали, а не четыре цикла повторов.
  const sources = new Map()
  const currentBundle = (quest) => {
    if (!sources.has(quest)) sources.set(quest, api.getEditorBundle(quest, PLAN_READ))
    return sources.get(quest)
  }
  const pairs = []
  for (const quest of quests) {
    const outcomes = []
    for (const locale of targets) {
      const statusRow = (status.get(quest) || new Map()).get(locale) || null
      let outcome
      try {
        outcome = await sweepPair({ api, workDir: args.workDir, quest, locale, statusRow, currentBundle })
      } catch (error) {
        // Отказ одной пары (квест снят, 5xx после повторов) не прячет отчёт по уже
        // опубликованным; повтор волны безопасен — опубликованное пропускается.
        if (!(error instanceof ExpectedFailureError)) throw error
        outcome = { status: SWEEP.ERROR, details: [error.message] }
      }
      outcomes.push({ quest_id: quest, locale, ...outcome })
    }
    await publishSweepBatch(api, quest, outcomes)
    // Never print the internal plan (version tokens and full document payloads).
    for (const outcome of outcomes) {
      const pair = { ...outcome }
      delete pair.ready
      delete pair.reconciled
      delete pair.blocksBatch
      pairs.push(pair)
    }
  }
  const summary = {}
  for (const name of Object.values(SWEEP)) {
    const count = pairs.filter((pair) => pair.status === name).length
    if (count) summary[name] = count
  }
  const failed = pairs.filter((pair) => SWEEP_FAILURES.has(pair.status)).length
  const report = { quests, pairs, summary, failed }
  if (args.json) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
  else printSweepReport(report)
  requireNoBatchFailures(failed, {
    total: pairs.length,
    what: 'пар',
    message: `${failed} из ${pairs.length} пар с отказом (${[...SWEEP_FAILURES].join(', ')}) — см. отчёт`,
  })
}

async function commandStatus(args, api) {
  const { targets } = getQuestContentLocales()
  const locales = args.locale ? [args.locale] : targets
  const [rows, catalog] = [await api.getStatus(args.locale || undefined), await api.getCatalog()]
  const inCatalog = new Set(catalog.map((quest) => quest.quest_id))
  const status = indexStatus(rows)
  const summary = locales.map((code) => {
    const counts = { locale: code, quests: catalog.length, published: 0, draft: 0, missing: 0, stale: 0, incomplete: 0, finale_missing: 0, finale_stale: 0 }
    for (const questId of inCatalog) {
      const row = (status.get(questId) || new Map()).get(code)
      counts[row ? row.state : 'missing'] += 1
      if (row && row.stale_step_ids.length) counts.stale += 1
      if (row && row.state === 'published' && row.missing_step_ids.length) counts.incomplete += 1
      if (row && row.finale === 'missing') counts.finale_missing += 1
      if (row && row.finale === 'stale') counts.finale_stale += 1
    }
    return counts
  })
  if (args.json) return process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`)
  console.log(`Переводы квестов (квестов в каталоге: ${catalog.length})`)
  console.log('  локаль  published  draft  missing  stale  опубликован без шагов  finale_missing  finale_stale')
  for (const row of summary) {
    console.log(
      `  ${row.locale.padEnd(6)}  ${String(row.published).padStart(9)}  ${String(row.draft).padStart(5)}  ` +
        `${String(row.missing).padStart(7)}  ${String(row.stale).padStart(5)}  ${String(row.incomplete).padStart(8)}  ` +
        `${String(row.finale_missing).padStart(14)}  ${String(row.finale_stale).padStart(12)}`,
    )
  }
  return undefined
}

// Состояния пары в отчёте `fix-ui-labels`.
const FIX = {
  CLEAN: 'clean',
  NOT_PUBLISHED: 'not_published',
  FIXABLE: 'fixable',
  FIXED: 'fixed',
  // Подпись не сводится к замене прежней на действующую — обычный путь prepare → check → проверяющий.
  MANUAL: 'manual',
  ERROR: 'error',
}

/** Структурные проверки принятого перевода вне конвейера: шагов к переводу нет, existing — он сам. */
const structuralOf = ({ source, locale, translation, uiLabels }) =>
  runStructuralChecks({ task: { locale, source, translate_step_ids: [], existing: translation }, translation, uiLabels })
// Деталь отказа (длина перевода до сотых) сдвигается от любой замены — сравнивается правило и шаг.
const failureKey = (entry) => `${entry.check}:${entry.step_id}`

/**
 * Одна опубликованная пара: что заменит `fix-ui-labels` и вправе ли он писать
 * без смысловой проверки. Вправе, только если (1) все расхождения подписей
 * закрыты заменой прежней подписи, (2) обратная подстановка даёт принятый текст
 * байт в байт, (3) замена не добавила ни одного структурного отказа, (4) сервер
 * считает пару полной и актуальной — иначе PUT отметил бы непроверенные шаги
 * актуальными.
 */
async function planFixPair({ api, quest, locale, statusRow, sourceLocale }) {
  const source = sourceFromBundle(await api.getEditorBundle(quest, PLAN_READ))
  const accepted = await api.getTranslation(statusRow.id, locale)
  if (!accepted || accepted.status !== 'published') return { status: FIX.NOT_PUBLISHED, details: ['сервер не отдал опубликованный перевод'] }
  const uiLabels = collectUiLabels({ source, sourceLocale, locale })
  const plan = planUiLabelFix({ source, accepted, uiLabels })
  const touched = new Set([...plan.replacements, ...plan.unresolved].map((entry) => entry.step_id).concat(plan.human))
  if (!touched.size) return { status: FIX.CLEAN, details: [] }

  const details = plan.human.map((id) => `шаг ${id}: ручной перевод (origin: human) — правит человек`)
  details.push(...plan.unresolved.map((left) => `шаг ${left.step_id}: ${describeMismatch(left)}`))
  if (isIncomplete(statusRow)) details.push('пара неполная или устарела на сервере — запись отметила бы непроверенные шаги актуальными')
  else details.push(...patchFreshnessProblems({ accepted, statusRow, source }))
  let preexisting = 0
  if (plan.replacements.length) {
    details.push(...verifyUiLabelOnlyDiff({ source, accepted, candidate: plan.translation, replacements: plan.replacements, uiLabels }))
    const before = structuralOf({ source, locale, translation: accepted, uiLabels }).filter((entry) => !entry.ok)
    const known = new Set(before.map(failureKey))
    preexisting = before.filter((entry) => entry.check !== 'ui_labels').length
    const added = structuralOf({ source, locale, translation: plan.translation, uiLabels })
      .filter((entry) => !entry.ok && entry.check !== 'ui_labels' && !known.has(failureKey(entry)))
    details.push(...added.map((entry) => `замена добавила отказ ${entry.check}: ${entry.detail}`))
  }
  return {
    status: details.length || !plan.replacements.length ? FIX.MANUAL : FIX.FIXABLE,
    details,
    steps: [...touched],
    replacements: plan.replacements,
    preexisting,
    accepted,
    freshness: { source, statusRow, expected: [] },
    candidate: plan.translation,
  }
}

/** Запись исправленной пары и сверка GET: сервер отдаёт ровно исправленный текст. */
async function applyFixPair({ api, workDir, quest, locale, questPk, outcome, evidenceKind = 'ui-label-fix', extra = {} }) {
  const { document } = buildDocument({ translation: outcome.candidate, existing: outcome.accepted, publish: true, force: false })
  const { source, statusRow, expected } = outcome.freshness
  await verifyFreshBeforePut({
    api, quest, locale, questPk, accepted: outcome.accepted, source,
    check: (accepted) => patchFreshnessProblems({ accepted, statusRow, source, expected }),
  })
  const response = await api.putTranslation(questPk, locale, document)
  if (response.status === 400) throw new ExpectedFailureError(safeTranslationRejection(response.json))
  if (response.status !== 200) {
    throw new ExpectedFailureError(formatTokenError(new TokenError(
      response.status === 401 || response.status === 403 ? 'authentication' : 'response', { status: response.status },
    )))
  }
  const after = await api.getTranslation(questPk, locale)
  if (!after || after.status !== 'published' || documentDigest(after) !== documentDigest(outcome.candidate)) {
    throw new ExpectedFailureError(`${quest} → ${locale}: GET после записи не совпал с исправленным переводом`)
  }
  const evidence = artifactPaths(workDir, locale, quest).translation.replace(/\.json$/, `.${evidenceKind}.json`)
  writeJsonFile(evidence, {
    kind: `quest-translation-${evidenceKind}`,
    ...extra,
    accepted_sha256: documentDigest(outcome.accepted),
    published_sha256: documentDigest(after),
    replacements: outcome.replacements,
  })
  return relative(evidence)
}

async function commandFixUiLabels(args, api) {
  const { sourceLocale } = getQuestContentLocales()
  const { locale } = args
  const operands = [...new Set(args.commands.slice(1))]
  const rows = (await api.getStatus(locale)).filter((row) => row.locale === locale)
  const byQuest = new Map(rows.map((row) => [row.quest_id, row]))
  const quests = operands.length ? operands : rows.filter((row) => row.state === 'published').map((row) => row.quest_id)
  requireNonEmptySelection(quests, { message: `fix-ui-labels: опубликованных переводов на ${locale} нет` })

  const pairs = []
  for (const quest of quests) {
    const statusRow = byQuest.get(quest)
    if (!statusRow || statusRow.state !== 'published') {
      pairs.push({ quest_id: quest, status: FIX.NOT_PUBLISHED, details: ['перевод не опубликован — не трогается'] })
      continue
    }
    let outcome
    try {
      outcome = await planFixPair({ api, quest, locale, statusRow, sourceLocale })
      if (args.apply && outcome.status === FIX.FIXABLE) {
        const evidence = await applyFixPair({ api, workDir: args.workDir, quest, locale, questPk: statusRow.id, outcome })
        outcome = { ...outcome, status: FIX.FIXED, details: [`опубликован; ${evidence}`] }
      }
    } catch (error) {
      if (!(error instanceof ExpectedFailureError)) throw error
      outcome = error instanceof FreshnessError
        ? { ...outcome, status: FIX.MANUAL, details: [error.message] }
        : { status: FIX.ERROR, details: [error.message] }
    }
    // Документы перевода целиком в отчёт не идут: в нём замены, а не тексты.
    const shown = Object.fromEntries(Object.entries(outcome).filter(([key]) => key !== 'accepted' && key !== 'candidate' && key !== 'freshness'))
    pairs.push({ quest_id: quest, ...shown })
  }

  const summary = {}
  for (const name of Object.values(FIX)) {
    const count = pairs.filter((pair) => pair.status === name).length
    if (count) summary[name] = count
  }
  const stepsOf = (status) => pairs.filter((pair) => pair.status === status).reduce((sum, pair) => sum + pair.steps.length, 0)
  const report = {
    locale,
    apply: Boolean(args.apply),
    summary,
    steps: { fixable: stepsOf(FIX.FIXABLE) + stepsOf(FIX.FIXED), manual: stepsOf(FIX.MANUAL) },
    pairs: pairs.filter((pair) => pair.status !== FIX.CLEAN),
  }
  if (args.json) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
  else {
    console.log(`fix-ui-labels ${locale}${args.apply ? '' : ' (dry-run)'}: пар ${pairs.length}`)
    for (const pair of report.pairs) {
      const replaced = pair.replacements ? `; замен ${pair.replacements.length}` : ''
      console.log(`  ${pair.quest_id}  ${pair.status}${replaced}${pair.details.length ? `  ${pair.details.slice(0, SWEEP_DETAILS_SHOWN).join('; ')}` : ''}`)
    }
    console.log(`Итого: ${Object.entries(summary).map(([status, count]) => `${status} ${count}`).join(', ')}; шагов: исправимо ${report.steps.fixable}, обычным путём ${report.steps.manual}`)
  }
  const failed = pairs.filter((pair) => pair.status === FIX.ERROR).length
  requireNoBatchFailures(failed, { total: pairs.length, what: 'пар', message: `${failed} из ${pairs.length} пар с ошибкой — см. отчёт` })
}

/**
 * Шаги и строка статуса так, как их увидит гейт после публикации русского
 * патча: с `--emulate-patch` текущий источник обязан совпадать с `before`
 * патча, поля патча подменяются на `after`, а шаги патча считаются устаревшими.
 */
function emulatePublishedPatch({ rawSteps, statusRow, accepted, patchSteps }) {
  const drift = []
  const steps = new Map(rawSteps)
  for (const [stepId, patched] of patchSteps) {
    const raw = rawSteps.get(stepId)
    if (!raw) continue
    const changed = Object.entries(patched.fields).filter(([field, pair]) => raw[field] !== pair.before).map(([field]) => field)
    if (changed.length) drift.push(`эмуляция: шаг ${patched.step_id} (${stepId}): русский ${changed.join(', ')} уже не равен before патча`)
    steps.set(stepId, { ...raw, ...Object.fromEntries(Object.entries(patched.fields).map(([field, pair]) => [field, pair.after])) })
  }
  const have = new Set(accepted.steps.map((step) => step.step_id))
  const stale = new Set([...(statusRow.stale_step_ids || []), ...[...patchSteps.keys()].filter((id) => have.has(id))])
  return { drift, rawSteps: steps, statusRow: { ...statusRow, stale_step_ids: [...stale] } }
}

/** Одна опубликованная пара: что заменит словарь и пропускает ли пару гейт. */
async function planPhrasePair({ api, quest, locale, statusRow, sourceLocale, dict, patchSteps, emulate }) {
  const bundle = await api.getEditorBundle(quest, PLAN_READ)
  const accepted = await api.getTranslation(statusRow.id, locale)
  if (!accepted || accepted.status !== 'published') return { status: FIX.NOT_PUBLISHED, details: ['сервер не отдал опубликованный перевод'] }
  let rawSteps = rawSourceSteps(bundle)
  let row = statusRow
  const details = []
  if (emulate) {
    const emulated = emulatePublishedPatch({ rawSteps, statusRow, accepted, patchSteps })
    details.push(...emulated.drift)
    rawSteps = emulated.rawSteps
    row = emulated.statusRow
  }
  const source = sourceAtPatch(sourceFromBundle(bundle), patchSteps, 'after')
  const uiLabels = collectUiLabels({ source, sourceLocale, locale })
  const plan = planPhraseFix({ accepted, patchSteps, dict })
  details.push(...verifyPhraseFixGate({ locale, rawSteps, source, statusRow: row, accepted, patchSteps, dict, plan, button: dict.button, uiLabels }))
  return {
    status: details.length ? FIX.MANUAL : FIX.FIXABLE,
    details,
    steps: [...patchSteps.keys()],
    replacements: plan.replacements,
    accepted,
    freshness: { source: sourceFromBundle(bundle), statusRow, expected: [...patchSteps.keys()].filter((id) => accepted.steps.some((step) => step.step_id === id)) },
    candidate: plan.translation,
  }
}

async function commandFixPhrases(args, api) {
  const { sourceLocale } = getQuestContentLocales()
  const { locale } = args
  let loaded
  try {
    loaded = loadPhraseDict(args.dict)
  } catch (error) {
    throw new UsageError(`--dict ${args.dict}: ${error.message}`)
  }
  const { dict, patch } = loaded
  if (dict.locale !== locale) throw new UsageError(`--dict ${args.dict}: словарь для ${dict.locale}, а --locale ${locale}`)
  const operands = [...new Set(args.commands.slice(1))]
  const foreign = operands.find((quest) => !patch.has(quest))
  if (foreign) throw new UsageError(`fix-phrases: в русском патче словаря нет квеста ${foreign}`)
  const quests = operands.length ? operands : [...patch.keys()]
  requireNonEmptySelection(quests, { message: 'fix-phrases: русский патч словаря пуст' })
  const byQuest = new Map((await api.getStatus(locale)).filter((row) => row.locale === locale).map((row) => [row.quest_id, row]))

  const pairs = []
  for (const quest of quests) {
    const statusRow = byQuest.get(quest)
    if (!statusRow || statusRow.state !== 'published') {
      pairs.push({ quest_id: quest, status: FIX.NOT_PUBLISHED, details: ['перевод не опубликован — не трогается'] })
      continue
    }
    let outcome
    try {
      outcome = await planPhrasePair({ api, quest, locale, statusRow, sourceLocale, dict, patchSteps: patch.get(quest), emulate: Boolean(args.emulatePatch) })
      if (args.apply && outcome.status === FIX.FIXABLE) {
        const evidence = await applyFixPair({
          api, workDir: args.workDir, quest, locale, questPk: statusRow.id, outcome,
          evidenceKind: 'phrase-fix', extra: { card: dict.card, dict: args.dict },
        })
        outcome = { ...outcome, status: FIX.FIXED, details: [`опубликован; ${evidence}`] }
      }
    } catch (error) {
      if (!(error instanceof ExpectedFailureError)) throw error
      outcome = error instanceof FreshnessError
        ? { ...outcome, status: FIX.MANUAL, details: [error.message] }
        : { status: FIX.ERROR, details: [error.message] }
    }
    const shown = Object.fromEntries(Object.entries(outcome).filter(([key]) => key !== 'accepted' && key !== 'candidate' && key !== 'freshness'))
    pairs.push({ quest_id: quest, ...shown })
  }

  const summary = {}
  for (const name of Object.values(FIX)) {
    const count = pairs.filter((pair) => pair.status === name).length
    if (count) summary[name] = count
  }
  // Условия гейта (а…д), по которым пары ушли обычным путём: пара считается по каждому своему условию.
  const gate = {}
  for (const pair of pairs.filter((entry) => entry.status === FIX.MANUAL)) {
    for (const condition of new Set(pair.details.map((detail) => detail.split(':')[0]))) gate[condition] = (gate[condition] || 0) + 1
  }
  const stepsOf = (...statuses) => pairs.filter((pair) => statuses.includes(pair.status)).reduce((sum, pair) => sum + pair.steps.length, 0)
  const report = {
    locale,
    dict: args.dict,
    apply: Boolean(args.apply),
    emulate_patch: Boolean(args.emulatePatch),
    summary,
    gate,
    steps: { fixable: stepsOf(FIX.FIXABLE, FIX.FIXED), manual: stepsOf(FIX.MANUAL) },
    pairs,
  }
  if (args.json) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
  else {
    console.log(`fix-phrases ${locale}${args.apply ? '' : ' (dry-run)'}${args.emulatePatch ? ', русский патч эмулирован' : ''}: пар ${pairs.length}`)
    for (const pair of pairs.filter((entry) => entry.status !== FIX.FIXABLE)) {
      console.log(`  ${pair.quest_id}  ${pair.status}${pair.details.length ? `  ${pair.details.slice(0, SWEEP_DETAILS_SHOWN).join('; ')}` : ''}`)
    }
    console.log(`Итого: ${Object.entries(summary).map(([status, count]) => `${status} ${count}`).join(', ')}; шагов: по словарю ${report.steps.fixable}, обычным путём ${report.steps.manual}`)
    if (Object.keys(gate).length) console.log(`Обычным путём по условиям гейта: ${Object.entries(gate).map(([condition, count]) => `${condition} ${count}`).join(', ')}`)
  }
  const failed = pairs.filter((pair) => pair.status === FIX.ERROR).length
  requireNoBatchFailures(failed, { total: pairs.length, what: 'пар', message: `${failed} из ${pairs.length} пар с ошибкой — см. отчёт` })
}

/**
 * Шаги и строка статуса так, как их увидит гейт после публикации русского
 * патча названий: текущее название обязано совпадать с `before`, подменяется
 * на `after`, а шаги патча считаются устаревшими.
 */
function emulatePublishedTitlePatch({ rawSteps, statusRow, accepted, patchSteps }) {
  const drift = []
  const steps = new Map(rawSteps)
  for (const [stepId, patched] of patchSteps) {
    const raw = rawSteps.get(stepId)
    if (!raw) continue
    if (raw.title !== patched.before) drift.push(`эмуляция: шаг ${patched.step_id} (${stepId}): русское название уже не равно before патча`)
    steps.set(stepId, { ...raw, title: patched.after })
  }
  const have = new Set(accepted.steps.map((step) => step.step_id))
  const stale = new Set([...(statusRow.stale_step_ids || []), ...[...patchSteps.keys()].filter((id) => have.has(id))])
  return { drift, rawSteps: steps, statusRow: { ...statusRow, stale_step_ids: [...stale] } }
}

/** Одна опубликованная пара: где срежется номер и пропускает ли пару гейт. */
async function planTitleNumberPair({ api, quest, locale, statusRow, sourceLocale, patchSteps, emulate }) {
  const bundle = await api.getEditorBundle(quest, PLAN_READ)
  const accepted = await api.getTranslation(statusRow.id, locale)
  if (!accepted || accepted.status !== 'published') return { status: FIX.NOT_PUBLISHED, details: ['сервер не отдал опубликованный перевод'] }
  let rawSteps = rawSourceSteps(bundle)
  let row = statusRow
  const details = []
  if (emulate) {
    const emulated = emulatePublishedTitlePatch({ rawSteps, statusRow, accepted, patchSteps })
    details.push(...emulated.drift)
    rawSteps = emulated.rawSteps
    row = emulated.statusRow
  }
  const plan = planTitleNumberFix({ accepted, patchSteps })
  // Повторный прогон после записи: номера уже нет, пара актуальна — делать нечего,
  // отправлять её к переводчику незачем.
  const patchPublished = [...patchSteps].every(([id, patched]) => rawSteps.get(id)?.title === patched.after)
  const untouched = !plan.replacements.length && !plan.human.length && !plan.foreign.length
  if (!emulate && patchPublished && untouched && !isIncomplete(statusRow)) return { status: FIX.CLEAN, details: [] }
  const source = sourceAtTitlePatch(sourceFromBundle(bundle), patchSteps, 'after')
  const uiLabels = collectUiLabels({ source, sourceLocale, locale })
  details.push(...verifyTitleNumberGate({ locale, rawSteps, source, statusRow: row, accepted, patchSteps, plan, uiLabels }))
  return {
    status: details.length ? FIX.MANUAL : FIX.FIXABLE,
    details,
    steps: [...patchSteps.keys()],
    replacements: plan.replacements,
    kept: plan.kept,
    accepted,
    freshness: { source: sourceFromBundle(bundle), statusRow, expected: [...patchSteps.keys()].filter((id) => accepted.steps.some((step) => step.step_id === id)) },
    candidate: plan.translation,
  }
}

async function commandFixTitleNumbers(args, api) {
  const { sourceLocale } = getQuestContentLocales()
  const { locale } = args
  let patch
  try {
    patch = loadTitlePatch(args.patch)
  } catch (error) {
    throw new UsageError(`--patch ${args.patch}: ${error.message}`)
  }
  const operands = [...new Set(args.commands.slice(1))]
  const foreign = operands.find((quest) => !patch.has(quest))
  if (foreign) throw new UsageError(`fix-title-numbers: в русском патче нет квеста ${foreign}`)
  const quests = operands.length ? operands : [...patch.keys()]
  requireNonEmptySelection(quests, { message: 'fix-title-numbers: русский патч пуст' })
  const byQuest = new Map((await api.getStatus(locale)).filter((row) => row.locale === locale).map((row) => [row.quest_id, row]))

  const pairs = []
  for (const quest of quests) {
    const statusRow = byQuest.get(quest)
    if (!statusRow || statusRow.state !== 'published') {
      pairs.push({ quest_id: quest, status: FIX.NOT_PUBLISHED, details: ['перевод не опубликован — не трогается'] })
      continue
    }
    let outcome
    try {
      outcome = await planTitleNumberPair({ api, quest, locale, statusRow, sourceLocale, patchSteps: patch.get(quest), emulate: Boolean(args.emulatePatch) })
      if (args.apply && outcome.status === FIX.FIXABLE) {
        const evidence = await applyFixPair({
          api, workDir: args.workDir, quest, locale, questPk: statusRow.id, outcome,
          evidenceKind: 'title-number-fix', extra: { patch: args.patch, kept_without_number: outcome.kept },
        })
        outcome = { ...outcome, status: FIX.FIXED, details: [`опубликован; ${evidence}`] }
      }
    } catch (error) {
      if (!(error instanceof ExpectedFailureError)) throw error
      outcome = error instanceof FreshnessError
        ? { ...outcome, status: FIX.MANUAL, details: [error.message] }
        : { status: FIX.ERROR, details: [error.message] }
    }
    const shown = Object.fromEntries(Object.entries(outcome).filter(([key]) => key !== 'accepted' && key !== 'candidate' && key !== 'freshness'))
    pairs.push({ quest_id: quest, ...shown })
  }

  const summary = {}
  for (const name of Object.values(FIX)) {
    const count = pairs.filter((pair) => pair.status === name).length
    if (count) summary[name] = count
  }
  // Условия гейта (а…д), по которым пары ушли обычным путём.
  const gate = {}
  for (const pair of pairs.filter((entry) => entry.status === FIX.MANUAL)) {
    for (const condition of new Set(pair.details.map((detail) => detail.split(':')[0]))) gate[condition] = (gate[condition] || 0) + 1
  }
  const countOf = (key, ...statuses) => pairs.filter((pair) => statuses.includes(pair.status)).reduce((sum, pair) => sum + (pair[key] || []).length, 0)
  const report = {
    locale,
    patch: args.patch,
    apply: Boolean(args.apply),
    emulate_patch: Boolean(args.emulatePatch),
    summary,
    gate,
    titles: {
      stripped: countOf('replacements', FIX.FIXABLE, FIX.FIXED),
      already_without_number: countOf('kept', FIX.FIXABLE, FIX.FIXED),
      manual_steps: countOf('steps', FIX.MANUAL),
    },
    pairs,
  }
  if (args.json) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
  else {
    console.log(`fix-title-numbers ${locale}${args.apply ? '' : ' (dry-run)'}${args.emulatePatch ? ', русский патч эмулирован' : ''}: пар ${pairs.length}`)
    for (const pair of pairs.filter((entry) => entry.status !== FIX.FIXABLE)) {
      console.log(`  ${pair.quest_id}  ${pair.status}${pair.details.length ? `  ${pair.details.slice(0, SWEEP_DETAILS_SHOWN).join('; ')}` : ''}`)
    }
    console.log(`Итого: ${Object.entries(summary).map(([status, count]) => `${status} ${count}`).join(', ')}; названий: срезан номер ${report.titles.stripped}, номера не было ${report.titles.already_without_number}, обычным путём шагов ${report.titles.manual_steps}`)
    if (Object.keys(gate).length) console.log(`Обычным путём по условиям гейта: ${Object.entries(gate).map(([condition, count]) => `${condition} ${count}`).join(', ')}`)
  }
  const failed = pairs.filter((pair) => pair.status === FIX.ERROR).length
  requireNoBatchFailures(failed, { total: pairs.length, what: 'пар', message: `${failed} из ${pairs.length} пар с ошибкой — см. отчёт` })
}

async function commandCityName(args, api) {
  const name = args.name.trim()
  if (!name) throw new UsageError('--name пуст')
  const saved = await api.putCityName(args.city, args.locale, name)
  console.log(`Город ${args.city} → ${args.locale}: «${saved.name}»`)
}

async function run(args, { tokenSources, testFixture } = {}) {
  const command = resolveInvocation(args)
  const target = targetPolicy(args.apiUrl, testFixture)
  const token = target.local ? args.token || null : resolveToken(args.token, tokenSources)
  const api = createApi({ apiUrl: target.origin, token, testFixture })
  if (command === 'next') return commandNext(args, api)
  if (command === 'prepare') return commandPrepare(args, api)
  if (command === 'check') return commandCheck(args)
  if (command === 'upload') return commandUpload(args, api)
  if (command === 'sweep') return commandSweep(args, api)
  if (command === 'status') return commandStatus(args, api)
  if (command === 'fix-ui-labels') return commandFixUiLabels(args, api)
  if (command === 'fix-phrases') return commandFixPhrases(args, api)
  if (command === 'fix-title-numbers') return commandFixTitleNumbers(args, api)
  return commandCityName(args, api)
}

async function main() {
  await run(parseCliArgs(process.argv, CLI_SPEC))
}

if (require.main === module) {
  runCli(main, { name: NAME, usage: USAGE })
}

module.exports = { CLI_SPEC, COMMANDS, FIX, SWEEP, SWEEP_FAILURES, buildDocument, indexStatus, isIncomplete, parseArgs, resolveInvocation, run }
