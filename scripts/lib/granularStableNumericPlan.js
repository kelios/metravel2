'use strict'

// Pure, disabled-by-default preparation. An independently verified receipt
// loader must supply retainedRows; this helper does not establish provenance,
// touch the actual allocator or choose a production build mode.
const { numericPathIdentity } = require('./granularNumericIdEvidence')
const ID_SPACE = 65536
const MAX_EXPERIMENT_APPEND = 1024
const validIdentity = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const compare = (a,b) => a < b ? -1 : a > b ? 1 : 0
const exactRow = row => row && typeof row === 'object' && !Array.isArray(row)
  && Object.keys(row).sort().join(',') === 'id,identity'

function prepareStableNumericPlan(paths, retainedRows, roots, priorAssignments) {
  try {
    if (!(paths instanceof Set) || paths.size < 1 || paths.size > ID_SPACE
        || !Array.isArray(retainedRows) || retainedRows.length < 1 || retainedRows.length > ID_SPACE
        || !(priorAssignments instanceof Map) || priorAssignments.size > paths.size) return null
    const retained = new Map()
    for (let index = 0; index < retainedRows.length; index += 1) {
      const row = retainedRows[index]
      if (!exactRow(row) || !validIdentity(row.identity) || row.id !== index || retained.has(row.identity)) return null
      retained.set(row.identity, index)
    }
    const identity = numericPathIdentity(roots)
    const pathsByIdentity = new Map()
    for (const file of paths) {
      const opaque = identity(file)
      // Two distinct path aliases cannot share a live allocation, even if
      // both are within a recognised portable dependency root.
      if (pathsByIdentity.has(opaque)) return null
      pathsByIdentity.set(opaque, file)
    }
    const appended = [...pathsByIdentity.keys()].filter(opaque => !retained.has(opaque)).sort(compare)
    if (appended.length > MAX_EXPERIMENT_APPEND || retainedRows.length + appended.length > ID_SPACE) return null
    const additions = new Map(appended.map((opaque,index) => [opaque, retainedRows.length + index]))
    const assignments = new Map([...pathsByIdentity].map(([opaque,file]) => [
      file, retained.has(opaque) ? retained.get(opaque) : additions.get(opaque),
    ]))
    // The true scoped allocator's existing values are an immutable constraint.
    // Unknown or mismatching earlier requests refuse the whole plan before
    // mutation; never remap an existing registration or start half-primed.
    for (const [file,id] of priorAssignments) {
      if (!assignments.has(file) || assignments.get(file) !== id) return null
    }
    const tombstones = retainedRows.filter(row => !pathsByIdentity.has(row.identity)).map(row => row.id)
    // Keep every historical slot, including tombstones. Known identities may
    // reappear with their original ID; unknown identities never recycle holes.
    // This is a proposed ledger only: no caller may auto-enroll it as anchor.
    const ledgerRows = Object.freeze([...retainedRows, ...appended.map(opaque => ({ identity: opaque, id: additions.get(opaque) }))]
      .map(row => Object.freeze({ identity: row.identity, id: row.id })))
    return { assignments, ledgerRows, tombstones: Object.freeze(tombstones), appendedCount: appended.length }
  } catch {
    // Invalid path, unportable virtual module, or malformed input is simply
    // unavailable before any allocator mutation. No raw path diagnostic.
    return null
  }
}

module.exports = { ID_SPACE, MAX_EXPERIMENT_APPEND, prepareStableNumericPlan }
