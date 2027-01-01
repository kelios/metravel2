import fs from 'fs'
import path from 'path'
import zlib from 'zlib'
import { createHash } from 'node:crypto'
import { makeTempDir, removeDir, runNodeCli, runIsolatedGit } from './cli-test-utils'

const { createReportContext, persistReport, readReport, validateReport, MAX_REPORT_BYTES, MAX_AGE_MS, MAX_REPORTS, HISTORICAL_REPORT_PINS, MAX_HISTORICAL_REPORT_PINS, roundedByteLimit, pruneReports, pruneReportsWithPinnedHistory } = require('../../scripts/lib/bundleBudgetReport')
const root = process.cwd()
const guard = path.join(root, 'scripts/guard-bundle-budget.js')
const compare = path.join(root, 'scripts/compare-bundle-budget-reports.js')

function fixture() {
  const dir = makeTempDir('bundle-report-')
  const js = path.join(dir, 'worktree/js')
  const html = path.join(dir, 'worktree/html')
  const archive = path.join(dir, 'archive')
  const config = path.join(dir, 'worktree/budget.json')
  fs.mkdirSync(js, { recursive: true })
  fs.mkdirSync(html, { recursive: true })
  const source = 'var payloadMarker = "owner";'.repeat(7)
  fs.writeFileSync(path.join(js, 'entry-abcdef.js'), source)
  fs.writeFileSync(path.join(html, 'index.html'), '<script src="/_expo/static/js/web/entry-abcdef.js"></script>')
  fs.writeFileSync(path.join(html, 'search.html'), '<script src="/_expo/static/js/web/entry-abcdef.js"></script>')
  const budget = {
    tolerancePct: 0,
    chunks: { entry: { maxRawKB: 1, maxGzipKB: 1, maxBrotliKB: 1 } },
    total: { maxRawKB: 1, maxGzipKB: 1, maxBrotliKB: 1 },
    eager: {
      htmlRoutes: true, chunks: ['entry'], maxRequests: 1,
      maxRequestsByRoute: { 'index.html': 1, 'search.html': 1 },
      payloadRoutes: { owner: { marker: 'payloadMarker', maxRoutes: 2 } },
    },
  }
  const saveBudget = () => fs.writeFileSync(config, JSON.stringify(budget))
  saveBudget()
  const run = (...args: string[]) => runNodeCli([guard, '--fail', '--json', '--report', ...args], {
    BUNDLE_BUDGET_JS_DIR: js, BUNDLE_BUDGET_HTML_DIR: html, BUNDLE_BUDGET_CONFIG: config,
    BUNDLE_BUDGET_REPORT_DIR: archive,
  })
  return { dir, js, html, archive, config, source, budget, saveBudget, run }
}

const reportFiles = (directory: string): string[] => fs.readdirSync(directory).filter((name) => name.endsWith('.json')).map((name) => path.join(directory, name))

describe('exact bundle budget reports', () => {
  it('reads the real dirty flag without disturbing a concurrent Git directory identity check', () => {
    const f = fixture()
    try {
      const repo = path.dirname(f.config)
      const git = (...args: string[]) => {
        const res = runIsolatedGit(args, repo)
        expect(res.status).toBe(0)
        return res.stdout.trim()
      }
      git('init', '-q')
      git('add', '.')
      git('-c', 'user.email=test@example.invalid', '-c', 'user.name=Test', 'commit', '-qm', 'fixture')
      const sha = git('rev-parse', 'HEAD')
      const identity = () => {
        const dir = fs.statSync(path.join(repo, '.git'), { bigint: true })
        return [dir.ino, dir.mtimeNs, dir.ctimeNs]
      }
      for (const dirty of [false, true]) {
        if (dirty) fs.appendFileSync(f.config, ' ')
        const before = identity()
        // Exercise the standalone CLI even when the parent disabled optional locks.
        const result = runNodeCli(['-e', `
          const {createReportContext} = require('./scripts/lib/bundleBudgetReport')
          const { sha, dirty } = createReportContext({ root: process.argv[1], budgetPath: process.argv[2], persist: false })
          console.log(JSON.stringify({ sha, dirty }))
        `, repo, f.config], { GIT_OPTIONAL_LOCKS: '1' })
        expect(result.status).toBe(0)
        expect(JSON.parse(result.stdout)).toEqual({ sha, dirty })
        expect(identity()).toEqual(before)
      }
    } finally { removeDir(f.dir) }
  })

  it('supports legacy reports without a run link and rejects malformed optional run identities', () => {
    const f = fixture()
    try {
      const result = f.run()
      expect(result.status).toBe(0)
      const report = JSON.parse(result.stdout).diagnostic_report
      delete report.build_run_id
      expect(() => validateReport(report)).not.toThrow()
      report.build_run_id = 'a'.repeat(32)
      expect(() => validateReport(report)).not.toThrow()
      for (const malformed of ['not-a-run', ['a'.repeat(32)], null, 123]) {
        report.build_run_id = malformed
        expect(() => validateReport(report)).toThrow('build_run_id')
      }
    } finally { removeDir(f.dir) }
  })
  it('validates additive exact growth diagnostics without reclassifying old reports', () => {
    const f=fixture()
    try {
      const report=JSON.parse(f.run().stdout).diagnostic_report
      const keys=['total.raw','total.gzip','all.raw','all.gzip','all.files']
      const metrics=Object.fromEntries(keys.map(key=>{
        const [group,metric]=key.split('.')
        const actual=report.measurements[group][metric]
        return [key,{baseline:actual,actual,delta:0,reserve:100,granted:0,limit:actual+100,remaining:100,warning:null}]
      }))
      const growth={schema_version:1,epoch:'2026-12-22',variant:'assistant-off',anchor_sha:report.sha,expiry_days:90,pass:true,metrics}
      expect(()=>validateReport({...report,growth})).not.toThrow()
      expect(()=>validateReport({...report,growth:{...growth,status:'unavailable'}})).toThrow('unavailable with pass')
      expect(()=>validateReport({...report,growth:{...growth,metrics:{...metrics,'all.files':{...metrics['all.files'],remaining:99}}}})).toThrow('growth all.files')
      expect(()=>validateReport({...report,growth:{...growth,pass:false}})).toThrow('growth verdict')
      const actual = report.measurements.total.raw
      const limit = actual - 1
      const over = { baseline: limit, actual, delta: 1, reserve: 0, granted: 0, limit, remaining: -1, warning: 'exhausted' }
      const advisory = { ...report, growth: { ...growth, pass: false, metrics: { ...metrics, 'total.raw': over } } }
      expect(() => validateReport(advisory)).toThrow('growth verdict')
      const warnings = [{ label: 'GROWTH total.raw', actual, limit, unit: 'bytes', policy: 'exact_bytes' }]
      expect(validateReport({ ...advisory, warnings })).toMatchObject({ verdict: 'pass', growth: { pass: false } })
      expect(()=>validateReport(report)).not.toThrow()
    } finally {removeDir(f.dir)}
  })

  it('resolves toolchain versions from the requested root and keeps malformed package fallback', () => {
    const f = fixture()
    try {
      const reportRoot = path.dirname(f.config)
      for (const name of ['expo', 'metro']) fs.mkdirSync(path.join(reportRoot, 'node_modules', name), { recursive: true })
      fs.writeFileSync(path.join(reportRoot, 'node_modules/expo/package.json'), JSON.stringify({ version: 'root-expo' }))
      fs.writeFileSync(path.join(reportRoot, 'node_modules/metro/package.json'), '{malformed')
      const report = createReportContext({ root: reportRoot, budgetPath: f.config, persist: false })
      expect(report.toolchain.versions).toMatchObject({ expo: 'root-expo', metro: null })
    } finally { removeDir(f.dir) }
  })

  it('retains full and named bytes, healthy requests, payload totals and legacy JSON after cleanup', () => {
    const f = fixture()
    try {
      const result = f.run()
      expect(result.status).toBe(0)
      const legacy = JSON.parse(result.stdout)
      const report = legacy.diagnostic_report
      expect(legacy).toMatchObject({ chunkCount: 1, eagerRequests: 1, eagerRequestsByRoute: {}, breaches: [] })
      expect(report).toMatchObject({ schema_version: 1, dirty: expect.any(Boolean), verdict: 'pass', measurement_status: 'complete' })
      expect(report.sha).toMatch(/^[0-9a-f]{40}$/)
      expect(report.config.fingerprint).toMatch(/^[0-9a-f]{64}$/)
      expect(report.toolchain).toMatchObject({ fingerprint: expect.stringMatching(/^[0-9a-f]{64}$/), versions: { node: process.versions.node } })
      const sizes = { raw: Buffer.byteLength(f.source), gzip: zlib.gzipSync(f.source).length, brotli: zlib.brotliCompressSync(f.source, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }).length }
      expect(report.measurements.named.entry).toEqual({ ...sizes, files: { 'entry-abcdef.js': sizes } })
      expect(report.measurements.all).toEqual({ ...sizes, files: 1 })
      expect(report.measurements.eager.status).toBe('complete')
      expect(report.measurements.eager.requests_by_route).toEqual({
        'index.html': { requests: 1, limit: 1, missing_files: [] },
        'search.html': { requests: 1, limit: 1, missing_files: [] },
      })
      expect(report.measurements.eager.payload_routes.owner).toEqual({ routes: 2, total: 2 })
      expect(report.measurements.eager.bytes_by_document).toEqual({
        'index.html': { ...sizes, requests:1, missing_files:[] },
        'search.html': { ...sizes, requests:1, missing_files:[] },
      })
      const [file] = reportFiles(f.archive)
      expect(result.stderr).toContain(file)
      fs.rmSync(path.join(f.dir, 'worktree'), { recursive: true })
      expect(readReport(file)).toEqual(report)
      expect(runNodeCli([compare, file, file])).toMatchObject({ status: 0, stderr: '' })
    } finally { removeDir(f.dir) }
  })

  it('preserves named metadata stripping and full TOTAL/eager measurement', () => {
    const f = fixture()
    try {
      const namedSource = f.source + '__d(function(){},1,{"0":7});'
      const fullSource = f.source + '__d(function(){},1,{"0":7,"paths":{"1":"/x.js"}});'
      fs.writeFileSync(path.join(f.js, 'entry-abcdef.js'), fullSource)
      const report = JSON.parse(f.run().stdout).diagnostic_report
      expect(report.measurements.named.entry.raw).toBe(Buffer.byteLength(namedSource))
      expect(report.measurements.all.raw).toBe(Buffer.byteLength(fullSource))
      expect(report.measurements.total.raw).toBe(Buffer.byteLength(fullSource))
      expect(report.measurements.eager.raw).toBe(Buffer.byteLength(fullSource))
    } finally { removeDir(f.dir) }
  })

  it('keeps a passing exit and exact warnings through cleanup, without changing rounding boundaries', () => {
    const f = fixture()
    try {
      f.budget.chunks.entry.maxRawKB = 0.1
      f.saveBudget()
      const result = f.run()
      expect(result.status).toBe(0)
      const report = JSON.parse(result.stdout).diagnostic_report
      expect(report).toMatchObject({ verdict: 'pass', breaches: [] })
      expect(report.warnings).toContainEqual({ label: 'entry (raw)', actual: Buffer.byteLength(f.source), limit: roundedByteLimit(0.1), unit: 'bytes', policy: 'rounded_kib_0.1', configured_limit_kib: 0.1, checked_limit_kib: 0.1 })
      fs.rmSync(path.join(f.dir, 'worktree'), { recursive: true })
      expect(readReport(reportFiles(f.archive)[0])).toEqual(report)
      for (const limit of [0, 0.1, 1.2, 800]) {
        const upper = roundedByteLimit(limit)
        const toKB = (bytes: number) => Math.round(bytes / 1024 * 10) / 10
        expect(toKB(upper)).toBeLessThanOrEqual(limit)
        expect(toKB(upper + 1)).toBeGreaterThan(limit)
      }
    } finally { removeDir(f.dir) }
  })

  it('warns about bytes and file count above the all-files row', () => {
    const f = fixture()
    try {
      fs.writeFileSync(path.join(f.js, 'deferred-abcdef.js'), 'x'.repeat(2048))
      f.budget.deferredChunks = ['deferred']
      f.budget.total.maxRawKB = 1
      ;(f.budget as Record<string, unknown>).all = { maxRawKB: 1, maxFiles: 1 }
      f.saveBudget()
      const result = f.run()
      expect(result.status).toBe(0)
      const { warnings, diagnostic_report: report } = JSON.parse(result.stdout)
      expect(report).toMatchObject({ verdict: 'pass', breaches: [], warnings })
      expect(report.measurements.all.files).toBe(2)
      expect(report.measurements.all.raw).toBe(Buffer.byteLength(f.source) + 2048)
      expect(report.warnings.map((row: { label: string }) => row.label)).toEqual(expect.arrayContaining(['ALL (raw)', 'ALL (files)']))
      expect(report.warnings).toContainEqual({ label: 'ALL (files)', actual: 2, limit: 1, unit: 'count' })
      expect(report.warnings.some((row: { label: string }) => row.label === 'TOTAL (raw)')).toBe(false)
      expect(validateReport(report)).toBe(report)
    } finally { removeDir(f.dir) }
  })

  it('reports full configured eager files while preserving the legacy named-basis guard', () => {
    const f = fixture()
    try {
      const namedSource = f.source + '__d(function(){},1,{"0":7});'
      const fullSource = f.source + '__d(function(){},1,{"0":7,"paths":{"1":"/x.js"}});'
      fs.writeFileSync(path.join(f.js, 'entry-abcdef.js'), fullSource)
      fs.writeFileSync(f.config, JSON.stringify({ tolerancePct: 0, chunks: { entry: {} }, eager: { chunks: ['entry'], maxRawKB: 0.1 } }))
      const result = f.run()
      const legacy = JSON.parse(result.stdout)
      const report = legacy.diagnostic_report
      expect(result.status).toBe(0)
      expect(report.measurements.eager).toMatchObject({ status: 'complete', source: 'configured_chunks', raw: Buffer.byteLength(fullSource), route: null })
      expect(legacy.eagerRawKB).toBe(Math.round(Buffer.byteLength(namedSource) / 1024 * 10) / 10)
      expect(report.warnings).toContainEqual(expect.objectContaining({ label: 'EAGER (raw)', actual: Buffer.byteLength(namedSource), basis: 'configured_chunks_without_loader_metadata' }))
      const [file] = reportFiles(f.archive)
      expect(runNodeCli([compare, file, file]).stdout).toContain('eager.source: configured_chunks -> configured_chunks')
    } finally { removeDir(f.dir) }
  })

  it('distinguishes exact byte deltas hidden by legacy rounding and reports config changes', () => {
    const f = fixture()
    try {
      const before = JSON.parse(f.run().stdout)
      fs.appendFileSync(path.join(f.js, 'entry-abcdef.js'), 'x')
      const after = JSON.parse(f.run().stdout)
      expect(before.totalRawKB).toBe(after.totalRawKB)
      const files = reportFiles(f.archive)
      const reports = files.sort((a, b) => readReport(a).measurements.total.raw - readReport(b).measurements.total.raw)
      const result = runNodeCli([compare, ...reports])
      expect(result.status).toBe(0)
      expect(result.stdout).toMatch(/measurements.total.raw: \d+ -> \d+; delta \+1 bytes/)
      expect(result.stdout).toContain('verdict: pass -> pass')
      const changed = readReport(reports[1])
      changed.config.fingerprint = 'f'.repeat(64)
      changed.toolchain.versions.node = 'different'
      fs.writeFileSync(reports[1], JSON.stringify(changed))
      expect(runNodeCli([compare, ...reports]).stdout).toContain('different')
    } finally { removeDir(f.dir) }
  })

  it('reports missing input and malformed config as unavailable/error without zero measurements', () => {
    const f = fixture()
    try {
      fs.rmSync(f.js, { recursive: true })
      expect(f.run().status).toBe(1)
      const report = readReport(reportFiles(f.archive)[0])
      expect(report).toMatchObject({ verdict: 'error', measurement_status: 'unavailable', measurements: null })
      expect(report.errors.join(' ')).toContain('Web build chunks not found')
      fs.mkdirSync(f.js)
      fs.writeFileSync(path.join(f.js, 'entry-abcdef.js'), f.source)
      fs.writeFileSync(f.config, '{')
      expect(f.run().status).toBe(1)
      expect(reportFiles(f.archive)).toHaveLength(2)
      expect(reportFiles(f.archive).map((file) => readReport(file).errors.join(' '))).toEqual(expect.arrayContaining([expect.stringMatching(/JSON|Unexpected/)]))
    } finally { removeDir(f.dir) }
  })

  it('makes missing route assets incomplete and keeps their actual request counts', () => {
    const f = fixture()
    try {
      fs.appendFileSync(path.join(f.html, 'search.html'), '<script src="/missing.js"></script>')
      const result = f.run()
      const report = JSON.parse(result.stdout).diagnostic_report
      expect(result.status).toBe(1)
      expect(report).toMatchObject({ verdict: 'fail', measurement_status: 'incomplete' })
      expect(report.warnings).toContainEqual({ label: 'EAGER (requests, search.html)', actual: 2, limit: 1, unit: 'count' })
      expect(report.measurements.eager).toMatchObject({ status: 'incomplete', raw: null, gzip: null, brotli: null })
      expect(report.measurements.eager.requests_by_route['search.html']).toEqual({ requests: 2, limit: 1, missing_files: ['missing.js'] })
      expect(report.breaches).toEqual(expect.arrayContaining([expect.objectContaining({ unit: 'unavailable', actual: null, limit: null })]))
    } finally { removeDir(f.dir) }
  })

  it('does not treat absent eager configuration as a measured zero', () => {
    const f = fixture()
    try {
      const budget = { tolerancePct: 0, chunks: f.budget.chunks }
      fs.writeFileSync(f.config, JSON.stringify(budget))
      const result = f.run()
      expect(result.status).toBe(0)
      expect(JSON.parse(result.stdout).diagnostic_report.measurements.eager).toMatchObject({ status: 'not_configured', raw: null, gzip: null, brotli: null, requests: null })
      expect(readReport(reportFiles(f.archive)[0]).verdict).toBe('pass')
    } finally { removeDir(f.dir) }
  })

  it('keeps incomplete route aliases visible even when their request count is not the maximum', () => {
    const f = fixture()
    try {
      fs.mkdirSync(path.join(f.html, 'search'))
      fs.writeFileSync(path.join(f.html, 'search/index.html'), '<script src="/missing.js"></script>')
      const report = JSON.parse(f.run().stdout).diagnostic_report
      expect(report.measurements.eager).toMatchObject({ status: 'incomplete', raw: null })
      expect(report.measurements.eager.requests_by_route['search.html']).toMatchObject({ requests: 1, missing_files: ['missing.js'] })
    } finally { removeDir(f.dir) }
  })

  it('preserves a passing guard exit and archives explicit metadata read failures', () => {
    const f = fixture()
    try {
      const preload = path.join(f.dir, 'metadata-read-error.cjs')
      fs.writeFileSync(preload, `const fs = require('fs'); const read = fs.readFileSync; fs.readFileSync = function(file, ...args) { if (String(file).endsWith('/yarn.lock')) throw new Error('lockfile unreadable'); return read.call(this, file, ...args); };`)
      const result = runNodeCli(['--require', preload, guard, '--fail', '--json', '--report'], {
        BUNDLE_BUDGET_JS_DIR: f.js, BUNDLE_BUDGET_HTML_DIR: f.html, BUNDLE_BUDGET_CONFIG: f.config,
        BUNDLE_BUDGET_REPORT_DIR: f.archive,
      })
      expect(result.status).toBe(0)
      expect(readReport(reportFiles(f.archive)[0])).toMatchObject({ verdict: 'error', errors: ['Lockfile fingerprint unavailable'], toolchain: { lockfile: { fingerprint: null } } })
    } finally { removeDir(f.dir) }
  })

  it('does not turn a red guard green or change a green guard exit on diagnostic write errors', () => {
    const f = fixture()
    try {
      fs.writeFileSync(f.archive, 'blocked')
      expect(f.run()).toMatchObject({ status: 0, stderr: expect.stringContaining('Bundle budget diagnostics:') })
      f.budget.chunks.entry.maxRawKB = 0
      f.saveBudget()
      const over = f.run()
      expect(over).toMatchObject({ status: 0, stderr: expect.stringContaining('Bundle budget diagnostics:') })
      expect(JSON.parse(over.stdout).warnings).toMatchObject([{ label: 'entry (raw)' }])
      fs.rmSync(path.join(f.html, 'search.html'))
      expect(f.run()).toMatchObject({ status: 1, stderr: expect.stringContaining('Bundle budget diagnostics:') })
    } finally { removeDir(f.dir) }
  })

  it('writes atomically and rejects oversize reports without leaving a partial file', () => {
    const f = fixture()
    try {
      const report = JSON.parse(f.run().stdout).diagnostic_report
      const before = reportFiles(f.archive)
      const rename = jest.spyOn(fs, 'renameSync').mockImplementationOnce(() => { throw new Error('rename denied') })
      try { expect(() => persistReport(report, f.archive)).toThrow('rename denied') } finally { rename.mockRestore() }
      expect(reportFiles(f.archive)).toEqual(before)
      expect(fs.readdirSync(f.archive).some((name) => name.endsWith('.tmp'))).toBe(false)
      report.verdict = 'error'
      report.errors.push('x'.repeat(MAX_REPORT_BYTES))
      expect(() => persistReport(report, f.archive)).toThrow('exceeds')
      expect(reportFiles(f.archive)).toEqual(before)
    } finally { removeDir(f.dir) }
  })

  it('retains at most twenty own recent reports and preserves unrelated or corrupt files', () => {
    const f = fixture()
    try {
      const report = JSON.parse(f.run().stdout).diagnostic_report
      fs.writeFileSync(path.join(f.archive, 'unrelated.json'), '{}')
      const corrupt = `bundle-budget-v1-${report.sha}-20000101T000000000Z-0123456789abcdef.json`
      fs.writeFileSync(path.join(f.archive, corrupt), '{')
      const expired = { ...report, generated_at: new Date(Date.now() - MAX_AGE_MS - 1000).toISOString() }
      persistReport(expired, f.archive)
      for (let i = 0; i < 21; i++) persistReport({ ...report, generated_at: new Date(Date.now() - i * 1000).toISOString() }, f.archive)
      const own = reportFiles(f.archive).filter((file) => {
        try { readReport(file); return true } catch { return false }
      })
      expect(own).toHaveLength(20)
      expect(own.every((file) => Date.now() - Date.parse(readReport(file).generated_at) <= MAX_AGE_MS)).toBe(true)
      expect(fs.readFileSync(path.join(f.archive, 'unrelated.json'), 'utf8')).toBe('{}')
      expect(fs.readFileSync(path.join(f.archive, corrupt), 'utf8')).toBe('{')
    } finally { removeDir(f.dir) }
  })

  it('refuses malformed, unknown and invalid measurement schemas', () => {
    const f = fixture()
    try {
      const report = JSON.parse(f.run().stdout).diagnostic_report
      const [good] = reportFiles(f.archive)
      const bad = path.join(f.dir, 'bad.json')
      for (const invalid of [
        { ...report, schema_version: 99 }, { ...report, measurements: {} }, { ...report, dirty: 'no' },
        { ...report, measurements: { ...report.measurements, eager: { ...report.measurements.eager, status: 'complete', raw: null } } },
        { ...report, measurements: { ...report.measurements, eager: { ...report.measurements.eager, status: 'incomplete' } } },
      ]) {
        fs.writeFileSync(bad, JSON.stringify(invalid))
        expect(runNodeCli([compare, good, bad]).status).toBe(1)
      }
      report.measurements.total.raw = 1.5
      expect(() => validateReport(report)).toThrow('total.raw')
      fs.writeFileSync(bad, '{')
      expect(runNodeCli([compare, good, bad]).status).toBe(1)
    } finally { removeDir(f.dir) }
  })
})

describe('immutable historical publication report retention', () => {
  const sha256 = (bytes: string) => createHash('sha256').update(bytes).digest('hex')

  it('pins exactly the initial report, reviewed migration pairs and actual publication-loss report', () => {
    const migrationPath = 'config/reviewed-performance-budget-migration.json'
    const initialMigrationCommit = '82e9a2f0dc9b0a23ae5fc86391d3903467ce0bd5'
    const renewalMigrationCommit = '7483efad70cded933cc773c47d3288f17b88a8c2'
    const standingMigrationCommit = 'd8a76feda651e66859a9d9e5b5f20eb2add18022'
    const carryMigrationCommit = '931134c4b5c0856080e1eaee088d9087e846a65f'
    const revisions = [initialMigrationCommit, renewalMigrationCommit, standingMigrationCommit, carryMigrationCommit]
    const fromReceipt = (receipt: { variants: Record<string, { report_name: string; report_sha256: string }> }) =>
      ['assistant-off', 'assistant-on'].map(variant => ({
        name: receipt.variants[variant].report_name,
        sha256: receipt.variants[variant].report_sha256,
      }))
    const expected = [{
      name: 'bundle-budget-v1-bad917cc298ceb1019b3a5be75e549b8497bbc2a-20261223T004614894Z-e37f01b6222eb8ca.json',
      sha256: '51677db1dffe8f103d2b019f152cb1c8bc67013a3aadf7a7020c6e403cbc98b2',
    }, ...revisions.flatMap(revision => {
      const result = runIsolatedGit(['show', `${revision}:${migrationPath}`], root)
      expect(result.status).toBe(0)
      return fromReceipt(JSON.parse(result.stdout))
    }), {
      name: 'bundle-budget-v1-b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T222839576Z-c819894ec580a62f.json',
      sha256: '9458357786080cd16325f94ae1d6ca694a4d9d8ae92dd5013e7850830ee60d94',
    }]
    const { ACTUAL } = require('../../scripts/lib/reviewedNumericPublishedLoss')
    expect(expected.at(-1)).toEqual({name: ACTUAL.report, sha256: ACTUAL.reportHash})
    expect(HISTORICAL_REPORT_PINS).toEqual(expected)
    expect(MAX_HISTORICAL_REPORT_PINS).toBe(10)
    expect(Object.isFrozen(HISTORICAL_REPORT_PINS)).toBe(true)
    for (const pin of HISTORICAL_REPORT_PINS) expect(Object.isFrozen(pin)).toBe(true)

    // Future reviewed receipt additions require an explicit retention update
    // in the same source change. No runtime input can create new pins.
    const active = path.join(root, migrationPath)
    if (fs.existsSync(active)) {
      expect(HISTORICAL_REPORT_PINS).toEqual(expect.arrayContaining(fromReceipt(JSON.parse(fs.readFileSync(active, 'utf8')))))
    }
  })

  it('retains ten exact historical reports plus ordinary bounded reports and original wrapper logs', () => {
    const f = fixture()
    try {
      const report = JSON.parse(f.run().stdout).diagnostic_report
      const now = Date.now()
      const old = { ...report, generated_at: new Date(now - MAX_AGE_MS - 1000).toISOString() }
      const filename = 'bundle-budget-v1-' + 'a'.repeat(40) + '-20260101T000000000Z-' + 'b'.repeat(16) + '.json'
      const bytes = JSON.stringify(old)
      const pins = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'].map(nonce => ({
        name: filename.replace('b'.repeat(16), nonce.repeat(16)), sha256: sha256(bytes),
      }))
      for (const pin of pins) fs.writeFileSync(path.join(f.archive, pin.name), bytes)
      const wrapper = path.join(f.archive, 'prod-aaaaaaaaa-20260101T000000Z.log')
      fs.writeFileSync(wrapper, 'original publication wrapper')
      for (let i = 0; i < MAX_REPORTS + 2; i++) {
        const name = 'bundle-budget-v1-' + 'c'.repeat(40) + '-20260101T000000000Z-' + i.toString(16).padStart(16, '0') + '.json'
        fs.writeFileSync(path.join(f.archive, name), JSON.stringify({ ...report, generated_at: new Date(now - i * 1000).toISOString() }))
      }
      const stale = path.join(f.archive, filename.replace('b'.repeat(16), 'd'.repeat(16)))
      fs.writeFileSync(stale, bytes) // same historical bytes, different unapproved name
      pruneReportsWithPinnedHistory(f.archive, now, pins)
      for (const pin of pins) expect(fs.readFileSync(path.join(f.archive, pin.name), 'utf8')).toBe(bytes)
      expect(fs.readFileSync(wrapper, 'utf8')).toBe('original publication wrapper')
      expect(fs.existsSync(stale)).toBe(false)
      expect(reportFiles(f.archive)).toHaveLength(MAX_REPORTS + 10)
    } finally { removeDir(f.dir) }
  })

  it('production retention rejects every forged reviewed report before deleting ordinary files', () => {
    const f = fixture()
    try {
      const report = JSON.parse(f.run().stdout).diagnostic_report
      const now = Date.now()
      const bytes = JSON.stringify({ ...report, generated_at: new Date(now - MAX_AGE_MS - 1000).toISOString() })
      const stale = path.join(f.archive, 'bundle-budget-v1-' + 'a'.repeat(40) + '-20260101T000000000Z-' + 'd'.repeat(16) + '.json')
      fs.writeFileSync(stale, bytes)
      for (const { name } of HISTORICAL_REPORT_PINS) {
        const forged = path.join(f.archive, name)
        fs.writeFileSync(forged, bytes)
        expect(() => pruneReports(f.archive, now)).toThrow('Unverified historical bundle report retention evidence')
        expect(fs.readFileSync(forged, 'utf8')).toBe(bytes)
        expect(fs.readFileSync(stale, 'utf8')).toBe(bytes)
        fs.unlinkSync(forged)
      }
    } finally { removeDir(f.dir) }
  })

  it('verifies all ten present pins before deleting an ordinary report and rejects an eleventh pin', () => {
    const f = fixture()
    try {
      const report = JSON.parse(f.run().stdout).diagnostic_report
      const now = Date.now()
      const bytes = JSON.stringify({ ...report, generated_at: new Date(now - MAX_AGE_MS - 1000).toISOString() })
      const pins = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'a'].map(nonce => ({
        name: 'bundle-budget-v1-' + 'a'.repeat(40) + '-20260101T000000000Z-' + nonce.repeat(16) + '.json',
        sha256: sha256(bytes),
      }))
      const stale = path.join(f.archive, pins[10].name)
      fs.writeFileSync(stale, bytes)
      for (const pin of pins.slice(0, 10)) fs.writeFileSync(path.join(f.archive, pin.name), bytes)
      expect(() => pruneReportsWithPinnedHistory(f.archive, now, pins)).toThrow('Invalid historical bundle report retention contract')
      fs.writeFileSync(path.join(f.archive, pins[9].name), 'tampered')
      expect(() => pruneReportsWithPinnedHistory(f.archive, now, pins.slice(0, 10))).toThrow('Unverified historical bundle report retention evidence')
      expect(fs.existsSync(stale)).toBe(true)
      fs.unlinkSync(path.join(f.archive, pins[9].name))
      fs.symlinkSync(path.join(f.archive, pins[0].name), path.join(f.archive, pins[9].name))
      expect(() => pruneReportsWithPinnedHistory(f.archive, now, pins.slice(0, 10))).toThrow('Unverified historical bundle report retention evidence')
      expect(fs.existsSync(stale)).toBe(true)
      expect(fs.lstatSync(path.join(f.archive, pins[9].name)).isSymbolicLink()).toBe(true)
    } finally { removeDir(f.dir) }
  })

  it('rejects a symlink pin even when its target has the exact expected valid report bytes', () => {
    const f = fixture()
    try {
      const report = JSON.parse(f.run().stdout).diagnostic_report
      const now = Date.now()
      const name = 'bundle-budget-v1-' + 'a'.repeat(40) + '-20260101T000000000Z-' + 'b'.repeat(16) + '.json'
      const pinned = path.join(f.archive, name)
      const stale = path.join(f.archive, name.replace('b'.repeat(16), 'd'.repeat(16)))
      const target = path.join(f.dir, 'valid-historical-report.json')
      const bytes = JSON.stringify({ ...report, generated_at: new Date(now - MAX_AGE_MS - 1000).toISOString() })
      fs.writeFileSync(target, bytes)
      fs.writeFileSync(stale, bytes)
      fs.symlinkSync(target, pinned)
      expect(() => pruneReportsWithPinnedHistory(f.archive, now, [{ name, sha256: sha256(bytes) }])).toThrow('Unverified historical bundle report retention evidence')
      expect(fs.readFileSync(stale, 'utf8')).toBe(bytes)
      expect(fs.lstatSync(pinned).isSymbolicLink()).toBe(true)
      expect(fs.readlinkSync(pinned)).toBe(target)
      expect(fs.readFileSync(target, 'utf8')).toBe(bytes)
    } finally { removeDir(f.dir) }
  })

  it('fails closed on a changed or malformed pin before pruning anything; never recreates missing originals', () => {
    const f = fixture()
    try {
      const report = JSON.parse(f.run().stdout).diagnostic_report
      const now = Date.now()
      const name = 'bundle-budget-v1-' + 'a'.repeat(40) + '-20260101T000000000Z-' + 'b'.repeat(16) + '.json'
      const pinned = path.join(f.archive, name)
      const stale = path.join(f.archive, name.replace('b'.repeat(16), 'd'.repeat(16)))
      fs.writeFileSync(stale, JSON.stringify({ ...report, generated_at: new Date(now - MAX_AGE_MS - 1000).toISOString() }))
      fs.writeFileSync(pinned, 'changed')
      expect(() => pruneReportsWithPinnedHistory(f.archive, now, [{ name, sha256: sha256('original') }])).toThrow('Unverified historical bundle report retention evidence')
      expect(fs.existsSync(stale)).toBe(true)
      expect(fs.readFileSync(pinned, 'utf8')).toBe('changed')
      expect(() => pruneReportsWithPinnedHistory(f.archive, now, [{ name, sha256: sha256('changed') }])).toThrow('Unverified historical bundle report retention evidence')
      expect(fs.existsSync(stale)).toBe(true)
      expect(() => pruneReportsWithPinnedHistory(f.archive, now, [{ name, sha256: sha256('changed') }, { name, sha256: sha256('changed') }])).toThrow('Invalid historical bundle report retention contract')
      fs.unlinkSync(pinned)
      pruneReportsWithPinnedHistory(f.archive, now, [{ name, sha256: sha256('original') }])
      expect(fs.existsSync(pinned)).toBe(false)
      expect(fs.existsSync(stale)).toBe(false)
    } finally { removeDir(f.dir) }
  })
})

it('rejects a passing budget report that still records a hard error', () => {
  const prior = JSON.parse(fs.readFileSync(path.join(root, 'config/bundle-growth/assistant-off.json'), 'utf8'))
  expect(validateReport(prior)).toBe(prior)
  expect(() => validateReport({ ...prior, errors: ['incomplete provenance'] })).toThrow('pass without complete evidence')
})
