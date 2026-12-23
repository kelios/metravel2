'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const childProcess = require('node:child_process')
const packing = require('./granularPackingReference')

const DESCRIPTOR = 'config/granular-packing-reference.json'
const SCHEMA = 'reviewed-dry-granular-packing-reference-v1'
const NUMERIC_DESCRIPTOR = 'config/granular-numeric-reference.json'
const NUMERIC_SCHEMA = 'reviewed-dry-granular-numeric-reference-v1'
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const hex = (v, n) => typeof v === 'string' && v.length === n && /^[a-f0-9]+$/.test(v)
const assert = (condition) => { if (!condition) throw new Error('Unverified packing reference') }
const exact = (obj, keys) => obj && typeof obj === 'object' && !Array.isArray(obj)
  && Object.keys(obj).sort().join(',') === [...keys].sort().join(',')
const read = (file, max) => {
  const stat = fs.lstatSync(file)
  assert(stat.isFile() && stat.size <= max && fs.realpathSync(file) === path.resolve(file))
  const bytes = fs.readFileSync(file)
  assert(bytes.length === stat.size)
  return bytes
}
const json = (bytes) => JSON.parse(bytes.toString('utf8'))
const safeName = (name) => typeof name === 'string' && name.length <= 512
  && !name.includes('\\') && name.split('/').every(part => part && part !== '.' && part !== '..' && !Array.from(part).some(character => character.charCodeAt(0) <= 31))
const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b)
const git = (root, args) => childProcess.execFileSync('git', args, {
  cwd: root, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1024 * 1024,
})
const contextMatches = (before, current) => [
  'contract', 'node', 'flags', 'compiled_env_fingerprint', 'compiler_env_contract',
  'prod_env_fingerprint', 'budget_fingerprint', 'toolchain_fingerprint',
  'expo_public_config_fingerprint',
].every(key => equal(before[key], current[key]))

// Only the checked-in, independently reviewed receipt can select a reference.
// The archive stays in the canonical checkout's private retained evidence.
// A different machine without these exact bytes simply uses the legacy plan.
function loadReviewedReplay(root, numeric, required = false) {
  const descriptorPath = numeric ? NUMERIC_DESCRIPTOR : DESCRIPTOR
  const label = numeric ? 'numeric ID' : 'packing'
  try {
    const evidence = require('./productionBundleEvidence')
    root = fs.realpathSync(root)
    const current = evidence.shapeContext(json(read(path.join(root, evidence.CONTEXT_FILE), 128 * 1024)))
    assert(current.run_id === process.env.BUNDLE_BUDGET_RUN_ID && !current.source_dirty && current.layout.canonical
      && current.layout.project_root === root && current.node === process.version
      && current.flags.NODE_ENV === 'production' && current.flags.METRAVEL_WEB_OUTPUT === 'server'
      && current.flags.EXPO_WEB_BUILD_MINIFY === 'true')
    const commonDir = path.resolve(root, git(root, ['rev-parse', '--git-common-dir']).toString().trim())
    const canonicalRoot = fs.realpathSync(path.dirname(commonDir))
    const expectedRoot = path.join(path.dirname(canonicalRoot), 'worktrees', 'deploy-prod')
    const dependencyRoot = fs.realpathSync(path.join(root, 'node_modules'))
    const expectedDependencyRoot = fs.realpathSync(path.join(canonicalRoot, 'node_modules'))
    assert(root === expectedRoot && dependencyRoot === expectedDependencyRoot
      && current.layout.canonical_root === canonicalRoot && current.layout.expected_project_root === expectedRoot
      && current.layout.dependency_root === dependencyRoot && current.layout.expected_dependency_root === expectedDependencyRoot)
    assert(git(root, ['rev-parse', 'HEAD']).toString().trim() === current.source_sha
      && git(root, ['status', '--porcelain']).length === 0
      && evidence.browserInputFingerprint(root, current.source_sha) === current.browser_input_fingerprint
      && require('./metroCacheInputs').getToolchainRevision(root) === current.toolchain_fingerprint)
    const descriptor = read(path.join(root, descriptorPath), 16 * 1024)
    assert(descriptor.equals(git(root, ['show', `${current.source_sha}:${descriptorPath}`])))
    const receipt = json(descriptor)
    if (numeric && required) {
      const lineage = require('./granularNumericLineage')
      assert(receipt.schema === lineage.SCHEMA)
      const result = lineage.verifyNumericLineage({
        root,canonicalRoot,current,receipt,roots:{ projectRoot:root,dependencyRoot },
      })
      console.info('[granular-chunks] reviewed release stable numeric ID lineage verified')
      return result
    }
    assert(exact(receipt, ['schema', 'task', 'variants'])
      && receipt.schema === (numeric ? NUMERIC_SCHEMA : SCHEMA) && receipt.task === (numeric ? 5353 : 5344)
      && exact(receipt.variants, ['assistant-off', 'assistant-on']))
    const on = current.flags.EXPO_PUBLIC_AI_ASSISTANT === '1'
    const variant = on ? 'assistant-on' : 'assistant-off'
    const row = receipt.variants[variant]
    const validRow = item => exact(item, ['source_sha', 'build_run_id', 'manifest_sha256', 'report_sha256',
      'graph_sha256', 'graph_bytes', 'archive', ...(numeric ? ['numeric_id_sha256', 'numeric_id_bytes'] : [])])
      && hex(item.source_sha, 40) && hex(item.build_run_id, 32)
      && ['manifest_sha256', 'report_sha256', 'graph_sha256', ...(numeric ? ['numeric_id_sha256'] : [])].every(key => hex(item[key], 64))
      && Number.isSafeInteger(item.graph_bytes) && item.graph_bytes > 0 && item.graph_bytes <= packing.LIMIT.bytes + 4096
      && (!numeric || Number.isSafeInteger(item.numeric_id_bytes) && item.numeric_id_bytes > 0 && item.numeric_id_bytes <= 8 * 1024 * 1024)
      && new RegExp(`^${item.source_sha}-[0-9]{8}T[0-9]{9}Z-[0-9]+$`).test(item.archive)
    assert(validRow(row))
    if (numeric) {
      const pair = Object.values(receipt.variants)
      assert(pair.every(validRow) && pair[0].source_sha === pair[1].source_sha && pair[0].build_run_id !== pair[1].build_run_id && pair[0].archive !== pair[1].archive)
    }
    // A previous capture must be a true ancestor, never a parallel checkout.
    git(root, ['merge-base', '--is-ancestor', row.source_sha, current.source_sha])
    const dir = path.join(canonicalRoot, '.codex-temp/deploy/bundle-artifacts', row.archive)
    const manifestBytes = read(path.join(dir, 'manifest.json'), 4 * 1024 * 1024)
    assert(hash(manifestBytes) === row.manifest_sha256)
    const manifest = json(manifestBytes)
    const before = evidence.shapeContext(manifest.context)
    assert(manifest.reference_eligible === true && manifest.original_exit_code === 0
      && equal(manifest.reasons, []) && manifest.source_sha === row.source_sha
      && before.source_sha === row.source_sha && before.run_id === row.build_run_id
      && before.layout.canonical && !before.source_dirty && contextMatches(before, current))
    assert(evidence.browserInputFingerprint(root, row.source_sha) === before.browser_input_fingerprint)
    const reportBytes = read(path.join(dir, 'budget-report.json'), 4 * 1024 * 1024)
    assert(hash(reportBytes) === row.report_sha256 && manifest.report_sha256 === row.report_sha256)
    const report = json(reportBytes)
    assert(report.sha === row.source_sha && report.build_run_id === row.build_run_id && report.dirty === false
      && report.measurement_status === 'complete' && report.verdict === 'pass'
      && equal(report.errors, []) && equal(report.breaches, [])
      && report.growth?.pass === true && report.growth.variant === variant
      && report.config?.fingerprint === before.budget_fingerprint)
    const assistant = report.measurements?.eager?.route_variants?.['assistant.html']
    assert(assistant?.emitted === on && assistant.documents?.length > 0
      && assistant.documents.every(doc => doc.rendered === on && doc.initial_script === on))
    const graphBytes = read(path.join(dir, 'granular-packing-reference.json'), packing.LIMIT.bytes + 4096)
    assert(graphBytes.length === row.graph_bytes && hash(graphBytes) === row.graph_sha256
      && exact(manifest.granular_packing_reference, ['file','bytes','sha256'])
      && manifest.granular_packing_reference.file === 'granular-packing-reference.json'
      && manifest.granular_packing_reference.bytes === row.graph_bytes
      && manifest.granular_packing_reference.sha256 === row.graph_sha256)
    const record = json(graphBytes)
    const identity = packing.contextIdentity(before)
    assert(exact(record, [...Object.keys(identity), 'graph'])
      && Object.entries(identity).every(([key,value]) => record[key] === value)
      && packing.isPackingGraphValid(record.graph))
    // Verify every archived client file against the original retained receipt;
    // bounded reads only. Never read or log private caller paths or config values.
    const files = Object.entries(manifest.files || {})
    assert(files.length > 0 && files.length <= 1024)
    let total = 0
    for (const [name, meta] of files) {
      assert(safeName(name) && exact(meta, ['raw', 'sha256']) && hex(meta.sha256, 64)
        && Number.isSafeInteger(meta.raw) && meta.raw >= 0)
      total += meta.raw
      assert(total <= 64 * 1024 * 1024)
      const bytes = read(path.join(dir, 'client', name), meta.raw)
      assert(bytes.length === meta.raw && hash(bytes) === meta.sha256)
    }
    const marker = json(read(path.join(dir, 'client/.build-source.json'), 4096))
    assert(manifest.files['.build-source.json'] && marker.sha === row.source_sha && marker.dirty === false)
    const measured = Object.entries(report.measurements.files || {})
    assert(measured.length > 0 && measured.every(([name, sizes]) => safeName(name) && !name.includes('/')
      && manifest.files[`_expo/static/js/web/${name}`]?.raw === sizes.raw))
    assert(files.filter(([name]) => name.startsWith('_expo/static/js/web/')).length === measured.length)
    const roots = { projectRoot: root, dependencyRoot }
    if (numeric) {
      const meta = manifest.granular_numeric_id_evidence
      assert(!manifest.granular_numeric_replay_evidence && exact(meta, ['file', 'bytes', 'sha256'])
        && meta.file === 'granular-numeric-id-evidence.json' && meta.bytes === row.numeric_id_bytes
        && meta.sha256 === row.numeric_id_sha256)
      const ledgerBytes = read(path.join(dir, meta.file), 8 * 1024 * 1024)
      assert(ledgerBytes.length === meta.bytes && hash(ledgerBytes) === meta.sha256)
      const ledger = json(ledgerBytes)
      assert(require('./granularNumericIdEvidence').validateBaselineNumericLedger(ledger, identity, record.graph, row.graph_sha256))
      console.info(required ? '[granular-chunks] reviewed release stable numeric ID reference verified'
        : '[granular-chunks] reviewed dry stable numeric ID reference verified')
      return { roots, rows: ledger.rows, referenceSha256: row.numeric_id_sha256, referenceSource: row.source_sha }
    }
    console.info('[granular-chunks] reviewed dry stable packing reference verified')
    return { roots, graph: record.graph }
  } catch {
    if (required) throw new Error('Required stable numeric reference unavailable')
    // All hard gates still run on the unmodified legacy winner. No guessing
    // graph/receipt, no automatic enrollment or disclosure of private data.
    console.warn(`[granular-chunks] reviewed dry stable ${label} reference unavailable`)
    return undefined
  }
}

function loadStablePackingReplay(root) {
  if (!hex(process.env.BUNDLE_BUDGET_RUN_ID, 32)) return undefined
  const { mode } = require('./granularNumericReleasePolicy').resolveNumericReplayMode(root)
  if (mode === 'stable') {
    // Stable releases already require the reviewed accepted numeric lineage.
    // Reuse its exact selected variant graph, never a separate dry receipt.
    // Required reference errors remain fatal; the preference is optional only
    // after that reference has been successfully verified.
    const reference = loadReviewedReplay(root, true, true)
    const selected = reference?.packingReference
    assert(selected && selected.referenceSource === reference.referenceSource
      && hex(selected.graphSha256, 64) && packing.isPackingGraphValid(selected.graph))
    return selected
  }
  if (process.env.BUNDLE_PACKING_REPLAY_DRY !== '1' || process.env.BUNDLE_NUMERIC_ID_REPLAY_DRY) return undefined
  return loadReviewedReplay(root, false)
}

function loadStableNumericReplay(root) {
  const { mode } = require('./granularNumericReleasePolicy').resolveNumericReplayMode(root)
  if (mode === 'legacy' || !hex(process.env.BUNDLE_BUDGET_RUN_ID, 32)) return undefined
  return loadReviewedReplay(root, true, mode === 'stable')
}

module.exports = { loadStablePackingReplay, loadStableNumericReplay }
