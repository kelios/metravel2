/** @jest-environment node */
export {}
const s = require('../../scripts/lib/reviewedNumericUnpublishedV29Successor')
const sha = (c: string) => c.repeat(64)
const candidate = 'a'.repeat(40)
const forwardParentSha = '8291247a5908cd55c71e8fa850a87eb4d61ab4f2'
const secondForwardParentSha = 'aeabb62fb9762d4a8e19320dafbeb3f0da1e953f'
const thirdForwardParentSha = '1fed147c347b23a3a049fc2cab7b25271ee42e80'
const fourthForwardParentSha = '176842cde5d4c2b155d5e397784b77a7b4a8d3d6'
const fifthForwardParentSha = '021f7adbd1915ad25ee76d3f92ab629258081cdb'
const sixthForwardParentSha = 'ba02692e8d73b5b6591da33cba06bb58845979a8'
describe('exact unpublished V29 successor source contract (fixture only)', () => {
  const history = {
    history: [s.V29, s.C67], previousSha: s.ACCEPTED, currentSha: candidate,
    parents: [candidate, s.V29], policyHistory: [candidate, s.V29, s.C67, s.ACCEPTED],
    changedPaths: ['yarn.lock', 'config/reviewed-numeric-dependency-transition.json'],
    allowedPaths: ['config/reviewed-numeric-dependency-transition.json', 'yarn.lock'],
  }
  it('only admits the exact direct child and both unpublished ancestors in the pure shape validator', () => {
    expect(s.isRecoverySegment(history.history)).toBe(true)
    expect(() => s.validateHistory(history)).not.toThrow()
    for (const change of [{ history: [s.C67] }, { history: [s.V29, s.C67, candidate] },
      { parents: [candidate, s.C67] }, { previousSha: s.V29 }, { allowedPaths: [] },
      { changedPaths: [...history.changedPaths, 'arbitrary.ts'] }, { changedPaths: ['yarn.lock', 'yarn.lock'] },
      { policyHistory: [...history.policyHistory, s.C67] }, { policyHistory: [...history.policyHistory, 'bad'] },
      { policyHistory: [...history.policyHistory, ...Array.from({ length: 126 }, (_, i) => (i + 1).toString(16).padStart(40, '0'))] }]) {
      expect(() => s.validateHistory({ ...history, ...change })).toThrow()
    }
    expect(() => s.verifyReviewedUnpublishedV29Successor({})).toThrow()
  })
  it('admits only the exact pushed-but-unpublished forward parent in the shape', () => {
    const forward = { ...history, history: [forwardParentSha, s.V29, s.C67], parents: [candidate, forwardParentSha], policyHistory: [candidate, forwardParentSha, s.V29, s.C67, s.ACCEPTED] }
    expect(s.isRecoverySegment(forward.history)).toBe(true)
    expect(() => s.validateHistory(forward)).not.toThrow()
    expect(() => s.validateHistory({ ...forward, parents: [candidate, s.V29] })).toThrow()
    expect(() => s.validateHistory({ ...forward, history: [candidate, s.V29, s.C67] })).toThrow()
    expect(() => s.validateHistory({ ...forward, policyHistory: [candidate, s.V29, s.C67, s.ACCEPTED] })).toThrow()
    const second = {...forward, history:[secondForwardParentSha,...forward.history],parents:[candidate,secondForwardParentSha],policyHistory:[candidate,secondForwardParentSha,...forward.policyHistory.slice(1)]}
    expect(s.isRecoverySegment(second.history)).toBe(true)
    expect(() => s.validateHistory(second)).not.toThrow()
    expect(() => s.validateHistory({...second,parents:forward.parents})).toThrow()
    expect(() => s.validateHistory({...second,history:forward.history})).toThrow()
    const third = {...second,history:[thirdForwardParentSha,...second.history],parents:[candidate,thirdForwardParentSha],policyHistory:[candidate,thirdForwardParentSha,...second.policyHistory.slice(1)]}
    expect(s.isRecoverySegment(third.history)).toBe(true)
    expect(()=>s.validateHistory(third)).not.toThrow()
    expect(()=>s.validateHistory({...third,parents:second.parents})).toThrow()
    expect(()=>s.validateHistory({...third,history:second.history})).toThrow()
    const fourth = {...third,history:[fourthForwardParentSha,...third.history],parents:[candidate,fourthForwardParentSha],policyHistory:[candidate,fourthForwardParentSha,...third.policyHistory.slice(1)]}
    expect(s.isRecoverySegment(fourth.history)).toBe(true)
    expect(()=>s.validateHistory(fourth)).not.toThrow()
    expect(()=>s.validateHistory({...fourth,parents:third.parents})).toThrow()
    expect(()=>s.validateHistory({...fourth,history:third.history})).toThrow()
    const fifth = {...fourth,history:[fifthForwardParentSha,...fourth.history],parents:[candidate,fifthForwardParentSha],policyHistory:[candidate,fifthForwardParentSha,...fourth.policyHistory.slice(1)]}
    expect(s.isRecoverySegment(fifth.history)).toBe(true)
    expect(()=>s.validateHistory(fifth)).not.toThrow()
    expect(()=>s.validateHistory({...fifth,parents:fourth.parents})).toThrow()
    expect(()=>s.validateHistory({...fifth,history:fourth.history})).toThrow()
    const sixth = {...fifth,history:[sixthForwardParentSha,...fifth.history],parents:[candidate,sixthForwardParentSha],policyHistory:[candidate,sixthForwardParentSha,...fifth.policyHistory.slice(1)]}
    expect(s.isRecoverySegment(sixth.history)).toBe(true)
    expect(()=>s.validateHistory(sixth)).not.toThrow()
    expect(()=>s.validateHistory({...sixth,parents:fifth.parents})).toThrow()
    expect(()=>s.validateHistory({...sixth,history:fifth.history})).toThrow()
  })
  it('retains the default 60 minute new independent window; rejects old one-shot and expiry extension', () => {
    const window = { previous_expires_at: '2026-12-31T00:40:20.643831+00:00', observed_start_at: '2026-12-31T00:40:21Z',
      observed_end_at: '2026-12-31T00:50:00Z', reviewed_at: '2026-12-31T00:55:00Z', expires_at: '2026-12-31T01:55:00Z' }
    expect(() => s.validateFreshWindow(window, Date.parse(window.expires_at))).not.toThrow()
    for (const change of [{ expires_at: '2026-12-31T01:55:01Z' },
      { observed_start_at: window.previous_expires_at }, { reviewed_at: '2026-12-31T01:01:00Z' }]) {
      expect(() => s.validateFreshWindow({ ...window, ...change }, Date.parse(window.expires_at))).toThrow()
    }
    expect(() => s.validateFreshWindow(window, Date.parse(window.expires_at) + 1)).toThrow()
  })
  it('rejects either historical unpublished identity becoming present in actual registry shape', () => {
    const absent = (id: string) => ({ sha: id, receipt_exists: false, receipt_lexists: false, release_exists: false, release_lexists: false })
    const bridge = '../web-ssr/current/client'
    const c57Sha = 'b82ffc6930d9706275366d3cdef991fbd014f0d9'
    const yes = (id: string, prior: string, publication: string, receipt: string) => ({
      sha: id, receipt_exists: true, receipt_lexists: true, release_exists: true, release_lexists: true,
      schema_version: 2, mode: 'code', state: 'finalized', previous: prior, restore: prior, publication,
      previous_client: bridge, restore_client: bridge, receipt_sha256: receipt,
    })
    const accepted = yes(s.ACCEPTED, c57Sha, '309b6f35874a7bb6ff543a3b50cf34f7', 'eb10ce41386a1af394b0ad6925b8925a7430b9a7b90391fbf9968542b21eb041')
    const c57PredecessorSha = '56a2f5ae1ac4d117a10b2e10a4e89bd0c1a36983'
    const previous = yes(c57Sha, c57PredecessorSha, '88a0a3a22a0cb47178a166f91bfcdad6', 'e2564d949558e1c211e06935a12ef6791b4cc92c4d2fc5cad2727d804f7cdc19')
    const expected = { server_backend_sha: '1505fc49dce6bed27c040f8c6861af86162381a4', publication_helper_sha256: '56e70c7e224e885591943b22088ddb2ffefef564830c56a11f10ff71dee3470d',
      client_marker_sha256: '771d0795b1e1c7ecc9754fbac3c011971e37d1181a9fd5c57a1e2dd6bd089f41', previous_client_marker_sha256: '21ec4366b7a0d6de24efd818d1b1ff221b59e2451c208b227f226b21564993dd', client_bridge: bridge,
      accepted, previous, observed_start_at: '2026-12-31T00:00:00Z', observed_end_at: '2026-12-31T00:10:00Z' }
    const registry = { schema: 'reviewed-authoritative-code-receipt-read-v29-c67-absence-v1',
      observed_at: '2026-12-31T00:05:00Z', server_backend_sha: expected.server_backend_sha,
      publication_helper_sha256: expected.publication_helper_sha256, receipts_regular_dir: true, current_sha: s.ACCEPTED,
      client_marker_sha256: expected.client_marker_sha256, client_bridge: expected.client_bridge,
      release_records: [accepted, previous, absent(s.C67), absent(s.V29)],
      previous_client_marker_sha256: expected.previous_client_marker_sha256, absence_checked_before_after_stable_metadata: true }
    expect(() => s.validateRegistry(registry, expected)).not.toThrow()
    const forward = { ...registry, schema: 'reviewed-authoritative-code-receipt-read-v29-c67-unpublished-parent-absence-v1', release_records: [...registry.release_records, absent(forwardParentSha)] }
    expect(() => s.validateRegistry(forward, expected, true)).not.toThrow()
    expect(() => s.validateRegistry(registry, expected, true)).toThrow()
    const second = {...forward,schema:'reviewed-authoritative-code-receipt-read-v29-c67-two-unpublished-parents-absence-v1',release_records:[...forward.release_records,absent(secondForwardParentSha)]}
    const secondExpected = {...expected,unpublished_first_parent:absent(forwardParentSha),unpublished_parent:absent(secondForwardParentSha)}
    expect(() => s.validateRegistry(second,secondExpected,'second')).not.toThrow()
    expect(() => s.validateRegistry(forward,secondExpected,'second')).toThrow()
    expect(() => s.validateRegistry({...second,release_records:[...forward.release_records,{...absent(secondForwardParentSha),receipt_lexists:true}]},secondExpected,'second')).toThrow()
    expect(() => s.validateRegistry(second,{...secondExpected,unpublished_parent:absent(forwardParentSha)},'second')).toThrow()
    const third = {...second,schema:'reviewed-authoritative-code-receipt-read-v29-c67-three-unpublished-parents-absence-v1',release_records:[...second.release_records,absent(thirdForwardParentSha)]}
    const thirdExpected={...secondExpected,unpublished_second_parent:absent(secondForwardParentSha),unpublished_parent:absent(thirdForwardParentSha)}
    expect(()=>s.validateRegistry(third,thirdExpected,'third')).not.toThrow()
    expect(()=>s.validateRegistry(second,thirdExpected,'third')).toThrow()
    expect(()=>s.validateRegistry({...third,release_records:[...second.release_records,{...absent(thirdForwardParentSha),release_lexists:true}]},thirdExpected,'third')).toThrow()
    const fourth = {...third,schema:'reviewed-authoritative-code-receipt-read-v29-c67-four-unpublished-parents-absence-v1',release_records:[...third.release_records,absent(fourthForwardParentSha)]}
    const fourthExpected={...thirdExpected,unpublished_third_parent:absent(thirdForwardParentSha),unpublished_parent:absent(fourthForwardParentSha)}
    expect(()=>s.validateRegistry(fourth,fourthExpected,'fourth')).not.toThrow()
    expect(()=>s.validateRegistry(third,fourthExpected,'fourth')).toThrow()
    expect(()=>s.validateRegistry({...fourth,release_records:[...third.release_records,{...absent(fourthForwardParentSha),release_lexists:true}]},fourthExpected,'fourth')).toThrow()
    const fifth = {...fourth,schema:'reviewed-authoritative-code-receipt-read-v29-c67-five-unpublished-parents-absence-v1',release_records:[...fourth.release_records,absent(fifthForwardParentSha)]}
    const fifthExpected={...fourthExpected,unpublished_fourth_parent:absent(fourthForwardParentSha),unpublished_parent:absent(fifthForwardParentSha)}
    expect(()=>s.validateRegistry(fifth,fifthExpected,'fifth')).not.toThrow()
    expect(()=>s.validateRegistry(fourth,fifthExpected,'fifth')).toThrow()
    expect(()=>s.validateRegistry({...fifth,release_records:[...fourth.release_records,{...absent(fifthForwardParentSha),release_lexists:true}]},fifthExpected,'fifth')).toThrow()
    const sixth = {...fifth,schema:'reviewed-authoritative-code-receipt-read-v29-c67-six-unpublished-parents-absence-v1',release_records:[...fifth.release_records,absent(sixthForwardParentSha)]}
    const sixthExpected={...fifthExpected,unpublished_fifth_parent:absent(fifthForwardParentSha),unpublished_parent:absent(sixthForwardParentSha)}
    expect(()=>s.validateRegistry(sixth,sixthExpected,'sixth')).not.toThrow()
    expect(()=>s.validateRegistry(fifth,sixthExpected,'sixth')).toThrow()
    expect(()=>s.validateRegistry({...sixth,release_records:[...fifth.release_records,{...absent(sixthForwardParentSha),release_lexists:true}]},sixthExpected,'sixth')).toThrow()
    expect(() => s.validateRegistry({ ...forward, release_records: [...registry.release_records, { ...absent(forwardParentSha), receipt_exists: true }] }, expected, true)).toThrow()
    const before = Buffer.from(JSON.stringify(registry)), after = Buffer.from(JSON.stringify({ ...registry, observed_at: '2026-12-31T00:06:00Z' }))
    const digest = (raw: Buffer) => require('node:crypto').createHash('sha256').update(raw).digest('hex')
    expect(() => s.validateRegistryPair(before, after, expected, digest(before), digest(after))).not.toThrow()
    expect(() => s.validateRegistryPair(before, after, expected, sha('a'), digest(after))).toThrow()
    expect(() => s.validateRegistryPair(before, before, expected, digest(before), digest(before))).toThrow()
    expect(() => s.validateRegistry({ ...registry, release_records: [accepted, { ...previous, sha: candidate }, absent(s.C67), absent(s.V29)] }, expected)).toThrow()
    for (const i of [2, 3]) {
      const rows = [...registry.release_records]; rows[i] = { ...absent(i === 2 ? s.C67 : s.V29), release_lexists: true }
      expect(() => s.validateRegistry({ ...registry, release_records: rows }, expected)).toThrow()
    }
    expect(() => s.validateRegistry({ ...registry, current_sha: s.V29 }, expected)).toThrow()
    expect(() => s.validateRegistry({ ...registry, server_backend_sha: '3a4ffda96a7688fff7e0e24befd0112a6ecdfd5c' }, expected)).toThrow()
  })
  it('preserves actual old-root identities and requires independently distinct current-root identity', () => {
    const row = (n: number) => ({ root: '/fixture/root'+n, dev: 1, ino: n, uid: 501, gid: 20, mode: 16877,
      integrity_sha256: sha('a'), inventory_sha256: sha(String(n)) })
    const retained = [row(1), row(2)], finalRoot = row(3)
    const input = { retained, before: retained, after: retained, finalRoot, finalObserved: finalRoot }
    expect(() => s.validateRootSeparation(input)).not.toThrow()
    expect(() => s.validateRootSeparation({ ...input, after: [row(1), row(4)] })).toThrow()
    expect(() => s.validateRootSeparation({ ...input, finalObserved: row(4) })).toThrow()
    const nested = { ...finalRoot, root: retained[0].root + '/nested' }
    expect(() => s.validateRootSeparation({ ...input, finalRoot: nested, finalObserved: nested })).toThrow()
    const alias = { ...finalRoot, ino: 2 }
    expect(() => s.validateRootSeparation({ ...input, finalRoot: alias, finalObserved: alias })).toThrow()
  })
  it('appends only two actual dependency toolchain transitions and never resets growth', () => {
    expect(s.R2_CONTEXT_INPUTS.map((row: { path: string }) => row.path)).toEqual([
      'package.json',
      'patches/@expo+cli+58.1.19.patch',
      'patches/@expo+metro-config+58.0.20.patch',
      'patches/@expo+metro-config+58.0.21.patch',
      'patches/@expo+router-server+58.0.20.patch',
      'patches/@expo+router-server+58.0.21.patch',
      'patches/babel-plugin-module-resolver+5.0.3.patch',
      'yarn.lock',
    ])
    const fields = ['context_toolchain', 'report_toolchain']
    const before = { anchors: { unchanged: true }, context_transitions: fields.map(field => ({
      field, to: sha('a'), reviewed_at: '2026-12-30T00:00:00Z',
    })) }
    const expected = Object.fromEntries(fields.map(field => [field, { from: sha('a'), to: sha('b') }]))
    const rows = fields.map(field => ({ task: 1, field, variants: ['assistant-off', 'assistant-on'], from: sha('a'),
      to: sha('b'), base_sha: s.V29, owner: 'fixture author', reviewed_by: 'fixture reviewer', reviewed_at: '2026-12-31T00:00:00Z',
      reason: 'fixture only', inputs: field === 'context_toolchain' ? s.R2_CONTEXT_INPUTS : [{ path: 'yarn.lock', before_sha256: s.HISTORICAL['yarn.lock'] }] }))
    const after = { ...before, context_transitions: [...before.context_transitions, ...rows] }
    expect(() => s.validateGrowthContinuation(before, after, expected)).not.toThrow()
    expect(() => s.validateGrowthContinuation(before, { ...after, anchors: {} }, expected)).toThrow()
    expect(() => s.validateGrowthContinuation(before, { ...after, context_transitions: rows }, expected)).toThrow()
    expect(() => s.validateGrowthContinuation(before, { ...after, context_transitions: [...before.context_transitions, {...rows[0], inputs: [rows[0].inputs.at(-1)]}, rows[1]] }, expected)).toThrow()
  })
  it('requires actual zero high/critical and a matching current named moderate disposition', () => {
    const advisory = { type: 'auditAdvisory', data: { advisory: { github_advisory_id: 'GHSA-ph72-6qx5-m2gq', module_name: 'glob',
      severity: 'moderate', findings: [{ paths: ['fixture>glob'] }] } } }
    const summary = (high: number) => ({ type: 'auditSummary', data: { vulnerabilities: { high, critical: 0, moderate: 1, low: 0 } } })
    const raw = (high: number) => Buffer.from([advisory, summary(high)].map(item => JSON.stringify(item)).join('\n'))
    const log = Buffer.from('yarn audit: OK (high/critical: 0, moderate: 1, low: 0)\n')
    const decision = { advisory: 'GHSA-ph72-6qx5-m2gq', disposition: 'individually_reviewed', actual_paths: ['fixture>glob'],
      reviewed_at: '2026-12-31T00:00:00Z', review_deadline: '2027-01-05',
      independent_review_sha256: sha('a'), actual_evidence_sha256: sha('b') }
    const now = Date.parse('2026-12-31T01:00:00Z')
    expect(() => s.validateAuditTerminal(raw(0), log, '0\n', '0\n', decision, now)).not.toThrow()
    expect(() => s.validateAuditTerminal(raw(1), log, '0\n', '0\n', decision, now)).toThrow()
    expect(() => s.validateAuditTerminal(raw(0), log, '0\n', '0\n', {...decision, actual_paths: []}, now)).toThrow()
    expect(() => s.validateAuditTerminal(raw(0), log, '0\n', '0\n', {...decision, disposition: 'remediated', review_deadline: null}, now)).toThrow()
    expect(() => s.validateAuditTerminal(raw(0), log, '0\n', '0\n', {...decision, review_deadline: '2026-12-30'}, now)).toThrow()
  })

  it('requires exact current hosted green dependency audit, not a prior or skipped success', () => {
    const required = ['commit-identities', 'lint', 'runtime-config-diagnostics', 'dependency-audit', 'agent-tooling', 'smoke-critical', 'quality-summary']
    const optional = ['app-targeted-tests', 'validator-contract-checks', 'e2e-selective', 'schema-contract-checks']
    const candidate = 'a'.repeat(40)
    const run = { headSha: candidate, workflowName: 'CI Smoke', event: 'push', status: 'completed', conclusion: 'success', databaseId: 1,
      jobs: [...required.map((name,index) => ({ name, databaseId: index+2, status: 'completed', conclusion: 'success' })),
        ...optional.map((name,index) => ({ name, databaseId: index+30, status: 'completed', conclusion: 'skipped' }))] }
    expect(() => s.validateCurrentHostedSuccess(run, candidate)).not.toThrow()
    expect(() => s.validateCurrentHostedSuccess({...run, headSha: s.V29}, candidate)).toThrow()
    expect(() => s.validateCurrentHostedSuccess({...run, jobs: run.jobs.map(job => job.name === 'dependency-audit' ? {...job, conclusion: 'skipped'} : job)}, candidate)).toThrow()
    expect(() => s.validateCurrentHostedSuccess({...run, conclusion:'failure'}, candidate)).toThrow()
  })

})
