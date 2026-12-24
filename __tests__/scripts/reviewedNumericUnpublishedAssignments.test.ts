/** @jest-environment node */
const fs = require('node:fs')
const path = require('node:path')
const childProcess = require('node:child_process')
const { createHash } = require('node:crypto')
const recovery = require('../../scripts/lib/reviewedNumericUnpublishedAssignments')
const policy = require('../../scripts/lib/granularNumericReleasePolicy')
const { verifySkippedUnbound } = require('../../scripts/lib/granularNumericLineage')
const { ACCEPTED, SKIPPED, FILE, readReviewBytes, validateRegistrySnapshot, verifyRegistryBytes,
  verifyRecoveryHistory, verifyReviewedUnpublishedAssignments, isRecoverySegment } = recovery
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
const sha = (c: string) => c.repeat(40)
const reviewedBytes = fs.readFileSync(path.resolve(__dirname,'../..',FILE))
const reviewed = readReviewBytes(reviewedBytes)

// Synthetic in-memory shape fixture only. It is not the authenticated registry
// observation; the public verifier cannot use it without the exact real digest.
const previousAcceptedSha = '7483efad70cded933cc773c47d3288f17b88a8c2'
const registryFixture = () => ({
  schema:'reviewed-authoritative-code-receipt-read-v1',observed_at:reviewed.registry_observed_at,
  server_backend_sha:reviewed.registry_server_backend_sha,publication_helper_sha256:reviewed.registry_publication_helper_sha256,
  receipts_regular_dir:true,current_sha:ACCEPTED,
  release_records:[{sha:ACCEPTED,receipt_exists:true,receipt_lexists:true,release_exists:true,schema_version:2,mode:'code',
    state:'finalized',previous:previousAcceptedSha,restore:previousAcceptedSha,
    receipt_sha256:reviewed.registry_accepted_receipt_sha256},
  ...SKIPPED.map((s: string) => ({sha:s,receipt_exists:false,receipt_lexists:false,release_exists:false}))],
})

// Test only the history predicate with synthetic policies. The committed-record
// gate separately fixes every real policy hash and prevents the fixture entering
// the release path. No test creates a private on-disk proof or published marker.
function historyFixture() {
  const oldRef = Buffer.from('synthetic prior descriptor'), newRef = Buffer.from('synthetic elected descriptor')
  const baseBytes = Buffer.from('synthetic base policy bytes')
  const rows = SKIPPED.map((s: string,index: number) => ({...reviewed.skipped_newest_first[index],sha:s,
    policy_sha256:hash(Buffer.from(s)),reference_sha256:hash(oldRef)}))
  const review = {...reviewed,accepted_base_policy_sha256:hash(baseBytes),accepted_base_reference_sha256:hash(oldRef),
    recovery_reference_sha256:hash(newRef),skipped_newest_first:rows}
  jest.spyOn(policy,'validateCommittedPolicyAt').mockReturnValue({bound:true,policyBytes:baseBytes,referenceBytes:oldRef})
  const read = jest.spyOn(policy,'readCommittedPolicyAt').mockImplementation((...args: any[]) => {
    const s = args[1], row = rows.find((r: any) => r.sha === s)
    return {bound:row.bound,policyBytes:Buffer.from(s),referenceBytes:oldRef,
      policy:{release_tree_sha256:row.declared_tree_sha256}}
  })
  const fingerprint = jest.spyOn(policy,'fingerprintReleaseTree').mockImplementation((...args: any[]) =>
    rows.find((r: any) => r.sha === args[1]).actual_tree_sha256)
  const git = jest.spyOn(childProcess,'execFileSync').mockReturnValue(Buffer.alloc(0))
  return {review,read,fingerprint,git,binding:{bound:true,referenceBytes:newRef},current:sha('c')}
}

describe('reviewed one-time unpublished assignment recovery', () => {
  afterEach(() => jest.restoreAllMocks())

  it('pins the exact reviewed config; changing even one byte is rejected', () => {
    expect(readReviewBytes(reviewedBytes)).toEqual(reviewed)
    expect(reviewed.skipped_newest_first.map((r: any) => r.bound)).toEqual([true,true,false])
    expect(() => readReviewBytes(Buffer.concat([reviewedBytes,Buffer.from(' ')]))).toThrow()
    expect(() => readReviewBytes(Buffer.from(JSON.stringify({...reviewed,registry_read_sha256:'0'.repeat(64)})))).toThrow()
  })

  it('selects only the one historical segment and does not change ordinary unbound checks', () => {
    expect(isRecoverySegment(SKIPPED,ACCEPTED)).toBe(true)
    expect(isRecoverySegment([SKIPPED[0]],ACCEPTED)).toBe(true) // must fail closed in exact history check
    expect(isRecoverySegment(SKIPPED,sha('a'))).toBe(false)
    expect(isRecoverySegment([sha('a')],ACCEPTED)).toBe(false)
    const ref = Buffer.from('ordinary synthetic descriptor')
    jest.spyOn(childProcess,'execFileSync').mockReturnValue(Buffer.alloc(0))
    jest.spyOn(policy,'readCommittedPolicyAt').mockReturnValue({bound:true,referenceBytes:ref})
    expect(() => verifySkippedUnbound('/fixture',[sha('a')],ref,sha('b'),sha('c'))).toThrow()
  })

  it('checks exact registry state and refuses substituted digest, published candidates and incomplete registry', () => {
    const synthetic = registryFixture()
    expect(() => validateRegistrySnapshot(synthetic,reviewed)).not.toThrow()
    // Even a semantically matching synthetic fixture with different bytes is not
    // the reviewed observation. Append an explicit test-only marker.
    expect(() => verifyRegistryBytes(Buffer.from(JSON.stringify({...synthetic,test_only:true})),reviewed)).toThrow()
    for (const bad of [
      {...synthetic,receipts_regular_dir:false}, {...synthetic,current_sha:SKIPPED[0]},
      {...synthetic,release_records:synthetic.release_records.slice(0,3)},
      {...synthetic,release_records:[{...synthetic.release_records[0],state:'active'},...synthetic.release_records.slice(1)]},
      {...synthetic,release_records:[synthetic.release_records[0],{...synthetic.release_records[1],receipt_exists:true},...synthetic.release_records.slice(2)]},
      {...synthetic,release_records:[synthetic.release_records[0],{...synthetic.release_records[1],receipt_lexists:true},...synthetic.release_records.slice(2)]},
    ]) expect(() => validateRegistrySnapshot(bad,reviewed)).toThrow()
  })

  it('requires all exact skipped assignments, newest first, and a distinct future bound current source', () => {
    const f = historyFixture()
    const verify = (history: string[] = SKIPPED,binding = f.binding,previous = ACCEPTED,current = f.current) =>
      verifyRecoveryHistory('/fixture',f.review,history,binding,previous,current)
    expect(() => verify()).not.toThrow()
    expect(f.git.mock.calls.map((c: any[]) => c[1])).toEqual([
      ['merge-base','--is-ancestor',ACCEPTED,SKIPPED[2]],['merge-base','--is-ancestor',SKIPPED[2],SKIPPED[1]],
      ['merge-base','--is-ancestor',SKIPPED[1],SKIPPED[0]],['merge-base','--is-ancestor',SKIPPED[0],f.current],
    ])
    for (const bad of [[...SKIPPED].reverse(),SKIPPED.slice(1),[sha('d'),...SKIPPED],[...SKIPPED,sha('d')]])
      expect(() => verify(bad)).toThrow()
    expect(() => verify(SKIPPED,{...f.binding,bound:false})).toThrow()
    expect(() => verify(SKIPPED,{...f.binding,referenceBytes:Buffer.from('wrong reference')})).toThrow()
    expect(() => verify(SKIPPED,f.binding,sha('d'))).toThrow()
    expect(() => verify(SKIPPED,f.binding,ACCEPTED,SKIPPED[0])).toThrow()
  })

  it('rejects changed source binding, tree or broken ancestry; a missing committed receipt is not allowed', () => {
    const f = historyFixture()
    const verify = () => verifyRecoveryHistory('/fixture',f.review,SKIPPED,f.binding,ACCEPTED,f.current)
    const impl = f.read.getMockImplementation()
    f.read.mockImplementation((...args: any[]) => ({...impl(...args),bound:!impl(...args).bound}))
    expect(verify).toThrow()
    f.read.mockImplementation(impl)
    f.fingerprint.mockReturnValue('f'.repeat(64))
    expect(verify).toThrow()
    f.git.mockImplementation(() => { throw new Error('not an ancestor') })
    expect(verify).toThrow()
    f.git.mockReturnValue(Buffer.alloc(0))
    expect(() => verifyReviewedUnpublishedAssignments({root:'/fixture',canonicalRoot:'/fixture',history:SKIPPED,
      currentBinding:f.binding,previousSha:ACCEPTED,currentSha:f.current})).toThrow()
  })
})

describe('reviewed historical side-merge row', () => {
  const sideSha = '906b3a7ca6d50873dc0fbba9d06b2e8205e7b06b'
  const previousSha = '82e9a2f0dc9b0a23ae5fc86391d3903467ce0bd5'
  const acceptedLaterSha = '7483efad70cded933cc773c47d3288f17b88a8c2'
  afterEach(() => jest.restoreAllMocks())

  it('does not alter unknown rows and fails closed on a duplicate or misplaced reviewed row', () => {
    const ordinary = [sha('a'),sha('b'),sha('c')]
    expect(recovery.reconcileReviewedSideHistory('/fixture','/fixture',ordinary)).toBe(ordinary)
    for (const bad of [[sideSha,previousSha],[acceptedLaterSha,sideSha,previousSha,sideSha],[acceptedLaterSha,sideSha,sha('d'),previousSha]])
      expect(() => recovery.reconcileReviewedSideHistory('/fixture','/fixture',bad)).toThrow()
  })

  it('rejects a synthetic or altered registry receipt regardless of claimed absence', () => {
    expect(() => recovery.validateSideRegistryBytes(Buffer.from(JSON.stringify({
      schema:'reviewed-authoritative-side-merge-read-v1',side_sha:sideSha,
      current_sha:ACCEPTED,receipt_exists:false,receipt_lexists:false,release_exists:false,
    })))).toThrow()
  })

  it('requires exact side-merge parents before registry checks', () => {
    jest.spyOn(childProcess,'execFileSync').mockReturnValue(Buffer.from([sideSha,sha('d'),previousSha].join(' ')))
    expect(() => recovery.validateSideHistory('/fixture',[acceptedLaterSha,sideSha,previousSha])).toThrow()
  })
})
