'use strict'

/**
 * Ночной e2e фронта → борд (#4239, RED-TEST-ON-MAIN-OUTSIDE-GATE-001, подключ «e2e-слой»).
 *
 * Отчёт `scripts/run-nightly-e2e.js` сам по себе лежит файлом, и красное видит только тот,
 * кто откроет отчёт. Здесь итог ночи уходит на борд по тому же правилу, что у ночного
 * бэкенда (#4234): красная ночь открывает или дополняет ОДНУ карточку `[FE-E2E-NIGHTLY]`
 * в todo на `test-author`; зелёная ночь дописывается в открытую карточку; ночь, когда
 * прогон не состоялся, тоже видна в карточке — иначе неделя без прогона выглядит как
 * неделя без красного.
 *
 * Карточка пишется через REST борда (`POST/PATCH /api/tasks/`, схема `Token`, поле
 * `sprint`): у launchd-задачи нет MCP. Описание создаваемой карточки проверяется тем же
 * валидатором, что гейт карточек (`scripts/lib/boardTaskContract.mjs`), — его передаёт
 * вызывающий: модуль ESM, а этот файл подключают и Jest, и Node без флагов.
 */

require('./prodLoadGate')
const fs = require('fs')
const path = require('path')

const CARD_PREFIX = '[FE-E2E-NIGHTLY]'
const TRIAGE_ASSIGNEE = 'test-author'
const REPORTER = 'nightly-e2e'
const DEFAULT_SPRINT = 35
const DEFAULT_BOARD_BASE = 'https://metravel.by'
const OPEN_STATUSES = Object.freeze(['backlog', 'todo', 'blocked_by', 'in_progress', 'review', 'testing'])
const LISTED_SPECS = 20
const LISTED_TESTS_PER_SPEC = 5
// Символы списка красных. Постановка high ограничена 12 тыс. (`DESCRIPTION_LIMITS`), каркас карточки —
// около 4 тыс.: без бюджета ночь с 15+ красными спеками не проходила контракт, и карточка не создавалась.
const DESCRIPTION_RED_BUDGET = 6000
// Строка журнала дописывается каждую ночь, а карточку целиком читает каждый агент: полный список — в отчёте.
const NOTE_RED_BUDGET = 1500
const TITLE_LIMIT = 255
const LOG_ANCHOR = '\n## Что блокирует'

/** Итог ночи для борда: `green`, `red` или `not-run`. Предупреждение планировщика само по себе — не красное. */
const outcomeOf = (report) => {
  if (!report) return 'not-run'
  if (!report.distBuilt || report.redCount > 0) return 'red'
  return 'green'
}

/** Значения `KEY=VALUE` файла; кавычки снимаются, значения никогда не печатаются. */
const parseEnvFile = (raw) => {
  const values = {}
  for (const line of String(raw || '').split('\n')) {
    const match = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)$/)
    if (match) values[match[1]] = match[2].trim().replace(/^["']|["']$/g, '')
  }
  return values
}

/** Адрес и токен борда: окружение, затем `.secrets/metravel-task-board.env` основного чекаута. */
const readBoardConfig = ({ mainRoot, env = process.env }) => {
  let file = {}
  try { file = parseEnvFile(fs.readFileSync(path.join(mainRoot, '.secrets', 'metravel-task-board.env'), 'utf8')) } catch { file = {} }
  const token = env.METRAVEL_TASK_BOARD_API_TOKEN || file.METRAVEL_TASK_BOARD_API_TOKEN || ''
  // База — сайт без `/api`: путь дописывается здесь. Наивное `${base}/tasks/` уходит в 301 на страницу борда.
  const base = String(env.METRAVEL_TASK_BOARD_BASE_URL || file.METRAVEL_TASK_BOARD_BASE_URL || DEFAULT_BOARD_BASE).replace(/\/+$/, '').replace(/\/api$/, '')
  if (!token) return null
  return { apiBase: `${base}/api/tasks/`, token }
}

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })

/** REST-клиент борда с повтором на 5xx/429 и сетевой ошибке: прод периодически отдаёт разовый 502. */
const createBoardClient = ({ apiBase, token, fetchImpl = globalThis.fetch, retryDelayMs = 750 }) => {
  const call = async (pathname, { method = 'GET', body } = {}) => {
    let lastError
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const response = await fetchImpl(`${apiBase}${pathname}`, {
          method,
          headers: { Authorization: `Token ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
          ...(body ? { body: JSON.stringify(body) } : {}),
        })
        if (response.ok) return await response.json()
        let detail = ''
        try { detail = String(await response.text()).slice(0, 200) } catch { detail = '' }
        lastError = new Error(`board ${method} ${pathname || '/'}: HTTP ${response.status} ${detail}`.trim())
        if (response.status < 500 && response.status !== 429) break
      } catch (error) {
        lastError = error
      }
      if (attempt < 3) await sleep(attempt * retryDelayMs)
    }
    throw lastError
  }
  return {
    // Список борда не пагинируется и `limit` не читает: без фильтра каждую ночь шёл бы весь борд.
    listTasks: () => call(`?area=front&query=${encodeURIComponent(CARD_PREFIX)}`),
    getTask: (id) => call(`${id}/`),
    createTask: (body) => call('', { method: 'POST', body }),
    updateTask: (id, body) => call(`${id}/`, { method: 'PATCH', body }),
  }
}

/** Открытая карточка ночного e2e; при нескольких — самая старая, в неё и пишем. */
const findOpenCard = (tasks) => (Array.isArray(tasks) ? tasks : [])
  .filter((task) => String(task?.title || '').startsWith(CARD_PREFIX) && OPEN_STATUSES.includes(task?.status))
  .sort((a, b) => Number(a.id) - Number(b.id))[0] || null

const stamp = (iso) => `${String(iso || new Date().toISOString()).slice(0, 16).replace('T', ' ')}Z`
const short = (sha) => String(sha || '').slice(0, 9)

/** Красные спеки с упавшими тестами в пределах `budget` символов; остаток — одной строкой со ссылкой на отчёт. */
const redLines = (report, budget = DESCRIPTION_RED_BUDGET, indent = '') => {
  const red = Array.isArray(report?.red) ? report.red : []
  const fresh = new Set(report?.newRed || [])
  // #4304: сначала резервируем строки файлов. Длинные заголовки тестов
  // из начала списка иначе скрывают целые спеки от второй машины.
  const groups = red.slice(0, LISTED_SPECS).map(item => {
    const failed = item.failedTests || []
    const header = `- \`${item.file}\`${fresh.has(item.file) ? ' — НОВЫЙ' : ''} ×${failed.length}`
    return { header, failed }
  })
  // Последняя строка не требует перевода строки. Хвост нужен только при
  // сокращении списка, а короткое имя файла может занимать меньше места.
  const cost = line => indent.length + line.length + 1
  let remaining = budget + 1 - groups.reduce((sum, group) => sum + cost(group.header), 0)
  let tail = ''
  while (remaining < 0 || groups.length < red.length) {
    tail = `- … и ещё ${red.length - groups.length} спеков — в отчёте`
    if (cost(tail) <= remaining) {
      remaining -= cost(tail)
      break
    }
    if (!groups.length) return []
    remaining += cost(groups.pop().header)
  }
  const lines = []
  for (const { header, failed } of groups) {
    lines.push(header)
    // Имена тестов — код для findEnglishProse в boardTaskContract.mjs.
    for (const name of failed.slice(0, LISTED_TESTS_PER_SPEC)) {
      const line = `  - ✕ \`${String(name).replace(/`/g, "'")}\``
      if (cost(line) > remaining) break
      lines.push(line)
      remaining -= cost(line)
    }
  }
  if (tail) lines.push(tail)
  return lines.map(line => indent + line)
}

const countsLine = (report) => `тестов ${report.tests}: прошло ${report.passed}, упало ${report.failed}, нестабильных ${report.flakyTests}, пропущено ${report.skipped}; красных спеков ${report.redCount} (новых ${(report.newRed || []).length}, починено ${(report.fixed || []).length})`

const rangeLine = (report) => (report?.lastGreenSha
  ? `Последний зелёный прогон — \`${report.lastGreenSha}\`; подозреваемый диапазон \`git log ${short(report.lastGreenSha)}..${short(report.sha)}\`.`
  : 'Зелёного ночного прогона ещё не было: диапазон не определён, красное может быть давним.')

/** Строка журнала ночи для открытой карточки. */
const nightNote = ({ outcome, report, reason, reportPath, at }) => {
  if (outcome === 'not-run') return `- ${stamp(at)}: ночной e2e НЕ СОСТОЯЛСЯ — ${reason || 'причина в launchd.log'}.`
  if (outcome === 'green') return `- ${stamp(at)}: ночной e2e ЗЕЛЁНЫЙ на \`${short(report.sha)}\` (набор ${report.suite}, ${report.tests} тестов). Отчёт: \`${reportPath}\`.`
  return [
    `- ${stamp(at)}: ночной e2e по-прежнему красный на \`${short(report.sha)}\`: ${countsLine(report)}${report.distBuilt ? '' : '; e2e-dist НЕ СОБРАН'}. Отчёт: \`${reportPath}\`.`,
    ...redLines(report, NOTE_RED_BUDGET, '  '),
  ].join('\n')
}

const cardTitle = ({ outcome, report, reason }) => {
  const title = outcome === 'not-run'
    ? `${CARD_PREFIX} Ночной e2e не состоялся: ${reason || 'причина в launchd.log'}`
    : report.distBuilt
      ? `${CARD_PREFIX} Ночной e2e красный на main ${short(report.sha)}: ${report.redCount} спеков`
      : `${CARD_PREFIX} Ночной e2e на main ${short(report.sha)}: e2e-dist не собирается`
  return title.length > TITLE_LIMIT ? `${title.slice(0, TITLE_LIMIT - 1)}…` : title
}

/** Описание новой карточки: семь разделов, Problem History и Task Contract по `boardTaskContract.mjs`. */
const cardDescription = ({ outcome, report, reason, reportPath, at }) => {
  const notRun = outcome === 'not-run'
  const what = notRun
    ? `ночной e2e фронта (${stamp(at)}) не состоялся: ${reason || 'причина в launchd.log'}. Пока прогон не идёт, красное на \`main\` снова никто не видит.`
    : report.distBuilt
      ? `ночной e2e фронта на \`origin/main\` \`${short(report.sha)}\` (${report.date}) красный: ${countsLine(report)}.`
      : `ночной e2e фронта на \`origin/main\` \`${short(report.sha)}\` (${report.date}): e2e-dist не собрался — ${report.buildError || 'причина в журнале'}; спеки не шли.`
  const problem = notRun
    ? [`1. Прогон \`scripts/run-nightly-e2e.js --suite full --board\` (launchd \`by.metravel.frontend-nightly-e2e\`) завершился без отчёта: ${reason || 'причина в launchd.log'}.`, '2. Журнал: `.codex-temp/nightly-e2e/launchd.log` основного чекаута.']
    : [
      `Набор \`${report.suite}\`, воркеры ${report.workers}, ${report.durationSeconds} с; стенд \`${report.apiUrl}\`, путешествий в каталоге ${report.catalogTravels}.`,
      `Отчёт: \`${reportPath}\`, сырой журнал — рядом (\`.e2e.log\`).`,
      '',
      'Красные спеки (тест упал и после повтора):',
      ...(redLines(report).length ? redLines(report) : ['- нет: красное — несобранный e2e-dist']),
    ]
  const cause = notRun
    ? 'Не установлено. Частые причины: Mac спал и стенд не поднялся, docker (colima) не стартовал, `git fetch` без сети, сломанный `node_modules` основного чекаута.'
    : `Не установлено — это триаж. ${rangeLine(report)}`
  const todo = notRun
    ? ['1. По журналу установить, почему прогон не состоялся, и устранить причину в стенде или раннере.', '2. Запустить `node scripts/run-nightly-e2e.js --suite full --board` вручную и убедиться, что отчёт есть.']
    : [
      '1. Воспроизвести каждый спек на этом sha против локального стенда: `E2E_API_URL=http://127.0.0.1:8000 node node_modules/playwright/cli.js test <spec>`.',
      '2. Классифицировать: регрессия продукта (найти коммит в диапазоне и чинить код), устаревший спек (чинить спек, не отключать), данные стенда или флак (чинить фикстуру и ожидания; общее состояние — не ретраями).',
      '3. Регрессию продукта, которая шире одного спека, вынести отдельной карточкой с её владельцем; здесь оставить ссылку.',
      '4. Карточка закрывается, когда ночной прогон зелёный: раннер допишет строку «ЗЕЛЁНЫЙ» в журнал ниже.',
    ]
  return [
    '## Простыми словами',
    '',
    `Что сейчас: ${what}`,
    'Как должно быть: полный e2e на `main` зелёный каждую ночь; красное разобрано и починено в тот же день.',
    'Кого задевает: команду разработки; посетителей — если красное окажется регрессией продукта.',
    '',
    '## В чём проблема',
    '',
    ...problem,
    '',
    '## Из-за чего возникла',
    '',
    cause,
    '',
    '## Что должно быть сделано',
    '',
    ...todo,
    '',
    '## Что уже сделано',
    '',
    `- ${stamp(at)}: карточка создана ночным прогоном e2e (#4239).`,
    '',
    '## Что блокирует',
    '',
    'Ничего.',
    '',
    '## Как протестировать',
    '',
    '1. Каждый спек из списка проходит локально против стенда :8000.',
    '2. Следующий ночной прогон (`npm run test:nightly:e2e:status` или строка в журнале карточки) — зелёный.',
    '',
    '## Problem History',
    '',
    'Problem key: RED-TEST-ON-MAIN-OUTSIDE-GATE-001 (подключ «e2e-слой»)',
    'Historical matches: #3478 (раннер ночного e2e), #4239 (расписание и карточка), #4234 (ночной бэкенд).',
    'Verdict: create-linked',
    'Canonical task: #3478',
    `Root-cause delta: ${notRun ? `ночь ${stamp(at)} без прогона` : `красная ночь ${report.date} на \`${short(report.sha)}\``}; триаж — ${TRIAGE_ASSIGNEE}.`,
    '',
    '## Task Contract',
    '',
    'Scope: упавшие спеки `e2e/` из списка выше, их фикстуры и хелперы; код продукта — только для доказанной регрессии из диапазона. Не входит: отключение спеков, ослабление ожиданий без причины.',
    'User-visible result: нет, если красное — спек или стенд; иначе — исправленная регрессия на desktop/mobile web.',
    'Data/API contract: без изменений, если триаж не докажет обратное.',
    'Platform impact: shared — desktop web и mobile web по упавшим спекам.',
    'Localization impact: none',
    'Dependencies: нет блокирующих; related #3478, #4239.',
    'Fallback/mock policy: стенд — локальный бэкенд с копией прод-базы; моки — только уже принятые в спеках.',
    'Validation: каждый спек локально против :8000; затем ночной прогон.',
    'Regression control: ежесуточный ночной прогон e2e (#4239), зелёная ночь дописывается в эту карточку.',
    'Done gate: ночной прогон зелёный, строка «ЗЕЛЁНЫЙ» в журнале карточки.',
  ].join('\n')
}

/** Вставка строки журнала в раздел «Что уже сделано»; без якоря — в конец. */
const appendNote = (description, note) => {
  const text = String(description || '')
  const at = text.indexOf(LOG_ANCHOR)
  if (at === -1) return `${text.replace(/\s+$/, '')}\n${note}\n`
  return `${text.slice(0, at).replace(/\s+$/, '')}\n${note}\n${text.slice(at)}`
}

/**
 * Итог ночи на борд. Возвращает `{ action, id }`: `created`, `appended` или `none`.
 * `validate(task)` — `validateBoardTask` из `boardTaskContract.mjs`; карточка с ошибкой
 * контракта не создаётся (гейт MCP этот путь не видит, проверка — здесь).
 */
const reportToBoard = async ({ client, validate, outcome, report = null, reason = '', reportPath = '', sprintId = DEFAULT_SPRINT, at = new Date().toISOString() }) => {
  const card = findOpenCard(await client.listTasks())
  if (outcome === 'green' && !card) return { action: 'none', id: null }
  if (card) {
    // Списочный эндпоинт не отдаёт описание: перед дописыванием читаем карточку целиком.
    const full = await client.getTask(card.id)
    const description = appendNote(full.description, nightNote({ outcome, report, reason, reportPath, at }))
    const updated = await client.updateTask(card.id, { description })
    // DRF молча принимает и неизвестное поле: проверяем величину, а не отсутствие ошибки.
    if (!String(updated?.description || '').includes(stamp(at))) throw new Error(`board: card #${card.id} did not keep the night note`)
    return { action: 'appended', id: card.id }
  }
  const task = {
    title: cardTitle({ outcome, report, reason }),
    description: cardDescription({ outcome, report, reason, reportPath, at }),
    area: 'front',
    kind: 'bug',
    status: 'todo',
    urgency: 'high',
    sprint: sprintId,
    reporter: REPORTER,
    assignee: TRIAGE_ASSIGNEE,
  }
  if (typeof validate === 'function') {
    const { errors = [] } = validate(task, { creating: true }) || {}
    if (errors.length) throw new Error(`board: generated card breaks the task contract: ${errors.map((error) => error.code).join(', ')}`)
  }
  const created = await client.createTask(task)
  if (!created?.id) throw new Error('board: create returned no id')
  if (Number(created.sprint) !== Number(sprintId)) {
    await client.updateTask(created.id, { sprint: sprintId })
  }
  return { action: 'created', id: created.id }
}

module.exports = {
  CARD_PREFIX,
  TRIAGE_ASSIGNEE,
  REPORTER,
  DEFAULT_SPRINT,
  OPEN_STATUSES,
  outcomeOf,
  parseEnvFile,
  readBoardConfig,
  createBoardClient,
  findOpenCard,
  nightNote,
  cardTitle,
  cardDescription,
  appendNote,
  reportToBoard,
}
