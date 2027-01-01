import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { makeTempDir, removeDir, runNodeCli } from './cli-test-utils'

const guard = path.resolve('scripts/guard-bundle-budget.js')
const brotli = (source: string) => zlib.brotliCompressSync(Buffer.from(source), {
  params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 },
}).length

function fixture() {
  const dir = makeTempDir('bundle-exact-bytes-')
  const js = path.join(dir, 'js')
  const html = path.join(dir, 'html')
  const config = path.join(dir, 'budget.json')
  const contract = path.join(dir, 'contract.test.ts')
  fs.mkdirSync(js)
  fs.mkdirSync(html)
  const body = 'globalThis.fixturePayload="entry";'
  // Loader metadata belongs to delivered bytes, although the legacy named-KiB
  // check intentionally strips it. Keep the payload deterministic.
  const chunkPath = Array.from({ length: 80 }, (_, i) => `${i.toString(36)}chunk${i * 17}`).join('/')
  const source = body + `__d(function(){},1,{"0":7,"paths":{"1":"/${chunkPath}.js"}});`
  const stripped = body + '__d(function(){},1,{"0":7});'
  const bytes = brotli(source)
  fs.writeFileSync(path.join(js, 'entry-abcdef.js'), source)
  fs.writeFileSync(path.join(html, 'index.html'), '<script src="/_expo/static/js/web/entry-abcdef.js"></script>')
  const budget: any = {
    tolerancePct: 100,
    chunks: { entry: { maxBrotliBytes: bytes } },
    eager: {
      chunks: ['entry'], htmlRoutes: true, maxBrotliKB: 1, tolerancePct: 100,
      maxRequests: 1, maxRequestsByRoute: { 'index.html': 1 },
      maxBrotliBytesByRoute: { '(tabs)/index.html': bytes },
    },
  }
  fs.writeFileSync(contract, '// bundle-budget-sync:eager-requests:start\n// {"maxRequests":1,"maxRequestsByRoute":{"index.html":1}}\n// bundle-budget-sync:eager-requests:end\n')
  const save = () => fs.writeFileSync(config, JSON.stringify(budget))
  save()
  const run = (...args: string[]) => runNodeCli([guard, ...args], {
    BUNDLE_BUDGET_JS_DIR: js, BUNDLE_BUDGET_HTML_DIR: html,
    BUNDLE_BUDGET_CONFIG: config, BUNDLE_BUDGET_CONTRACT_TEST: contract,
    BUNDLE_BUDGET_REPORT_DIR: path.join(dir, 'reports'),
  })
  return { dir, js, html, config, budget, source, stripped, bytes, save, run }
}

describe('exact delivered Brotli byte ceilings', () => {
  it.each([[1, 1], [1, null], [null, 1], [null, null]])('rejects mixed named Brotli fields (%p, %p), including null', (exact, legacy) => {
    const f = fixture()
    try {
      Object.assign(f.budget.chunks.entry, { maxBrotliBytes: exact, maxBrotliKB: legacy })
      f.save()
      const result = f.run('--fail')
      expect(result.status).toBe(1)
      expect(result.stderr).toContain('chunks.entry must select only one Brotli mode')
    } finally { removeDir(f.dir) }
  })

  it('uses full exact bytes even when real normalized recompression is higher, while preserving legacy measurements in warnings', () => {
    const f = fixture()
    try {
      const body = 'globalThis.fixturePayload=' + JSON.stringify(Array.from({ length: 65 }, (_, i) => `k${(i * 17 + 15) % 31}:${(i * 11) % 19}`).join(',')) + ';'
      const source = body + '__d(function(){},1,{"0":7,"paths":{"1":"/chunk.js"}});'
      const normalized = body + '__d(function(){},1,{"0":7});'
      const full = brotli(source)
      const legacy = brotli(normalized)
      expect(legacy).toBeGreaterThan(full)
      fs.writeFileSync(path.join(f.js, 'entry-abcdef.js'), source)
      f.budget.chunks.entry.maxBrotliBytes = full
      f.budget.eager.maxBrotliBytesByRoute['(tabs)/index.html'] = full
      f.save()
      const exact = f.run('--fail', '--json')
      expect(exact.status).toBe(0)
      const report = JSON.parse(exact.stdout).diagnostic_report
      expect(report.measurements.files['entry-abcdef.js'].brotli).toBe(full)
      expect(report.measurements.named.entry.brotli).toBe(legacy)
      delete f.budget.chunks.entry.maxBrotliBytes
      f.budget.tolerancePct = 0
      f.budget.chunks.entry.maxBrotliKB = 0.1 // normalized measurement rounds to 0.2 KiB
      f.save()
      const legacyResult = f.run('--fail', '--json')
      expect(legacyResult.status).toBe(0)
      expect(JSON.parse(legacyResult.stdout).diagnostic_report.warnings).toEqual([
        expect.objectContaining({ label: 'entry (brotli)', actual: legacy, policy: 'rounded_kib_0.1' }),
      ])
    } finally { removeDir(f.dir) }
  })

  it.each(['maxRawKB', 'maxGzipKB'])('keeps %s warnings in exact Brotli mode', (field) => {
    const f = fixture()
    try {
      f.budget.chunks.entry[field] = 0
      f.save()
      const result = f.run('--fail', '--json')
      expect(result.status).toBe(0)
      expect(JSON.parse(result.stdout).diagnostic_report.warnings).toEqual([
        expect.objectContaining({ label: `entry (${field === 'maxRawKB' ? 'raw' : 'gzip'})`, policy: 'rounded_kib_0.1' }),
      ])
    } finally { removeDir(f.dir) }
  })

  it('keeps eager coarse Brotli warnings alongside exact full-byte route pins', () => {
    const f = fixture()
    try {
      f.budget.eager.maxBrotliKB = 0
      f.save()
      const result = f.run('--fail', '--json')
      expect(result.status).toBe(0)
      expect(JSON.parse(result.stdout).diagnostic_report.warnings).toEqual([
        expect.objectContaining({ label: 'EAGER (brotli)', actual: f.bytes, basis: 'html_scripts_with_loader_metadata' }),
      ])
    } finally { removeDir(f.dir) }
  })

  it.each([
    ['version', { version: '1.0.6' }],
    ['owner', { owner: 'app-owner' }],
    ['ios.buildNumber', { ios: { buildNumber: '15' } }],
    ['android.versionCode', { android: { versionCode: 26 } }],
  ])('detects %s in a serialized Expo manifest', (key, manifest) => {
    const f = fixture()
    try {
      delete f.budget.chunks.entry.maxBrotliBytes
      delete f.budget.eager.maxBrotliBytesByRoute
      f.save()
      const source = `const constants={get manifest(){return${JSON.stringify(JSON.stringify(manifest))}}};`
      fs.writeFileSync(path.join(f.js, 'entry-abcdef.js'), source)
      const result = f.run('--fail', '--json')
      expect(result.status).toBe(1)
      expect(JSON.parse(result.stdout).diagnostic_report.breaches).toEqual([
        expect.objectContaining({ label: `Native Expo manifest fields in entry-abcdef.js: ${key}` }),
      ])
    } finally { removeDir(f.dir) }
  })

  it('allows unrelated owner and version fields outside the manifest', () => {
    const f = fixture()
    try {
      delete f.budget.chunks.entry.maxBrotliBytes
      delete f.budget.eager.maxBrotliBytesByRoute
      f.save()
      const source = "const unrelatedJson='{\"owner\":\"public\",\"version\":2}';" +
        "const constants={get manifest(){return'{\"sdkVersion\":\"58.0.0\"}'}};"
      fs.writeFileSync(path.join(f.js, 'entry-abcdef.js'), source)
      expect(f.run('--fail').status).toBe(0)
    } finally { removeDir(f.dir) }
  })

  it.each([null, false, ''])('rejects an explicitly malformed calibration reference %p', (reference) => {
    const f = fixture()
    try {
      f.budget.measurementReference = reference
      f.save()
      const result = f.run('--fail')
      expect(result.status).toBe(1)
      expect(result.stderr).toContain('Invalid canonical bundle calibration reference')
    } finally { removeDir(f.dir) }
  })
  it('passes equality, then warns on one-byte entry growth despite legacy tolerance, including loader metadata', () => {
    const f = fixture()
    try {
      expect(f.bytes).toBeGreaterThan(brotli(f.stripped))
      const run = f.run('--fail', '--json')
      expect(run.status).toBe(0)
      expect(JSON.parse(run.stdout).warnings ?? []).toEqual([])
      f.budget.chunks.entry.maxBrotliBytes = f.bytes - 1
      f.save()
      const result = f.run('--fail', '--json', '--report')
      expect(result.status).toBe(0)
      const { warnings, diagnostic_report: report } = JSON.parse(result.stdout)
      expect(report).toMatchObject({ verdict: 'pass', breaches: [], warnings })
      expect(report.warnings).toEqual([{
        label: 'entry (brotli bytes)', actual: f.bytes, limit: f.bytes - 1,
        unit: 'bytes', policy: 'exact_bytes', basis: 'full_chunk_with_loader_metadata',
      }])
      expect(report.measurements.files['entry-abcdef.js'].brotli).toBe(f.bytes)
      // The same report must survive persisted-report validation, not just JSON output.
      const { readReport } = require('../../scripts/lib/bundleBudgetReport')
      const [saved] = fs.readdirSync(path.join(f.dir, 'reports'))
      expect(readReport(path.join(f.dir, 'reports', saved))).toEqual(report)
      const text = f.run('--fail')
      expect(text.status).toBe(0)
      expect(text.stdout).toContain(`entry (brotli bytes): ${f.bytes} B > ${f.bytes - 1} B`)
      delete f.budget.chunks.entry.maxBrotliBytes
      f.budget.chunks.entry.maxBrotliKB = 1
      f.save()
      const legacy = f.run('--fail', '--json')
      expect(legacy.status).toBe(0)
      expect(JSON.parse(legacy.stdout).warnings ?? []).toEqual([])
    } finally { removeDir(f.dir) }
  })

  it('applies an explicit headroom above the pin: passes within it, warns one byte beyond, prints both values (#3680)', () => {
    const f = fixture()
    try {
      // The pin is two bytes below the delivered size; without a headroom this triggers a warning.
      f.budget.chunks.entry.maxBrotliBytes = f.bytes - 2
      f.save()
      const run = f.run('--fail', '--json')
      expect(run.status).toBe(0)
      expect(JSON.parse(run.stdout).warnings).toEqual([
        expect.objectContaining({ label: 'entry (brotli bytes)', actual: f.bytes, limit: f.bytes - 2 }),
      ])
      f.budget.chunks.entry.brotliHeadroomBytes = 2
      f.save()
      const within = f.run('--fail')
      expect(within.status).toBe(0)
      expect(within.stdout).not.toContain('budget warning')
      expect(within.stdout).toContain(`entry delivered: ${f.bytes} B brotli (budget ${f.bytes - 2} B + headroom 2 B)`)
      f.budget.chunks.entry.brotliHeadroomBytes = 1
      f.save()
      const beyond = f.run('--fail', '--json', '--report')
      expect(beyond.status).toBe(0)
      const report = JSON.parse(beyond.stdout).diagnostic_report
      expect(report.warnings).toEqual([{
        label: 'entry (brotli bytes)', actual: f.bytes, limit: f.bytes - 1,
        unit: 'bytes', policy: 'exact_bytes', basis: 'full_chunk_with_loader_metadata',
      }])
      const { readReport } = require('../../scripts/lib/bundleBudgetReport')
      const [saved] = fs.readdirSync(path.join(f.dir, 'reports'))
      expect(readReport(path.join(f.dir, 'reports', saved))).toEqual(report)
    } finally { removeDir(f.dir) }
  })

  it('prints the pin alone when no headroom is configured', () => {
    const f = fixture()
    try {
      const result = f.run('--fail')
      expect(result.status).toBe(0)
      expect(result.stdout).toContain(`entry delivered: ${f.bytes} B brotli (budget ${f.bytes} B)`)
    } finally { removeDir(f.dir) }
  })

  it.each([null, 0, -1, 0.5, '8', 1025])('rejects malformed headroom %p', (value) => {
    const f = fixture()
    try {
      f.budget.chunks.entry.brotliHeadroomBytes = value
      f.save()
      const result = f.run('--fail')
      expect(result.status).toBe(1)
      expect(result.stderr).toContain('chunks.entry.brotliHeadroomBytes must be an integer from 1 to 1024')
    } finally { removeDir(f.dir) }
  })

  it('rejects a headroom on a row without an exact pin', () => {
    const f = fixture()
    try {
      delete f.budget.chunks.entry.maxBrotliBytes
      Object.assign(f.budget.chunks.entry, { maxBrotliKB: 1, brotliHeadroomBytes: 8 })
      f.save()
      const result = f.run('--fail')
      expect(result.status).toBe(1)
      expect(result.stderr).toContain('chunks.entry.brotliHeadroomBytes requires an exact maxBrotliBytes pin')
    } finally { removeDir(f.dir) }
  })

  it('keeps the headroom and the pin on update instead of granting measured growth', () => {
    const f = fixture()
    try {
      Object.assign(f.budget.chunks.entry, { maxBrotliBytes: f.bytes - 1, brotliHeadroomBytes: 4 })
      f.save()
      expect(f.run('--update').status).toBe(0)
      const updated = JSON.parse(fs.readFileSync(f.config, 'utf8')).chunks.entry
      expect(updated.maxBrotliBytes).toBe(f.bytes - 1)
      expect(updated.brotliHeadroomBytes).toBe(4)
      expect(updated).not.toHaveProperty('maxBrotliKB')
    } finally { removeDir(f.dir) }
  })

  it('checks the normalized home HTML script set with no spare byte', () => {
    const f = fixture()
    try {
      f.budget.eager.maxBrotliBytesByRoute['(tabs)/index.html'] = f.bytes - 1
      f.save()
      const result = f.run('--fail', '--json')
      expect(result.status).toBe(0)
      expect(JSON.parse(result.stdout).diagnostic_report.warnings).toEqual([{
        label: 'EAGER (brotli bytes, index.html)', actual: f.bytes, limit: f.bytes - 1,
        unit: 'bytes', policy: 'exact_bytes', basis: 'html_scripts_with_loader_metadata',
      }])
    } finally { removeDir(f.dir) }
  })

  it('fails closed when a byte-pinned chunk or route disappears', () => {
    const f = fixture()
    try {
      fs.renameSync(path.join(f.html, 'index.html'), path.join(f.html, 'search.html'))
      let result = f.run('--fail', '--json')
      expect(result.status).toBe(1)
      expect(JSON.parse(result.stdout).breaches).toContainEqual({ label: 'Exact byte route missing from build: index.html', missing: true })
      fs.renameSync(path.join(f.js, 'entry-abcdef.js'), path.join(f.js, 'other-abcdef.js'))
      result = f.run('--fail', '--json')
      expect(result.status).toBe(1)
      expect(JSON.parse(result.stdout).breaches).toContainEqual({ label: 'Exact byte chunk missing from build: entry', missing: true })
      expect(f.run('--update').status).toBe(1)
    } finally { removeDir(f.dir) }
  })

  it.each([null, -1, 0.5, '123', Number.MAX_SAFE_INTEGER + 1])('rejects malformed byte value %p', (value) => {
    const f = fixture()
    try {
      f.budget.chunks.entry.maxBrotliBytes = value
      f.save()
      const result = f.run('--fail')
      expect(result.status).toBe(1)
      expect(result.stderr).toContain('chunks.entry.maxBrotliBytes must be a non-negative safe integer')
    } finally { removeDir(f.dir) }
  })

  it.each([null, [], { '../index.html': 1 }, { 'index.html': null }])('rejects malformed route pin %p', (value) => {
    const f = fixture()
    try {
      f.budget.eager.maxBrotliBytesByRoute = value
      f.save()
      const result = f.run('--fail')
      expect(result.status).toBe(1)
      expect(result.stderr).toContain('eager.maxBrotliBytesByRoute')
    } finally { removeDir(f.dir) }
  })

  it('does not substitute configured stripped chunks when an exact HTML measurement is requested', () => {
    const f = fixture()
    try {
      f.budget.eager.htmlRoutes = false
      f.save()
      const result = f.run('--fail')
      expect(result.status).toBe(1)
      expect(result.stderr).toContain('requires htmlRoutes=true')
    } finally { removeDir(f.dir) }
  })

  it('keeps exact ratchets on update rather than granting measured growth', () => {
    const f = fixture()
    try {
      f.budget.chunks.entry.maxBrotliBytes = f.bytes - 1
      f.budget.eager.maxBrotliBytesByRoute['(tabs)/index.html'] = f.bytes - 2
      f.save()
      expect(f.run('--update').status).toBe(0)
      const updated = JSON.parse(fs.readFileSync(f.config, 'utf8'))
      expect(updated.chunks.entry.maxBrotliBytes).toBe(f.bytes - 1)
      expect(updated.chunks.entry).not.toHaveProperty('maxBrotliKB')
      expect(updated.eager.maxBrotliBytesByRoute).toEqual({ '(tabs)/index.html': f.bytes - 2 })
      // Named-mode migration does not change the existing eager updater/pins.
      const checked = f.run('--fail', '--json')
      expect(checked.status).toBe(0)
      expect(JSON.parse(checked.stdout).warnings).toEqual(expect.arrayContaining([
        expect.objectContaining({ label: 'entry (brotli bytes)', actual: f.bytes, limit: f.bytes - 1 }),
        expect.objectContaining({ label: 'EAGER (brotli bytes, index.html)', actual: f.bytes, limit: f.bytes - 2 }),
      ]))
      delete f.budget.chunks.entry.maxBrotliBytes
      f.budget.chunks.entry.maxBrotliKB = 1
      f.save()
      expect(f.run('--update').status).toBe(0)
      const legacy = JSON.parse(fs.readFileSync(f.config, 'utf8')).chunks.entry
      expect(legacy).not.toHaveProperty('maxBrotliBytes')
      expect(legacy.maxBrotliKB).toBe(Math.round(brotli(f.stripped) / 1024 * 10) / 10)
    } finally { removeDir(f.dir) }
  })

  it('preserves historical canonical provenance on update and rejects a pin/reference mismatch', () => {
    const f = fixture()
    try {
      f.budget.eager.maxBrotliBytesByRoute = { 'index.html': f.bytes }
      f.budget.measurementReference = { schema_version: 1, contract: 'canonical-isolated-ssr-v1',
        kind: 'historical-canonical-report-with-parity-proof', source_sha: 'a'.repeat(40), raw_artifacts_retained: false,
        report_sha256: 'b'.repeat(64), build_log_sha256: 'f'.repeat(64), home_log_line: 1,
        env_parity_proof_sha256: 'c'.repeat(64), layout_proof_sha256: 'd'.repeat(64),
        browser_input_fingerprint: 'e'.repeat(64), entry_full_brotli_bytes: f.bytes, home_full_brotli_bytes: f.bytes }
      f.save()
      expect(f.run('--update').status).toBe(0)
      const updated = JSON.parse(fs.readFileSync(f.config, 'utf8'))
      expect(updated.measurementReference).toEqual(f.budget.measurementReference)
      expect(f.run('--fail').status).toBe(0)
      updated.chunks.entry.maxBrotliBytes += 1
      fs.writeFileSync(f.config, JSON.stringify(updated))
      const mismatch = f.run('--fail')
      expect(mismatch.status).toBe(1)
      expect(mismatch.stderr).toContain('Invalid canonical bundle calibration reference')
    } finally { removeDir(f.dir) }
  })
})
