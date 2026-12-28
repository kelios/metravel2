#!/usr/bin/env node
'use strict'

/**
 * E2e на чистом снимке `origin/main` (#3478, RED-TEST-ON-MAIN-OUTSIDE-GATE-001, подключ «e2e-слой»).
 *
 * До push e2e не идёт (`PREFLIGHT_SKIP_E2E=1`), а полный Jest по расписанию (#3468)
 * браузер не открывает: e2e-сборка могла не собираться днями, спек — быть красным
 * неделю, и никто этого не видел. Здесь то же правило, что у ночного Jest: красное
 * на `main` должно всплыть не позже следующего утра.
 *
 *   node scripts/run-nightly-e2e.js                   снимок origin/main, e2e-сборка, набор, отчёт
 *   … --suite smoke|regression|full                   smoke — только @smoke; regression (по умолчанию) —
 *                                                     детерминированный набор без @perf; full — плюс проход @perf
 *   … --ref <rev>                                     другой коммит вместо origin/main
 *   … --no-fetch                                      не ходить в сеть за origin
 *   … --workers <n>                                   воркеры Playwright (по умолчанию половина ядер, 2–4)
 *   … --keep-worktree                                 не убирать снимок (разбор сбоя)
 *   … --board                                         итог ночи на борд: красное — карточка `[FE-E2E-NIGHTLY]`
 *                                                     (`scripts/lib/nightlyE2eBoard.js`, #4239); стенд обязан
 *                                                     быть наполнен, мёртвый :8000 раннер поднимает сам
 *   … --skip-tested                                   sha с отчётом этого набора повторно не гонять
 *   … --dry-run                                       только план
 *
 * Сборку запускает сам Playwright (`webServer` → `scripts/e2e-webserver.js`), как
 * в `npm run e2e`: отдельного «почти такого же» экспорта здесь нет. Вывод сборки
 * идёт в stderr веб-сервера, Playwright печатает его в общий журнал; оттуда берутся
 * предупреждения планировщика чанков (`[granular-chunks] …`) — отдельной строкой
 * отчёта, иначе их не видит никто.
 *
 * Снимок, копия `node_modules`, lock прогона и сравнение с прошлым отчётом —
 * `scripts/lib/nightlySnapshot.js` (общие с `scripts/run-nightly-jest.js`).
 *
 * Расписание (#4239): launchd-агент `by.metravel.frontend-nightly-e2e` запускает
 * `--suite full --board --skip-tested` каждую ночь; установка —
 * `npm run test:nightly:e2e:install` (`scripts/nightly-e2e-launchd.js`).
 *
 * Коды выхода: 0 — проверка прошла; 1 — превышен байтовый лимит (даже повторно),
 * e2e-сборка не собралась, есть новые
 * красные спеки или новые предупреждения планировщика относительно прошлого отчёта
 * (без прошлого отчёта новым считается всё); 2 — прогон не состоялся (снимок,
 * зависимости, Playwright не отдал результат) — прошлый отчёт не трогается.
 */

const fs = require('fs')
const net = require('net')
const os = require('os')
const path = require('path')
const { spawn, spawnSync } = require('child_process')
const {
  run,
  toPosix,
  localDate,
  compareWithPrevious,
  splitEnvironmentRed: splitByRules,
  formatList,
  acquireRunLock,
  createSnapshot,
  pruneReports,
  readPrevious,
} = require('./lib/nightlySnapshot')
const board = require('./lib/nightlyE2eBoard')

const CHECK_NAME = 'nightly-e2e'
const MAIN_ROOT = path.resolve(__dirname, '..')
const WORKTREE_PATH = path.join(path.dirname(MAIN_ROOT), 'worktrees', 'nightly-e2e')
const REPORT_DIR = path.join(MAIN_ROOT, '.codex-temp', 'nightly-e2e')
const LATEST_FILE = 'latest.json'
const DEFAULT_REF = 'origin/main'
const DEFAULT_SUITE = 'regression'
const SUITES = Object.freeze(['smoke', 'regression', 'full'])
const DEFAULT_WEB_PORT = 8085
const REPORTS_TO_KEEP = 30
const API_PROBE_PATH = '/api/travels/?perPage=1'
// Одна полная страница каталога: у копии прод-базы путешествий сотни, у пустого стенда — единицы.
const MIN_CATALOG_TRAVELS = 20
const PLANNER_WARNING_TAG = '[granular-chunks]'
// Локальный стенд (AGENTS.md → «Условные контракты»): Django на :8000 с копией прод-базы.
const BACKEND_START_SCRIPT = process.env.NIGHTLY_E2E_BACKEND_START || path.join(os.homedir(), 'Sites', 'metravel', 'run-backend.sh')
const BACKEND_START_TIMEOUT_MS = 6 * 60 * 1000
const BACKEND_POLL_MS = 5000
const LOCK_BUSY_PREFIX = 'another nightly run is active'

const EXIT_RED_SIGNAL = 1
const EXIT_NOT_RUN = 2

/**
 * Красное только из-за стенда: спек читает через e2e-прокси настоящий каталог
 * (копию прод-базы), а API стенда не отвечает или каталог в нём пуст. Если
 * каталог наполнен, запись ничего не прощает — спек обязан быть зелёным.
 */
const CATALOG_WHY = `спек ждёт наполненный каталог (копию прод-базы), а API стенда не отвечает или отдаёт меньше ${MIN_CATALOG_TRAVELS} путешествий (цель — \`E2E_API_URL\`, по умолчанию http://127.0.0.1:8000)`
const ENVIRONMENT_ONLY = Object.freeze([
  // `travel-row-1` и `quest-card-*` — карточки настоящего каталога, моков у спека нет.
  Object.freeze({ pattern: /^e2e\/web-scroll-delegation\.spec\.ts$/, needs: 'catalog', why: CATALOG_WHY }),
  // #3870: каталог квестов «на реальных данных, а не на моках».
  Object.freeze({ pattern: /^e2e\/quests-catalog-real-data-cls\.spec\.ts$/, needs: 'catalog', why: CATALOG_WHY }),
  // Ниже — спеки, которым нужны данные копии прод-базы; на стенде с синтетическим
  // каталогом их нет. Замер 2026-12-17 на локальном :8000: 1 путешествие, 0 квестов,
  // пустые категории `getFiltersTravel`, вход E2E_EMAIL отвечает 401.
  // Настоящий вход тестового автора: остальные тесты файла на моках и стенд не прощает.
  Object.freeze({ pattern: /^e2e\/auth-header-login-return\.spec\.ts$/, tests: /› signing in returns to the selected place$/, needs: 'catalog', why: `${CATALOG_WHY}; тест входит под E2E_EMAIL, а такого автора на стенде нет (вход отвечает 401)` }),
  // #3441: каждый тест сначала входит локальным автором через /api/user/login/.
  Object.freeze({ pattern: /^e2e\/profile-next-page-retry-3441\.spec\.ts$/, needs: 'catalog', why: `${CATALOG_WHY}; спек входит локальным автором E2E_EMAIL, а вход на стенде отвечает 401` }),
  // #2094: экраны прохождения ищут в каталоге квест с 10+ точками; бюджеты других экранов на стенд не опираются.
  Object.freeze({ pattern: /^e2e\/mobile-screen-budget\.spec\.ts$/, tests: /› quest-run-[^›]*$/, needs: 'catalog', why: `${CATALOG_WHY}; экраны прохождения ищут квест с 10+ точками, а в каталоге квестов стенда пусто` }),
  // #2124: мок только POST /api/subscribe/, страница квеста — из бэкенда стенда (E2E_QUEST_PATH).
  Object.freeze({ pattern: /^e2e\/quest-email-subscribe\.spec\.ts$/, needs: 'catalog', why: `${CATALOG_WHY}; страница квеста E2E_QUEST_PATH (по умолчанию /quests/1/krakow-dragon) берётся из бэкенда стенда` }),
  // Первый кадр каталога ждёт чекбоксы категорий фильтра из `getFiltersTravel` стенда;
  // тесты счётчиков фасетов и @smoke-контролов того же файла держат словари на моках.
  Object.freeze({ pattern: /^e2e\/belarus-catalog-first-frame\.spec\.ts$/, tests: /› Belarus catalog at [^›]* › keeps its heading in place from the first frame$/, needs: 'catalog', why: `${CATALOG_WHY}; спек ждёт чекбоксы категорий из \`getFiltersTravel\`, а категорий на стенде нет` }),
  // #3856: «ни одного оборванного /api/». На стенде с одной точкой карта после фита по
  // радиусу (zoom 11) делает второй фит под эту точку (zoom 15), и ключ кластеров меняется
  // через ~30 мс после запроса — React Query обрывает его. На копии базы второй фит
  // вьюпорт не двигает (замер 2026-12-17, 4 из 8 холодных загрузок /map на 390).
  Object.freeze({ pattern: /^e2e\/cls-audit\.spec\.ts$/, tests: /› @map-mobile-cls390 [^›]*$/, needs: 'catalog', why: `${CATALOG_WHY}; с одной точкой в радиусе второй фит карты обрывает запрос /api/map/clusters/ первого вьюпорта` }),
  // #2179: прокрутка интро проверяется по приходу второго ряда каталога `travel-row-1`.
  Object.freeze({ pattern: /^e2e\/travelsby-intro-scroll-survives-results\.spec\.ts$/, needs: 'catalog', why: `${CATALOG_WHY}; спек ждёт второй ряд каталога \`travel-row-1\`` }),
  // Медиа квеста — только с прод-бакета: «Real data only: no route/media mocks», спек
  // принимает перенос байтов обложки на проверенной прод-сборке. Бакет локального стенда
  // (metravellocal) хранит лишь локальные загрузки: обложка квеста 96 отвечает 404, на проде
  // тот же адрес — 200 image/webp (замер 2026-12-20). Юнит-тесты файла стенд не прощает.
  Object.freeze({ pattern: /^e2e\/quest-detail-media-loading\.spec\.ts$/, tests: /› quest detail media [^›]* › [^›]*@perf$/, needs: 'prodMedia', why: 'спек меряет перенос настоящих медиа квеста, а бакет локального стенда их не хранит (обложки отвечают 404); приёмка спека — на проверенной прод-сборке' }),
])

const defaultWorkers = () => Math.max(2, Math.min(4, Math.floor(os.cpus().length / 2)))

const parseArgs = (argv) => {
  const out = { ref: DEFAULT_REF, fetch: true, suite: DEFAULT_SUITE, workers: defaultWorkers(), keepWorktree: false, dryRun: false, board: false, skipTested: false }
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (token === '--ref' && argv[i + 1]) { out.ref = String(argv[i + 1]).trim(); i += 1; continue }
    if (token === '--suite' && argv[i + 1]) { out.suite = String(argv[i + 1]).trim(); i += 1; continue }
    if (token === '--workers' && argv[i + 1]) { out.workers = Number(argv[i + 1]); i += 1; continue }
    if (token === '--no-fetch') { out.fetch = false; continue }
    if (token === '--keep-worktree') { out.keepWorktree = true; continue }
    if (token === '--dry-run') { out.dryRun = true; continue }
    if (token === '--board') { out.board = true; continue }
    if (token === '--skip-tested') { out.skipTested = true; continue }
    throw new Error(`unknown argument: ${token}`)
  }
  if (!SUITES.includes(out.suite)) throw new Error(`--suite expects one of ${SUITES.join(', ')}, got: ${out.suite}`)
  if (!Number.isInteger(out.workers) || out.workers < 1) throw new Error('--workers expects a positive integer')
  return out
}

/** Проходы Playwright набора: аргументы выборки и окружение. Проход @perf — всегда один воркер. */
const suitePasses = (suite, workers) => {
  const fast = { name: 'fast', args: ['--grep-invert', '@perf', `--workers=${workers}`], env: {} }
  if (suite === 'smoke') return [{ name: 'smoke', args: [`--workers=${workers}`], env: { E2E_SUITE: 'smoke' } }]
  if (suite === 'full') return [fast, { name: 'perf', args: ['--grep', '@perf', '--workers=1'], env: {} }]
  return [fast]
}

const emptySummary = () => ({ tests: 0, passed: 0, failed: 0, flaky: 0, skipped: 0, specs: [], errors: [] })

/** Сводка JSON-отчёта Playwright: по каждому спеку — упавшие и нестабильные тесты. */
const summarizePlaywrightJson = (json, root, validateTest) => {
  const testDir = json?.config?.rootDir || path.join(root, 'e2e')
  const specs = new Map()
  const summary = emptySummary()
  const visit = (suite, titles, inheritedFile) => {
    // Вложенный describe может не нести `file`: спек принадлежит файлу своего верхнего набора.
    const suiteFile = suite.file || inheritedFile
    for (const spec of suite.specs || []) {
      const file = toPosix(path.relative(root, path.resolve(testDir, spec.file || suiteFile)))
      if (!specs.has(file)) specs.set(file, { file, failedTests: [], flakyTests: [] })
      const entry = specs.get(file)
      for (const test of spec.tests || []) {
        validateTest?.(test)
        const name = [test.projectName, ...titles, spec.title].filter(Boolean).join(' › ')
        summary.tests += 1
        // `flaky` — упал и прошёл при повторе того же теста; красным считается только `unexpected`.
        if (test.status === 'unexpected') { summary.failed += 1; entry.failedTests.push(name) }
        else if (test.status === 'flaky') { summary.flaky += 1; entry.flakyTests.push(name) }
        else if (test.status === 'skipped') summary.skipped += 1
        else summary.passed += 1
      }
    }
    for (const child of suite.suites || []) visit(child, [...titles, child.title], suiteFile)
  }
  // Верхний уровень — файл спека: его заголовок в имя теста не идёт.
  for (const top of json?.suites || []) visit(top, [], top.title || '')
  summary.specs = [...specs.values()].sort((a, b) => a.file.localeCompare(b.file))
  summary.errors = (json?.errors || []).map((error) => String(error?.message || error).split('\n')[0].trim()).filter(Boolean)
  return summary
}

const mergeSummaries = (summaries) => {
  const merged = emptySummary()
  const specs = new Map()
  for (const summary of summaries) {
    for (const key of ['tests', 'passed', 'failed', 'flaky', 'skipped']) merged[key] += summary[key]
    merged.errors.push(...summary.errors)
    for (const spec of summary.specs) {
      if (!specs.has(spec.file)) specs.set(spec.file, { file: spec.file, failedTests: [], flakyTests: [] })
      specs.get(spec.file).failedTests.push(...spec.failedTests)
      specs.get(spec.file).flakyTests.push(...spec.flakyTests)
    }
  }
  merged.specs = [...specs.values()].sort((a, b) => a.file.localeCompare(b.file))
  return merged
}

// #4304: один успешный fast не должен закрыть ночь, если perf прервался.
// До записи latest.json проверяем каждый проход, включая код выхода Playwright.
const summarizePasses = (results, root, distBuilt) => {
  if (!distBuilt) return emptySummary() // отдельный красный сигнал о несобранном dist
  return mergeSummaries(results.map(({ name, status, json }) => {
    const reject = (reason) => { throw new Error(`проход ${name} (exit ${status}): ${reason}`) }
    if (!Array.isArray(json?.suites) || !Array.isArray(json.errors) || !json.stats) reject('нет полного JSON-отчёта')
    if (json.errors.length) reject('ошибки Playwright вне тестов')
    const summary = summarizePlaywrightJson(json, root, (test) => {
      if (!['expected', 'unexpected', 'flaky', 'skipped'].includes(test.status)) reject('неизвестный итог теста')
      if (!Array.isArray(test.results) || test.results.some((r) => r.status === 'interrupted')) reject('тест прерван')
      if (test.status !== 'skipped' && !test.results.some((r) => ['passed', 'failed', 'timedOut'].includes(r.status))) {
        reject('нет завершённой попытки')
      }
    })
    if (summary.tests === summary.skipped) reject('нет выполненных тестов')
    const counts = { expected: summary.passed, unexpected: summary.failed, flaky: summary.flaky, skipped: summary.skipped }
    if (Object.entries(counts).some(([key, count]) => json.stats[key] !== count)) reject('счётчики JSON расходятся')
    if (status !== (summary.failed ? 1 : 0)) reject('код выхода не соответствует отчёту')
    return summary
  }))
}

const ANSI_PATTERN = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g')

/** Предупреждения планировщика чанков из журнала прогона; пути снимка приводятся к путям репозитория. */
const extractPlannerWarnings = (log, root = '') => {
  const prefix = root ? `${toPosix(root).replace(/\/+$/, '')}/` : ''
  const warnings = String(log || '')
    .split('\n')
    .map((line) => line.replace(ANSI_PATTERN, ''))
    .filter((line) => line.includes(PLANNER_WARNING_TAG))
    .map((line) => line.slice(line.indexOf(PLANNER_WARNING_TAG)).trim())
    .map((line) => (prefix ? line.split(prefix).join('') : line))
  return [...new Set(warnings)].sort()
}

const compareWarnings = (warnings, previous) => {
  const before = Array.isArray(previous?.plannerWarnings) ? previous.plannerWarnings : null
  return before ? warnings.filter((warning) => !before.includes(warning)) : [...warnings]
}

/**
 * Строка планировщика прогона. Без сборки журнал экспорта неполон: как и список
 * красных, база для следующего прогона — прошлый отчёт, иначе после дня с
 * несобранной сборкой все известные предупреждения снова вышли бы «новыми».
 */
const plannerSignal = ({ distBuilt, warnings, previous }) => {
  if (distBuilt) return { plannerWarnings: warnings, newPlannerWarnings: compareWarnings(warnings, previous) }
  return { plannerWarnings: Array.isArray(previous?.plannerWarnings) ? previous.plannerWarnings : warnings, newPlannerWarnings: [] }
}

/**
 * Отчёты и `latest.json` у каждого набора свои: ручной прогон `smoke` или `full`
 * не должен подменять базу сравнения регулярного `regression`.
 */
const reportDirFor = (suite) => (suite === DEFAULT_SUITE ? REPORT_DIR : path.join(REPORT_DIR, suite))

const exitCodeFor = ({ distBuilt, diff, newWarnings, plannerWarnings = [] }) => {
  // #4258: a repeated byte breach is still a failure, even when the diff is empty.
  const overBudget = plannerWarnings.some((line) => line.startsWith(`${PLANNER_WARNING_TAG} eager byte ceilings still exceeded`))
  return !distBuilt || diff.newRed.length > 0 || newWarnings.length > 0 || overBudget ? EXIT_RED_SIGNAL : 0
}

const formatReport = (report) => {
  const previous = report.previousSha
    ? ` (прошлый прогон ${report.previousDate} @ ${report.previousSha.slice(0, 9)}: ${report.previousRedCount})`
    : ' (прошлого прогона нет — все красные считаются новыми)'
  const lines = [
    `Ночной e2e на ${report.ref}: ${report.sha}`,
    `Дата: ${report.date} (старт ${report.startedAt}, прогон ${report.durationSeconds} с, набор ${report.suite}, воркеры ${report.workers})`,
    `Сборка e2e-dist: ${report.distBuilt ? 'собрана' : `НЕ СОБРАНА — ${report.buildError || 'причина в журнале'}`}`,
    `API стенда ${report.apiUrl}: ${report.apiAnswers ? `отвечает, путешествий в каталоге ${report.catalogTravels}` : 'НЕ отвечает'}${report.catalogReady ? '' : ` — каталог не наполнен (нужно ≥ ${MIN_CATALOG_TRAVELS}), спеки на живых данных идут строкой «только стенд»`}`,
    `Тестов: ${report.tests} (прошло ${report.passed}, упало ${report.failed}, нестабильных ${report.flakyTests}, пропущено ${report.skipped})`,
    `Красных спеков: ${report.redCount}${report.distBuilt ? previous : ' (сборки нет — список перенесён из прошлого отчёта)'}`,
    '',
    ...formatList('НОВЫЕ красные', report.newRed),
    ...formatList('Починенные с прошлого прогона', report.fixed),
    ...formatList('Красные по-прежнему', report.stillRed),
    ...formatList('Нестабильные (упали и прошли при повторе теста)', report.flaky),
    ...formatList('Красные только из-за стенда (в счёт не идут)', report.environmentRed.map((item) => `${item.file} — ${item.why}`)),
    '',
    ...formatList(`Предупреждения планировщика чанков (новых ${report.newPlannerWarnings.length})`, report.plannerWarnings),
    '',
    'Подробности красных:',
  ]
  for (const item of report.red) {
    lines.push(`- ${item.file}`)
    for (const name of item.failedTests.slice(0, 20)) lines.push(`    ✕ ${name}`)
    if (item.failedTests.length > 20) lines.push(`    … и ещё ${item.failedTests.length - 20}`)
  }
  if (!report.red.length) lines.push('  (нет)')
  lines.push('', ...report.notes.map((note) => `Заметка: ${note}`))
  return `${lines.join('\n').replace(/\n+$/, '')}\n`
}

const snapshot = createSnapshot({ mainRoot: MAIN_ROOT, worktreePath: WORKTREE_PATH })

/** Env-файлы e2e (`.env.e2e` и остальные из `worktree:bootstrap`) в git не лежат: в снимок их переносит bootstrap. */
const prepareEnvFiles = (notes) => {
  const bootstrap = run(process.execPath, ['scripts/worktree-bootstrap.js'], { cwd: WORKTREE_PATH })
  if (bootstrap.status !== 0) notes.push(`worktree:bootstrap в снимке завершился с кодом ${bootstrap.status}: ${(bootstrap.stderr || bootstrap.stdout).trim().split('\n').pop()}`)
}

/** Цель API считает код снимка — тот же, что прочитает `playwright.config.ts`. */
const resolveApiUrl = () => {
  const script = "require('./scripts/e2e-env-files').applyE2EEnvFiles(process.cwd());process.stdout.write(require('./scripts/e2e-target-safety').resolveE2ETargets(process.env).apiUrl)"
  const resolved = run(process.execPath, ['-e', script], { cwd: WORKTREE_PATH })
  if (resolved.status !== 0 || !resolved.stdout.trim()) throw new Error(`cannot resolve the E2E API target: ${resolved.stderr.trim().split('\n').pop()}`)
  return resolved.stdout.trim()
}

const withoutCredentials = (rawUrl) => {
  try { const url = new URL(rawUrl); url.username = ''; url.password = ''; return url.toString().replace(/\/$/, '') } catch { return rawUrl }
}

/** Ответ пробы каталога: код HTTP последней строкой (`curl -w`), перед ним — тело со счётчиком `count`. */
const parseCatalogProbe = (output) => {
  const text = String(output || '')
  const cut = text.lastIndexOf('\n')
  const answers = text.slice(cut + 1).trim() === '200'
  let travels = 0
  try { travels = Number(JSON.parse(text.slice(0, Math.max(cut, 0))).count) || 0 } catch { travels = 0 }
  return { answers, travels: answers ? travels : 0, ready: answers && travels >= MIN_CATALOG_TRAVELS }
}

const probeCatalog = (apiUrl) => parseCatalogProbe(
  run('curl', ['-s', '-m', '8', '-w', '\n%{http_code}', `${apiUrl.replace(/\/+$/, '')}${API_PROBE_PATH}`]).stdout
)

/** Последний зелёный sha набора: этот прогон, если он зелёный, иначе — из прошлого отчёта. */
const lastGreenShaFor = ({ sha, distBuilt, redCount, previous }) => {
  if (distBuilt && redCount === 0) return sha
  if (previous?.lastGreenSha) return previous.lastGreenSha
  return previous?.distBuilt && previous.redCount === 0 && previous.sha ? previous.sha : ''
}

/** Стенд этой машины: раннер вправе поднять его сам только для локального :8000. */
const isLocalStand = (apiUrl) => {
  try {
    const url = new URL(apiUrl)
    return ['127.0.0.1', 'localhost'].includes(url.hostname) && (url.port || '80') === '8000'
  } catch { return false }
}

const waitFor = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })

const isAlive = (pid) => {
  try { process.kill(pid, 0); return true } catch { return false }
}

/**
 * API стенда на весь прогон. Мёртвый :8000 не красит набор честно (`docs/TESTING.md` →
 * Run budget): спеки на моках проходят, а живые падают «как регрессия вёрстки». Если стенд
 * не отвечает, раннер поднимает `run-backend.sh` своей группой процессов и гасит её после
 * прогона; уже поднятый стенд он не трогает.
 */
const ensureStand = async ({ apiUrl, logFile, notes, startScript = BACKEND_START_SCRIPT, timeoutMs = BACKEND_START_TIMEOUT_MS, pollMs = BACKEND_POLL_MS, probe = probeCatalog }) => {
  const first = probe(apiUrl)
  if (first.answers) return { catalog: first, stop: async () => {} }
  if (!isLocalStand(apiUrl) || !fs.existsSync(startScript)) return { catalog: first, stop: async () => {} }
  const log = fs.openSync(logFile, 'a')
  const child = spawn('bash', [startScript, '127.0.0.1:8000'], { detached: true, stdio: ['ignore', log, log] })
  fs.closeSync(log)
  let exited = false
  child.on('exit', () => { exited = true })
  let stopped = false
  const stop = async () => {
    if (stopped || exited || !child.pid) return
    stopped = true
    try { process.kill(-child.pid, 'SIGTERM') } catch { return }
    for (let i = 0; i < 20 && isAlive(child.pid); i += 1) await waitFor(500)
    if (isAlive(child.pid)) { try { process.kill(-child.pid, 'SIGKILL') } catch { /* уже нет */ } }
  }
  notes.push(`API стенда не отвечал — раннер поднял ${startScript} на время прогона (журнал — ${path.basename(logFile)})`)
  const deadline = Date.now() + timeoutMs
  let catalog = first
  while (Date.now() < deadline && !exited) {
    await waitFor(pollMs)
    catalog = probe(apiUrl)
    if (catalog.answers) return { catalog, stop }
  }
  // Причину фиксируем до остановки: своё же SIGTERM иначе выглядело бы как «скрипт завершился».
  const died = exited
  await stop()
  throw new Error(died
    ? `локальный бэкенд не поднялся: ${path.basename(startScript)} завершился (журнал — ${logFile})`
    : `локальный бэкенд не ответил за ${Math.round(timeoutMs / 1000)} с (журнал — ${logFile})`)
}

const isPortFree = (port) => new Promise((resolve) => {
  const server = net.createServer()
  server.unref()
  server.on('error', () => resolve(false))
  server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)))
})

const findFreePort = async (start) => {
  for (let port = start; port < start + 50; port += 1) {
    if (await isPortFree(port)) return port
  }
  throw new Error(`no free port in ${start}–${start + 49}`)
}

const runPlaywright = ({ pass, port, logFile, outputFile, artifactDir }) => {
  fs.rmSync(outputFile, { force: true })
  const env = { ...process.env, ...pass.env, E2E_WEB_PORT: String(port), PLAYWRIGHT_JSON_OUTPUT_FILE: outputFile }
  // Снимок закрыт `run.lock` этого прогона; lock основного чекаута он наследовать не должен.
  delete env.MT_QUALITY_GATE_LOCK_OWNED
  delete env.MT_QUALITY_GATE_BUSY_EXIT_CODE
  delete env.FORCE_COLOR
  const log = fs.openSync(logFile, 'a')
  try {
    const result = spawnSync(process.execPath, [
      'node_modules/playwright/cli.js', 'test', '--forbid-only', '--retries=1', '--pass-with-no-tests',
      '--reporter=list,json', '--output', artifactDir, ...pass.args,
    ], { cwd: WORKTREE_PATH, env, stdio: ['ignore', log, log] })
    let json = null
    try { json = JSON.parse(fs.readFileSync(outputFile, 'utf8')) } catch { json = null }
    return { name: pass.name, status: result.status, json }
  } finally {
    fs.closeSync(log)
    fs.rmSync(outputFile, { force: true })
  }
}

/** Сборка состоялась, если веб-сервер снимка записал метаданные сборки именно этого коммита. */
const readDistBuilt = (sha) => {
  try {
    const meta = JSON.parse(fs.readFileSync(path.join(WORKTREE_PATH, 'dist', '.e2e-build-meta.json'), 'utf8'))
    return Boolean(meta?.git?.head) && sha.startsWith(String(meta.git.head))
  } catch { return false }
}

const lastBuildError = (logFile) => {
  let log = ''
  try { log = fs.readFileSync(logFile, 'utf8') } catch { return '' }
  const lines = log.split('\n').map((line) => line.replace(ANSI_PATTERN, '').trim()).filter((line) => /\[e2e-webserver\]|Error:|error:/.test(line))
  return lines.length ? lines[lines.length - 1].slice(0, 300) : ''
}

/** Итог ночи на борд (#4239). Сбой борда печатается и не меняет код выхода прогона. */
const publishToBoard = async ({ outcome, report = null, reason = '', reportPath = '' }) => {
  const config = board.readBoardConfig({ mainRoot: MAIN_ROOT })
  if (!config) {
    console.error(`${CHECK_NAME}: борд — нет токена (METRAVEL_TASK_BOARD_API_TOKEN или .secrets/metravel-task-board.env), итог ночи не записан`)
    return
  }
  try {
    const { validateBoardTask } = await import('./lib/boardTaskContract.mjs')
    const result = await board.reportToBoard({
      client: board.createBoardClient(config),
      validate: validateBoardTask,
      outcome,
      report,
      reason,
      reportPath,
      sprintId: Number(process.env.NIGHTLY_E2E_SPRINT) || board.DEFAULT_SPRINT,
    })
    console.log(`${CHECK_NAME}: борд — ${result.action === 'none' ? 'открытой карточки нет, писать нечего' : `${result.action === 'created' ? 'создана' : 'дополнена'} карточка #${result.id}`}`)
  } catch (error) {
    console.error(`${CHECK_NAME}: борд — запись не удалась: ${String(error.message || error)}`)
  }
}

const main = async () => {
  // Здесь, а не при загрузке модуля: тесты разбора результата импортируют файл под любым Node.
  require('./ensure-node-version').assertSupportedNode()
  let args
  try {
    args = parseArgs(process.argv.slice(2))
  } catch (error) {
    console.error(`${CHECK_NAME}: ${error.message}`)
    process.exit(EXIT_NOT_RUN)
  }
  if (args.dryRun) {
    console.log(`${CHECK_NAME}: dry-run — снимок ${args.ref} в ${WORKTREE_PATH}, node_modules копией, env-файлы e2e, сборка e2e-dist и набор ${args.suite} (воркеры ${args.workers}), отчёт в ${path.relative(MAIN_ROOT, reportDirFor(args.suite))}/<дата>-<sha>.txt и ${LATEST_FILE}; код ${EXIT_RED_SIGNAL} при сбое сборки, новых красных спеках, новых предупреждениях планировщика или повторном превышении лимита байтов.${args.skipTested ? ' Sha с готовым отчётом набора пропускается.' : ''}${args.board ? ' Итог ночи — на борд, карточка [FE-E2E-NIGHTLY].' : ''}`)
    return
  }

  let releaseLock = null
  let stopStand = async () => {}
  let resultDir = ''
  let exitCode = EXIT_NOT_RUN
  const notes = []
  const startedAt = new Date()
  try {
    releaseLock = acquireRunLock(REPORT_DIR)
    const reportDir = reportDirFor(args.suite)
    fs.mkdirSync(reportDir, { recursive: true })
    if (args.fetch && snapshot.git(['fetch', '--quiet', 'origin']).status !== 0) notes.push('git fetch origin не удался — снимок по уже полученному состоянию')
    const target = snapshot.git(['rev-parse', '--verify', '--quiet', `${args.ref}^{commit}`]).stdout.trim()
    const tested = readPrevious(reportDir, LATEST_FILE)
    if (args.skipTested && target && tested?.sha === target) {
      console.log(`${CHECK_NAME}: ${target.slice(0, 9)} уже прогнан набором ${args.suite} (${tested.date}) — пропуск`)
      exitCode = 0
      return
    }
    const sha = snapshot.add({ ref: args.ref, fetch: false, notes })
    prepareEnvFiles(notes)
    const apiUrl = resolveApiUrl()
    const stem = `${localDate(startedAt)}-${sha.slice(0, 9)}`
    const stand = await ensureStand({ apiUrl, logFile: path.join(reportDir, `${stem}.backend.log`), notes })
    stopStand = stand.stop
    const { catalog } = stand
    if (args.board && !catalog.ready) {
      // Для борда пустой стенд — не «красные спеки», а несостоявшийся прогон: иначе карточка соберёт ложные регрессии.
      throw new Error(`стенд не готов: API ${withoutCredentials(apiUrl)} ${catalog.answers ? `отдаёт ${catalog.travels} путешествий (нужно ≥ ${MIN_CATALOG_TRAVELS}, копия прод-базы)` : 'не отвечает'}`)
    }
    const port = await findFreePort(Number(process.env.E2E_WEB_PORT) || DEFAULT_WEB_PORT)

    const logFile = path.join(reportDir, `${stem}.e2e.log`)
    fs.rmSync(logFile, { force: true })
    // Не под основным чекаутом: его путь в аргументах сделал бы прогон «чужим
    // quality-процессом» для сессий основного чекаута (`commandReferencesCheckout`).
    resultDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nightly-e2e-'))
    const root = fs.realpathSync(WORKTREE_PATH)
    const runStarted = Date.now()
    const results = suitePasses(args.suite, args.workers).map((pass) =>
      runPlaywright({ pass, port, logFile, outputFile: path.join(resultDir, `${pass.name}.json`), artifactDir: path.join(resultDir, `artifacts-${pass.name}`) }))
    const distBuilt = readDistBuilt(sha)
    const summary = summarizePasses(results, root, distBuilt)

    const previous = readPrevious(reportDir, LATEST_FILE)
    const red = summary.specs.filter((spec) => spec.failedTests.length > 0)
    // Прод-медиа есть только у стенда вне локальной копии базы (её бакет — локальные загрузки).
    const split = splitByRules(red, ENVIRONMENT_ONLY, { catalog: catalog.ready, prodMedia: !isLocalStand(apiUrl) })
    // Без сборки спеки не шли: прежний список красных остаётся базой для следующего прогона.
    const redFiles = distBuilt ? split.real.map((item) => item.file) : (previous?.redFiles || [])
    const diff = distBuilt ? compareWithPrevious(redFiles, previous) : { baseline: false, newRed: [], fixed: [], stillRed: redFiles }
    const { plannerWarnings, newPlannerWarnings } = plannerSignal({
      distBuilt,
      warnings: extractPlannerWarnings(fs.readFileSync(logFile, 'utf8'), root),
      previous,
    })
    const report = {
      contractVersion: 1,
      check: CHECK_NAME,
      ref: args.ref,
      sha,
      date: localDate(startedAt),
      startedAt: startedAt.toISOString(),
      durationSeconds: Math.round((Date.now() - runStarted) / 1000),
      suite: args.suite,
      workers: args.workers,
      distBuilt,
      buildError: distBuilt ? '' : lastBuildError(logFile),
      apiUrl: withoutCredentials(apiUrl),
      apiAnswers: catalog.answers,
      catalogTravels: catalog.travels,
      catalogReady: catalog.ready,
      tests: summary.tests,
      passed: summary.passed,
      failed: summary.failed,
      flakyTests: summary.flaky,
      skipped: summary.skipped,
      redCount: redFiles.length,
      redFiles,
      lastGreenSha: lastGreenShaFor({ sha, distBuilt, redCount: redFiles.length, previous }),
      red: distBuilt ? split.real : [],
      newRed: diff.newRed,
      fixed: diff.fixed,
      stillRed: diff.stillRed,
      flaky: summary.specs.filter((spec) => spec.flakyTests.length > 0 && spec.failedTests.length === 0).map((spec) => spec.file),
      environmentRed: split.environment,
      plannerWarnings,
      newPlannerWarnings,
      previousSha: previous?.sha || '',
      previousDate: previous?.date || '',
      previousRedCount: Array.isArray(previous?.redFiles) ? previous.redFiles.length : 0,
      notes,
    }
    fs.writeFileSync(path.join(reportDir, `${stem}.txt`), formatReport(report))
    fs.writeFileSync(path.join(reportDir, LATEST_FILE), `${JSON.stringify(report, null, 2)}\n`)
    pruneReports(reportDir, ['.txt', '.e2e.log', '.backend.log'], REPORTS_TO_KEEP)

    exitCode = exitCodeFor({ distBuilt, diff, newWarnings: newPlannerWarnings, plannerWarnings })
    console.log(`${CHECK_NAME}: ${sha.slice(0, 9)} — сборка ${distBuilt ? 'есть' : 'НЕ СОБРАНА'}, тестов ${report.tests}, красных спеков ${report.redCount} (новых ${diff.newRed.length}, починено ${diff.fixed.length}), нестабильных ${report.flaky.length}, только стенд ${split.environment.length}, предупреждений планировщика ${plannerWarnings.length} (новых ${newPlannerWarnings.length}); ${report.durationSeconds} с`)
    if (!distBuilt) console.log(`${CHECK_NAME}: e2e-сборка НЕ СОБРАНА — ${report.buildError || 'причина в журнале'}`)
    for (const file of diff.newRed) console.log(`${CHECK_NAME}: НОВЫЙ красный — ${file}`)
    for (const warning of newPlannerWarnings) console.log(`${CHECK_NAME}: НОВОЕ предупреждение планировщика — ${warning}`)
    const reportPath = path.relative(MAIN_ROOT, path.join(reportDir, `${stem}.txt`))
    console.log(`${CHECK_NAME}: отчёт — ${reportPath}`)
    await stopStand()
    if (args.board) await publishToBoard({ outcome: board.outcomeOf(report), report, reportPath })
  } catch (error) {
    const reason = String(error.message || error)
    console.error(`${CHECK_NAME}: прогон не состоялся: ${reason}`)
    exitCode = EXIT_NOT_RUN
    await stopStand()
    // Занятый lock — это уже идущий прогон, а не пропавшая ночь: карточку он не трогает.
    if (args.board && !reason.startsWith(LOCK_BUSY_PREFIX)) await publishToBoard({ outcome: 'not-run', reason: reason.split('\n')[0].slice(0, 160) })
  } finally {
    await stopStand()
    if (resultDir) fs.rmSync(resultDir, { recursive: true, force: true })
    // Без своего lock снимок принадлежит идущему прогону: удалить его — сорвать чужую ночь.
    if (releaseLock && !args.keepWorktree) {
      try { snapshot.remove() } catch (error) { console.error(`${CHECK_NAME}: снимок не убран: ${error.message}`) }
    }
    if (releaseLock) releaseLock()
  }
  process.exitCode = exitCode
}

if (require.main === module) {
  // Явный выход: открытые сокеты борда или журнал стенда не должны держать процесс launchd.
  main().then(() => process.exit(process.exitCode ?? 0))
}

module.exports = {
  CHECK_NAME,
  WORKTREE_PATH,
  REPORT_DIR,
  ENVIRONMENT_ONLY,
  EXIT_RED_SIGNAL,
  EXIT_NOT_RUN,
  SUITES,
  MIN_CATALOG_TRAVELS,
  parseArgs,
  parseCatalogProbe,
  lastGreenShaFor,
  isLocalStand,
  ensureStand,
  suitePasses,
  summarizePlaywrightJson,
  summarizePasses,
  mergeSummaries,
  extractPlannerWarnings,
  compareWarnings,
  plannerSignal,
  reportDirFor,
  exitCodeFor,
  formatReport,
}
