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
 * Коды выхода: 0 — новых сигналов нет; 1 — e2e-сборка не собралась, есть новые
 * красные спеки или новые предупреждения планировщика относительно прошлого отчёта
 * (без прошлого отчёта новым считается всё); 2 — прогон не состоялся (снимок,
 * зависимости, Playwright не отдал результат) — прошлый отчёт не трогается.
 */

const fs = require('fs')
const net = require('net')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')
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
])

const defaultWorkers = () => Math.max(2, Math.min(4, Math.floor(os.cpus().length / 2)))

const parseArgs = (argv) => {
  const out = { ref: DEFAULT_REF, fetch: true, suite: DEFAULT_SUITE, workers: defaultWorkers(), keepWorktree: false, dryRun: false }
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (token === '--ref' && argv[i + 1]) { out.ref = String(argv[i + 1]).trim(); i += 1; continue }
    if (token === '--suite' && argv[i + 1]) { out.suite = String(argv[i + 1]).trim(); i += 1; continue }
    if (token === '--workers' && argv[i + 1]) { out.workers = Number(argv[i + 1]); i += 1; continue }
    if (token === '--no-fetch') { out.fetch = false; continue }
    if (token === '--keep-worktree') { out.keepWorktree = true; continue }
    if (token === '--dry-run') { out.dryRun = true; continue }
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
const summarizePlaywrightJson = (json, root) => {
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

const exitCodeFor = ({ distBuilt, diff, newWarnings }) => (
  !distBuilt || diff.newRed.length > 0 || newWarnings.length > 0 ? EXIT_RED_SIGNAL : 0
)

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
    return { status: result.status ?? 1, json }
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
    console.log(`${CHECK_NAME}: dry-run — снимок ${args.ref} в ${WORKTREE_PATH}, node_modules копией, env-файлы e2e, сборка e2e-dist и набор ${args.suite} (воркеры ${args.workers}), отчёт в ${path.relative(MAIN_ROOT, reportDirFor(args.suite))}/<дата>-<sha>.txt и ${LATEST_FILE}; код ${EXIT_RED_SIGNAL} при несобранной сборке, новых красных спеках или новых предупреждениях планировщика.`)
    return
  }

  let releaseLock = () => {}
  let resultDir = ''
  let exitCode = EXIT_NOT_RUN
  const notes = []
  const startedAt = new Date()
  try {
    releaseLock = acquireRunLock(REPORT_DIR)
    const sha = snapshot.add({ ref: args.ref, fetch: args.fetch, notes })
    prepareEnvFiles(notes)
    const apiUrl = resolveApiUrl()
    const catalog = probeCatalog(apiUrl)
    const port = await findFreePort(Number(process.env.E2E_WEB_PORT) || DEFAULT_WEB_PORT)

    const reportDir = reportDirFor(args.suite)
    fs.mkdirSync(reportDir, { recursive: true })
    const stem = `${localDate(startedAt)}-${sha.slice(0, 9)}`
    const logFile = path.join(reportDir, `${stem}.e2e.log`)
    fs.rmSync(logFile, { force: true })
    // Не под основным чекаутом: его путь в аргументах сделал бы прогон «чужим
    // quality-процессом» для сессий основного чекаута (`commandReferencesCheckout`).
    resultDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nightly-e2e-'))
    const root = fs.realpathSync(WORKTREE_PATH)
    const runStarted = Date.now()
    const summaries = []
    for (const pass of suitePasses(args.suite, args.workers)) {
      const result = runPlaywright({ pass, port, logFile, outputFile: path.join(resultDir, `${pass.name}.json`), artifactDir: path.join(resultDir, `artifacts-${pass.name}`) })
      if (result.json) summaries.push(summarizePlaywrightJson(result.json, root))
      else notes.push(`проход ${pass.name}: Playwright не отдал JSON-отчёт (exit ${result.status})`)
    }
    const summary = mergeSummaries(summaries)
    const distBuilt = readDistBuilt(sha)
    if (distBuilt && summary.tests === 0) {
      throw new Error(`сборка есть, но ни один тест не запустился${summary.errors.length ? ` (${summary.errors[0]})` : ''}; вывод — ${path.relative(MAIN_ROOT, logFile)}`)
    }

    const previous = readPrevious(reportDir, LATEST_FILE)
    const red = summary.specs.filter((spec) => spec.failedTests.length > 0)
    const split = splitByRules(red, ENVIRONMENT_ONLY, { catalog: catalog.ready })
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
    pruneReports(reportDir, ['.txt', '.e2e.log'], REPORTS_TO_KEEP)

    exitCode = exitCodeFor({ distBuilt, diff, newWarnings: newPlannerWarnings })
    console.log(`${CHECK_NAME}: ${sha.slice(0, 9)} — сборка ${distBuilt ? 'есть' : 'НЕ СОБРАНА'}, тестов ${report.tests}, красных спеков ${report.redCount} (новых ${diff.newRed.length}, починено ${diff.fixed.length}), нестабильных ${report.flaky.length}, только стенд ${split.environment.length}, предупреждений планировщика ${plannerWarnings.length} (новых ${newPlannerWarnings.length}); ${report.durationSeconds} с`)
    if (!distBuilt) console.log(`${CHECK_NAME}: e2e-сборка НЕ СОБРАНА — ${report.buildError || 'причина в журнале'}`)
    for (const file of diff.newRed) console.log(`${CHECK_NAME}: НОВЫЙ красный — ${file}`)
    for (const warning of newPlannerWarnings) console.log(`${CHECK_NAME}: НОВОЕ предупреждение планировщика — ${warning}`)
    console.log(`${CHECK_NAME}: отчёт — ${path.relative(MAIN_ROOT, path.join(reportDir, `${stem}.txt`))}`)
  } catch (error) {
    console.error(`${CHECK_NAME}: прогон не состоялся: ${String(error.message || error)}`)
    exitCode = EXIT_NOT_RUN
  } finally {
    if (resultDir) fs.rmSync(resultDir, { recursive: true, force: true })
    if (!args.keepWorktree) {
      try { snapshot.remove() } catch (error) { console.error(`${CHECK_NAME}: снимок не убран: ${error.message}`) }
    }
    releaseLock()
  }
  process.exit(exitCode)
}

if (require.main === module) {
  main()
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
  suitePasses,
  summarizePlaywrightJson,
  mergeSummaries,
  extractPlannerWarnings,
  compareWarnings,
  plannerSignal,
  reportDirFor,
  exitCodeFor,
  formatReport,
}
