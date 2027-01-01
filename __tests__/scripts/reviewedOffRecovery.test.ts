/** @jest-environment node */
export {}
const routes = require('../../scripts/lib/reviewedNumericOffOnlyCurrentTransition693161')
const { recovery } = routes
const { PARENT_SHA, PRIOR_SHA } = require('../../scripts/lib/reviewedOffHeldDeployment')
const owner = '/Users/juliasavran/PhpstormProjects/.s49-fe-v29-prior-proof-20261231/release-owner'
const history = require('../../scripts/lib/reviewedNumericOffHistory')
const absent = (sha: string) => ({
  sha, receipt_exists: false, receipt_lexists: false, release_exists: false, release_lexists: false,
})

describe('recovery of an unpublished OFF deployment', () => {
  it('binds both sides of the actual native range to the held Git parent', () => {
    const next = 'e'.repeat(40)
    const env = (from: string, advertised = from) => ({
      GIT_EXEC_PATH: '/Applications/Xcode.app/Contents/Developer/usr/libexec/git-core',
      MT_PRE_PUSH_REQUIRED: '1',
      MT_PRE_PUSH_RANGES: '\n' + from + ' ' + advertised + ' ' + next,
    })
    expect(recovery.selectOffOnlyNativeGuardRoute(env(PARENT_SHA), owner, history.RECOVERY_SCHEMA, next)).toBe(true)
    expect(routes.chain.selectOffOnlyNativeGuardRoute(env(PARENT_SHA), owner, history.RECOVERY_SCHEMA, next)).toBe(false)
    for (const bad of [history.ANCHOR_SHA, PRIOR_SHA, next]) {
      for (const wrong of [env(bad), env(bad, PARENT_SHA), env(PARENT_SHA, bad)]) {
        expect(() => recovery.validateCurrentNativePhaseShape(wrong, owner, next)).toThrow()
      }
    }
    expect(() => recovery.assertVerifiedUnpublishedTransportParents({ unpublishedTransportParents: [] })).toThrow()
  })

  it('requires both failed and abandoned SHAs absent even as dangling symlinks', () => {
    const ok = { unpublished_absent: absent(PARENT_SHA), unpublished_prior_absent: absent(PRIOR_SHA) }
    expect(recovery.checkRecoveryAbsence(ok)).toBe(true)
    for (const key of Object.keys(ok) as (keyof typeof ok)[]) {
      for (const flag of Object.keys(ok[key])) {
        expect(() => recovery.checkRecoveryAbsence({ ...ok, [key]: { ...ok[key], [flag]: true } })).toThrow()
      }
      expect(() => recovery.checkRecoveryAbsence({ ...ok, [key]: undefined })).toThrow()
    }
  })

  it('allows exactly the reviewed release-only scope, once each', () => {
    const files = [
      '__tests__/scripts/reviewedNumericOffHistory.test.ts',
      '__tests__/scripts/reviewedOffHeldDeployment.test.ts',
      '__tests__/scripts/reviewedOffRecovery.test.ts',
      'config/granular-numeric-policy.json',
      'config/reviewed-numeric-dependency-transition.json',
      'docs/GRANULAR_NUMERIC_RELEASE.md',
      'openspec/changes/recover-off-deployment/.openspec.yaml',
      'openspec/changes/recover-off-deployment/design.md',
      'openspec/changes/recover-off-deployment/proposal.md',
      'openspec/changes/recover-off-deployment/specs/off-publication-history/spec.md',
      'openspec/changes/recover-off-deployment/tasks.md',
      'scripts/lib/granularNumericLineage.js',
      'scripts/lib/granularNumericReleasePolicy.js',
      'scripts/lib/granularPackingReplayReceipt.js',
      'scripts/lib/reviewedNumericDependencyContinuity5519.js',
      'scripts/lib/reviewedNumericDependencyTransition.js',
      'scripts/lib/reviewedNumericOffHistory.js',
      'scripts/lib/reviewedNumericOffOnlyCurrentTransition693161.js',
      'scripts/lib/reviewedOffHeldDeployment.js',
      'scripts/probe-off-only-recovery-registry.py',
      'scripts/run-pre-push-guards.js',
      'scripts/run-preflight-checks.js'
    ]
    expect(recovery.checkRecoveryScope(files)).toBe(true)
    for (const wrong of [files.slice(1), [...files, files[0]], [...files, 'app.json'], ['app.json', ...files.slice(1)]]) {
      expect(() => recovery.checkRecoveryScope(wrong)).toThrow()
    }
  })
})
