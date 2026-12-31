'use strict'

// Last source-bound evidence checks. No independent current pins can be
// supplied by this module; the separately reviewed caller must authenticate
// exact original bytes and actual live source/owner/remote state.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { execFileSync } = require('node:child_process')
const runtime = require('./reviewedNumericV29RuntimeBinding')
const need = condition => { if (!condition) throw new Error('Unverified V29 successor final proof') }
const hex = (value, n = 64) => typeof value === 'string' && value.length === n && /^[0-9a-f]+$/.test(value)
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const exact = (value, keys) => record(value) && JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...keys].sort())
const stable = value => Array.isArray(value) ? value.map(stable) : record(value)
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value
const same = (left, right) => JSON.stringify(stable(left)) === JSON.stringify(stable(right))
const digest = value => createHash('sha256').update(value).digest('hex')
const within = (value, begin, end) => Number.isFinite(Date.parse(value))
  && Date.parse(begin) <= Date.parse(value) && Date.parse(value) <= Date.parse(end)
const meta = st => [st.dev, st.ino, st.uid, st.gid, st.mode, st.nlink, st.size, st.mtimeMs, st.ctimeMs]
function stableOwnedFile(file, limit = 16 * 1024 * 1024) {
  const stat = fs.lstatSync(file)
  need(stat.isFile() && !stat.isSymbolicLink() && stat.uid === 501 && stat.nlink === 1
    && fs.realpathSync(file) === file && stat.size > 0 && stat.size <= limit)
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
  try {
    need(same(meta(stat), meta(fs.fstatSync(fd))))
    const bytes = fs.readFileSync(fd)
    need(bytes.length === stat.size && same(meta(stat), meta(fs.fstatSync(fd))) && same(meta(stat), meta(fs.lstatSync(file))))
    return { bytes, metadata: meta(stat) }
  } finally { fs.closeSync(fd) }
}
// Independent reviewer body is bound to the exact current source/evidence
// excluding only its own digest to avoid a self-reference. Reviewer identity
// is not authority until this body digest is pinned by independently reviewed
// tracked source, as in the original C67 review mechanism.
function validateIndependentReview(body, expected, begin, end) {
  need(exact(body, ['schema', 'status', 'source_sha', 'source_tree', 'scope_sha256',
    'binding_sha256', 'prepared_by', 'reviewed_by', 'reviewed_at', 'no_publication_claim'])
    && body.schema === 'reviewed-v29-successor-independent-proof-v1'
    && body.status === 'PASS_ACTUAL_OBSERVATION_ONLY' && body.source_sha === expected.source_sha
    && body.source_tree === expected.source_tree && body.scope_sha256 === expected.scope_sha256
    && body.binding_sha256 === expected.binding_sha256 && body.no_publication_claim === true
    && hex(body.scope_sha256) && hex(body.binding_sha256) && typeof body.prepared_by === 'string' && body.prepared_by.trim()
    && typeof body.reviewed_by === 'string' && body.reviewed_by.trim() && body.prepared_by !== body.reviewed_by
    && within(body.reviewed_at, begin, end))
}
function validateLeaseProof(body, owner, expected) {
  need(exact(body, ['schema', 'lease_file', 'lease_metadata', 'owner_token', 'owner_pid', 'owner_start_identity',
    'owner_process_cwd', 'observed_at', 'source_sha', 'source_tree'])
    && body.schema === 'reviewed-v29-successor-owner-process-lease-v1'
    && body.lease_file === expected.lease_file && body.owner_token === owner.remote_owner_token
    && body.owner_pid === owner.owner_pid && body.owner_start_identity === owner.owner_start_identity
    && body.owner_process_cwd === owner.owner_root && body.source_sha === owner.source_sha && body.source_tree === owner.source_tree
    && Array.isArray(body.lease_metadata) && body.lease_metadata.length === 9
    && body.lease_metadata[0] === owner.lease_dev && body.lease_metadata[1] === owner.lease_ino && body.lease_metadata[2] === owner.lease_uid
    && within(body.observed_at, owner.fresh_window.observed_start_at, owner.fresh_window.observed_end_at))
}
// Validate actual physical release-owner ref, live local process start/UID and
// observed cwd. This is separate from the host-heavy process lock; no token or
// PID is inferred from that unrelated lock.
function verifyLiveLease(body, owner, expected) {
  validateLeaseProof(body, owner, expected)
  need(expected.lease_file === path.join(expected.owner_git_dir, 'refs/worktree/release-owner'))
  const lease = stableOwnedFile(body.lease_file, 1024)
  need(same(lease.metadata, body.lease_metadata) && lease.bytes.toString('utf8') === owner.remote_owner_token + '\n')
  const env = { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', LC_ALL: 'C', LANG: 'C' }
  const pid = String(owner.owner_pid)
  const processInfo = execFileSync('/bin/ps', ['-p', pid, '-o', 'uid=,lstart='], { env, encoding: 'utf8', timeout: 5000 }).trim()
  const match = processInfo.match(/^(\d+)\s+(.+)$/)
  need(match && Number(match[1]) === owner.lease_uid && match[2].replace(/\s+/g, ' ') === owner.owner_start_identity)
  const cwd = execFileSync('/usr/sbin/lsof', ['-a', '-p', pid, '-d', 'cwd', '-Fn'], { env, encoding: 'utf8', timeout: 5000 })
    .split('\n').filter(line => line.startsWith('n'))
  need(same(cwd, ['n' + body.owner_process_cwd]))
  const after = stableOwnedFile(body.lease_file, 1024)
  need(same(after.metadata, lease.metadata) && same([...after.bytes], [...lease.bytes]))
}
function validateInstallLifecycle(value, expected, begin, end) {
  need(exact(value, ['schema', 'source_sha', 'source_tree', 'dependency_root', 'lock_sha256', 'audit_policy_sha256',
    'manifest_sha256', 'integrity_sha256', 'context_toolchain', 'report_toolchain', 'install_command_sha256',
    'postinstall_command_sha256', 'install_log_sha256', 'install_exit_sha256', 'started_at', 'finished_at', 'exit_code'])
    && value.schema === 'reviewed-v29-successor-frozen-install-lifecycle-v1'
    && value.exit_code === 0 && within(value.started_at, begin, end) && within(value.finished_at, begin, end)
    && Date.parse(value.started_at) <= Date.parse(value.finished_at))
  for (const key of ['source_sha', 'source_tree', 'dependency_root', 'lock_sha256', 'audit_policy_sha256', 'manifest_sha256',
    'integrity_sha256', 'context_toolchain', 'report_toolchain', 'install_command_sha256', 'postinstall_command_sha256',
    'install_log_sha256', 'install_exit_sha256']) need(value[key] === expected[key])
}
function validateCommandTerminal(value, argvDigest, stdoutDigest, begin, end) {
  need(exact(value, ['schema', 'argv_sha256', 'stdout_sha256', 'stderr_sha256', 'started_at', 'finished_at', 'exit_code'])
    && value.schema === 'reviewed-v29-successor-frozen-command-v1' && value.argv_sha256 === argvDigest
    && value.stdout_sha256 === stdoutDigest && hex(value.stderr_sha256) && value.exit_code === 0
    && within(value.started_at, begin, end) && within(value.finished_at, begin, end) && Date.parse(value.started_at) <= Date.parse(value.finished_at))
}
// Report toolchain must be computed from the actual installed versions and
// exact frozen lock bytes, not accepted from the lifecycle summary alone.
function reportToolchainFingerprint(versions, lockDigest) {
  need(exact(versions, ['node', 'expo', 'metro', 'zlib', 'brotli']) && Object.values(versions).every(value => typeof value === 'string' && value.length > 0)
    && hex(lockDigest))
  const ordered = Object.fromEntries(['node', 'expo', 'metro', 'zlib', 'brotli'].map(key => [key, versions[key]]))
  return digest(Buffer.from(JSON.stringify({ versions: ordered, lockfile: { name: 'yarn.lock', fingerprint: lockDigest } })))
}
function verifyInstallLifecycle({ lifecycle, expected, evidenceRoot, root, manifestLockRaw, installLogRaw, installExitRaw, begin, end }) {
  validateInstallLifecycle(lifecycle, expected, begin, end)
  need(installExitRaw.toString('utf8') === '0\n' && digest(installLogRaw) === expected.install_log_sha256
    && digest(installExitRaw) === expected.install_exit_sha256)
  const logs = installLogRaw.toString('utf8')
  need(logs.startsWith('yarn install v1.22.22\n') && logs.includes('Applying patches...') && /Done in [0-9.]+s\.\s*$/.test(logs))
  // Actual reviewed command and raw stdout/stderr receipts for the frozen
  // install and postinstall; no guessed argv or generic success status.
  for (const [digestKey, argvKey, stdoutKey] of [
    ['install_command_sha256', 'install_argv_sha256', 'install_stdout_sha256'],
    ['postinstall_command_sha256', 'postinstall_argv_sha256', 'postinstall_stdout_sha256'],
  ]) {
    const terminal = runtime.verifySealedJson(runtime.readRawEvidence(evidenceRoot, expected[digestKey]), expected[digestKey])
    validateCommandTerminal(terminal, expected[argvKey], expected[stdoutKey], begin, end)
    runtime.readRawEvidence(evidenceRoot, terminal.stdout_sha256, 16 * 1024 * 1024, true)
    runtime.readRawEvidence(evidenceRoot, terminal.stderr_sha256, 4 * 1024 * 1024, true)
  }
  const dependencyRoot = fs.realpathSync(path.join(root, 'node_modules'))
  need(dependencyRoot === expected.dependency_root)
  const files = [['package.json', expected.manifest_sha256], ['yarn.lock', expected.lock_sha256],
    ['scripts/yarn-audit-accepted.json', expected.audit_policy_sha256], ['node_modules/.yarn-integrity', expected.integrity_sha256]]
  const rows = files.map(([rel, hash]) => {
    const absolute = rel === 'node_modules/.yarn-integrity' ? path.join(dependencyRoot, '.yarn-integrity') : path.join(root, rel)
    need(hex(hash) && digest(stableOwnedFile(absolute).bytes) === hash)
    return `${hash}  ${rel}\n`
  })
  need(manifestLockRaw.toString('utf8') === rows.join(''))
  const packageVersion = name => JSON.parse(stableOwnedFile(path.join(dependencyRoot, name, 'package.json'), 1024 * 1024).bytes.toString('utf8')).version
  const actualVersions = { node: process.version.slice(1), expo: packageVersion('expo'), metro: packageVersion('metro'),
    zlib: process.versions.zlib, brotli: process.versions.brotli }
  need(same(actualVersions, expected.versions)
    && reportToolchainFingerprint(actualVersions, expected.lock_sha256) === expected.report_toolchain
    && require('./metroCacheInputs').getToolchainRevision(root) === expected.context_toolchain)
}
module.exports = { validateIndependentReview, validateLeaseProof, verifyLiveLease, validateInstallLifecycle, validateCommandTerminal, verifyInstallLifecycle, reportToolchainFingerprint }
