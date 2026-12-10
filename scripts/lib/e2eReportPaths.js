// Пути JSON-отчётов Playwright (#3852). Каждый проход и шард раннера пишет свой файл,
// иначе следующий запуск затирает отчёт предыдущего. Единственный источник имён:
// им пользуются scripts/e2e-run.js, playwright.config.ts и контрактный тест артефактов CI.
const E2E_JSON_REPORT_ENV = 'E2E_JSON_REPORT_FILE'
const E2E_REPORT_DIR = 'test-results'
const DEFAULT_E2E_JSON_REPORT = `${E2E_REPORT_DIR}/e2e-results.json`

function getFastReportPath(shardIndex, shardCount) {
  return shardCount > 1
    ? `${E2E_REPORT_DIR}/e2e-results-fast-shard-${shardIndex}-of-${shardCount}.json`
    : `${E2E_REPORT_DIR}/e2e-results-fast.json`
}

function getPerfReportPath() {
  return `${E2E_REPORT_DIR}/e2e-results-perf.json`
}

// Все имена, которые способен выпустить раннер при заданном числе шардов.
function listRunnerReportPaths(shardCount = 1) {
  const count = Math.max(1, Math.floor(shardCount))
  const fast = []
  for (let index = 1; index <= count; index += 1) fast.push(getFastReportPath(index, count))
  return [...fast, getPerfReportPath()]
}

function resolveJsonReportPath(env = process.env) {
  const value = String(env[E2E_JSON_REPORT_ENV] || '').trim()
  return value || DEFAULT_E2E_JSON_REPORT
}

module.exports = {
  DEFAULT_E2E_JSON_REPORT,
  E2E_JSON_REPORT_ENV,
  getFastReportPath,
  getPerfReportPath,
  listRunnerReportPaths,
  resolveJsonReportPath,
}
