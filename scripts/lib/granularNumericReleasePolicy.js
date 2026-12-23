'use strict'

const fs = require('node:fs')
const path = require('node:path')
const childProcess = require('node:child_process')
const { createHash } = require('node:crypto')
const POLICY = 'config/granular-numeric-policy.json'
const REFERENCE = 'config/granular-numeric-reference.json'
const ASYNC_DESCRIPTOR_EXPERIMENT = 'config/granular-async-descriptor-experiment.json'
const CLOSURE_EXPERIMENT = 'config/granular-closure-preservation-experiment.json'
const SCHEMA = 'reviewed-stable-numeric-release-v1'
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const hex = (value, n) => typeof value === 'string' && value.length === n && /^[a-f0-9]+$/.test(value)
const assert = ok => { if (!ok) throw new Error('Unverified stable numeric release policy') }
const exact = (obj, keys) => obj && typeof obj === 'object' && !Array.isArray(obj)
  && Object.keys(obj).sort().join(',') === [...keys].sort().join(',')
const git = (root, args) => childProcess.execFileSync('git', args, {
  cwd: root, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024,
})
const readRegular = (file, max) => {
  const stat = fs.lstatSync(file)
  assert(stat.isFile() && stat.size <= max && fs.realpathSync(file) === path.resolve(file))
  const bytes = fs.readFileSync(file)
  assert(bytes.length === stat.size)
  return bytes
}

// Hash the entire committed Git tree's raw NUL-delimited entries, including
// path bytes, mode, object type and object ID. Exclude only the policy itself
// to avoid a circular hash; even unrelated source/config/docs changes require
// a new reviewed release policy. No environment-controlled path or exclusions.
function fingerprintReleaseTree(root, revision = 'HEAD') {
  const entries = git(root, ['ls-tree', '-r', '-z', revision])
  const digest = createHash('sha256')
  const policyPath = Buffer.from(POLICY)
  let start = 0
  for (let i = 0; i < entries.length; i++) {
    if (entries[i] !== 0) continue
    const row = entries.subarray(start, i)
    const tab = row.indexOf(9)
    assert(tab > 0)
    if (!row.subarray(tab + 1).equals(policyPath)) digest.update(entries.subarray(start, i + 1))
    start = i + 1
  }
  assert(start === entries.length && entries.length > 0)
  return digest.digest('hex')
}

const MAX_LINEAGE_RELEASES = 128
function policyHistory(root, revision = 'HEAD') {
  const output = git(root,['log','--full-history','--format=%H',`--max-count=${MAX_LINEAGE_RELEASES + 2}`,revision,'--',POLICY])
    .toString('utf8').trim()
  const items = output ? output.split('\n') : []
  assert(items.length <= MAX_LINEAGE_RELEASES + 1 && items.every(item => hex(item,40))
    && new Set(items).size === items.length)
  return items
}
function readCommittedPolicyAt(root, revision) {
  assert(hex(revision,40))
  for (const name of [POLICY,REFERENCE]) {
    const row = git(root,['ls-tree','-z',revision,'--',name]).toString('utf8')
    assert(/^100644 blob [a-f0-9]{40}\t[^\0]+\0$/.test(row)
      && row.endsWith(`\t${name}\0`))
  }
  const policyBytes = git(root,['show',`${revision}:${POLICY}`])
  const referenceBytes = git(root,['show',`${revision}:${REFERENCE}`])
  assert(policyBytes.length <= 16 * 1024 && referenceBytes.length <= 16 * 1024)
  const policy = JSON.parse(policyBytes)
  assert(exact(policy, ['schema', 'task', 'mode', 'release_tree_sha256', 'reference_sha256'])
    && policy.schema === SCHEMA && policy.task === 5353 && policy.mode === 'stable'
    && hex(policy.release_tree_sha256, 64) && hex(policy.reference_sha256, 64)
    && hash(referenceBytes) === policy.reference_sha256)
  return { policy, policyBytes, referenceBytes,
    bound: fingerprintReleaseTree(root,revision) === policy.release_tree_sha256 }
}
function validateCommittedPolicyAt(root, revision) {
  const result = readCommittedPolicyAt(root,revision)
  assert(result.bound)
  return result
}

// The experiment file is itself covered by the existing full-tree policy
// fingerprint (only POLICY is excluded). Read the exact committed revision,
// never an ambient flag, draft filesystem config or historical source flag.
// Call only after validateCommittedPolicyAt has verified this revision.
function readCommittedAsyncDescriptorExperiment(root, revision, binding) {
  assert(hex(revision,40) && binding.bound === true)
  const tracked = git(root,['ls-tree','-z',revision,'--',ASYNC_DESCRIPTOR_EXPERIMENT])
  if (!tracked.length) return false
  assert(/^100644 blob [a-f0-9]{40}\tconfig\/granular-async-descriptor-experiment\.json\0$/.test(tracked.toString('utf8')))
  const bytes = git(root,['show',`${revision}:${ASYNC_DESCRIPTOR_EXPERIMENT}`])
  assert(bytes.length > 0 && bytes.length <= 1024)
  const value = JSON.parse(bytes.toString('utf8'))
  assert(exact(value,['schema','task','mode','reference_sha256'])
    && value.schema === 'reviewed-async-descriptor-experiment-v1' && value.task === 5380
    && value.mode === 'stable-descriptor-slots'
    && value.reference_sha256 === hash(binding.referenceBytes))
  return true
}

// Explicit exact committed opt-in; absence always leaves standard behavior.
function readCommittedClosureExperiment(root, revision, binding) {
  assert(hex(revision,40) && binding.bound===true)
  const tracked=git(root,['ls-tree','-z',revision,'--',CLOSURE_EXPERIMENT])
  if (!tracked.length) return false
  assert(/^100644 blob [a-f0-9]{40}\tconfig\/granular-closure-preservation-experiment\.json\0$/.test(tracked.toString('utf8')))
  const bytes=git(root,['show',revision+':'+CLOSURE_EXPERIMENT])
  assert(bytes.length>0 && bytes.length<=1024)
  const value=JSON.parse(bytes.toString('utf8'))
  assert(exact(value,['schema','task','mode','reference_sha256'])
    && value.schema==='reviewed-closure-preservation-experiment-v1' && value.task===5381
    && value.mode==='preserve-all-entry-closures' && value.reference_sha256===hash(binding.referenceBytes))
  return true
}

function readStableNumericPolicy(root) {
  try {
    root = fs.realpathSync(root)
    const tracked = git(root, ['ls-tree', '-z', 'HEAD', '--', POLICY])
    const file = path.join(root, POLICY)
    if (tracked.length === 0) {
      // An absent tracked policy is the legacy contract; an untracked or
      // dangling substitute must not silently activate or disable release mode.
      try { fs.lstatSync(file) } catch (error) {
        if (error?.code === 'ENOENT') {
          // Once a committed stable policy exists, deleting it cannot reset
          // the allocator or allow a later legacy release to recycle slots.
          assert(policyHistory(root).length === 0)
          return null
        }
        throw error
      }
      assert(false)
    }
    assert(/^100644 blob [a-f0-9]{40}\tconfig\/granular-numeric-policy\.json\0$/.test(tracked.toString('utf8')))
    assert(git(root, ['status', '--porcelain']).length === 0)
    const policyBytes = readRegular(file, 16 * 1024)
    assert(policyBytes.equals(git(root, ['show', `HEAD:${POLICY}`])))
    const policy = JSON.parse(policyBytes)
    assert(exact(policy, ['schema', 'task', 'mode', 'release_tree_sha256', 'reference_sha256'])
      && policy.schema === SCHEMA && policy.task === 5353 && policy.mode === 'stable'
      && hex(policy.release_tree_sha256, 64) && hex(policy.reference_sha256, 64)
      && fingerprintReleaseTree(root) === policy.release_tree_sha256)
    const referenceBytes = readRegular(path.join(root, REFERENCE), 16 * 1024)
    assert(referenceBytes.equals(git(root, ['show', `HEAD:${REFERENCE}`]))
      && hash(referenceBytes) === policy.reference_sha256)
    return { ...policy, sha256: hash(policyBytes) }
  } catch {
    // No local paths, private values or rejected input bytes in diagnostics.
    throw new Error('Unverified stable numeric release policy')
  }
}

function resolveNumericReplayMode(root) {
  // Ordinary dev/native exports retain their old allocator. Real production
  // has a canonical run ID; its prepublication gate requires the actual
  // checked-in policy even if a caller omitted the canonical run identity.
  const policy = hex(process.env.BUNDLE_BUDGET_RUN_ID, 32) ? readStableNumericPolicy(root) : null
  if (policy) {
    assert(!process.env.BUNDLE_NUMERIC_ID_REPLAY_DRY && !process.env.BUNDLE_PACKING_REPLAY_DRY)
    return { mode: 'stable', policy }
  }
  if (process.env.BUNDLE_NUMERIC_ID_REPLAY_DRY === '1' && !process.env.BUNDLE_PACKING_REPLAY_DRY) return { mode: 'dry' }
  return { mode: 'legacy' }
}

module.exports = { POLICY, REFERENCE, ASYNC_DESCRIPTOR_EXPERIMENT, readCommittedAsyncDescriptorExperiment, CLOSURE_EXPERIMENT, readCommittedClosureExperiment, SCHEMA, MAX_LINEAGE_RELEASES, policyHistory, readCommittedPolicyAt, validateCommittedPolicyAt, fingerprintReleaseTree, readStableNumericPolicy, resolveNumericReplayMode }
