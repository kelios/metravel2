'use strict'

// A failed DEPLOY=0 left two local commits and their objects. This verifier
// contributes only physical history, never a published link or a fresh proof.
const { createHash } = require('node:crypto')
const { isDeepStrictEqual: same } = require('node:util')
const { inflateSync } = require('node:zlib')
const BASE_SHA = '4034fa5cc59e74f59f87dcbaf95982adc737d30f'
const DRY = Object.freeze({
  PRIOR_SHA: '1331488d3e8c981467ad2aa3a817229607f15efe',
  FINAL_SHA: 'a143dcef27d0958a01b2d1319430c782107fb610',
  HOLD_SHA256: 'a11ceca206db40bd53c3d06a9061c2f4194d6aee46702b9096b1cbc6d8d95a16',
  REGISTRY_SHA256: '94ec86301dc01acbd1f8c4fe1a6b90aa87b24bab2f36865cc54f82ea26fd9d59',
  PROBE_SHA256: '3f25596cd9c4cbc1a2d87736382605e83676a43c953704022b12faa0b3749a51',
  FINAL_IDS_SHA256: 'c7c9255dc106ae9fc15433e1e6224ffe7a726340483d7b41246be7818f0a2b6c',
  scope: 261, priorCount: 271, finalCount: 271, added: 276, packChanges: 2,
  physicalSchema: 'actual-chain-dry-hold-physical-history-v1',
  priorSource: BASE_SHA, priorHook: 'ordinary-codex-204-prior-commit', priorSuffix: '204_PRIOR_LOCAL_COMMIT_ONLY',
  verifyEvent: verifyDryStop,
})
const PINS = ['config/granular-numeric-policy.json', 'config/reviewed-numeric-dependency-transition.json']
const hash = (bytes, algorithm = 'sha256') => createHash(algorithm).update(bytes).digest('hex')

function need(value, part) {
  if (!value) throw new Error('Rejected historical OFF stop after 4034fa5cc: ' + part)
}
function fields(value, expected, part) {
  need(Object.entries(expected).every(([key, item]) => same(value[key], item)), part)
}

function verifyRoots({ currentSha, priorSha, roster, pin, git, reachable }, held, profile = DRY) {
  const { PRIOR_SHA, FINAL_SHA } = profile
  const historical = [PRIOR_SHA, FINAL_SHA]
  need(pin === roster[1] && pin.sourceSha === BASE_SHA && currentSha !== priorSha, 'anchor')
  for (const sha of [currentSha, priorSha, ...roster.flatMap(row => [row.sourceSha, row.priorSha])]) {
    need(/^[a-f0-9]{40}$/.test(sha) && !historical.includes(sha), 'local commit reused')
  }
  need(held.paths.length === profile.scope && hash(JSON.stringify(held.paths)) === held.scope_sha256 &&
    hash(held.paths.join('\0')) === held.scope_nul && held.scope_nul === held.cumulative_scope_nul_sha256, 'scope')
  for (const [sha, tree] of [[PRIOR_SHA, held.prior_tree], [FINAL_SHA, held.source_tree]]) {
    need(git(['rev-list', '--parents', '-n1', sha]) === sha + ' ' + BASE_SHA &&
      git(['rev-parse', sha + '^{tree}']) === tree, 'parent or tree')
    need(git(['diff', '--name-only', '--no-renames', BASE_SHA, sha, '--']) === held.paths.join('\n'), 'scope diff')
  }
  need(same(held.bridge_paths, PINS) &&
    git(['diff', '--name-only', '--no-renames', PRIOR_SHA, FINAL_SHA, '--']) === PINS.join('\n'), 'pin-only amend')
  const prior = reachable(PRIOR_SHA)
  const final = reachable(FINAL_SHA)
  const seen = new Set(prior)
  need(prior.length === profile.priorCount && final.length === profile.finalCount &&
    same(prior, held.prior_added_ids) && seen.has(PRIOR_SHA) && !seen.has(FINAL_SHA) &&
    final.includes(FINAL_SHA) && !final.includes(PRIOR_SHA) && same(final.filter(id => !seen.has(id)), held.final_added_ids) &&
    same([...new Set([...prior, ...final])].sort(), held.actual_added_ids), 'reachability')
  return final
}

function verifyCommits({ git, pin }, held, json, file, profile) {
  const { PRIOR_SHA, FINAL_SHA } = profile
  for (const [prefix, sha, tree, parent, hook, suffix] of [
    ['prior', PRIOR_SHA, held.prior_tree, profile.priorSource, profile.priorHook, profile.priorSuffix],
    ['final', FINAL_SHA, held.source_tree, PRIOR_SHA, 'ordinary-codex-693161-final-pin-amend', '693161_FINAL_PIN_LOCAL_AMEND_ONLY'],
  ]) {
    const terminal = json(prefix + '.terminal')
    const entry = held.files[prefix + '.terminal'].sha256
    fields(terminal, { status: 'PASS_ACTUAL_NORMAL_CODEX_' + suffix, actual_local_commit_sha: sha,
      observed_commit_sha: sha, source: parent, staged_tree: tree, error: null, release_authorized: false }, 'commit')
    fields(terminal.results[hook], { exit_code: 0, sha256: held.files[prefix + '.log'].sha256 }, 'hook')
    const log = file(prefix + '.log')
    need(log.includes('githook(pre-commit): npm run check:fast (staged scope)') &&
      log.includes('quality-gate-lock: acquired for check:fast'), 'hook log')
    need(same(terminal.current_before, terminal.current_after) && same(terminal.android_before, terminal.android_after), 'install')
    const prior = prefix === 'prior'
    fields(json(prefix + '.independent'), {
      status: 'GO_ACTUAL_NORMAL_CODEX_' + suffix, actual_local_commit_sha: sha, actual_staged_tree: tree,
      source_parent_sha: BASE_SHA, actual_scope_sha256: held.scope_sha256, strict_final_bracket: true,
      no_publication_claim: true, release_authorized: false, reviewed_by: held.reviewed_by,
      ...(prior ? { terminal_sha256: entry, actual_index_sha256: held.prior_index_sha256,
        prior_capture_sha256: pin.objects, prior_independent_sha256: pin.independent } :
        { actual_terminal_sha256: entry, actual_staged_index_sha256: held.index_sha256, prior_local_source_sha: PRIOR_SHA,
          actual_current_proof_sha256: held.current_proof_sha256, actual_post_stage_sha256: held.actual_post_stage_sha256 }),
    }, 'commit review')
    fields(json(prefix + '.stage'), { tree, index_sha256: prior ? held.prior_index_sha256 : held.index_sha256 }, 'index')
    const transition = git(['show', sha + ':' + PINS[1]])
    need(hash(transition + '\n') === held.files[prefix + '.transition'].sha256, 'transition digest')
    fields(JSON.parse(transition), { base_sha: BASE_SHA, base_tree: pin.tree, reference_sha256: pin.reference,
      proof_base_sha: prior ? null : PRIOR_SHA, proof_base_tree: prior ? null : held.prior_tree,
      current_proof_sha256: prior ? null : held.current_proof_sha256 }, 'transition')
  }
}

function verifyStop(held, terminal, log, observedAt) {
  const { FINAL_SHA } = DRY
  fields(terminal, { schema: 'reviewed-local-off-dry-v1', status: 'HOLD_LOCAL_ONLY', source: FINAL_SHA,
    tree: held.source_tree, code: 143, error: 'RuntimeError: HOLD insufficient observation time for native: 2037s',
    expires_at: held.fresh_window.expires_at, log_sha256: held.dry_log_sha256, release_authorized: false }, 'dry stop')
  need(log.includes('DEPLOY=0') && log.includes('Terminated: 15') && log.includes(FINAL_SHA.slice(0, 9)), 'dry log')
  const times = [held.fresh_window.reviewed_at, observedAt, terminal.started_at, terminal.finished_at,
    held.observed_start_at, held.remote_observed_before, held.remote_observed_after, held.observed_end_at,
    terminal.expires_at].map(Date.parse)
  const expiry = times.at(-1)
  need(expiry - times[0] === 3600000 && times.every((t, i) => Number.isFinite(t) && (!i || t > times[i-1])), 'timeline')
  const samples = terminal.host_samples
  need(samples.length === 246 && samples.every(([stamp, free, disk], i) => {
    const t = Date.parse(stamp)
    return t >= times[2] && t <= times[3] && (!i || t > Date.parse(samples[i-1][0])) &&
      Number.isFinite(free) && free >= 55 && free <= 100 && Number.isSafeInteger(disk) && disk >= 15 * 1024 ** 3 &&
      (i === samples.length - 1 ? Math.floor((expiry - t) / 1000) === 2037 : expiry - t > 2040000)
  }), 'time reserve')
}

function verifyAbsence({ git, pin }, held, checked, profile, source) {
  const { PRIOR_SHA, FINAL_SHA } = profile
  const absent = JSON.parse(checked(profile.REGISTRY_SHA256))
  fields(absent, { schema: 'off-hold-registry-readback-v1', status: 'ABSENCE_ONLY', hold_sha256: profile.HOLD_SHA256,
    release_authorized: false }, 'registry readback')
  need(absent.pairs.length === 2, 'registry count')
  let previous = Date.parse(held.observed_end_at)
  for (const [i, pair] of absent.pairs.entries()) {
    const sha = i ? FINAL_SHA : PRIOR_SHA
    fields(pair, { role: i ? 'final' : 'prior', source: sha, tree: i ? held.source_tree : held.prior_tree }, 'registry input')
    fields(JSON.parse(checked(pair.terminal)), { exit_code: 0, stdout_sha256: pair.stdout,
      stdin_probe_sha256: pair.bound, stderr_sha256: hash('') }, 'registry execution')
    const template = checked(pair.bound).toString().replace(sha, '__ACTUAL_PRIOR_SHA__')
    need(hash(template) === absent.probe_template_sha256, 'registry probe')
    const { accepted_receipt_base64: receipt, ...observed } = JSON.parse(checked(pair.stdout))
    need(same(observed, pair.observation) && observed.current_sha === BASE_SHA &&
      Date.parse(observed.observed_at) > previous, 'registry observation')
    previous = Date.parse(observed.observed_at)
    fields(observed.accepted_release, { sha: BASE_SHA, publication: pin.publication, state: 'finalized', mode: 'code',
      receipt_exists: true, release_exists: true, receipt_sha256: hash(Buffer.from(receipt, 'base64')) }, 'live receipt')
    need(same(observed.candidate_absent, { sha, receipt_exists: false, receipt_lexists: false,
      release_exists: false, release_lexists: false }), 'failed candidate in registry')
  }
  need(same(absent.pairs[0].observation.accepted_release, absent.pairs[1].observation.accepted_release), 'registry drift')
  // The next actual candidate must have used the matching probe template.
  need(hash(git(['show', source + ':scripts/probe-off-only-current-registry.py']) + '\n') ===
    profile.PROBE_SHA256, 'successor probe')
}

function verifyPhysical({ actualMap, packMatches }, held, json, file, profile) {
  const { schema, ...physical } = json('physical')
  need(schema === profile.physicalSchema, 'physical schema')
  fields(held, physical, 'physical review')
  const ids = held.actual_added_ids
  need(ids.length === profile.added && same(ids, json('new.ids')) && same(held.rows, json('new.rows')) &&
    same(ids, held.rows.map(row => row.oid)) && same([...json('baseline.ids'), ...ids].sort(), json('actual.ids')),
    'physical ids')
  const old = json('baseline.rows').rows
  const rows = json('actual.layout').rows
  const layout = new Map(rows.map(row => [row.path, row]))
  need(old.length === held.prior_physical_rows && rows.length === held.actual_physical_rows && layout.size === rows.length, 'row counts')
  const changes = []
  for (const before of old) {
    const after = layout.get(before.path)
    need(packMatches(before, after) && packMatches(after, actualMap.get(before.path)), 'baseline metadata')
    if (!same(before, after)) changes.push({ before, after })
  }
  need(changes.length === profile.packChanges && same(changes, held.actual_forward_pack_transitions) &&
    same(changes, held.known_pack_freshness_changes), 'pack chronology')
  for (const { oid, path, metadata, sha256, type, size, body_sha256: digest } of held.rows) {
    const expected = { path, metadata, sha256 }
    need(path === oid.slice(0, 2) + '/' + oid.slice(2) &&
      same(layout.get(path), expected) && same(actualMap.get(path), expected), 'loose metadata')
    const bytes = file('git.' + oid)
    need(bytes.length === metadata.size && hash(bytes) === sha256, 'loose bytes')
    const { buffer, engine } = inflateSync(bytes, { info: true, maxOutputLength: 64 * 1024 * 1024 })
    const header = Buffer.from(type + ' ' + size + '\0')
    need(engine.bytesWritten === bytes.length && buffer.length === header.length + size &&
      buffer.subarray(0, header.length).equals(header) && hash(buffer, 'sha1') === oid &&
      hash(buffer.subarray(header.length)) === digest, 'loose object')
  }
}

function verifyDryStop(held, json, file, observedAt) {
  fields(held, {
    schema: 'actual-chain-local-dry-hold-v1', status: 'HOLD_ACTUAL_CHAIN_DRY_BUILD_EXIT_143',
    actual_object_count: 153429, actual_physical_rows: 1478, prior_physical_rows: 1202,
    archive: null, archive_reference_eligible: false,
    dry_success: false, dry_exit_code: 143, dry_signal: 15,
  }, 'dry hold')
  verifyStop(held, json('dry.terminal'), file('dry.log'), observedAt)
}

function verifyHold(input, profile, successor) {
  const { PRIOR_SHA, FINAL_SHA } = profile
  const { pin, baseline, read } = input
  const checked = digest => {
    const bytes = read(digest)
    need(hash(bytes) === digest, 'raw digest')
    return bytes
  }
  const held = JSON.parse(checked(profile.HOLD_SHA256))
  const file = name => {
    const { sha256, size } = held.files[name]
    const bytes = checked(sha256)
    need(bytes.length === size, 'archive length')
    return bytes
  }
  const json = name => JSON.parse(file(name))
  need(held.files['baseline.ids'].sha256 === baseline.actual_object_ids_sha256 &&
    held.files['baseline.rows'].sha256 === baseline.actual_object_layout_sha256, 'baseline artifacts')
  fields(held, {
    parent_sha: BASE_SHA, parent_tree: pin.tree, prior_sha: PRIOR_SHA, source_sha: FINAL_SHA,
    baseline_capture_sha256: pin.objects, baseline_object_ids_sha256: baseline.actual_object_ids_sha256,
    baseline_object_rows_sha256: baseline.actual_object_layout_sha256,
    baseline_object_count: baseline.actual_object_count, prior_physical_rows: baseline.actual_physical_rows,
    physical_sha256: held.files.physical.sha256,
    actual_object_count: baseline.actual_object_count + profile.added,
    actual_physical_rows: baseline.actual_physical_rows + profile.added,
    actual_object_ids_sha256: held.files['actual.ids'].sha256,
    actual_object_layout_sha256: held.files['actual.layout'].sha256,
    strict_final_bracket: true, all_added_oids_verified: true, all_added_objects_reachable_and_raw_verified: true,
    unexplained_added_ids: [], loose_metadata_changes: [], added_after_stage: [FINAL_SHA], added_after_amend: [],
    no_publication_claim: true, publication_claim: false, release_authorized: false, current_admission: false,
    production_authorized: false, remote_busy_present: false, remote_main: BASE_SHA, owner_head: FINAL_SHA, canonical_head: FINAL_SHA,
    owner_clean: true, canonical_clean: true, dry_deploy: 0, dry_child_exited: true,
    dry_terminal_sha256: held.files['dry.terminal'].sha256, dry_log_sha256: held.files['dry.log'].sha256,
    current_proof_sha256: held.files['proof.current'].sha256, prior_review_sha256: held.files['proof.review'].sha256,
  }, 'historical hold')
  for (const key of ['remote.before', 'remote.after']) {
    need(file(key).toString().trim() === BASE_SHA + '\trefs/heads/main\n' + held.remote_owner + '\trefs/release/owner', 'remote')
  }
  // The capture lists only the five *new* IDs from the amend. Pin its full
  // sorted closure too, independently walked from the archived loose trees.
  const final = verifyRoots(input, held, profile)
  need(hash(JSON.stringify(final)) === profile.FINAL_IDS_SHA256,
    'amended reachability')
  verifyCommits(input, held, json, file, profile)
  const proof = json('proof.current'), review = json('proof.review'), external = json('final.external')
  fields(proof, { source_sha: PRIOR_SHA, source_tree: held.prior_tree, base_sha: BASE_SHA, base_tree: pin.tree,
    reference_sha256: pin.reference, scope_sha256: held.scope_sha256, fresh_window: held.fresh_window }, 'proof')
  fields(review, { status: 'PASS_ACTUAL_CURRENT_OBSERVATION_ONLY', source_sha: PRIOR_SHA, source_tree: held.prior_tree,
    reviewed_by: held.reviewed_by, no_publication_claim: true, reviewed_at: held.fresh_window.reviewed_at }, 'proof review')
  need(proof.evidence.independent_review === held.prior_review_sha256 && review.prepared_by !== review.reviewed_by, 'reviewer')
  fields(external, { schema: 'reviewed-off-only-chain-current-final-source-independent-v1',
    status: 'PASS_ACTUAL_FINAL_SOURCE_OBSERVATION_ONLY', prior_sha: PRIOR_SHA, prior_tree: held.prior_tree,
    final_sha: FINAL_SHA, final_tree: held.source_tree, final_transition_sha256: held.files['final.transition'].sha256,
    current_proof_sha256: held.current_proof_sha256, prior_review_sha256: held.prior_review_sha256,
    remote_main: BASE_SHA, owner_token: held.remote_owner, no_publication_claim: true,
    reviewed_by: review.reviewed_by, prepared_by: review.prepared_by }, 'final observation')
  profile.verifyEvent(held, json, file, external.observed_at)
  verifyAbsence(input, held, checked, profile, successor)
  verifyPhysical(input, held, json, file, profile)
  return held
}

module.exports = { verifyHold, verifyRoots, verifyStop, DRY, BASE_SHA, fields, need }
