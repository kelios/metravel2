'use strict'

// A single reviewed recovery of the 24 December unpublished assignments.
// This is intentionally not an extensible allowlist: each future occurrence
// requires its own separate, independently reviewed lineage migration.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const childProcess = require('node:child_process')
const releasePolicy = require('./granularNumericReleasePolicy')
const FILE = 'config/reviewed-numeric-unpublished-assignments.json'
const REVIEW_SHA256 = '52799a7397525b19ab795e7366f681595a6707f1b1b4e6421d29dbbdca6a80a0'
const ACCEPTED_SHA = '4cbe7c1191e2df8f98c76ea65887ea36803acd1c'
const ACCEPTED = ACCEPTED_SHA
const SKIPPED_NEWEST_SHA = '9bd5fb77060d5dc5fd3bd4c2c059b74c8a29a9ad'
const SKIPPED_MIDDLE_SHA = '9446ff4117ed1006d5f1d6b48b92b1eefb03d35a'
const SKIPPED_MERGE_SHA = '98b3431ed272c0b7c7ab8f23408e14c950b9ec86'
const SKIPPED = Object.freeze([SKIPPED_NEWEST_SHA, SKIPPED_MIDDLE_SHA, SKIPPED_MERGE_SHA])
const ACCEPTED_PREVIOUS_SHA = '7483efad70cded933cc773c47d3288f17b88a8c2'
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const assert = ok => { if (!ok) throw new Error('Unverified reviewed unpublished numeric assignments') }
const hex = (value,n) => typeof value === 'string' && value.length === n && /^[a-f0-9]+$/.test(value)
const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b)
const exact = (obj,keys) => obj && typeof obj === 'object' && !Array.isArray(obj)
  && equal(Object.keys(obj).sort(),[...keys].sort())
const git = (root,args) => childProcess.execFileSync('git',args,{
  cwd:root,stdio:['ignore','pipe','pipe'],maxBuffer:1024*1024,
})
const ancestor = (root,older,newer) => git(root,['merge-base','--is-ancestor',older,newer])
function isRecoverySegment(history,previousSha) {
  return previousSha === ACCEPTED && history.some(sha => SKIPPED.includes(sha))
}
function readReviewBytes(bytes) {
  // Pin the reviewed file, including the private registry observation digest.
  // A later config edit cannot independently permit another skipped assignment.
  assert(Buffer.isBuffer(bytes) && bytes.length <= 8192 && hash(bytes) === REVIEW_SHA256)
  const review = JSON.parse(bytes.toString('utf8'))
  assert(exact(review,['schema','task','accepted_base_sha','accepted_base_policy_sha256','accepted_base_reference_sha256',
    'recovery_reference_sha256','registry_read_sha256','registry_server_backend_sha','registry_publication_helper_sha256',
    'registry_observed_at','registry_accepted_receipt_sha256','skipped_newest_first'])
    && review.schema === 'reviewed-stable-numeric-unpublished-assignments-v1' && review.task === 5353
    && review.accepted_base_sha === ACCEPTED && hex(review.registry_server_backend_sha,40)
    && /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$/.test(review.registry_observed_at)
    && ['accepted_base_policy_sha256','accepted_base_reference_sha256','recovery_reference_sha256','registry_read_sha256',
      'registry_publication_helper_sha256','registry_accepted_receipt_sha256'].every(key => hex(review[key],64)))
  assert(Array.isArray(review.skipped_newest_first) && review.skipped_newest_first.length === SKIPPED.length)
  for (const [index,row] of review.skipped_newest_first.entries()) {
    assert(exact(row,['sha','bound','policy_sha256','reference_sha256','declared_tree_sha256','actual_tree_sha256'])
      && row.sha === SKIPPED[index] && row.bound === (index < 2)
      && ['policy_sha256','reference_sha256','declared_tree_sha256','actual_tree_sha256'].every(key => hex(row[key],64))
      && row.reference_sha256 === review.accepted_base_reference_sha256
      && row.bound === (row.declared_tree_sha256 === row.actual_tree_sha256))
  }
  return review
}
function readCommittedReview(root,revision) {
  const entry = git(root,['ls-tree','-z',revision,'--',FILE]).toString('utf8')
  assert(/^100644 blob [a-f0-9]{40}\t[^\0]+\0$/.test(entry) && entry.endsWith(`\t${FILE}\0`))
  return readReviewBytes(git(root,['show',`${revision}:${FILE}`]))
}
function validateRegistrySnapshot(observed,review) {
  // Data-only schema. The caller additionally binds the actual authenticated
  // observation bytes by their reviewed SHA-256, never by file absence on disk.
  assert(exact(observed,['schema','observed_at','server_backend_sha','publication_helper_sha256',
    'receipts_regular_dir','current_sha','release_records'])
    && observed.schema === 'reviewed-authoritative-code-receipt-read-v1'
    && observed.observed_at === review.registry_observed_at
    && observed.server_backend_sha === review.registry_server_backend_sha
    && observed.publication_helper_sha256 === review.registry_publication_helper_sha256
    && observed.receipts_regular_dir === true && observed.current_sha === ACCEPTED
    && Array.isArray(observed.release_records) && observed.release_records.length === SKIPPED.length + 1)
  const [accepted,...skipped] = observed.release_records
  assert(exact(accepted,['sha','receipt_exists','receipt_lexists','release_exists','schema_version','mode',
    'state','previous','restore','receipt_sha256']) && accepted.sha === ACCEPTED
    && accepted.receipt_exists === true && accepted.receipt_lexists === true && accepted.release_exists === true
    && accepted.schema_version === 2 && accepted.mode === 'code' && accepted.state === 'finalized'
    && accepted.previous === ACCEPTED_PREVIOUS_SHA && accepted.restore === accepted.previous
    && accepted.receipt_sha256 === review.registry_accepted_receipt_sha256)
  for (const [index,row] of skipped.entries()) {
    assert(exact(row,['sha','receipt_exists','receipt_lexists','release_exists']) && row.sha === SKIPPED[index]
      && row.receipt_exists === false && row.receipt_lexists === false && row.release_exists === false)
  }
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
  assert(previousSha === ACCEPTED && equal(history,SKIPPED) && hex(currentSha,40)
    && currentSha !== ACCEPTED && !SKIPPED.includes(currentSha)
    && currentBinding.bound === true && hash(currentBinding.referenceBytes) === review.recovery_reference_sha256)
  const base = releasePolicy.validateCommittedPolicyAt(root,previousSha)
  assert(hash(base.policyBytes) === review.accepted_base_policy_sha256
    && hash(base.referenceBytes) === review.accepted_base_reference_sha256)
  let older = previousSha
  for (const row of [...review.skipped_newest_first].reverse()) {
    ancestor(root,older,row.sha)
    const actual = releasePolicy.readCommittedPolicyAt(root,row.sha)
    assert(actual.bound === row.bound && actual.referenceBytes.equals(base.referenceBytes)
      && hash(actual.policyBytes) === row.policy_sha256 && hash(actual.referenceBytes) === row.reference_sha256
      && actual.policy.release_tree_sha256 === row.declared_tree_sha256
      && releasePolicy.fingerprintReleaseTree(root,row.sha) === row.actual_tree_sha256)
    older = row.sha
  }
  ancestor(root,older,currentSha)
}
function verifyReviewedUnpublishedAssignments({root,canonicalRoot,history,currentBinding,previousSha,currentSha}) {
  const review = readCommittedReview(root,currentSha)
  verifyRecoveryHistory(root,review,history,currentBinding,previousSha,currentSha)
  readRegistry(canonicalRoot,review)
}
// The reviewed 24 December merge introduced one historical side-branch
// policy row; it was not in the accepted 7483/4cbe histories. Authenticate
// that exact row before dropping it from the *linear traversal* only. The
// full policy history remains intact, including every other unknown row.
const SIDE_SHA = '906b3a7ca6d50873dc0fbba9d06b2e8205e7b06b'
const SIDE_BASE_SHA = '82e9a2f0dc9b0a23ae5fc86391d3903467ce0bd5'
const SIDE_AFTER_SHA = ACCEPTED_PREVIOUS_SHA
const SIDE_FIRST_PARENT_SHA = 'df771d9c75e9e605e81dbbfb9b9bf58b8eb43ad8'
const SIDE_PROOF = '8079d33e3cfc5f4807e18547a6eb9e5cc7f6cdeb17af2d93df73ad9ac9c49cb1'
function validateSideHistory(root,history) {
  const pos = history.indexOf(SIDE_SHA)
  assert(pos > 0 && history.lastIndexOf(SIDE_SHA) === pos
    && history[pos-1] === SIDE_AFTER_SHA && history[pos+1] === SIDE_BASE_SHA)
  assert(equal(git(root,['rev-list','--parents','-n1',SIDE_SHA]).toString().trim().split(' '),
    [SIDE_SHA,SIDE_FIRST_PARENT_SHA,SIDE_BASE_SHA]))
  assert(equal(git(root,['rev-list','--parents','-n1',SKIPPED[2]]).toString().trim().split(' '),
    [SKIPPED[2],SIDE_SHA,ACCEPTED]))
  assert(!releasePolicy.policyHistory(root,ACCEPTED).includes(SIDE_SHA)
    && !releasePolicy.policyHistory(root,SIDE_AFTER_SHA).includes(SIDE_SHA))
  const base = releasePolicy.validateCommittedPolicyAt(root,SIDE_BASE_SHA)
  const side = releasePolicy.readCommittedPolicyAt(root,SIDE_SHA)
  assert(!side.bound && side.policyBytes.equals(base.policyBytes)
    && side.referenceBytes.equals(base.referenceBytes)
    && hash(base.policyBytes) === '76522e35784e2bfd1241f4e858a00e9a7b0918917cb7cf5f7613b5aa1fd2a703'
    && hash(base.referenceBytes) === '3c1924175f996abd8559d5e07a770d225f87bafeb283490a50676eafd16e73cd'
    && side.policy.release_tree_sha256 === '7b23acf488cc64fad44debbfb4e28ec562e9674029b49d1f1a88532e2e892e09'
    && releasePolicy.fingerprintReleaseTree(root,SIDE_SHA) === 'eec6b919669f65bc2521a6967d7db5b8efa4a9f7e0b3a93c47b6a9a90fc7bb6d')
  return pos
}
function validateSideRegistryBytes(bytes) {
  assert(Buffer.isBuffer(bytes) && bytes.length > 0 && bytes.length <= 8192 && hash(bytes) === SIDE_PROOF)
  const observed = JSON.parse(bytes.toString('utf8'))
  assert(exact(observed,['schema','observed_at','backend_sha','helper_sha256','current_sha',
    'accepted_receipt_sha256','receipts_regular_dir','side_sha','receipt_exists','receipt_lexists','release_exists'])
    && observed.schema === 'reviewed-authoritative-side-merge-read-v1'
    && observed.observed_at === '2026-12-24T19:43:24Z'
    && observed.backend_sha === '06b42cb29b291a67e4002e05e3380de7b31b1ee5'
    && observed.helper_sha256 === '17cce5c9b9a7cb7681a1293a98ffd5585dd4ea3b4eccc1dd2d199ddd04fc28ee'
    && observed.current_sha === ACCEPTED
    && observed.accepted_receipt_sha256 === 'c383b5739447ff40f8aceff78e205c63003c559b5d9a427d7c1d646caf4299c5'
    && observed.receipts_regular_dir === true && observed.side_sha === SIDE_SHA
    && observed.receipt_exists === false && observed.receipt_lexists === false && observed.release_exists === false)
}
function reconcileReviewedSideHistory(root,canonicalRoot,history) {
  if (!history.includes(SIDE_SHA)) return history
  const pos = validateSideHistory(root,history)
  const file = path.join(canonicalRoot,'.codex-temp/deploy/unpublished-lineage',SIDE_PROOF+'.json')
  const stat = fs.lstatSync(file)
  assert(stat.isFile() && stat.size <= 8192 && fs.realpathSync(file) === path.resolve(file))
  const bytes = fs.readFileSync(file)
  assert(bytes.length === stat.size)
  validateSideRegistryBytes(bytes)
  return [...history.slice(0,pos),...history.slice(pos+1)]
}
module.exports = { FILE, REVIEW_SHA256, ACCEPTED, SKIPPED, isRecoverySegment, readReviewBytes, validateRegistrySnapshot,
  verifyRegistryBytes, verifyRecoveryHistory, verifyReviewedUnpublishedAssignments, reconcileReviewedSideHistory, validateSideRegistryBytes, validateSideHistory }
