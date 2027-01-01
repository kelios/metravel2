'use strict'

const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { execFileSync } = require('node:child_process')
const { readReport, roundedByteLimit } = require('./bundleBudgetReport')
const { shapeContext, CONTEXT_FILE, browserInputFingerprint } = require('./productionBundleEvidence')

const POLICY_PATH = 'config/bundle-growth-policy.json'
const METRICS = ['total.raw', 'total.gzip', 'all.raw', 'all.gzip', 'all.files']
const MAINTENANCE = Object.freeze({ 'total.raw': 131072, 'total.gzip': 32768, 'all.raw': 131072, 'all.gzip': 32768, 'all.files': 4 })
const GRANT_CAP = Object.freeze({ 'total.raw': 262144, 'total.gzip': 65536, 'all.raw': 262144, 'all.gzip': 65536, 'all.files': 8 })
const MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000
const hash = (value) => crypto.createHash('sha256').update(value).digest('hex')
const hex = (value, n = 64) => typeof value === 'string' && new RegExp(`^[a-f0-9]{${n}}$`).test(value)
const record = (value) => !!value && typeof value === 'object' && !Array.isArray(value)
const nonnegative = (value) => Number.isSafeInteger(value) && value >= 0
const invalid = (message) => { throw new Error(`Bundle growth policy: ${message}`) }
const stable = (value) => Array.isArray(value) ? value.map(stable) : record(value)
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value
const fingerprint = (value) => hash(JSON.stringify(stable(value)))
function assertPolicyBoundary({ budget, standardPath, budgetPath, runId, canonicalLayout, contextPresent, policyPresent, localHardCheck }) {
  // A real canonical wrapper cannot choose a fixture config, nor erase both
  // the policy pointer and descriptor. Other checkout fixture reports may use
  // synthetic run IDs to test report/archive contracts without publishing.
  const canonicalRun = canonicalLayout || contextPresent || (Boolean(runId) && budgetPath === standardPath)
  if (canonicalRun && budgetPath !== standardPath) invalid('canonical build selected alternate budget config')
  if ((canonicalRun || (budgetPath === standardPath && policyPresent)) && budget.growthPolicy !== POLICY_PATH) invalid('reviewed growth policy reference is missing')
  if (canonicalRun && localHardCheck) invalid('canonical build cannot use local hard-only diagnostics')
}
function measurementFingerprint(budget) {
  const projection = { ...budget }
  delete projection.description
  delete projection.growthPolicy
  // Only superseded aggregate caps are excluded from measurement identity.
  const total = { ...projection.total }, all = { ...projection.all }
  delete total.maxRawKB
  delete total.maxGzipKB
  delete all.maxRawKB
  delete all.maxFiles
  projection.total = total
  projection.all = all
  return fingerprint(projection)
}
const extractMetrics = (sizes) => Object.fromEntries(METRICS.map(key => {
  const [group, metric] = key.split('.')
  return [key, sizes?.[group]?.[metric]]
}))
function validateVector(value, label) {
  if (!record(value) || Object.keys(value).length !== METRICS.length
      || METRICS.some(key => !nonnegative(value[key]))) invalid(`invalid ${label}`)
  return value
}
function validateMeasurement(report) {
  if (report?.measurement_status !== 'complete' || report?.dirty !== false || !hex(report?.sha, 40)
      || !hex(report?.build_run_id, 32) || !hex(report?.toolchain?.fingerprint) || !hex(report?.config?.fingerprint)
      || report?.errors?.length || report.measurements?.eager?.status !== 'complete') invalid('incomplete or dirty reference report')
  const m = report.measurements
  validateVector(extractMetrics(m), 'report metrics')
  if (Object.keys(m.files).length !== m.all.files) invalid('report file count mismatch')
  for (const key of ['raw', 'gzip', 'brotli']) {
    if (m.total[key] + m.deferred[key] !== m.all[key] || Object.values(m.files).reduce((sum, item) => sum + item[key], 0) !== m.all[key]) invalid(`report ${key} total mismatch`)
  }
  return extractMetrics(m)
}
function reportVariant(report) {
  const variant = report.measurements?.eager?.route_variants?.['assistant.html']
  if (variant?.chunk !== 'AssistantScreen' || typeof variant.emitted !== 'boolean'
      || !Array.isArray(variant.documents) || !variant.documents.length
      || !variant.documents.every(document => document.rendered === variant.emitted && document.initial_script === variant.emitted)) invalid('unverified assistant variant')
  return variant.emitted ? 'assistant-on' : 'assistant-off'
}
const LEGACY_BRIDGE_KIND = 'canonical-assistant-probe-legacy-aggregate-bridge'
const SUPERSEDED_ROWS = Object.freeze({
  'TOTAL (raw)': 'total.raw', 'TOTAL (gzip)': 'total.gzip',
  'ALL (raw)': 'all.raw', 'ALL (files)': 'all.files',
})
function validateLegacyAggregateBridge(report, variant, oldBudget) {
  const values = validateMeasurement(report)
  if (variant !== 'assistant-on' || reportVariant(report) !== variant || report.verdict !== 'fail'
      || report.growth !== undefined || !Array.isArray(report.breaches) || report.breaches.length === 0) invalid('legacy bridge requires only a failed old-policy assistant-on report')
  if (oldBudget && Object.hasOwn(oldBudget,'growthPolicy')) invalid('legacy bridge requires the old aggregate policy')
  const seen = new Set()
  for (const breach of report.breaches) {
    const metric = Object.hasOwn(SUPERSEDED_ROWS,breach.label) ? SUPERSEDED_ROWS[breach.label] : null
    if (!metric || seen.has(metric) || breach.actual !== values[metric] || !nonnegative(breach.limit)
        || breach.actual <= breach.limit || breach.unit !== (metric === 'all.files' ? 'count' : 'bytes')) invalid('legacy bridge contains a non-superseded, invalid or hard budget breach')
    if (oldBudget) {
      const [group, field] = metric.split('.')
      const configured = oldBudget[group]?.[field === 'files' ? 'maxFiles' : field === 'raw' ? 'maxRawKB' : 'maxGzipKB']
      const assistantExtra = Object.entries(oldBudget.eager?.routeVariants ?? {}).filter(([route]) => route.endsWith('assistant.html')).reduce((sum,[,row]) => sum + (row.maxExtraFiles ?? 0),0)
      const historicalLimit = field === 'files' ? configured + assistantExtra
        : roundedByteLimit(Math.round(configured * (1 + (oldBudget.tolerancePct ?? 0)/100) * 10)/10)
      if (!Number.isFinite(configured) || historicalLimit !== breach.limit) invalid('legacy bridge limit does not match historical configuration')
    }
    seen.add(metric)
  }
  return report.breaches
}
function validateReceipt(receipt, report, variant, measurement, now) {
  if (!record(receipt) || receipt.source_sha !== report.sha || receipt.run_id !== report.build_run_id
      || receipt.report_toolchain !== report.toolchain.fingerprint || receipt.config_sha256 !== report.config.fingerprint
      || receipt.measurement_fingerprint !== measurement || receipt.variant !== variant
      || reportVariant(report) !== variant || !hex(receipt.manifest_sha256) || !hex(receipt.report_sha256)
      || !hex(receipt.compiled_env_fingerprint) || !hex(receipt.context_toolchain) || !hex(receipt.expo_config_fingerprint)
      || !hex(receipt.source_marker_sha256) || (variant === 'assistant-off' && (!hex(receipt.live_marker_sha256) || !hex(receipt.published_report_sha256) || !hex(receipt.published_context_sha256) || !hex(receipt.published_run_id,32))) || !receipt.reviewed_by?.trim()
      || !(variant === 'assistant-off' ? receipt.kind === 'verified-production'
        : ['canonical-assistant-probe', LEGACY_BRIDGE_KIND].includes(receipt.kind))) invalid('reference provenance mismatch')
  const stamp = Date.parse(report.generated_at)
  if (!Number.isFinite(stamp) || stamp > now || now - stamp > MAX_AGE_MS || receipt.generated_at !== report.generated_at) invalid('reference expired or future-dated')
  if (receipt.kind === LEGACY_BRIDGE_KIND) {
    if (variant !== 'assistant-on' || receipt.reference_original_exit_code !== 1 || !receipt.bridge_reason?.trim()
        || fingerprint(receipt.legacy_aggregate_breaches) !== fingerprint(validateLegacyAggregateBridge(report,variant))) invalid('invalid reviewed legacy bridge receipt')
  } else if (report.verdict !== 'pass' || report.breaches.length !== 0 || report.warnings?.length) invalid('reference did not pass its release guard')
  return validateMeasurement(report)
}
function validatePolicy(policy) {
  if (!record(policy) || policy.schema_version !== 1 || typeof policy.epoch !== 'string'
      || !/^\d{4}-\d{2}-\d{2}$/.test(policy.epoch) || !Number.isFinite(Date.parse(policy.epoch)) || !record(policy.anchors) || !Array.isArray(policy.grants)) invalid('invalid policy schema')
  if (policy.context_transitions !== undefined && !Array.isArray(policy.context_transitions)) invalid('invalid policy schema')
  if (Object.keys(policy.anchors).some(key => !['assistant-off', 'assistant-on'].includes(key))) invalid('unknown anchor variant')
  if (!policy.anchors['assistant-off']) invalid('no enrolled ordinary production reference')
  for (const [variant, anchor] of Object.entries(policy.anchors)) {
    if (!record(anchor) || anchor.variant !== variant || anchor.epoch !== policy.epoch
        || Date.parse(anchor.generated_at) < Date.parse(policy.epoch)
        || Date.parse(anchor.generated_at) >= Date.parse(policy.epoch) + MAX_AGE_MS) invalid('anchor epoch mismatch')
    if (anchor.previous_envelope !== undefined) validateVector(anchor.previous_envelope, 'carried previous envelope')
    if (anchor.standing_receipt_sha256 !== undefined && (!hex(anchor.standing_receipt_sha256)||anchor.previous_envelope===undefined)) invalid('invalid carried standing envelope')
  }
  const on = policy.anchors['assistant-on'], off = policy.anchors['assistant-off']
  if (on?.kind === LEGACY_BRIDGE_KIND && ['source_sha','config_sha256','measurement_fingerprint','report_toolchain','context_toolchain'].some(key => on[key] !== off[key])) invalid('legacy bridge must use the same enrolled off source/config/toolchain')
  if (fingerprint(policy.maintenance) !== fingerprint(MAINTENANCE) || fingerprint(policy.grant_cap) !== fingerprint(GRANT_CAP)) invalid('unreviewed reserve change')
  return policy
}
// Reviewed context transitions (#5300). A change of patches, yarn.lock, the
// public Expo config or the compiled environment alters the build context, but
// not the anchor: the envelope stays the anchor's measured baseline plus the
// epoch reserve and grants, so a transition never returns consumed reserve.
// The report toolchain also hashes yarn.lock, so a lockfile update is
// transferable too, but only while the measuring Node/zlib/Brotli are exactly
// the anchor's: compressed bytes of another compressor are not comparable with
// the enrolled baseline and need a reviewed renewal of the anchor.
const CONTEXT_FIELDS = Object.freeze(['report_toolchain', 'context_toolchain', 'compiled_env_fingerprint', 'expo_config_fingerprint'])
const COMPRESSOR = Object.freeze(['node', 'zlib', 'brotli'])
const VARIANTS = Object.freeze(['assistant-off', 'assistant-on'])
const safeInputPath = (value) => typeof value === 'string' && value.length > 0 && value.length <= 256 && !path.isAbsolute(value)
  && !value.includes('\\') && value.split('/').every(part => part && part !== '.' && part !== '..')
// Tracked files that can change each fingerprint; a receipt may not cite anything else.
const TRACKED_INPUTS = Object.freeze({
  report_toolchain: (file) => file === 'yarn.lock',
  context_toolchain: (file) => MUST_NAME(file) || file === 'package.json' || /^scripts\/[\w./-]+\.js$/.test(file),
  expo_config_fingerprint: (file) => file === 'app.json' || file === 'app.config.js',
})
// Lockfile and patch changes may not ride along unnamed.
const MUST_NAME = (file) => file === 'yarn.lock' || /^patches\/[^/]+\.patch$/.test(file)
// Blob comparison, not `git diff`: rename detection would hide the removed patch.
function changedMustName(root, from, to) {
  const blobs = (revision) => new Map(execFileSync('git', ['ls-tree', '-rz', revision, '--', 'yarn.lock', 'patches'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    .split('\0').filter(Boolean).map(row => { const [meta, file] = row.split('\t'); return [file, meta.split(' ')[2]] }))
  const before = blobs(from), after = blobs(to)
  return [...new Set([...before.keys(), ...after.keys()])].filter(file => MUST_NAME(file) && before.get(file) !== after.get(file)).sort()
}
function namedInputs(policy, variant) {
  return new Set((policy.context_transitions ?? []).filter(item => item.variants.includes(variant)).flatMap(item => item.inputs.map(input => input.path)))
}
const ENV_NAME = /^[A-Z][A-Z0-9_]{0,63}$/
function validateTransition(transition, anchor, isAncestor, proof, now, reviewedEnv = () => false) {
  if (!record(transition) || !Number.isSafeInteger(transition.task) || transition.task <= 0
      || !CONTEXT_FIELDS.includes(transition.field)
      || !hex(transition.from) || !hex(transition.to) || transition.from === transition.to
      || !hex(transition.base_sha, 40) || !isAncestor(transition.base_sha) || !isAncestor(anchor.source_sha, transition.base_sha)
      || !transition.owner?.trim() || !transition.reviewed_by?.trim() || transition.owner === transition.reviewed_by || !transition.reason?.trim()
      || !Number.isFinite(Date.parse(transition.reviewed_at)) || Date.parse(transition.reviewed_at) > now
      || Date.parse(transition.reviewed_at) < Date.parse(anchor.generated_at)
      || !Array.isArray(transition.inputs) || !transition.inputs.length) invalid('invalid reviewed context transition')
  const names = new Set()
  for (const input of transition.inputs) {
    if (!record(input) || names.has(input.path ?? input.env)) invalid('invalid reviewed context transition')
    names.add(input.path ?? input.env)
    if (transition.field === 'compiled_env_fingerprint') {
      // Environment values are private: only the reviewed variable names are recorded.
      if (Object.keys(input).length !== 1 || typeof input.env !== 'string' || !ENV_NAME.test(input.env)) invalid('invalid reviewed context transition')
      continue
    }
    if (transition.field === 'expo_config_fingerprint' && Object.hasOwn(input, 'env')) {
      // app.config.js reads build variables: such a change has no tracked file, so it is
      // accepted only next to the reviewed environment transition of the same task naming the variable.
      if (Object.keys(input).length !== 1 || typeof input.env !== 'string' || !ENV_NAME.test(input.env) || !reviewedEnv(input.env)) invalid('invalid reviewed context transition')
      continue
    }
    if (Object.keys(input).length !== 2 || !safeInputPath(input.path) || !TRACKED_INPUTS[transition.field](input.path)
        || !(input.before_sha256 === null || hex(input.before_sha256))) invalid('invalid reviewed context transition')
    // The receipt names the tracked file as it was before the reviewed change.
    if (!proof || !Object.hasOwn(proof, input.path) || proof[input.path] !== input.before_sha256) invalid('context transition evidence mismatch')
  }
}
function resolveContext({ policy, variant, anchor, isAncestor, transitionProof = () => null, now = Date.now() }) {
  const effective = Object.fromEntries(CONTEXT_FIELDS.map(field => [field, anchor[field]]))
  const reviewed = Object.fromEntries(CONTEXT_FIELDS.map(field => [field, new Set([anchor[field]])]))
  const ids = new Set()
  for (const transition of policy.context_transitions ?? []) {
    const id = `${transition?.field}:${transition?.task}:${transition?.from}:${[...(Array.isArray(transition?.variants) ? transition.variants : [])].sort().join(',')}`
    if (ids.has(id)) invalid('duplicate context transition')
    ids.add(id)
    // Shape of the variant list is checked for every receipt, including the ones of the other variant.
    if (!record(transition) || !Array.isArray(transition.variants) || !transition.variants.length
        || new Set(transition.variants).size !== transition.variants.length
        || transition.variants.some(item => !VARIANTS.includes(item))) invalid('invalid reviewed context transition')
    if (transition.variants.some(item => !policy.anchors[item])) invalid('context transition without enrolled variant')
    if (!transition.variants.includes(variant)) continue
    validateTransition(transition, anchor, isAncestor, transitionProof(transition), now, env => policy.context_transitions.some(item => record(item)
      && item.field === 'compiled_env_fingerprint' && item.task === transition.task && item.base_sha === transition.base_sha
      && Array.isArray(item.variants) && item.variants.includes(variant) && Array.isArray(item.inputs) && item.inputs.some(named => named?.env === env)))
    if (transition.from !== effective[transition.field]) invalid('context transition does not continue the reviewed chain')
    effective[transition.field] = transition.to
    reviewed[transition.field].add(transition.to)
  }
  return { effective, reviewed }
}
function validateGrant(grant, variant, anchor, isAncestor, proof, now, reviewed, versions) {
  if (!record(grant) || grant.variant !== variant || !Number.isSafeInteger(grant.task) || grant.task <= 0
      || !grant.owner?.trim() || !grant.reviewed_by?.trim() || grant.owner === grant.reviewed_by || !grant.reason?.trim()
      || !Number.isFinite(Date.parse(grant.reviewed_at)) || Date.parse(grant.reviewed_at) > now
      || !hex(grant.source_sha, 40) || !isAncestor(grant.source_sha)
      || grant.measurement_fingerprint !== anchor.measurement_fingerprint
      || !reviewed.context_toolchain.has(grant.context_toolchain) || !reviewed.compiled_env_fingerprint.has(grant.compiled_env_fingerprint)
      || !hex(grant.before_manifest_sha256) || !hex(grant.after_manifest_sha256)
      || !hex(grant.before_report_sha256) || !hex(grant.after_report_sha256) || grant.before_report_sha256 === grant.after_report_sha256
      || !hex(grant.runtime_evidence_sha256) || !record(grant.runtime) || grant.runtime.passed !== true
      || !Array.isArray(grant.runtime.routes) || !grant.runtime.routes.length || grant.runtime.routes.some(route => typeof route !== 'string' || !route.startsWith('/'))
      || !grant.runtime.scenario?.trim() || !grant.runtime.profile?.trim() || grant.runtime.variant !== variant
      || !Array.isArray(grant.runtime.hard_checks) || !grant.runtime.hard_checks.length
      || grant.runtime.hard_checks.some(check => !check.label?.trim() || !Number.isFinite(check.actual) ||
        !Number.isFinite(check.limit) || check.actual < 0 || check.limit < 0 || check.actual > check.limit)
      || !record(grant.runtime.before) || !record(grant.runtime.after)
      || ['before', 'after'].some(phase => ['initial_bytes', 'interaction_bytes', 'asset_bytes', 'requests'].some(key => !nonnegative(grant.runtime[phase][key])))) invalid('invalid reviewed feature grant')
  // One toolchain for both sides: a grant pays for the feature, not for a dependency update or another compressor.
  if (proof && (proof.before?.toolchain?.fingerprint !== proof.after?.toolchain?.fingerprint
      || [proof.before, proof.after].some(report => COMPRESSOR.some(key => report?.toolchain?.versions?.[key] !== versions?.[key])))) invalid('feature grant evidence mixes toolchains')
  const before = validateVector(grant.before, 'grant before'), after = validateVector(grant.after, 'grant after')
  if (!proof || proof.beforeDigest !== grant.before_report_sha256 || proof.afterDigest !== grant.after_report_sha256
      || proof.runtimeDigest !== grant.runtime_evidence_sha256 || fingerprint(proof.runtime) !== fingerprint(grant.runtime)
      || Date.parse(grant.reviewed_at) < Date.parse(proof.after?.generated_at)
      || grant.runtime.before_sha !== proof.before?.sha || grant.runtime.after_sha !== proof.after?.sha
      || grant.source_sha !== proof.after?.sha || !isAncestor(proof.before?.sha, proof.after?.sha)
      || proof.beforeMeasurement !== anchor.measurement_fingerprint || proof.afterMeasurement !== anchor.measurement_fingerprint
      || reportVariant(proof.before) !== variant || reportVariant(proof.after) !== variant
      || !reviewed.report_toolchain.has(proof.before.toolchain.fingerprint) || !reviewed.report_toolchain.has(proof.after.toolchain.fingerprint)
      || proof.before.verdict !== 'pass' || !['pass','fail'].includes(proof.after.verdict)
      || proof.after.breaches.some(breach => !breach.label.startsWith('GROWTH '))
      || fingerprint(validateMeasurement(proof.before)) !== fingerprint(before)
      || fingerprint(validateMeasurement(proof.after)) !== fingerprint(after)) invalid('feature grant evidence mismatch')
  const allocation = validateVector(grant.allocation, 'grant allocation')
  for (const key of METRICS) if (allocation[key] > Math.max(0, after[key] - before[key])) invalid(`grant exceeds measured ${key} delta`)
  if (!METRICS.some(key => allocation[key] > 0)) invalid('empty grant')
  return allocation
}
function evaluateGrowth({ policy, variant, reference, current, identity, isAncestor, grantProof = () => null, transitionProof = () => null, changedInputs = () => [], budgetMigration = null, standingProof = () => false, now = Date.now() }) {
  validatePolicy(policy)
  const anchor = policy.anchors[variant]
  if (!anchor || !reference) invalid(`missing enrolled ${variant} reference`)
  if (budgetMigration && measurementFingerprint(budgetMigration.newBudget) !== identity.measurement_fingerprint) invalid('migration candidate measurement fingerprint mismatch')
  const measurement = budgetMigration ? measurementFingerprint(budgetMigration.oldBudget) : identity.measurement_fingerprint
  const baseline = validateReceipt(anchor, reference, variant, measurement, now)
  if (!isAncestor(anchor.source_sha)) invalid('candidate ancestry differs from the enrolled reference')
  // Checked before any receipt: no transition can carry the baseline to another compressor.
  if (identity.report_toolchain !== anchor.report_toolchain && !COMPRESSOR.every(key => typeof identity.compressor?.[key] === 'string'
      && identity.compressor[key] === reference.toolchain?.versions?.[key])) invalid('candidate compressor (Node/zlib/Brotli) differs from the enrolled reference; a reviewed anchor renewal is required')
  const { effective, reviewed } = resolveContext({ policy, variant, anchor, isAncestor, transitionProof, now })
  const changed = CONTEXT_FIELDS.filter(field => identity[field] !== effective[field])
  if (changed.length) invalid(`candidate context differs from the enrolled reference (${changed.join(', ')}); a reviewed context transition is required, see docs/WORKFLOW_OPERATIONS.md`)
  const named = namedInputs(policy, variant)
  const unnamed = changedInputs(anchor.source_sha).filter(file => !named.has(file))
  if (unnamed.length) invalid(`changed since the enrolled reference but not named by a reviewed context transition: ${unnamed.join(', ')}`)
  validateVector(current, 'candidate metrics')
  const standingCarry=anchor.standing_receipt_sha256!==undefined
  if(standingCarry && !standingProof(anchor,reference,variant)) invalid('unverified carried standing envelope')
  if(standingCarry && budgetMigration && (budgetMigration.oldFingerprint!==budgetMigration.newFingerprint || METRICS.some(key=>budgetMigration.delta[variant][key]!==0))) invalid('new migration would modify fixed standing envelope')
  const grants = Object.fromEntries(METRICS.map(key => [key, 0]))
  const ids = new Set()
  for (const grant of policy.grants) {
    if (!['assistant-off', 'assistant-on'].includes(grant?.variant) || !policy.anchors[grant.variant]) invalid('grant without enrolled variant')
    const id = `${grant.variant}:${grant.task}`
    if (ids.has(id)) invalid('duplicate grant')
    ids.add(id)
    if (grant.variant !== variant) continue
    const allocation = validateGrant(grant, variant, anchor, isAncestor, grantProof(grant), now, reviewed, reference.toolchain?.versions)
    for (const key of METRICS) {
      grants[key] += allocation[key]
      if (!nonnegative(grants[key]) || grants[key] > GRANT_CAP[key]) invalid(`epoch grant cap exceeded for ${key}`)
    }
  }
  if(standingCarry && METRICS.some(key=>grants[key]!==0)) invalid('additional grant would exceed fixed standing envelope')
  const metrics = Object.fromEntries(METRICS.map(key => {
    // Renewal may carry a smaller previous envelope; do not silently restore
    // consumed reserve. A new owner-approved increase is a separate review.
    const uncarried = baseline[key] + MAINTENANCE[key] + grants[key]
    const oldLimit = anchor.previous_envelope ? (standingCarry ? anchor.previous_envelope[key] + grants[key] : Math.min(uncarried, anchor.previous_envelope[key] + grants[key])) : uncarried
    const migration = budgetMigration ? budgetMigration.delta[variant][key] : 0
    if (budgetMigration && (budgetMigration.reports[variant].growth.metrics[key].limit !== oldLimit || !nonnegative(migration))) invalid('migration previous envelope mismatch')
    const limit = oldLimit + migration
    if (!nonnegative(limit)) invalid('unsafe integer ceiling')
    const remaining = limit - current[key]
    return [key, { baseline: baseline[key], actual: current[key], delta: current[key] - baseline[key], reserve: MAINTENANCE[key], granted: grants[key], limit, remaining, ...(budgetMigration ? { migration } : {}), ...(anchor.previous_envelope ? { carried: anchor.previous_envelope[key] } : {}),
      warning: remaining < 0 ? 'exhausted' : remaining <= MAINTENANCE[key] * .1 ? '90%' : remaining <= MAINTENANCE[key] * .3 ? '70%' : null }]
  }))
  return { schema_version: 1, epoch: policy.epoch, variant, anchor_sha: anchor.source_sha, expiry_days: Math.ceil((Date.parse(anchor.generated_at) + MAX_AGE_MS - now) / 86400000), metrics, ...(budgetMigration ? { migration_sha256: budgetMigration.sha256 } : {}), pass: Object.values(metrics).every(row => row.remaining >= 0) }
}
function loadPolicy(root) {
  let policy
  try { policy = JSON.parse(fs.readFileSync(path.join(root, POLICY_PATH), 'utf8')) }
  catch { invalid('missing or invalid portable policy descriptor') }
  return validatePolicy(policy)
}
function loadReference(root, anchor, variant) {
  const file = path.join(root, 'config', 'bundle-growth', `${variant}.json`)
  if (!fs.existsSync(file)) invalid(`missing portable ${variant} reference report`)
  if (hash(fs.readFileSync(file)) !== anchor.report_sha256) invalid('reference report digest mismatch')
  const reference = readReport(file)
  if (variant === 'assistant-off') {
    const markerFile = path.join(root,'config','bundle-growth','assistant-off-marker.json')
    if (!fs.existsSync(markerFile)) invalid('missing portable published source marker')
    const markerBytes = fs.readFileSync(markerFile)
    if (hash(markerBytes) !== anchor.live_marker_sha256) invalid('published source marker digest mismatch')
    let marker
    try { marker = JSON.parse(markerBytes) } catch { invalid('invalid published source marker') }
    if (marker.sha !== reference.sha || marker.dirty !== false || marker.deploy !== true || marker.ok !== true) invalid('published source marker does not match canonical reference')
    const publishedFile = path.join(root,'config','bundle-growth','assistant-off-published.json')
    if (!fs.existsSync(publishedFile)) invalid('missing portable published report')
    if (hash(fs.readFileSync(publishedFile)) !== anchor.published_report_sha256) invalid('published report digest mismatch')
    const published = readReport(publishedFile)
    if (published.sha !== reference.sha || published.build_run_id !== anchor.published_run_id || published.dirty !== false
        || published.verdict !== 'pass' || published.measurement_status !== 'complete' || published.breaches.length || published.warnings?.length || published.errors.length
        || published.config.fingerprint !== reference.config.fingerprint || published.toolchain.fingerprint !== reference.toolchain.fingerprint
        || fingerprint(published.measurements) !== fingerprint(reference.measurements)) invalid('published report does not match canonical reference')
  }
  return reference
}
const git = (root, args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
function gitAncestor(root, sha, head) {
  try { git(root, ['merge-base', '--is-ancestor', sha, head]); return true } catch { return false }
}
function readGrantProof(root, grant) {
  if (!['assistant-off','assistant-on'].includes(grant.variant) || !Number.isSafeInteger(grant.task) || grant.task <= 0) invalid('invalid evidence path')
  const dir = path.join(root, 'config', 'bundle-growth', 'grants', `${grant.variant}-${grant.task}`)
  const before = path.join(dir,'before.json'), after = path.join(dir,'after.json'), runtime = fs.readFileSync(path.join(dir,'runtime.json'))
  const old = readReport(before), next = readReport(after)
  // Reports do not carry the patch set, so the two source commits are compared instead.
  if (changedMustName(root, old.sha, next.sha).length) invalid('feature grant evidence mixes toolchains')
  const reportMeasurement = report => {
    const bytes = execFileSync('git', ['show', `${report.sha}:config/bundle-budget.json`], { cwd: root })
    if (hash(bytes) !== report.config.fingerprint) invalid('feature grant config digest mismatch')
    return measurementFingerprint(JSON.parse(bytes))
  }
  return { before: old, after: next, beforeMeasurement: reportMeasurement(old), afterMeasurement: reportMeasurement(next),
    runtime: JSON.parse(runtime.toString()),
    beforeDigest: hash(fs.readFileSync(before)), afterDigest: hash(fs.readFileSync(after)), runtimeDigest: hash(runtime) }
}
function readTransitionProof(root, transition) {
  if (!Array.isArray(transition?.inputs) || !hex(transition?.base_sha, 40)) return null
  const proof = {}
  for (const input of transition.inputs) {
    if (!safeInputPath(input?.path)) continue
    try { proof[input.path] = hash(execFileSync('git', ['show', `${transition.base_sha}:${input.path}`], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] })) }
    catch { proof[input.path] = null }
  }
  return proof
}
// The only exception to the usual non-replenishing min() renewal is
// the exact once-approved standing envelope. Its canonical accepted source
// retains the original standing receipt and validated report; a later
// source cannot invent the carried absolute limit.
function validateStandingCarry(root,anchor,reference,variant){
  const migration=require('./reviewedPerformanceBudgetMigration')
  const bytes=execFileSync('git',['show',`${anchor.source_sha}:${migration.FILE}`],{cwd:root})
  const receipt=JSON.parse(bytes.toString('utf8'))
  if(receipt.schema!==migration.STANDING_SCHEMA||hash(bytes)!==anchor.standing_receipt_sha256
      ||reference.growth?.migration_sha256!==anchor.standing_receipt_sha256||reference.growth.variant!==variant
      ||reference.sha!==anchor.source_sha||reference.growth.pass!==true)return false
  migration.verifyRecordedMigration(root,anchor.source_sha,reference.growth)
  const verified=migration.readReviewedMigration(root,anchor.source_sha)
  if(verified?.sha256!==anchor.standing_receipt_sha256)return false
  return METRICS.every(key=>reference.growth.metrics[key].limit===anchor.previous_envelope[key]
    && anchor.previous_envelope[key]===verified.reports[variant].growth.metrics[key].limit+verified.delta[variant][key])
}
function inspectPortablePolicy(root, budget, now = Date.now()) {
  if (budget.growthPolicy !== POLICY_PATH) invalid('unexpected growth policy path')
  const policy = loadPolicy(root)
  require('./bundleGrowthRenewal').verifyPortableRenewal(root, policy, now)
  const head = git(root,['rev-parse','HEAD'])
  const budgetMigration = require('./reviewedPerformanceBudgetMigration').readReviewedMigration(root,head)
  const measurement = measurementFingerprint(budgetMigration ? budgetMigration.oldBudget : budget)
  if (budgetMigration && measurementFingerprint(budgetMigration.newBudget)!==measurementFingerprint(budget)) invalid('migration candidate measurement fingerprint mismatch')
  const summaries = []
  for (const [variant, anchor] of Object.entries(policy.anchors)) {
    const reference = loadReference(root, anchor, variant)
    const historicalConfig = execFileSync('git',['show',`${reference.sha}:config/bundle-budget.json`],{cwd:root})
    if (hash(historicalConfig) !== reference.config.fingerprint
        || (anchor.kind === LEGACY_BRIDGE_KIND && Object.hasOwn(JSON.parse(historicalConfig),'growthPolicy'))
        || measurementFingerprint(JSON.parse(historicalConfig)) !== measurement) invalid('historical config reference mismatch')
    if (anchor.kind === LEGACY_BRIDGE_KIND) validateLegacyAggregateBridge(reference,variant,JSON.parse(historicalConfig))
    const metrics = validateReceipt(anchor, reference, variant, measurement, now)
    // Validate the ledger even before a new build, without pretending that the
    // old reference is a fresh measurement of current code.
    const isAncestor = (sha, target = head) => gitAncestor(root,sha,target)
    const transitionProof = transition => readTransitionProof(root,transition)
    // The ledger is checked against its own reviewed context, including transitions.
    const { effective } = resolveContext({ policy, variant, anchor, isAncestor, transitionProof, now })
    const result = evaluateGrowth({ policy, variant, reference, current: metrics, identity: { ...anchor, ...effective, measurement_fingerprint:measurementFingerprint(budget), compressor: reference.toolchain?.versions },
      isAncestor, grantProof: grant => readGrantProof(root,grant), transitionProof, budgetMigration, standingProof:(a,r,v)=>validateStandingCarry(root,a,r,v), now })
    if (!result.pass) invalid('reference exceeds carried previous envelope')
    summaries.push({ variant, anchor: anchor.source_sha, epoch: policy.epoch, toolchain: effective.report_toolchain, expiry_days: result.expiry_days,
      expires_at: new Date(Date.parse(anchor.generated_at) + MAX_AGE_MS).toISOString() })
  }
  return summaries
}
function evaluateCanonicalGrowth({ root, budget, budgetPath, htmlDir, current, report, variant }) {
  if (budget.growthPolicy !== POLICY_PATH || budgetPath !== path.join(root, 'config/bundle-budget.json')) invalid('unexpected growth policy path')
  const policy = loadPolicy(root)
  require('./bundleGrowthRenewal').verifyPortableRenewal(root, policy, Date.now())
  const anchor = policy.anchors[variant]
  if (!anchor) invalid(`missing enrolled ${variant} reference`)
  const reference = loadReference(root, anchor, variant)
  const context = shapeContext(JSON.parse(fs.readFileSync(path.join(root, CONTEXT_FILE), 'utf8')))
  const marker = JSON.parse(fs.readFileSync(path.join(htmlDir, '.build-source.json'), 'utf8'))
  if (!context.layout.canonical || fs.realpathSync(root) !== context.layout.expected_project_root
      || fs.realpathSync(path.join(root,'node_modules')) !== context.layout.expected_dependency_root
      || context.browser_input_fingerprint !== browserInputFingerprint(root)
      || context.toolchain_fingerprint !== require('./metroCacheInputs').getToolchainRevision(root)
      || context.source_dirty || report.dirty !== false || context.source_sha !== report.sha || marker.sha !== report.sha || marker.dirty !== false
      || !report.build_run_id || context.run_id !== report.build_run_id || context.run_id !== process.env.BUNDLE_BUDGET_RUN_ID
      || context.budget_fingerprint !== report.config.fingerprint
      || context.flags.NODE_ENV !== 'production' || context.flags.METRAVEL_WEB_OUTPUT !== 'server'
      || context.flags.EXPO_WEB_BUILD_MINIFY !== 'true' || context.flags.EXPO_WEB_BUILD_GENERATE_SOURCE_MAP !== 'false'
      || context.flags.EXPO_PUBLIC_WEB_RUNTIME_SSR !== 'true' || context.flags.EXPO_PUBLIC_QUEST_WEB_RUNTIME_SSR !== 'true') invalid('current build is not the matching clean canonical production export')
  const oldConfig = git(root, ['show', `${reference.sha}:config/bundle-budget.json`])
  // Git returns trimmed text; validate semantic hard/measurement equivalence
  // and exact historical config identity against the original blob bytes.
  const oldConfigBytes = execFileSync('git', ['show', `${reference.sha}:config/bundle-budget.json`], { cwd: root })
  if (hash(oldConfigBytes) !== reference.config.fingerprint || (anchor.kind === LEGACY_BRIDGE_KIND && Object.hasOwn(JSON.parse(oldConfig),'growthPolicy')) || measurementFingerprint(JSON.parse(oldConfig)) !== anchor.measurement_fingerprint) invalid('historical config reference mismatch')
  if (anchor.kind === LEGACY_BRIDGE_KIND) validateLegacyAggregateBridge(reference,variant,JSON.parse(oldConfig))
  const budgetMigration = require('./reviewedPerformanceBudgetMigration').readReviewedMigration(root,report.sha)
  return evaluateGrowth({ policy, variant, reference, current, budgetMigration, identity: {
    measurement_fingerprint: measurementFingerprint(budget), report_toolchain: report.toolchain.fingerprint, compressor: report.toolchain.versions,
    context_toolchain: context.toolchain_fingerprint, compiled_env_fingerprint: context.compiled_env_fingerprint,
    expo_config_fingerprint: context.expo_public_config_fingerprint,
  }, isAncestor: (sha, target = report.sha) => gitAncestor(root, sha, target), grantProof: grant => readGrantProof(root, grant),
  standingProof:(a,r,v)=>validateStandingCarry(root,a,r,v), transitionProof: transition => readTransitionProof(root, transition), changedInputs: from => changedMustName(root, from, report.sha) })
}
module.exports = { POLICY_PATH, LEGACY_BRIDGE_KIND, CONTEXT_FIELDS, TRACKED_INPUTS, changedMustName, namedInputs, resolveContext, readTransitionProof, validateLegacyAggregateBridge, METRICS, MAINTENANCE, GRANT_CAP, MAX_AGE_MS, hash, measurementFingerprint, extractMetrics,
  assertPolicyBoundary, validatePolicy, validateMeasurement, reportVariant, validateReceipt, evaluateGrowth, loadPolicy, loadReference, validateStandingCarry, inspectPortablePolicy, evaluateCanonicalGrowth }
