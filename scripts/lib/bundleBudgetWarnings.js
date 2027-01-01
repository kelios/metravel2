'use strict'

// Only the size and count checks in the producer emit these records. A
// structural violation can also have numeric fields (e.g. forbidden code).
const sizeLabel = /^(?:.+ \((?:raw|gzip|brotli|brotli bytes)\)|EAGER \(brotli(?: bytes)?, .+\))$/
const countLabel = /^(?:ALL \(files\)|EAGER \(requests(?:, .+)?\)|EAGER payload routes \(.+\))$/
const growthUnit = key => key === 'all.files' ? 'count' : 'bytes'

// `search/index.html` и `search.html` — одна и та же страница; ключ маршрута
// должен быть один, иначе бюджет пришлось бы дублировать.
function toRouteKey(relativePath) {
  // Static Expo exports also wrote route-group aliases; server output keeps
  // only the public path. A pin for either spelling still guards that path.
  return relativePath.split('/').filter((part) => !/^\([^/]+\)$/.test(part)).join('/').replace(/\/index\.html$/, '.html')
}

function matchesMeasurement(row, data) {
  const { label, actual, limit } = row
  const eager = data.eager
  if (label === 'ALL (files)') return actual === data.all.files
  const payload = /^EAGER payload routes \((.+)\)$/.exec(label)
  if (payload) return actual === eager.payload_routes[payload[1]]?.routes
  if (label === `EAGER (requests, worst HTML ${eager.requests_route})`) return actual === eager.requests
  const request = /^EAGER \(requests, (.+)\)$/.exec(label)
  if (request) {
    const route = eager.requests_by_route[request[1]]
    return actual === route?.requests && limit === route.limit
  }
  const route = /^EAGER \(brotli(?: bytes)?, (.+)\)$/.exec(label)
  if (route) {
    let max = -1
    for (const [file, sizes] of Object.entries(eager.bytes_by_document || {})) {
      if (toRouteKey(file) === route[1]) max = Math.max(max, sizes.brotli)
    }
    return actual === max
  }
  const size = /^(.+) \((raw|gzip|brotli|brotli bytes)\)$/.exec(label)
  if (!size) return false
  const [, name, metric] = size
  if (name === 'ALL' || name === 'TOTAL') return data[name.toLowerCase()][metric] === actual
  // Local chunk-only diagnostics compare normalized sizes, while the
  // archived eager row includes loader metadata. HTML uses delivered bytes.
  if (name === 'EAGER') return eager.source === 'configured_chunks' || eager[metric] === actual
  const chunk = data.named[name]
  if (!chunk) return false
  if (metric === 'brotli bytes') {
    return Object.keys(chunk.files).reduce((n, file) => n + data.files[file]?.brotli, 0) === actual
  }
  return chunk[metric] === actual
}

function validateWarnings(report) {
  if (report.warnings === undefined) return
  const invalid = () => { throw new Error('Invalid bundle budget report: budget warnings') }
  if (!Array.isArray(report.warnings)) invalid()
  const labels = new Set()
  for (const row of report.warnings) {
    if (!row || typeof row.label !== 'string' || labels.has(row.label) ||
        !Number.isSafeInteger(row.limit) || row.limit < 0 ||
        !Number.isSafeInteger(row.actual) || row.actual <= row.limit) invalid()
    labels.add(row.label)
    if (!row.label.startsWith('GROWTH ') && report.measurement_status === 'complete' &&
        !matchesMeasurement(row, report.measurements)) invalid()
    if (row.label.startsWith('GROWTH ')) {
      const key = row.label.slice(7)
      const metric = report.growth?.metrics?.[key]
      if (!metric || row.unit !== growthUnit(key) || row.actual !== metric.actual || row.limit !== metric.limit) invalid()
    } else if (row.unit === 'bytes') {
      if (!sizeLabel.test(row.label) || !['exact_bytes','rounded_kib_0.1'].includes(row.policy)) invalid()
      if (row.policy === 'rounded_kib_0.1' &&
          roundedByteLimit(row.checked_limit_kib) !== row.limit) invalid()
    } else if (row.unit !== 'count' || !countLabel.test(row.label)) invalid()
  }
  for (const [key, metric] of Object.entries(report.growth?.metrics || {})) {
    if ((metric.remaining < 0) !== labels.has('GROWTH ' + key)) invalid()
  }
}

// check() compares rounded 0.1 KiB. This is its largest passing integer byte count.
function roundedByteLimit(limitKB) {
  return Math.ceil((Math.round(limitKB * 10) + 0.5) * 102.4) - 1
}

function requestOverageRecorded(report, key, actual, limit) {
  const eager = report.measurements.eager
  return report.warnings?.some(row => row.unit === 'count' && row.limit === limit && (
    (row.label === `EAGER (requests, ${key})` && row.actual === actual) ||
    (row.label === `EAGER (requests, worst HTML ${eager.requests_route})` &&
      row.actual === eager.requests && row.actual >= actual)
  )) === true
}

function printBudgetIssues(breaches, warnings) {
  if (!breaches.length && !warnings.length) console.log('✓ all budgeted chunks within limits')
  for (const row of warnings) {
    const unit = row.unit === 'bytes' ? ' B' : ''
    console.log(`⚠️ budget warning — ${row.label}: ${row.actual}${unit} > ${row.limit}${unit} (budget ${row.limit}${unit})`)
  }
  if (breaches.length) {
    console.log(`✗ ${breaches.length} budget breach(es):`)
    for (const row of breaches) console.log('  - ' + row.label)
  }
}

module.exports = { toRouteKey, validateWarnings, roundedByteLimit, requestOverageRecorded, printBudgetIssues }
