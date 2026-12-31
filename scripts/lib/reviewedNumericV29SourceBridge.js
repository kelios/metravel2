'use strict'

// A genuine observation binds a prior source commit. The final candidate is
// a separately reviewed deterministic pin-only successor, never an attempt
// to put its own unknown SHA inside a digest stored in its Git tree.
const { createHash } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const V29_SHA = '2cc5b84b987c8bb096632f760e71d3ac347fb1f4'
const FORWARD_PARENT_SHA = '8291247a5908cd55c71e8fa850a87eb4d61ab4f2'
const SECOND_FORWARD_PARENT_SHA = 'aeabb62fb9762d4a8e19320dafbeb3f0da1e953f'
const THIRD_FORWARD_PARENT_SHA = '1fed147c347b23a3a049fc2cab7b25271ee42e80'
const FOURTH_FORWARD_PARENT_SHA = '176842cde5d4c2b155d5e397784b77a7b4a8d3d6'
const FIFTH_FORWARD_PARENT_SHA = '021f7adbd1915ad25ee76d3f92ab629258081cdb'
const SIXTH_FORWARD_PARENT_SHA = 'ba02692e8d73b5b6591da33cba06bb58845979a8'
const REF = '7d044735034360eacc0f9839a2f58354155c8b55ac14caaa006500042deb9373'
const MODULE = 'scripts/lib/reviewedNumericUnpublishedV29Successor.js'
const TRANSITION = 'config/reviewed-numeric-dependency-transition.json'
const POLICY = 'config/granular-numeric-policy.json'
const need = condition => { if (!condition) throw new Error('Unverified V29 successor source bridge') }
const hex = (value, n = 64) => typeof value === 'string' && value.length === n && /^[0-9a-f]+$/.test(value)
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const exact = (value, keys) => record(value) && JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...keys].sort())
const stable = value => Array.isArray(value) ? value.map(stable) : record(value)
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value
const same = (left, right) => JSON.stringify(stable(left)) === JSON.stringify(stable(right))
const digest = value => createHash('sha256').update(value).digest('hex')
const BRIDGE_PATHS = Object.freeze([MODULE, TRANSITION, POLICY].sort())
// The prior source must define one single-line null for each pin. No comment,
// function body, other literal, or path can be changed by this renderer.
const PIN_NAMES = Object.freeze(['CURRENT_REVIEW_SHA256', 'CURRENT_ALLOWED_PATHS', 'CURRENT_LOCK_SHA256', 'CURRENT_AUDIT_SHA256',
  'CURRENT_CANONICAL_ROOT', 'CURRENT_NATIVE_CONTEXT', 'CURRENT_BACKEND_COMMAND_PINS', 'CURRENT_REGISTRY_EXPECTED',
  'CURRENT_OBJECT_TRANSFER_EXPECTED', 'CURRENT_OBJECT_BASELINE_SHA256', 'CURRENT_HISTORICAL_TRANSFER_ROWS',
  'CURRENT_LEASE_EXPECTED', 'CURRENT_INSTALL_EXPECTED', 'CURRENT_ENV_ARCHIVE_SCOPE', 'CURRENT_TASK_ID',
  'CURRENT_PREPUSH_PROOF_SHA256', 'CURRENT_PROOF_BASE_SHA', 'CURRENT_PROOF_BASE_TREE', 'CURRENT_PRIOR_MODULE_SHA256'])
function renderPinOnlySource(prior, values) {
  need(Buffer.isBuffer(prior) && prior.length > 0 && prior.length <= 1024 * 1024 && exact(values, PIN_NAMES))
  need(values.CURRENT_NATIVE_CONTEXT && !Object.hasOwn(values.CURRENT_NATIVE_CONTEXT, 'candidate')
    && !Object.hasOwn(values.CURRENT_NATIVE_CONTEXT, 'tree'))
  let result = prior.toString('utf8')
  for (const name of PIN_NAMES) {
    const pathsPin = name === 'CURRENT_ALLOWED_PATHS'
    const marker = pathsPin ? 'const CURRENT_ALLOWED_PATHS = Object.freeze([])' : `const ${name} = null`
    const lines = result.split('\n'), matches = lines.flatMap((line, i) => line === marker ? [i] : [])
    need(matches.length === 1 && values[name] !== null && values[name] !== undefined)
    // JSON contains no executable interpolation. Stable serialization ensures
    // independent reviewers derive identical final bytes from the same pins.
    const literal = JSON.stringify(stable(values[name]))
    need(typeof literal === 'string' && !literal.includes('\n'))
    if (pathsPin) need(Array.isArray(values[name]) && values[name].length > 0 && new Set(values[name]).size === values[name].length)
    lines[matches[0]] = `const ${name} = ${pathsPin ? 'Object.freeze(' + literal + ')' : literal}`
    result = lines.join('\n')
  }
  return Buffer.from(result)
}
function validateBridgeShape({ priorProofSha, priorProofTree, priorParents, currentSha, currentTree,
  currentParents, changedPaths, priorModule, currentModule, pinValues, priorTransition, priorPolicy, finalTransition, finalPolicy,
  approvedPriorModuleSha256, approvedTransitionSha256, actualPriorPolicyTreeFingerprint, actualPolicyTreeFingerprint, parentSha = V29_SHA }) {
  need([V29_SHA, FORWARD_PARENT_SHA, SECOND_FORWARD_PARENT_SHA, THIRD_FORWARD_PARENT_SHA, FOURTH_FORWARD_PARENT_SHA, FIFTH_FORWARD_PARENT_SHA, SIXTH_FORWARD_PARENT_SHA].includes(parentSha))
  need(hex(priorProofSha, 40) && hex(priorProofTree, 40) && hex(currentSha, 40) && hex(currentTree, 40)
    && priorProofSha !== currentSha && priorProofTree !== currentTree
    && same(priorParents, [priorProofSha, parentSha]) && same(currentParents, [currentSha, parentSha])
    && Array.isArray(changedPaths) && new Set(changedPaths).size === changedPaths.length
    && same([...changedPaths].sort(), BRIDGE_PATHS)
    && Buffer.isBuffer(priorModule) && Buffer.isBuffer(currentModule) && Buffer.isBuffer(priorTransition)
    && Buffer.isBuffer(priorPolicy) && Buffer.isBuffer(finalTransition) && Buffer.isBuffer(finalPolicy)
    && digest(priorModule) === approvedPriorModuleSha256 && digest(finalTransition) === approvedTransitionSha256
    && pinValues.CURRENT_REVIEW_SHA256 === approvedTransitionSha256
    && renderPinOnlySource(priorModule, pinValues).equals(currentModule))
  need(pinValues.CURRENT_PROOF_BASE_SHA === priorProofSha && pinValues.CURRENT_PROOF_BASE_TREE === priorProofTree
    && pinValues.CURRENT_PRIOR_MODULE_SHA256 === approvedPriorModuleSha256)
  const placeholder = JSON.parse(priorTransition.toString('utf8'))
  need(exact(placeholder, ['schema', 'status', 'previous_main', 'reference_sha256'])
    && placeholder.schema === 'reviewed-v29-successor-proof-base-placeholder-v1'
    && placeholder.status === 'HOLD_OBSERVATION_BASE_ONLY' && placeholder.previous_main === parentSha && placeholder.reference_sha256 === REF)
  const priorPolicyValue = JSON.parse(priorPolicy.toString('utf8'))
  need(priorPolicyValue.release_tree_sha256 === actualPriorPolicyTreeFingerprint && hex(actualPriorPolicyTreeFingerprint)
    && priorPolicyValue.reference_sha256 === REF)
  const transition = JSON.parse(finalTransition.toString('utf8'))
  need(transition.proof_base_sha === priorProofSha && transition.proof_base_tree === priorProofTree
    && !Object.hasOwn(transition, 'current_sha') && !Object.hasOwn(transition, 'current_tree'))
  const policy = JSON.parse(finalPolicy.toString('utf8'))
  need(policy.release_tree_sha256 === actualPolicyTreeFingerprint && hex(actualPolicyTreeFingerprint) && policy.reference_sha256 === REF)
  // Actual Git tree/parents/diff, independent review and full release policy,
  // current owner/remote and production checks must be verified by callers.
}
// The ordinary project independent reviewer identifies the exact final
// source through the already reviewed, pinned prior body and actual bridge.
// This final receipt lives outside the final tree to avoid a digest cycle.
// It is not a cryptographic human signature; the release owner must obtain
// genuine review-auditor then code-review-gate approval for these exact bytes.
function validateExternalFinalReadback(value, actual, window, priorReview, priorReviewDigest, now = Date.now()) {
  const parentSha = actual.parentSha ?? V29_SHA
  need([V29_SHA, FORWARD_PARENT_SHA, SECOND_FORWARD_PARENT_SHA, THIRD_FORWARD_PARENT_SHA, FOURTH_FORWARD_PARENT_SHA, FIFTH_FORWARD_PARENT_SHA, SIXTH_FORWARD_PARENT_SHA].includes(parentSha))
  need(exact(value, ['schema', 'status', 'prior_sha', 'prior_tree', 'final_sha', 'final_tree', 'bridge_paths',
    'final_transition_sha256', 'final_policy_tree_sha256', 'remote_main', 'owner_token',
    'prepared_by', 'reviewed_by', 'prior_review_sha256', 'observed_at', 'no_publication_claim'])
    && value.schema === 'reviewed-v29-successor-external-final-source-readback-v1'
    && value.status === 'PASS_ACTUAL_FINAL_SOURCE_OBSERVATION_ONLY' && value.prior_sha === actual.priorProofSha
    && value.prior_tree === actual.priorProofTree && value.final_sha === actual.currentSha && value.final_tree === actual.currentTree
    && same(value.bridge_paths, BRIDGE_PATHS) && value.final_transition_sha256 === actual.approvedTransitionSha256
    && value.final_policy_tree_sha256 === actual.actualPolicyTreeFingerprint
    && value.remote_main === parentSha && value.owner_token === actual.ownerToken && hex(value.owner_token, 40)
    && hex(priorReviewDigest) && value.prior_review_sha256 === priorReviewDigest
    && priorReview && value.prepared_by === priorReview.prepared_by && value.reviewed_by === priorReview.reviewed_by
    && value.no_publication_claim === true && typeof value.prepared_by === 'string' && value.prepared_by.trim()
    && typeof value.reviewed_by === 'string' && value.reviewed_by.trim() && value.prepared_by !== value.reviewed_by
    && Number.isFinite(Date.parse(value.observed_at)) && Date.parse(window.reviewed_at) <= Date.parse(value.observed_at)
    && Date.parse(value.observed_at) <= Date.parse(window.expires_at) && Date.parse(value.observed_at) <= now)
}
function requireOrdinaryExternalFinalReadback(evidenceDir, actual, window, priorReview, priorReviewDigest) {
  const runtime = require('./reviewedNumericV29RuntimeBinding')
  need(actual && hex(actual.currentSha, 40) && hex(actual.currentTree, 40) && window && hex(priorReviewDigest))
  runtime.verifyPrivateAncestor(evidenceDir)
  // Fixed discovery path determined only by protected actual native SHA;
  // never a caller-selected override, environment flag or tracked digest.
  const pointer = path.join(evidenceDir, `final-source-readback-${actual.currentSha}.sha256`)
  const st = fs.lstatSync(pointer)
  const meta = x => [x.dev, x.ino, x.uid, x.gid, x.mode, x.nlink, x.size, x.mtimeMs, x.ctimeMs]
  need(fs.realpathSync(pointer) === pointer && st.isFile() && st.uid === 501 && st.nlink === 1
    && (st.mode & 0o077) === 0 && st.size === 65)
  const fd = fs.openSync(pointer, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
  let raw
  try {
    need(same(meta(st), meta(fs.fstatSync(fd))))
    raw = fs.readFileSync(fd)
    need(raw.length === 65 && same(meta(st), meta(fs.fstatSync(fd))) && same(meta(st), meta(fs.lstatSync(pointer))))
  } finally { fs.closeSync(fd) }
  const pointerText = raw.toString('utf8')
  need(/^[0-9a-f]{64}\n$/.test(pointerText))
  const receiptDigest = pointerText.slice(0, -1)
  const receipt = runtime.verifySealedJson(runtime.readRawEvidence(evidenceDir, receiptDigest, 32768), receiptDigest, 32768)
  validateExternalFinalReadback(receipt, actual, window, priorReview, priorReviewDigest)
  return receiptDigest
}
module.exports = { BRIDGE_PATHS, PIN_NAMES, renderPinOnlySource, validateBridgeShape,
  validateExternalFinalReadback, requireOrdinaryExternalFinalReadback }
