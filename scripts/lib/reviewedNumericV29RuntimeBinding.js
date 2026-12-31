'use strict'

// Read-only exact runtime facts for a separately reviewed V29 successor.
// This module cannot authorize a build, push or publication by itself.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const BE_SHA = '1505fc49dce6bed27c040f8c6861af86162381a4'
const BE_TREE = '2a00ec8d08d017d18f3774093c889c0eae03a88d'
const HELPER_PATH = 'deploy/prod/web_ssr_release.py'
const HELPER_SHA256 = '56e70c7e224e885591943b22088ddb2ffefef564830c56a11f10ff71dee3470d'
const MAX_FILES = 250000
const MAX_FILE_BYTES = 1024 * 1024 * 1024
const MAX_TREE_BYTES = 24 * 1024 * 1024 * 1024
const MAX_OBJECT_FILES = 200000
const MAX_OBJECT_FILE_BYTES = 8 * 1024 * 1024 * 1024
const need = condition => { if (!condition) throw new Error('Unverified V29 successor runtime binding') }
const hex = (value, n = 64) => typeof value === 'string' && value.length === n && /^[0-9a-f]+$/.test(value)
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const exact = (value, keys) => record(value) && JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...keys].sort())
const stable = value => Array.isArray(value) ? value.map(stable) : record(value)
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value
const same = (left, right) => JSON.stringify(stable(left)) === JSON.stringify(stable(right))
const digest = value => createHash('sha256').update(value).digest('hex')
const metadata = st => ({ dev: st.dev, ino: st.ino, uid: st.uid, gid: st.gid, mode: st.mode,
  links: st.nlink, size: st.size, mtime_ms: st.mtimeMs, ctime_ms: st.ctimeMs })
const within = (value, start, end) => Number.isFinite(Date.parse(value))
  && Date.parse(start) <= Date.parse(value) && Date.parse(value) <= Date.parse(end)
const relativePath = value => typeof value === 'string' && value.length > 0 && value.length <= 2048
  && !path.isAbsolute(value) && !value.includes('\\') && !value.includes('\0')
  && value.split('/').every(part => Boolean(part) && part !== '.' && part !== '..')
function rootIdentity(root) {
  const stat = fs.lstatSync(root)
  need(path.isAbsolute(root) && path.resolve(root) === root && fs.realpathSync(root) === root
    && stat.isDirectory() && !stat.isSymbolicLink() && stat.uid === 501 && stat.gid === 20
    && (stat.mode & 0o022) === 0)
  return metadata(stat)
}
// Destination evidence may be 0755 only inside a verified private owned
// ancestor; public or group-writable ancestors do not protect private bytes.
function verifyPrivateAncestor(root) {
  need(path.isAbsolute(root) && path.resolve(root) === root && fs.realpathSync(root) === root)
  let dir = root
  for (;;) {
    const stat = fs.lstatSync(dir)
    need(stat.isDirectory() && !stat.isSymbolicLink() && fs.realpathSync(dir) === dir)
    if (stat.uid === 501 && (stat.mode & 0o077) === 0) return dir
    const parent = path.dirname(dir)
    need(parent !== dir && stat.uid === 501 && (stat.mode & 0o022) === 0)
    dir = parent
  }
}
function verifySealedJson(raw, expectedDigest, limit = 16 * 1024 * 1024) {
  need(Buffer.isBuffer(raw) && raw.length > 0 && raw.length <= limit && hex(expectedDigest) && digest(raw) === expectedDigest)
  return JSON.parse(raw.toString('utf8'))
}
function readRawEvidence(root, expectedDigest, limit = 16 * 1024 * 1024, allowEmpty = false) {
  need(hex(expectedDigest))
  verifyPrivateAncestor(root)
  const file = safeFile(root, expectedDigest), st = fs.lstatSync(file)
  need(st.isFile() && st.uid === 501 && st.nlink === 1 && (st.mode & 0o077) === 0 && st.size >= (allowEmpty ? 0 : 1) && st.size <= limit)
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
  try {
    need(same(metadata(st), metadata(fs.fstatSync(fd))))
    const raw = fs.readFileSync(fd)
    need(raw.length === st.size && digest(raw) === expectedDigest && same(metadata(st), metadata(fs.fstatSync(fd)))
      && same(metadata(st), metadata(fs.lstatSync(file))))
    return raw
  } finally { fs.closeSync(fd) }
}
function safeFile(root, rel) {
  need(relativePath(rel))
  const file = path.join(root, rel)
  need(fs.realpathSync(file) === file)
  return file
}
function hashRegular(file, maxBytes = MAX_FILE_BYTES) {
  const stat = fs.lstatSync(file)
  need(stat.isFile() && !stat.isSymbolicLink() && fs.realpathSync(file) === file
    && stat.size >= 0 && stat.size <= maxBytes && stat.uid === 501)
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
  try {
    need(same(metadata(stat), metadata(fs.fstatSync(fd))))
    const hash = createHash('sha256'), buffer = Buffer.alloc(1024 * 1024)
    let bytes = 0
    for (;;) {
      const n = fs.readSync(fd, buffer, 0, buffer.length, null)
      if (!n) break
      bytes += n; need(bytes <= stat.size)
      hash.update(buffer.subarray(0, n))
    }
    need(bytes === stat.size && same(metadata(stat), metadata(fs.fstatSync(fd)))
      && same(metadata(stat), metadata(fs.lstatSync(file))))
    return { metadata: metadata(stat), sha256: hash.digest('hex') }
  } finally { fs.closeSync(fd) }
}

// Current BE only. D8 tracked 3a4f remains historical and is never substituted
// for the actual live reported head. Both tracked and live helper digests must
// have come from separately authenticated raw readbacks; this pure check is
// insufficient to authorize a release without that actual evidence.
function validateBackendTracking(value, observationStart, observationEnd) {
  need(exact(value, ['schema', 'backend_sha', 'backend_tree', 'actual_server_head', 'tracked_artifact',
    'tracked_helper_sha256', 'server_helper_sha256', 'observed_at', 'remote_master_sha', 'backend_terminal_sha256',
    'tracked_command_sha256', 'actual_server_command_sha256'])
    && value.schema === 'reviewed-v29-successor-current-backend-helper-v1'
    && value.backend_sha === BE_SHA && value.backend_tree === BE_TREE && value.actual_server_head === BE_SHA
    && value.remote_master_sha === BE_SHA && value.tracked_artifact === HELPER_PATH
    && value.tracked_helper_sha256 === HELPER_SHA256 && value.server_helper_sha256 === HELPER_SHA256
    && within(value.observed_at, observationStart, observationEnd)
    && [value.backend_terminal_sha256, value.tracked_command_sha256, value.actual_server_command_sha256].every(item => hex(item))
    && value.tracked_command_sha256 !== value.actual_server_command_sha256)
}

// Verify exact raw command and terminal receipts separately from their
// semantic summary. The actual independently approved command/argv and
// protected transport pins are deliberately passed only from sealed review,
// not read from the caller's environment. Still no live mutating operation.
function verifyBackendTrackingEvidence(value, evidenceRoot, start, end, commandPins) {
  validateBackendTracking(value, start, end)
  need(exact(commandPins, ['tracked_argv_sha256', 'server_argv_sha256', 'terminal_sha256'])
    && Object.values(commandPins).every(item => hex(item))
    && value.backend_terminal_sha256 === commandPins.terminal_sha256)
  const read = hash => verifySealedJson(readRawEvidence(evidenceRoot, hash), hash)
  const terminal = read(value.backend_terminal_sha256)
  need(exact(terminal, ['schema', 'backend_sha', 'backend_tree', 'remote_master_sha', 'actual_server_head',
    'tracked_clean', 'helper_sha256', 'observed_at', 'error'])
    && terminal.schema === 'reviewed-v29-backend-live-terminal-v1' && terminal.backend_sha === BE_SHA
    && terminal.backend_tree === BE_TREE && terminal.remote_master_sha === BE_SHA && terminal.actual_server_head === BE_SHA
    && terminal.tracked_clean === true && terminal.helper_sha256 === HELPER_SHA256 && terminal.error === null
    && within(terminal.observed_at, start, end))
  for (const [kind, receipt, argv] of [['tracked', value.tracked_command_sha256, commandPins.tracked_argv_sha256],
    ['live', value.actual_server_command_sha256, commandPins.server_argv_sha256]]) {
    const command = read(receipt)
    need(exact(command, ['schema', 'kind', 'argv_sha256', 'started_at', 'finished_at', 'exit_code', 'stdout_sha256', 'stderr_sha256'])
      && command.schema === 'reviewed-v29-backend-read-command-v1' && command.kind === kind && command.argv_sha256 === argv
      && command.exit_code === 0 && within(command.started_at, start, end) && within(command.finished_at, start, end)
      && Date.parse(command.started_at) <= Date.parse(command.finished_at))
    const reported = read(command.stdout_sha256)
    need(exact(reported, ['head', 'tree', 'helper_sha256', 'clean', 'remote_master_sha'])
      && reported.head === BE_SHA && reported.tree === BE_TREE && reported.helper_sha256 === HELPER_SHA256
      && reported.clean === true && reported.remote_master_sha === BE_SHA)
    // Empty stderr is genuine input too; authenticate exact original bytes.
    readRawEvidence(evidenceRoot, command.stderr_sha256, 1024 * 1024, true)
  }
}
// Re-read all actual files, directories and symlink targets in one identified
// installed root. Separate roots have separately observed inode identities;
// old-root identities are never compared as if they were the new root's.
function inventoryTree(root) {
  const initial = rootIdentity(root), rows = []
  let bytes = 0
  function walk(dir, relative) {
    const st = fs.lstatSync(dir), before = metadata(st)
    need(st.isDirectory() && !st.isSymbolicLink() && fs.realpathSync(dir) === dir && st.uid === 501)
    const entries = fs.readdirSync(dir).sort()
    for (const entry of entries) {
      const rel = relative ? `${relative}/${entry}` : entry
      need(relativePath(rel) && rows.length < MAX_FILES)
      const file = path.join(dir, entry), info = fs.lstatSync(file), meta = metadata(info)
      need(info.uid === 501)
      if (info.isDirectory()) {
        need(!info.isSymbolicLink() && fs.realpathSync(file) === file)
        rows.push({ path: rel, kind: 'directory', metadata: meta })
        walk(file, rel)
      } else if (info.isSymbolicLink()) {
        const target = fs.readlinkSync(file), resolved = fs.realpathSync(file)
        need(!path.isAbsolute(target) && resolved.startsWith(root + path.sep)
          && same(meta, metadata(fs.lstatSync(file))) && fs.readlinkSync(file) === target)
        rows.push({ path: rel, kind: 'symlink', metadata: meta, target })
      } else {
        need(info.isFile() && bytes + info.size <= MAX_TREE_BYTES)
        const actual = hashRegular(file)
        need(same(meta, actual.metadata))
        bytes += info.size
        rows.push({ path: rel, kind: 'file', metadata: actual.metadata, sha256: actual.sha256 })
      }
    }
    need(same(before, metadata(fs.lstatSync(dir))) && same(entries, fs.readdirSync(dir).sort()))
  }
  walk(root, '')
  need(same(initial, rootIdentity(root)))
  return { root, identity: initial, count: rows.length, bytes, rows }
}
function verifyActualInventory(root, expected, rawDigest) {
  // Sealed expected actual inventory digest is a dependency of the reviewed
  // current record. Caller authenticates exact original raw bytes as well.
  need(hex(rawDigest) && digest(Buffer.from(JSON.stringify(stable(expected)))) === rawDigest)
  const actual = inventoryTree(root)
  need(same(actual, expected))
  return actual
}
function verifyIndependentRoots(retainedBefore, retainedAfter, finalBefore, finalAfter) {
  need(Array.isArray(retainedBefore) && retainedBefore.length >= 2 && same(retainedBefore, retainedAfter)
    && same(finalBefore, finalAfter))
  const roots = [...retainedBefore, finalBefore]
  need(roots.every(row => record(row) && typeof row.root === 'string' && record(row.identity)
    && path.isAbsolute(row.root) && path.resolve(row.root) === row.root))
  need(new Set(roots.map(row => row.root)).size === roots.length
    && new Set(roots.map(row => `${row.identity.dev}:${row.identity.ino}`)).size === roots.length)
  need(roots.every((a, i) => roots.every((b, j) => i === j || !b.root.startsWith(a.root + path.sep))))
  for (const row of roots) need(same(rootIdentity(row.root), row.identity))
}

// Verify sealed before/after raw observations and re-read actual current
// inventories. Caller must independently authenticate the pinned digests and
// observation times. This function never mutates roots or treats old/current
// inode identity as interchangeable.
function verifyRuntimeInventories({ rawBefore, rawAfter, beforeDigest, afterDigest, observationStart, observationEnd }) {
  need(beforeDigest !== afterDigest)
  const before = verifySealedJson(rawBefore, beforeDigest, 128 * 1024 * 1024)
  const after = verifySealedJson(rawAfter, afterDigest, 128 * 1024 * 1024)
  for (const row of [before, after]) {
    need(exact(row, ['schema', 'observed_at', 'retained', 'final'])
      && row.schema === 'reviewed-v29-runtime-inventories-v1' && within(row.observed_at, observationStart, observationEnd))
  }
  need(Date.parse(before.observed_at) < Date.parse(after.observed_at))
  verifyIndependentRoots(before.retained, after.retained, before.final, after.final)
  for (const expected of [...after.retained, after.final]) {
    const actual = inventoryTree(expected.root)
    need(same(actual, expected))
  }
}

// Verify an exact content-addressed historical transfer scope without
// touching either tree. A new copy need not have the same inode as source;
// each independent endpoint's recorded actual metadata must match its own
// current file, and content hashes must be identical.
function validateTransferScope(scope, sourceRoot, destinationRoot, allowedRows) {
  need(exact(scope, ['schema', 'source_root', 'destination_root', 'files', 'source_untouched',
    'independent_review_sha256', 'object_transfer_sha256'])
    && scope.schema === 'reviewed-v29-successor-historical-transfer-v1'
    && scope.source_root === sourceRoot && scope.destination_root === destinationRoot
    && path.isAbsolute(sourceRoot) && path.resolve(sourceRoot) === sourceRoot
    && path.isAbsolute(destinationRoot) && path.resolve(destinationRoot) === destinationRoot
    && sourceRoot !== destinationRoot && !sourceRoot.startsWith(destinationRoot + path.sep)
    && !destinationRoot.startsWith(sourceRoot + path.sep) && scope.source_untouched === true
    && hex(scope.independent_review_sha256) && hex(scope.object_transfer_sha256)
    && Array.isArray(scope.files) && scope.files.length > 0 && scope.files.length <= MAX_FILES
    && Array.isArray(allowedRows) && allowedRows.length === scope.files.length)
  let prior = '', declaredBytes = 0
  for (const [index, row] of scope.files.entries()) {
    need(exact(row, ['path', 'sha256', 'source_metadata', 'destination_metadata'])
      && relativePath(row.path) && row.path > prior && hex(row.sha256)
      && same({ path: row.path, sha256: row.sha256 }, allowedRows[index]))
    prior = row.path
    for (const meta of [row.source_metadata, row.destination_metadata]) {
      need(exact(meta, ['dev', 'ino', 'uid', 'gid', 'mode', 'links', 'size', 'mtime_ms', 'ctime_ms'])
        && meta.uid === 501 && meta.links === 1 && ['dev', 'ino', 'gid', 'mode', 'size'].every(key => Number.isSafeInteger(meta[key]) && meta[key] >= 0)
        && Number.isFinite(meta.mtime_ms) && Number.isFinite(meta.ctime_ms) && Number.isSafeInteger(meta.size)
        && meta.size >= 0 && meta.size <= MAX_FILE_BYTES && (meta.mode & 0o170000) === 0o100000)
    }
    need(row.source_metadata.size === row.destination_metadata.size
      && row.source_metadata.mode === row.destination_metadata.mode
      && (row.source_metadata.dev !== row.destination_metadata.dev || row.source_metadata.ino !== row.destination_metadata.ino))
    declaredBytes += row.source_metadata.size; need(declaredBytes <= MAX_TREE_BYTES)
  }
}
function verifyTransferFiles(scope, sourceRoot, destinationRoot, allowedRows) {
  validateTransferScope(scope, sourceRoot, destinationRoot, allowedRows)
  verifyPrivateAncestor(destinationRoot)
  const oldIdentity = rootIdentity(sourceRoot), newIdentity = rootIdentity(destinationRoot)
  need(oldIdentity.dev !== newIdentity.dev || oldIdentity.ino !== newIdentity.ino)
  let previous = '', bytes = 0
  for (const [index, row] of scope.files.entries()) {
    need(exact(row, ['path', 'sha256', 'source_metadata', 'destination_metadata'])
      && relativePath(row.path) && row.path > previous && hex(row.sha256)
      && same({ path: row.path, sha256: row.sha256 }, allowedRows[index]))
    previous = row.path
    const old = hashRegular(safeFile(sourceRoot, row.path)), current = hashRegular(safeFile(destinationRoot, row.path))
    need(old.sha256 === row.sha256 && current.sha256 === row.sha256
      && same(old.metadata, row.source_metadata) && same(current.metadata, row.destination_metadata)
      && (old.metadata.dev !== current.metadata.dev || old.metadata.ino !== current.metadata.ino)
      && old.metadata.size === current.metadata.size && old.metadata.mode === current.metadata.mode)
    bytes += old.metadata.size; need(bytes <= MAX_TREE_BYTES)
  }
  need(same(rootIdentity(sourceRoot), oldIdentity) && same(rootIdentity(destinationRoot), newIdentity))
}
const objectPath = value => relativePath(value) && value.length <= 256
  && (/^[a-f0-9]{2}\/[a-f0-9]{38}$/.test(value)
    || /^pack\/pack-[a-f0-9]{40}\.(?:pack|idx|rev|bitmap|mtimes|keep)$/.test(value)
    || /^pack\/(?:multi-pack-index|multi-pack-index-[a-f0-9]{40}\.bitmap)$/.test(value)
    || /^info\/(?:packs|commit-graph)$/.test(value)
    || /^info\/commit-graphs\/(?:commit-graph-chain|graph-[a-f0-9]{40}\.graph)$/.test(value))
function validateObjectIds(ids) {
  need(Array.isArray(ids) && ids.length > 0 && ids.length <= MAX_OBJECT_FILES
    && ids.every((id, i) => hex(id, 40) && (i === 0 || ids[i - 1] < id)))
}
function validateObjectTransferScope(scope, expected) {
  need(exact(scope, ['schema', 'source_common_git_dir', 'destination_common_git_dir', 'baseline_object_ids',
    'transferred_object_ids', 'files', 'independent_review_sha256'])
    && scope.schema === 'reviewed-v29-successor-exact-object-transfer-v1'
    && scope.source_common_git_dir === expected.source_common_git_dir
    && scope.destination_common_git_dir === expected.destination_common_git_dir
    && path.isAbsolute(scope.source_common_git_dir) && path.resolve(scope.source_common_git_dir) === scope.source_common_git_dir
    && path.isAbsolute(scope.destination_common_git_dir) && path.resolve(scope.destination_common_git_dir) === scope.destination_common_git_dir
    && scope.source_common_git_dir !== scope.destination_common_git_dir
    && !scope.source_common_git_dir.startsWith(scope.destination_common_git_dir + path.sep)
    && !scope.destination_common_git_dir.startsWith(scope.source_common_git_dir + path.sep)
    && hex(scope.independent_review_sha256) && same(scope.baseline_object_ids, expected.baseline_object_ids)
    && same(scope.transferred_object_ids, expected.transferred_object_ids)
    && Array.isArray(scope.files) && scope.files.length > 0 && scope.files.length <= MAX_OBJECT_FILES
    && same(scope.files, expected.files))
  validateObjectIds(scope.baseline_object_ids); validateObjectIds(scope.transferred_object_ids)
  const baseline = new Set(scope.baseline_object_ids)
  need(scope.transferred_object_ids.every(id => !baseline.has(id)))
  let previous = '', bytes = 0
  for (const row of scope.files) {
    need(exact(row, ['path', 'sha256', 'source_metadata', 'destination_metadata']) && objectPath(row.path)
      && row.path > previous && hex(row.sha256))
    previous = row.path
    for (const m of [row.source_metadata, row.destination_metadata]) {
      need(exact(m, ['dev', 'ino', 'uid', 'gid', 'mode', 'links', 'size', 'mtime_ms', 'ctime_ms'])
        && m.uid === 501 && m.gid === 20 && m.links === 1 && (m.mode & 0o170000) === 0o100000
        && Number.isSafeInteger(m.size) && m.size >= 0 && m.size <= MAX_OBJECT_FILE_BYTES)
    }
    need(row.source_metadata.size === row.destination_metadata.size
      && row.source_metadata.mode === row.destination_metadata.mode
      && (row.source_metadata.dev !== row.destination_metadata.dev || row.source_metadata.ino !== row.destination_metadata.ino))
    bytes += row.source_metadata.size; need(bytes <= MAX_TREE_BYTES)
  }
}
function verifyObjectTransfer(scope, expected) {
  return verifyObjectTransferDestination(scope, expected, null)
}
function verifyObjectTransferDestination(scope, expected, admittedDestinationRows) {
  validateObjectTransferScope(scope, expected)
  const source = path.join(scope.source_common_git_dir, 'objects'), destination = path.join(scope.destination_common_git_dir, 'objects')
  const beforeSource = rootIdentity(source), beforeDestination = rootIdentity(destination)
  verifyPrivateAncestor(destination)
  need(beforeSource.dev !== beforeDestination.dev || beforeSource.ino !== beforeDestination.ino)
  for (const row of scope.files) {
    const old = hashRegular(safeFile(source, row.path), MAX_OBJECT_FILE_BYTES)
    const current = hashRegular(safeFile(destination, row.path), MAX_OBJECT_FILE_BYTES)
    const admitted = admittedDestinationRows === null ? row.destination_metadata : admittedDestinationRows.get(row.path)?.metadata
    need(admitted && old.sha256 === row.sha256 && current.sha256 === row.sha256
      && same(old.metadata, row.source_metadata) && same(current.metadata, admitted))
  }
  need(same(beforeSource, rootIdentity(source)) && same(beforeDestination, rootIdentity(destination)))
}
function collectObjectLayout(common, withHash) {
  const objects = path.join(common, 'objects'), rows = [], dirs = []
  let bytes = 0, visited = 0
  const walk = (dir, relative) => {
    const before = rootIdentity(dir), names = fs.readdirSync(dir).sort()
    dirs.push({ path: relative, metadata: before })
    for (const name of names) {
      need(++visited <= MAX_OBJECT_FILES + 512)
      const rel = relative ? `${relative}/${name}` : name, file = path.join(dir, name), st = fs.lstatSync(file)
      if (st.isDirectory()) {
        need((!relative && (/^[a-f0-9]{2}$/.test(name) || ['pack', 'info'].includes(name)))
          || (relative === 'info' && name === 'commit-graphs'))
        walk(file, rel)
      } else {
        need(objectPath(rel) && st.isFile() && !st.isSymbolicLink() && st.uid === 501 && st.gid === 20
          && st.nlink === 1 && fs.realpathSync(file) === file && st.size >= 0 && st.size <= MAX_OBJECT_FILE_BYTES)
        bytes += st.size; need(bytes <= MAX_TREE_BYTES)
        const actual = withHash ? hashRegular(file, MAX_OBJECT_FILE_BYTES) : null
        if (actual) need(same(actual.metadata, metadata(st)))
        rows.push({ path: rel, metadata: metadata(st), ...(actual ? { sha256: actual.sha256 } : {}) })
      }
    }
    need(same(before, rootIdentity(dir)) && same(names, fs.readdirSync(dir).sort()))
  }
  walk(objects, '')
  rows.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
  dirs.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
  return { rows, dirs }
}
function absent(file) {
  try { fs.lstatSync(file) } catch (error) { if (error.code === 'ENOENT') return; throw error }
  need(false)
}
// No extra physical pack/index/metadata file may be admitted simply
// because all logical object IDs already exist elsewhere. New reviewed
// candidate/owner objects are exactly their loose object paths; any new pack
// requires a separate actual independently reviewed transfer baseline.
function validatePhysicalObjectPaths(baselineRows, baselineIds, actualIds, actualRows) {
  need(Array.isArray(baselineRows) && Array.isArray(actualRows) && baselineRows.length > 0
    && baselineRows.every(row => objectPath(row.path)) && actualRows.every(row => objectPath(row.path)))
  validateObjectIds([...baselineIds].sort()); validateObjectIds([...actualIds].sort())
  const existing = new Set(baselineIds), actualSet = new Set(actualIds)
  need(baselineIds.every(id => actualSet.has(id)))
  const expected = [...baselineRows.map(row => row.path), ...actualIds.filter(id => !existing.has(id)).map(id => id.slice(0, 2) + '/' + id.slice(2))].sort()
  need(new Set(expected).size === expected.length && same(expected, actualRows.map(row => row.path).sort()))
}
// Exact native pre-push object closure. Cannot be called with a fabricated
// Git callback; the context must come from the physical protected owner hook.
// The actual baseline contents and object IDs remain independently sealed.
function validateReachableObjectIds(baselineIds, reachableIds, actualIds) {
  validateObjectIds([...baselineIds].sort()); validateObjectIds([...actualIds].sort())
  need(Array.isArray(reachableIds) && reachableIds.every(id => hex(id, 40)))
  const expected = new Set([...baselineIds, ...reachableIds])
  need(expected.size === actualIds.length && actualIds.every(id => expected.has(id)))
}
// Pure shape/transform check. Only the real protected context and branded
// predecessor verifier below may supply the actual sealed historical inputs.
function validateForwardObjectBaselineTransform(original, baseline, actualIds, actualLayout, transition, transfer) {
  const shape = value => {
    need(exact(value, ['schema', 'common_git_dir', 'object_ids', 'rows'])
      && value.schema === 'reviewed-v29-successor-native-object-baseline-v1'
      && Array.isArray(value.rows) && value.rows.length > 0 && value.rows.length <= MAX_OBJECT_FILES
      && value.rows.every((row, i) => exact(row, ['path', 'metadata', 'sha256']) && objectPath(row.path)
        && hex(row.sha256) && (i === 0 || value.rows[i - 1].path < row.path)
        && exact(row.metadata, ['dev', 'ino', 'uid', 'gid', 'mode', 'links', 'size', 'mtime_ms', 'ctime_ms'])))
    validateObjectIds(value.object_ids)
  }
  shape(original); shape(baseline)
  need(exact(actualLayout, ['rows', 'dirs']) && Array.isArray(actualLayout.dirs)
    && same(baseline, { schema: original.schema, common_git_dir: original.common_git_dir, object_ids: actualIds, rows: actualLayout.rows })
    && same(original.object_ids, [...transfer.baseline_object_ids, ...transfer.transferred_object_ids].sort()))
  validatePhysicalObjectPaths(original.rows, original.object_ids, baseline.object_ids, baseline.rows)
  const oldRows = new Map(original.rows.map(row => [row.path, row]))
  const newRows = new Map(baseline.rows.map(row => [row.path, row]))
  const changed = original.rows.filter(row => !same(row, newRows.get(row.path)))
  const emptyTreeSha = '4b825dc642cb6eb9a060e54bf8d69288fbee4904', emptyPath = emptyTreeSha.slice(0, 2) + '/' + emptyTreeSha.slice(2)
  need(exact(transition, ['object', 'before', 'after']) && transition.object === emptyTreeSha
    && changed.length === 1 && changed[0].path === emptyPath
    && same(changed[0], transition.before) && same(newRows.get(emptyPath), transition.after))
  const {mtime_ms: om, ctime_ms: oc, ...oldStable} = transition.before.metadata
  const {mtime_ms: nm, ctime_ms: nc, ...newStable} = transition.after.metadata
  need(transition.before.sha256 === transition.after.sha256 && same(oldStable, newStable)
    && [om, oc, nm, nc].every(Number.isFinite) && nm > om && nc > oc)
  // Historical transfer remains pinned to the original destination. Only an
  // actually transferred empty-tree row could use this exact sealed transition.
  for (const row of transfer.files) {
    const old = oldRows.get(row.path), current = newRows.get(row.path)
    need(old && current && old.sha256 === row.sha256 && same(old.metadata, row.destination_metadata)
      && (row.path === emptyPath ? same(old, transition.before) && same(current, transition.after) : same(old, current)))
  }
  return newRows
}
// An earlier, genuinely reviewed stage was not committed because a live
// cache continuity check failed before the hook. Preserve only its exact
// already observed objects. It is neither a commit nor current authorization.
const PRESERVED_STAGE_TREE_SHA = 'eccea7dacff143a61e4fe6ec80d8a05f7cef8724'
const PRESERVED_STAGE_RECEIPT_SHA256 = '1cf046e8c7effe9fee7713a0177837b00ec6a9ea0b7a894abeaef2fd72b514ed'
const PRESERVED_STAGE_AUDITOR_SHA256 = 'f788a8c9eee17af46671ee2775028d268c4c0c08e8a5366fd1cae1fa703bf541'
const PRESERVED_STAGE_GATE_SHA256 = '99b262c0bd719ff69ce7f8a95b79c2769ee8c0fcc40a505fe83c0852ec19952b'
const PRESERVED_STAGE_CAPTURE_SHA256 = '9b1f148b635bb62d19af58df90cc3501f0cbfcdba8ecafaeffce4e1cead643e9'
const PRESERVED_STAGE_INDEPENDENT_SHA256 = '55e1219e37336e8f1e75ca21a9d61d4d8dbdcd7c5c194bfe57c613d6fe2d8cca'
// Exact metadata-only refresh observed when the owner rebind restored two
// already-existing immutable blobs. Historical captures remain byte-for-byte
// unchanged. This returns expected rows, not a live-object or release approval.
const ownerRefreshSourceParentSha = '1fed147c347b23a3a049fc2cab7b25271ee42e80'
const OWNER_REBIND_TWO_BLOB_REVIEW_SHA256 = 'ddfc7a1108482070fa52b7bc64f87e1791ad5417be0623a9ccb8e2fe569e0ad5'
function expectedOwnerRebindTwoBlobRows(raw, historicalLayoutRaw) {
  const review = verifySealedJson(raw, OWNER_REBIND_TWO_BLOB_REVIEW_SHA256)
  const historicalLayout = verifySealedJson(historicalLayoutRaw, '0a3c1bf6cc2918d5e2f8b3740578c6cb3fe27ad627504e6ba2c894f8bd620bb0', 64 * 1024 * 1024)
  need(review.schema === 'reviewed-v29-forward-third-owner-rebind-two-blob-metadata-continuity-independent-v1'
    && review.status === 'GO_EXACT_TWO_BLOB_CONTINUITY_READBACK_ONLY_FRESH_ADMISSION_REQUIRED'
    && review.source_sha === '6d0e8078a560f41da058c3aa56c118c5a7df7a07' && review.source_tree === '9d8a03fa9c73669e8ac739cd0e7567678ecfa79d'
    && review.source_parent === ownerRefreshSourceParentSha
    && review.reviewed_by === '/root/v29_local_readback' && Number.isFinite(Date.parse(review.reviewed_at)) && Date.parse(review.reviewed_at) <= Date.now()
    && review.actual_owner_rebind_stage_sha256 === '6ad4eb52fdee44cd9bb4edd3544409484a3ff84c0260dd9e4166a760526721ac'
    && review.actual_failed_observation_terminal_sha256 === 'aa577bf2832068f55a342279c111576fbb6fb4ed382b4a9403fc8f1906e56088'
    && review.actual_failed_observation_log_sha256 === 'f7239f3da43cf9d00b6aabd27527731faac19905ef274c9fc43676df42f504ca'
    && review.actual_historical_layout_sha256 === '0a3c1bf6cc2918d5e2f8b3740578c6cb3fe27ad627504e6ba2c894f8bd620bb0'
    && review.prior_stage_capture_sha256 === 'f42355d1aa6c0935117da21dad7fd707f1e6ff0a6baa5c0d92ca810aca0b153a'
    && review.prior_stage_independent_sha256 === 'dfae19f914d3304f96e6bcfc89adddbfa20fc7954070800f5dcca013a82ba53f'
    && review.latest_stage_capture_sha256 === 'd45dbe5323942f4cfe42e80564ed661ca568fd974dbcbe8e56e0f2da2dd8588e'
    && review.latest_stage_independent_sha256 === 'b223106022363c3dc5f133c9821caa1f227fc6b3484bc343ee4ae3d8b59102b5'
    && review.original_python_projection_receipt_sha256 === 'cd4d4b7f0475ac5d1777a040e6883f25b57176a6d4f91d9e55af6dc2feeb7e9f'
    && review.runtime_node_exact_metadata_verified === true && review.runtime_node_version === 'v22.24.0'
    && review.runtime_node_exact_metadata_projection_sha256 === 'e0d140480335a0ad159ceb940422ebad007d2b3a8fe9baba0f9613d6ec756bdb'
    && Date.parse(review.runtime_metadata_projection_corrected_at) >= Date.parse(review.reviewed_at) && Date.parse(review.runtime_metadata_projection_corrected_at) <= Date.now()
    && review.prior_historical_rows === 591 && review.live_unchanged_metadata_rows === 589 && historicalLayout.rows.length === 591
    && review.only_mtime_ctime_changed === true && review.all_changed_object_bytes_and_oid_verified === true
    && review.exact_source_paths_reused_under_new_prior === true && review.old_metadata_restored_claim === false && review.release_authorized === false)
  const exactSources = [
    { oid: '0ba2c2ce7d7ae7696127ea184c26302ddbac5952', source: 'config/reviewed-numeric-dependency-transition.json' },
    { oid: 'f804d74acba2f90340b9c970249777c98692acb4', source: 'scripts/lib/reviewedNumericUnpublishedV29Successor.js' },
  ]
  need(Array.isArray(review.exact_metadata_transitions) && review.exact_metadata_transitions.length === exactSources.length)
  const rows = new Map(historicalLayout.rows.map(row => [row.path, row])), result = new Map()
  for (const [i, t] of review.exact_metadata_transitions.entries()) {
    const { oid, source } = exactSources[i], rel = oid.slice(0, 2) + '/' + oid.slice(2), old = rows.get(rel)
    need(exact(t, ['object', 'path', 'source_path', 'sha256', 'before', 'after'])
      && t.object === oid && t.path === rel && t.source_path === source && hex(t.sha256)
      && old && old.sha256 === t.sha256 && same(old.metadata, t.before))
    const { mtime_ms: om, ctime_ms: oc, ...before } = t.before
    const { mtime_ms: nm, ctime_ms: nc, ...after } = t.after
    need(same(before, after) && [om, oc, nm, nc].every(Number.isFinite) && nm > om && nc > oc)
    result.set(rel, { before: old, after: { ...old, metadata: t.after } })
  }
  return result
}
function verifyPreservedReviewedStageObjects(context, baseline, baselineDigest, liveRows) {
  const native = require('./reviewedNumericV29NativeContext')
  native.assertVerifiedContext(context)
  const evidenceDir = path.join(context.canonicalRoot, '.codex-temp/deploy/dependency-transitions')
  const sealed = sha => verifySealedJson(readRawEvidence(evidenceDir, sha, 64 * 1024 * 1024), sha, 64 * 1024 * 1024)
  const capture = sealed(PRESERVED_STAGE_CAPTURE_SHA256), stage = sealed(PRESERVED_STAGE_RECEIPT_SHA256)
  const audit = sealed(PRESERVED_STAGE_AUDITOR_SHA256), gate = sealed(PRESERVED_STAGE_GATE_SHA256), independent = sealed(PRESERVED_STAGE_INDEPENDENT_SHA256)
  need(stage.status === 'PASS_ACTUAL_FORWARD_SECOND_PRIOR_EXACT_STAGE' && stage.actual_staged_tree === PRESERVED_STAGE_TREE_SHA
    && stage.actual_staged_index_entries === 11793 && stage.actual_relative_paths === 19 && stage.actual_aggregate_paths === 54 && stage.release_authorized === false)
  for (const review of [audit, gate]) need(review.status === 'GO_SOURCE_STAGE_ONLY' && review.actual_staged_tree === PRESERVED_STAGE_TREE_SHA
    && review.actual_staged_index_entries === stage.actual_staged_index_entries && review.semantic_index_sha256 === stage.actual_staged_index_sha256
    && review.actual_post_stage_sha256 === PRESERVED_STAGE_RECEIPT_SHA256 && review.release_authorized === false && review.no_publication_claim === true)
  need(audit.reviewed_by !== gate.reviewed_by && gate.review_auditor_sha256 === PRESERVED_STAGE_AUDITOR_SHA256
    && capture.status === 'ACTUAL_REVIEWED_STAGE_READONLY_INVENTORY_CAPTURED' && capture.actual_staged_tree === PRESERVED_STAGE_TREE_SHA
    && capture.actual_staged_index_sha256 === stage.actual_staged_index_sha256 && capture.actual_stage_sha256 === PRESERVED_STAGE_RECEIPT_SHA256
    && capture.actual_first_review_sha256 === PRESERVED_STAGE_AUDITOR_SHA256 && capture.transformed_baseline_sha256 === baselineDigest
    && capture.baseline_rows === 511 && capture.baseline_object_count === 148674 && capture.actual_object_count === 148700 && capture.actual_physical_rows === 537
    && capture.all_baseline_rows_unchanged === true && capture.all_added_reachable_from_exact_stage === true && same(capture.exact_unexplained_without_preservation_root, [])
    && capture.source_changes === false && capture.object_mutations === false && capture.release_authorized === false)
  // Actual independent history-only review is bound after publication failure,
  // not a re-label of the previous release or permission to build.
  need(independent.schema === 'reviewed-v29-forward-second-staged-object-inventory-independent-v1'
    && independent.status === 'GO_EXACT_PREVIOUS_STAGE_HISTORY_ONLY_NO_PUBLICATION_ADMISSION'
    && independent.reviewed_by === '/root/v29_local_readback' && independent.reviewed_by !== capture.reviewed_by
    && Date.parse(independent.reviewed_at) >= Date.parse(capture.observed_end_at) && Date.parse(independent.reviewed_at) <= Date.now()
    && independent.source_sha === stage.source_sha && independent.actual_staged_tree === PRESERVED_STAGE_TREE_SHA
    && independent.actual_stage_sha256 === PRESERVED_STAGE_RECEIPT_SHA256 && independent.actual_first_review_sha256 === PRESERVED_STAGE_AUDITOR_SHA256
    && independent.actual_second_review_sha256 === PRESERVED_STAGE_GATE_SHA256 && independent.actual_object_continuity_readback_sha256 === PRESERVED_STAGE_CAPTURE_SHA256
    && independent.actual_staged_index_sha256 === stage.actual_staged_index_sha256 && independent.actual_baseline_sha256 === baselineDigest
    && independent.actual_object_ids_sha256 === capture.actual_object_ids_sha256 && independent.actual_object_layout_sha256 === capture.actual_object_layout_sha256
    && independent.actual_object_ids === 148700 && independent.actual_physical_rows === 537 && independent.prior_object_ids === 148674 && independent.prior_physical_rows === 511
    && same(independent.all_added_ids,capture.all_added_ids) && independent.all_added_live_content_and_oid_verified === true
    && independent.all_added_reachable_from_exact_stage === true && independent.all_captured_live_metadata_verified === true
    && independent.all_prior_captured_rows_unchanged === true && independent.no_publication_claim === true && independent.release_authorized === false)
  const actualIds = sealed(capture.actual_object_ids_sha256), actualLayout = sealed(capture.actual_object_layout_sha256)
  need(actualIds.length === 148700 && actualLayout.rows.length === 537)
  validateObjectIds(actualIds)
  const old = new Set(baseline.object_ids), extras = actualIds.filter(id=>!old.has(id)), capturedRows = new Map(actualLayout.rows.map(row=>[row.path,row]))
  need(extras.length === 26 && extras.includes(PRESERVED_STAGE_TREE_SHA) && same(extras, capture.all_added_ids)
    && baseline.rows.every(row=>same(row,capturedRows.get(row.path))))
  validatePhysicalObjectPaths(baseline.rows, baseline.object_ids, actualIds, actualLayout.rows)
  const safe = native.protectedEnvironmentFor(context, context.ownerRoot)
  const git = (...args) => require('node:child_process').execFileSync('/usr/bin/git', args, {cwd:context.ownerRoot,env:safe,stdio:['ignore','pipe','pipe'],timeout:120000,maxBuffer:32*1024*1024}).toString().trim()
  need(git('cat-file','-t',PRESERVED_STAGE_TREE_SHA)==='tree')
  const reach = new Set(git('rev-list','--objects','--no-object-names',PRESERVED_STAGE_TREE_SHA).split('\n'))
  const live = new Map(liveRows.map(row=>[row.path,row]))
  // Return only the exact captured additions, not all reachable objects.
  for (const id of extras) {
    const file = id.slice(0,2)+'/'+id.slice(2)
    need(reach.has(id) && same(capturedRows.get(file),live.get(file)))
  }
  // The next actual reviewed memo-correction stage was also not committed:
  // ordinary precommit lint rejected one hook-like variable name. Preserve
  // its exact ten additional objects, without adding arbitrary stage roots.
  const secondStageTreeSha = '7399827c1b677484f7fd7c21bfd94cf5f385d292'
  const secondStageReceiptSha256 = '9e2c69267e77331805f5e67751c17fa8dfdb1912ab7839201952fc036cf9e580'
  const secondStageAuditorSha256 = '336e08acf50fe0f49631e9b83677533f5951bbe22a19dab6233284a640cede9e'
  const secondStageGateSha256 = '945a4b655ccb593a34bf9df570f1f5177d30c032befb32bfe015bce31170daf7'
  const secondStageCaptureSha256 = 'e6de9a6045f125cc602f1b6fec0a49767ae89cd6269fc6308007837876804554'
  const secondStageIndependentSha256 = 'eaee200628f1a25975d5483bf6faad08f8f9fd6aab179623b4042cb952a6920e'
  const nextCapture = sealed(secondStageCaptureSha256), nextStage = sealed(secondStageReceiptSha256)
  const nextAudit = sealed(secondStageAuditorSha256), nextGate = sealed(secondStageGateSha256), nextIndependent = sealed(secondStageIndependentSha256)
  need(nextStage.status === 'PASS_ACTUAL_FORWARD_SECOND_MEMO_PRIOR_EXACT_STAGE' && nextStage.actual_staged_tree === secondStageTreeSha
    && nextStage.actual_staged_index_entries === 11793 && nextStage.actual_relative_paths === 21 && nextStage.actual_aggregate_paths === 56 && nextStage.release_authorized === false)
  for (const review of [nextAudit, nextGate]) need(review.status === 'GO_SOURCE_STAGE_ONLY' && review.actual_staged_tree === secondStageTreeSha
    && review.actual_staged_index_entries === nextStage.actual_staged_index_entries && review.semantic_index_sha256 === nextStage.actual_staged_index_sha256
    && review.actual_post_stage_sha256 === secondStageReceiptSha256 && review.release_authorized === false && review.no_publication_claim === true)
  need(nextAudit.reviewed_by !== nextGate.reviewed_by && nextGate.review_auditor_sha256 === secondStageAuditorSha256
    && nextGate.prior_retained_stage_tree === PRESERVED_STAGE_TREE_SHA && nextGate.prior_staged_code_review_sha256 === PRESERVED_STAGE_GATE_SHA256
    && nextCapture.status === 'ACTUAL_REVIEWED_STAGE_READONLY_INVENTORY_CAPTURED' && nextCapture.actual_staged_tree === secondStageTreeSha
    && nextCapture.actual_staged_index_sha256 === nextStage.actual_staged_index_sha256 && nextCapture.actual_stage_sha256 === secondStageReceiptSha256
    && nextCapture.actual_first_review_sha256 === secondStageAuditorSha256 && nextCapture.prior_stage_capture_sha256 === PRESERVED_STAGE_CAPTURE_SHA256
    && nextCapture.transformed_baseline_sha256 === baselineDigest && nextCapture.baseline_rows === 537 && nextCapture.baseline_object_count === 148700
    && nextCapture.actual_object_count === 148710 && nextCapture.actual_physical_rows === 547 && nextCapture.all_baseline_rows_unchanged === true
    && nextCapture.all_added_reachable_from_exact_stage === true && same(nextCapture.exact_unexplained_without_preservation_root, [])
    && nextCapture.source_changes === false && nextCapture.object_mutations === false && nextCapture.release_authorized === false)
  need(nextIndependent.schema === 'reviewed-v29-forward-second-memo-staged-object-inventory-independent-v1'
    && nextIndependent.status === 'GO_EXACT_PREVIOUS_STAGE_HISTORY_ONLY_NO_PUBLICATION_ADMISSION'
    && nextIndependent.reviewed_by === '/root/v29_local_readback' && nextIndependent.reviewed_by !== nextCapture.reviewed_by
    && Date.parse(nextIndependent.reviewed_at) >= Date.parse(nextCapture.observed_end_at) && Date.parse(nextIndependent.reviewed_at) <= Date.now()
    && nextIndependent.source_sha === nextStage.source_sha && nextIndependent.actual_staged_tree === secondStageTreeSha
    && nextIndependent.actual_stage_sha256 === secondStageReceiptSha256 && nextIndependent.actual_first_review_sha256 === secondStageAuditorSha256
    && nextIndependent.actual_second_review_sha256 === secondStageGateSha256 && nextIndependent.actual_object_continuity_readback_sha256 === secondStageCaptureSha256
    && nextIndependent.actual_staged_index_sha256 === nextStage.actual_staged_index_sha256 && nextIndependent.actual_baseline_sha256 === baselineDigest
    && nextIndependent.prior_stage_capture_sha256 === PRESERVED_STAGE_CAPTURE_SHA256 && nextIndependent.prior_stage_independent_sha256 === PRESERVED_STAGE_INDEPENDENT_SHA256
    && nextIndependent.actual_object_ids_sha256 === nextCapture.actual_object_ids_sha256 && nextIndependent.actual_object_layout_sha256 === nextCapture.actual_object_layout_sha256
    && nextIndependent.actual_object_ids === 148710 && nextIndependent.actual_physical_rows === 547 && nextIndependent.prior_object_ids === 148700 && nextIndependent.prior_physical_rows === 537
    && same(nextIndependent.all_added_ids,nextCapture.all_added_ids) && nextIndependent.all_added_live_content_and_oid_verified === true
    && nextIndependent.all_added_reachable_from_exact_stage === true && nextIndependent.all_captured_live_metadata_verified === true
    && nextIndependent.all_prior_captured_rows_unchanged === true && nextIndependent.no_publication_claim === true && nextIndependent.release_authorized === false)
  const nextIds = sealed(nextCapture.actual_object_ids_sha256), nextLayout = sealed(nextCapture.actual_object_layout_sha256)
  need(nextIds.length === 148710 && nextLayout.rows.length === 547)
  validateObjectIds(nextIds)
  const firstIds = new Set(actualIds), secondExtras = nextIds.filter(id=>!firstIds.has(id)), nextRows = new Map(nextLayout.rows.map(row=>[row.path,row]))
  need(secondExtras.length === 10 && secondExtras.includes(secondStageTreeSha) && same(secondExtras,nextCapture.all_added_ids)
    && actualLayout.rows.every(row=>same(row,nextRows.get(row.path))))
  validatePhysicalObjectPaths(actualLayout.rows, actualIds, nextIds, nextLayout.rows)
  need(git('cat-file','-t',secondStageTreeSha)==='tree')
  const secondReach = new Set(git('rev-list','--objects','--no-object-names',secondStageTreeSha).split('\n'))
  for (const id of secondExtras) {
    const file = id.slice(0,2)+'/'+id.slice(2)
    need(secondReach.has(id) && same(nextRows.get(file),live.get(file)))
  }
  return [...extras,...secondExtras]
}
function verifyNativeObjectClosure(context, baselineRaw, baselineDigest, transferRaw, transferDigest, expectedTransfer, predecessor = null, secondPredecessor = null, thirdPredecessor = null, fourthPredecessor = null, fifthPredecessor = null, sixthPredecessor = null) {
  require('./reviewedNumericV29NativeContext').assertVerifiedContext(context)
  const baseline = verifySealedJson(baselineRaw, baselineDigest, 64 * 1024 * 1024)
  const transfer = verifySealedJson(transferRaw, transferDigest, 64 * 1024 * 1024)
  need(transfer.destination_common_git_dir === context.commonGitDir
    && exact(baseline, ['schema', 'common_git_dir', 'object_ids', 'rows'])
    && baseline.schema === 'reviewed-v29-successor-native-object-baseline-v1'
    && baseline.common_git_dir === context.commonGitDir && Array.isArray(baseline.rows))
  validateObjectIds(baseline.object_ids)
  let admittedDestinationRows = null
  if (predecessor === null) {
    need(secondPredecessor === null && thirdPredecessor === null && fourthPredecessor === null && fifthPredecessor === null && sixthPredecessor === null)
    verifyObjectTransfer(transfer, expectedTransfer)
    need(same(baseline.object_ids, [...transfer.baseline_object_ids, ...transfer.transferred_object_ids].sort()))
  } else {
    const verified = require('./reviewedNumericV29ForwardPredecessor').assertVerifiedForwardPredecessor(predecessor)
    const evidenceDir = path.join(context.canonicalRoot, '.codex-temp/deploy/dependency-transitions')
    const sealed = sha => verifySealedJson(readRawEvidence(evidenceDir, sha, 64 * 1024 * 1024), sha, 64 * 1024 * 1024)
    const original = sealed(verified.originalBaselineSha256), actual = sealed(verified.actualPrechangeReadbackSha256)
    const actualIds = sealed(verified.actualPrechangeObjectIdsSha256), actualLayout = sealed(verified.actualPrechangeObjectLayoutSha256)
    need(actual.original_baseline_sha256 === verified.originalBaselineSha256
      && actual.actual_object_ids_sha256 === verified.actualPrechangeObjectIdsSha256
      && actual.actual_object_layout_sha256 === verified.actualPrechangeObjectLayoutSha256)
    validateObjectTransferScope(transfer, expectedTransfer)
    const canonicalBaseline = Buffer.from(JSON.stringify(stable({
      schema: original.schema, common_git_dir: original.common_git_dir, object_ids: actualIds, rows: actualLayout.rows,
    })) + '\n')
    const firstBaseline = secondPredecessor === null ? baseline : sealed(
      require('./reviewedNumericV29ForwardSecondPredecessor').assertVerifiedForwardSecondPredecessor(secondPredecessor).priorBaselineSha256)
    admittedDestinationRows = validateForwardObjectBaselineTransform(original, firstBaseline, actualIds, actualLayout, actual.exact_empty_tree_metadata_transition, transfer)
    if (secondPredecessor === null) {
      // The pinned new baseline must be the exact canonical transform bytes,
      // not merely a caller-supplied list with a valid-looking digest.
      need(baselineRaw.equals(canonicalBaseline))
    } else {
      const second = require('./reviewedNumericV29ForwardSecondPredecessor').assertVerifiedForwardSecondPredecessor(secondPredecessor)
      need(readRawEvidence(evidenceDir, second.priorBaselineSha256, 64 * 1024 * 1024).equals(canonicalBaseline)
        && baselineDigest === second.nextBaselineSha256)
      const secondIds = sealed(second.actualPrechangeObjectIdsSha256), secondLayout = sealed(second.actualPrechangeObjectLayoutSha256)
      require('./reviewedNumericV29ForwardSecondPredecessor').validateSecondBaselineTransform(firstBaseline, baseline, secondIds, secondLayout, sealed(second.classificationSha256))
      need(baselineRaw.equals(Buffer.from(JSON.stringify(stable({
        schema: firstBaseline.schema, common_git_dir: firstBaseline.common_git_dir, object_ids: secondIds, rows: secondLayout.rows,
      })) + '\n')))
      // All first-baseline destination rows were proved unchanged. Existing
      // transfer pins remain exact against the first transform and live rows.
    }
    verifyObjectTransferDestination(transfer, expectedTransfer, admittedDestinationRows)
  }
  const first = collectObjectLayout(context.commonGitDir, true), byPath = new Map(first.rows.map(row => [row.path, row]))
  need(baseline.rows.length > 0 && baseline.rows.length <= MAX_OBJECT_FILES
    && baseline.rows.every((row, i) => exact(row, ['path', 'metadata', 'sha256']) && objectPath(row.path)
      && hex(row.sha256) && (i === 0 || baseline.rows[i - 1].path < row.path) && same(row, byPath.get(row.path))))
  need(transfer.files.every(row => {
    const admitted = baseline.rows.find(item => item.path === row.path)
    const expected = admittedDestinationRows === null ? row.destination_metadata : admittedDestinationRows.get(row.path)?.metadata
    return admitted && expected && admitted.sha256 === row.sha256 && same(admitted.metadata, expected)
  }))
  need(context.call(context.canonicalRoot, ['for-each-ref', '--format=%(refname)', 'refs/replace']) === '')
  absent(path.join(context.commonGitDir, 'info/grafts'))
  // The actual layout rejects alternates/promisor/unknown metadata files.
  const ids = text => text ? text.split('\n') : []
  const actual = ids(context.call(context.canonicalRoot, ['cat-file', '--batch-all-objects', '--unordered', '--batch-check=%(objectname)'], 120000))
  need(actual.length <= MAX_OBJECT_FILES && actual.every(id => hex(id, 40)) && new Set(actual).size === actual.length)
  const reachable = ids(context.call(context.ownerRoot, ['rev-list', '--objects', '--no-object-names', context.candidate, context.ownerToken, context.priorProofSha, ...context.abandonedSiblingShas, ...(context.busyToken === undefined ? [] : [context.busyToken])], 120000))
  const preservedStage = secondPredecessor === null ? [] : verifyPreservedReviewedStageObjects(context, baseline, baselineDigest, first.rows)
  let historicalFailedBusy = [], thirdPreservedStages = []
  if (thirdPredecessor !== null) {
    // All earlier baseline and stage preservation checks ran above. The new
    // normal child must naturally reach the sixteen actual prior additions.
    // Only the independently reviewed parentless failed busy token is added.
    need(secondPredecessor !== null)
    const third = require('./reviewedNumericV29ForwardThirdPredecessor').assertVerifiedForwardThirdPredecessor(thirdPredecessor)
    need(third.baselineSha256 === baselineDigest)
    const evidenceDir = path.join(context.canonicalRoot, '.codex-temp/deploy/dependency-transitions')
    const sealed = sha => verifySealedJson(readRawEvidence(evidenceDir, sha, 64 * 1024 * 1024), sha, 64 * 1024 * 1024)
    const capture = sealed(third.actualCaptureSha256), ids = sealed(third.actualPrechangeObjectIdsSha256), layout = sealed(third.actualPrechangeObjectLayoutSha256)
    need(capture.actual_object_ids_sha256 === third.actualPrechangeObjectIdsSha256 && capture.actual_object_layout_sha256 === third.actualPrechangeObjectLayoutSha256
      && ids.length === 148727 && layout.rows.length === 564 && same(capture.exact_unexplained_without_preservation_root,[third.failedBusy])
      && layout.rows.every(row=>same(row,byPath.get(row.path))))
    validatePhysicalObjectPaths(baseline.rows, baseline.object_ids, ids, layout.rows)
    const reachableSet = new Set(reachable)
    need(capture.added_after_both_stages.length === 17 && capture.added_after_both_stages.includes(third.failedBusy)
      && capture.added_after_both_stages.every(id=>id===third.failedBusy?!reachableSet.has(id):reachableSet.has(id)))
    historicalFailedBusy = [third.failedBusy]
    // Two actual stage trees were materialized before the policy-only
    // fingerprint correction. Neither is release admission. Authenticate
    // exact history, old/new policy-only diff, and only the 24+3 captured
    // additional object IDs; keep all old live bytes/metadata strict.
    const prepolicyTreeSha='99d7fe60687e6b714d42bb00eb3f42489c6cac5b'
    const policyTreeSha='761fc9e0b66d9c194be4b780b1f92353f846f2aa'
    const prepolicyCaptureSha256='f42355d1aa6c0935117da21dad7fd707f1e6ff0a6baa5c0d92ca810aca0b153a'
    const prepolicyIndependentSha256='dfae19f914d3304f96e6bcfc89adddbfa20fc7954070800f5dcca013a82ba53f'
    const policyCaptureSha256='d45dbe5323942f4cfe42e80564ed661ca568fd974dbcbe8e56e0f2da2dd8588e'
    const policyIndependentSha256='b223106022363c3dc5f133c9821caa1f227fc6b3484bc343ee4ae3d8b59102b5'
    const expectedPolicySha256='19cb1ecacbe0e987e3f22cf7e24a5843b38334910af0f543c0a51bb2917896d3'
    const oldPolicySha256='3fe3e5ce3781c3907c94a3b358ad959d6f27f81bd54c4f83e39d6cfadf53163c'
    const cp1=sealed(prepolicyCaptureSha256), review1=sealed(prepolicyIndependentSha256), cp2=sealed(policyCaptureSha256), review2=sealed(policyIndependentSha256)
    need(cp1.status==='ACTUAL_PREPOLICY_STAGE_READONLY_INVENTORY_CAPTURED_HOLD'&&cp1.actual_staged_tree===prepolicyTreeSha&&cp1.prior_stage_capture_sha256===third.actualCaptureSha256
      && cp1.actual_stage_sha256===null&&cp1.actual_first_review_sha256===null&&cp1.actual_policy_fingerprint===expectedPolicySha256&&cp1.stored_old_policy_fingerprint===oldPolicySha256
      && cp1.baseline_object_count===148727&&cp1.baseline_rows===564&&cp1.actual_object_count===148751&&cp1.actual_physical_rows===588
      && review1.status==='GO_EXACT_PREPOLICY_STAGE_HISTORY_ONLY_SOURCE_HOLD_NO_PUBLICATION_ADMISSION'&&review1.policy_mismatch_source_hold===true
      && review1.actual_policy_fingerprint===expectedPolicySha256&&review1.stored_old_policy_fingerprint===oldPolicySha256
      && review1.prior_stage_capture_sha256===third.actualCaptureSha256)
    need(cp2.status==='ACTUAL_POLICY_STAGE_READONLY_INVENTORY_CAPTURED_HISTORY_ONLY'&&cp2.actual_staged_tree===policyTreeSha&&cp2.prior_stage_capture_sha256===prepolicyCaptureSha256
      && cp2.actual_stage_sha256===null&&cp2.actual_first_review_sha256===null&&cp2.actual_policy_fingerprint===expectedPolicySha256&&cp2.stored_policy_fingerprint===expectedPolicySha256
      && cp2.baseline_object_count===148751&&cp2.baseline_rows===588&&cp2.actual_object_count===148754&&cp2.actual_physical_rows===591)
    need(review2.schema==='reviewed-v29-forward-third-policy-stage-object-inventory-independent-v1'
      && review2.status==='GO_EXACT_POLICY_STAGE_HISTORY_ONLY_NO_SOURCE_GO_NO_PUBLICATION_ADMISSION'
      && review2.policy_match===true&&review2.exact_policy_only_difference_from_prior_stage===true&&review2.previous_stage_tree===prepolicyTreeSha
      && review2.prior_stage_capture_sha256===prepolicyCaptureSha256&&review2.prior_stage_independent_sha256===prepolicyIndependentSha256
      && review2.actual_policy_fingerprint===expectedPolicySha256&&review2.stored_policy_fingerprint===expectedPolicySha256
      && review1.actual_stage_sha256===null&&review1.actual_first_review_sha256===null&&review2.actual_stage_sha256===null&&review2.actual_first_review_sha256===null)
    const safe=require('./reviewedNumericV29NativeContext').protectedEnvironmentFor(context,context.ownerRoot)
    const git=(...args)=>require('node:child_process').execFileSync('/usr/bin/git',args,{cwd:context.ownerRoot,env:safe,stdio:['ignore','pipe','pipe'],timeout:120000,maxBuffer:32*1024*1024})
    const policyPath='config/granular-numeric-policy.json'
    need(git('diff','--name-only','--no-renames','-z',prepolicyTreeSha,policyTreeSha).equals(Buffer.from(policyPath+'\0')))
    for(const [treeSha,stored] of [[prepolicyTreeSha,oldPolicySha256],[policyTreeSha,expectedPolicySha256]]){
      const rawTree=git('ls-tree','-r','-z',treeSha), chunks=[];let start=0,policyCount=0
      for(let j=0;j<rawTree.length;j++)if(rawTree[j]===0){const row=rawTree.subarray(start,j),file=row.subarray(row.indexOf(9)+1).toString();if(file===policyPath)policyCount++;else chunks.push(rawTree.subarray(start,j+1));start=j+1}
      need(start===rawTree.length&&policyCount===1&&digest(Buffer.concat(chunks))===expectedPolicySha256
        && JSON.parse(git('show',treeSha+':'+policyPath)).release_tree_sha256===stored)
    }
    const ownerRefresh = expectedOwnerRebindTwoBlobRows(readRawEvidence(evidenceDir, OWNER_REBIND_TWO_BLOB_REVIEW_SHA256), readRawEvidence(evidenceDir, cp2.actual_object_layout_sha256, 64 * 1024 * 1024))
    const ownerRefreshSourceSha = '6d0e8078a560f41da058c3aa56c118c5a7df7a07'
    need(git('rev-parse', ownerRefreshSourceSha + ':config/reviewed-numeric-dependency-transition.json').toString().trim() === '0ba2c2ce7d7ae7696127ea184c26302ddbac5952'
      && git('rev-parse', ownerRefreshSourceSha + ':scripts/lib/reviewedNumericUnpublishedV29Successor.js').toString().trim() === 'f804d74acba2f90340b9c970249777c98692acb4')
    const matchHistoricalLive = row => {
      const changed = ownerRefresh.get(row.path)
      return changed ? same(row, changed.before) && same(changed.after, byPath.get(row.path)) : same(row, byPath.get(row.path))
    }
    let previousIds=ids,previousRows=layout.rows
    for(const [stageCapture,stageReview,stageCaptureSha,stageTreeSha,count] of [[cp1,review1,prepolicyCaptureSha256,prepolicyTreeSha,24],[cp2,review2,policyCaptureSha256,policyTreeSha,3]]){
      need(stageCapture.all_baseline_rows_unchanged===true&&stageCapture.all_added_reachable_from_exact_stage===true&&same(stageCapture.exact_unexplained_without_preservation_root,[])
        && stageCapture.source_changes===false&&stageCapture.object_mutations===false&&stageCapture.release_authorized===false
        && stageReview.actual_object_continuity_readback_sha256===stageCaptureSha&&stageReview.actual_staged_tree===stageTreeSha&&stageReview.actual_staged_index_sha256===stageCapture.actual_staged_index_sha256
        && stageReview.actual_object_ids_sha256===stageCapture.actual_object_ids_sha256&&stageReview.actual_object_layout_sha256===stageCapture.actual_object_layout_sha256
        && stageReview.all_added_live_content_and_oid_verified===true&&stageReview.all_added_reachable_from_exact_stage===true&&stageReview.all_captured_live_metadata_verified===true
        && stageReview.all_prior_captured_rows_unchanged===true&&stageReview.no_publication_claim===true&&stageReview.release_authorized===false&&stageReview.reviewed_by==='/root/v29_local_readback'
        && Date.parse(stageReview.reviewed_at)>=Date.parse(stageCapture.observed_end_at)&&Date.parse(stageReview.reviewed_at)<=Date.now())
      const nextIds=sealed(stageCapture.actual_object_ids_sha256),nextLayout=sealed(stageCapture.actual_object_layout_sha256),old=new Set(previousIds)
      validateObjectIds(nextIds)
      const extras=nextIds.filter(id=>!old.has(id)),captured=new Map(nextLayout.rows.map(row=>[row.path,row]))
      need(extras.length===count&&extras.includes(stageTreeSha)&&same(extras,stageCapture.all_added_ids)&&same(extras,stageReview.all_added_ids)
        && previousRows.every(row=>same(row,captured.get(row.path)))&&nextLayout.rows.every(matchHistoricalLive))
      validatePhysicalObjectPaths(previousRows,previousIds,nextIds,nextLayout.rows)
      const reach=new Set(git('rev-list','--objects','--no-object-names',stageTreeSha).toString().trim().split('\n'))
      need(extras.every(id=>reach.has(id)))
      thirdPreservedStages.push(...extras);previousIds=nextIds;previousRows=nextLayout.rows
    }
    // Exact failed source stage: its original first source review was superseded
    // by the independently confirmed Node metadata-precision HOLD. Retain the
    // actual stage-only objects, not a current proof or a broad orphan allowance.
    const renewalHoldTreeSha = '9614c5e9742a2e020694f784d09a7fe5a7150d0c'
    const renewalHoldCaptureSha256 = 'cdbd26fe64f6f3c74ed22295450ec0e9e7fae9d4d271c6042092011ab8a941ee'
    const renewalHoldIndependentSha256 = '2cfbe03f74b5a858dad949557e120b65e5402cd643286d5cfcb19c9e01877acf'
    const hold = sealed(renewalHoldCaptureSha256), holdReview = sealed(renewalHoldIndependentSha256)
    need(hold.schema === 'reviewed-v29-forward-third-owner-refresh-hold-stage-object-inventory-v1'
      && hold.status === 'ACTUAL_SOURCE_HOLD_NODE_METADATA_STAGE_HISTORY_ONLY'
      && hold.actual_staged_tree === renewalHoldTreeSha && hold.actual_staged_index_sha256 === 'fcc6a04d35b0c9529b43a79ce04e36bba0f35f9a28a96bfa52b29f936709e338'
      && hold.actual_first_review_superseded_by_node_metadata_hold === true
      && hold.prior_stage_capture_sha256 === policyCaptureSha256 && hold.all_other_baseline_rows_unchanged === true
      && hold.all_baseline_rows_unchanged === false && !hold.release_authorized && !hold.object_mutations
      && hold.exact_unexplained_without_preservation_root.length === 0)
    need(holdReview.schema === 'reviewed-v29-forward-third-owner-refresh-hold-stage-object-inventory-independent-v1' && holdReview.status === 'GO_EXACT_OWNER_REFRESH_HOLD_STAGE_HISTORY_ONLY_NO_SOURCE_GO_NO_PUBLICATION_ADMISSION'
      && holdReview.reviewed_by === '/root/v29_local_readback' && holdReview.release_authorized === false
      && holdReview.actual_object_continuity_readback_sha256 === renewalHoldCaptureSha256
      && holdReview.actual_staged_tree === renewalHoldTreeSha && holdReview.actual_object_ids_sha256 === hold.actual_object_ids_sha256
      && holdReview.actual_object_layout_sha256 === hold.actual_object_layout_sha256
      && Date.parse(holdReview.reviewed_at) >= Date.parse(hold.observed_end_at) && Date.parse(holdReview.reviewed_at) <= Date.now())
    const holdIds = sealed(hold.actual_object_ids_sha256), holdLayout = sealed(hold.actual_object_layout_sha256)
    const holdMap = new Map(holdLayout.rows.map(row => [row.path, row])), priorSet = new Set(previousIds)
    const holdAdded = holdIds.filter(id => !priorSet.has(id)), exactHoldObjectShaList = ["02dad222357db779d65c10c8c998ed16e813cb6a","2d591ed823fae5c8d48ad160dd084a5ff09ca5f0","4fe1b58c226da5aab6f7c4928f5ce343e22b0199","9614c5e9742a2e020694f784d09a7fe5a7150d0c","9710bab9b459736b70df87521315bb1388f57d7b","b27f8c4db267bd45b1d24fadf4bb4f5805f28942","b6e7acea71e1ec9bf6ea308ee4549a06b745e7d2","cd98fd1c6cf16ca7b0c3d77f911b3f0f2fb1278b","e3873417b69eea66f70734f54efc55deb99846bb","f005870bdf755593d4235e921cdd08a2ed7ac453"]
    validateObjectIds(holdIds)
    need(holdIds.length === 148789 && holdLayout.rows.length === 626 && holdAdded.length === 35
      && same(holdAdded, hold.all_added_ids) && same(exactHoldObjectShaList, hold.exact_stage_only_ids)
      && previousRows.every(row => same(ownerRefresh.get(row.path)?.after ?? row, holdMap.get(row.path)))
      && holdLayout.rows.every(row => same(row, byPath.get(row.path))))
    validatePhysicalObjectPaths(previousRows, previousIds, holdIds, holdLayout.rows)
    const holdTreeReach = new Set(git('rev-list', '--objects', '--no-object-names', renewalHoldTreeSha).toString().trim().split('\n'))
    need(exactHoldObjectShaList.every(id => holdAdded.includes(id) && holdTreeReach.has(id))
      && holdAdded.every(id => exactHoldObjectShaList.includes(id) || reachableSet.has(id)))
    thirdPreservedStages.push(...exactHoldObjectShaList)

  }
  if (fourthPredecessor !== null) {
    // All earlier history/metadata checks remain strict; only the one exact
    // fourth failed parentless busy object may supplement natural reachability.
    need(thirdPredecessor !== null)
    const fourth = require('./reviewedNumericV29ForwardFourthPredecessor').assertVerifiedForwardFourthPredecessor(fourthPredecessor)
    need(fourth.baselineSha256 === baselineDigest)
    const evidenceDir = path.join(context.canonicalRoot, '.codex-temp/deploy/dependency-transitions')
    const sealed = sha => verifySealedJson(readRawEvidence(evidenceDir, sha, 64 * 1024 * 1024), sha, 64 * 1024 * 1024)
    const capture = sealed(fourth.actualCaptureSha256), ids = sealed(fourth.actualPrechangeObjectIdsSha256), layout = sealed(fourth.actualPrechangeObjectLayoutSha256)
    need(capture.actual_object_ids_sha256 === fourth.actualPrechangeObjectIdsSha256 && capture.actual_object_layout_sha256 === fourth.actualPrechangeObjectLayoutSha256
      && ids.length === 148825 && layout.rows.length === 662 && same(capture.exact_unexplained_without_preservation_root,[fourth.failedBusy])
      && layout.rows.every(row=>same(row,byPath.get(row.path))))
    validatePhysicalObjectPaths(baseline.rows, baseline.object_ids, ids, layout.rows)
    const fourthReachableSet = new Set(reachable)
    need(capture.all_added_ids.length===36 && capture.all_added_ids.includes(fourth.failedBusy)
      && capture.all_added_ids.every(id=>id===fourth.failedBusy?!fourthReachableSet.has(id):fourthReachableSet.has(id)))
    historicalFailedBusy.push(fourth.failedBusy)
  }
  if (fifthPredecessor !== null) {
    // All earlier history/metadata checks remain strict; only the one exact
    // fifth failed parentless busy object may supplement natural reachability.
    need(fourthPredecessor !== null)
    const fifth = require('./reviewedNumericV29ForwardFifthPredecessor').assertVerifiedForwardFifthPredecessor(fifthPredecessor)
    need(fifth.baselineSha256 === baselineDigest)
    const evidenceDir = path.join(context.canonicalRoot, '.codex-temp/deploy/dependency-transitions')
    const sealed = sha => verifySealedJson(readRawEvidence(evidenceDir, sha, 64 * 1024 * 1024), sha, 64 * 1024 * 1024)
    const capture = sealed(fifth.actualCaptureSha256), ids = sealed(fifth.actualPrechangeObjectIdsSha256), layout = sealed(fifth.actualPrechangeObjectLayoutSha256)
    need(capture.actual_object_ids_sha256 === fifth.actualPrechangeObjectIdsSha256 && capture.actual_object_layout_sha256 === fifth.actualPrechangeObjectLayoutSha256
      && ids.length === 148856 && layout.rows.length === 693 && same(capture.exact_unexplained_without_preservation_root,[fifth.failedBusy])
      && layout.rows.every(row=>same(row,byPath.get(row.path))))
    validatePhysicalObjectPaths(baseline.rows, baseline.object_ids, ids, layout.rows)
    const fifthReachableSet = new Set(reachable)
    need(capture.all_added_ids.length===31 && capture.all_added_ids.includes(fifth.failedBusy)
      && capture.all_added_ids.every(id=>id===fifth.failedBusy?!fifthReachableSet.has(id):fifthReachableSet.has(id)))
    historicalFailedBusy.push(fifth.failedBusy)
  }
  if (sixthPredecessor !== null) {
    // All earlier history/metadata checks remain strict; only the one exact
    // sixth failed parentless busy object may supplement natural reachability.
    need(fifthPredecessor !== null)
    const sixth = require('./reviewedNumericV29ForwardSixthPredecessor').assertVerifiedForwardSixthPredecessor(sixthPredecessor)
    need(sixth.baselineSha256 === baselineDigest)
    const evidenceDir = path.join(context.canonicalRoot, '.codex-temp/deploy/dependency-transitions')
    const sealed = sha => verifySealedJson(readRawEvidence(evidenceDir, sha, 64 * 1024 * 1024), sha, 64 * 1024 * 1024)
    const capture = sealed(sixth.actualCaptureSha256), ids = sealed(sixth.actualPrechangeObjectIdsSha256), layout = sealed(sixth.actualPrechangeObjectLayoutSha256)
    need(capture.actual_object_ids_sha256 === sixth.actualPrechangeObjectIdsSha256 && capture.actual_object_layout_sha256 === sixth.actualPrechangeObjectLayoutSha256
      && ids.length === 148889 && layout.rows.length === 726 && same(capture.exact_unexplained_without_preservation_root,[sixth.failedBusy])
      && layout.rows.every(row=>same(row,byPath.get(row.path))))
    validatePhysicalObjectPaths(baseline.rows, baseline.object_ids, ids, layout.rows)
    const sixthReachableSet = new Set(reachable)
    need(capture.all_added_ids.length===33 && capture.all_added_ids.includes(sixth.failedBusy)
      && capture.all_added_ids.every(id=>id===sixth.failedBusy?!sixthReachableSet.has(id):sixthReachableSet.has(id)))
    historicalFailedBusy.push(sixth.failedBusy)
  }
  validateReachableObjectIds(baseline.object_ids, [...new Set([...reachable, ...preservedStage, ...historicalFailedBusy, ...thirdPreservedStages])], actual)
  validatePhysicalObjectPaths(baseline.rows, baseline.object_ids, actual, first.rows)
  context.call(context.canonicalRoot, ['fsck', '--full', '--strict', '--no-reflogs'], 300000)
  const second = collectObjectLayout(context.commonGitDir, false)
  need(same(first.dirs, second.dirs) && same(first.rows.map(({ path, metadata }) => ({ path, metadata })), second.rows))
  context.finalCheck()
}
// Exact independent before/after private-file continuity. The approved
// scope names each file/root and both raw observations are content-addressed;
// values of private environment files are never returned or logged.
function verifyPrivateFileContinuity(rawBefore, beforeDigest, rawAfter, afterDigest, expectedScope, start, end) {
  need(beforeDigest !== afterDigest && Array.isArray(expectedScope) && expectedScope.length > 0 && expectedScope.length <= MAX_FILES)
  const before = verifySealedJson(rawBefore, beforeDigest, 64 * 1024 * 1024)
  const after = verifySealedJson(rawAfter, afterDigest, 64 * 1024 * 1024)
  for (const receipt of [before, after]) {
    need(exact(receipt, ['schema', 'observed_at', 'files']) && receipt.schema === 'reviewed-v29-private-files-continuity-v1'
      && within(receipt.observed_at, start, end) && Array.isArray(receipt.files) && receipt.files.length === expectedScope.length)
  }
  need(Date.parse(before.observed_at) < Date.parse(after.observed_at) && same(before.files, after.files))
  let previous = '', bytes = 0
  for (const [i, row] of after.files.entries()) {
    need(exact(row, ['root', 'path', 'sha256', 'metadata']) && path.isAbsolute(row.root) && path.resolve(row.root) === row.root
      && relativePath(row.path) && hex(row.sha256) && same({ root: row.root, path: row.path, sha256: row.sha256 }, expectedScope[i]))
    const key = row.root + '/' + row.path
    need(key > previous); previous = key
    verifyPrivateAncestor(row.root)
    const actual = hashRegular(safeFile(row.root, row.path))
    need(actual.sha256 === row.sha256 && same(actual.metadata, row.metadata))
    bytes += actual.metadata.size; need(bytes <= MAX_TREE_BYTES)
  }
}
module.exports = { BE_SHA, BE_TREE, HELPER_PATH, HELPER_SHA256, validateBackendTracking, verifyBackendTrackingEvidence, verifySealedJson, verifyPrivateAncestor, readRawEvidence,
  inventoryTree, verifyActualInventory, verifyIndependentRoots, verifyRuntimeInventories, validateTransferScope, verifyTransferFiles, validateObjectTransferScope, verifyObjectTransfer, validateReachableObjectIds, verifyNativeObjectClosure, verifyPrivateFileContinuity, validatePhysicalObjectPaths, validateForwardObjectBaselineTransform, expectedOwnerRebindTwoBlobRows }
