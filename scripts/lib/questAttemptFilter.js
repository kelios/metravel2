'use strict'
// Какие попытки ответа считать данными игроков — для отчётов трения (#3834).
//
// Staff-агрегат `answer-stats` складывает попытки по `step_key` за окно, и в
// одну строку шага попадают три чужеродных слоя (замер #3802, 09.12.2026):
//   - ответы на прежнюю формулировку: шаг сохраняет step_id, а вопрос и эталон
//     меняются. poznan-goats/katedra «лев/меч/мак» были ответами на «сколько
//     башен», luxembourg-melusina/13-neumunster «с короной» — на вопрос о
//     Мадонне; нынешние счётные вопросы появились 14.11;
//   - тестовые сессии: staff/e2e-аккаунты и QA-прогоны гостем с вводами
//     `wrong`, `wrong2`, `test1`;
//   - телеметрия клиента разработки 06.08.2026, дня запуска.
// Агрегат не несёт ни сессии, ни аккаунта, ни времени попытки, поэтому фильтр
// работает по сырым строкам `quest_answer_attempt` (read-only SQL) и сам
// собирает из них ту же форму, что отдаёт бэкенд.
//
// Дата смены шага: у шага на API (`/api/quests/by-quest-id/<id>/`) поля даты
// нет, в базе у `quest_steps` тоже — берётся из git-истории data-файла квеста
// и помечается источником `git`. Ограничение источника: правка прямо в прод
// (`apply-quest-patches.js`) без синхронизации файла git не видна, а дата
// коммита может разойтись с датой заливки.

const fs = require('fs')
const path = require('path')
const vm = require('vm')
const { createRequire } = require('module')
const { execFileSync } = require('child_process')

// Служебные входы, которые не staff на бэкенде, но и не читатели: 120 — демо-вход
// App Review «Редакция metravel». Этот же список берёт воронка
// (scripts/quest-funnel.js), а он обязан совпадать с SERVICE_ACCOUNT_USER_IDS
// аналитики сайта (utils/analyticsInlineScript.ts; равенство держит
// analyticsInlineScript.test.ts). Staff и superuser отсекаются по флагам users.
const SERVICE_ACCOUNT_USER_IDS = Object.freeze([120])
// Только для разбора попыток: 104 — e2e-аккаунт `E2E_EMAIL` (#2302). Его
// прогоны пишут попытки ответов, но в воронку и аналитику он не входит.
const TEST_ACCOUNT_USER_IDS = Object.freeze([...SERVICE_ACCOUNT_USER_IDS, 104])
// 06.08.2026 — день запуска телеметрии ответов; строки того дня писал клиент
// разработки, а не игроки.
const TELEMETRY_CLEAN_SINCE = '2026-08-07'
// Ввод-заглушка QA-прогона, только целиком: «тест» и «testament» — честные
// ответы. Формы взяты из прода: `wrong`…`wrong3` (poznan-goats 22.08), `test`
// (yerevan-ararat 12.09), `неверный-ответ-2043` (krakow-dragon 23.09, проба
// Playwright), `неверный тестовый ответ` (krakow-nothing-twice 03.12). Один
// источник для JS и POSIX-регулярки Postgres: синтаксис совпадает.
const STUB_INPUT_PATTERN_SOURCE =
  '^((wrong|test) ?[0-9]*|неверный[ -](тестовый[ -])?ответ([ -]?[0-9]+)?)$'
const STUB_INPUT_PATTERN = new RegExp(STUB_INPUT_PATTERN_SOURCE)

// Как в бэкенде (quests/services/answer_telemetry.py): сырой ввод отдаётся
// только у закрытых типов ответа, топ — десять значений.
const RAW_ANSWER_TYPES = new Set([
  'exact',
  'exact_any',
  'range',
  'approx',
  'any_number',
])
const TOP_REJECTED_LIMIT = 10

const DROP_REASON = {
  DEV_TELEMETRY: 'devTelemetry',
  TEST_ACCOUNT: 'testAccount',
  STUB_SESSION: 'stubSession',
  STALE_REVISION: 'staleRevision',
}

const DROP_REASON_LABEL = {
  [DROP_REASON.DEV_TELEMETRY]: `клиент разработки (до ${TELEMETRY_CLEAN_SINCE})`,
  [DROP_REASON.TEST_ACCOUNT]: 'staff/e2e-аккаунт или его устройство',
  [DROP_REASON.STUB_SESSION]:
    'сессия с вводом-заглушкой (wrong*, test*, «неверный ответ»)',
  [DROP_REASON.STALE_REVISION]: 'старая формулировка шага',
}

const isStubInput = (value) =>
  typeof value === 'string' &&
  STUB_INPUT_PATTERN.test(value.trim().toLowerCase())

const DAYS_PATTERN = /^([1-9][0-9]{0,3})d$/

/** `--since 365d` → 365; тот же формат, что принимает answer-stats. */
function parseSinceDays(value) {
  const match = DAYS_PATTERN.exec(String(value ?? ''))
  if (!match)
    throw new Error(`окно ожидается в формате Nd (1–3650), получено: ${value}`)
  const days = Number(match[1])
  if (days > 3650)
    throw new Error(`окно ожидается в формате Nd (1–3650), получено: ${value}`)
  return days
}

/**
 * Сырые попытки окна с пометками сессии. Сессия помечается по ВСЕЙ таблице, а
 * не по окну: ключ живёт на устройстве, и QA-телефон, где хоть раз входил
 * служебный аккаунт или вводили заглушку, пишет тем же ключом и «гостевые»
 * ответы (#2182). Значения попадают в SQL только после проверки формата.
 */
function buildAttemptsSql({ sinceDays, questIds = null }) {
  if (!Number.isInteger(sinceDays) || sinceDays < 1 || sinceDays > 3650) {
    throw new Error(`buildAttemptsSql: небезопасное окно ${sinceDays}`)
  }
  if (
    questIds !== null &&
    (!Array.isArray(questIds) ||
      !questIds.length ||
      !questIds.every(Number.isInteger))
  ) {
    throw new Error('buildAttemptsSql: quest id ожидаются целыми числами')
  }
  const questFilter =
    questIds === null ? '' : `\n    AND a.quest_id IN (${questIds.join(', ')})`
  return `WITH excluded AS (
  SELECT id FROM users WHERE is_staff OR is_superuser OR id IN (${TEST_ACCOUNT_USER_IDS.join(', ')})
),
account_keys AS (
  SELECT DISTINCT session_key FROM quest_answer_attempt WHERE user_id IN (SELECT id FROM excluded)
),
stub_keys AS (
  SELECT DISTINCT session_key FROM quest_answer_attempt
  WHERE lower(trim(raw_answer)) ~ '${STUB_INPUT_PATTERN_SOURCE}'
)
SELECT coalesce(json_agg(t ORDER BY t.occurred_at, t.id), '[]'::json) FROM (
  SELECT a.id, a.quest_id, a.step_key, a.session_key, a.verdict, a.raw_answer,
    a.hint_shown, a.elapsed_ms, a.occurred_at,
    a.session_key IN (SELECT session_key FROM account_keys) AS test_account,
    a.session_key IN (SELECT session_key FROM stub_keys) AS stub_session
  FROM quest_answer_attempt a
  WHERE a.occurred_at >= now() - interval '${sinceDays} days'${questFilter}
) t;`
}

/**
 * Сессии, которые не игроки. Пометки базы объединяются с тем, что видно по
 * самим попыткам, — фильтр одинаково работает и на фикстуре без пометок.
 * Служебный аккаунт важнее заглушки: причина у сессии одна.
 */
function markTestSessions(attempts) {
  const marks = new Map()
  for (const attempt of attempts) {
    const key = attempt.session_key
    if (
      attempt.test_account === true ||
      TEST_ACCOUNT_USER_IDS.includes(Number(attempt.user_id))
    ) {
      marks.set(key, DROP_REASON.TEST_ACCOUNT)
    }
  }
  for (const attempt of attempts) {
    const key = attempt.session_key
    if (marks.has(key)) continue
    if (attempt.stub_session === true || isStubInput(attempt.raw_answer))
      marks.set(key, DROP_REASON.STUB_SESSION)
  }
  return marks
}

const emptyDropCounts = () =>
  Object.fromEntries(Object.values(DROP_REASON).map((reason) => [reason, 0]))

/**
 * Делит попытки на данные игроков и отброшенные. `revisions` — дата последней
 * смены task/answer_pattern шага: `{ [step_key]: { at, source } }`; попытка
 * раньше этой даты отвечала на другой вопрос. Шаг без даты не фильтруется по
 * формулировке — это видно в отчёте, а не молча.
 *
 * Причина у попытки одна, в порядке достоверности: дата запуска телеметрии и
 * дата смены вопроса — факт о шаге, пометка сессии — вывод о человеке.
 * Редактору важнее знать, что вопроса, на который отвечали, больше нет.
 */
function filterAttempts(
  attempts,
  { revisions = {}, cleanSince = TELEMETRY_CLEAN_SINCE } = {},
) {
  const cleanFrom = Date.parse(`${cleanSince}T00:00:00Z`)
  const testSessions = markTestSessions(attempts)
  const kept = []
  const dropped = emptyDropCounts()
  const droppedByStep = {}

  for (const attempt of attempts) {
    const occurredAt = Date.parse(attempt.occurred_at)
    const revision = revisions[attempt.step_key]
    let reason = null
    if (occurredAt < cleanFrom) reason = DROP_REASON.DEV_TELEMETRY
    else if (revision && occurredAt < Date.parse(revision.at))
      reason = DROP_REASON.STALE_REVISION
    else if (testSessions.has(attempt.session_key))
      reason = testSessions.get(attempt.session_key)

    if (!reason) {
      kept.push(attempt)
      continue
    }
    dropped[reason] += 1
    droppedByStep[attempt.step_key] ??= emptyDropCounts()
    droppedByStep[attempt.step_key][reason] += 1
  }

  return {
    kept,
    dropped,
    droppedByStep,
    droppedTotal: attempts.length - kept.length,
  }
}

/** Python `round`: половина — к чётному (`round(0.125, 2)` = 0.12, `round(74280.5)` = 74280). */
function roundHalfEven(value, digits = 0) {
  const factor = 10 ** digits
  const scaled = value * factor
  const floor = Math.floor(scaled)
  if (Math.abs(scaled - floor - 0.5) < 1e-9)
    return (floor % 2 === 0 ? floor : floor + 1) / factor
  return Math.round(scaled) / factor
}

/** PERCENTILE_CONT(0.5): медиана с интерполяцией. */
function continuousMedian(values) {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = (sorted.length - 1) / 2
  const low = sorted[Math.floor(middle)]
  const high = sorted[Math.ceil(middle)]
  return roundHalfEven(low + (high - low) * (middle - Math.floor(middle)))
}

const codePointOrder = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

/**
 * Топ отклонённых как у бэкенда: десятку отбирает SQL (`ORDER BY count DESC,
 * value` в сортировке базы — «ł» рядом с «l»), а `_merge_top_rejected`
 * пересортировывает её Python-сравнением строк — по кодовым точкам.
 */
function rankTopRejected(entries) {
  return [...entries]
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, 'en'))
    .slice(0, TOP_REJECTED_LIMIT)
    .sort((a, b) => b.count - a.count || codePointOrder(a.value, b.value))
}

/**
 * Собирает из попыток форму `answer-stats` — по тем же правилам, что
 * `QuestAnswerTelemetryService.stats`: игрок — это session_key, порядок шагов —
 * порядок квеста, шаги без шага в квесте идут в конце по алфавиту.
 */
function aggregateAttempts(
  attempts,
  { stepKeys = [], answerTypeByStep = {} } = {},
) {
  const byStep = new Map()
  for (const attempt of attempts) {
    const list = byStep.get(attempt.step_key) ?? []
    list.push(attempt)
    byStep.set(attempt.step_key, list)
  }
  const orphanKeys = [...byStep.keys()]
    .filter((key) => !stepKeys.includes(key))
    .sort()

  return [...stepKeys, ...orphanKeys].map((stepKey) => {
    const rows = byStep.get(stepKey) ?? []
    const answerType = answerTypeByStep[stepKey] ?? ''
    const sessions = (predicate) =>
      new Set(rows.filter(predicate).map((row) => row.session_key)).size
    const playersReached = sessions(() => true)
    const playersSolved = sessions((row) => row.verdict === 'accepted')
    const rejected = rows.filter((row) => row.verdict === 'rejected')
    const hintPlayers = sessions((row) => row.hint_shown === true)
    const elapsed = rows
      .map((row) => row.elapsed_ms)
      .filter((value) => value !== null && value !== undefined)

    const topMap = new Map()
    for (const row of rejected) {
      if (row.raw_answer === null || row.raw_answer === undefined) continue
      const entry = topMap.get(row.raw_answer) ?? {
        count: 0,
        sessions: new Set(),
      }
      entry.count += 1
      entry.sessions.add(row.session_key)
      topMap.set(row.raw_answer, entry)
    }
    const topRejected = RAW_ANSWER_TYPES.has(answerType)
      ? rankTopRejected(
          [...topMap.entries()].map(([value, entry]) => ({
            value,
            count: entry.count,
            players: entry.sessions.size,
          })),
        )
      : []

    const rate = (value) =>
      playersReached ? roundHalfEven(value / playersReached, 2) : 0
    return {
      step_key: stepKey,
      answer_type: answerType,
      players_reached: playersReached,
      players_solved: playersSolved,
      rejected_total: rejected.length,
      rejected_per_solver: rate(rejected.length),
      hint_open_rate: rate(hintPlayers),
      median_time_ms: continuousMedian(elapsed),
      abandon_rate: rate(Math.max(0, playersReached - playersSolved)),
      top_rejected: topRejected,
    }
  })
}

// ===================== Дата смены шага по git =====================

/** answer_pattern в каноническую строку: формат записи в файле не важен. */
function canonicalPattern(pattern) {
  let value = pattern
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value)
    } catch {
      return JSON.stringify({ type: value })
    }
  }
  if (!value || typeof value !== 'object') return JSON.stringify(value ?? null)
  let inner = value.value
  if (typeof inner === 'string') {
    try {
      inner = JSON.parse(inner)
    } catch {
      // строковый эталон `exact` остаётся строкой
    }
  }
  return JSON.stringify({ type: value.type ?? null, value: inner ?? null })
}

/** Подпись шага, смена которой меняет смысл попытки: задание и эталон. */
function stepSignatures(quest) {
  const signatures = new Map()
  for (const step of [quest?.intro, ...(quest?.steps ?? [])]) {
    const key = step?.step_id
    if (!key) continue
    signatures.set(
      String(key),
      JSON.stringify([step.task ?? '', canonicalPattern(step.answer_pattern)]),
    )
  }
  return signatures
}

/** Квесты из исходника data-файла любой ревизии; require — относительно файла. */
function readQuestsFromSource(code, filename) {
  const sandboxModule = { exports: {} }
  vm.runInNewContext(
    code,
    {
      module: sandboxModule,
      exports: sandboxModule.exports,
      require: createRequire(filename),
      __filename: filename,
      __dirname: path.dirname(filename),
    },
    { filename, timeout: 5000 },
  )
  const exported = sandboxModule.exports
  if (Array.isArray(exported)) return exported
  return exported && exported.quest_id ? [exported] : []
}

/**
 * Дата последней смены каждого шага по ревизиям файла (от старой к новой).
 * Появление шага — тоже смена: тот же step_id раньше мог принадлежать другому
 * вопросу. Ревизия, которую не удалось прочитать, пропускается и называется.
 */
function revisionsFromVersions(versions, questSlug) {
  const revisions = {}
  const unreadable = []
  let previous = new Map()
  for (const version of versions) {
    let quests
    try {
      quests = readQuestsFromSource(version.code, version.filename)
    } catch {
      unreadable.push(version.commit)
      continue
    }
    const quest = quests.find((candidate) => candidate?.quest_id === questSlug)
    if (!quest) continue
    const signatures = stepSignatures(quest)
    for (const [key, signature] of signatures) {
      if (previous.get(key) !== signature) {
        revisions[key] = {
          at: version.at,
          commit: version.commit,
          source: 'git',
        }
      }
    }
    previous = signatures
  }
  return { revisions, unreadable }
}

const QUEST_ID_IN_SOURCE = /quest_id:\s*["']([^"']+)["']/g

const runGit = (rootDir, args) =>
  execFileSync('git', args, {
    cwd: rootDir,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  })

/** Разбор `git log --follow --format=%x01%H%x09%cI --name-only`. */
function parseFollowLog(output) {
  return output
    .split('\x01')
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const [header, ...rest] = block.split('\n')
      const [commit, committedAt] = header.split('\t')
      const filePath = rest.map((line) => line.trim()).find(Boolean)
      return { commit, at: new Date(committedAt).toISOString(), path: filePath }
    })
    .filter((entry) => entry.commit && entry.path)
}

/**
 * Резолвер дат смены шагов по git. Индекс «quest_id → data-файл» строится один
 * раз; незакоммиченные правки не учитываются — в проде их тоже нет.
 */
function createGitRevisionResolver({ rootDir, git = runGit } = {}) {
  let index = null
  const buildIndex = () => {
    index = new Map()
    const scriptsDir = path.join(rootDir, 'scripts')
    for (const name of fs
      .readdirSync(scriptsDir)
      .filter((file) => file.endsWith('-quest-data.js'))) {
      const text = fs.readFileSync(path.join(scriptsDir, name), 'utf8')
      for (const match of text.matchAll(QUEST_ID_IN_SOURCE)) {
        const files = index.get(match[1]) ?? new Set()
        files.add(`scripts/${name}`)
        index.set(match[1], files)
      }
    }
  }

  return function resolve(questSlug) {
    if (!index) buildIndex()
    const files = [...(index.get(questSlug) ?? [])]
    if (files.length !== 1) {
      return {
        revisions: {},
        source: 'none',
        reason: files.length ? 'ambiguous' : 'no-data-file',
        files,
      }
    }
    const [file] = files
    const log = git(rootDir, [
      'log',
      '--follow',
      '--format=%x01%H%x09%cI',
      '--name-only',
      '--',
      file,
    ])
    const versions = parseFollowLog(log)
      .reverse()
      .map((entry) => ({
        ...entry,
        filename: path.join(rootDir, entry.path),
        code: git(rootDir, ['show', `${entry.commit}:${entry.path}`]),
      }))
    const { revisions, unreadable } = revisionsFromVersions(versions, questSlug)
    return { revisions, source: 'git', file, unreadable }
  }
}

module.exports = {
  DROP_REASON,
  DROP_REASON_LABEL,
  STUB_INPUT_PATTERN_SOURCE,
  SERVICE_ACCOUNT_USER_IDS,
  TELEMETRY_CLEAN_SINCE,
  TEST_ACCOUNT_USER_IDS,
  aggregateAttempts,
  buildAttemptsSql,
  canonicalPattern,
  continuousMedian,
  createGitRevisionResolver,
  filterAttempts,
  isStubInput,
  markTestSessions,
  parseFollowLog,
  parseSinceDays,
  rankTopRejected,
  revisionsFromVersions,
  roundHalfEven,
  stepSignatures,
}
