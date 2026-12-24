const {
  SOURCE_SHA, PREVIOUS_SHA, ACTUAL, DRY, validateRegistry, comparePublicRows, assertRecoveredAssignments,
  isContinuation, checkContinuationPaths, readReviewedPublishedLoss,
} = require('../../scripts/lib/reviewedNumericPublishedLoss')

const registry = () => ({
  receipt_sha256: '3f7dd4dcd9d8765dca2c7552c87787997a72f6717d9fbda7ac4da42e60cbdede',
  receipt: { mode: 'code', previous: PREVIOUS_SHA, publication: ACTUAL.publication, schema_version: 2, sha: SOURCE_SHA, state: 'finalized' },
})
const marker = () => ({ sha: SOURCE_SHA, dirty: false, deploy: true, ok: true })
const standalone = () => ({ bytes: 27248, sha256: '7e299c20b96c570a0e74818836d33b30ea3e628e3f566e87d750e7937189b345' })

describe('reviewed published archive loss (never normal archive eligibility)', () => {
  it('requires original finalized receipt, actual marker and committed standalone proof', () => {
    expect(() => validateRegistry(registry(), marker(), standalone())).not.toThrow()
    expect(() => validateRegistry({ ...registry(), receipt: { ...registry().receipt, state: 'rolled_back' } }, marker(), standalone())).toThrow()
    expect(() => validateRegistry({ ...registry(), receipt: { ...registry().receipt, previous: SOURCE_SHA } }, marker(), standalone())).toThrow()
    expect(() => validateRegistry(registry(), { ...marker(), deploy: false }, standalone())).toThrow()
    expect(() => validateRegistry(registry(), { ...marker(), dirty: true }, standalone())).toThrow()
    expect(() => validateRegistry(registry(), marker(), { ...standalone(), bytes: 27247 })).toThrow()
    expect(DRY['assistant-off'].build_run_id).not.toBe(DRY['assistant-on'].build_run_id)
    expect(DRY['assistant-off'].build_run_id).not.toBe(ACTUAL.run)
  })

  it('permits only the source marker and independently observed standalone distinction', () => {
    const row = { raw: 1, sha256: 'a'.repeat(64) }
    const actual = { ...Object.fromEntries(Array.from({ length: 472 }, (_, i) => [`_expo/static/js/web/a${i}.js`, row])), '.build-source.json': row }
    const dry = { ...actual, '.build-source.json': { raw: 2, sha256: 'b'.repeat(64) }, 'travel-hero-preload-v2.js': { raw: standalone().bytes, sha256: standalone().sha256 } }
    expect(() => comparePublicRows(actual, dry, standalone())).not.toThrow()
    expect(() => comparePublicRows(actual, { ...dry, '_expo/static/js/web/a1.js': { ...row, sha256: 'b'.repeat(64) } }, standalone())).toThrow()
    expect(() => comparePublicRows(actual, { ...dry, 'evil.js': row }, standalone())).toThrow()
    expect(() => comparePublicRows(actual, { ...dry, 'travel-hero-preload-v2.js': row }, standalone())).toThrow()
  })

  it('forbids additional or altered assignments and graph/factory drift', () => {
    const ledger = { rows: [{ id: 0, identity: 'a' }], liveRows: [{ id: 0, identity: 'a' }], tombstones: [], appendedCount: 0, baselineSize: 1, uniqueFactoryCount: 1, emittedFactoryCount: 1 }
    const factories = { factorySha256: 'a'.repeat(64), uniqueFactoryCount: 1, emittedFactoryCount: 1 }
    const graph = { modules: ['a'] }
    const expected = { ledger, factories, graph }
    expect(() => assertRecoveredAssignments(expected, ledger, factories, graph)).not.toThrow()
    expect(() => assertRecoveredAssignments(expected, { ...ledger, rows: [...ledger.rows, { id: 1, identity: 'b' }] }, factories, graph)).toThrow()
    expect(() => assertRecoveredAssignments(expected, { ...ledger, tombstones: [0] }, factories, graph)).toThrow()
    expect(() => assertRecoveredAssignments(expected, ledger, { ...factories, factorySha256: 'b'.repeat(64) }, graph)).toThrow()
    expect(() => assertRecoveredAssignments(expected, ledger, factories, { modules: ['b'] })).toThrow()
  })

  it('requires all and only the explicitly reviewed operational source paths', () => {
    const paths = [
      'config/granular-numeric-policy.json',
      'scripts/lib/reviewedNumericPublishedLoss.js',
      'scripts/lib/granularNumericReleasePolicy.js',
      'scripts/lib/granularNumericLineage.js',
      'scripts/lib/granularNumericReleaseEvidence.js',
      'scripts/lib/reviewedPerformanceBudgetMigration.js',
      '__tests__/scripts/reviewedNumericPublishedLoss.test.ts',
      'scripts/deploy-prod.sh',
      '__tests__/scripts/deploy-prod.test.ts',
      'docs/WORKFLOW_OPERATIONS.md',
    ]
    expect(() => checkContinuationPaths(paths)).not.toThrow()
    expect(() => checkContinuationPaths([...paths, 'app/index.tsx'])).toThrow()
    expect(() => checkContinuationPaths(paths.slice(1))).toThrow()
    expect(() => checkContinuationPaths([...paths.slice(1), paths[1]])).toThrow()
  })

  it('never applies to the lost original itself, unknown history, or another previous release', () => {
    expect(isContinuation('/no-worktree', SOURCE_SHA, {})).toBe(false)
    expect(() => readReviewedPublishedLoss({ root: '/no-worktree', canonicalRoot: '/no-worktree', currentBinding: {}, currentSha: SOURCE_SHA, previousSha: PREVIOUS_SHA, history: [SOURCE_SHA] })).toThrow()
    expect(() => readReviewedPublishedLoss({ root: '/no-worktree', canonicalRoot: '/no-worktree', currentBinding: {}, currentSha: 'a'.repeat(40), previousSha: SOURCE_SHA, history: [SOURCE_SHA] })).toThrow()
    expect(() => readReviewedPublishedLoss({ root: '/no-worktree', canonicalRoot: '/no-worktree', currentBinding: {}, currentSha: 'a'.repeat(40), previousSha: PREVIOUS_SHA, history: ['b'.repeat(40)] })).toThrow()
  })
})
