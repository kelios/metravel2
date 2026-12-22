/** @jest-environment node */
const { numericPathIdentity } = require('../../scripts/lib/granularNumericIdEvidence')
const { ID_SPACE, MAX_EXPERIMENT_APPEND, prepareStableNumericPlan } = require('../../scripts/lib/granularStableNumericPlan')

describe('#5353 pure immutable stable numeric assignment plan (not activation)', () => {
  const roots = { projectRoot: '/repo', dependencyRoot: '/shared/node_modules' }
  const opaque = numericPathIdentity(roots)
  const baseline = Object.freeze([
    Object.freeze({ identity: opaque('/repo/a.js'), id: 0 }),
    Object.freeze({ identity: opaque('/repo/removed.js'), id: 1 }),
    Object.freeze({ identity: opaque('/repo/node_modules/vendor.js'), id: 2 }),
    Object.freeze({ identity: opaque('__prelude__'), id: 3 }),
  ])
  const current = new Set(['/repo/a.js','/shared/node_modules/vendor.js','__prelude__','/repo/new-b.js','/repo/new-a.js'])
  it('keeps known IDs, retains tombstones, appends deterministically without remembering candidate state', () => {
    const expected = new Map([['/repo/a.js',0],['/shared/node_modules/vendor.js',2],['__prelude__',3]])
    const plan = prepareStableNumericPlan(current, baseline, roots, expected)
    expect(plan).not.toBeNull()
    for (const [file,id] of expected) expect(plan.assignments.get(file)).toBe(id)
    expect(plan.tombstones).toEqual([1])
    expect(plan.appendedCount).toBe(2)
    expect(plan.ledgerRows.slice(0,4)).toEqual(baseline)
    const ordered = ['/repo/new-b.js','/repo/new-a.js'].sort((a,b) => opaque(a) < opaque(b) ? -1 : 1)
    expect(ordered.map(file => plan.assignments.get(file))).toEqual([4,5])
    expect(prepareStableNumericPlan(new Set([...current].reverse()),baseline,roots,new Map()).ledgerRows).toEqual(plan.ledgerRows)
    const reappeared = prepareStableNumericPlan(new Set([...current,'/repo/removed.js']),baseline,roots,new Map())
    expect(reappeared.assignments.get('/repo/removed.js')).toBe(1)
    expect(reappeared.tombstones).toEqual([])
    expect(reappeared.ledgerRows).toEqual(plan.ledgerRows)
    expect(baseline).toHaveLength(4)
    expect(expected.size).toBe(3)
  })
  it('uses the same opaque identities across proven clone roots and fails alias collisions', () => {
    const clone = { projectRoot:'/other',dependencyRoot:'/other-deps' }
    const plan = prepareStableNumericPlan(new Set(['/other/a.js','/other-deps/vendor.js','__prelude__']),baseline,clone,new Map())
    expect([...plan.assignments]).toEqual([['/other/a.js',0],['/other-deps/vendor.js',2],['__prelude__',3]])
    expect(prepareStableNumericPlan(new Set(['/repo/node_modules/vendor.js','/shared/node_modules/vendor.js']),baseline,roots,new Map())).toBeNull()
    expect(prepareStableNumericPlan(new Set(['/repo/a.js','unverified-relative']),baseline,roots,new Map())).toBeNull()
  })
  it('rejects malformed, duplicate or gapped immutable anchor and immutable prior conflicts', () => {
    const prepare = (rows: unknown, prior = new Map()) => prepareStableNumericPlan(current,rows,roots,prior)
    expect(prepare([{ identity: opaque('/repo/a.js'), id: 1 }])).toBeNull()
    expect(prepare([{ identity: opaque('/repo/a.js'), id: 0 },{ identity: opaque('/repo/a.js'), id: 1 }])).toBeNull()
    expect(prepare([{ identity: 'not-hash', id: 0 }])).toBeNull()
    expect(prepare([{ identity: opaque('/repo/a.js'), id: 0, path:'/repo/a.js' }])).toBeNull()
    const prior = new Map([['/repo/a.js',1]])
    expect(prepare(baseline,prior)).toBeNull()
    expect(prior.get('/repo/a.js')).toBe(1)
    expect(prepare(baseline,new Map([['/repo/removed.js',1]]))).toBeNull()
  })
  it('bounds append and total ID space without reusing retired slots', () => {
    const additions = new Set(Array.from({ length:MAX_EXPERIMENT_APPEND+1 },(_,index) => '/repo/append-'+index))
    expect(prepareStableNumericPlan(additions,baseline,roots,new Map())).toBeNull()
    const full = Array.from({ length:ID_SPACE }, (_,id) => ({ identity:id.toString(16).padStart(64,'0'),id }))
    expect(prepareStableNumericPlan(new Set(['/repo/new-path.js']),full,roots,new Map())).toBeNull()
  })
})
