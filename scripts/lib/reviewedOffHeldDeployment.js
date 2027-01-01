'use strict'

// Historical evidence only. This profile grants no admission or publication.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { inflateSync } = require('node:zlib')
const { isDeepStrictEqual: same } = require('node:util')
const { validateBusyCommit } = require('./reviewedNumericV29NativeContext')

const PARENT_SHA = '09d67d2b7e3fb0de2331a8dab4ec915a0f02ac54'
const PARENT_TREE = '4d7eef1a575650063b8b8cf367f995ed598918ab'
const PRIOR_SHA = '54e3b36aed3f58947339403401a47ca8f16ba4cb'
const PRIOR_TREE = 'ba6b6a432a985ffbec5d929a776b96598f7717bf'
const BASE_SHA = '5a018a00a22368de5637029d6cb521212015ae38'
const BASE_TREE = '4f44ad9b07e9a46d5fac3f1d203e2f4773fb7387'
const BUSY_SHA = '65a3b45f881394f894bf293a8cf049470058546a'
const HOLD_SHA256 = 'abe354c00d429c495b4ede852c1e8c329f550916dd346f9382b27e376bee4dd9'
const HISTORICAL_PROOF = '2243e322c23ef5571b13ab6310924532a4cde5358da5a8a2c02e8111e9f95f46'
const DRY_LOGS = [
  'd82183193a93a1c442dc56c54036dd861e0fa08785efb3f79d397ba7c75af7dc',
  '34f0cbab0c7b3c3a69428c3cbaa75ad736ba42e5068e0bd8802e23c1f998245c',
]
const DRY_RESULT = 'e0a9104b86eab6c37e3155141c764834824c172475592df6befa5ea4409211a2'
const TRANSITION = 'config/reviewed-numeric-dependency-transition.json'
const FAILED = 'HOLD_ACTUAL_ORDINARY_DEPLOY_FAILED'
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')

function requireHeld(condition, step) {
  if (!condition) throw new Error('Rejected 09d67d2b7 held deployment: ' + step)
}
function fields(value, expected, step) {
  requireHeld(Object.entries(expected).every(([key, item]) => same(value[key], item)), step)
}

function verifySource(git) {
  for (const [sha, tree] of [[PARENT_SHA, PARENT_TREE], [PRIOR_SHA, PRIOR_TREE]]) {
    requireHeld(git(['rev-list', '--parents', '-n1', sha]) === sha + ' ' + BASE_SHA, 'parent')
    requireHeld(git(['rev-parse', sha + '^{tree}']) === tree, 'tree')
  }
  requireHeld(git(['rev-parse', BASE_SHA + '^{tree}']) === BASE_TREE, 'base tree')
  requireHeld(git(['diff', '--name-only', '--no-renames', PRIOR_SHA, PARENT_SHA, '--']) ===
    'config/granular-numeric-policy.json\n' + TRANSITION, 'amend scope')
  const record = git(['show', PARENT_SHA + ':' + TRANSITION])
  fields(JSON.parse(record), {
    schema: 'reviewed-numeric-dependency-transition-off-only-chain-v1',
    base_sha: BASE_SHA, base_tree: BASE_TREE, proof_base_sha: PRIOR_SHA, proof_base_tree: PRIOR_TREE,
    current_proof_sha256: HISTORICAL_PROOF,
  }, 'historical transition')
  return hash(record + '\n')
}

function verifyPush({ file, json, checked, files }, transitionDigest) {
  const stage = json('stage.physical'), amend = json('amend.independent')
  const push = json('native.terminal'), review = json('native.independent')
  const proof = JSON.parse(checked(HISTORICAL_PROOF))
  const prior = JSON.parse(checked(push.actual_current_observation_independent_sha256))
  const final = JSON.parse(checked(push.actual_final_external_receipt_sha256))
  fields(proof, { source_sha: PRIOR_SHA, source_tree: PRIOR_TREE, base_sha: BASE_SHA, base_tree: BASE_TREE }, 'prior binding')
  fields(prior, { source_sha: PRIOR_SHA, source_tree: PRIOR_TREE, reviewed_at: proof.fresh_window.reviewed_at,
    no_publication_claim: true, scope_sha256: amend.actual_scope_sha256 }, 'prior observation')
  fields(final, { final_sha: PARENT_SHA, final_tree: PARENT_TREE, prior_sha: PRIOR_SHA, prior_tree: PRIOR_TREE,
    prior_review_sha256: push.actual_current_observation_independent_sha256, remote_main: BASE_SHA,
    current_proof_sha256: HISTORICAL_PROOF, final_transition_sha256: transitionDigest }, 'final observation')
  fields(stage, { source_sha: PRIOR_SHA, tree: PARENT_TREE, prior_object_count: 153066, actual_object_count: 153083,
    actual_rows: 1132, strict_final_bracket: true, release_authorized: false }, 'stage')
  fields(amend, { actual_local_commit_sha: PARENT_SHA, actual_staged_tree: PARENT_TREE,
    actual_current_proof_sha256: HISTORICAL_PROOF, prior_local_source_sha: PRIOR_SHA, source_parent_sha: BASE_SHA,
    actual_post_stage_sha256: stage.actual_post_stage_sha256, actual_staged_index_sha256: stage.index_sha256,
    actual_forward_pack_transitions: stage.actual_forward_pack_transitions,
    verified_remote_main: BASE_SHA, ordinary_hook_exit: 0, added_after_stage: [PARENT_SHA],
    actual_physical_rows: 1133, actual_objects: 153084, strict_final_bracket: true }, 'amend')
  fields(push, { candidate: PARENT_SHA, tree: PARENT_TREE, current_proof_sha256: HISTORICAL_PROOF,
    actual_final_ordinary_local_readback_sha256: files['amend.independent'].sha256,
    status: 'PASS_ACTUAL_NON_FORCE_PUSH_AND_MANDATORY_RECEIPT',
    remote_after: { 'refs/heads/main': PARENT_SHA, 'refs/release/owner': final.owner_token } }, 'push')
  fields(push.receipt, { sha: PARENT_SHA, tree: PARENT_TREE, bases: [BASE_SHA], advertised: [BASE_SHA],
    scopeDigest: amend.actual_scope_nul_sha256 }, 'native receipt')
  fields(push.results['ordinary-native-push'], { exit_code: 0, sha256: files['native.log'].sha256 }, 'push result')
  fields(review, { source: PARENT_SHA, tree: PARENT_TREE, native_push_succeeded: true,
    actual_native_terminal_sha256: files['native.terminal'].sha256, actual_native_log_sha256: files['native.log'].sha256,
    actual_native_receipt: push.receipt, actual_remote_after: push.remote_after, current_proof_sha256: HISTORICAL_PROOF,
    actual_final_external_receipt_sha256: push.actual_final_external_receipt_sha256 }, 'push review')
  requireHeld(file('native.log').includes('5a018a00a..09d67d2b7  HEAD -> main'), 'push log')
  return { stage, review, final, proof }
}

function verifyFailure({ json, file, files, held }, { review, final, proof }) {
  const terminal = json('terminal'), live = json('live.hold')
  fields(json('ci'), { headSha: PARENT_SHA, status: 'completed', conclusion: 'success' }, 'CI')
  fields(terminal, { source_sha: PARENT_SHA, source_tree: PARENT_TREE, mode: 'OFF', release_claim: false,
    status: FAILED, ordinary_deploy_exit_code: 143, actual_log_sha256: files.log.sha256 }, 'failed command')
  const command = json('argv')
  fields(command, { argv: [path.join(command.cwd, 'scripts/deploy-prod.sh'), PARENT_SHA], deployment: 'OFF',
    DEPLOY: '1', DEPLOY_QUIET: '1', started_at: terminal.actual_started_at, supervisor_pid: terminal.supervisor_pid }, 'argv')
  requireHeld(Math.min(...terminal.host_samples.map(x => x[1])) === 54 && terminal.error.includes('memory=54')
    && file('supervisor').includes('if m<55 or d<15*1024**3:') && file('log').includes('Terminated: 15')
    && file('canonical.log').includes('выкат web 09d67d2b7') && file('canonical.log').includes('прод свободен'), 'termination')
  fields(live, { source: PARENT_SHA, tree: PARENT_TREE, status: FAILED, exit_code: 143, publication_claim: false,
    release_authorized: false, actual_remote: review.actual_remote_after, actual_min_host_memory_percent: 54,
    actual_production_terminal_sha256: files.terminal.sha256, actual_production_log_sha256: files.log.sha256,
    actual_canonical_full_log_sha256: files['canonical.log'].sha256, actual_public_marker: json('public.marker') }, 'live hold')
  fields(live.actual_public_marker, { sha: BASE_SHA, ok: true, dirty: false, deploy: true }, 'last publication')
  for (const name of ['marker', 'health', 'home', 'api']) {
    fields(live.actual_public_checks[name], { http: 200, sha256: files['public.' + name].sha256 }, 'public check')
  }
  // The old window is checked against the *old* attempt only, never against a new deployment.
  const times = [proof.fresh_window.reviewed_at, final.observed_at, review.observed_at, terminal.actual_started_at,
    terminal.actual_finished_at, live.observed_at, held.observed_start_at, held.observed_end_at,
    proof.fresh_window.expires_at].map(Date.parse)
  requireHeld(times.every((t, i) => Number.isFinite(t) && (!i || t > times[i-1])), 'historical window')
  return { live, terminal }
}

function metadata(s) {
  return { dev:s.dev, ino:s.ino, uid:s.uid, gid:s.gid, mode:s.mode, links:s.nlink, size:s.size,
    mtime_ms:s.mtimeMs, ctime_ms:s.ctimeMs }
}

function verifiedFile(name, expected, digest) {
  const stat = fs.lstatSync(name)
  requireHeld(stat.isFile() && stat.nlink === 1 && same(metadata(stat), expected) && fs.realpathSync(name) === name, 'file identity')
  const fd = fs.openSync(name, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
  try {
    requireHeld(same(metadata(fs.fstatSync(fd)), expected), 'opened identity')
    const bytes = fs.readFileSync(fd)
    requireHeld(bytes.length === stat.size && hash(bytes) === digest && same(metadata(fs.fstatSync(fd)), expected)
      && same(metadata(fs.lstatSync(name)), expected), 'file changed')
    return bytes
  } finally { fs.closeSync(fd) }
}

function verifyArchives({ json, file, files, held, checked }, live, canonicalRoot) {
  const dry = JSON.parse(checked(DRY_RESULT))
  fields(dry, { source: PARENT_SHA, tree: PARENT_TREE, code: 0 }, 'dry')
  const logs = [...DRY_LOGS.map(checked), file('log')]
  requireHeld(live.archives.length === 3, 'archive count')
  for (const [i, x] of live.archives.entries()) {
    const { archive } = x
    const folder = path.join(canonicalRoot, '.codex-temp/deploy/bundle-artifacts', archive)
    const manifest = json(archive)
    fields(x, { code: [143, 0, 143][i], publication: false, sha256: files[archive].sha256 }, 'archive receipt')
    fields(manifest, { source_sha: PARENT_SHA, original_exit_code: x.code }, 'manifest')
    requireHeld(!manifest.stable_numeric_publication && logs[i].includes(archive)
      && archive.startsWith(PARENT_SHA + '-') && !archive.includes('/'), 'archive log')
    verifiedFile(path.join(folder, 'manifest.json'), files[archive].metadata, x.sha256)
    if (i !== 2) continue
    requireHeld(archive === held.archive && x.sha256 === held.archive_manifest_sha256 && !manifest.reference_eligible, 'failed archive')
    const rows = new Map(json('archive.files').map(row => [row.path, row]))
    requireHeld(rows.size === 478 && Object.keys(manifest.files).length === rows.size, 'archive size')
    function walk(dir, relative) {
      const before = fs.lstatSync(dir)
      requireHeld(before.isDirectory() && fs.realpathSync(dir) === dir, 'archive directory')
      for (const entry of fs.readdirSync(dir, { withFileTypes:true })) {
        const name = path.join(dir, entry.name), key = path.join(relative, entry.name)
        if (entry.isDirectory()) walk(name, key)
        else {
          const row = rows.get(key)
          requireHeld(entry.isFile() && row && rows.delete(key), 'archive path')
          fields(manifest.files[key], { sha256: row.sha256, raw: row.metadata.size }, 'archived asset')
          verifiedFile(name, row.metadata, row.sha256)
        }
      }
      requireHeld(same(metadata(before), metadata(fs.lstatSync(dir))), 'archive changed')
    }
    walk(path.join(folder, 'client'), '')
    requireHeld(!rows.size, 'missing archive files')
  }
}

function verifyBusy({ file, held, files }, git, terminal, owner) {
  const compressed = file('busy.compressed'), body = file('busy.body')
  const inflated = inflateSync(compressed, { info: true, maxOutputLength: 1024 })
  requireHeld(inflated.engine.bytesWritten === compressed.length
    && inflated.buffer.equals(Buffer.concat([Buffer.from('commit ' + body.length + '\0'), body]))
    && createHash('sha1').update(inflated.buffer).digest('hex') === BUSY_SHA, 'busy object')
  fields(held, { actual_failed_busy_raw_body_sha256: files['busy.body'].sha256,
    actual_failed_busy_raw_compressed_sha256: files['busy.compressed'].sha256,
    actual_failed_busy_metadata: held.rows[0].metadata, busy_parentless: true,
    busy_reachable_from_current_prior_or_owner: false }, 'busy provenance')
  const raw = git(['cat-file', '-p', BUSY_SHA])
  requireHeld(raw === body.toString().trim(), 'busy body')
  validateBusyCommit(raw, BUSY_SHA, git(['rev-list', '--parents', '-n1', BUSY_SHA]), git(['cat-file', '-t', BUSY_SHA]), PARENT_SHA)
  const time = Number(git(['show', '-s', '--format=%ct', BUSY_SHA])) * 1000
  requireHeld(time >= Date.parse(terminal.actual_started_at) - 1000 && time <= Date.parse(terminal.actual_finished_at)
    && git(['show', '-s', '--format=%at', BUSY_SHA]) === String(time / 1000), 'busy timestamp')
  requireHeld(!git(['rev-list', '--objects', '--no-object-names', PARENT_SHA, PRIOR_SHA, owner]).split('\n').includes(BUSY_SHA),
    'reachable busy')
}

// New descendants may add loose objects. The caller separately proves their
// exact closure. A new pack, a lost row or a backwards timestamp is a hold.
function verifyHeldPhysicalRows(rows, transitions, actualMap, packMatches) {
  const historical = new Map(rows.map(row => [row.path, row]))
  requireHeld(historical.size === rows.length && rows.every(row => packMatches(row, actualMap.get(row.path))), 'physical history')
  for (const name of actualMap.keys()) {
    requireHeld(historical.has(name) || /^[a-f0-9]{2}\/[a-f0-9]{38}$/.test(name), 'new pack or auxiliary file')
  }
  for (const {before, after, causal_claim} of transitions) {
    requireHeld(causal_claim === false && packMatches(before, after)
      && same(historical.get(after.path), after), 'pack history')
  }
}

function verifyObjects({ held, json }, { git, retained, actualMap, packMatches, canonicalRoot }, stage) {
  const natural = git(['rev-list', '--objects', '--no-object-names', PARENT_SHA, PRIOR_SHA, '^' + BASE_SHA])
    .split('\n').filter(id => !retained.has(id)).sort()
  requireHeld(retained.size === 153066 && natural.length === 18 && natural.includes(PRIOR_SHA)
    && same(natural, [...stage.actual_added_ids, PARENT_SHA].sort()), 'historical closure')
  const before = [...retained, ...natural].sort()
  requireHeld(!retained.has(BUSY_SHA) && same(before, json('before.ids'))
    && same([...before, BUSY_SHA].sort(), json('after.ids')), 'retained IDs')
  const { rows } = json('after.layout')
  requireHeld(rows.length === 1134 && same(held.actual_forward_pack_transitions, stage.actual_forward_pack_transitions), 'pack captures')
  verifyHeldPhysicalRows(rows, held.actual_forward_pack_transitions, actualMap, packMatches)
  const added = json('new.rows')
  requireHeld(same(added.map(r => r.oid), natural) && same(added.slice(1), stage.actual_added_rows), 'source objects')
  const extra = [...added, ...held.rows]
  verifyLooseRows(extra, actualMap, canonicalRoot)
  return extra.map(row => row.oid)
}

function verifyLooseRows(extra, actualMap, canonicalRoot) {
  for (const row of extra) {
    const { oid, type, size, metadata, sha256 } = row
    const name = oid.slice(0, 2) + '/' + oid.slice(2)
    requireHeld(row.path === name && same(actualMap.get(name), { path:name, metadata, sha256 }), 'loose row')
    const bytes = verifiedFile(path.join(canonicalRoot, '.git/objects', name), metadata, sha256)
    const raw = inflateSync(bytes, { info:true, maxOutputLength:64 * 1024 ** 2 })
    const header = Buffer.from(type + ' ' + size + '\0')
    requireHeld(raw.engine.bytesWritten === bytes.length && raw.buffer.length === header.length + size
      && raw.buffer.subarray(0, header.length).equals(header) && hash(raw.buffer.subarray(header.length)) === row.body_sha256
      && createHash('sha1').update(raw.buffer).digest('hex') === oid, 'loose bytes')
  }
}

function verifyHeldDeployment(inputs) {
  const { read, git, canonicalRoot } = inputs
  const transitionDigest = verifySource(git)
  const checked = digest => {
    const bytes = read(digest)
    requireHeld(Buffer.isBuffer(bytes) && hash(bytes) === digest, 'evidence digest')
    return bytes
  }
  const held = JSON.parse(checked(HOLD_SHA256))
  const { files } = held
  fields(held, {
    schema: 'reviewed-off-only-chain-held-deploy-physical-v1', status: FAILED,
    source_sha: PARENT_SHA, source_tree: PARENT_TREE, parent_sha: BASE_SHA, prior_sha: PRIOR_SHA, prior_tree: PRIOR_TREE,
    release_authorized: false, production_authorized: false, current_admission: false, publication_claim: false,
    no_publication_claim: true, registry_absence_verified: false, actual_public_marker_sha: BASE_SHA,
    remote_main: PARENT_SHA, remote_busy_present: false, actual_deploy_exit_code: 143, minimum_observed_host_memory_percent: 54,
    terminal_sha256: files.terminal.sha256, actual_log_sha256: files.log.sha256,
    actual_canonical_full_log_sha256: files['canonical.log'].sha256, actual_live_hold_sha256: files['live.hold'].sha256,
    archive_reference_eligible: false, archive_files_checked: 478, baseline_object_count: 153084, actual_object_count: 153085,
    prior_physical_rows: 1133, actual_physical_rows: 1134, actual_added_ids: [BUSY_SHA], actual_failed_busy_sha: BUSY_SHA,
    unexplained_added_ids: [], strict_final_bracket: true,
    actual_object_layout_sha256: files['after.layout'].sha256, actual_object_ids_sha256: files['after.ids'].sha256,
  }, 'hold')
  requireHeld(held.rows.length === 1 && held.rows[0].oid === BUSY_SHA && held.rows[0].sha256 === files['busy.compressed'].sha256,
    'unique failed busy')
  const raw = new Map()
  for (const [key, ref] of Object.entries(files)) {
    const bytes = checked(ref.sha256)
    requireHeld(bytes.length === ref.size, 'evidence length')
    raw.set(key, bytes)
  }
  const evidence = { held, files, checked, file: key => raw.get(key), json: key => JSON.parse(raw.get(key)) }
  const push = verifyPush(evidence, transitionDigest)
  const { live, terminal } = verifyFailure(evidence, push)
  verifyArchives(evidence, live, canonicalRoot)
  verifyBusy(evidence, git, terminal, push.final.owner_token)
  return verifyObjects(evidence, inputs, push.stage)
}


// Preserve the exact local, never-pushed attempt. Its repeated OpenSpec
// blob has two observed timestamps, not a general freshness allowance.
const LOCAL_HOLD_SHA256 = '1e4abf61affb145e60c2d75997c539dd719f0221751edf417d450ed2755eb250'
const LOCAL_SHA = '560d6746ca24b3fa8d14d2c02c56912a2a8d01bd'
const LOCAL_TREE = '31879f4995caa5b122ad1159e20138d5c5281a5d'
const SHARED_OID = 'a3f3b80904747761eeeff8b6dc0a04e74237cae6'

function localReport(read) {
  const bytes = read(LOCAL_HOLD_SHA256)
  requireHeld(hash(bytes) === LOCAL_HOLD_SHA256, 'local receipt')
  const h = JSON.parse(bytes)
  fields(h, {
    schema: 'actual-recovery-local-prior-physical-hold-v1',
    status: 'HOLD_ACTUAL_RECOVERY_PRIOR_LOOSE_OBJECT_TIMESTAMPS',
    baseline_hold_sha256: HOLD_SHA256, reviewed_by: '/root/prior',
    parent_sha: PARENT_SHA, parent_tree: PARENT_TREE,
    prior_sha: LOCAL_SHA, prior_tree: LOCAL_TREE, actual_local_commit_sha: LOCAL_SHA,
    local_commit_succeeded: true, release_authorized: false, production_authorized: false,
    current_admission: false, publication_claim: false, no_publication_claim: true,
    actual_scope_count: 22, baseline_object_count: 153085, actual_object_count: 153119,
    prior_physical_rows: 1134, actual_physical_rows: 1168, unexplained_added_ids: [],
    all_added_oids_verified: true, strict_final_bracket: true,
  }, 'local identity')
  return h
}

// Only the historical readers of the earlier staged and interrupted
// deployments use this snapshot. The live map is never modified.
function beforeLocalAttempt(read) {
  const h = localReport(read)
  const bytes = read(h.baseline_object_layout_sha256)
  requireHeld(hash(bytes) === h.baseline_object_layout_sha256, 'local baseline')
  const { rows } = JSON.parse(bytes)
  const snapshot = new Map(rows.map(row => [row.path, row]))
  requireHeld(rows.length === 1134 && snapshot.size === rows.length, 'local layout')
  return snapshot
}

function checkLocalChange(change, prior, actualMap) {
  const { before, after } = change
  requireHeld(change.oid === SHARED_OID && change.causal_claim === false && same(prior.get(before.path), before)
    && before.path === after.path && before.sha256 === after.sha256
    && same(actualMap.get(after.path), after), 'local shared object')
  const { mtime_ms, ctime_ms, ...fixed } = after.metadata
  requireHeld(same({ ...fixed, mtime_ms:before.metadata.mtime_ms, ctime_ms:before.metadata.ctime_ms }, before.metadata)
    && mtime_ms > before.metadata.mtime_ms && ctime_ms > before.metadata.ctime_ms, 'local identity drift')
}

function verifyLocalAttempt({read, git, retained, actualMap, packMatches, canonicalRoot}, prior) {
  const h = localReport(read)
  const checked = digest => {
    const bytes = read(digest)
    requireHeld(hash(bytes) === digest, 'local evidence digest')
    return bytes
  }
  const parse = digest => JSON.parse(checked(digest))
  const baseline = parse(HOLD_SHA256)
  fields(baseline, {
    actual_object_layout_sha256:h.baseline_object_layout_sha256,
    actual_object_ids_sha256:h.baseline_object_ids_sha256,
  }, 'local baseline identity')
  requireHeld(Date.parse(h.observed_start_at) < Date.parse(h.observed_end_at)
    && Date.parse(h.observed_end_at) <= Date.now(), 'observation order')
  const [change] = h.actual_loose_metadata_changes
  requireHeld(h.actual_loose_metadata_changes.length === 1 && prior.size === 1134, 'one observed change')
  checkLocalChange(change, prior, actualMap)
  for (const [name, row] of prior) {
    if (name !== change.before.path) requireHeld(packMatches(row, actualMap.get(name)), 'local retained object')
  }
  const oldPath = 'openspec/changes/review-off-publication-history/.openspec.yaml'
  const newPath = 'openspec/changes/recover-off-deployment/.openspec.yaml'
  requireHeld(change.old_path === oldPath && change.new_path === newPath, 'shared blob paths')
  for (const [rev, name] of [[PARENT_SHA, oldPath], [LOCAL_SHA, newPath]]) {
    requireHeld(git(['ls-tree', rev, '--', name]) === '100644 blob ' + SHARED_OID + '\t' + name, 'shared blob binding')
  }
  const terminal = parse(h.terminal_sha256)
  fields(terminal, {
    source:PARENT_SHA, staged_tree:LOCAL_TREE, actual_local_commit_sha:LOCAL_SHA, observed_commit_sha:LOCAL_SHA,
    status:'PASS_ACTUAL_NORMAL_CODEX_204_PRIOR_LOCAL_COMMIT_ONLY', release_authorized:false,
  }, 'prior commit terminal')
  fields(terminal.results['ordinary-codex-204-prior-commit'], { exit_code:0, sha256:h.actual_commit_log_sha256 }, 'local commit')
  checked(h.actual_commit_log_sha256)
  const stage = parse(h.stage_sha256)
  fields(stage, { tree:LOCAL_TREE, index_sha256:h.actual_index_sha256, paths:h.paths, scope_sha256:h.actual_scope_sha256, guard:h.guard_sha256 }, 'earlier stage')
  checked(h.guard_sha256)
  const audits = [parse(h.auditor_sha256), parse(h.gate_sha256)]
  for (const a of audits) fields(a, { status:'GO_SOURCE_STAGE_ONLY', tree:LOCAL_TREE, index_sha256:stage.index_sha256, release_authorized:false }, 'earlier review')
  requireHeld(audits[0].reviewed_by !== audits[1].reviewed_by, 'independent stage')
  requireHeld(git(['rev-list','--parents','-n1',LOCAL_SHA]) === LOCAL_SHA + ' ' + PARENT_SHA
    && git(['rev-parse',LOCAL_SHA+'^{tree}']) === LOCAL_TREE, 'local parent')
  const paths = git(['diff','--name-only','--no-renames',PARENT_SHA,LOCAL_SHA]).split('\n')
  requireHeld(same(h.paths, paths) && hash(JSON.stringify(paths)) === h.actual_scope_sha256, 'local paths')
  const patch = git(['diff','--binary','--full-index','--no-renames',PARENT_SHA,LOCAL_SHA])
  requireHeld(checked(h.patch_sha256).equals(Buffer.from(patch + '\n')), 'local patch')
  const ids = git(['rev-list','--objects','--no-object-names',LOCAL_SHA,'^'+PARENT_SHA])
    .split('\n').filter(id => !retained.has(id)).sort()
  requireHeld(retained.size === 153085 && same([...retained].sort(), parse(h.baseline_object_ids_sha256))
    && ids.length === 34 && ids.includes(LOCAL_SHA) && same(ids, h.actual_added_ids)
    && same(ids, h.rows.map(row => row.oid)), 'local additions')
  verifyLooseRows([{...change, ...change.after}, ...h.rows], actualMap, canonicalRoot)
  return ids
}


// An interrupted local build never becomes a publication or a transport parent.
// The two registry snapshots bind the exact prefix preceding the new final.
const RETRY_ROOT = 'a779a6cc1772ae154205adf4f092300289b33d90f548224b635f31c1f6e1f422'
const RETRY_PRIOR_SHA = 'c6df8b7b76aa1dc930929ce7a9294b8de146eb9c'
const RETRY_FINAL_SHA = '7f57286d6a343a992f548b72ebf22b0c179999ef'
const PIN_FILES = ['config/granular-numeric-policy.json', TRANSITION]
const absent = sha => ({ sha, receipt_exists:false, receipt_lexists:false, release_exists:false, release_lexists:false })

function retryBytes(read, digest) {
  requireHeld(typeof digest === 'string' && /^[a-f0-9]{64}$/.test(digest), 'retry digest')
  const b = read(digest)
  requireHeld(hash(b) === digest, 'retry contents')
  return b
}

function retryPrefix(history, prior, current, read) {
  const events = []
  const seen = new Set([prior, current, PARENT_SHA, BASE_SHA, LOCAL_SHA, RETRY_PRIOR_SHA, RETRY_FINAL_SHA])
  requireHeld(seen.size === 7 && Array.isArray(history.absent) && history.absent.length >= 2, 'retry heads')
  let digest = history.head_sha256
  for (let sequence = history.absent.length - 2; sequence > 0; sequence--) {
    requireHeld(digest !== RETRY_ROOT, 'retry sequence')
    const event = JSON.parse(retryBytes(read, digest))
    fields(event, {
      schema:'reviewed-local-off-hold-v1', sequence, status:'HOLD_LOCAL_ONLY', release_authorized:false,
      prior_sha:prior, parent_sha:PARENT_SHA,
    }, 'retry linkage')
    requireHeld(typeof event.final_sha === 'string' && /^[a-f0-9]{40}$/.test(event.final_sha)
      && !seen.has(event.final_sha), 'duplicate retry')
    seen.add(event.final_sha)
    events.push({ digest, event })
    digest = event.previous_sha256
  }
  requireHeld(digest === RETRY_ROOT, 'retry root')
  events.reverse()
  const ids = [RETRY_PRIOR_SHA, RETRY_FINAL_SHA, ...events.map(entry => entry.event.final_sha)]
  requireHeld(same(history, {
    schema:'reviewed-local-off-retry-v1', head_sha256:history.head_sha256, absent:ids.map(absent),
  }), 'retry absence')
  return { events, binding:[history.head_sha256, ...ids].join('|') }
}

function retryDelta(git, retained, sha, expected) {
  const ids = git(['rev-list','--objects','--no-object-names',sha,'^'+PARENT_SHA])
    .split('\n').filter(id => !retained.has(id)).sort()
  requireHeld(same(ids, expected) && new Set(ids).size === ids.length, 'retry reach')
  for (const id of ids) retained.add(id)
  return ids
}

function retryRoot(read) {
  const h = JSON.parse(retryBytes(read, RETRY_ROOT))
  fields(h, {
    schema:'actual-recovery-local-dry-hold-v1', status:'HOLD_ACTUAL_RECOVERY_DRY_BUILD_EXIT_143',
    reviewed_by:'/root/prior', baseline_hold_sha256:LOCAL_HOLD_SHA256,
    parent_sha:PARENT_SHA, parent_tree:PARENT_TREE, prior_sha:RETRY_PRIOR_SHA, final_sha:RETRY_FINAL_SHA,
    owner_head:RETRY_FINAL_SHA, canonical_head:RETRY_FINAL_SHA, remote_main:PARENT_SHA, remote_busy_present:false,
    actual_public_marker_sha:BASE_SHA, registry_absence_verified:true, release_authorized:false,
    current_admission:false, production_authorized:false, no_publication_claim:true,
    strict_final_bracket:true, all_added_oids_verified:true, unexplained_added_ids:[],
    dry_exit_code:143, dry_deploy:0, dry_terminal_present:false, dry_success:false, archive_reference_eligible:false,
    baseline_object_count:153119, actual_object_count:153135, prior_physical_rows:1168, actual_physical_rows:1184,
  }, 'retry local hold')
  const checked = new Set()
  for (const {sha256, size} of Object.values(h.files)) {
    if (checked.has(sha256)) continue
    requireHeld(retryBytes(read, sha256).length === size, 'retry evidence')
    checked.add(sha256)
  }
  const file = name => retryBytes(read, h.files[name].sha256)
  for (const [name, id] of [['prior',RETRY_PRIOR_SHA],['final',RETRY_FINAL_SHA]]) {
    fields(JSON.parse(file(name+'.registry')), {
      current_sha:BASE_SHA, candidate_absent:absent(id), unpublished_absent:absent(PARENT_SHA),
      unpublished_prior_absent:absent(PRIOR_SHA),
    }, 'held candidate absence')
  }
  requireHeld(file('final.pointer').toString() === h.final_external_sha256 + '\n'
    && h.prior_added_ids.length === 11 && h.final_added_ids.length === 5
    && same(h.rows,JSON.parse(file('new.rows'))), 'retry origin')
  return h
}

function verifyRetryStop(dry, event, read) {
  const keys = [
    'schema','status','source','tree','pid','code','started_at','finished_at','expires_at',
    'host_samples','error','log_sha256','release_authorized',
  ]
  requireHeld(same(Object.keys(dry).sort(),keys.sort()), 'retry terminal fields')
  fields(dry, {
    schema:'reviewed-local-off-dry-v1', status:'HOLD_LOCAL_ONLY', source:event.final_sha,
    tree:event.final_tree, release_authorized:false,
  }, 'retry dry')
  const start = Date.parse(dry.started_at), end = Date.parse(dry.finished_at)
  requireHeld(start <= end && Number.isSafeInteger(dry.pid) && dry.pid > 0
    && typeof dry.error === 'string' && dry.error.trim() && Array.isArray(dry.host_samples), 'retry failure')
  for (const row of dry.host_samples) {
    requireHeld(Array.isArray(row) && row.length === 3 && start <= Date.parse(row[0]) && Date.parse(row[0]) <= end
      && Number.isInteger(row[1]) && row[1] >= 0 && row[1] <= 100
      && Number.isSafeInteger(row[2]) && row[2] >= 0, 'retry measurements')
  }
  // With no child there is no command output. A zero exit still requires a
  // separate supervisor failure. Neither form can establish a successful dry.
  const log = retryBytes(d => read(d,128*1024*1024,dry.code === null),dry.log_sha256)
  requireHeld(dry.code === null ? log.length === 0 : Number.isSafeInteger(dry.code) && log.length > 0, 'retry dry log')
}

function checkRetryEvent(event, previous, json, read, priorTree) {
  const keys = [
    'schema','sequence','previous_sha256','parent_sha','prior_sha','prior_tree','final_sha','final_tree',
    'proof_sha256','external_sha256','terminal_sha256','registry_sha256','before_ids_sha256','before_layout_sha256',
    'actual_object_ids_sha256','actual_object_layout_sha256','prior_added_ids','final_added_ids','rows',
    'reviewed_by','reviewed_at','release_authorized','status',
  ]
  requireHeld(same(Object.keys(event).sort(),keys.sort()), 'retry event fields')
  fields(event, {
    prior_tree:priorTree, before_ids_sha256:previous.actual_object_ids_sha256,
    before_layout_sha256:previous.actual_object_layout_sha256,
  }, 'retry continuity')
  const dry = json(event.terminal_sha256)
  verifyRetryStop(dry,event,read)
  const registry = json(event.registry_sha256)
  fields(registry, {
    current_sha:BASE_SHA, candidate_absent:absent(event.final_sha),
    unpublished_absent:absent(PARENT_SHA), unpublished_prior_absent:absent(PRIOR_SHA),
  }, 'retry registry')
  const proof = json(event.proof_sha256)
  const external = json(event.external_sha256)
  const times = [
    previous.reviewed_at || previous.observed_end_at, proof.fresh_window.observed_start_at,
    proof.fresh_window.observed_end_at, proof.fresh_window.reviewed_at, external.observed_at,
    dry.started_at, dry.finished_at, registry.observed_at, event.reviewed_at,
  ].map(t => Date.parse(t))
  requireHeld(times.every((t,i) => Number.isFinite(t) && t <= Date.now() && (!i || t >= times[i-1]))
    && times[3]-times[2] <= 600000 && Date.parse(dry.expires_at)-times[3] === 3600000
    && dry.expires_at === proof.fresh_window.expires_at && times[5] < Date.parse(dry.expires_at), 'retry dates')
  requireHeld(typeof event.reviewed_by === 'string' && event.reviewed_by.trim()
    && event.reviewed_by !== external.prepared_by && external.reviewed_by !== external.prepared_by, 'retry reviewer')
  for (const key of ['registry_before','registry_after']) {
    const snapshot = json(proof.evidence[key])
    requireHeld(snapshot.retry_history.head_sha256 === event.previous_sha256, 'retry proof prefix')
  }
}

function verifyRetries({read, git, retained, actualMap, packMatches, canonicalRoot}, prior, current) {
  const json = digest => JSON.parse(retryBytes(read,digest))
  const transition = sha => JSON.parse(git(['show',sha+':'+TRANSITION]))
  const candidate = transition(current)
  const proof = json(candidate.current_proof_sha256)
  const history = json(proof.evidence.registry_before).retry_history
  requireHeld(same(history,json(proof.evidence.registry_after).retry_history), 'retry brackets')
  const {events} = retryPrefix(history,prior,current,read)
  return verifyRetryLayers({read, git, retained, actualMap, packMatches, canonicalRoot}, {
    prior, proofHash:candidate.current_proof_sha256, observed:proof.fresh_window.observed_start_at, events,
  })
}

function verifyRetryLayers({read, git, retained, actualMap, packMatches, canonicalRoot}, {prior, proofHash:nextProof, observed, events}) {
  const json = digest => JSON.parse(retryBytes(read,digest))
  const transition = sha => JSON.parse(git(['show',sha+':'+TRANSITION]))
  const root = retryRoot(read)
  const known = new Set(retained)
  const ids = []
  const priorTree = git(['rev-parse',prior+'^{tree}'])
  const paths = (a,b) => git(['diff','--name-only','--no-renames',a,b]).split('\n')
  const scope = paths(PARENT_SHA,prior)
  let previous
  for (const event of [root, ...events.map(entry => entry.event)]) {
    if (previous) checkRetryEvent(event, previous, json, read, priorTree)
    const p = event.prior_sha, x = event.final_sha
    const proofHash = previous ? event.proof_sha256 : root.current_proof_sha256
    const old = json(proofHash)
    const ext = json(previous ? event.external_sha256 : root.final_external_sha256)
    fields(ext, {
      status:'PASS_ACTUAL_FINAL_SOURCE_OBSERVATION_ONLY', prior_sha:p, prior_tree:event.prior_tree,
      final_sha:x, final_tree:event.final_tree, current_proof_sha256:proofHash,
      prior_review_sha256:old.evidence.independent_review, remote_main:PARENT_SHA, no_publication_claim:true,
    }, 'retry external receipt')
    fields(old, {source_sha:p, source_tree:event.prior_tree}, 'retry proof')
    fields(transition(x), {
      proof_base_sha:p, proof_base_tree:event.prior_tree, current_proof_sha256:proofHash,
    }, 'retry transition')
    requireHeld(proofHash !== nextProof && same(paths(p,x),PIN_FILES), 'retry pins')
    for (const [sha,tree] of [[p,event.prior_tree],[x,event.final_tree]]) {
      requireHeld(git(['rev-list','--parents','-n1',sha]) === sha+' '+PARENT_SHA
        && git(['rev-parse',sha+'^{tree}']) === tree && same(paths(PARENT_SHA,sha),scope), 'retry tree')
    }
    const a = retryDelta(git,known,p,event.prior_added_ids)
    const b = retryDelta(git,known,x,event.final_added_ids)
    const added = [...a,...b].sort()
    requireHeld(b.includes(x) && same(added,event.rows.map(row => row.oid))
      && same([...known].sort(),json(event.actual_object_ids_sha256)), 'retry exact IDs')
    verifyLooseRows(event.rows,actualMap,canonicalRoot)
    const rows = json(event.actual_object_layout_sha256).rows
    requireHeld(rows.length === 1168 + ids.length + added.length
      && new Set(rows.map(r => r.path)).size === rows.length, 'retry physical count')
    for (const row of rows) requireHeld(packMatches(row,actualMap.get(row.path)), 'retry physical metadata')
    ids.push(...added)
    previous = event
  }
  requireHeld(Date.parse(previous.reviewed_at || previous.observed_end_at) <= Date.parse(observed),
    'retry current observation order')
  return ids
}


module.exports = { RETRY_ROOT, RETRY_PRIOR_SHA, RETRY_FINAL_SHA, retryPrefix, retryDelta, retryRoot, verifyRetryStop, verifyRetries, verifyRetryLayers, LOCAL_SHA, beforeLocalAttempt, verifyLocalAttempt, checkLocalChange, PARENT_SHA, PARENT_TREE, PRIOR_SHA, PRIOR_TREE, HOLD_SHA256, verifyHeldDeployment, verifyHeldPhysicalRows }
