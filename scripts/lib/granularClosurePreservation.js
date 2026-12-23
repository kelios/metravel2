'use strict'

// Pure, inactive comparison of genuinely serialized complete plans. The
// caller must admit the prior archive through numeric lineage and the captured
// planner receipt before supplying this data. No path, source scope or count
// may be inferred from the ordinary candidate or exported HTML.
const { isPackingGraphValid, LIMIT } = require('./granularPackingReference')
const { validateRows } = require('./granularEagerProvenance')
const { createHash } = require('node:crypto')
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const sorted = values => [...values].sort()
const MAX_TRIALS = 3
class PreservationDeclined extends Error {}

function createClosurePreservationObjective({ priorGraph, priorRoutes, scopeIds, mandatoryLayoutGroups = [] }) {
  let work = 0, trials = 0
  const charge = count => {
    work += count
    if (!Number.isSafeInteger(work) || work > LIMIT.edges) throw new PreservationDeclined('work-bound')
  }
  const fail = reason => ({ eligible: false, reason, work, trials })
  const check = (condition, reason) => { if (!condition) throw new PreservationDeclined(reason) }
  const inspect = (graph, routes) => {
    check(isPackingGraphValid(graph) && Buffer.byteLength(JSON.stringify(graph)) <= LIMIT.bytes, 'invalid graph')
    // A single shared bitset per disjoint atom/group. Count every admitted
    // membership; do not make O(entries*modules) arrays of factory IDs.
    const bits = new Map(graph.entries.map((entry, index) => [entry.id, 1n << BigInt(index)]))
    const mask = ids => {
      charge(ids.length)
      return ids.reduce((value, id) => value | bits.get(id), 0n)
    }
    const raw = new Map(), delivered = new Map(), groupOf = new Map()
    const requests = new Map(graph.entries.map(entry => [entry.id, 0]))
    const modules = new Map(graph.modules.map(row => [row.id, row]))
    const groupsByPlacement = new Map()
    for (const atom of graph.atoms) {
      const owned = mask(atom.owners)
      check(owned !== 0n && atom.modules.length > 0, 'empty atom')
      charge(atom.modules.length)
      for (const id of atom.modules) raw.set(id, owned)
    }
    for (const group of graph.groups) {
      const receiving = mask(group.requiredBy)
      charge(group.modules.length + group.placement.length)
      check(receiving !== 0n && group.modules.length > 0, 'empty group')
      const key = JSON.stringify(group.placement)
      check(!groupsByPlacement.has(key), 'duplicate placement')
      groupsByPlacement.set(key, group)
      for (const id of group.modules) {
        check((raw.get(id) & receiving) === raw.get(id), 'missing required module')
        delivered.set(id, receiving)
        groupOf.set(id, group)
      }
      for (const id of group.requiredBy) requests.set(id, requests.get(id) + 1)
    }
    // A valid opaque graph partition alone does not prove that the candidate
    // kept a raw atom whole. Independently reject any spread across carriers.
    for (const atom of graph.atoms) {
      charge(atom.modules.length)
      const carrier = groupOf.get(atom.modules[0])
      check(atom.modules.every(id=>groupOf.get(id)===carrier),'split raw atom')
    }
    const initial = graph.entries.filter(entry => entry.kind === 'initial')
    check(initial.length === 1 && groupsByPlacement.has(JSON.stringify([initial[0].id])), 'initial carrier absent')
    const initialGroup = groupsByPlacement.get(JSON.stringify([initial[0].id]))
    check(initialGroup.modules.includes(initial[0].id), 'initial owner absent')
    charge(routes.length)
    // Includes exact route identity/coverage aliases, hard pin and independent
    // recount from genuine final groups. Never use HTML request counts here.
    validateRows(graph, routes)
    check(routes.every(row => row.comparable_key), 'ambiguous route')
    return { graph, routes, bits, raw, delivered, modules, groupOf, requests, groupsByPlacement }
  }
  const routeStructure = row => [row.id,row.key,row.source_entries,row.delivery_entries,row.layout_entries,
    row.shadowed_aliases,row.lazy_links,row.hard_pin]
  const compareRoutes = (old, next) => {
    check(old.length === next.length, 'route inventory changed')
    for (let index = 0; index < old.length; index++) {
      charge(1)
      check(equal(routeStructure(old[index]),routeStructure(next[index])), 'route coverage changed')
    }
  }
  let previous, scope, mandatory, priorDigest
  try {
    check(Array.isArray(scopeIds) && scopeIds.length <= LIMIT.modules && new Set(scopeIds).size === scopeIds.length
      && scopeIds.every(id => /^[a-f0-9]{64}$/.test(id)), 'invalid source scope')
    scope = new Set(scopeIds)
    previous = inspect(priorGraph,priorRoutes)
    priorDigest = digest([priorGraph,priorRoutes])
    charge(priorRoutes.reduce((sum,row) => sum + row.layout_entries.length,0))
    const layouts = new Set(priorRoutes.flatMap(row => row.layout_entries))
    check(Array.isArray(mandatoryLayoutGroups) && mandatoryLayoutGroups.length <= LIMIT.chunks, 'invalid mandatory carriers')
    mandatory = new Map()
    for (const row of mandatoryLayoutGroups) {
      // The planner must supply these from its actual deterministic
      // *pre-optional-packing* layout anchor, not from either final graph.
      check(Array.isArray(row.placement) && row.placement.length === 1 && layouts.has(row.placement[0])
        && Array.isArray(row.modules) && row.modules.length <= LIMIT.modules
        && equal(row.modules,sorted(new Set(row.modules))), 'invalid mandatory layout carrier')
      charge(row.modules.length + 1)
      const key = JSON.stringify(row.placement)
      check(!mandatory.has(key), 'duplicate mandatory carrier')
      mandatory.set(key,new Set(row.modules))
    }
  } catch { return { compare: () => fail('unverified-prior-or-work-bound'), validateOrdinary: () => fail('unverified-prior-or-work-bound') } }

  let ordinary, ordinaryIdentity, ordinaryRowsIdentity, ordinaryDigest
  const historicalMask = (id, current) => {
    // All entries and their order must first match the prior graph. The old
    // foreign set is projected only by actual current requirements, never by
    // the ordinary packed result or a purported module owner from a path.
    if (!previous.modules.has(id)) return 0n
    return previous.delivered.get(id) & ~previous.raw.get(id) & ~current.raw.get(id)
  }
  const exactAnchorExtension = (id, current) => {
    if (previous.modules.has(id) || !scope.has(id)) return 0n
    const carrier = current.groupOf.get(id)
    const key = JSON.stringify(carrier.placement)
    const prior = previous.groupsByPlacement.get(key), minimum = mandatory.get(key)
    if (!prior || !minimum?.has(id) || !equal(prior.requiredBy,carrier.requiredBy)) return 0n
    // Only the exact prior placement, same actual receiving entries, all old
    // surviving members and genuine newly added scoped minimum-anchor members.
    // No other replacement/moved existing factory can be excused.
    charge(prior.modules.length + carrier.modules.length + minimum.size)
    const expected = new Set(prior.modules.filter(member => current.modules.has(member)))
    for (const member of minimum) {
      if (!current.modules.has(member)) return 0n
      if (!previous.modules.has(member)) {
        if (!scope.has(member)) return 0n
        expected.add(member)
      } else if (!expected.has(member)) return 0n
    }
    if (!equal(sorted(expected),carrier.modules)) return 0n
    return current.delivered.get(id) & ~current.raw.get(id)
  }
  // Check byte growth on each individual historically foreign factory.
  // A scoped changed path uses its genuine current emitted size; an unscoped
  // factory must not grow while foreign. No unrelated growth may hide behind
  // another factory's shrinkage. Exact foreign masks already prohibit moving
  // that factory to other entries; genuine new mandatory anchor members were
  // admitted by exactAnchorExtension, not by an unpublished ordinary plan.
  const validateHistoricalForeignBytes = checked => {
    for (const [id, received] of checked.delivered) {
      charge(1)
      if ((received & ~checked.raw.get(id)) === 0n) continue
      const old = previous.modules.get(id)
      if (!old || scope.has(id)) continue
      check(checked.modules.get(id).bytes <= old.bytes,'unscoped historical foreign byte growth')
    }
  }
  const drift = (checked, allowNewAnchors) => {
    let count = 0
    for (const [id, actual] of checked.delivered) {
      charge(1)
      const expected = historicalMask(id,checked) | (allowNewAnchors ? exactAnchorExtension(id,checked) : 0n)
      let diff = (actual & ~checked.raw.get(id)) ^ expected
      while (diff) { charge(1); count++; diff &= diff - 1n }
    }
    return count
  }
  const evaluate = (ordinaryGraph,ordinaryRoutes,candidateGraph,candidateRoutes,ordinaryOnly) => {
      if (++trials > MAX_TRIALS) return fail('trial-bound')
      try {
        check(digest([priorGraph,priorRoutes])===priorDigest,'prior receipt changed')
        if (!ordinary) {
          const inspected = inspect(ordinaryGraph,ordinaryRoutes)
          check(equal(previous.graph.entries,inspected.graph.entries),'entry inventory changed')
          compareRoutes(previous.routes,inspected.routes)
          // New/removal identity must be in exact reviewed source scope. A
          // signature change alone is not source authority (owner changes can
          // affect otherwise unchanged source). That does not buy foreign bytes.
          for (const id of previous.modules.keys()) {
            charge(1)
            check(inspected.modules.has(id) || scope.has(id),'unscoped removed identity')
            // Removed scoped modules cannot silently erase historical foreign
            // membership of another entry. A deliberate removal with foreign
            // impact needs separate exact release-specific evidence, not this
            // generic preservation experiment.
            if (!inspected.modules.has(id)) check((previous.delivered.get(id)&~previous.raw.get(id))===0n,'removed historical foreign factory')
          }
          for (const id of inspected.modules.keys()) {
            charge(1)
            check(previous.modules.has(id) || scope.has(id),'unscoped new identity')
          }
          ordinary = inspected
          ordinaryIdentity = ordinaryGraph
          ordinaryRowsIdentity = ordinaryRoutes
          ordinaryDigest = digest([ordinaryGraph,ordinaryRoutes])
        } else check(ordinaryGraph === ordinaryIdentity && ordinaryRoutes === ordinaryRowsIdentity
          && digest([ordinaryGraph,ordinaryRoutes])===ordinaryDigest,'ordinary baseline changed')
        const candidate = ordinaryOnly ? ordinary : inspect(candidateGraph,candidateRoutes)
        check(equal(ordinary.graph.entries,candidate.graph.entries) && equal(ordinary.graph.modules,candidate.graph.modules)
          && equal(ordinary.graph.atoms,candidate.graph.atoms),'candidate raw inputs changed')
        compareRoutes(previous.routes,candidate.routes)
        // An unpublished greedy plan can have fewer groups only because it
        // merged historically distinct deliveries. Require no increase over
        // the actual accepted partition, not that invalid greedy reduction.
        // Current hard/growth file caps still independently gate publication.
        check(candidate.graph.groups.length <= previous.graph.groups.length,'more chunks than prior')
        for (const [id, count] of candidate.requests) {
          charge(1)
          check(count <= previous.requests.get(id),'prior entry requests exceeded')
        }
        for (let index = 0; index < candidate.routes.length; index++) {
          charge(1)
          const row = candidate.routes[index]
          check(row.planner_requests <= previous.routes[index].planner_requests && row.planner_requests <= row.hard_pin,'prior planner route requests exceeded')
        }
        const remainingDrift = drift(candidate,true)
        check(remainingDrift === 0,'historical foreign membership not preserved')
        validateHistoricalForeignBytes(candidate)
        if (ordinaryOnly) return {eligible:true,reason:'ordinary-preserved',work,trials,ordinaryDrift:0,remainingDrift:0,
          ordinaryChunks:ordinary.graph.groups.length,candidateChunks:ordinary.graph.groups.length}
        const ordinaryDrift = drift(ordinary,true)
        // Retain ordinary on tie; candidate cannot just regain unshipped
        // ordinary request reductions without real delivery improvement.
        check(ordinaryDrift > remainingDrift,'no strict historical preservation gain')
        return { eligible: true, reason: 'strict-preservation', work, trials, ordinaryDrift, remainingDrift,
          ordinaryChunks: ordinary.graph.groups.length, candidateChunks: candidate.graph.groups.length }
      } catch (error) { return fail(error instanceof PreservationDeclined ? error.message : 'unverified-candidate') }
  }
  return {
    validateOrdinary: (graph,routes) => evaluate(graph,routes,graph,routes,true),
    compare: (ordinaryGraph,ordinaryRoutes,candidateGraph,candidateRoutes) => evaluate(ordinaryGraph,ordinaryRoutes,candidateGraph,candidateRoutes,false),
  }
}


// A candidate generator may only decline existing legal optional merges.
// It never supplies arbitrary placement keys or splits whole raw/current
// groups. Actual current mandatory layout minima must come from the planner
// before optional grouping. A crossing group has no label and stays whole.
function createHistoricalCarrierPermit(priorGraph, idFor, scopeIds, mandatoryLayoutGroups) {
  if (!isPackingGraphValid(priorGraph) || Buffer.byteLength(JSON.stringify(priorGraph)) > LIMIT.bytes) return null
  let work = 0
  const charge = count => {
    work += count
    if (work > LIMIT.edges) throw new PreservationDeclined('work-bound')
  }
  try {
    if (!Array.isArray(scopeIds) || scopeIds.length > LIMIT.modules || new Set(scopeIds).size !== scopeIds.length
        || !scopeIds.every(id=>/^[a-f0-9]{64}$/.test(id)) ||
        !Array.isArray(mandatoryLayoutGroups) || mandatoryLayoutGroups.length > LIMIT.chunks) return null
    const scope = new Set(scopeIds)
    const byMember = new Map(), byPlacement = new Map()
    for (const prior of priorGraph.groups) {
      charge(prior.modules.length + 1)
      byPlacement.set(JSON.stringify(prior.placement),prior)
      for (const id of prior.modules) byMember.set(id,prior.id)
    }
    const minimumNew = new Map()
    for (const minimum of mandatoryLayoutGroups) {
      if (!Array.isArray(minimum.placement) || !Array.isArray(minimum.modules) ||
          minimum.modules.length > LIMIT.modules) return null
      charge(minimum.modules.length + 1)
      const prior = byPlacement.get(JSON.stringify(minimum.placement))
      if (minimum.placement.length !== 1 || !prior || minimum.modules.some(id =>
       byMember.has(id) ? byMember.get(id) !== prior.id : !scope.has(id))) continue
      for (const id of minimum.modules) if (!byMember.has(id)) {
        if (minimumNew.has(id)) throw new PreservationDeclined('duplicate mandatory new identity')
        minimumNew.set(id,prior.id)
      }
    }
    const labels = new WeakMap()
    const label = group => {
      if (labels.has(group)) return labels.get(group)
      const modules = group.atoms ? group.atoms.flatMap(atom => [...atom.modules]) : [...group.modules]
      charge(modules.length + 1)
      let result
      for (const module of modules) {
        const id = idFor(module.path)
        const next = byMember.get(id) ?? minimumNew.get(id)
        if (!next || result && result !== next) { result = null; break }
        result = next
      }
      labels.set(group,result ?? null)
      return result ?? null
    }
    return {
      mayMerge(left,right) {
        const a = label(left), b = label(right)
        return a !== null && a === b
      },
      diagnostics: () => ({work}),
    }
  } catch { return null }
}

// Failure-only evidence: a lower bound from actual retained factories'
// projected receiver masks. Unknown/new mandatory anchors are deliberately
// omitted, so this cannot claim feasibility or authorize any candidate.
function describeProjectedRawCompatibility(prior,current,scopeIds=[],priorRoutes=[]) {
  try {
    if (!equal(prior.entries,current.entries) || !isPackingGraphValid(prior) || !isPackingGraphValid(current)) return {status:'unverified'}
    let work=0
    const charge=n=>{work+=n;if(work>LIMIT.edges) throw new PreservationDeclined('work-bound')}
    const bits=new Map(prior.entries.map(({id},index)=>[id,1n<<BigInt(index)]))
    const mask=ids=>{charge(ids.length);return ids.reduce((value,id)=>value|bits.get(id),0n)}
    if(!Array.isArray(scopeIds)||scopeIds.length>LIMIT.modules||!Array.isArray(priorRoutes)||priorRoutes.length>LIMIT.entries) return {status:'unverified'}
    const scope=new Set(scopeIds),layouts=new Set()
    for(const row of priorRoutes){charge(row.layout_entries.length);for(const id of row.layout_entries) layouts.add(id)}
    const raw=new Map(),delivery=new Map(),carrierById=new Map()
    for(const atom of prior.atoms){
      const owners=mask(atom.owners);charge(atom.modules.length)
      for(const id of atom.modules) raw.set(id,owners)
    }
    for(const group of prior.groups){
      const receivers=mask(group.requiredBy);charge(group.modules.length)
      for(const id of group.modules){delivery.set(id,receivers);carrierById.set(id,group)}
    }
    const projectedMasks=new Set(),examples=[],extensionExamples=[]
    let conflictingAtoms=0,crossCarrierAtoms=0,sameCarrierNewForeign=0,nonLayoutNewForeign=0,retained=0,added=0,unscopedAdded=0
    for(const atom of current.atoms){
      const owners=mask(atom.owners),required=new Set(),carriers=new Set(),newIds=[]
      charge(atom.modules.length)
      for(const id of atom.modules){
        if(!raw.has(id)){added++;newIds.push(id);if(!scope.has(id))unscopedAdded++;continue}
        carriers.add(carrierById.get(id))
        retained++
        const projected=owners|(delivery.get(id)&~raw.get(id)&~owners)
        projectedMasks.add(projected)
        required.add(projected)
      }
      if(carriers.size>1) crossCarrierAtoms++
      if(required.size>1){
        conflictingAtoms++
        if(examples.length<4) examples.push({atom:atom.id,members:atom.modules.slice(0,4),
          count:atom.modules.length,distinct:required.size})
      }
      // A scoped new factory in the same indivisible raw atom with old
      // same-carrier, same projected historical recipients is distinct from
      // moving an old member across carriers. Evidence only, not permission.
      if(newIds.length&&carriers.size===1&&required.size===1&&newIds.every(id=>scope.has(id))){
        const [projected]=required, [carrier]=carriers
        if((projected&~owners)!==0n){
          const layout=carrier.placement.length===1&&layouts.has(carrier.placement[0])
          sameCarrierNewForeign++
          if(!layout) nonLayoutNewForeign++
          if(extensionExamples.length<4) extensionExamples.push({atom:atom.id,carrier:carrier.id,
            members:atom.modules.slice(0,4),added:newIds.slice(0,4),count:atom.modules.length,layout})
        }
      }
    }
    return {status:'measured-lower-bound',retained,added,removed:raw.size-retained,
      minimumGroups:projectedMasks.size,conflictingAtoms,crossCarrierAtoms,sameCarrierNewForeign,nonLayoutNewForeign,unscopedAdded,examples,extensionExamples,work}
  } catch { return {status:'unverified'} }
}

module.exports = { createClosurePreservationObjective, createHistoricalCarrierPermit, describeProjectedRawCompatibility }
