'use strict'

// #5353 evidence only. No allocator replacement, no runtime ID changes, no
// activation or automatic enrollment from a successful capture.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { parse } = require('@babel/parser')
const { isResolvedDependency } = require('@expo/metro/metro/lib/isResolvedDependency')
const packing = require('./granularPackingReference')
const SCHEMA = 'granular-numeric-id-evidence-v1'
const REPLAY_SCHEMA = 'granular-numeric-id-replay-evidence-v1'
const MAX_IDS = 65536
const MAX_BYTES = 8 * 1024 * 1024
const MAX_ASSET_BYTES = 64 * 1024 * 1024
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const hex = (v, n) => typeof v === 'string' && v.length === n && /^[a-f0-9]+$/.test(v)
const assert = (condition) => { if (!condition) throw new Error('Unverified numeric ID evidence') }
const exact = (obj, keys) => obj && typeof obj === 'object' && !Array.isArray(obj)
  && JSON.stringify(Object.keys(obj).sort()) === JSON.stringify([...keys].sort())
const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b)
const numeric = (id) => Number.isSafeInteger(id) && id >= 0 && id < MAX_IDS
// These scripts are fixed names in the pinned Expo/Metro serializer and the
// existing webChunkMetadataCodec. Never hash arbitrary relative/weak names.
const special = new Set(['__prelude__', 'metravel-chunk-metadata', 'expo-chunk-completion'])
function idFor(roots) {
  const identity = packing.createPathIdentity(roots.projectRoot, roots.dependencyRoot)
  return file => special.has(file) ? hash(JSON.stringify([SCHEMA, 'script', file])) : identity(file)
}
function describeIds(ids, roots) {
  assert(ids instanceof Map && ids.size > 0 && ids.size <= MAX_IDS)
  const identity = idFor(roots)
  const rows = [...ids].map(([file,id]) => {
    assert(numeric(id))
    return { identity: identity(file), id }
  }).sort((a,b) => a.id - b.id)
  // Ordinary scoped allocation is contiguous. Aliases may not collapse two
  // distinct assigned paths even if their physical dependency root is proven.
  assert(rows.every((row,index) => row.id === index)
    && new Set(rows.map(row => row.identity)).size === rows.length)
  return rows
}
function expectedDeps(module, ids) {
  return [...module.dependencies.values()].map(dependency => {
    if (!isResolvedDependency(dependency)) return null
    const target = dependency.absolutePath ?? (dependency.data.data.isOptional ? dependency.data.name : undefined)
    assert(ids.has(target))
    return ids.get(target)
  })
}
function numericValue(node) {
  if (node?.type === 'NullLiteral') return null
  assert(node?.type === 'NumericLiteral' && numeric(node.value))
  return node.value
}
function actualDeps(node, count) {
  if (node?.type === 'ArrayExpression') {
    assert(node.elements.length === count)
    return node.elements.map(numericValue)
  }
  assert(node?.type === 'ObjectExpression')
  const slots = new Map()
  for (const prop of node.properties) {
    assert(prop.type === 'ObjectProperty' && !prop.computed)
    const key = prop.key.type === 'Identifier' ? prop.key.name : String(prop.key.value)
    if (key === 'paths') continue // async filenames/codec independently verified by #5344
    assert(/^(?:0|[1-9][0-9]*)$/.test(key) && Number(key) < count && !slots.has(Number(key)))
    slots.set(Number(key), numericValue(prop.value))
  }
  assert(slots.size === count)
  return Array.from({ length: count }, (_,index) => slots.get(index))
}
// Cross-check the sealed allocator against the actual elected JS factory
// definitions and resolved dependency slots. Parse AST, not digit searches.
// A source with a different wrapper shape is unavailable, not guessed.
function verifyEmittedFactories(assets, serializerContext, ids, workerEntries = [], onFactory) {
  const pre = new Map(serializerContext.preModules.map(module => [module.path, module]))
  const modules = new Map([...serializerContext.graph.dependencies.values(), ...pre.values()].map(module => [module.path, module]))
  const byId = new Map([...modules].flatMap(([file,module]) => ids.has(file) ? [[ids.get(file), module]] : []))
  const isFactory = module => module?.output?.some(output => output.type.startsWith('js/module'))
  const assetsJs = assets.filter(asset => asset.type === 'js')
  assert(assetsJs.length > 0 && assetsJs.length <= 1024)
  let total = 0
  let count = 0
  const emitted = new Set()
  const applicationEmitted = new Set()
  const workerPaths = new Set(workerEntries.map(module => module.path))
  assert(workerPaths.size === workerEntries.length)
  // The pinned serializer materializes one sealed registry per worker
  // entry (multiple entries may share a registry). A worker entry present
  // in two assets is ambiguous evidence, not permission for duplicates.
  const workerAssets = new Set()
  for (const workerPath of workerPaths) {
    const matches = assetsJs.filter(asset => Array.isArray(asset.metadata?.modulePaths)
      && asset.metadata.modulePaths.includes(workerPath))
    assert(matches.length === 1)
    workerAssets.add(matches[0])
  }
  for (const asset of assetsJs) {
    assert(typeof asset.source === 'string' && Array.isArray(asset.metadata?.modulePaths))
    total += Buffer.byteLength(asset.source, 'utf8')
    assert(total <= MAX_ASSET_BYTES)
    const worker = workerAssets.has(asset)
    const expected = new Set()
    for (const file of asset.metadata.modulePaths) {
      assert(modules.has(file) && ids.has(file))
      if (isFactory(modules.get(file))) expected.add(ids.get(file))
    }
    const seen = new Set()
    const factories = onFactory ? [] : null
    const check = (node) => {
      if (node?.type === 'SequenceExpression') { node.expressions.forEach(check); return }
      if (node?.type !== 'CallExpression' || node.callee?.type !== 'Identifier' || node.callee.name !== '__d') return
      assert((node.arguments.length === 2 || node.arguments.length === 3) && node.arguments[0]?.type === 'FunctionExpression')
      const id = numericValue(node.arguments[1])
      const module = byId.get(id)
      assert(isFactory(module) && !seen.has(id) && (expected.has(id) || pre.has(module.path)))
      const deps = expectedDeps(module, ids)
      // Pinned non-dev Metro omits an empty dependency map. A two-argument
      // factory is valid only when the authoritative module has no slots.
      if (node.arguments.length === 2) assert(deps.length === 0)
      else assert(equal(actualDeps(node.arguments[2], deps.length), deps))
      // Sealed worker registries legitimately repeat factories. The main
      // application must not contain a second definition of an ID.
      if (!worker) {
        assert(!applicationEmitted.has(id))
        applicationEmitted.add(id)
      }
      factories?.push([id,deps])
      seen.add(id); emitted.add(id); count += 1
      assert(count <= MAX_IDS * 4)
    }
    const ast = parse(asset.source, { sourceType: 'script', attachComment: false })
    for (const statement of ast.program.body) if (statement.type === 'ExpressionStatement') check(statement.expression)
    assert([...expected].every(id => seen.has(id)))
    onFactory?.(factories)
  }
  assert(emitted.size > 0)
  return { emittedFactoryCount: count, uniqueFactoryCount: emitted.size }
}

// Compare the authoritative serialized factory/dependency map with the final
// client export after its ordinary loader-metadata and cache-bust transforms.
// Ignore only "paths" (already independently guarded), not dependency IDs.
function factoryFingerprint(groups) {
  // Renamed assets are allowed, but factories may not move across registry
  // boundaries. A sorted multiset of nonempty asset digests also retains
  // duplicate worker registry groups and distinguishes regrouped slots.
  const digests = groups.filter(group => group.length > 0)
    .map(group => hash(JSON.stringify(group.map(row => JSON.stringify(row)).sort())))
  return hash(JSON.stringify(digests.sort()))
}

function inspectFinalFactories(buffers, liveRows, onGroup) {
  const allowed = new Set(liveRows.map(row => row.id))
  const groups = [], all = new Set()
  let total = 0, count = 0
  assert(buffers.length > 0 && buffers.length <= 1024)
  for (const bytes of buffers) {
    total += bytes.length
    assert(total <= MAX_ASSET_BYTES)
    const seen = new Set(), rows = []
    const check = node => {
      if (node?.type === 'SequenceExpression') { node.expressions.forEach(check); return }
      if (node?.type !== 'CallExpression' || node.callee?.type !== 'Identifier' || node.callee.name !== '__d') return
      assert([2,3].includes(node.arguments.length) && node.arguments[0]?.type === 'FunctionExpression')
      const id = numericValue(node.arguments[1])
      assert(allowed.has(id) && !seen.has(id))
      const map = node.arguments[2]
      let deps = []
      if (node.arguments.length === 3) {
        const length = map?.type === 'ArrayExpression' ? map.elements.length
          : map?.type === 'ObjectExpression' ? map.properties.filter(prop => {
            const key = prop.key?.type === 'Identifier' ? prop.key.name : String(prop.key?.value)
            return key !== 'paths'
          }).length : -1
        assert(length >= 0)
        deps = actualDeps(map, length)
      }
      assert(deps.every(dep => dep === null || allowed.has(dep)))
      rows.push([id, deps]); all.add(id); seen.add(id)
      assert(++count <= MAX_IDS * 4)
    }
    const ast = parse(bytes.toString('utf8'), { sourceType: 'unambiguous', attachComment: false })
    for (const statement of ast.program.body) if (statement.type === 'ExpressionStatement') check(statement.expression)
    onGroup?.(rows.map(row => row[0]))
    groups.push(rows)
  }
  assert(all.size > 0)
  return { emittedFactoryCount: count, uniqueFactoryCount: all.size, factorySha256: factoryFingerprint(groups) }
}

function emissionFile(root, run) {
  assert(hex(run,32))
  return path.join(root,'.codex-temp/deploy',`granular-numeric-emission-${run}.json`)
}

function validRows(rows) {
  return Array.isArray(rows) && rows.length > 0 && rows.length <= MAX_IDS
    && rows.every((row,index) => exact(row,['identity','id']) && hex(row.identity,64) && row.id === index)
    && new Set(rows.map(row => row.identity)).size === rows.length
}
function validCounts(record, maxLive) {
  return Number.isSafeInteger(record.uniqueFactoryCount) && record.uniqueFactoryCount > 0 && record.uniqueFactoryCount <= maxLive
    && Number.isSafeInteger(record.emittedFactoryCount) && record.emittedFactoryCount >= record.uniqueFactoryCount
    && record.emittedFactoryCount <= MAX_IDS * 4
}
function validateBaselineNumericLedger(record, identity, graph, graphSha256) {
  if (!exact(record,['schema',...Object.keys(identity),'graphSha256','rows','emittedFactoryCount','uniqueFactoryCount'])
      || record.schema !== SCHEMA || !Object.entries(identity).every(([key,value]) => record[key] === value)
      || record.graphSha256 !== graphSha256 || !validRows(record.rows) || !validCounts(record, record.rows.length)) return false
  const identities = new Set(record.rows.map(row => row.identity))
  return packing.isPackingGraphValid(graph) && graph.modules.every(module => identities.has(module.id))
}
function validateReplayNumericLedger(record, identity, graph, graphSha256) {
  if (!exact(record,['schema',...Object.keys(identity),'graphSha256','rows','liveRows','tombstones',
    'baselineSize','referenceSha256','referenceSource','appendedCount','emittedFactoryCount','uniqueFactoryCount'])
      || record.schema !== REPLAY_SCHEMA || !Object.entries(identity).every(([key,value]) => record[key] === value)
      || record.graphSha256 !== graphSha256 || !hex(record.referenceSha256,64) || !hex(record.referenceSource,40)
      || !validRows(record.rows) || !Number.isSafeInteger(record.baselineSize) || record.baselineSize < 1
      || !Number.isSafeInteger(record.appendedCount) || record.appendedCount < 0
      || record.appendedCount > require('./granularStableNumericPlan').MAX_EXPERIMENT_APPEND
      || record.rows.length !== record.baselineSize + record.appendedCount
      || !Array.isArray(record.liveRows) || !record.liveRows.length || record.liveRows.length > record.rows.length
      || !record.liveRows.every((row,index) => exact(row,['identity','id']) && numeric(row.id)
        && row.identity === record.rows[row.id]?.identity && (index === 0 || record.liveRows[index-1].id < row.id))
      || !validCounts(record, record.liveRows.length)) return false
  const liveIds = new Set(record.liveRows.map(row => row.id))
  const tombstones = record.rows.filter(row => !liveIds.has(row.id)).map(row => row.id)
  if (!equal(record.tombstones, tombstones) || tombstones.some(id => id >= record.baselineSize)) return false
  const identities = new Set(record.liveRows.map(row => row.identity))
  return packing.isPackingGraphValid(graph) && graph.modules.every(module => identities.has(module.id))
}
function fileFor(root,run) {
  assert(hex(run,32))
  return path.join(root,'.codex-temp/deploy',`granular-numeric-ids-${run}.json`)
}
function invalidate(file) {
  // A later allocation invalidates the previously sealed scope, not the
  // export. Delete the receipt or retain a separate invalid marker.
  try { fs.writeFileSync(file + '.invalid','unavailable\n',{ mode: 0o600, flag:'wx' }) } catch { /* try delete */ }
  try { fs.unlinkSync(file) } catch { /* marker authoritative if already absent */ }
}
function captureNumericIdEvidence({ root, context, serializerContext, plan, assets, graph, graphSha256, recordedIds }) {
  let target
  let phase = 'SCOPE'
  try {
    target = fileFor(root, context.run_id)
    assert(!fs.existsSync(target + '.invalid'))
    const recorded = recordedIds?.()
    const { mode, policy } = require('./granularNumericReleasePolicy').resolveNumericReplayMode(root)
    const replay = serializerContext.options.unstable_getWebIdReplayEvidence?.(recorded)
    // An explicitly requested but unavailable experiment may use the legacy
    // allocator. Never mislabel that run as a new ordinary anchor capture.
    if (mode !== 'legacy' && !replay) {
      invalidate(target)
      console.warn('[granular-chunks] requested numeric replay was not primed')
      return
    }
    const seal = serializerContext.options.unstable_sealWebIdEvidence
    assert(typeof seal === 'function')
    const ids = seal(recorded, () => invalidate(target))
    assert(ids instanceof Map && hex(graphSha256,64))
    phase = 'PORTABLE_MAP'
    const roots = { projectRoot: root, dependencyRoot: context.layout.dependency_root }
    const numericIdentity = idFor(roots)
    const liveRows = replay
      ? [...ids].map(([file,id]) => ({ identity: numericIdentity(file), id })).sort((a,b) => a.id-b.id)
      : describeIds(ids, roots)
    const known = new Set(liveRows.map(row => row.identity))
    assert(graph.modules.every(module => known.has(module.id)))
    phase = 'EMITTED_FACTORIES'
    const factories = mode === 'stable' ? [] : null
    const emitted = verifyEmittedFactories(assets, serializerContext, ids, plan.workerEntries,
      factories ? group => factories.push(group) : undefined)
    phase = 'SIDECAR'
    const identity = packing.contextIdentity(context)
    const receipt = replay
      ? { schema: REPLAY_SCHEMA, ...identity, graphSha256, rows: replay.ledgerRows, liveRows,
          tombstones: replay.tombstones, baselineSize: replay.baselineSize, referenceSha256: replay.referenceSha256,
          referenceSource: replay.referenceSource, appendedCount: replay.appendedCount, ...emitted }
      : { schema: SCHEMA, ...identity, graphSha256, rows: liveRows, ...emitted }
    assert(replay ? validateReplayNumericLedger(receipt, identity, graph, graphSha256)
      : validateBaselineNumericLedger(receipt, identity, graph, graphSha256))
    const bytes = Buffer.from(JSON.stringify(receipt) + '\n')
    assert(bytes.length <= MAX_BYTES && !fs.existsSync(target + '.invalid'))
    fs.writeFileSync(target, bytes, { mode: 0o600, flag: 'wx' })
    if (factories) {
      assert(replay && policy && factories.reduce((count,group) => count + group.length,0) === emitted.emittedFactoryCount)
      const emission = { schema: 'stable-numeric-emission-v1', ...identity, graphSha256,
        ledgerSha256: hash(bytes), policySha256: policy.sha256, factorySha256: factoryFingerprint(factories), ...emitted }
      fs.writeFileSync(emissionFile(root,context.run_id), JSON.stringify(emission) + '\n', { mode: 0o600, flag: 'wx' })
    }
    console.info(replay ? '[granular-chunks] sealed numeric ID replay evidence captured' : '[granular-chunks] sealed numeric ID evidence captured')
  } catch {
    if (target) invalidate(target)
    console.warn(`[granular-chunks] sealed numeric ID evidence unavailable: ${phase}`)
  }
}
function archiveNumericIdEvidence(worktree, archive, context, graphReference) {
  try {
    const source = fileFor(worktree,context.run_id)
    assert(!fs.existsSync(source + '.invalid'))
    const stat = fs.lstatSync(source)
    assert(stat.isFile() && stat.size <= MAX_BYTES)
    const bytes = fs.readFileSync(source)
    assert(bytes.length === stat.size)
    const record = JSON.parse(bytes)
    const identity = packing.contextIdentity(context)
    const graph = JSON.parse(fs.readFileSync(path.join(archive,graphReference.file),'utf8')).graph
    const replay = record.schema === REPLAY_SCHEMA
    assert(replay ? validateReplayNumericLedger(record, identity, graph, graphReference.sha256)
      : validateBaselineNumericLedger(record, identity, graph, graphReference.sha256))
    const portable = Buffer.from(JSON.stringify(record) + '\n')
    const file = replay ? 'granular-numeric-id-replay-evidence.json' : 'granular-numeric-id-evidence.json'
    fs.writeFileSync(path.join(archive,file),portable,{ mode:0o600, flag:'wx' })
    return { file, bytes: portable.length, sha256:hash(portable), ...(replay ? { replay: true } : {}) }
  } catch { return null }
}
module.exports = { numericPathIdentity: idFor, describeIds, verifyEmittedFactories, captureNumericIdEvidence, archiveNumericIdEvidence, validateBaselineNumericLedger, validateReplayNumericLedger, inspectFinalFactories, factoryFingerprint, emissionFile }
