/** @jest-environment node */
const fs = require('node:fs')
const path = require('node:path')
const childProcess = require('node:child_process')
const { createHash } = require('node:crypto')
const { makeTempDir, removeDir, writeTextFile } = require('./cli-test-utils')
const recovery = require('../../scripts/lib/reviewedNumericUnpublished809d')
const policy = require('../../scripts/lib/granularNumericReleasePolicy')
const { ACCEPTED, SKIPPED, FILE, readReviewBytes, validateRegistrySnapshot, verifyRegistryBytes,
  verifyRecoveryHistory, verifySkippedDryPair, verifyReviewedUnpublished809d, isRecoverySegment } = recovery
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
const sha = (c: string) => c.repeat(40)
const reviewedBytes = fs.readFileSync(path.resolve(__dirname,'../..',FILE))
const reviewed = readReviewBytes(reviewedBytes)

function registryFixture() {
  return {
    schema:'reviewed-authoritative-code-receipt-read-v1',observed_at:reviewed.registry_observed_at,
    server_backend_sha:reviewed.registry_server_backend_sha,publication_helper_sha256:reviewed.registry_publication_helper_sha256,
    receipts_regular_dir:true,current_sha:ACCEPTED,
    release_records:[{sha:ACCEPTED,receipt_exists:true,receipt_lexists:true,release_exists:true,schema_version:2,mode:'code',
      state:'finalized',previous:reviewed.accepted_previous_sha,restore:reviewed.accepted_previous_sha,
      receipt_sha256:reviewed.registry_accepted_receipt_sha256},
    {sha:SKIPPED,receipt_exists:false,receipt_lexists:false,release_exists:false,release_lexists:false}],
  }
}
function historyFixture() {
  const oldRef = Buffer.from('synthetic prior descriptor'), newRef = Buffer.from('synthetic recovery descriptor')
  const triage = Buffer.from('synthetic exact triage')
  const baseBytes = Buffer.from('synthetic base binding'), skipBytes = Buffer.from('synthetic skipped binding')
  const base = {bound:true,policyBytes:baseBytes,referenceBytes:oldRef,policy:{release_tree_sha256:reviewed.accepted_tree_sha256}}
  const skipped = {bound:true,policyBytes:skipBytes,referenceBytes:newRef,policy:{release_tree_sha256:reviewed.skipped_tree_sha256}}
  const review = {...reviewed,accepted_policy_sha256:hash(baseBytes),accepted_reference_sha256:hash(oldRef),
    skipped_policy_sha256:hash(skipBytes),recovery_reference_sha256:hash(newRef),audit_triage_sha256:hash(triage)}
  const current = sha('c')
  const history = jest.spyOn(policy,'policyHistory').mockReturnValue([current,SKIPPED,ACCEPTED])
  const bindingRead = jest.spyOn(policy,'validateCommittedPolicyAt').mockImplementation((...args: any[]) => {
    if (args[1] === ACCEPTED) return base
    if (args[1] === SKIPPED) return skipped
    throw new Error('unexpected revision')
  })
  const paths = [
    '__tests__/scripts/reviewedNumericUnpublished809d.test.ts', 'config/granular-numeric-policy.json', FILE,
    'docs/GRANULAR_NUMERIC_RELEASE.md', 'scripts/lib/granularNumericLineage.js',
    'scripts/lib/granularNumericReleasePolicy.js', 'scripts/lib/reviewedNumericUnpublished809d.js', 'scripts/yarn-audit-accepted.json',
  ]
  const goodGit = (...args: any[]) => {
    const command = args[1]
    if (command[0] === 'rev-list') return Buffer.from(`${current} ${SKIPPED}\n`)
    if (command[0] === 'diff') return Buffer.from(paths.join('\0')+'\0')
    if (command[0] === 'show') return triage
    if (command[0] === 'merge-base') return Buffer.alloc(0)
    throw new Error('unexpected git request')
  }
  const git = jest.spyOn(childProcess,'execFileSync').mockImplementation(goodGit)
  return {review,base,skipped,history,bindingRead,git,goodGit,binding:{bound:true,referenceBytes:newRef},current}
}
describe('reviewed one-time unpublished 809d bound assignment', () => {
  afterEach(() => jest.restoreAllMocks())
  it('pins exactly one config and detects the target even in a contaminated segment', () => {
    expect(readReviewBytes(reviewedBytes)).toEqual(reviewed)
    expect(() => readReviewBytes(Buffer.concat([reviewedBytes,Buffer.from(' ')]))).toThrow()
    expect(() => readReviewBytes(Buffer.from(JSON.stringify({...reviewed,registry_read_sha256:'0'.repeat(64)})))).toThrow()
    expect(isRecoverySegment([SKIPPED])).toBe(true)
    expect(isRecoverySegment([sha('a'),SKIPPED])).toBe(true)
    expect(isRecoverySegment([sha('a')])).toBe(false)
    expect(isRecoverySegment([])).toBe(false)
  })
  it('requires an authenticated exact registry snapshot, no skipped receipt or dangling release', () => {
    const fixture = registryFixture()
    expect(() => validateRegistrySnapshot(fixture,reviewed)).not.toThrow()
    expect(() => verifyRegistryBytes(Buffer.from(JSON.stringify({...fixture,test_only:true})),reviewed)).toThrow()
    const [accepted,skipped] = fixture.release_records
    const bad = [
      {...fixture,current_sha:SKIPPED}, {...fixture,receipts_regular_dir:false}, {...fixture,release_records:[accepted]},
      {...fixture,release_records:[{...accepted,state:'active'},skipped]},
      {...fixture,release_records:[{...accepted,restore:SKIPPED},skipped]},
      ...['receipt_exists','receipt_lexists','release_exists','release_lexists'].map(key => ({...fixture,release_records:[accepted,{...skipped,[key]:true}]})),
      {...fixture,release_records:[accepted,{sha:SKIPPED,receipt_exists:false,receipt_lexists:false,release_exists:false}]},
    ]
    for (const observed of bad) expect(() => validateRegistrySnapshot(observed,reviewed)).toThrow()
  })
  it('accepts only exact skipped history and actual committed history prefix', () => {
    const f = historyFixture()
    const verify = (history: string[] = [SKIPPED],binding = f.binding,previous = ACCEPTED,current = f.current) =>
      verifyRecoveryHistory('/fixture',f.review,history,binding,previous,current)
    expect(() => verify()).not.toThrow()
    expect(f.git.mock.calls.map((c: any[]) => c[1])).toEqual([
      ['merge-base','--is-ancestor',ACCEPTED,SKIPPED],['merge-base','--is-ancestor',SKIPPED,f.current],
      ['rev-list','--parents','-n1',f.current],['diff','--name-only','--no-renames','-z',SKIPPED,f.current],['show',`${f.current}:scripts/yarn-audit-accepted.json`],
    ])
    for (const bad of [[],[SKIPPED,sha('a')],[sha('a'),SKIPPED],[SKIPPED,SKIPPED]]) expect(() => verify(bad)).toThrow()
    expect(() => verify([SKIPPED],f.binding,sha('a'))).toThrow()
    expect(() => verify([SKIPPED],f.binding,ACCEPTED,SKIPPED)).toThrow()
    expect(() => verify([SKIPPED],{...f.binding,bound:false})).toThrow()
    expect(() => verify([SKIPPED],{...f.binding,referenceBytes:f.base.referenceBytes})).toThrow()
    f.history.mockReturnValue([f.current,sha('a'),SKIPPED,ACCEPTED])
    expect(() => verify()).toThrow()
    f.history.mockReturnValue([f.current,SKIPPED,sha('a'),ACCEPTED])
    expect(() => verify()).toThrow()
  })
  it('rejects any non-direct successor, extra source path or altered triage bytes', () => {
    const f = historyFixture()
    const verify = () => verifyRecoveryHistory('/fixture',f.review,[SKIPPED],f.binding,ACCEPTED,f.current)
    const malformed = [
      ['rev-list',Buffer.from(`${f.current} ${SKIPPED} ${sha('a')}\n`)],
      ['diff',Buffer.from('app/index.tsx\0')],
      ['show',Buffer.from('different audit triage')],
    ] as const
    for (const [command,bad] of malformed) {
      f.git.mockImplementation((...args: any[]) => args[1][0] === command ? bad : f.goodGit(...args))
      expect(verify).toThrow()
    }
  })
  it('checks both supplemental dry receipts and rejects mismatched bytes or non-green reports', () => {
    const root = fs.realpathSync(makeTempDir('unpublished-809d-dry-'))
    const review = {...reviewed,skipped_dry_pair:{} as Record<string, unknown>}
    const produce = (variant: string, change = {}) => {
      const archive = `${SKIPPED}-20261228T194316135Z-${variant === 'assistant-off' ? '1' : '2'}`
      const dir = path.join(root,'.codex-temp/deploy/bundle-artifacts',archive)
      const r = {sha:SKIPPED,dirty:false,verdict:'pass',growth:{variant,pass:true},...change}
      const rb = JSON.stringify(r)+'\n'
      const m = {source_sha:SKIPPED,original_exit_code:0,context:{source_dirty:false},report_sha256:hash(Buffer.from(rb))}
      const mb = JSON.stringify(m)+'\n'
      writeTextFile(path.join(dir,'budget-report.json'),rb)
      writeTextFile(path.join(dir,'manifest.json'),mb)
      review.skipped_dry_pair[variant] = {archive,report_sha256:hash(Buffer.from(rb)),manifest_sha256:hash(Buffer.from(mb))}
      return dir
    }
    try {
      produce('assistant-off')
      const on = produce('assistant-on')
      expect(() => verifySkippedDryPair(root,review)).not.toThrow()
      writeTextFile(path.join(on,'budget-report.json'),'different bytes')
      expect(() => verifySkippedDryPair(root,review)).toThrow()
      produce('assistant-on',{verdict:'fail'})
      expect(() => verifySkippedDryPair(root,review)).toThrow()
      produce('assistant-on',{dirty:true})
      expect(() => verifySkippedDryPair(root,review)).toThrow()
      produce('assistant-on',{sha:ACCEPTED})
      expect(() => verifySkippedDryPair(root,review)).toThrow()
      produce('assistant-on',{growth:{variant:'assistant-off',pass:true}})
      expect(() => verifySkippedDryPair(root,review)).toThrow()
    } finally { removeDir(root) }
  })
  it('rejects altered accepted/skipped bindings or ancestry and missing committed review', () => {
    const f = historyFixture()
    const verify = () => verifyRecoveryHistory('/fixture',f.review,[SKIPPED],f.binding,ACCEPTED,f.current)
    f.base.referenceBytes = Buffer.from('altered accepted ref')
    expect(verify).toThrow()
    f.review.accepted_reference_sha256 = hash(f.base.referenceBytes)
    const original = f.skipped.referenceBytes
    f.skipped.referenceBytes = f.base.referenceBytes
    expect(verify).toThrow()
    f.skipped.referenceBytes = original
    f.skipped.policy.release_tree_sha256 = 'f'.repeat(64)
    expect(verify).toThrow()
    f.skipped.policy.release_tree_sha256 = reviewed.skipped_tree_sha256
    f.git.mockImplementation(() => { throw new Error('not an ancestor') })
    expect(verify).toThrow()
    f.git.mockImplementation(f.goodGit)
    expect(() => verifyReviewedUnpublished809d({root:'/fixture',canonicalRoot:'/fixture',history:[SKIPPED],
      currentBinding:f.binding,previousSha:ACCEPTED,currentSha:f.current})).toThrow()
  })
})
export {}
