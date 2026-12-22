import fs from 'node:fs'
import path from 'node:path'
import { makeTempDir, removeDir, runCli, runNodeCli } from './cli-test-utils'

const {
  MAINTENANCE, GRANT_CAP, measurementFingerprint, extractMetrics, evaluateGrowth, resolveContext, readTransitionProof, hash, POLICY_PATH,
} = require('../../scripts/lib/bundleGrowthPolicy')

const now = Date.parse('2026-12-22T13:00:00Z')
const h = (n: string) => n.repeat(64)
const sha = (n: string) => n.repeat(40)
const variant = 'assistant-off'
const budget = { total: { maxRawKB: 2, maxGzipKB: 1 }, all: { maxRawKB: 3, maxFiles: 2 },
  eager: { maxRequests: 10 }, chunks: { entry: { maxBrotliBytes: 123 } }, deferredChunks: ['locale-en'] }
const config = measurementFingerprint(budget)
const makeReport = (id = 'a', on = false) => {
  const total = { raw: 1000000, gzip: 300000, brotli: 200000 }
  const deferred = { raw: 100000, gzip: 30000, brotli: 20000 }
  const all = { raw: total.raw + deferred.raw, gzip: total.gzip + deferred.gzip, brotli: total.brotli + deferred.brotli, files: 2 }
  return {
    sha: sha(id), build_run_id: id.repeat(32), dirty: false, generated_at: '2026-12-22T10:00:00.000Z',
    schema_version: 1, verdict: 'pass', measurement_status: 'complete', errors: [] as string[], breaches: [] as any[],
    config: { fingerprint: h('c') }, toolchain: { fingerprint: h('d') },
    measurements: { total, all, deferred, files: { 'entry-a.js': total, 'locale-en-a.js': deferred },
      eager: { status: 'complete', route_variants: { 'assistant.html': { chunk: 'AssistantScreen', emitted: on, documents: [{ rendered: on, initial_script: on }] } } } },
  }
}
const PATCH = 'patches/expo-router+58.0.28.patch'
function fixture() {
  const reference = makeReport()
  const anchor = {
    epoch: '2026-12-22', source_sha: reference.sha, variant, run_id: reference.build_run_id, generated_at: reference.generated_at,
    kind: 'verified-production', reviewed_by: 'reviewer', report_sha256: h('1'), manifest_sha256: h('2'),
    config_sha256: reference.config.fingerprint, report_toolchain: reference.toolchain.fingerprint,
    measurement_fingerprint: config, compiled_env_fingerprint: h('3'), context_toolchain: h('4'),
    expo_config_fingerprint: h('5'), source_marker_sha256: h('6'), live_marker_sha256: h('7'), published_report_sha256: h('8'), published_context_sha256: h('9'), published_run_id: 'b'.repeat(32),
  }
  const identity = { measurement_fingerprint: config, report_toolchain: h('d'), context_toolchain: h('4'), compiled_env_fingerprint: h('3'), expo_config_fingerprint: h('5') }
  const transition = { task: 5300, field: 'context_toolchain', variants: [variant], from: h('4'), to: h('e'), base_sha: sha('b'),
    owner: 'owner', reviewed_by: 'reviewer', reviewed_at: '2026-12-22T12:00:00Z', reason: 'expo-router relaunch backport',
    inputs: [{ path: PATCH, before_sha256: h('f') }] }
  const policy = { schema_version: 1, epoch: '2026-12-22', maintenance: MAINTENANCE, grant_cap: GRANT_CAP,
    anchors: { [variant]: anchor } as Record<string, any>, grants: [] as any[], context_transitions: [transition] as any[] }
  const current = extractMetrics(reference.measurements)
  const transitionProof = () => ({ [PATCH]: h('f') })
  return { policy, reference, anchor, current, identity: { ...identity, context_toolchain: h('e') }, original: identity, transition, variant,
    isAncestor: (value: string) => /^[ab]{40}$/.test(value), transitionProof, now }
}
const withTransition = (f: ReturnType<typeof fixture>, change: Record<string, unknown>) =>
  ({ ...f, policy: { ...f.policy, context_transitions: [{ ...f.transition, ...change }] } })

describe('reviewed build-context transitions (#5300)', () => {
  it('blocks a changed patch set until a reviewed transition names it', () => {
    const f = fixture()
    const unreviewed = { ...f, policy: { ...f.policy, context_transitions: [] } }
    expect(() => evaluateGrowth(unreviewed)).toThrow('candidate context differs from the enrolled reference (context_toolchain); a reviewed context transition is required')
    expect(() => evaluateGrowth({ ...unreviewed, policy: { ...f.policy, context_transitions: undefined } })).toThrow('context_toolchain')
    expect(evaluateGrowth(f).pass).toBe(true)
    // The previous patch set is no longer the reviewed context of this commit.
    expect(() => evaluateGrowth({ ...f, identity: f.original })).toThrow('context_toolchain')
  })

  it('keeps the anchor envelope: a transition returns no consumed reserve', () => {
    const f = fixture()
    const before = evaluateGrowth({ ...f, identity: f.original, policy: { ...f.policy, context_transitions: [] } })
    const after = evaluateGrowth(f)
    expect(after.anchor_sha).toBe(before.anchor_sha)
    for (const metric of Object.keys(f.current)) {
      expect(after.metrics[metric].baseline).toBe(before.metrics[metric].baseline)
      expect(after.metrics[metric].limit).toBe(before.metrics[metric].limit)
    }
    const grown = { ...f.current, 'total.gzip': f.current['total.gzip'] + MAINTENANCE['total.gzip'] + 1 }
    expect(evaluateGrowth({ ...f, current: grown }).pass).toBe(false)
    expect(evaluateGrowth({ ...f, current: { ...f.current, 'total.gzip': f.current['total.gzip'] + MAINTENANCE['total.gzip'] } }).pass).toBe(true)
  })

  it('carries a lockfile update only on the anchor compressor and never the ancestry', () => {
    const f = fixture()
    const versions = { node: '22.24.0', expo: '58.0.21', metro: '0.87.1', zlib: '1.4', brotli: '1.1.0' }
    const reference = { ...f.reference, toolchain: { ...f.reference.toolchain, versions } }
    const lock = { ...f.transition, field: 'report_toolchain', from: h('d'), to: h('9'), reason: 'expo patch release', inputs: [{ path: 'yarn.lock', before_sha256: h('f') }] }
    const args = { ...f, reference, policy: { ...f.policy, context_transitions: [f.transition, lock] },
      transitionProof: (item: any) => item.field === 'report_toolchain' ? { 'yarn.lock': h('f') } : { [PATCH]: h('f') },
      identity: { ...f.identity, report_toolchain: h('9'), compressor: { ...versions, expo: '58.0.22' } } }
    // A newer bundler is measured as ordinary growth against the same baseline.
    const result = evaluateGrowth(args)
    expect(result.pass).toBe(true)
    expect(result.metrics['total.gzip'].limit).toBe(f.current['total.gzip'] + MAINTENANCE['total.gzip'])
    expect(() => evaluateGrowth({ ...args, policy: { ...f.policy, context_transitions: [f.transition] } })).toThrow('(report_toolchain)')
    // Bytes of another Node, zlib or Brotli are not comparable with the baseline: no receipt helps.
    for (const key of ['node', 'zlib', 'brotli']) {
      expect(() => evaluateGrowth({ ...args, identity: { ...args.identity, compressor: { ...versions, [key]: '99' } } })).toThrow('anchor renewal is required')
    }
    expect(() => evaluateGrowth({ ...args, identity: { ...args.identity, compressor: undefined } })).toThrow('anchor renewal is required')
    expect(() => evaluateGrowth({ ...args, reference: f.reference })).toThrow('anchor renewal is required')
    expect(() => evaluateGrowth(withTransition(f, { field: 'measurement_fingerprint' }))).toThrow('invalid reviewed context transition')
    expect(() => evaluateGrowth({ ...f, isAncestor: (value: string) => value !== f.anchor.source_sha && /^[ab]{40}$/.test(value) })).toThrow('ancestry')
  })

  it('fails closed on an unreviewed, forged, stale or malformed receipt', () => {
    const f = fixture()
    const invalid = 'invalid reviewed context transition'
    for (const [change, message] of [
      [{ reviewed_by: 'owner' }, invalid], [{ reviewed_by: ' ' }, invalid], [{ owner: '' }, invalid], [{ reason: ' ' }, invalid],
      [{ task: 0 }, invalid], [{ task: 1.5 }, invalid], [{ to: f.transition.from }, invalid], [{ to: 'e'.repeat(63) }, invalid],
      [{ base_sha: sha('c') }, invalid], [{ base_sha: 'b'.repeat(39) }, invalid],
      [{ reviewed_at: '2026-12-22T13:00:01Z' }, invalid], [{ reviewed_at: '2026-12-22T09:59:59Z' }, invalid], [{ reviewed_at: 'yesterday' }, invalid],
      [{ variants: [] }, invalid], [{ variants: [variant, variant] }, invalid], [{ variants: [variant, 'assistant-beta'] }, invalid],
      [{ inputs: [] }, invalid], [{ inputs: [{ path: '../yarn.lock', before_sha256: h('f') }] }, invalid],
      [{ inputs: [{ path: '/etc/passwd', before_sha256: h('f') }] }, invalid],
      [{ inputs: [{ path: PATCH, before_sha256: h('f'), after_sha256: h('a') }] }, invalid],
      [{ inputs: [{ path: PATCH, before_sha256: h('f') }, { path: PATCH, before_sha256: h('f') }] }, invalid],
      [{ inputs: [{ env: 'EXPO_PUBLIC_FLAG' }] }, invalid],
      [{ inputs: [{ path: PATCH, before_sha256: h('a') }] }, 'context transition evidence mismatch'],
      [{ inputs: [{ path: 'yarn.lock', before_sha256: h('f') }] }, 'context transition evidence mismatch'],
      [{ inputs: [{ path: 'README.md', before_sha256: h('f') }] }, invalid],
      [{ from: h('a') }, 'does not continue the reviewed chain'],
    ] as Array<[Record<string, unknown>, string]>) {
      expect(() => evaluateGrowth(withTransition(f, change))).toThrow(message)
    }
    expect(() => evaluateGrowth({ ...f, transitionProof: () => null })).toThrow('context transition evidence mismatch')
    expect(() => evaluateGrowth({ ...f, policy: { ...f.policy, context_transitions: [f.transition, f.transition] } })).toThrow('duplicate context transition')
    expect(() => evaluateGrowth({ ...f, policy: { ...f.policy, context_transitions: {} } })).toThrow('invalid policy schema')
    expect(() => evaluateGrowth({ ...f, policy: { ...f.policy, context_transitions: [null] } })).toThrow(invalid)
    expect(() => evaluateGrowth(withTransition(f, { variants: ['assistant-on'] }))).toThrow('context transition without enrolled variant')
  })

  it('refuses a patch or lockfile changed since the anchor but named by no receipt', () => {
    const f = fixture()
    expect(evaluateGrowth({ ...f, changedInputs: () => [PATCH] }).pass).toBe(true)
    expect(() => evaluateGrowth({ ...f, changedInputs: () => [PATCH, 'patches/other+1.0.0.patch'] })).toThrow('not named by a reviewed context transition: patches/other+1.0.0.patch')
  })

  it('applies a receipt only to its own variant and follows a chain in order', () => {
    const f = fixture()
    const on = { ...f.anchor, variant: 'assistant-on', kind: 'canonical-assistant-probe', compiled_env_fingerprint: h('8') }
    const anchors = { ...f.policy.anchors, 'assistant-on': on }
    // A receipt reviewed for the other variant leaves this one unchanged.
    expect(() => evaluateGrowth({ ...f, policy: { ...f.policy, anchors, context_transitions: [{ ...f.transition, variants: ['assistant-on'] }] } })).toThrow('context_toolchain')
    const second = { ...f.transition, task: 5301, from: h('e'), to: h('a'), reason: 'yarn.lock security update', inputs: [{ path: 'yarn.lock', before_sha256: null }] }
    const chained = { ...f, policy: { ...f.policy, context_transitions: [f.transition, second] }, transitionProof: (item: any) => item.task === 5301 ? { 'yarn.lock': null } : { [PATCH]: h('f') } }
    expect(() => evaluateGrowth(chained)).toThrow('context_toolchain')
    expect(evaluateGrowth({ ...chained, identity: { ...f.identity, context_toolchain: h('a') } }).pass).toBe(true)
    expect(() => evaluateGrowth({ ...chained, policy: { ...f.policy, context_transitions: [second, f.transition] } })).toThrow('does not continue the reviewed chain')
    const { effective, reviewed } = resolveContext({ ...chained, anchor: f.anchor })
    expect(effective.context_toolchain).toBe(h('a'))
    expect([...reviewed.context_toolchain]).toEqual([h('4'), h('e'), h('a')])
  })

  it('records only variable names for a compiled-environment change and the public config by file', () => {
    const f = fixture()
    const env = { ...f.transition, field: 'compiled_env_fingerprint', from: h('3'), to: h('a'), inputs: [{ env: 'EXPO_PUBLIC_NEW_FLAG' }] }
    const expo = { ...f.transition, field: 'expo_config_fingerprint', from: h('5'), to: h('b'), inputs: [{ path: 'app.json', before_sha256: h('f') }] }
    const args = { ...f, policy: { ...f.policy, context_transitions: [env, expo] }, transitionProof: () => ({ 'app.json': h('f') }),
      identity: { ...f.original, compiled_env_fingerprint: h('a'), expo_config_fingerprint: h('b') } }
    expect(evaluateGrowth(args).pass).toBe(true)
    for (const inputs of [[{ env: 'expo_public_flag' }], [{ env: 'EXPO_PUBLIC_FLAG', value: 'true' }], [{ path: '.env.prod', before_sha256: null }]]) {
      expect(() => evaluateGrowth({ ...args, policy: { ...f.policy, context_transitions: [{ ...env, inputs }, expo] } })).toThrow('invalid reviewed context transition')
    }
    // app.config.js reads build variables: the public config may follow the environment
    // receipt of the same task and base, and only for a variable that receipt names.
    const byEnv = { ...expo, inputs: [{ env: 'EXPO_PUBLIC_NEW_FLAG' }] }
    const followed = (first: any, second: any) => ({ ...args, policy: { ...f.policy, context_transitions: [first, second] } })
    expect(evaluateGrowth(followed(env, byEnv)).pass).toBe(true)
    expect(evaluateGrowth(followed(byEnv, env)).pass).toBe(true)
    for (const [first, second] of [
      [env, { ...byEnv, inputs: [{ env: 'EXPO_PUBLIC_OTHER' }] }], [env, { ...byEnv, task: 5301 }], [env, { ...byEnv, base_sha: sha('a') }],
      [{ ...env, task: 5301 }, byEnv], [env, { ...byEnv, inputs: [{ env: 'EXPO_PUBLIC_NEW_FLAG', before_sha256: null }] }],
    ]) expect(() => evaluateGrowth(followed(first, second))).toThrow('invalid reviewed context transition')
    // Without the environment receipt the same entry is refused.
    expect(() => evaluateGrowth({ ...args, policy: { ...f.policy, context_transitions: [byEnv] }, identity: { ...f.original, expo_config_fingerprint: h('b') } })).toThrow('invalid reviewed context transition')
    // No other fingerprint can be carried by a bare variable name.
    expect(() => evaluateGrowth({ ...f, policy: { ...f.policy, context_transitions: [env, { ...f.transition, inputs: [{ env: 'EXPO_PUBLIC_NEW_FLAG' }] }] },
      identity: { ...f.identity, compiled_env_fingerprint: h('a') } })).toThrow('invalid reviewed context transition')
  })

  it('accepts a feature grant measured in any reviewed context, not in an unreviewed one', () => {
    const f = fixture(), before = makeReport(), after = { ...makeReport('b'), measurements: { ...makeReport('b').measurements } }
    after.measurements.total = { ...after.measurements.total, raw: 1005000, gzip: 305000 }
    after.measurements.all = { ...after.measurements.all, raw: after.measurements.all.raw + 5000, gzip: after.measurements.all.gzip + 5000 }
    after.measurements.files = { ...after.measurements.files, 'entry-a.js': after.measurements.total }
    const runtime = { passed: true, variant, profile: 'chromium-mobile cold', before_sha: before.sha, after_sha: after.sha, hard_checks: [{ label: 'route eager bytes', actual: 100, limit: 123 }], routes: ['/books'], scenario: 'cold route',
      before: { initial_bytes: 100, interaction_bytes: 200, asset_bytes: 50, requests: 2 }, after: { initial_bytes: 100, interaction_bytes: 300, asset_bytes: 50, requests: 3 } }
    const grant = { task: 5279, owner: 'owner', reviewed_by: 'reviewer', reviewed_at: '2026-12-22T10:30:00Z', reason: 'tested feature', variant,
      source_sha: after.sha, measurement_fingerprint: config, context_toolchain: h('e'), compiled_env_fingerprint: h('3'),
      before_manifest_sha256: h('1'), after_manifest_sha256: h('2'), before_report_sha256: h('a'), after_report_sha256: h('b'),
      runtime_evidence_sha256: h('c'), runtime, before: extractMetrics(before.measurements), after: extractMetrics(after.measurements),
      allocation: { 'total.raw': 5000, 'total.gzip': 5000, 'all.raw': 5000, 'all.gzip': 5000, 'all.files': 0 } }
    const grantProof = () => ({ before, after, runtime, beforeMeasurement: config, afterMeasurement: config, beforeDigest: h('a'), afterDigest: h('b'), runtimeDigest: h('c') })
    expect(evaluateGrowth({ ...f, policy: { ...f.policy, grants: [grant] }, grantProof }).pass).toBe(true)
    expect(() => evaluateGrowth({ ...f, policy: { ...f.policy, grants: [{ ...grant, context_toolchain: h('9') }] }, grantProof })).toThrow('invalid reviewed feature grant')
    // Growth of a dependency update cannot be granted as growth of the feature.
    const lock = { ...f.transition, field: 'report_toolchain', from: h('d'), to: h('9'), inputs: [{ path: 'yarn.lock', before_sha256: h('f') }] }
    const versions = { node: '22.24.0', zlib: '1.4', brotli: '1.1.0' }
    const at = (report: any, fingerprint: string, node = versions.node) => ({ ...report, toolchain: { fingerprint, versions: { ...versions, node } } })
    const updated = (old: any, next: any) => ({ ...f, reference: at(f.reference, h('d')), identity: { ...f.identity, report_toolchain: h('9'), compressor: versions },
      policy: { ...f.policy, context_transitions: [f.transition, lock], grants: [grant] }, transitionProof: () => ({ [PATCH]: h('f'), 'yarn.lock': h('f') }),
      grantProof: () => ({ ...grantProof(), before: old, after: next }) })
    expect(evaluateGrowth(updated(at(before, h('9')), at(after, h('9')))).pass).toBe(true)
    expect(() => evaluateGrowth(updated(at(before, h('d')), at(after, h('9'))))).toThrow('mixes toolchains')
    expect(() => evaluateGrowth(updated(at(before, h('9'), '99'), at(after, h('9'), '99')))).toThrow('mixes toolchains')
  })
})

describe('context transition receipts are prepared read-only from a real probe (#5300)', () => {
  const identity = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid' }
  const git = (cwd: string, args: string[]) => {
    const result = runCli('git', ['-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, env: identity })
    if (result.status !== 0) throw new Error(`git ${args[0]} failed`)
    return result.stdout.trim()
  }
  function repository() {
    const root = makeTempDir('bundle-growth-transition-')
    git(root, ['init', '-q'])
    fs.mkdirSync(path.join(root, 'patches'))
    fs.mkdirSync(path.join(root, 'config'))
    fs.writeFileSync(path.join(root, PATCH), 'old patch\n')
    fs.writeFileSync(path.join(root, 'app.json'), '{"expo":{"version":"1.0.7"}}\n')
    git(root, ['add', '-A']); git(root, ['commit', '-q', '-m', 'anchor'])
    const anchorSha = git(root, ['rev-parse', 'HEAD'])
    fs.writeFileSync(path.join(root, PATCH), 'new patch\n')
    git(root, ['add', '-A']); git(root, ['commit', '-q', '-m', 'patch'])
    const head = git(root, ['rev-parse', 'HEAD'])
    const base = fixture()
    const anchor = { ...base.anchor, source_sha: anchorSha }
    const policy = { ...base.policy, anchors: { [variant]: anchor }, context_transitions: [] as any[] }
    fs.writeFileSync(path.join(root, POLICY_PATH), JSON.stringify(policy))
    const archive = path.join(root, 'archive')
    fs.mkdirSync(archive)
    const context = { schema_version: 1, contract: 'canonical-isolated-ssr-v1', run_id: 'c'.repeat(32), captured_at: '2026-12-22T12:30:00.000Z', env: 'prod',
      source_sha: head, source_dirty: false, browser_input_fingerprint: h('1'),
      layout: { project_root: '/w/deploy-prod', canonical_root: '/w/main', dependency_root: '/w/main/node_modules', expected_project_root: '/w/deploy-prod', expected_dependency_root: '/w/main/node_modules', canonical: true },
      flags: { NODE_ENV: 'production', METRAVEL_WEB_OUTPUT: 'server', EXPO_WEB_BUILD_MINIFY: 'true', EXPO_WEB_BUILD_GENERATE_SOURCE_MAP: 'false', EXPO_PUBLIC_WEB_RUNTIME_SSR: 'true', EXPO_PUBLIC_QUEST_WEB_RUNTIME_SSR: 'true' },
      compiled_env_fingerprint: h('3'), public_env_keys: [], dotenv_fingerprints: [], prod_env_fingerprint: h('2'), budget_fingerprint: h('c'),
      expo_public_config_fingerprint: h('5'), expo_public_config_source: 'computed-expo-config', toolchain_fingerprint: h('e'), node: 'v22.24.0' }
    const base0 = makeReport()
    const versions = { node: '22.24.0', expo: '58.0.21', metro: '0.87.1', zlib: '1.4', brotli: '1.1.0' }
    const report = { ...base0, toolchain: { ...base0.toolchain, versions, lockfile: { name: 'yarn.lock', fingerprint: h('a') } },
      measurements: { ...base0.measurements, named: {}, eager: { ...base0.measurements.eager, source: 'html_routes', raw: 1, gzip: 1, brotli: 1,
        route: 'index.html', requests_route: 'index.html', requests: 1, requests_by_route: {}, payload_routes: {} } }, sha: head, build_run_id: 'c'.repeat(32), verdict: 'fail', measurement_status: 'incomplete',
      breaches: [{ label: 'GROWTH reference unavailable: Bundle growth policy: candidate context differs from the enrolled reference (context_toolchain); a reviewed context transition is required, see docs/WORKFLOW_OPERATIONS.md', actual: null, limit: null, unit: 'unavailable' }] }
    const write = (next: { context?: object, report?: object, manifest?: object } = {}) => {
      const bytes = JSON.stringify(next.report ?? report)
      fs.writeFileSync(path.join(archive, 'budget-report.json'), bytes)
      fs.writeFileSync(path.join(archive, 'manifest.json'), JSON.stringify({ schema_version: 1, contract: 'canonical-isolated-ssr-v1',
        source_sha: (next.report as any)?.sha ?? head, original_exit_code: 1, reference_eligible: false,
        reasons: ['Complete matching budget report unavailable'], report_sha256: hash(bytes), context: next.context ?? context, ...next.manifest }))
    }
    write()
    return { root, archive, anchorSha, head, context, report, write, policy }
  }
  const prepare = (f: ReturnType<typeof repository>, change: Record<string, unknown> = {}) => {
    const { prepareContextTransitions } = require('../../scripts/lib/bundleGrowthEnrollment')
    return prepareContextTransitions({ root: f.root, archive: f.archive, task: 5300, owner: 'owner', reviewedBy: 'reviewer',
      reason: 'expo-router relaunch backport', base: f.anchorSha, inputs: [PATCH], now, ...change })
  }

  it('proposes a receipt that the policy then accepts, bound to the file as it was', () => {
    const f = repository()
    try {
      const receipts = prepare(f)
      expect(receipts).toEqual([{ task: 5300, field: 'context_toolchain', variants: [variant], from: h('4'), to: h('e'), base_sha: f.anchorSha,
        owner: 'owner', reviewed_by: 'reviewer', reviewed_at: new Date(now).toISOString(), reason: 'expo-router relaunch backport',
        inputs: [{ path: PATCH, before_sha256: hash('old patch\n') }] }])
      expect(JSON.parse(fs.readFileSync(path.join(f.root, POLICY_PATH), 'utf8')).context_transitions).toEqual([])
      const isAncestor = (value: string, target = f.head) => runCli('git', ['merge-base', '--is-ancestor', value, target], { cwd: f.root }).status === 0
      const { effective } = resolveContext({ policy: { ...f.policy, context_transitions: receipts }, variant, anchor: f.policy.anchors[variant],
        isAncestor, transitionProof: (item: any) => readTransitionProof(f.root, item), now })
      expect(effective.context_toolchain).toBe(h('e'))
    } finally { removeDir(f.root) }
  })

  it('refuses a probe with any other failure, a dirty or foreign artifact and unexplained inputs', () => {
    const f = repository()
    try {
      const hard = { label: 'entry (brotli bytes)', actual: 2, limit: 1, unit: 'bytes' }
      f.write({ report: { ...f.report, breaches: [...f.report.breaches, hard] } })
      expect(() => prepare(f)).toThrow('probe must fail only for the missing reviewed context transition')
      f.write({ report: { ...f.report, breaches: [hard] } })
      expect(() => prepare(f)).toThrow('probe must fail only')
      f.write({ report: { ...f.report, verdict: 'pass', measurement_status: 'complete', breaches: [] } })
      expect(() => prepare(f)).toThrow('probe must fail only')
      f.write({ report: { ...f.report, dirty: true } })
      expect(() => prepare(f)).toThrow('not a clean canonical production probe')
      f.write({ manifest: { report_sha256: h('0') } })
      expect(() => prepare(f)).toThrow('probe archive is damaged')
      f.write({ manifest: { reasons: ['Report/public file mismatch: entry-a.js'] } })
      expect(() => prepare(f)).toThrow('probe archive is damaged')
      f.write({ context: { ...f.context, layout: { ...f.context.layout, canonical: false } } })
      expect(() => prepare(f)).toThrow('not a clean canonical production probe')
      f.write({ context: { ...f.context, flags: { ...f.context.flags, EXPO_WEB_BUILD_MINIFY: 'false' } } })
      expect(() => prepare(f)).toThrow('not a clean canonical production probe')
      f.write()
      expect(() => prepare(f, { inputs: [] })).toThrow('every changed lockfile and patch must be named')
      expect(() => prepare(f, { inputs: ['app.json'] })).toThrow('every changed lockfile and patch must be named')
      expect(() => prepare(f, { inputs: [PATCH, 'app.json'] })).toThrow('does not belong to a changed context field')
      expect(() => prepare(f, { inputs: [PATCH, 'package.json'] })).toThrow('did not change')
      expect(() => prepare(f, { base: 'c'.repeat(40) })).toThrow('base commit is unavailable')
      f.write({ context: { ...f.context, expo_public_config_fingerprint: h('b') } })
      expect(() => prepare(f)).toThrow('expo_config_fingerprint changed: name the changed tracked files')
      f.write()
      expect(() => prepare(f, { reviewedBy: 'owner' })).toThrow('distinct owner and reviewer')
      expect(() => prepare(f, { base: f.head.slice(0, 12) })).toThrow('full base commit')
      f.write({ context: { ...f.context, compiled_env_fingerprint: h('a') } })
      expect(() => prepare(f)).toThrow('--env-names')
      expect(prepare(f, { envNames: ['EXPO_PUBLIC_NEW_FLAG'] }).map((item: any) => [item.field, item.inputs])).toEqual([
        ['context_toolchain', [{ path: PATCH, before_sha256: hash('old patch\n') }]], ['compiled_env_fingerprint', [{ env: 'EXPO_PUBLIC_NEW_FLAG' }]]])
      // A build variable read by app.config.js moves the public config too: it follows the environment receipt.
      f.write({ context: { ...f.context, compiled_env_fingerprint: h('a'), expo_public_config_fingerprint: h('b') } })
      expect(() => prepare(f)).toThrow('--env-names')
      expect(prepare(f, { envNames: ['EXPO_PUBLIC_NEW_FLAG'] }).map((item: any) => [item.field, item.variants, item.inputs])).toEqual([
        ['context_toolchain', [variant], [{ path: PATCH, before_sha256: hash('old patch\n') }]],
        ['compiled_env_fingerprint', [variant], [{ env: 'EXPO_PUBLIC_NEW_FLAG' }]],
        ['expo_config_fingerprint', [variant], [{ env: 'EXPO_PUBLIC_NEW_FLAG' }]]])
      f.write({ context: { ...f.context, toolchain_fingerprint: h('4') } })
      expect(() => prepare(f)).toThrow('already matches the reviewed policy')
    } finally { removeDir(f.root) }
  })

  it('names the lockfile in both fingerprints it changes', () => {
    const f = repository()
    try {
      fs.writeFileSync(path.join(f.root, 'yarn.lock'), 'expo@58.0.22\n')
      git(f.root, ['add', 'yarn.lock']); git(f.root, ['commit', '-q', '-m', 'lockfile'])
      const head = git(f.root, ['rev-parse', 'HEAD'])
      f.write({ context: { ...f.context, source_sha: head }, report: { ...f.report, sha: head, toolchain: { ...f.report.toolchain, fingerprint: h('7') } } })
      expect(() => prepare(f)).toThrow('every changed lockfile and patch must be named')
      expect(prepare(f, { inputs: [PATCH, 'yarn.lock'] }).map((item: any) => [item.field, item.to, item.inputs])).toEqual([
        ['context_toolchain', h('e'), [{ path: PATCH, before_sha256: hash('old patch\n') }, { path: 'yarn.lock', before_sha256: null }]],
        ['report_toolchain', h('7'), [{ path: 'yarn.lock', before_sha256: null }]]])
    } finally { removeDir(f.root) }
  })

  it('names a removed patch on a version rename and refuses a base that hides an earlier change', () => {
    const f = repository()
    try {
      const renamed = 'patches/expo-router+58.0.29.patch', other = 'patches/other+1.0.0.patch'
      const commit = (message: string) => {
        git(f.root, ['add', 'patches']); git(f.root, ['commit', '-q', '-m', message])
        return git(f.root, ['rev-parse', 'HEAD'])
      }
      fs.renameSync(path.join(f.root, PATCH), path.join(f.root, renamed))
      const middle = commit('rename')
      const probe = (sha1: string) => f.write({ context: { ...f.context, source_sha: sha1 }, report: { ...f.report, sha: sha1 } })
      probe(middle)
      expect(() => prepare(f, { inputs: [renamed] })).toThrow('every changed lockfile and patch must be named')
      expect(prepare(f, { inputs: [PATCH, renamed] })[0].inputs).toEqual([
        { path: PATCH, before_sha256: hash('old patch\n') }, { path: renamed, before_sha256: null }])
      fs.writeFileSync(path.join(f.root, other), 'other\n')
      const last = commit('other')
      probe(last)
      expect(() => prepare(f, { base: middle, inputs: [other] })).toThrow('use an earlier base')
      expect(prepare(f, { inputs: [PATCH, renamed, other] })).toHaveLength(1)
    } finally { removeDir(f.root) }
  })

  it('CLI is read-only, validates its flags and never echoes artifact paths', () => {
    const cli = 'scripts/prepare-bundle-context-transition.js'
    const common = ['--archive', '/private/fixture', '--task', '5300', '--owner', 'owner', '--reviewer', 'reviewer', '--reason', 'reason']
    expect(runNodeCli([cli, ...common]).status).toBe(2)
    expect(runNodeCli([cli, ...common, '--base', 'abc']).status).toBe(2)
    expect(runNodeCli([cli, ...common, '--base', sha('a'), '--unknown']).status).toBe(2)
    expect(runNodeCli([cli, '--archive', '/private/fixture', '--task', '5300', '--owner', 'same', '--reviewer', 'same', '--reason', 'reason', '--base', sha('a')]).status).toBe(2)
    const absent = runNodeCli([cli, ...common, '--base', sha('a'), '--inputs', PATCH])
    expect(absent.status).toBe(1)
    expect(absent.stdout).toBe('')
    expect(absent.stderr).not.toContain('/private/fixture')
  })
})
