/** @jest-environment node */
export {}
const proof = require('../../scripts/lib/reviewedNumericV29FinalProof')
const sha = (c: string) => c.repeat(64)
const source = 'a'.repeat(40), tree = 'b'.repeat(40)
describe('V29 successor independent final proof fixture contracts', () => {
  const begin = '2026-12-31T02:00:00Z', end = '2026-12-31T02:05:00Z'
  it('pins real source/scope/evidence independent body and refuses self-review or publication claim', () => {
    const expected = { source_sha: source, source_tree: tree, scope_sha256: sha('c'), binding_sha256: sha('d') }
    const body = { schema: 'reviewed-v29-successor-independent-proof-v1', status: 'PASS_ACTUAL_OBSERVATION_ONLY',
      ...expected, prepared_by: 'fixture author', reviewed_by: 'fixture reviewer', reviewed_at: '2026-12-31T02:03:00Z', no_publication_claim: true }
    expect(() => proof.validateIndependentReview(body, expected, begin, end)).not.toThrow()
    for (const change of [{ reviewed_by: body.prepared_by }, { binding_sha256: sha('e') }, { source_sha: 'f'.repeat(40) },
      { no_publication_claim: false }, { reviewed_at: '2026-12-31T02:06:00Z' }]) {
      expect(() => proof.validateIndependentReview({ ...body, ...change }, expected, begin, end)).toThrow()
    }
  })
  it('pins independently observed ordinary owner ref, process identity and clock (not host-heavy lease)', () => {
    const owner = { remote_owner_token: 'c'.repeat(40), owner_pid: 123, owner_start_identity: 'fixture start',
      owner_root: '/fixture/owner', source_sha: source, source_tree: tree, lease_dev: 1, lease_ino: 2, lease_uid: 501,
      fresh_window: { observed_start_at: begin, observed_end_at: end } }
    const expected = { lease_file: '/fixture/owner.git/refs/worktree/release-owner' }
    const body = { schema: 'reviewed-v29-successor-owner-process-lease-v1', lease_file: expected.lease_file,
      lease_metadata: [1,2,501,20,33152,1,41,1,2], owner_token: owner.remote_owner_token,
      owner_pid: owner.owner_pid, owner_start_identity: owner.owner_start_identity, owner_process_cwd: owner.owner_root,
      observed_at: '2026-12-31T02:02:00Z', source_sha: source, source_tree: tree }
    expect(() => proof.validateLeaseProof(body, owner, expected)).not.toThrow()
    for (const change of [{ owner_pid: 999 }, { owner_start_identity: 'reused PID' }, { lease_metadata: [1,3,501,20,33152,1,41,1,2] },
      { lease_file: '/fixture/host-heavy.lock' }, { observed_at: '2026-12-31T02:06:00Z' }]) {
      expect(() => proof.validateLeaseProof({ ...body, ...change }, owner, expected)).toThrow()
    }
  })
  it('requires exact frozen-install lifecycle and actual reviewed command output bindings', () => {
    const expected = { source_sha: source, source_tree: tree, dependency_root: '/fixture/final/node_modules',
      lock_sha256: sha('a'), audit_policy_sha256: sha('b'), manifest_sha256: sha('c'), integrity_sha256: sha('d'),
      context_toolchain: sha('e'), report_toolchain: sha('f'), install_command_sha256: sha('1'),
      postinstall_command_sha256: sha('2'), install_log_sha256: sha('3'), install_exit_sha256: sha('4') }
    const lifecycle = { schema: 'reviewed-v29-successor-frozen-install-lifecycle-v1', ...expected,
      started_at: begin, finished_at: end, exit_code: 0 }
    expect(() => proof.validateInstallLifecycle(lifecycle, expected, begin, end)).not.toThrow()
    for (const change of [{ exit_code: 1 }, { integrity_sha256: sha('0') }, { lock_sha256: sha('0') },
      { dependency_root: '/fixture/old/node_modules' }, { finished_at: '2026-12-31T02:06:00Z' }]) {
      expect(() => proof.validateInstallLifecycle({ ...lifecycle, ...change }, expected, begin, end)).toThrow()
    }
    const command = { schema: 'reviewed-v29-successor-frozen-command-v1', argv_sha256: sha('1'), stdout_sha256: sha('2'),
      stderr_sha256: sha('3'), started_at: begin, finished_at: end, exit_code: 0 }
    expect(() => proof.validateCommandTerminal(command, sha('1'), sha('2'), begin, end)).not.toThrow()
    expect(() => proof.validateCommandTerminal({ ...command, stdout_sha256: sha('0') }, sha('1'), sha('2'), begin, end)).toThrow()
  })
})

describe('real report toolchain calculation fixture', () => {
  it('preserves actual legacy serialization order, changes with the lock, and rejects missing version', () => {
    const versions = { node: '22.24.0', expo: '58.0.21', metro: '0.87.1', zlib: '1.4-02826db', brotli: '1.1.0' }
    expect(proof.reportToolchainFingerprint(versions, '2a9a5e0e9dc95d7e8524c99546f36aa961f4f5adbc6cd22e21ff14e7f7d8aa66'))
      .toBe('3fd7dc285b8d195fe3cadf9fa373f9d3bcf065af45073a4a1a0e22a2f5fab17c')
    expect(proof.reportToolchainFingerprint(versions, sha('a'))).not.toBe(proof.reportToolchainFingerprint(versions, sha('b')))
    expect(() => proof.reportToolchainFingerprint({...versions, node: undefined}, sha('a'))).toThrow()
  })
})
