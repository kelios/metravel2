import fs from 'node:fs'
import path from 'node:path'
import { runIsolatedGit, runNodeCli } from './cli-test-utils'

const g = require('../../scripts/lib/bundleGrowthPolicy')
const { renewalReceipt, verifyPair, verifyPortableRenewal } = require('../../scripts/lib/bundleGrowthRenewal')
const digest = (id: string) => id.repeat(64)
const budget = { growthPolicy: g.POLICY_PATH }
const budgetBytes = Buffer.from(JSON.stringify(budget))
const versions = { node: '22', zlib: '1', brotli: '1' }
const owner = 'owner', reviewer = 'reviewer'
const off = 'assistant-off', on = 'assistant-on'
const context = { isAncestor: () => true }
const fixture = () => {
  const anchors: Record<string, any> = {}, reports: Record<string, any> = {}
  const previous: Record<string, any> = { schema_version: 1, epoch: '2026-12-24', maintenance: g.MAINTENANCE,
    grant_cap: g.GRANT_CAP, grants: [], anchors: {} }
  const references: Record<string, any> = {}
  const now = Date.parse('2027-03-26T00:00:00Z')
  for (const variant of [off, on]) {
    const emitted = variant === on
    const total = { raw: 1000000, gzip: 350000, brotli: 200000 }
    const zero = { raw: 0, gzip: 0, brotli: 0 }
    const reference = { generated_at: '2026-12-24T11:00:00.000Z', dirty: false, sha: 'a'.repeat(40),
      build_run_id: (emitted ? 'a' : 'b').repeat(32), verdict: 'pass', errors: [], breaches: [], measurement_status: 'complete',
      toolchain: { fingerprint: digest('1'), versions }, config: { fingerprint: g.hash(budgetBytes) },
      measurements: { total, all: { ...total, files: 1 }, deferred: zero, files: { 'app.js': total },
        eager: { status: 'complete', route_variants: { 'assistant.html': { chunk: 'AssistantScreen', emitted,
          documents: [{ rendered: emitted, initial_script: emitted }] } } } } }
    references[variant] = reference
    const anchor = { epoch: previous.epoch, source_sha: reference.sha, variant, generated_at: reference.generated_at,
      run_id: reference.build_run_id, kind: emitted ? 'canonical-assistant-probe' : 'verified-production',
      reviewed_by: 'previous-reviewer', report_sha256: digest('2'), manifest_sha256: digest('3'),
      measurement_fingerprint: g.measurementFingerprint(budget), config_sha256: reference.config.fingerprint,
      report_toolchain: digest('1'), context_toolchain: digest('4'), source_marker_sha256: digest('5'),
      compiled_env_fingerprint: digest('6'), expo_config_fingerprint: digest('7'),
      ...(emitted ? {} : { published_run_id: '9'.repeat(32), published_report_sha256: digest('8'),
        published_context_sha256: digest('9'), live_marker_sha256: digest('a') }),
      previous_envelope: { 'total.raw': 1010000, 'total.gzip': 355000, 'all.raw': 1010000, 'all.gzip': 355000, 'all.files': 3 } }
    previous.anchors[variant] = { ...anchor, standing_receipt_sha256: digest('b') }
    const generated = '2027-03-20T12:00:00.000Z'
    const report = { ...reference, sha: 'c'.repeat(40), generated_at: generated, build_run_id: (emitted ? 'd' : 'e').repeat(32),
      growth: g.evaluateGrowth({ policy: previous, variant, reference, identity: anchor, current: g.extractMetrics(reference.measurements),
        now: Date.parse(generated), ...context, standingProof: () => true }) }
    reports[variant] = report
    anchors[variant] = { ...anchor, epoch: '2027-03-20', source_sha: report.sha, run_id: report.build_run_id,
      generated_at: generated, reviewed_by: reviewer, previous_envelope: { ...anchor.previous_envelope } }
  }
  const previousBytes = Buffer.from(JSON.stringify(previous))
  const policy: Record<string, any> = { ...previous, anchors, epoch: '2027-03-20',
    renewal: renewalReceipt(previousBytes, anchors, owner, reviewer) }
  const published = { ...reports[off], build_run_id: anchors[off].published_run_id }
  return { previousBytes, references, policy, reports, published, budgetBytes, standingProof: () => true, context, now }
}

describe('reviewed renewal from a standing carry (#5311)', () => {
  it('can use an already accepted pair after expiry without replenishing the consumed allowance', () => {
    const f = fixture()
    expect(() => verifyPair(f)).not.toThrow()
    const anchor = f.policy.anchors[off]
    const reference = f.reports[off]
    const evaluated = g.evaluateGrowth({ policy: f.policy, variant: off, reference, identity: anchor, ...context, now: f.now,
      current: { ...g.extractMetrics(reference.measurements), 'total.raw': 1010001 } })
    expect(evaluated.pass).toBe(false)
    expect(evaluated.metrics['total.raw']).toMatchObject({ limit: 1010000, remaining: -1 })
  })
  it.each(['missing carry','inflated carry','forged limit','grants','transition','same run','compressor','missing growth',
    'wrong previous receipt','changed owner','forged receipt','standing proof','stale publication','stale measurement','one variant'])('rejects %s', reason => {
    const f = fixture()
    const { policy, reports, published } = f
    const anchor = policy.anchors[off]
    switch (reason) {
      case 'missing carry': delete anchor.previous_envelope; break
      case 'inflated carry': anchor.previous_envelope['total.raw']++; break
      case 'forged limit':
        anchor.previous_envelope['total.raw']++
        reports[off].growth.metrics['total.raw'].limit++
        reports[off].growth.metrics['total.raw'].remaining++
        break
      case 'grants': policy.grants = [{ task: 1 }]; break
      case 'transition': policy.context_transitions = [{ reviewed_at: '2026-12-25' }]; break
      case 'same run': published.build_run_id = anchor.published_run_id = anchor.run_id; break
      case 'compressor': reports[on].toolchain = { ...reports[on].toolchain, versions: { ...versions, zlib: '2' } }; break
      case 'missing growth': delete reports[on].growth; break
      case 'standing proof': f.standingProof = () => false; break
      case 'stale publication': published.generated_at = '2026-12-24T12:00:00.000Z'; break
      case 'stale measurement': f.now += g.MAX_AGE_MS; break
      case 'one variant': delete policy.anchors[on]; break
    }
    policy.renewal = renewalReceipt(f.previousBytes, policy.anchors, owner, reviewer)
    if (reason === 'forged receipt') policy.renewal.receipt_sha256 = digest('0')
    if (reason === 'changed owner') policy.renewal.owner = 'someone-else'
    if (reason === 'wrong previous receipt') policy.renewal.previous_policy_sha256 = digest('0')
    expect(() => verifyPair(f)).toThrow()
  })
  it('requires a receipt based on historical Git enrollment before trusting any optional growth fields', () => {
    const policy = fixture().policy
    delete policy.renewal
    const result = runIsolatedGit(['rev-parse', 'HEAD'], process.cwd())
    expect(result.status).toBe(0)
    policy.anchors[off].source_sha = result.stdout.trim()
    delete policy.anchors[off].previous_envelope
    expect(() => verifyPortableRenewal(process.cwd(), policy, Date.now())).toThrow('missing renewal receipt')
  })
  it('refuses self-review and unknown flags, never writes the policy or prints private paths', () => {
    const f = fixture()
    expect(() => renewalReceipt(f.previousBytes, f.policy.anchors, owner, owner.toUpperCase())).toThrow()
    const file = path.resolve(g.POLICY_PATH)
    const before = fs.readFileSync(file)
    const args = ['scripts/prepare-bundle-growth-renewal.js', '--off-dry', '/private/sensitive', '--off-published', 'missing',
      '--on', 'missing', '--owner', owner, '--reviewer', reviewer]
    expect(runNodeCli([...args, '--update']).status).toBe(2)
    const denied = runNodeCli(args)
    expect(denied.status).toBe(1)
    expect(denied.stdout).toBe('')
    expect(denied.stderr).not.toContain('sensitive')
    expect(fs.readFileSync(file).equals(before)).toBe(true)
  })
})
