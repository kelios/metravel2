'use strict'

// Capture only Metro's exact elected graph, not reconstructed emitted files.
// This encoder is deliberately pure: it is not an enrollment or a planner
// switch, and its result is never itself evidence of a passing production build.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')

const SCHEMA = 'granular-packing-reference-v1'
const LIMIT = Object.freeze({ entries: 1024, modules: 50000, chunks: 1024, bytes: 8 * 1024 * 1024, edges: 500000 })
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0
const sorted = (values) => [...values].sort(compare)
const digest = (domain, value) => createHash('sha256').update(JSON.stringify([SCHEMA, domain, value])).digest('hex')
const REASONS = Object.freeze({
  'allocator recording inconsistent': 'ALLOCATOR_RECORDING_INCONSISTENT',
  'ambiguous serialized membership': 'AMBIGUOUS_SERIALIZED_MEMBERSHIP',
  'conflicting capture for run': 'CONFLICTING_CAPTURE_FOR_RUN',
  'duplicate entry identity': 'DUPLICATE_ENTRY_IDENTITY',
  'duplicate or excessive modules': 'DUPLICATE_OR_EXCESSIVE_MODULES',
  'duplicate placement': 'DUPLICATE_PLACEMENT',
  'encoded graph exceeds bounds': 'ENCODED_GRAPH_EXCEEDS_BOUNDS',
  'graph exceeds bounds': 'GRAPH_EXCEEDS_BOUNDS',
  'incomplete final module partition': 'INCOMPLETE_FINAL_MODULE_PARTITION',
  'incomplete plan': 'INCOMPLETE_PLAN',
  'incomplete planned requirements': 'INCOMPLETE_PLANNED_REQUIREMENTS',
  'incomplete raw module partition': 'INCOMPLETE_RAW_MODULE_PARTITION',
  'initial entry count differs': 'INITIAL_ENTRY_COUNT_DIFFERS',
  'initial group unavailable': 'INITIAL_GROUP_UNAVAILABLE',
  'invalid chunk': 'INVALID_CHUNK',
  'invalid chunk requirements': 'INVALID_CHUNK_REQUIREMENTS',
  'invalid dependency descriptor': 'INVALID_DEPENDENCY_DESCRIPTOR',
  'invalid dependency metadata': 'INVALID_DEPENDENCY_METADATA',
  'invalid final module partition': 'INVALID_FINAL_MODULE_PARTITION',
  'invalid logical roots': 'INVALID_LOGICAL_ROOTS',
  'invalid owner bits': 'INVALID_OWNER_BITS',
  'invalid raw atom': 'INVALID_RAW_ATOM',
  'invalid run identity': 'INVALID_RUN_IDENTITY',
  'invalid serialized identity': 'INVALID_SERIALIZED_IDENTITY',
  'invalid sidecar file': 'INVALID_SIDECAR_FILE',
  'missing actual module graph or factories': 'MISSING_ACTUAL_MODULE_GRAPH_OR_FACTORIES',
  'mixed planned and unknown serialized modules': 'MIXED_PLANNED_AND_UNKNOWN_SERIALIZED_MODULES',
  'module or dependency outside declared roots': 'MODULE_OR_DEPENDENCY_OUTSIDE_DECLARED_ROOTS',
  'non-portable module path': 'NON_PORTABLE_MODULE_PATH',
  'raw owner mismatch': 'RAW_OWNER_MISMATCH',
  'replay unsupported': 'REPLAY_UNSUPPORTED',
  'serialization inputs changed': 'SERIALIZATION_INPUTS_CHANGED',
  'serialization inputs not proven unchanged': 'SERIALIZATION_INPUTS_NOT_PROVEN_UNCHANGED',
  'serialized delivery differs': 'SERIALIZED_DELIVERY_DIFFERS',
  'serialized entry mapping key set differs': 'SERIALIZED_ENTRY_MAPPING_KEY_SET_DIFFERS',
  'serialized entry mapping unavailable': 'SERIALIZED_ENTRY_MAPPING_UNAVAILABLE',
  'serialized entry requirement differs': 'SERIALIZED_ENTRY_REQUIREMENT_DIFFERS',
  'serialized group count differs': 'SERIALIZED_GROUP_COUNT_DIFFERS',
  'serialized initial carrier differs': 'SERIALIZED_INITIAL_CARRIER_DIFFERS',
  'serialized module membership unavailable': 'SERIALIZED_MODULE_MEMBERSHIP_UNAVAILABLE',
  'serialized module partition differs': 'SERIALIZED_MODULE_PARTITION_DIFFERS',
  'unknown entry kind': 'UNKNOWN_ENTRY_KIND',
  'unknown or duplicate requirement': 'UNKNOWN_OR_DUPLICATE_REQUIREMENT',
  'unknown required chunk': 'UNKNOWN_REQUIRED_CHUNK',
  'unsupported transformed factory': 'UNSUPPORTED_TRANSFORMED_FACTORY',
})
class CaptureUnavailable extends Error {
  constructor(reason) {
    super(`Granular packing capture unavailable: ${reason}`)
    this.reason = reason
  }
}
const invalid = (reason) => { throw new CaptureUnavailable(reason) }

function relativeWithin(root, file) {
  const relative = path.relative(root, file)
  return relative && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)
    ? relative.split(path.sep).join('/') : null
}

// Accept only explicit logical roots; do not hash an unresolved absolute path,
// since the resulting identifiers would vary with machine/worktree location.
function createPathIdentity(projectRoot, dependencyRoot) {
  if (!path.isAbsolute(projectRoot) || !path.isAbsolute(dependencyRoot)) invalid('invalid logical roots')
  const localDependencies = path.join(projectRoot, 'node_modules')
  return (file) => {
    if (typeof file !== 'string' || !path.isAbsolute(file) || file.includes('\0')) invalid('non-portable module path')
    const dependencies = relativeWithin(localDependencies, file) || relativeWithin(dependencyRoot, file)
    if (dependencies) return digest('path', ['dependency', dependencies])
    const relative = relativeWithin(projectRoot, file)
    if (!relative) invalid('module or dependency outside declared roots')
    return digest('path', ['project', relative])
  }
}

function capturePackingGraph(plan, { projectRoot, dependencyRoot }, assets) {
  if (!Array.isArray(plan?.entryPoints) || !Array.isArray(plan?.rawAtoms) || !Array.isArray(plan?.chunks)
      || !(plan.dependentEntriesByModule instanceof Map) || !(plan.requiredChunksByEntryPath instanceof Map)) invalid('incomplete plan')
  if (plan.entryPoints.length > LIMIT.entries || plan.chunks.length > LIMIT.chunks || plan.rawAtoms.length > LIMIT.modules
      || plan.dependentEntriesByModule.size > LIMIT.modules) invalid('graph exceeds bounds')
  const identity = createPathIdentity(projectRoot, dependencyRoot)
  const entries = plan.entryPoints.map(({ module, kind }) => {
    if (kind !== 'initial' && kind !== 'dynamic') invalid('unknown entry kind')
    return { id: identity(module.path), kind }
  })
  const initialEntries = entries.filter(entry => entry.kind === 'initial')
  if (initialEntries.length !== 1) invalid('initial entry count differs')
  const initialId = initialEntries[0].id
  const entryIds = new Set(entries.map(({ id }) => id))
  if (entries.length !== entryIds.size) invalid('duplicate entry identity')
  const owners = (bits) => {
    if (typeof bits !== 'bigint' || bits <= 0n || (bits >> BigInt(entries.length)) !== 0n) invalid('invalid owner bits')
    return sorted(entries.flatMap(({ id }, index) => (bits & (1n << BigInt(index))) !== 0n ? [id] : []))
  }
  const rawOwnersById = new Map()
  const modules = new Map()
  const moduleIdsByPath = new Map()
  const atoms = []
  let edgeCount = 0
  let capturedBytes = 0
  // Bound allocation incrementally, before constructing the final large string.
  const account = (item) => {
    capturedBytes += Buffer.byteLength(JSON.stringify(item), 'utf8') + 1
    if (capturedBytes > LIMIT.bytes) invalid('encoded graph exceeds bounds')
  }
  for (const raw of plan.rawAtoms) {
    const rawOwners = owners(raw.ownerEntries)
    if (!(raw.modules instanceof Set) || !raw.modules.size) invalid('invalid raw atom')
    const members = []
    for (const module of raw.modules) {
      const id = identity(module.path)
      if (modules.has(id) || modules.size >= LIMIT.modules) invalid('duplicate or excessive modules')
      if (plan.dependentEntriesByModule.get(module) !== raw.ownerEntries) invalid('raw owner mismatch')
      if (!(module.dependencies instanceof Map) || !Array.isArray(module.output) || !module.output.length) invalid('missing actual module graph or factories')
      const dependencies = []
      for (const [slot, dependency] of module.dependencies) {
        if (++edgeCount > LIMIT.edges || typeof slot !== 'string' || !dependency?.data) invalid('invalid dependency metadata')
        // Metro's Map iteration order defines dependency slots. Include the
        // resolved target and transform flags, not source locations or names.
        const detail = dependency.data.data
        if (!detail || typeof detail.key !== 'string') invalid('invalid dependency descriptor')
        dependencies.push([slot, dependency.absolutePath == null ? null : identity(dependency.absolutePath),
          detail.key, detail.asyncType ?? null, detail.isESMImport ?? null, detail.isOptional ?? null, detail.contextParams ?? null])
      }
      let bytes = 0
      const outputs = []
      for (const output of module.output) {
        if (typeof output.type !== 'string' || typeof output.data?.code !== 'string') invalid('unsupported transformed factory')
        const code = output.data.code
        bytes += Buffer.byteLength(code, 'utf8')
        outputs.push([output.type, digest('factory', code)])
      }
      const signature = digest('module', [id, rawOwners, dependencies, outputs])
      const row = { id, signature, bytes, seedable: !module.isVirtual && !entryIds.has(id) }
      account(row)
      rawOwnersById.set(id, rawOwners)
      modules.set(id, row)
      moduleIdsByPath.set(module.path, id)
      members.push(id)
    }
    const atom = { owners: rawOwners, modules: sorted(members) }
    atom.id = digest('atom', [atom.owners, atom.modules.map((id) => modules.get(id).signature)])
    account(atom)
    atoms.push(atom)
  }
  if (modules.size !== plan.dependentEntriesByModule.size) invalid('incomplete raw module partition')
  const chunks = new Set(plan.chunks)
  const requiredBy = new Map(plan.chunks.map((chunk) => [chunk, []]))
  if (chunks.size !== plan.chunks.length || plan.requiredChunksByEntryPath.size !== entries.length) invalid('invalid chunk requirements')
  for (const [file, required] of plan.requiredChunksByEntryPath) {
    const id = identity(file)
    if (!entryIds.has(id) || !Array.isArray(required) || new Set(required).size !== required.length) invalid('unknown or duplicate requirement')
    for (const chunk of required) {
      if (!chunks.has(chunk)) invalid('unknown required chunk')
      requiredBy.get(chunk).push(id)
    }
  }
  const seen = new Set()
  const placementKeys = new Set()
  const groups = plan.chunks.map((chunk) => {
    if (!(chunk.modules instanceof Set) || !chunk.modules.size) invalid('invalid chunk')
    const placement = owners(chunk.ownerEntries)
    const key = digest('placement', placement)
    if (placementKeys.has(key)) invalid('duplicate placement')
    placementKeys.add(key)
    const members = sorted([...chunk.modules].map((module) => {
      const id = identity(module.path)
      if (!modules.has(id) || moduleIdsByPath.get(module.path) !== id || seen.has(id)) invalid('invalid final module partition')
      seen.add(id)
      return id
    }))
    const group = { placement, requiredBy: sorted(requiredBy.get(chunk)), modules: members }
    const required = new Set(group.requiredBy)
    if (!required.size || members.some(id => rawOwnersById.get(id).some(owner => !required.has(owner)))) invalid('incomplete planned requirements')
    group.id = digest('group', [placement, group.requiredBy, members])
    account(group)
    return group
  })
  if (seen.size !== modules.size) invalid('incomplete final module partition')
  const initialGroups = groups.filter(group => group.placement.includes(initialId))
  if (initialGroups.length !== 1 || initialGroups[0].placement.length !== 1 || !initialGroups[0].modules.includes(initialId)) invalid('initial group unavailable')
  const initialGroup = initialGroups[0]
  // Match elected groups against the actual serializer metadata, without
  // inspecting minified source or assuming current owner-key filenames.
  const js = assets.filter((asset) => asset.type === 'js')
  const carriers = js.filter(asset => asset.metadata?.entryChunks !== undefined)
  const mapping = carriers.length === 1 ? carriers[0].metadata.entryChunks : null
  if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping)) invalid('serialized entry mapping unavailable')
  const expectedEntryPaths = sorted(plan.entryPoints.map(entry => entry.module.path))
  if (JSON.stringify(sorted(Object.keys(mapping))) !== JSON.stringify(expectedEntryPaths)) invalid('serialized entry mapping key set differs')
  const actual = new Map()
  const filenames = new Set()
  for (const asset of js) {
    if (typeof asset.filename !== 'string' || !asset.filename || filenames.has(asset.filename)) invalid('invalid serialized identity')
    filenames.add(asset.filename)
    if (!Array.isArray(asset.metadata?.modulePaths)) invalid('serialized module membership unavailable')
    const known = sorted(asset.metadata.modulePaths.map((file) => moduleIdsByPath.get(file)).filter(Boolean))
    if (!known.length) continue // runtime/premodule asset, not a planned atom
    // Reject partial membership rather than dropping unknown factories from
    // a planned chunk; there is no verified mixed/sealed-worker exception.
    if (known.length !== asset.metadata.modulePaths.length) invalid('mixed planned and unknown serialized modules')
    const key = digest('members', known)
    if (actual.has(key) || typeof asset.source !== 'string') invalid('ambiguous serialized membership')
    actual.set(key, asset)
  }
  if (actual.size !== groups.length) invalid('serialized group count differs')
  // Expo builds entryChunks from materialized application atoms before it
  // adds runtime/worker chunks; unknown-only assets cannot satisfy this map.
  const plannedFilenames = new Set([...actual.values()].map(asset => asset.filename))
  const actualRequirements = new Map()
  for (const entry of plan.entryPoints) {
    const files = mapping[entry.module.path]
    if (!Array.isArray(files) || files.some(file => !plannedFilenames.has(file)) || new Set(files).size !== files.length) invalid('serialized entry requirement differs')
    actualRequirements.set(identity(entry.module.path), new Set(files))
  }
  for (const group of groups) {
    const asset = actual.get(digest('members', group.modules))
    if (!asset) invalid('serialized module partition differs')
    const actualOwners = sorted([...actualRequirements].flatMap(([id, files]) => files.has(asset.filename) ? [id] : []))
    // Expo58 assignEntryChunkRequirements removes entryChunk (initial)
    // from every async mapping. Its modules are supplied unconditionally by
    // the initial metadata carrier, not by these per-entry async files.
    if ((group === initialGroup) !== (asset === carriers[0])) invalid('serialized initial carrier differs')
    const expectedOwners = group === initialGroup ? [] : group.requiredBy
    if (JSON.stringify(actualOwners) !== JSON.stringify(expectedOwners)) invalid('serialized delivery differs')
    // Serializer output is subsequently transformed by page-shell generation.
    // Keep an opaque digest of what was actually emitted at this stage, not
    // claim equality to postprocessor file bytes.
    group.serialized = digest('serialized', asset.source)
  }
  const byId = (a, b) => compare(a.id, b.id)
  const graph = { schema: SCHEMA, entries: entries.sort(byId), modules: [...modules.values()].sort(byId),
    atoms: atoms.sort(byId), groups: groups.sort(byId) }
  if (Buffer.byteLength(JSON.stringify(graph), 'utf8') > LIMIT.bytes) invalid('encoded graph exceeds bounds')
  return graph
}

function contextIdentity(context) {
  return {
    source_sha: context.source_sha, run_id: context.run_id,
    assistant: context.flags.EXPO_PUBLIC_AI_ASSISTANT === '1' ? 'on' : 'off',
    proof: digest('context', [context.contract, context.source_sha, context.run_id, context.flags,
      context.browser_input_fingerprint, context.compiled_env_fingerprint,
      context.prod_env_fingerprint, context.compiler_env_contract, context.budget_fingerprint, context.toolchain_fingerprint, context.expo_public_config_fingerprint, context.node]),
  }
}
function sidecarPath(root, runId) {
  if (!/^[a-f0-9]{32}$/.test(runId)) invalid('invalid run identity')
  return path.join(root, '.codex-temp/deploy', `granular-packing-${runId}.json`)
}
function readBounded(file) {
  const stat = fs.lstatSync(file)
  if (!stat.isFile() || stat.size > LIMIT.bytes + 4096) invalid('invalid sidecar file')
  return fs.readFileSync(file)
}

// Called only by the optional granular production serializer. Invalid capture
// must not affect packing, budget enforcement or an otherwise valid export.
function captureSelectedPacking(plan, serializerContext, assets, verified) {
  const runId = process.env.BUNDLE_BUDGET_RUN_ID
  if (!runId || !/^[a-f0-9]{32}$/.test(runId)) return
  const root = serializerContext.options.serverRoot ?? serializerContext.options.projectRoot
  let target
  try {
    const { shapeContext, CONTEXT_FILE } = require('./productionBundleEvidence')
    const context = shapeContext(JSON.parse(readBounded(path.join(root, CONTEXT_FILE))))
    if (context.run_id !== runId || context.source_dirty || !context.layout.canonical
        || context.layout.project_root !== fs.realpathSync(root)
        || context.flags.METRAVEL_WEB_OUTPUT !== 'server'
        || context.flags.NODE_ENV !== 'production' || context.flags.EXPO_WEB_BUILD_MINIFY !== 'true') return
    target = sidecarPath(root, runId)
    if (typeof verified === 'string') invalid(verified)
    if (!verified || !plan) invalid('serialization inputs not proven unchanged')
    if (fs.existsSync(`${target}.invalid`)) return
    const graph = capturePackingGraph(plan, { projectRoot: root, dependencyRoot: context.layout.dependency_root }, assets)
    const receipt = { ...contextIdentity(context), graph }
    const bytes = Buffer.from(JSON.stringify(receipt) + '\n')
    try { fs.writeFileSync(target, bytes, { mode: 0o600, flag: 'wx' }) }
    catch (error) {
      if (error.code !== 'EEXIST' || !readBounded(target).equals(bytes)) invalid('conflicting capture for run')
    }
  } catch (error) {
    // Never print underlying path/dependency/code or override the real gate.
    const code = error instanceof CaptureUnavailable && Object.hasOwn(REASONS, error.reason)
      ? REASONS[error.reason] : 'UNEXPECTED_CAPTURE_FAILURE'
    if (target) {
      try { fs.writeFileSync(`${target}.invalid`, 'unavailable\n', { mode: 0o600, flag: 'wx' }) } catch { /* optional diagnostic */ }
    }
    console.warn(`[granular-chunks] selected packing reference unavailable: ${code}`)
  }
}

function archivePackingReference(worktree, archive, context, report, exitCode) {
  if (!context || Number(exitCode) !== 0 || report?.verdict !== 'pass' || report.measurement_status !== 'complete'
      || report.sha !== context.source_sha || report.build_run_id !== context.run_id) return null
  try {
    const source = sidecarPath(worktree, context.run_id)
    if (fs.existsSync(`${source}.invalid`)) return null
    const bytes = readBounded(source)
    const record = JSON.parse(bytes)
    const exactKeys = (value, keys) => value && typeof value === 'object' && !Array.isArray(value)
      && JSON.stringify(sorted(Object.keys(value))) === JSON.stringify(sorted(keys))
    const hex = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
    const ids = (value) => Array.isArray(value) && value.every(hex) && new Set(value).size === value.length
    const expected = contextIdentity(context)
    if (!exactKeys(record, [...Object.keys(expected), 'graph'])
        || Object.entries(expected).some(([key, value]) => record[key] !== value)) return null
    const graph = record.graph
    if (!exactKeys(graph, ['schema', 'entries', 'modules', 'atoms', 'groups']) || graph.schema !== SCHEMA
        || !Array.isArray(graph.entries) || graph.entries.length > LIMIT.entries
        || !Array.isArray(graph.modules) || graph.modules.length > LIMIT.modules
        || !Array.isArray(graph.atoms) || graph.atoms.length > LIMIT.modules
        || !Array.isArray(graph.groups) || graph.groups.length > LIMIT.chunks
        || !graph.entries.every(row => exactKeys(row, ['id', 'kind']) && hex(row.id) && ['initial', 'dynamic'].includes(row.kind))
        || !graph.modules.every(row => exactKeys(row, ['id', 'signature', 'bytes', 'seedable']) && hex(row.id) && hex(row.signature)
          && Number.isSafeInteger(row.bytes) && row.bytes >= 0 && typeof row.seedable === 'boolean')
        || !graph.atoms.every(row => exactKeys(row, ['id', 'owners', 'modules']) && hex(row.id) && ids(row.owners) && ids(row.modules))
        || !graph.groups.every(row => exactKeys(row, ['id', 'placement', 'requiredBy', 'modules', 'serialized'])
          && hex(row.id) && hex(row.serialized) && ids(row.placement) && ids(row.requiredBy) && ids(row.modules))) return null
    const entries = new Set(graph.entries.map(row => row.id))
    const modules = new Map(graph.modules.map(row => [row.id, row.signature]))
    if (entries.size !== graph.entries.length || modules.size !== graph.modules.length) return null
    const partition = (rows) => {
      const members = rows.flatMap(row => row.modules)
      return members.length === modules.size && new Set(members).size === modules.size && members.every(id => modules.has(id))
    }
    if (!partition(graph.atoms) || !partition(graph.groups)
      || !graph.atoms.every(row => row.owners.every(id => entries.has(id))
        && row.id === digest('atom', [row.owners, row.modules.map(id => modules.get(id))]))
      || !graph.groups.every(row => [...row.placement, ...row.requiredBy].every(id => entries.has(id))
        && row.id === digest('group', [row.placement, row.requiredBy, row.modules]))) return null
    const target = 'granular-packing-reference.json'
    // Re-serialize the strictly whitelisted graph, never archive an arbitrary
    // raw sidecar (including unknown fields or trailing bytes).
    const portable = Buffer.from(JSON.stringify(record) + '\n')
    fs.writeFileSync(path.join(archive, target), portable, { mode: 0o600, flag: 'wx' })
    return { file: target, bytes: portable.length, sha256: createHash('sha256').update(portable).digest('hex') }
  } catch { return null }
}

module.exports = { SCHEMA, LIMIT, capturePackingGraph, captureSelectedPacking, archivePackingReference }
