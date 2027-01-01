import fs from 'node:fs'
import path from 'node:path'

const { validateReport, acceptsGrowth } = require('../../scripts/lib/bundleBudgetReport')
const { requestOverageRecorded } = require('../../scripts/lib/bundleBudgetWarnings')
const { checkPair } = require('../../scripts/guard-assistant-bundle-variants')
const { assertReport } = require('../../scripts/lib/granularNumericReleaseEvidence')
const { notifyRelease } = require('../../scripts/lib/productionBundleEvidence')
const reference = () => JSON.parse(fs.readFileSync(path.resolve('config/bundle-growth/assistant-off.json'), 'utf8'))

function exceeded() {
  const report = reference()
  report.growth.pass = false
  report.warnings = ['total.gzip', 'all.files'].map(key => {
    const [group, metric] = key.split('.')
    const row = report.growth.metrics[key]
    const actual = row.limit + 1
    Object.assign(row, { actual, delta: actual - row.baseline, remaining: -1, warning: 'exhausted' })
    report.measurements[group][metric] = actual
    return { label: 'GROWTH ' + key, actual, limit: row.limit, unit: metric === 'files' ? 'count' : 'bytes' }
  })
  return report
}

it('retains the negative growth result without failing the release or rewriting the baseline', () => {
  const report = exceeded()
  expect(validateReport(report).verdict).toBe('pass')
  expect(acceptsGrowth(report)).toBe(true)
  expect(report.growth.pass).toBe(false)
  expect(acceptsGrowth(reference())).toBe(true)
  expect(reference().warnings).toBeUndefined()
  expect(reference().growth.metrics['total.gzip'].limit).toBe(report.growth.metrics['total.gzip'].limit)
})

it('preserves historical failed growth evidence and rejects an unjustified pass', () => {
  const report = exceeded()
  report.breaches = report.warnings
  delete report.warnings
  report.verdict = 'fail'
  expect(validateReport(report).verdict).toBe('fail')
  expect(acceptsGrowth(report)).toBe(false)
  report.verdict = 'pass'
  report.breaches = []
  expect(() => validateReport(report)).toThrow('growth verdict')
})

it.each(['missing', 'duplicate', 'unit', 'measurement', 'threshold', 'structural'])('rejects %s warning evidence', change => {
  const report = exceeded()
  const first = report.warnings[0]
  if (change === 'missing') report.warnings.pop()
  if (change === 'duplicate') report.warnings.push(first)
  if (change === 'unit') first.unit = 'count'
  if (change === 'measurement') first.actual++
  if (change === 'threshold') first.limit--
  if (change === 'structural') report.warnings.push({ ...first, label: 'Forbidden chunk present: app', unit: 'count' })
  expect(() => validateReport(report)).toThrow('budget warnings')
  expect(acceptsGrowth(report)).toBe(false)
})

it('matches only recorded request excesses against the route or worst document', () => {
  const report = reference()
  const { requests_route: worst, requests } = report.measurements.eager
  report.warnings = [{ label: 'EAGER (requests, worst HTML ' + worst + ')', actual: requests, limit: 1, unit: 'count' }]
  expect(requestOverageRecorded(report, 'index.html', 2, 1)).toBe(true)
  expect(requestOverageRecorded(report, 'index.html', 2, 0)).toBe(false)
  expect(requestOverageRecorded(report, 'index.html', requests + 1, 1)).toBe(false)
  report.warnings = [{ label: 'EAGER (requests, index.html)', actual: 2, limit: 1, unit: 'count' }]
  expect(requestOverageRecorded(report, 'index.html', 2, 1)).toBe(true)
  expect(requestOverageRecorded(report, 'other.html', 2, 1)).toBe(false)
})

it('limits delivery and retry to a verified successful release, tolerating sender failure', async () => {
  const report = exceeded()
  const reportName = 'bundle-budget-v1-' + report.sha + '-20261222T123456789Z-' + 'e'.repeat(16) + '.json'
  const publicationId = 'c'.repeat(32)
  const { sha } = report
  const short = sha.slice(0, 9)
  const logPrefix = Buffer.from([
    `🚀 Прод-выкат ${short} из /fixture (DEPLOY=1)`,
    `📊 Bundle budget report: /fixture/${reportName}`,
    '✅ Stable numeric prepublication evidence verified',
    JSON.stringify({ ready: true, sha }),
    `🔖 Публикация ${short}: --publication-id ${publicationId}`,
    JSON.stringify({ publication: publicationId, receipt: `web-ssr/receipts/${sha}.json`, sha }),
    JSON.stringify({ finalized: true, sha }),
    `✅ Прод отдаёт /.build-source.json с sha ${short}`,
    '✅ Смоук прода: /health, /, /api/travels/ — 200',
  ].join('\n'))
  const context = { source_sha: sha, run_id: report.build_run_id, flags: { EXPO_PUBLIC_AI_ASSISTANT: '' } }
  const digest = 'c'.repeat(64)
  const proof = require('../../scripts/lib/granularNumericPublicationProof').buildPublicationProof({
    logPrefix, logName: `prod-${short}-20261222T123456Z.log`, context, reportName, reportSha256: digest,
    prepublicationSha256: digest, ledgerSha256: digest, graphSha256: digest, budgetSha256: digest, markerSha256: digest,
  })
  const manifest = { reference_eligible: true, original_exit_code: 0, source_sha: sha,
    stable_numeric_publication: proof, report_sha256: digest, context }
  const input = { deploy: '1', canonicalRoot: '/test', manifest, report, reportName, logPrefix }
  const notify = jest.fn().mockRejectedValue(new Error('delivery unavailable'))
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    for (const deploy of [undefined, '0', 'true']) await notifyRelease({ ...input, deploy }, notify)
    for (const fields of [{ original_exit_code: 1 }, { reference_eligible: false }, { source_sha: '0'.repeat(40) }]) {
      await notifyRelease({ ...input, manifest: { ...manifest, ...fields } }, notify)
    }
    for (const fields of [{ dirty: true }, { verdict: 'fail' }, { build_run_id: 'a'.repeat(32) }, { growth: { variant: 'assistant-on' } }]) {
      await notifyRelease({ ...input, report: { ...report, ...fields } }, notify)
    }
    for (const receipt of [null, { ...proof, publicationId: 'd'.repeat(32) }, { ...proof, variant: 'assistant-on' },
      { ...proof, run_id: 'a'.repeat(32) }, { ...proof, reportSha256: 'd'.repeat(64) }]) {
      await notifyRelease({ ...input, manifest: { ...manifest, stable_numeric_publication: receipt } }, notify)
    }
    await notifyRelease({ ...input, logPrefix: Buffer.concat([logPrefix, Buffer.from('\n')]) }, notify)
    expect(notify).not.toHaveBeenCalled()
    await notifyRelease(input, notify)
    expect(notify).toHaveBeenCalledWith({ mainRoot: '/test', report })
    await notifyRelease({ ...input, report: reference() }, notify)
    expect(notify).toHaveBeenCalledTimes(2)
    expect(JSON.stringify(warn.mock.calls)).not.toContain('delivery unavailable')
  } finally { warn.mockRestore() }
})

it('rejects invented non-growth measurements and altered route limits', () => {
  const report = reference()
  const route = report.measurements.eager.requests_by_route['search.html']
  const rows = [
    { label: 'EAGER (requests, search.html)', actual: 999, limit: 1, unit: 'count' },
    { label: 'EAGER (requests, search.html)', actual: route.requests, limit: 0, unit: 'count' },
    { label: 'ALL (files)', actual: 999, limit: 1, unit: 'count' },
    ...['entry (raw)', 'entry (brotli bytes)', 'EAGER (brotli bytes, index.html)'].map(label =>
      ({ label, actual: 999, limit: 1, unit: 'bytes', policy: 'exact_bytes' })),
  ]
  for (const row of rows) expect(() => validateReport({ ...report, warnings: [row] })).toThrow('budget warnings')
})

it('allows verified growth overages through both variant and prepublication validation', () => {
  const off = exceeded()
  const on = JSON.parse(fs.readFileSync(path.resolve('config/bundle-growth/assistant-on.json'), 'utf8'))
  const context = { source_sha: off.sha, run_id: off.build_run_id, flags: { EXPO_PUBLIC_AI_ASSISTANT: '' },
    budget_fingerprint: off.config.fingerprint, captured_at: off.generated_at }
  expect(() => checkPair(off.sha, off, on, true)).not.toThrow()
  expect(assertReport(off, context)).toBe('assistant-off')
  off.warnings.pop()
  expect(() => checkPair(off.sha, off, on, true)).toThrow('growth-policy')
  expect(() => assertReport(off, context)).toThrow()
})
