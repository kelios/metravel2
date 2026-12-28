'use strict'

// One reviewed, never-published 28 December bound assignment. The accepted
// predecessor remains the actual published archive, not the skipped dry pair.
// This is not an extensible allowlist and does not splice policy history.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const childProcess = require('node:child_process')
const policy = require('./granularNumericReleasePolicy')
const FILE = 'config/reviewed-numeric-unpublished-795d.json'
const REVIEW_SHA256 = '974dfa3a42404abaa419aa3d5f094b97ccca16b65be45527d0d38e118fffe7e0'
const ACCEPTED_SHA = '9b833a414fc2ffbf616f88ea22e721b2d41450e5'
const ACCEPTED = ACCEPTED_SHA
const SKIPPED_SHA = '795d4653c9a2841eed9f70302a643994f718c2fe'
const SKIPPED = SKIPPED_SHA
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const assert = ok => { if (!ok) throw new Error('Unverified reviewed unpublished 795d assignment') }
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
  assert(Buffer.isBuffer(bytes) && bytes.length <= 8192 && hash(bytes) === REVIEW_SHA256)
  const review = JSON.parse(bytes.toString('utf8'))
  const digests = ['accepted_policy_sha256','accepted_reference_sha256','accepted_tree_sha256',
    'recovery_reference_sha256','skipped_policy_sha256','skipped_tree_sha256','registry_read_sha256',
    'registry_publication_helper_sha256','registry_accepted_receipt_sha256']
  assert(exact(review,['schema','task','accepted_sha','skipped_sha','registry_observed_at',
    'registry_server_backend_sha','accepted_previous_sha',...digests])
    && review.schema === 'reviewed-stable-numeric-unpublished-795d-v1' && review.task === 5353
    && review.accepted_sha === ACCEPTED && review.skipped_sha === SKIPPED
    && digests.every(key => hex(review[key],64))
    && hex(review.registry_server_backend_sha,40) && hex(review.accepted_previous_sha,40)
    && /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$/.test(review.registry_observed_at))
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
  // Both committed policy reads independently verify the actual tree. The
  // caller still verifies the accepted publication archive and ledger chain.
}
function verifyReviewedUnpublished795d({root,canonicalRoot,history,currentBinding,previousSha,currentSha}) {
  const review = readCommittedReview(root,currentSha)
  verifyRecoveryHistory(root,review,history,currentBinding,previousSha,currentSha)
  readRegistry(canonicalRoot,review)
}
module.exports = { FILE, REVIEW_SHA256, ACCEPTED, SKIPPED, isRecoverySegment, readReviewBytes,
  validateRegistrySnapshot, verifyRegistryBytes, verifyRecoveryHistory, verifyReviewedUnpublished795d }
