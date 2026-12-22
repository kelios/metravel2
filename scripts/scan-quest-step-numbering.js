#!/usr/bin/env node
/**
 * Гвардия нумерации точек квеста (#1804 → #5271).
 *
 * Номер точки рисует интерфейс — по позиции в маршруте: кружок карточки шага
 * (`components/quests/QuestWizard.tsx` передаёт `index={currentIndex}`), список
 * точек, печать, маркер карты. Номер в начале названия — авторский текст, и
 * связи с позицией у него нет.
 *
 * До #5271 правило требовало, чтобы эти два номера совпадали (#1804: вставленная
 * остановка «по желанию» сдвигала кружок, и ребёнок видел «8» рядом с
 * «7. Логово базилишка»). Совпавшие номера выходят рядом дважды: «2 | 2. Букет
 * у каменного бортика». Решение владельца 22.12.2026: номер из названия убран,
 * гейт его запрещает. Расхождение #1804 при этом невозможно — сравнивать нечего.
 *
 * Находка — название точки с порядковым префиксом («7. Логово», «7) Логово»).
 * Что префиксом считается, а что нет («1812 год», «33 коровы»), определяет
 * `scripts/lib/questStepTitleNumber.js`. Название, которое по смыслу начинается
 * с «12. …», — исключение с причиной в `scripts/quest-step-numbering-allow.json`.
 * Интро не проверяется: номера у него интерфейс не рисует.
 *
 *   node scripts/scan-quest-step-numbering.js                       # весь прод, русский источник
 *   node scripts/scan-quest-step-numbering.js --locale=pl           # опубликованные переводы локали
 *   node scripts/scan-quest-step-numbering.js --quest-id=warsaw-kids-bazyliszek
 *   node scripts/scan-quest-step-numbering.js --source=scripts/warsaw-kids-quest-data.js
 *   node scripts/scan-quest-step-numbering.js --no-allow-file       # без вычитания исключений
 *   node scripts/scan-quest-step-numbering.js --json
 *
 * Exit code 1, если найдено хотя бы одно название с номером вне allow-файла.
 */

const path = require('path')

const { fetchQuestBundles, loadLocalBundles, parseSteps } = require('./lib/questBundles')
const { leadingOrdinal } = require('./lib/questStepTitleNumber')
const { getQuestContentLocales } = require('./lib/questTranslation/locales')
const { loadBaseline, splitByBaseline } = require('./lib/scanBaseline')
const {
  UsageError,
  parseCliArgs,
  requireNonEmptySelection,
  requireNoBatchFailures,
  runCli,
} = require('./lib/cli-contract')

const DEFAULT_API = process.env.METRAVEL_API_URL || 'https://metravel.by'
const ALLOW_PATH = 'scripts/quest-step-numbering-allow.json'
const ALLOW_CONTRACT_VERSION = 1

const USAGE = `Гвардия нумерации точек квеста — #5271 (прежде #1804)

Usage:
  node scripts/scan-quest-step-numbering.js [--quest-id <id>] [--source <file>] [--locale <код>] [--allow-file <file>] [--no-allow-file] [--api-url <url>] [--json]

Options:
  --quest-id <id>       один квест вместо всего корпуса
  --source <file>       локальный data-файл вместо прода
  --locale <код>        опубликованный перевод локали вместо русского источника (только прод)
  --allow-file <file>   файл обоснованных исключений (по умолчанию ${ALLOW_PATH})
  --no-allow-file       показать все находки без вычитания
  --api-url <url>       адрес прода (по умолчанию METRAVEL_API_URL или https://metravel.by)
  --json                machine-readable результат на stdout
  --help, -h            напечатать эту справку и выйти`

const CLI_SPEC = {
  name: 'scan-quest-step-numbering',
  usage: USAGE,
  selection: 'quests',
  flags: {
    'api-url': { type: 'string', default: DEFAULT_API, stripTrailingSlash: true },
    'quest-id': { type: 'string' },
    source: { type: 'string' },
    locale: { type: 'string', valueName: 'код локали' },
    'allow-file': { type: 'string', default: ALLOW_PATH },
    'no-allow-file': { type: 'boolean' },
    json: { type: 'boolean' },
  },
}

/** Названия точек квеста с порядковым префиксом. `position` — номер, который рисует интерфейс. */
function findNumberedTitles(bundle, steps) {
  const points = steps
    .filter((step) => !step.is_intro)
    .slice()
    .sort((a, b) => Number(a.order) - Number(b.order))

  const rows = []
  points.forEach((step, index) => {
    const title = String(step.title || '')
    const ordinal = leadingOrdinal(title)
    if (!ordinal) return
    rows.push({
      questId: bundle.quest_id,
      stepId: step.step_id,
      title,
      titleNumber: ordinal.number,
      position: index + 1,
    })
  })
  return rows
}

/**
 * Ключи находки для allow-файла: сама точка и весь квест. Исключение на квест
 * (`<quest_id>|*`) — для квеста, который прямо сейчас переписывает другая линия
 * и где step_id ещё меняются; исключение на точку привязано к `step_id`.
 */
const findingKey = (row) => `${row.questId}|${row.stepId}`
const questKey = (row) => `${row.questId}|*`

function loadAllowKeys(allowPath) {
  const baseline = loadBaseline(path.resolve(process.cwd(), allowPath), ALLOW_CONTRACT_VERSION)
  const known = baseline.known || {}
  return Array.isArray(known) ? known : Object.keys(known)
}

/** Делит находки на новые и закрытые исключением — точки или всего квеста. */
function splitByAllow(rows, allowKeys) {
  const allowed = new Set(allowKeys || [])
  const viaQuest = rows.filter((row) => allowed.has(questKey(row)))
  const rest = rows.filter((row) => !allowed.has(questKey(row)))
  const { fresh, known } = splitByBaseline(rest, allowKeys, (row) => [findingKey(row)])
  return { fresh, known: [...viaQuest, ...known] }
}

/**
 * Бандлы, которые действительно пришли на локали. Где опубликованного перевода
 * нет, сервер молча отдаёт русский источник: без отбора скан засчитал бы его
 * как проверенный перевод или приписал бы русскую находку локали.
 */
const pickTranslated = (bundles, locale) => bundles.filter((bundle) => bundle.content_locale === locale)

async function main() {
  const args = parseCliArgs(process.argv, CLI_SPEC)
  const source = args.source
  const questId = args.questId
  const apiUrl = args.apiUrl
  const locale = args.locale || null
  const { targets } = getQuestContentLocales()
  if (locale && !targets.includes(locale)) throw new UsageError(`--locale ${locale}: нужна локаль перевода (${targets.join(', ')}); русский источник — без --locale`)
  if (locale && source) throw new UsageError('--locale читает переводы с прода; с --source несовместим — в data-файле только русский источник')

  const loaded = source
    ? loadLocalBundles(source, questId)
    : await fetchQuestBundles(apiUrl, questId, undefined, { lang: locale })
  const bundles = requireNonEmptySelection(locale ? pickTranslated(loaded, locale) : loaded, {
    what: locale ? `квестов с опубликованным переводом на ${locale}` : 'квестов',
    source: source || apiUrl,
    hint: 'проверь --source / --quest-id / --api-url',
  })
  const untranslated = loaded.length - bundles.length

  const found = []
  for (const bundle of bundles) found.push(...findNumberedTitles(bundle, parseSteps(bundle)))
  const allowFile = args.noAllowFile ? null : args.allowFile
  const { fresh, known } = allowFile ? splitByAllow(found, loadAllowKeys(allowFile)) : { fresh: found, known: [] }

  if (args.json) {
    console.log(JSON.stringify({
      scanned: bundles.length,
      untranslated,
      locale: locale || 'ru',
      allowFile,
      numberedTitles: fresh,
      allowed: known,
    }, null, 2))
  } else {
    console.log(`Проверено квестов: ${bundles.length} (${locale || 'ru'}), названий с номером: ${fresh.length}`)
    if (untranslated) console.log(`Без опубликованного перевода на ${locale}, не проверены: ${untranslated}`)
    if (fresh.length === 0) {
      console.log('✅ Номера в названиях точек нет — его рисует интерфейс')
    } else {
      console.log(`❌ Названий с порядковым номером: ${fresh.length} — убери «N. » из title, номер точки рисует интерфейс`)
      for (const row of fresh) {
        console.log(`  ${row.questId} | ${row.stepId} | точка ${row.position} | ${row.title.slice(0, 55)}`)
      }
    }
    if (known.length) console.log(`Учтено allow-файлом (${allowFile}): ${known.length}`)
  }

  requireNoBatchFailures(fresh.length, {
    total: Math.max(fresh.length, bundles.length),
    message: `названий точек с порядковым номером: ${fresh.length}`,
  })
}

module.exports = { ALLOW_PATH, findNumberedTitles, pickTranslated, splitByAllow }

if (require.main === module) {
  runCli(main, { name: CLI_SPEC.name, usage: USAGE })
}
