import fs from 'node:fs'
import path from 'node:path'

const {
  LIVE_CONTRACT_SPECS,
  PRODUCTION_SMOKE_SPECS,
  getE2ESuiteSelection,
} = require('@/scripts/e2e-suite-classification')

describe('e2e suite classification', () => {
  it('keeps live mutations out of the default regression suite', () => {
    expect(getE2ESuiteSelection('')).toEqual({
      testIgnore: [...LIVE_CONTRACT_SPECS, ...PRODUCTION_SMOKE_SPECS],
    })
  })

  it('selects only the requested special-purpose suite', () => {
    expect(getE2ESuiteSelection('live-contract')).toEqual({ testMatch: LIVE_CONTRACT_SPECS })
    expect(getE2ESuiteSelection('production-smoke')).toEqual({ testMatch: PRODUCTION_SMOKE_SPECS })
  })

  it('includes real public travel history acceptance in the read-only production smoke suite', () => {
    const spec = 'travel-public-history-production-smoke.spec.ts'
    expect(getE2ESuiteSelection('production-smoke').testMatch).toContain(spec)
    expect(LIVE_CONTRACT_SPECS).not.toContain(spec)
    expect(getE2ESuiteSelection('').testIgnore).toContain(spec)
  })

  it('keeps disposable editor history fixtures in local live-contract only', () => {
    const spec = 'travel-editor-history.live.spec.ts'
    expect(LIVE_CONTRACT_SPECS).toContain(spec)
    expect(PRODUCTION_SMOKE_SPECS).not.toContain(spec)
    expect(getE2ESuiteSelection('').testIgnore).toContain(spec)
  })

  it('runs Google authorization only in the production smoke suite', () => {
    expect(PRODUCTION_SMOKE_SPECS).toContain('google-signin.spec.ts')
    expect(getE2ESuiteSelection('')).toEqual(
      expect.objectContaining({ testIgnore: expect.arrayContaining(['google-signin.spec.ts']) }),
    )
    expect(getE2ESuiteSelection('production-smoke')).toEqual(
      expect.objectContaining({ testMatch: expect.arrayContaining(['google-signin.spec.ts']) }),
    )
  })

  it('keeps the public mobile CLS companion separate from the complete audit', () => {
    const companion = 'travel-cls-production-smoke.spec.ts'
    const original = 'cls-audit.spec.ts'
    expect(PRODUCTION_SMOKE_SPECS).toContain(companion)
    expect(PRODUCTION_SMOKE_SPECS).not.toContain(original)
    expect(LIVE_CONTRACT_SPECS).not.toContain(companion)
    expect(LIVE_CONTRACT_SPECS).not.toContain(original)
    expect(getE2ESuiteSelection('').testIgnore).toContain(companion)
    expect(getE2ESuiteSelection('').testIgnore).not.toContain(original)
    expect(getE2ESuiteSelection('production-smoke').testMatch).toContain(companion)
    expect(getE2ESuiteSelection('production-smoke').testMatch).not.toContain(original)
  })

  it('keeps real SSR body swaps out of the static fixture suite', () => {
    const live = 'travel-body-island-production-smoke.spec.ts'
    const fixture = 'travel-details-perf-budget.spec.ts'
    expect(PRODUCTION_SMOKE_SPECS).toContain(live)
    expect(PRODUCTION_SMOKE_SPECS).not.toContain(fixture)
    expect(getE2ESuiteSelection('').testIgnore).toContain(live)
    expect(getE2ESuiteSelection('').testIgnore).not.toContain(fixture)
  })

  it('classifies unique, existing specs without overlap', () => {
    const all = [...LIVE_CONTRACT_SPECS, ...PRODUCTION_SMOKE_SPECS]
    expect(new Set(all).size).toBe(all.length)
    expect(all.filter((file: string) => !fs.existsSync(path.resolve(__dirname, '../../e2e', file)))).toEqual([])
  })

  it('checks the published Belarus heading in production smoke and keeps the local spec in regression (#4201)', () => {
    const companion = 'belarus-catalog-first-frame-production-smoke.spec.ts'
    const original = 'belarus-catalog-first-frame.spec.ts'
    expect(PRODUCTION_SMOKE_SPECS).toContain(companion)
    expect(PRODUCTION_SMOKE_SPECS).not.toContain(original)
    expect(LIVE_CONTRACT_SPECS).not.toContain(companion)
    expect(getE2ESuiteSelection('').testIgnore).toContain(companion)
    expect(getE2ESuiteSelection('').testIgnore).not.toContain(original)
    expect(getE2ESuiteSelection('production-smoke').testMatch).toContain(companion)
    expect(getE2ESuiteSelection('production-smoke').testMatch).not.toContain(original)
  })

  it('keeps real cold-trip acceptance in production smoke without dropping planned-trip regression', () => {
    const companion = 'trips-cold-hydration.spec.ts'
    const original = 'planned-trips.spec.ts'
    expect(PRODUCTION_SMOKE_SPECS).toContain(companion)
    expect(LIVE_CONTRACT_SPECS).not.toContain(companion)
    expect(getE2ESuiteSelection('').testIgnore).toContain(companion)
    expect(getE2ESuiteSelection('').testIgnore).not.toContain(original)
    expect(getE2ESuiteSelection('production-smoke').testMatch).toContain(companion)
    expect(getE2ESuiteSelection('production-smoke').testMatch).not.toContain(original)
  })

  it('keeps live-contract prerequisites fail-closed instead of downgrading to smoke', () => {
    const weakFallback = /falling back to (?:a )?ui smoke|running a minimal smoke|(?:was |were )?not exercised|skipping:/i
    const violations = LIVE_CONTRACT_SPECS.filter((file: string) => {
      const source = fs.readFileSync(path.resolve(__dirname, '../../e2e', file), 'utf8')
      return weakFallback.test(source)
    })

    expect(violations).toEqual([])
  })
})
