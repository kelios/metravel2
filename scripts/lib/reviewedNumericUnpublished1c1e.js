'use strict'

// One reviewed, never-published 28 December bound assignment. The accepted
// predecessor remains the actual published archive, not the skipped dry pair.
// This is not an extensible allowlist and does not splice policy history.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const childProcess = require('node:child_process')
const policy = require('./granularNumericReleasePolicy')
const FILE = 'config/reviewed-numeric-unpublished-1c1e.json'
// Actual authenticated registry and frozen install receipt independently reviewed.
const REVIEW_SHA256 = '5f39f67be53a3732f7976636ec2aa0dc954404daeee001aa6cb81e473fc31e76'
const ACCEPTED_SHA = '0a3fb53e957e43f12a4a510cfe39501342ee103b'
const ACCEPTED = ACCEPTED_SHA
const SKIPPED_SHA = '1c1ebc7754b520c69bcbe36dd4d1bc62c910849d'
const SKIPPED = SKIPPED_SHA
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const assert = ok => { if (!ok) throw new Error('Unverified reviewed unpublished 1c1e assignment') }
const hex = (value,n) => typeof value === 'string' && value.length === n && /^[a-f0-9]+$/.test(value)
const exact = (obj,keys) => obj && typeof obj === 'object' && !Array.isArray(obj)
  && Object.keys(obj).sort().join(',') === [...keys].sort().join(',')
const git = (root,args) => childProcess.execFileSync('git',args,{
  cwd:root,stdio:['ignore','pipe','pipe'],maxBuffer:1024*1024,
})
const ancestor = (root,older,newer) => git(root,['merge-base','--is-ancestor',older,newer])
function isRecoverySegment(history) {
  // Recognize a contaminated segment too, but do not accept it.
  return history.includes(SKIPPED)
}
function readReviewBytes(bytes) {
  assert(hex(REVIEW_SHA256,64) && Buffer.isBuffer(bytes) && bytes.length <= 8192 && hash(bytes) === REVIEW_SHA256)
  const review = JSON.parse(bytes.toString('utf8'))
  const digests = ['accepted_policy_sha256','accepted_reference_sha256','accepted_tree_sha256',
    'recovery_reference_sha256','skipped_policy_sha256','skipped_tree_sha256','registry_read_sha256',
    'registry_publication_helper_sha256','registry_accepted_receipt_sha256','audit_acceptance_sha256','dependency_transition_sha256']
  assert(exact(review,['schema','task','accepted_sha','skipped_sha','registry_observed_at',
    'registry_server_backend_sha','accepted_previous_sha','skipped_dry_pair',...digests])
    && review.schema === 'reviewed-stable-numeric-unpublished-1c1e-v1' && review.task === 5353
    && review.accepted_sha === ACCEPTED && review.skipped_sha === SKIPPED
    && review.accepted_previous_sha === 'd02053e0c2142b5a01fad2f4366447419e4cbc40'
    && review.registry_server_backend_sha === '44cf2326df5c5ef9db61ebcbb204f5e72df85429'
    && review.registry_publication_helper_sha256 === '56e70c7e224e885591943b22088ddb2ffefef564830c56a11f10ff71dee3470d'
    && review.registry_observed_at === '2026-12-28T22:55:42Z'
    && review.registry_read_sha256 === 'e35b407b45ce41075b229e440ae54cb0487d67c80580cd55ccec7ad5f247ede1'
    && review.registry_accepted_receipt_sha256 === '9a5bb0fe6d2d27085307562e2c5be3d67620e5c8254d916226dbf22b1b214235'
    && review.accepted_policy_sha256 === 'c425843edef9c9b78f81bc84a0f7595ac1c4194a2d805f2fcbd641ad35144e17'
    && review.accepted_reference_sha256 === '76cf6034c8ca0bfb45a0854cce051886fa33e2f3c5508b7a935f902ec43ae00b'
    && review.accepted_tree_sha256 === '9c9f4ebfca9648091f716db967df777be8643ad01d05e11d51f8f3c79f741c41'
    && review.recovery_reference_sha256 === '4e7633eaa7643459035b4da5ce33aa6438b39ec0cdc6c36e9faf139a12435163'
    && review.skipped_policy_sha256 === '9f59c3f66b7fc18d85bb90f875bcb5772c79b247beae73c7406d2319bf8fb9ac'
    && review.skipped_tree_sha256 === 'cb6427777fa5c9925e5996d23a4b659bb9db05f7e4049efc57bef377c9086008'
    && review.audit_acceptance_sha256 === '2401431214673942b110b678acd636ce3cea50f6b85937bbea9e9cc600ff3bdd'
    && digests.every(key => hex(review[key],64))
    && hex(review.registry_server_backend_sha,40) && hex(review.accepted_previous_sha,40)
    && /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$/.test(review.registry_observed_at))
  assert(exact(review.skipped_dry_pair,['assistant-off','assistant-on']))
  assert(review.skipped_dry_pair['assistant-on']?.archive === '1c1ebc7754b520c69bcbe36dd4d1bc62c910849d-20261228T224351831Z-54573'
    && review.skipped_dry_pair['assistant-on'].manifest_sha256 === '82940e683c9e125d2e9b5a01184f439c2dd64ef681acb1fbdae362e97a7970d9'
    && review.skipped_dry_pair['assistant-on'].report_sha256 === '03cf2df92a15a107ff129c67deb764468c60683feda1fbc9945016289d095af6')
  assert(review.skipped_dry_pair['assistant-off']?.archive === '1c1ebc7754b520c69bcbe36dd4d1bc62c910849d-20261228T224000898Z-20049'
    && review.skipped_dry_pair['assistant-off'].manifest_sha256 === 'ed07b7995297f69c378eb94aaf61dee013448fcb25047f564409e92d27c7456f'
    && review.skipped_dry_pair['assistant-off'].report_sha256 === 'c0607367d9754c6b3961f35cb2c4ae4da8e75e4e20750917b6bcdaea8bd2f96b')
  for (const item of Object.values(review.skipped_dry_pair)) {
    assert(exact(item,['archive','manifest_sha256','report_sha256'])
      && new RegExp(`^${SKIPPED}-[0-9]{8}T[0-9]{9}Z-[0-9]+$`).test(item.archive)
      && hex(item.manifest_sha256,64) && hex(item.report_sha256,64))
  }
  return review
}
function readCommittedReview(root,revision) {
  assert(hex(revision,40))
  const entry = git(root,['ls-tree','-z',revision,'--',FILE]).toString('utf8')
  assert(/^100644 blob [a-f0-9]{40}\t[^\0]+\0$/.test(entry) && entry.endsWith(`\t${FILE}\0`))
  return readReviewBytes(git(root,['show',`${revision}:${FILE}`]))
}
function validateRegistrySnapshot(observed,review) {
  assert(exact(observed,['schema','observed_at','server_backend_sha','publication_helper_sha256',
    'receipts_regular_dir','current_sha','release_records'])
    && observed.schema === 'reviewed-authoritative-code-receipt-read-v1'
    && observed.observed_at === review.registry_observed_at
    && observed.server_backend_sha === review.registry_server_backend_sha
    && observed.publication_helper_sha256 === review.registry_publication_helper_sha256
    && observed.receipts_regular_dir === true && observed.current_sha === ACCEPTED
    && Array.isArray(observed.release_records) && observed.release_records.length === 2)
  const [accepted,skipped] = observed.release_records
  assert(exact(accepted,['sha','receipt_exists','receipt_lexists','release_exists','schema_version','mode',
    'state','previous','restore','receipt_sha256']) && accepted.sha === ACCEPTED
    && accepted.receipt_exists === true && accepted.receipt_lexists === true && accepted.release_exists === true
    && accepted.schema_version === 2 && accepted.mode === 'code' && accepted.state === 'finalized'
    && accepted.previous === review.accepted_previous_sha && accepted.restore === accepted.previous
    && accepted.receipt_sha256 === review.registry_accepted_receipt_sha256)
  assert(exact(skipped,['sha','receipt_exists','receipt_lexists','release_exists','release_lexists'])
    && skipped.sha === SKIPPED && skipped.receipt_exists === false && skipped.receipt_lexists === false
    && skipped.release_exists === false && skipped.release_lexists === false)
}
function verifyRegistryBytes(bytes,review) {
  assert(Buffer.isBuffer(bytes) && bytes.length > 0 && bytes.length <= 8192 && hash(bytes) === review.registry_read_sha256)
  validateRegistrySnapshot(JSON.parse(bytes.toString('utf8')),review)
}
function readRegistry(root,review) {
  const file = path.join(root,'.codex-temp/deploy/unpublished-lineage',`${review.registry_read_sha256}.json`)
  const stat = fs.lstatSync(file)
  assert(stat.isFile() && stat.size <= 8192 && fs.realpathSync(file) === path.resolve(file))
  const bytes = fs.readFileSync(file)
  assert(bytes.length === stat.size)
  verifyRegistryBytes(bytes,review)
}
function verifyRecoveryHistory(root,review,history,currentBinding,previousSha,currentSha) {
  assert(previousSha === ACCEPTED && history.length === 1 && history[0] === SKIPPED
    && hex(currentSha,40) && currentSha !== ACCEPTED && currentSha !== SKIPPED
    && currentBinding.bound === true && hash(currentBinding.referenceBytes) === review.recovery_reference_sha256)
  const actualHistory = policy.policyHistory(root,currentSha)
  assert(actualHistory[0] === currentSha && actualHistory[1] === SKIPPED && actualHistory[2] === ACCEPTED)
  ancestor(root,ACCEPTED,SKIPPED)
  ancestor(root,SKIPPED,currentSha)
  const base = policy.validateCommittedPolicyAt(root,ACCEPTED)
  assert(hash(base.policyBytes) === review.accepted_policy_sha256 && hash(base.referenceBytes) === review.accepted_reference_sha256
    && base.policy.release_tree_sha256 === review.accepted_tree_sha256)
  const skipped = policy.validateCommittedPolicyAt(root,SKIPPED)
  assert(hash(skipped.policyBytes) === review.skipped_policy_sha256
    && skipped.referenceBytes.equals(currentBinding.referenceBytes)
    && skipped.policy.release_tree_sha256 === review.skipped_tree_sha256)
  // Exact direct child: patched dependency, actual reviewed transition,
  // numerical policy rebind and dedicated recovery files. No unrelated source.
  const expectedPaths = [
    '__tests__/scripts/reviewedNumericUnpublished1c1e.test.ts',
    '__tests__/scripts/reviewedNumericDependencyTransition5519.test.ts',
    '__tests__/utils/mapImageGenerator.test.ts',
    'services/book/readyBooks/pageText.ts',
    'app/(tabs)/_layout.tsx',
    'config/granular-numeric-policy.json', FILE,
    'config/bundle-growth-policy.json', 'config/reviewed-numeric-dependency-transition.json',
    'package.json','yarn.lock',
    'docs/GRANULAR_NUMERIC_RELEASE.md',
    'scripts/lib/granularNumericLineage.js',
    'scripts/lib/granularNumericReleasePolicy.js',
    'scripts/lib/reviewedNumericUnpublished1c1e.js',
    'scripts/lib/reviewedNumericDependencyTransition.js','scripts/lib/reviewedNumericDependencyTransition5519.js',
    'scripts/yarn-audit-accepted.json',
  ].sort()
  const parents = git(root,['rev-list','--parents','-n1',currentSha]).toString().trim().split(' ')
  assert(JSON.stringify(parents) === JSON.stringify([currentSha,SKIPPED]))
  const changedPaths = git(root,['diff','--name-only','--no-renames','-z',SKIPPED,currentSha]).toString().split('\0').filter(Boolean).sort()
  assert(JSON.stringify(changedPaths) === JSON.stringify(expectedPaths))
  assert(hash(git(root,['show',`${currentSha}:scripts/yarn-audit-accepted.json`])) === review.audit_acceptance_sha256)
  assert(hash(git(root,['show',`${currentSha}:config/reviewed-numeric-dependency-transition.json`])) === review.dependency_transition_sha256)
  assert(hash(git(root,['show',`${currentSha}:package.json`])) === '9ef270b44004e815225ea141b49b5a2b59cd42b8b38b1c8866eb4b00839c509a'
    && hash(git(root,['show',`${currentSha}:yarn.lock`])) === '5cdc9e2459ee4f064a5b187dbc0241fbe1269e50fb5770656f3c03f58775e03d')
  // Exact mandatory prepush compatibility fixes only: local DTO naming,
  // existing #5423 dependency pin and Expo Router hidden-screen order.
  assert(hash(git(root,['show',`${currentSha}:services/book/readyBooks/pageText.ts`])) === '12e4623a815f12fcaf95d6f2521f0aa7a9e6f871c155701effeb152704c841e7'
    && hash(git(root,['show',`${currentSha}:__tests__/utils/mapImageGenerator.test.ts`])) === '64abc7608361cdb23b3e858c5e1d4e4557661149a3fbec25ca97bc256aad0115'
    && hash(git(root,['show',`${currentSha}:app/(tabs)/_layout.tsx`])) === 'f9f74a65c1af47a4b32fa50a7e7d0d5a1af5146f1a043ba8b0da6fe594aec034')
  // Both committed policy reads independently verify the actual tree. The
  // caller still verifies the accepted publication archive and ledger chain.
}
// The two actual dry canonical results are supplemental; they never become
// accepted reference rows or authorize a skip without the registry proof.
function verifySkippedDryPair(canonicalRoot,review) {
  const readExact = (where,digest,max) => {
    const stat = fs.lstatSync(where)
    assert(stat.isFile() && stat.size > 0 && stat.size <= max && fs.realpathSync(where) === path.resolve(where))
    const bytes = fs.readFileSync(where)
    assert(bytes.length === stat.size && hash(bytes) === digest)
    return JSON.parse(bytes.toString('utf8'))
  }
  for (const [variant,item] of Object.entries(review.skipped_dry_pair)) {
    const dir = path.join(canonicalRoot,'.codex-temp/deploy/bundle-artifacts',item.archive)
    const m = readExact(path.join(dir,'manifest.json'),item.manifest_sha256,4*1024*1024)
    const r = readExact(path.join(dir,'budget-report.json'),item.report_sha256,4*1024*1024)
    assert(m.source_sha === SKIPPED && m.original_exit_code === 0 && m.reference_eligible === true
      && m.context.layout.canonical === true && m.context.source_dirty === false
      && m.report_sha256 === item.report_sha256 && r.sha === SKIPPED && r.dirty === false
      && r.verdict === 'pass' && r.growth.variant === variant && r.growth.pass === true)
  }
}
function verifyReviewedUnpublished1c1e({root,canonicalRoot,history,currentBinding,previousSha,currentSha}) {
  const review = readCommittedReview(root,currentSha)
  verifyRecoveryHistory(root,review,history,currentBinding,previousSha,currentSha)
  readRegistry(canonicalRoot,review)
  verifySkippedDryPair(canonicalRoot,review)
}
module.exports = { FILE, REVIEW_SHA256, ACCEPTED, SKIPPED, isRecoverySegment, readReviewBytes,
  validateRegistrySnapshot, verifyRegistryBytes, verifyRecoveryHistory, verifySkippedDryPair, verifyReviewedUnpublished1c1e }
