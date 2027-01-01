'use strict'
// Mandatory, independently reviewed OFF history after the last legacy transport.
// Only the append-only roster in the checked-in source can select an archive.
const fs = require('node:fs'),
  path = require('node:path'),
  { createHash } = require('node:crypto'),
  { execFileSync } = require('node:child_process')
const old = require('./reviewedNumericAcceptedOffAnchor693161'),
  policy = require('./granularNumericReleasePolicy'),
  runtime = require('./reviewedNumericV29RuntimeBinding'),
  publication = require('./granularNumericPublicationProof')
const verified = new WeakMap(),
  hash = (b) => createHash('sha256').update(b).digest('hex'),
  stable = (x) =>
    Array.isArray(x)
      ? x.map(stable)
      : x && typeof x === 'object'
        ? Object.fromEntries(
            Object.keys(x)
              .sort()
              .map((k) => [k, stable(x[k])]),
          )
        : x,
  same = (a, b) => JSON.stringify(stable(a)) === JSON.stringify(stable(b)),
  json = (b) => JSON.parse(b.toString('utf8')),
  need = (v) => {
    if (!v) throw new Error('Unverified actual historical OFF acceptance chain')
  },
  date = (x) => {
    const t = Date.parse(x)
    need(Number.isFinite(t))
    return t
  },
  exact = (x, k) =>
    x &&
    typeof x === 'object' &&
    !Array.isArray(x) &&
    same(Object.keys(x).sort(), [...k].sort())
const git = (root, args) =>
    execFileSync('git', args, {
      cwd: root,
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 32 * 1024 * 1024,
    }),
  show = (root, sha, file) => git(root, ['show', `${sha}:${file}`]),
  FILE = 'config/reviewed-numeric-dependency-transition.json',
  REF = 'config/granular-numeric-reference.json'

const ROSTER = 'config/reviewed-off-history.json'
const SCHEMA = 'reviewed-numeric-dependency-transition-off-only-chain-v1'
const RECOVERY_SCHEMA =
  'reviewed-numeric-dependency-transition-off-only-recovery-v1'
const pinnedFirst =
  'f638a1ea21a4ff76f13ec34cf0629c5094ce12e8403f4beb16aa1e7db6e81047'
const hex = (s, n = 64) =>
  typeof s === 'string' && s.length === n && /^[a-f0-9]+$/.test(s)
const roster = Object.freeze(
  require('../../config/reviewed-off-history.json').map((x) =>
    Object.freeze({ ...x }),
  ),
)
const tip = roster.at(-1)
function validateRoster(entries) {
  need(
    Array.isArray(entries) &&
      entries.length > 0 &&
      entries.length <= 128 &&
      entries[0].reference === pinnedFirst,
  )
  const seen = new Set([old.ANCHOR_SHA])
  if (entries.length > 1) {
    const held = require('./reviewedOffHeldDeployment')
    seen.add(held.PARENT_SHA)
    seen.add(held.PRIOR_SHA)
  }
  for (const pin of entries) {
    need(
      exact(pin, [
        'sourceSha',
        'tree',
        'priorSha',
        'priorTree',
        'reference',
        'publication',
        'objects',
        'independent',
      ]),
    )
    need(
      [pin.sourceSha, pin.tree, pin.priorSha, pin.priorTree].every((x) =>
        hex(x, 40),
      ) &&
        [pin.reference, pin.objects, pin.independent].every((x) => hex(x)) &&
        hex(pin.publication, 32),
    )
    for (const key of [
      pin.sourceSha,
      pin.priorSha,
      pin.reference,
      pin.publication,
    ]) {
      need(!seen.has(key))
      seen.add(key)
    }
  }
  return true
}
validateRoster(roster)
function checkDescriptor(descriptor, pin, previous) {
  need(
    exact(descriptor, [
      'schema',
      'task',
      'release_sha',
      'previous_reference_sha256',
      'published_marker_sha256',
      'published_log_name',
      'assistant_off',
      'dormant_historical_on',
      'accepted_anchor_evidence_sha256',
    ]),
  )
  const digests = [
    'manifest_sha256',
    'report_sha256',
    'graph_sha256',
    'numeric_id_sha256',
    'prepublication_sha256',
    'budget_sha256',
    'emission_sha256',
  ]
  need(
    exact(descriptor.assistant_off, [
      'source_sha',
      'build_run_id',
      'archive',
      'graph_bytes',
      'numeric_id_bytes',
      ...digests,
    ]),
  )
  need(digests.every((k) => hex(descriptor.assistant_off[k])))

  need(
    descriptor.schema === 'reviewed-stable-numeric-lineage-off-only-v3' &&
      descriptor.task === 5353,
  )
  need(
    hash(Buffer.from(JSON.stringify(descriptor, null, 2) + '\n')) ===
      pin.reference,
  )
  need(
    descriptor.release_sha === pin.sourceSha &&
      descriptor.previous_reference_sha256 === previous.reference,
  )
  const row = descriptor.assistant_off
  need(
    row.source_sha === pin.sourceSha &&
      hex(row.build_run_id, 32) &&
      hex(descriptor.published_marker_sha256) &&
      hex(descriptor.accepted_anchor_evidence_sha256),
  )
  need(
    [row.graph_bytes, row.numeric_id_bytes].every(
      (n) => Number.isSafeInteger(n) && n > 0 && n <= 16 * 1024 * 1024,
    ),
  )
  need(
    new RegExp('^' + pin.sourceSha + '-[0-9]{8}T[0-9]{9}Z-[0-9]+$').test(
      row.archive,
    ),
  )
  need(
    new RegExp(
      '^prod-' + pin.sourceSha.slice(0, 9) + '-[0-9]{8}T[0-9]{6}Z[.]log$',
    ).test(descriptor.published_log_name),
  )
}
const legacy = {
  sourceSha: old.ANCHOR_SHA,
  tree: old.ANCHOR_TREE,
  reference: old.REFERENCE_SHA256,
}
// Pure shape checks do not issue a historical or a live brand.
function checkLinks(entries, descriptors) {
  validateRoster(entries)
  need(descriptors.length === entries.length)
  for (const [i, pin] of entries.entries()) {
    checkDescriptor(descriptors[i], pin, entries[i - 1] || legacy)
    need(
      same(
        descriptors[i].dormant_historical_on,
        descriptors[0].dormant_historical_on,
      ),
    )
  }
  return true
}
function hasReference(digest) {
  return roster.some((p) => p.reference === digest)
}
function currentVerifier(root, revision) {
  need(hex(revision, 40))
  const schema = json(show(root, revision, FILE)).schema
  const routes = require('./reviewedNumericOffOnlyCurrentTransition693161')
  need(schema === SCHEMA || schema === RECOVERY_SCHEMA)
  return schema === RECOVERY_SCHEMA ? routes.recovery : routes.chain
}
// A recovery is possible only immediately above the first publication.
// Later releases replay it exclusively from the second pinned archive.
function replaysRecovery(root) {
  return (
    roster.length > 1 &&
    json(show(root, roster[1].sourceSha, FILE)).schema === RECOVERY_SCHEMA
  )
}
function gitPathFor(entries, recovery, replay) {
  validateRoster(entries)
  need(!recovery || entries.length === 1)
  need(!replay || entries.length > 1)
  const path = entries.map((pin) => pin.sourceSha).reverse()
  if (recovery || replay)
    path.splice(
      path.length - 1,
      0,
      require('./reviewedOffHeldDeployment').PARENT_SHA,
    )
  return path
}
function checkPolicyPrefix(history, currentSha, entries, recovery, replay) {
  const gitPath = gitPathFor(entries, recovery, replay)
  const expected = [currentSha, ...gitPath, legacy.sourceSha]
  need(same(history.slice(0, expected.length), expected))
  return true
}
function checkedTransport(root) {
  const held = require('./reviewedOffHeldDeployment')
  const sha = held.PARENT_SHA
  need(
    git(root, ['rev-list', '--parents', '-n1', sha]).toString().trim() ===
      sha + ' ' + roster[0].sourceSha &&
      git(root, ['rev-parse', sha + '^{tree}'])
        .toString()
        .trim() === held.PARENT_TREE &&
      hash(show(root, sha, REF)) === pinnedFirst &&
      same(json(show(root, sha, ROSTER)), [roster[0]]) &&
      policy.validateCommittedReleasePolicy(root, sha).reference_sha256 ===
        pinnedFirst,
  )
  return held
}
function verifyStep(
  root,
  canonicalRoot,
  pin,
  index,
  descriptor,
  historicalAnchor,
) {
  const previous = roster[index - 1] || legacy
  checkDescriptor(descriptor, pin, previous)
  const {
    sourceSha: ANCHOR_SHA,
    tree: ANCHOR_TREE,
    priorSha: PRIOR_SHA,
    priorTree: PRIOR_TREE,
  } = pin
  const { sourceSha: BASE_SHA, reference: PREVIOUS_REFERENCE_SHA256 } = previous
  const held =
    index === 1 && replaysRecovery(root) ? checkedTransport(root) : null
  const gitParent = held ? held.PARENT_SHA : BASE_SHA
  const row = descriptor.assistant_off,
    ANCHOR_EVIDENCE_SHA256 = descriptor.accepted_anchor_evidence_sha256
  const currentBinding = policy.validateCommittedPolicyAt(root, ANCHOR_SHA)
  need(
    currentBinding.bound &&
      hash(currentBinding.referenceBytes) === PREVIOUS_REFERENCE_SHA256,
  )
  const oldDesc = json(currentBinding.referenceBytes)
  need(
    oldDesc.release_sha === BASE_SHA &&
      historicalAnchor.sourceSha === BASE_SHA &&
      same(oldDesc.dormant_historical_on, descriptor.dormant_historical_on),
  )
  for (const [rev, tree] of [
    [ANCHOR_SHA, ANCHOR_TREE],
    [PRIOR_SHA, PRIOR_TREE],
  ]) {
    need(
      git(root, ['rev-list', '--parents', '-n1', rev]).toString().trim() ===
        rev + ' ' + gitParent,
    )
    need(
      git(root, ['rev-parse', rev + '^{tree}'])
        .toString()
        .trim() === tree,
    )
    need(
      policy.validateCommittedReleasePolicy(root, rev).reference_sha256 ===
        PREVIOUS_REFERENCE_SHA256,
    )
    if (index > 0)
      need(same(json(show(root, rev, ROSTER)), roster.slice(0, index)))
  }
  need(
    same(
      git(root, ['diff', '--name-only', '--no-renames', PRIOR_SHA, ANCHOR_SHA])
        .toString()
        .trim()
        .split('\n')
        .sort(),
      ['config/granular-numeric-policy.json', FILE].sort(),
    ),
  )
  const transport = old.TRANSPORT_CHAIN
  const evidenceDir = path.join(
    canonicalRoot,
    '.codex-temp/deploy/dependency-transitions',
  )
  const physical = json(
    runtime.readRawEvidence(evidenceDir, pin.objects, 16 * 1024 * 1024),
  )
  need(
    physical.actual_anchor_evidence_sha256 === ANCHOR_EVIDENCE_SHA256 &&
      physical.parent_sha === gitParent &&
      (!held ||
        (physical.accepted_parent_sha === BASE_SHA &&
          physical.prior_failed_deploy_sha256 === held.HOLD_SHA256)) &&
      physical.source_sha === ANCHOR_SHA &&
      physical.source_tree === ANCHOR_TREE,
  )
  const dir = path.join(
      canonicalRoot,
      '.codex-temp/deploy/dependency-transitions',
    ),
    read = (d, max = 128 * 1024 * 1024) => runtime.readRawEvidence(dir, d, max),
    ev = json(read(ANCHOR_EVIDENCE_SHA256))
  need(
    ev.schema ===
      (index === 0
        ? 'actual-fourth-accepted-off-anchor-evidence-v1'
        : 'actual-accepted-off-anchor-evidence-v1') &&
      ev.status ===
        'ACTUAL_OFF_PUBLICATION_HISTORY_ONLY_NO_NEW_RELEASE_ADMISSION' &&
      ev.source_sha === ANCHOR_SHA &&
      ev.source_tree === ANCHOR_TREE &&
      ev.mode === 'OFF' &&
      ev.archive === row.archive &&
      ev.actual_run_id === row.build_run_id &&
      ev.actual_publication_id === pin.publication &&
      ev.actual_marker_equals_archive === true &&
      ev.previous_reference_sha256 === PREVIOUS_REFERENCE_SHA256 &&
      ev.dormant_historical_on_only === true &&
      ev.new_release_authorized === false &&
      exact(ev.files, [
        'archive_manifest',
        'archive_report',
        'archive_budget',
        'archive_emission',
        'archive_numeric_ledger',
        'archive_graph',
        'archive_eager_provenance',
        'archive_prepublication',
        'actual_public_marker',
        'ordinary_canonical_log',
        'ordinary_native_terminal',
        'ordinary_native_log',
        'ordinary_native_independent',
        'ordinary_ci_capture',
        'ordinary_supervisor_terminal',
        'ordinary_supervisor_log',
        'actual_independent_live',
        'actual_current_proof',
        'actual_combined_review',
        'actual_external_source_review',
      ]),
  )
  const raw = {}
  for (const [k, v] of Object.entries(ev.files)) {
    need(
      exact(v, ['sha256', 'bytes']) &&
        Number.isSafeInteger(v.bytes) &&
        v.bytes > 0 &&
        v.bytes <= 16 * 1024 * 1024,
    )
    raw[k] = read(v.sha256, v.bytes)
    need(raw[k].length === v.bytes)
  }
  for (const [k, h] of Object.entries({
    archive_manifest: row.manifest_sha256,
    archive_report: row.report_sha256,
    archive_graph: row.graph_sha256,
    archive_numeric_ledger: row.numeric_id_sha256,
    archive_prepublication: row.prepublication_sha256,
    archive_budget: row.budget_sha256,
    archive_emission: row.emission_sha256,
    actual_public_marker: descriptor.published_marker_sha256,
  }))
    need(hash(raw[k]) === h)
  const manifest = json(raw.archive_manifest),
    report = json(raw.archive_report),
    marker = json(raw.actual_public_marker),
    archivedMarkerFile = path.join(
      canonicalRoot,
      '.codex-temp/deploy/bundle-artifacts',
      row.archive,
      'client/.build-source.json',
    )
  need(
    fs.realpathSync(archivedMarkerFile) === archivedMarkerFile &&
      fs.lstatSync(archivedMarkerFile).isFile(),
  )
  const archivedMarker = fs.readFileSync(archivedMarkerFile)
  need(
    archivedMarker.equals(raw.actual_public_marker) &&
      marker.sha === ANCHOR_SHA &&
      marker.deploy === true &&
      marker.dirty === false &&
      marker.ok === true &&
      manifest.reference_eligible === true &&
      manifest.original_exit_code === 0 &&
      manifest.context.flags.EXPO_PUBLIC_AI_ASSISTANT === '<unset>' &&
      manifest.context.source_dirty === false &&
      manifest.context.layout.canonical === true,
  )
  const actual = publication.verifyAcceptedPublication({
    canonicalRoot,
    manifest,
    context: manifest.context,
    descriptor,
    row,
    report,
    archivedMarker,
    observedMarker: raw.actual_public_marker,
    requiresMachineProof: true,
  })
  need(
    actual.publicationId === ev.actual_publication_id &&
      actual.variant === 'assistant-off',
  )
  need(
    physical.actual_successful_production_terminal_sha256 ===
      ev.files.ordinary_supervisor_terminal.sha256 &&
      physical.actual_successful_production_independent_sha256 ===
        ev.files.actual_independent_live.sha256 &&
      physical.actual_successful_native_terminal_sha256 ===
        ev.files.ordinary_native_terminal.sha256,
  )
  const transitionRaw = show(root, ANCHOR_SHA, FILE),
    tr = json(transitionRaw),
    p = json(raw.actual_current_proof),
    combined = json(raw.actual_combined_review),
    external = json(raw.actual_external_source_review),
    native = json(raw.ordinary_native_independent),
    nt = json(raw.ordinary_native_terminal),
    ci = json(raw.ordinary_ci_capture),
    term = json(raw.ordinary_supervisor_terminal),
    live = json(raw.actual_independent_live)
  need(
    tr.schema ===
      (index === 0
        ? 'reviewed-numeric-dependency-transition-off-only-693161-v1'
        : held
          ? RECOVERY_SCHEMA
          : SCHEMA) &&
      tr.base_sha === BASE_SHA &&
      tr.base_tree === previous.tree &&
      tr.proof_base_sha === PRIOR_SHA &&
      tr.proof_base_tree === PRIOR_TREE &&
      tr.reference_sha256 === PREVIOUS_REFERENCE_SHA256 &&
      tr.current_proof_sha256 === ev.files.actual_current_proof.sha256 &&
      p.base_sha === BASE_SHA &&
      p.base_tree === previous.tree &&
      p.reference_sha256 === PREVIOUS_REFERENCE_SHA256 &&
      p.source_sha === PRIOR_SHA &&
      p.source_tree === PRIOR_TREE &&
      p.evidence.independent_review === ev.files.actual_combined_review.sha256,
  )
  if (held) {
    const scope = (rev) =>
      git(root, [
        'diff',
        '--name-only',
        '--no-renames',
        '-z',
        gitParent,
        rev,
        '--',
      ])
        .toString()
        .split('\0')
        .slice(0, -1)
        .sort()
    const direct = scope(PRIOR_SHA)
    need(
      same(direct, scope(ANCHOR_SHA)) &&
        p.scope_sha256 === hash(Buffer.from(JSON.stringify(direct))) &&
        p.schema === 'reviewed-off-only-recovery-current-dependency-proof-v1',
    )
  }
  const oldRecord = json(show(root, PRIOR_SHA, FILE))
  need(
    same(oldRecord, {
      ...tr,
      proof_base_sha: null,
      proof_base_tree: null,
      current_proof_sha256: null,
    }),
  )
  const body = {
    ...p,
    evidence: Object.fromEntries(
      Object.entries(p.evidence).filter(([k]) => k !== 'independent_review'),
    ),
  }
  need(
    combined.status === 'PASS_ACTUAL_CURRENT_OBSERVATION_ONLY' &&
      combined.source_sha === PRIOR_SHA &&
      combined.source_tree === PRIOR_TREE &&
      combined.binding_sha256 ===
        hash(Buffer.from(JSON.stringify(stable(body)))) &&
      combined.no_publication_claim === true &&
      combined.reviewed_by !== combined.prepared_by,
  )
  need(
    external.status === 'PASS_ACTUAL_FINAL_SOURCE_OBSERVATION_ONLY' &&
      external.prior_review_sha256 === p.evidence.independent_review &&
      external.reviewed_by === combined.reviewed_by &&
      external.prepared_by === combined.prepared_by &&
      external.final_sha === ANCHOR_SHA &&
      external.final_tree === ANCHOR_TREE &&
      external.prior_sha === PRIOR_SHA &&
      external.prior_tree === PRIOR_TREE &&
      external.final_transition_sha256 === hash(transitionRaw) &&
      external.current_proof_sha256 === tr.current_proof_sha256 &&
      external.remote_main === gitParent &&
      external.no_publication_claim === true,
  )
  const w = p.fresh_window,
    times = [
      w.observed_start_at,
      w.observed_end_at,
      combined.reviewed_at,
      external.observed_at,
      native.observed_at,
      term.actual_started_at,
      term.actual_finished_at,
      live.observed_at,
    ].map(date)
  need(
    times.every((t, i) => !i || t >= times[i - 1]) &&
      date(w.reviewed_at) === times[2] &&
      times[4] < date(w.expires_at) &&
      date(w.expires_at) - times[2] === 3600000,
  )
  need(
    native.status === 'GO_ACTUAL_NATIVE_PUSH_READBACK_ONLY' &&
      native.source === ANCHOR_SHA &&
      native.tree === ANCHOR_TREE &&
      native.native_push_succeeded === true &&
      native.actual_native_terminal_sha256 ===
        ev.files.ordinary_native_terminal.sha256 &&
      native.actual_native_log_sha256 === ev.files.ordinary_native_log.sha256 &&
      nt.status === 'PASS_ACTUAL_NON_FORCE_PUSH_AND_MANDATORY_RECEIPT' &&
      nt.candidate === ANCHOR_SHA &&
      nt.tree === ANCHOR_TREE &&
      nt.actual_final_external_receipt_sha256 ===
        ev.files.actual_external_source_review.sha256 &&
      nt.current_proof_sha256 === tr.current_proof_sha256 &&
      nt.receipt.sha === ANCHOR_SHA &&
      nt.receipt.tree === ANCHOR_TREE &&
      nt.results['ordinary-native-push'].exit_code === 0,
  )
  need(
    ci.status === 'completed' &&
      ci.conclusion === 'success' &&
      ci.headSha === ANCHOR_SHA &&
      ci.jobs.length === 11 &&
      same(
        ci.jobs
          .filter((x) => x.conclusion === 'success')
          .map((x) => x.name)
          .sort(),
        [
          'agent-tooling',
          'commit-identities',
          'dependency-audit',
          'lint',
          'quality-summary',
          'runtime-config-diagnostics',
          'smoke-critical',
        ],
      ) &&
      ci.jobs.filter((x) => x.conclusion === 'skipped').length === 4,
  )
  need(
    term.source_sha === ANCHOR_SHA &&
      term.source_tree === ANCHOR_TREE &&
      term.mode === 'OFF' &&
      term.ordinary_deploy_exit_code === 0 &&
      term.error === null &&
      term.actual_log_sha256 === ev.files.ordinary_supervisor_log.sha256 &&
      live.status === 'GO_ACTUAL_PRODUCTION_OFF_LIVE' &&
      live.source === ANCHOR_SHA &&
      live.tree === ANCHOR_TREE &&
      live.actual_assistant_variant === 'assistant-off' &&
      live.actual_production_terminal_sha256 ===
        ev.files.ordinary_supervisor_terminal.sha256 &&
      live.actual_public_checks.marker.sha256 ===
        descriptor.published_marker_sha256 &&
      live.actual_archive_manifest_sha256 === row.manifest_sha256 &&
      live.publication_claim === true &&
      live.actual_public_checks.health.http === 200 &&
      live.actual_public_checks.home.http === 200 &&
      live.actual_public_checks.api.http === 200 &&
      same(live.actual_publication, manifest.stable_numeric_publication),
  )
  const absent = (value, sha) =>
    exact(value, [
      'sha',
      'receipt_exists',
      'receipt_lexists',
      'release_exists',
      'release_lexists',
    ]) &&
    value.sha === sha &&
    value.receipt_exists === false &&
    value.receipt_lexists === false &&
    value.release_exists === false &&
    value.release_lexists === false
  const previousDescriptor = oldDesc
  const observations = [
    p.evidence.registry_before,
    p.evidence.registry_after,
  ].map((digest) => json(read(digest)))
  need(
    date(observations[0].observed_at) < date(observations[1].observed_at) &&
      same(observations[0].accepted_release, observations[1].accepted_release),
  )
  for (const registry of observations) {
    need(
      registry.schema ===
        (index === 0
          ? 'reviewed-off-only-693161-current-registry-v1'
          : held
            ? 'reviewed-off-only-recovery-current-registry-v1'
            : 'reviewed-off-only-chain-current-registry-v1') &&
        registry.current_sha === BASE_SHA &&
        registry.client_marker_sha256 ===
          previousDescriptor.published_marker_sha256 &&
        registry.accepted_release.sha === BASE_SHA &&
        (index === 0 ||
          registry.accepted_release.publication === previous.publication) &&
        registry.accepted_release.state === 'finalized' &&
        registry.accepted_release.mode === 'code' &&
        registry.accepted_release.receipt_exists === true &&
        registry.accepted_release.release_exists === true &&
        absent(registry.candidate_absent, PRIOR_SHA) &&
        (!held ||
          (absent(registry.unpublished_absent, held.PARENT_SHA) &&
            absent(registry.unpublished_prior_absent, held.PRIOR_SHA))) &&
        absent(registry.transport_parent_absent, transport[0]) &&
        absent(registry.transport_ancestor_absent, transport[1]) &&
        absent(registry.transport_earlier_ancestor_absent, transport[2]) &&
        date(registry.observed_at) >= date(w.observed_start_at) &&
        date(registry.observed_at) <= date(w.observed_end_at),
    )
  }
  need(
    native.actual_owner_link_verified === true &&
      native.actual_remote_after['refs/heads/main'] === ANCHOR_SHA &&
      same(native.actual_native_receipt, nt.receipt) &&
      same(nt.receipt.bases, [gitParent]) &&
      same(nt.receipt.advertised, [gitParent]) &&
      nt.receipt.selected > 0 &&
      nt.receipt.execution.suites === nt.receipt.selected &&
      nt.receipt.execution.passed > 0 &&
      nt.receipt.execution.pending === 0 &&
      nt.receipt.execution.todo === 0,
  )
  need(
    live.actual_canonical_full_log_sha256 ===
      ev.files.ordinary_canonical_log.sha256 &&
      live.actual_production_log_sha256 ===
        ev.files.ordinary_supervisor_log.sha256 &&
      live.actual_remote['refs/heads/main'] === ANCHOR_SHA &&
      live.actual_public_marker.sha === ANCHOR_SHA &&
      live.actual_public_marker.ok === true,
  )

  need(
    hash(raw.ordinary_canonical_log) ===
      live.actual_canonical_full_log_sha256 &&
      live.reviewed_by !== combined.prepared_by,
  )
  need(
    native.reviewed_by &&
      live.reviewed_by &&
      native.reviewed_by !== combined.prepared_by &&
      native.release_authorized === false &&
      term.actual_finished_at &&
      times[5] < date(w.expires_at),
  )
  const facts = Object.freeze({
    sourceSha: ANCHOR_SHA,
    sourceTree: ANCHOR_TREE,
    previousSha: BASE_SHA,
    gitParentSha: gitParent,
    historyOnly: true,
    historicalAnchor,
  })
  verified.set(facts, Buffer.from(raw.actual_public_marker))
  return facts
}
function observedMarkerForAcceptedAnchor(facts) {
  need(verified.has(facts))
  return Buffer.from(verified.get(facts))
}
function verifyHistory({
  root,
  canonicalRoot,
  currentSha,
  descriptor,
  recovery = false,
}) {
  need(same(json(show(root, currentSha, ROSTER)), roster))
  need(
    currentVerifier(root, currentSha).SCHEMA ===
      (recovery ? RECOVERY_SCHEMA : SCHEMA),
  )
  checkPolicyPrefix(
    policy.policyHistory(root, currentSha),
    currentSha,
    roster,
    recovery,
    replaysRecovery(root),
  )
  return readArchives(root, canonicalRoot, descriptor)
}
// This read-only diagnostic never returns a brand or admits a candidate.
function checkPublicationArchives(root, canonicalRoot, descriptor) {
  const historical = readArchives(root, canonicalRoot, descriptor)
  return (
    hash(observedMarkerForAcceptedAnchor(historical)) ===
    descriptor.published_marker_sha256
  )
}
function readArchives(root, canonicalRoot, descriptor) {
  const descriptors = roster.map((p, i) =>
    i === roster.length - 1
      ? descriptor
      : json(show(root, roster[i + 1].sourceSha, REF)),
  )
  checkLinks(roster, descriptors)
  const legacyDescriptor = json(show(root, roster[0].sourceSha, REF))
  const prior = old.verifyAcceptedOffAnchor693161({
    root,
    canonicalRoot,
    history: old.TRANSPORT_CHAIN,
    previousSha: old.BASE_SHA,
    currentSha: legacy.sourceSha,
    currentBinding: policy.validateCommittedPolicyAt(root, legacy.sourceSha),
    descriptor: legacyDescriptor,
  })
  let acceptedAnchor = prior
  for (const [i, pin] of roster.entries())
    acceptedAnchor = verifyStep(
      root,
      canonicalRoot,
      pin,
      i,
      descriptors[i],
      acceptedAnchor,
    )
  return acceptedAnchor
}
function steps(root, revision, binding, facts) {
  const current = currentVerifier(root, revision)
  const recovery = current.SCHEMA === RECOVERY_SCHEMA
  const parents = current.assertVerifiedUnpublishedTransportParents(facts)
  const held = recovery ? checkedTransport(root) : null
  need(
    same(
      parents,
      held
        ? [{ sourceSha: held.PARENT_SHA, sourceTree: held.PARENT_TREE }]
        : [],
    ),
  )
  need(
    facts.sourceSha === revision &&
      facts.baseSha === tip.sourceSha &&
      facts.baseTree === tip.tree,
  )
  return linkedSteps(root, revision, binding, facts.acceptedAnchor, held)
}

// Archive replay needs historical markers only. This path cannot issue a
// current context. Only an ordinary direct child may use it before admission.
function archiveSteps(root, canonicalRoot, revision, binding) {
  const accepted = verifyHistory({
    root,
    canonicalRoot,
    currentSha: revision,
    descriptor: json(binding.referenceBytes),
  })
  return linkedSteps(root, revision, binding, accepted, null)
}

function linkedSteps(root, revision, binding, accepted, held) {
  need(
    hash(binding.referenceBytes) === tip.reference &&
      git(root, ['rev-list', '--parents', '-n1', revision])
        .toString()
        .trim() ===
        revision + ' ' + (held ? held.PARENT_SHA : tip.sourceSha),
  )
  const gitPath = held ? [held.PARENT_SHA] : []
  const links = []
  for (const pin of [...roster].reverse()) {
    const descriptor = json(binding.referenceBytes)
    need(
      accepted.sourceSha === pin.sourceSha &&
        hash(observedMarkerForAcceptedAnchor(accepted)) ===
          descriptor.published_marker_sha256,
    )
    gitPath.push(pin.sourceSha)
    if (accepted.gitParentSha !== accepted.previousSha)
      gitPath.push(accepted.gitParentSha)
    links.push({ descriptor, accepted })
    binding = policy.validateCommittedPolicyAt(root, pin.sourceSha)
    need(hash(binding.referenceBytes) === descriptor.previous_reference_sha256)
    accepted = accepted.historicalAnchor
  }
  need(
    accepted.sourceSha === legacy.sourceSha &&
      hash(old.observedMarkerForAcceptedAnchor(accepted)) ===
        json(binding.referenceBytes).published_marker_sha256,
  )
  need(same(gitPath, gitPathFor(roster, Boolean(held), replaysRecovery(root))))
  return { links, gitPath, third: accepted, binding }
}
// The first normal commit stopped in lint after Git wrote the index tree.
// Historical objects only. Never count them as a commit or publication.
function checkHeldRows(rows, ids, actualMap) {
  need(
    rows.length === ids.length &&
      same(
        rows.map((r) => r.oid),
        ids,
      ),
  )
  need(new Set(ids).size === ids.length)
  for (const { oid, type, path, metadata, sha256 } of rows) {
    need(hex(oid, 40) && ['tree', 'blob'].includes(type))
    need(path === oid.slice(0, 2) + '/' + oid.slice(2))
    need(same(actualMap.get(path), { path, metadata, sha256 }))
  }
}

function heldAfterFirst(pin, baseline, read, reachable, actualMap, context) {
  // Replay both local stops once, after its published parent and before
  // calculating the next publication's *new* objects. Never add a release link.
  if (pin === roster[1]) {
    return require('./reviewedOffNativeHold').verifyLocalStops({
      pin, baseline, read, reachable, actualMap, roster, ...context,
    })
  }
  if (pin.sourceSha !== roster[0].sourceSha) return []
  need(pin.reference === pinnedFirst)
  const h = json(
    read('21cd577fbd0ac506d2618a17346c9541b0b042bd9651e26fd510b3d9e441309b'),
  )
  need(h.schema === 'reviewed-off-only-chain-held-prior-physical-v1')
  need(h.source_sha === pin.sourceSha && h.source_tree === pin.tree)
  need(
    h.status === 'HOLD_ACTUAL_NORMAL_CODEX_204_PRIOR_LOCAL_COMMIT' &&
      h.actual_local_commit_sha === null,
  )
  need(
    h.release_authorized === false &&
      h.current_admission === false &&
      h.no_publication_claim === true,
  )
  need(
    h.all_added_ids_reachable_from_staged_tree &&
      h.strict_final_bracket &&
      same(h.unexplained_added_ids, []),
  )
  need(
    h.hook_exit_code === 1 &&
      h.failed_rule === 'no-unsafe-finally' &&
      h.paths.length === 72,
  )
  need(hash(Buffer.from(JSON.stringify(h.paths))) === h.scope_sha256)
  const terminal = json(read(h.terminal_sha256))
  need(
    terminal.staged_tree === h.staged_tree &&
      terminal.source === pin.sourceSha &&
      terminal.status === h.status,
  )
  need(
    terminal.actual_local_commit_sha === null &&
      terminal.release_authorized === false,
  )
  need(
    read(h.hook_log_sha256).includes(h.failed_rule) &&
      read(h.patch_sha256).length > 0,
  )
  need(baseline.actual_object_ids_sha256 === h.baseline_object_ids_sha256)
  need(baseline.actual_object_layout_sha256 === h.baseline_object_layout_sha256)
  need(
    baseline.actual_object_count === h.baseline_object_count &&
      baseline.actual_physical_rows === h.prior_physical_rows,
  )
  const ids = reachable(h.staged_tree)
  need(ids.length === 57 && same(ids, h.actual_added_ids))
  need(h.actual_object_count === h.baseline_object_count + ids.length)
  need(h.actual_physical_rows === h.prior_physical_rows + ids.length)
  checkHeldRows(h.rows, ids, actualMap)
  return ids
}

module.exports = {
  archiveSteps,
  checkHeldRows,
  heldAfterFirst,
  SCHEMA,
  RECOVERY_SCHEMA,
  currentVerifier,
  replaysRecovery,
  checkPolicyPrefix,
  checkLinks,
  checkPublicationArchives,
  roster,
  hasReference,
  verifyHistory,
  steps,
  observedMarkerForAcceptedAnchor,
  ANCHOR_SHA: tip.sourceSha,
  ANCHOR_TREE: tip.tree,
  BASE_SHA: (roster.at(-2) || legacy).sourceSha,
  REFERENCE_SHA256: tip.reference,
  publication: tip.publication,
}
