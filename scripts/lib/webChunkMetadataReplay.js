'use strict'

// Replay only logical descriptor slots from a fully verified accepted variant.
// Current filenames and the current codec's expansion remain authoritative.
const { createPathIdentity } = require('./granularPackingReference')
const { validateRegistry } = require('./webChunkMetadataRuntime')
const MAX_ROWS = 50000
const MAX_CARRIERS = 1024
const JS_PREFIX = '_expo/static/js/web/'
const contexts = new WeakMap()
const plans = new WeakMap()
const isIdentity = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const fail = () => { throw new Error('Invalid stable async descriptor reference') }
const need = value => { if (!value) fail() }
const sortedKey = values => JSON.stringify([...values].sort())
const unique = values => new Set(values).size === values.length

function semantic(entries) {
  need(entries.length > 0 && entries.length <= MAX_ROWS)
  need(entries.every(([id, carriers]) => isIdentity(id) && Array.isArray(carriers) && carriers.length > 0))
  need(unique(entries.map(([id]) => id)))
  if (entries.some(([, carriers]) => carriers.some(carrier => carrier === null))) return null
  return JSON.stringify([...entries].sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0))
}

// A logical carrier's owner-entry identities distinguish even same-basename
// route chunks. Member sets prove the mapping, not the carrier identity: code
// in a carrier can change while its logical placement remains the same.
function carrierMembership(groups) {
  need(Array.isArray(groups) && groups.length > 0 && groups.length <= MAX_CARRIERS)
  const byMembers = new Map(), allMembers = new Set(), placements = new Set()
  for (const { modules, placement } of groups) {
    need(Array.isArray(modules) && modules.length && modules.every(isIdentity) && unique(modules))
    need(Array.isArray(placement) && placement.length && placement.every(isIdentity) && unique(placement))
    const members = sortedKey(modules), carrier = sortedKey(placement)
    need(!byMembers.has(members) && !placements.has(carrier))
    byMembers.set(members, carrier); placements.add(carrier)
    for (const id of modules) { need(!allMembers.has(id)); allMembers.add(id) }
  }
  need(allMembers.size <= MAX_ROWS)
  return ids => {
    need(Array.isArray(ids) && ids.every(isIdentity) && unique(ids))
    const planned = ids.filter(id => allMembers.has(id))
    if (!planned.length) return null // independently known nonplanned content
    need(planned.length === ids.length)
    const result = byMembers.get(sortedKey(ids))
    need(result !== undefined)
    return result
  }
}

// Passed only the same actual JS buffers already hash- and factory-verified
// by the accepted lineage loader. No archive search, mutable cache or URL seed.
function acceptedReference(files, graph, liveRows) {
  need(Array.isArray(files) && files.length > 0 && files.length <= MAX_CARRIERS)
  const identity = new Map(liveRows.map(row => [row.id, row.identity]))
  need(identity.size === liveRows.length && identity.size <= MAX_ROWS && unique([...identity.values()]))
  const classify = carrierMembership(graph.groups)
  const byName = new Map()
  const sources = []
  for (const file of files) {
    need(typeof file.name === 'string' && file.name.startsWith(JS_PREFIX) && !byName.has(file.name))
    need(Buffer.isBuffer(file.bytes) && Array.isArray(file.ids))
    const ids = file.ids.map(id => identity.get(id))
    need(ids.every(isIdentity))
    byName.set(file.name, ids)
    sources.push(file.bytes.toString('utf8'))
  }
  // Lazy require avoids a module cycle: the artifact parser uses codec.
  const table = require('./webChunkMetadataArtifact').registryFromSources(sources)
  need(table && table.m.length <= MAX_ROWS && table.f.length <= MAX_CARRIERS && table.c.length <= MAX_ROWS)
  validateRegistry(table)
  const targets = table.f.map(url => {
    need(typeof url === 'string' && /^\/_expo\/static\/js\/web\/[^/?#\\]+\.js$/.test(url))
    const ids = byName.get(url.slice(1))
    need(ids !== undefined)
    return classify(ids)
  })
  const rows = [], seen = new Set()
  for (const [slot,map] of table.m.entries()) {
    const key = semantic(Object.entries(map).map(([id,closure]) => [
      identity.get(Number(id)), table.c[closure].map(file => targets[file]),
    ]))
    if (key === null) continue
    need(!seen.has(key)); seen.add(key)
    rows.push(Object.freeze([key,slot]))
  }
  return Object.freeze({ prefix:table.p, count:table.m.length, rows:Object.freeze(rows) })
}

// Keep all feasible old slots. A dense table has no room for an old slot
// outside its new cardinality. Removed or changed maps free their slots;
// no fake records, holes, tombstones, extra files or stale URLs.
function descriptorOrder(keys, current, previous) {
  need(Array.isArray(keys) && keys.length <= MAX_ROWS && unique(keys))
  need(previous && Number.isSafeInteger(previous.count) && previous.count >= 0 && previous.count <= MAX_ROWS)
  need(Array.isArray(previous.rows) && previous.rows.length <= previous.count)
  const old = new Map(), oldSlots = new Set()
  for (const row of previous.rows) {
    need(Array.isArray(row) && row.length === 2)
    const [key,slot] = row
    need(typeof key === 'string' && Number.isSafeInteger(slot) && slot >= 0 && slot < previous.count
      && !old.has(key) && !oldSlots.has(slot))
    old.set(key,slot); oldSlots.add(slot)
  }
  const slots = new Array(keys.length).fill(null), fill = [], seen = new Set()
  let retained = 0, outOfRange = 0, unsupported = 0
  for (const key of keys) {
    need(current.has(key))
    const meaning = current.get(key)
    if (meaning === null) unsupported++
    else { need(typeof meaning === 'string' && !seen.has(meaning)); seen.add(meaning) }
    const slot = old.get(meaning)
    if (slot === undefined || slot >= slots.length) {
      if (slot !== undefined) outOfRange++
      fill.push(key)
      continue
    }
    need(slots[slot] === null)
    slots[slot] = key; retained++
  }
  let cursor = 0
  for (const [slot,key] of slots.entries()) if (key === null) slots[slot] = fill[cursor++]
  need(cursor === fill.length && slots.every(key => typeof key === 'string') && unique(slots))
  return { keys:slots, retained, outOfRange, unsupported }
}

function candidateReplay(plan, roots, reference) {
  const identity = createPathIdentity(roots.projectRoot, roots.dependencyRoot)
  const entries = plan.entryPoints.map(entry => identity(entry.module.path))
  need(entries.length > 0 && entries.length <= MAX_CARRIERS && unique(entries))
  const groups = plan.chunks.map(atom => {
    need(typeof atom.ownerEntries === 'bigint' && atom.ownerEntries > 0n && atom.ownerEntries >> BigInt(entries.length) === 0n)
    return {
      placement:entries.filter((_,index) => (atom.ownerEntries & (1n << BigInt(index))) !== 0n),
      modules:[...atom.modules].map(module => identity(module.path)),
    }
  })
  const classify = carrierMembership(groups), cached = new WeakMap()
  const carrier = target => {
    if (!cached.has(target)) {
      need(target.deps instanceof Set)
      cached.set(target, classify([...target.deps].map(module => identity(module.path))))
    }
    return cached.get(target)
  }
  return {
    reference, identity,
    semanticMap(record) {
      return semantic(Object.entries(record.paths).map(([id,targets]) => [
        record.pathIdentities[id], targets.map(carrier),
      ]))
    },
  }
}

// The ordinary plan loader has already verified the accepted graph and both
// variants. Carry its selected reference through the exact plan identity only.
function rememberPlan(plan, selected) {
  if (selected?.descriptorReference) plans.set(plan, selected)
  return plan
}
function replayForPlan(plan) { return plans.get(plan) }
async function serializeWithReplay(plan, context, priorities, selected, serialize) {
  const invoke = () => priorities === undefined ? serialize(plan, context) : serialize(plan, context, priorities)
  if (!selected) return invoke()
  need(!contexts.has(context) && selected.roots && selected.descriptorReference)
  contexts.set(context, candidateReplay(plan, selected.roots, selected.descriptorReference))
  try { return await invoke() }
  finally { contexts.delete(context) }
}
function replayForContext(context) { return contexts.get(context) }

module.exports = {
  acceptedReference, descriptorOrder, candidateReplay, rememberPlan, replayForPlan,
  serializeWithReplay, replayForContext,
}
