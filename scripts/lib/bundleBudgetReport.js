'use strict'

const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { execFileSync } = require('child_process')
const { resolveLockRoot } = require('../build-lock')

const MAX_REPORT_BYTES = 8 * 1024 * 1024
const MAX_REPORTS = 20
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000
const REPORT_NAME = /^bundle-budget-v1-[0-9a-f]{40}-\d{8}T\d{9}Z-[0-9a-f]{16}\.json$/
// The initial stable wrapper and independently reviewed v1/v2/v3/v4
// migration receipts and reviewed actual b65 publication-loss proof verify
// their exact original loose reports on later canonical releases. Preserve
// these ten descriptors, not every report from
// the same source. The archived copies and publication graphs are still
// independently verified; retention never authorizes or recreates evidence.
// Never admit a prefix-wide, user-configurable, or merely same-source pin.
const HISTORICAL_REPORT_PINS = Object.freeze([Object.freeze({
  name: 'bundle-budget-v1-bad917cc298ceb1019b3a5be75e549b8497bbc2a-20261223T004614894Z-e37f01b6222eb8ca.json',
  sha256: '51677db1dffe8f103d2b019f152cb1c8bc67013a3aadf7a7020c6e403cbc98b2',
}), Object.freeze({
  name: 'bundle-budget-v1-23ec61d75bb0786ac5310b9da145547f516ed795-20261223T195500228Z-dcfe284599446e8a.json',
  sha256: 'bf0e0da1765247f08f4e66bfe4ff7db2500c80e747018e1530598ff1a554615f',
}), Object.freeze({
  name: 'bundle-budget-v1-23ec61d75bb0786ac5310b9da145547f516ed795-20261223T195548946Z-ea9290b65329412e.json',
  sha256: 'fc7f13b630d2b0a47e51e307cc0f8f1222055ce527cb620422c1c0d3fc2cc8ba',
}), // 7483efad7 reviewed-performance-budget-renewal-v2
Object.freeze({
  name: 'bundle-budget-v1-65bd71c37ef27a12ac70721d1a7cc3e18f6967b7-20261223T211234180Z-398f2b4b4fae15d0.json',
  sha256: '7848f7190c49a950ce8ec3464104a08aacaf433883bccb9700a69261c69aa679',
}),
Object.freeze({
  name: 'bundle-budget-v1-65bd71c37ef27a12ac70721d1a7cc3e18f6967b7-20261223T211353343Z-5f31724fc521b01b.json',
  sha256: '6dde7adb18ccf89e5bec20d2adbc9bbfe09d10cca0fa79bc16aa7dae6792fbce',
}), // d8a76feda reviewed-performance-budget-standing-v3
Object.freeze({
  name: 'bundle-budget-v1-6d665d4e3f52a8d2d71c1a1ba6167da59ff1e202-20261224T215914874Z-74d279bd5a52787f.json',
  sha256: '5e98af3b42c0e3d5dd396d464cf20b2c07cb8e5fb2bfc6ce20af231cdc59be2b',
}),
Object.freeze({
  name: 'bundle-budget-v1-6d665d4e3f52a8d2d71c1a1ba6167da59ff1e202-20261224T220028186Z-5aa136f694e34516.json',
  sha256: '4e0ca55134812935530cce20e2fc68d9cb42f5b69760a1b550e46bc672895067',
}), // 931134c4b reviewed-performance-budget-carry-v4
Object.freeze({
  name: 'bundle-budget-v1-bf2a629dc94bd49bde9b23cef9ef826d215d667b-20261224T235845171Z-a03d41de9189065b.json',
  sha256: '474f664b408c4d4ee966bcda6e915297bdbd84951c420b8b5c4f454325c4a9a9',
}),
Object.freeze({
  name: 'bundle-budget-v1-bf2a629dc94bd49bde9b23cef9ef826d215d667b-20261225T000151859Z-7f7d48e0f2549d95.json',
  sha256: '3c34a280b4c9d69e4df63b1213fd4c8ae9c7e05506e2807b5baf62032e095975',
}), // reviewedNumericPublishedLoss.ACTUAL: original actual publication report
Object.freeze({
  name: 'bundle-budget-v1-b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T222839576Z-c819894ec580a62f.json',
  sha256: '9458357786080cd16325f94ae1d6ca694a4d9d8ae92dd5013e7850830ee60d94',
})])
const MAX_HISTORICAL_REPORT_PINS = 10

const hash = (value) => crypto.createHash('sha256').update(value).digest('hex')
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const integer = (value) => Number.isSafeInteger(value) && value >= 0

function fingerprintFile(file, label, errors) {
  try {
    return fs.existsSync(file) ? hash(fs.readFileSync(file)) : null
  } catch {
    errors.push(`${label} fingerprint unavailable`)
    return null
  }
}

function reportIdentity(root, budgetPath) {
  const errors = []
  let sha = null
  let dirty = null
  try {
    const git = (args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    sha = git(['rev-parse', 'HEAD'])
    // Parallel reports must not create index.lock while the release guard checks Git directory metadata.
    dirty = Boolean(git(['--no-optional-locks', 'status', '--porcelain']))
  } catch {
    errors.push('Source identity unavailable')
  }
  const version = (resolvePackageJson) => {
    try { return JSON.parse(fs.readFileSync(resolvePackageJson(), 'utf8')).version } catch { return null }
  }
  const versions = {
    node: process.versions.node,
    expo: version(() => require.resolve('expo/package.json', { paths: [root] })),
    metro: version(() => require.resolve('metro/package.json', { paths: [root] })),
    zlib: process.versions.zlib || null,
    brotli: process.versions.brotli || null,
  }
  const lockfile = { name: 'yarn.lock', fingerprint: fingerprintFile(path.join(root, 'yarn.lock'), 'Lockfile', errors) }
  return {
    schema_version: 1,
    ...(process.env.BUNDLE_BUDGET_RUN_ID ? { build_run_id: process.env.BUNDLE_BUDGET_RUN_ID } : {}),
    sha,
    dirty,
    generated_at: new Date().toISOString(),
    config: { fingerprint: fingerprintFile(budgetPath, 'Configuration', errors) },
    toolchain: { versions, lockfile, fingerprint: hash(JSON.stringify({ versions, lockfile })) },
    measurement_status: 'unavailable',
    measurements: null,
    verdict: 'error',
    breaches: [],
    errors,
  }
}

function validateReport(value) {
  const invalid = (label) => { throw new Error(`Invalid bundle budget report: ${label}`) }
  if (!record(value) || value.schema_version !== 1) invalid('unsupported schema_version')
  if (value.build_run_id !== undefined && (typeof value.build_run_id !== 'string' || !/^[a-f0-9]{32}$/.test(value.build_run_id))) invalid('build_run_id')
  if (value.sha !== null && !/^[0-9a-f]{40}$/.test(value.sha)) invalid('sha')
  if (value.dirty !== null && typeof value.dirty !== 'boolean') invalid('dirty')
  if (typeof value.generated_at !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value.generated_at) || !Number.isFinite(Date.parse(value.generated_at))) invalid('generated_at')
  const fingerprint = (item) => item === null || (typeof item === 'string' && /^[0-9a-f]{64}$/.test(item))
  if (!record(value.config) || !fingerprint(value.config.fingerprint)) invalid('config')
  if (!record(value.toolchain) || !record(value.toolchain.versions) || !record(value.toolchain.lockfile) || !fingerprint(value.toolchain.fingerprint) || !fingerprint(value.toolchain.lockfile.fingerprint)) invalid('toolchain')
  for (const name of ['node', 'expo', 'metro', 'zlib', 'brotli']) {
    if (!(value.toolchain.versions[name] === null || typeof value.toolchain.versions[name] === 'string')) invalid(`toolchain.${name}`)
  }
  if (!['pass', 'fail', 'error'].includes(value.verdict)) invalid('verdict')
  if (!['complete', 'incomplete', 'unavailable'].includes(value.measurement_status)) invalid('measurement_status')
  if (!Array.isArray(value.errors) || value.errors.some((item) => typeof item !== 'string')) invalid('errors')
  if (!Array.isArray(value.breaches)) invalid('breaches')
  for (const breach of value.breaches) {
    if (!record(breach) || typeof breach.label !== 'string' || !['bytes', 'count', 'unavailable'].includes(breach.unit)) invalid('breach')
    if (!(breach.actual === null || integer(breach.actual)) || !(breach.limit === null || integer(breach.limit))) invalid('breach actual/limit')
    if (breach.unit !== 'unavailable' && (breach.actual === null || breach.limit === null)) invalid('breach measurement')
    if (breach.basis !== undefined && !['html_scripts_with_loader_metadata', 'configured_chunks_without_loader_metadata', 'full_chunk_with_loader_metadata'].includes(breach.basis)) invalid('breach basis')
  }
  if (value.verdict === 'pass' && (value.errors.length || value.breaches.length || value.measurement_status !== 'complete' || value.sha === null || value.dirty === null)) invalid('pass without complete evidence')
  // #5279: additive, separately versioned growth evidence; historical reports
  // have no growth section and remain readable with their original verdicts.
  if (value.growth !== undefined) {
    const growth = value.growth
    if (!record(growth) || growth.schema_version !== 1) invalid('growth schema')
    if (growth.status !== undefined) {
      if (!['local-hard-check', 'unavailable'].includes(growth.status)
          || value.verdict === 'pass') invalid('growth unavailable with pass')
    } else {
      const keys = ['total.raw', 'total.gzip', 'all.raw', 'all.gzip', 'all.files']
      if (!['assistant-off','assistant-on'].includes(growth.variant) || typeof growth.epoch !== 'string'
          || !/^[0-9a-f]{40}$/.test(growth.anchor_sha) || typeof growth.pass !== 'boolean'
          || !integer(growth.expiry_days) || !record(growth.metrics) || Object.keys(growth.metrics).length !== keys.length) invalid('growth identity')
      const migrated = growth.migration_sha256 !== undefined
      if (migrated && (typeof growth.migration_sha256!=='string' || !/^[0-9a-f]{64}$/.test(growth.migration_sha256))) invalid('growth migration identity')
      for (const key of keys) {
        const row = growth.metrics[key]
        if (!record(row) || !['baseline','actual','reserve','granted','limit'].every(field => integer(row[field]))
            || !Number.isSafeInteger(row.delta) || !Number.isSafeInteger(row.remaining)
            || row.delta !== row.actual - row.baseline || (row.carried !== undefined && !integer(row.carried))
            || (migrated ? !integer(row.migration) || row.migration > require('./reviewedPerformanceBudgetMigration').MAXIMUM_EXTRA[key] : row.migration !== undefined)
            || row.limit !== (row.carried === undefined ? row.baseline + row.reserve + row.granted : Math.min(row.baseline + row.reserve + row.granted, row.carried + row.granted)) + (migrated ? row.migration : 0)
            || row.remaining !== row.limit - row.actual || ![null,'70%','90%','exhausted'].includes(row.warning)) invalid(`growth ${key}`)
        const [group, metric] = key.split('.')
        if (row.actual !== value.measurements?.[group]?.[metric]) invalid(`growth ${key} measurement`)
      }
      if (growth.pass !== keys.every(key => growth.metrics[key].remaining >= 0)
          || (value.verdict === 'pass' && !growth.pass && !value.warnings?.length)) invalid('growth verdict')
    }
  }
  if (value.measurements === null) {
    if (value.warnings !== undefined) invalid('warnings without measurements')
    if (value.measurement_status !== 'unavailable' || value.verdict !== 'error') invalid('unavailable measurements')
    return value
  }
  if (value.measurement_status === 'unavailable') invalid('unavailable measurements')
  const sizes = (item, label, nullable = false) => {
    if (!record(item)) invalid(label)
    for (const metric of ['raw', 'gzip', 'brotli']) {
      if (!(integer(item[metric]) || (nullable && item[metric] === null))) invalid(`${label}.${metric}`)
    }
  }
  const measurements = value.measurements
  if (!record(measurements)) invalid('measurements')
  for (const key of ['total', 'all', 'deferred']) sizes(measurements[key], key)
  for (const key of ['files', 'named']) {
    if (!record(measurements[key])) invalid(key)
    for (const [name, item] of Object.entries(measurements[key])) {
      sizes(item, `${key}.${name}`)
      if (key === 'named') {
        if (!record(item.files)) invalid(`named.${name}.files`)
        for (const [file, size] of Object.entries(item.files)) sizes(size, `named.${name}.${file}`)
      }
    }
  }
  const eager = measurements.eager
  if (!record(eager) || !['complete', 'incomplete', 'not_configured'].includes(eager.status)) invalid('eager.status')
  if (!['html_routes', 'configured_chunks', 'not_configured'].includes(eager.source)) invalid('eager.source')
  if ((eager.status === 'not_configured') !== (eager.source === 'not_configured')) invalid('eager configuration status')
  sizes(eager, 'eager', eager.status !== 'complete')
  if (eager.status !== 'complete' && ['raw', 'gzip', 'brotli'].some((metric) => eager[metric] !== null)) invalid('unavailable eager bytes')
  if (eager.status === 'incomplete' && value.measurement_status !== 'incomplete') invalid('incomplete eager status')
  for (const key of ['route', 'requests_route']) if (!(eager[key] === null || typeof eager[key] === 'string')) invalid(`eager.${key}`)
  if (!(eager.requests === null || integer(eager.requests)) || !record(eager.requests_by_route) || !record(eager.payload_routes)) invalid('eager counts')
  for (const item of Object.values(eager.requests_by_route)) {
    if (!record(item) || !integer(item.requests) || !(item.limit === null || integer(item.limit)) || !Array.isArray(item.missing_files) || item.missing_files.some((name) => typeof name !== 'string')) invalid('route requests')
  }
  if (eager.bytes_by_document !== undefined) {
    if (!record(eager.bytes_by_document)) invalid('document delivery')
    for (const item of Object.values(eager.bytes_by_document)) {
      sizes(item, 'document delivery')
      if (!integer(item.requests) || !Array.isArray(item.missing_files) || item.missing_files.some(name => typeof name !== 'string')) invalid('document delivery requests')
    }
  }
  for (const item of Object.values(eager.payload_routes)) {
    if (!record(item) || !(item.routes === null || integer(item.routes)) || !(item.total === null || integer(item.total))) invalid('payload routes')
  }
  require('./bundleBudgetWarnings').validateWarnings(value)
  return value
}

function readReport(file) {
  if (fs.statSync(file).size > MAX_REPORT_BYTES) throw new Error(`Bundle budget report exceeds ${MAX_REPORT_BYTES} bytes: ${file}`)
  return validateReport(JSON.parse(fs.readFileSync(file, 'utf8')))
}

// The fixture seam admits at most the ten reviewed historical pins.
// Production calls pruneReports below with the immutable reviewed descriptors;
// no environment, artifact directory, or caller can elect additional pins.
function pruneReportsWithPinnedHistory(directory, now, pins) {
  if (!Array.isArray(pins) || pins.length > MAX_HISTORICAL_REPORT_PINS ||
      pins.some(pin => !record(pin) || typeof pin.name !== 'string' || !REPORT_NAME.test(pin.name) ||
        typeof pin.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(pin.sha256)) ||
      new Set(pins.map(pin => pin.name)).size !== pins.length) {
    throw new Error('Invalid historical bundle report retention contract')
  }
  const canonicalDirectory = fs.realpathSync(directory)
  const entries = fs.readdirSync(canonicalDirectory, { withFileTypes: true })
  const pinnedNames = new Set()
  // Verify a present exact pin before mutating any ordinary report. A
  // malformed, changed, symlink or oversize pin is not recognized or erased.
  for (const pin of pins) {
    if (!entries.some(entry => entry.name === pin.name)) continue
    const file = path.join(canonicalDirectory, pin.name)
    const stat = fs.lstatSync(file)
    if (!stat.isFile() || stat.size > MAX_REPORT_BYTES || fs.realpathSync(file) !== file) {
      throw new Error('Unverified historical bundle report retention evidence')
    }
    const bytes = fs.readFileSync(file)
    if (bytes.length !== stat.size || hash(bytes) !== pin.sha256) {
      throw new Error('Unverified historical bundle report retention evidence')
    }
    // A pin is evidence, not a way to accept a malformed diagnostic report.
    try { validateReport(JSON.parse(bytes.toString('utf8'))) }
    catch { throw new Error('Unverified historical bundle report retention evidence') }
    pinnedNames.add(pin.name)
  }
  // An absent pin is not invented here: ordinary/local diagnostics may use
  // an unrelated directory. The mandatory canonical lineage loader still
  // fails closed on any missing original report or wrapper at publication.
  const reports = []
  for (const entry of entries) {
    // All historical wrapper .log references remain outside this report-only
    // pruner; do not broaden REPORT_NAME. The existing strict publication
    // verifier requires the original wrapper log and its exact prefix hash.
    if (!entry.isFile() || !REPORT_NAME.test(entry.name) || pinnedNames.has(entry.name)) continue
    const file = path.join(canonicalDirectory, entry.name)
    let report
    try { report = readReport(file) } catch { continue }
    const time = Date.parse(report.generated_at)
    if (now - time > MAX_AGE_MS) fs.unlinkSync(file)
    else reports.push({ file, time })
  }
  reports.sort((a, b) => b.time - a.time || b.file.localeCompare(a.file))
  for (const report of reports.slice(MAX_REPORTS)) fs.unlinkSync(report.file)
}

function pruneReports(directory, now = Date.now()) {
  return pruneReportsWithPinnedHistory(directory, now, HISTORICAL_REPORT_PINS)
}

function persistReport(report, directory) {
  validateReport(report)
  const content = `${JSON.stringify(report, null, 2)}\n`
  if (Buffer.byteLength(content) > MAX_REPORT_BYTES) throw new Error(`Bundle budget report exceeds ${MAX_REPORT_BYTES} bytes; no truncated report written`)
  // Missing Git identity is explicit in JSON, but cannot masquerade as a normal archive name.
  const sha = report.sha || '0'.repeat(40)
  const timestamp = report.generated_at.replace(/[-:.]/g, '')
  const nonce = crypto.randomBytes(8).toString('hex')
  fs.mkdirSync(directory, { recursive: true })
  const target = path.join(directory, `bundle-budget-v1-${sha}-${timestamp}-${nonce}.json`)
  const temporary = `${target}.tmp`
  try {
    fs.writeFileSync(temporary, content, { encoding: 'utf8', flag: 'wx', mode: 0o600 })
    fs.renameSync(temporary, target)
  } finally {
    fs.rmSync(temporary, { force: true })
  }
  pruneReports(directory)
  return target
}

function createReportContext({ root, budgetPath, persist }) {
  const report = reportIdentity(root, budgetPath)
  if (persist) {
    process.on('uncaughtExceptionMonitor', (error) => {
      report.errors.push(error.message)
      report.verdict = 'error'
    })
    process.on('exit', () => {
      if (report.measurements === null && !report.errors.length) report.errors.push('Guard exited before measurements completed')
      try {
        const directory = process.env.BUNDLE_BUDGET_REPORT_DIR || path.join(resolveLockRoot(root), '.codex-temp', 'deploy')
        console.error(`📊 Bundle budget report: ${persistReport(report, directory)}`)
      } catch (error) {
        console.error(`❌ Bundle budget diagnostics: ${error.message}`)
      }
    })
  }
  return report
}

const { roundedByteLimit } = require('./bundleBudgetWarnings')

// Historical reports have no warnings field. A measured overage is acceptable
// only after checking the entire report, including each recorded warning.
function acceptsGrowth(report) {
  if (report?.verdict !== 'pass' || report.errors?.length || report.breaches?.length) return false
  if (report.warnings === undefined) return report.growth?.pass === true
  if (!report.warnings?.length || typeof report.growth?.pass !== 'boolean') return false
  try {
    validateReport(report)
    return true
  } catch { return false }
}

module.exports = { acceptsGrowth, MAX_REPORT_BYTES, MAX_REPORTS, MAX_AGE_MS, HISTORICAL_REPORT_PINS, MAX_HISTORICAL_REPORT_PINS, createReportContext, roundedByteLimit, validateReport, readReport, persistReport, pruneReports, pruneReportsWithPinnedHistory }
