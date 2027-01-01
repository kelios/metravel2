'use strict'

// Only the canonical release archive invokes this module. The build lock
// serializes local deliveries. Never put the full report, environment, URLs
// or response/error bodies into the outbox or the task.
const fs = require('node:fs')
const path = require('node:path')
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads')

const PREFIX = '[FE-BUNDLE-SIZE]'
const LIMIT_MS = 5000
const ID = /^[0-9a-f]{32}$/
const positive = value => Number.isSafeInteger(value) && value > 0
const check = ok => { if (!ok) throw new Error('Invalid budget advisory') }
const deferred = { action: 'pending' }

function summary(report) {
  const { build_run_id, sha, generated_at, warnings, growth } = report
  check(ID.test(build_run_id) && /^[a-f0-9]{40}$/.test(sha) && Number.isFinite(Date.parse(generated_at)))
  check(['assistant-on', 'assistant-off'].includes(growth?.variant) && Array.isArray(warnings) && warnings.length)
  const rows = warnings.slice(0, 6).map(({ label, actual, limit, unit }) => {
    check(['bytes', 'count'].includes(unit) && positive(actual) && Number.isSafeInteger(limit) && limit >= 0 && actual > limit)
    const name = typeof label === 'string' && /^[a-zA-Z0-9_][a-zA-Z0-9 ._:,()[\]/+-]{0,135}$/.test(label) && !label.includes('://')
      ? label : 'Показатель из отчёта'
    return { label: name, actual, limit, unit }
  })
  return { build_run_id, sha, generated_at: new Date(generated_at).toISOString(),
    growth: { variant: growth.variant }, warnings: rows }
}

function note(entry) {
  const { sha, build_run_id, generated_at, growth, warnings } = entry
  const lines = warnings.map(({ label, actual, limit, unit }) =>
    `  - \`${label}\` — ${actual} при ориентире ${limit} (+${actual - limit} ${unit === 'bytes' ? 'байт' : 'шт.'}).`)
  return [`- ${generated_at} · \`${sha}\` · ${growth.variant} · сборка \`${build_run_id}\``, ...lines].join('\n')
}

function description(log) {
  return `## Простыми словами
Что сейчас: размер или число файлов JavaScript вышли за ориентиры проекта. Сборка продолжилась.
Как должно быть: браузер получает только необходимый для текущего действия код.
Кого задевает: посетителей сайта, особенно на медленных телефонах и соединениях.

## В чём проблема
Первые шесть превышений каждого замера приведены в журнале ниже. Полный отчёт находится в \`.codex-temp/deploy/bundle-artifacts/\` на машине сборки. Найти его можно по ревизии и номеру сборки.

## Из-за чего возникла
Источник роста предстоит измерить. Общий объём сборки сам по себе не доказывает замедления конкретной страницы.

## Что должно быть сделано
1. Сравнить приложение целиком с предыдущей версией. Найти повторяющиеся зависимости, ненужные начальные загрузки и лишние сетевые запросы.
2. Измерить открытие затронутых страниц и первое действие на телефоне и компьютере.
3. Исправить подтверждённую причину или обосновать стоимость новой функции измерениями. Сохранить доступность, переводы и поведение.

## Что уже сделано
${log}

## Что блокирует
Ничего. Предупреждение не останавливает выпуск.

## Как протестировать
Сравнить отчёты до и после в одинаковом окружении. Проверить холодный запуск и первое действие на затронутых страницах.

## Problem History
Problem key: FE-BUNDLE-SIZE
Historical matches: #5279 — контроль роста сайта, #5545 — уведомления при превышении.
Verdict: create-linked
Canonical task: #5545
Root-cause delta: зарегистрированы новые превышения при фактической сборке.

## Task Contract
Scope: анализ загрузки приложения целиком и оптимизация подтверждённых источников роста. Самовольная смена ориентиров исключена.
User-visible result: сохранено поведение сайта, устранена лишняя загрузка или измерена необходимость прироста.
Data/API contract: не меняется.
Platform impact: desktop web и mobile web, при изменении общего кода проверить Android и iOS.
Localization impact: сохранить RU/BE/UK/PL/EN.
Dependencies: опубликованные отчёты и сопоставимая предыдущая сборка.
Fallback/mock policy: итоговые замеры на реальном клиенте.
Validation: размер, число запросов и время до первого действия в сопоставимых условиях.
Regression control: автоматические измерения при следующих сборках.
Done gate: причины превышений разобраны, приложены сравнение до и после и результаты проверки затронутых сценариев.`
}

function activeSprint(sprints) {
  const active = sprints.filter(s => positive(s.id) && s.status === 'active')
  if (active.length === 1) return active[0].id
  // Prefer an explicitly frontend sprint, otherwise the sole general sprint.
  const front = active.filter(s => /\b(front(end)?|web|app|mobile)\b|фронт|мобил/i.test(s.title))
  const quality = active.filter(s => /рост и качество metravel/i.test(s.title))
  if (!front.length && quality.length === 1) return quality[0].id
  const candidates = front.length ? front : active.filter(s => !/back(end|log)?|infra|бэ[кг]|миграци|инфра/i.test(s.title))
  check(candidates.length === 1)
  return candidates[0].id
}

// A release clone can use a separate main checkout. Bind its path to the
// current publication, even when the oldest queued warning is from another SHA.
// Errors here preserve the outbox and must never trigger a fallback.
function boardCheckout(mainRoot, sourceSha) {
  check(/^[0-9a-f]{40}$/.test(sourceSha))
  const file = path.join(mainRoot, '.codex-temp', 'deploy', `bundle-board-${sourceSha}.json`)
  let fd
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
  } catch (error) {
    if (error.code === 'ENOENT') return mainRoot
    throw error
  }
  try {
    const stat = fs.fstatSync(fd)
    check(stat.uid === process.getuid() && stat.isFile() && stat.nlink === 1 &&
      (stat.mode & 0o7777) === 0o600 && stat.size <= 4096 && fs.realpathSync(file) === file)
    const bytes = Buffer.alloc(4097)
    const length = fs.readSync(fd, bytes, 0, bytes.length, 0)
    check(length === stat.size)
    const binding = JSON.parse(bytes.toString('utf8', 0, length))
    check(binding.source_sha === sourceSha && Object.keys(binding).length === 2)
    return binding.board_root
  } finally { fs.closeSync(fd) }
}

// Resolve only a local, user-owned main checkout. Never read credentials
// from the release worktree or from an inherited token in the worker.
function verifiedBoardRoot(root) {
  check(typeof root === 'string' && path.isAbsolute(root) && path.resolve(root) === root)
  const own = (file, directory) => {
    const stat = fs.lstatSync(file)
    check(stat.uid === process.getuid() && fs.realpathSync(file) === file &&
      (directory ? stat.isDirectory() : stat.isFile() && stat.nlink === 1))
  }
  own(root, true)
  own(path.join(root, '.git'), true)
  own(path.join(root, '.git', 'config'), false)
  const origin = require('node:child_process').execFileSync('/usr/bin/git', ['remote', 'get-url', '--all', 'origin'], {
    cwd: root, env: { PATH: '/usr/bin:/bin', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' },
    timeout: 1000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
  }).trim()
  check(origin === 'https://github.com/kelios/metravel2.git')
  own(path.join(root, '.secrets'), true)
  own(path.join(root, '.secrets', 'metravel-task-board.env'), false)
  return root
}

async function deliver({ mainRoot, sourceSha, entries, fetchImpl, validate, signal, env }) {
  // Load the production rate gate only inside the isolated sender.
  const { readBoardConfig, OPEN_STATUSES, appendNote } = require('./nightlyE2eBoard')
  const config = fetchImpl ? readBoardConfig({ mainRoot, env })
    : readBoardConfig({ mainRoot: verifiedBoardRoot(boardCheckout(mainRoot, sourceSha)), env: {} })
  check(config?.apiBase === 'https://metravel.by/api/tasks/')
  const send = fetchImpl || globalThis.fetch
  const request = async (target, method = 'GET', body) => {
    check(!signal.aborted)
    const response = await send(new URL(target, config.apiBase).href, {
      method, signal, redirect: 'error',
      headers: { Authorization: 'Token ' + config.token, 'Content-Type': 'application/json', Accept: 'application/json' },
      ...(body && { body: JSON.stringify(body) }),
    })
    check(response.ok && response.status !== 206)
    const result = await response.json()
    if (method === 'GET' && target.includes('?')) {
      // The board returns a complete unpaginated array. Never interpret
      // a partial result as proof that no matching task exists.
      const total = response.headers?.get('x-total-count')
      check(Array.isArray(result) && !response.headers?.get('link') &&
        !response.headers?.get('content-range') && (total == null || Number(total) === result.length))
    }
    return result
  }
  const matches = t => positive(t.id) && t.area === 'front' && t.title.startsWith(PREFIX)
  const isOpen = t => OPEN_STATUSES.includes(t.status)
  const tasks = await request(`?area=front&query=${encodeURIComponent(PREFIX)}`)
  const history = tasks.filter(matches).sort((a, b) => b.id - a.id)
  const active = history.filter(isOpen)
  check(active.length <= 1 && history.every(t => isOpen(t) || t.status === 'done') &&
    new Set(history.map(t => t.id)).size === history.length)
  // Even an older closed task may already contain a delivery whose HTTP
  // acknowledgement was lost. Read the active task last, just before PATCH.
  let current = null
  let fresh = entries
  for (const task of [...history.filter(t => !isOpen(t)), ...active]) {
    const full = await request(`${task.id}/`)
    check(full?.id === task.id && matches(full) && full.status === task.status && typeof full.description === 'string')
    fresh = fresh.filter(row => !full.description.includes('`' + row.build_run_id + '`'))
    if (!fresh.length) return { action: 'duplicate', id: task.id }
    if (isOpen(full)) current = full
  }
  const log = fresh.map(note).join('\n')
  // Do not retry POST on an ambiguous response. Next delivery starts with
  // GET and checks run IDs, so a lost acknowledgement cannot duplicate work.
  let saved
  if (current) {
    saved = await request(`${current.id}/`, 'PATCH', { description: appendNote(current.description, log) })
    check(saved?.id === current.id)
  } else {
    const sprint = activeSprint(await request('../sprints/?status=active'))
    const draft = { title: PREFIX + ' Проверить загрузку приложения и устранить лишний код',
      description: description(log), area: 'front', status: 'todo', urgency: 'medium',
      kind: 'task', sprint, reporter: 'bundle-budget' }
    const validateTask = validate || (await import('./boardTaskContract.mjs')).validateBoardTask
    check(validateTask(draft, { creating: true }).errors.length === 0)
    saved = await request('', 'POST', draft)
    check(saved?.sprint === sprint)
  }
  check(positive(saved.id) && matches(saved) && isOpen(saved) && saved.description.includes(log))
  return { action: current ? 'appended' : 'created', id: saved.id }
}

// prodLoadGate may exit its process on refusal. A worker isolates that exit
// and bounds both admission and response body reads, even if fetch stalls.
function isolatedDelivery(input) {
  return new Promise(resolve => {
    const worker = new Worker(__filename, { workerData: { budgetBoard: input }, stderr: true, stdout: true })
    const timer = setTimeout(() => {
      void worker.terminate()
      resolve(deferred)
    }, LIMIT_MS)
    const finish = result => { clearTimeout(timer); resolve(result) }
    worker.once('message', finish)
    worker.once('error', () => finish(deferred))
    worker.once('exit', () => finish(deferred))
  })
}
if (!isMainThread && workerData?.budgetBoard) {
  deliver({ ...workerData.budgetBoard, signal: AbortSignal.timeout(LIMIT_MS) })
    .then(result => parentPort.postMessage(result), () => parentPort.postMessage(deferred))
}

async function notifyBudgetBoard({ mainRoot, report, fetchImpl, env, validate, timeoutMs = LIMIT_MS }) {
  let queued = false
  try {
    const dir = path.join(mainRoot, '.codex-temp', 'deploy', 'bundle-size-outbox')
    if (report?.warnings?.length) {
      const row = summary(report)
      fs.mkdirSync(dir, { recursive: true })
      const file = path.join(dir, row.build_run_id + '.json')
      const temp = file + '.' + process.pid + '.tmp'
      fs.writeFileSync(temp, JSON.stringify(row), { mode: 0o600 })
      fs.renameSync(temp, file)
    }
    if (!fs.existsSync(dir)) return { action: 'none' }
    const entries = []
    for (const name of fs.readdirSync(dir)) {
      if (!/^[a-f0-9]{32}\.json$/.test(name)) continue
      queued = true
      try {
        const file = path.join(dir, name)
        const stat = fs.lstatSync(file)
        check(stat.isFile() && stat.size <= 8192)
        const row = summary(JSON.parse(fs.readFileSync(file, 'utf8')))
        check(name === row.build_run_id + '.json')
        entries.push(row)
        if (entries.length === 8) break
      } catch {
        console.warn('⚠️ Повреждённая запись оставлена в .codex-temp/deploy/bundle-size-outbox. Сверьте отчёт сборки.')
      }
    }
    if (!entries.length) return queued ? deferred : { action: 'none' }
    const input = { mainRoot, sourceSha: report?.sha, entries }
    let result
    if (fetchImpl) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeoutMs)
      try {
        result = await deliver({ ...input, fetchImpl, validate, signal: controller.signal, env: env || {} })
      } finally { clearTimeout(timer) }
    } else {
      check(!process.env.JEST_WORKER_ID)
      result = await isolatedDelivery(input)
    }
    check(positive(result?.id))
    for (const row of entries) fs.unlinkSync(path.join(dir, row.build_run_id + '.json'))
    return result
  } catch {
    if (!queued) {
      console.warn('⚠️ Не удалось сохранить предупреждение о размере сайта. Сверьте отчёт сборки.')
      return { action: 'unavailable' }
    }
    console.warn('⚠️ Предупреждение о размере сайта осталось в .codex-temp/deploy/bundle-size-outbox до следующей сборки.')
    return deferred
  }
}

module.exports = { notifyBudgetBoard }
