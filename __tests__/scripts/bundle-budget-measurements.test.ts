import fs from 'node:fs'
import path from 'node:path'

const { verifyMeasuredThresholds } = require('../../scripts/lib/reviewedPerformanceBudgetArchive')
const { roundedByteLimit } = require('../../scripts/lib/bundleBudgetReport')
const config = (file: string) => JSON.parse(fs.readFileSync(path.resolve('config', file), 'utf8'))
function fixture(mode = 'off') {
  const report = config('bundle-growth/assistant-' + mode + '.json')
  const budget = config('bundle-budget.json')
  const verify = () => verifyMeasuredThresholds(report, budget)
  return { report, budget, verify }
}

describe('canonical size warnings are derived from the bound budget', () => {
  it.each(['off', 'on'])('checks the %s request ceiling even without warnings', mode => {
    const { report, verify } = fixture(mode)
    expect(verify).not.toThrow()
    report.measurements.eager.requests_by_route['assistant.html'].limit++
    expect(verify).toThrow()
  })

  it('rejects invented non-growth ceilings even for the correct file count', () => {
    const { report, verify } = fixture()
    expect(verify).not.toThrow()
    report.warnings = [{ label: 'ALL (files)', actual: report.measurements.all.files, limit: 0, unit: 'count' }]
    expect(verify).toThrow()
  })

  it('rejects an incorrect configured ceiling even when the displayed byte limit agrees', () => {
    const { report, budget, verify } = fixture()
    const actual = report.measurements.named.entry.gzip
    const configured = 200
    budget.chunks.entry.maxGzipKB = configured
    const checked = Math.round(configured * (1 + budget.tolerancePct / 100) * 10) / 10
    report.warnings = [{ label: 'entry (gzip)', actual, limit: roundedByteLimit(checked), unit: 'bytes',
      policy: 'rounded_kib_0.1', configured_limit_kib: configured, checked_limit_kib: checked }]
    expect(verify).not.toThrow()
    report.warnings[0].configured_limit_kib++
    expect(verify).toThrow()
  })

  it.each(['off', 'on'])('checks the %s request warning against the active variant', mode => {
    const { report, budget, verify } = fixture(mode)
    const target = '(tabs)/assistant.html'
    const route = report.measurements.eager.requests_by_route['assistant.html']
    const limit = route.requests - 1
    if (mode === 'off') budget.eager.maxRequestsByRoute[target] = limit
    else budget.eager.routeVariants[target].maxRequests = limit
    route.limit = limit
    expect(verify).toThrow()
    report.warnings = [{ label: 'EAGER (requests, assistant.html)', actual: route.requests, limit, unit: 'count' }]
    expect(verify).not.toThrow()
    report.warnings[0].limit--
    expect(verify).toThrow()
  })

  it('uses the entire entry file including metadata and configured headroom', () => {
    const { report, budget, verify } = fixture()
    const entry = report.measurements.named.entry
    const actual = Object.keys(entry.files).reduce((sum, file) => sum + report.measurements.files[file].brotli, 0)
    const chunk = budget.chunks.entry
    chunk.maxBrotliBytes = actual - chunk.brotliHeadroomBytes - 1
    expect(verify).toThrow()
    report.warnings = [{ label: 'entry (brotli bytes)', actual, limit: actual - 1, unit: 'bytes',
      policy: 'exact_bytes', basis: 'full_chunk_with_loader_metadata' }]
    expect(verify).not.toThrow()
    report.warnings[0].limit--
    expect(verify).toThrow()
  })

  it('applies tolerance, rounding, then named Brotli jitter without loader metadata', () => {
    const { report, budget, verify } = fixture()
    const name = 'index:quests-country'
    const actual = report.measurements.named[name].brotli
    const chunk = budget.chunks[name]
    chunk.maxBrotliKB = 2.3
    const checked = Math.round(chunk.maxBrotliKB * (1 + budget.tolerancePct / 100) * 10) / 10
    const limit = roundedByteLimit(checked) + chunk.brotliJitterBytes
    expect(actual).toBeGreaterThan(limit)
    report.warnings = [{ label: name + ' (brotli)', actual, limit, unit: 'bytes',
      policy: 'exact_bytes', basis: 'configured_chunks_without_loader_metadata' }]
    expect(verify).not.toThrow()
    report.warnings[0].limit -= chunk.brotliJitterBytes
    expect(verify).toThrow()
  })
})
