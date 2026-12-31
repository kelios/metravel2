'use strict'

// Read-only exact runtime facts for a separately reviewed V29 successor.
// This module cannot authorize a build, push or publication by itself.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const BE_SHA = '53872752c8a27c59da5f456265538f6a192229f8'
const BE_TREE = '9d80db6ff78fbaf4c699c2f8c22f74b79e164653'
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
function verifyNativeObjectClosure(context, baselineRaw, baselineDigest, transferRaw, transferDigest, expectedTransfer, predecessor = null) {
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
    admittedDestinationRows = validateForwardObjectBaselineTransform(original, baseline, actualIds, actualLayout, actual.exact_empty_tree_metadata_transition, transfer)
    // The pinned new baseline must be the exact canonical transform bytes,
    // not merely a caller-supplied list with a valid-looking digest.
    need(baselineRaw.equals(Buffer.from(JSON.stringify(stable({
      schema: original.schema, common_git_dir: original.common_git_dir, object_ids: actualIds, rows: actualLayout.rows,
    })) + '\n')))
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
  validateReachableObjectIds(baseline.object_ids, reachable, actual)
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
  inventoryTree, verifyActualInventory, verifyIndependentRoots, verifyRuntimeInventories, validateTransferScope, verifyTransferFiles, validateObjectTransferScope, verifyObjectTransfer, validateReachableObjectIds, verifyNativeObjectClosure, verifyPrivateFileContinuity, validatePhysicalObjectPaths, validateForwardObjectBaselineTransform }
