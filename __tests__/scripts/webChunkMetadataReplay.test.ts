const { createPathIdentity } = require('../../scripts/lib/granularPackingReference')
const { createCodec, prelude } = require('../../scripts/lib/webChunkMetadataCodec')
const { expandPaths } = require('../../scripts/lib/webChunkMetadataRuntime')
const { inspectFinalFactories } = require('../../scripts/lib/granularNumericIdEvidence')
const {
  acceptedReference, descriptorOrder, candidateReplay, rememberPlan, replayForPlan,
  serializeWithReplay, replayForContext,
} = require('../../scripts/lib/webChunkMetadataReplay')

const roots = { projectRoot: '/fixture/project', dependencyRoot: '/fixture/project/node_modules' }
const identity = createPathIdentity(roots.projectRoot, roots.dependencyRoot)
const a = { path: '/fixture/project/a.ts' }
const b = { path: '/fixture/project/b.ts' }
const c = { path: '/fixture/project/c.ts' }
const ownerA = { path: '/fixture/project/app/index.tsx' }
const ownerB = { path: '/fixture/project/app/other/index.tsx' }
const ownerC = { path: '/fixture/project/app/new.tsx' }
const unplanned = { path: '/fixture/project/runtime.ts' }
const plan = {
  entryPoints: [{ module: ownerA }, { module: ownerB }, { module: ownerC }],
  chunks: [
    { ownerEntries: 1n, modules: new Set([a]) },
    { ownerEntries: 2n, modules: new Set([b]) },
    { ownerEntries: 4n, modules: new Set([c]) },
  ],
}
const graph = { groups: plan.chunks.map((group, i) => ({
  placement: [identity(plan.entryPoints[i].module.path)],
  modules: [...group.modules].map(module => identity(module.path)),
})) }
const ledger = [a,b,c,ownerA,ownerB,ownerC,unplanned].map((module,id) => ({ id, identity: identity(module.path) }))
const prefix = '_expo/static/js/web/'
const paths = ['index-aaaaaaaaaaaaaaaa.js','index-bbbbbbbbbbbbbbbb.js','new-cccccccccccccccc.js','runtime-dddddddddddddddd.js']
const file = (name: string, ids: number[], code = '') => ({ name: prefix + name, ids, bytes: Buffer.from(code) })
const registry = (m: Record<string,number>[]) => ({
  v:'mc1', p:'', f:paths.map(name => '/' + prefix + name), c:[[0],[1],[2],[3],[0,1],[1,0]], m,
})
const archive = (m: Record<string,number>[]) => [
  file('registry-eeeeeeeeeeeeeeee.js', [], prelude(registry(m))),
  file(paths[0], [0]), file(paths[1], [1]), file(paths[2], [2]), file(paths[3], [6]),
]

describe('stable async metadata semantic slot replay', () => {
  it('only requires descriptor proof in the explicitly selected experiment, not ordinary numeric lineage', () => {
    const { verifyAcceptedFactories } = require('../../scripts/lib/granularNumericLineage')
    const actual = [Buffer.from('__d(function(){},0);')]
    const minimalLedger = { liveRows:[ledger[0]] }
    const emission = inspectFinalFactories(actual,minimalLedger.liveRows)
    const unsupportedGraph = { ...graph, groups:[graph.groups[0]] }
    const names = [prefix + paths[0]]
    // Existing numeric factory proof is complete, but there is no compact registry.
    expect(verifyAcceptedFactories(actual,names,minimalLedger,emission,unsupportedGraph,false)).toBeUndefined()
    expect(() => verifyAcceptedFactories(actual,names,minimalLedger,emission,unsupportedGraph,true)).toThrow('Invalid stable async descriptor reference')
    expect(() => verifyAcceptedFactories(actual,names,minimalLedger,{ ...emission, emittedFactoryCount:2 },unsupportedGraph,false)).toThrow('Unverified stable numeric lineage')
  })
  it('pins scalar semantic maps despite reordered inputs and identical filename stems', () => {
    const accepted = acceptedReference(archive([{ 3:1 },{ 4:0 },{ 5:2 }]),graph,ledger)
    const replay = candidateReplay(plan, roots, accepted)
    const ta = { name:'index-a', deps:new Set([a]) }
    const tb = { name:'index-b', deps:new Set([b]) }
    const tc = { name:'new', deps:new Set([c]) }
    // Same dependency identity and placement, different generated file keys.
    // The old third map is removed; a new map fills its now-free dense slot.
    const ra = { paths:{ 4:[ta] }, pathIdentities:{ 4:identity(ownerB.path) } }
    const rb = { paths:{ 3:[tb] }, pathIdentities:{ 3:identity(ownerA.path) } }
    const rc = { paths:{ 5:[ta,tc] }, pathIdentities:{ 5:identity(ownerC.path) } }
    const targets = (target: { name:string }) => target.name
    const codec = createCodec([rc,ra,rb], targets, '', replay)
    const permuted = createCodec([rb,rc,ra], targets, '', replay)
    expect(codec.recordIds.get(rb)).toBe(0)
    expect(codec.recordIds.get(ra)).toBe(1)
    expect(codec.recordIds.get(rc)).toBe(2)
    expect(permuted.stable).toEqual(codec.stable)
    const table = codec.table((target: { name:string }) => '/current/' + target.name + '.js')
    expect(expandPaths([0],table)).toEqual({ 3:['/current/index-b.js'] })
    expect(expandPaths([1],table)).toEqual({ 4:['/current/index-a.js'] })
    expect(expandPaths([2],table)).toEqual({ 5:['/current/index-a.js','/current/new.js'] })
    // Multiplicity of the same map remains interned, not an artificial slot.
    const copy = { ...ra }
    const shared = createCodec([rc,ra,copy,rb], targets, '', replay)
    expect(shared.recordIds.get(copy)).toBe(shared.recordIds.get(ra))
    expect(shared.stable.m).toHaveLength(3)
  })

  it('distinguishes ordered closure semantics and remaps only out-of-range old slots', () => {
    const ref = acceptedReference(archive([{ 3:4 },{ 3:5 }]),graph,ledger)
    expect(ref.rows[0][0]).not.toBe(ref.rows[1][0])
    const [forward,reverse] = ref.rows.map((row: [string,number]) => row[0])
    const result = descriptorOrder(['only'], new Map([['only',reverse]]), ref)
    expect(result).toEqual({ keys:['only'], retained:0, outOfRange:1, unsupported:0 })
    expect(descriptorOrder(['a','b'], new Map([['a',reverse],['b',forward]]),ref).keys).toEqual(['b','a'])
  })

  it('leaves nonplanned maps ineligible without inventing a carrier or slot', () => {
    const ref = acceptedReference(archive([{ 3:3 },{ 4:0 }]),graph,ledger)
    expect(ref.count).toBe(2)
    expect(ref.rows).toHaveLength(1)
    const replay = candidateReplay(plan,roots,ref)
    expect(replay.semanticMap({ paths:{ 3:[{ deps:new Set([unplanned]) }] }, pathIdentities:{ 3:identity(ownerA.path) } })).toBeNull()
    const result = descriptorOrder(['a','b'],new Map([['a',null],['b',ref.rows[0][0]]]),ref)
    expect(result).toEqual({ keys:['a','b'], retained:1, outOfRange:0, unsupported:1 })
    expect(() => replay.semanticMap({ paths:{ 3:[{ deps:new Set([a,unplanned]) }] },pathIdentities:{ 3:identity(ownerA.path) } })).toThrow('Invalid stable async descriptor reference')
  })

  it('rejects duplicate slots or identities and incomplete or mixed accepted carriers', () => {
    const ref = { count:2, rows:[['old',0],['other',0]] }
    expect(() => descriptorOrder(['a','b'],new Map([['a','old'],['b','other']]),ref)).toThrow('Invalid stable async descriptor reference')
    expect(() => descriptorOrder(['a','b'],new Map([['a','old'],['b','old']]),{ count:1, rows:[['old',0]] })).toThrow('Invalid stable async descriptor reference')
    const mixed = archive([{ 3:0 }])
    mixed[1] = file(paths[0], [0,6])
    expect(() => acceptedReference(mixed,graph,ledger)).toThrow('Invalid stable async descriptor reference')
    const missing = archive([{ 3:0 }]).filter(entry => entry.name !== prefix + paths[0])
    expect(() => acceptedReference(missing,graph,ledger)).toThrow('Invalid stable async descriptor reference')
    const forged = archive([{ 3:0 }])
    forged[0] = file('registry-eeeeeeeeeeeeeeee.js',[],prelude({ ...registry([{ 3:0 }]), f:['https://example.test/foreign.js',...registry([{ 3:0 }]).f.slice(1)] }))
    expect(() => acceptedReference(forged,graph,ledger)).toThrow('Invalid stable async descriptor reference')
  })

  it('captures no-dependency factory membership from the same existing verifier', () => {
    const groups: number[][] = []
    const result = inspectFinalFactories([Buffer.from('__d(function(){},0);\n__d(function(){},1,[0]);')],ledger, (ids: number[]) => groups.push(ids))
    expect(groups).toEqual([[0,1]])
    expect(result).toEqual(inspectFinalFactories([Buffer.from('__d(function(){},0);\n__d(function(){},1,[0]);')],ledger))
  })

  it('scopes each serializer trial to its own plan and clears even rejected contexts', async () => {
    const selected = { roots, descriptorReference: acceptedReference(archive([{ 3:0 }]),graph,ledger) }
    const context = {}, other = {}
    expect(replayForPlan(rememberPlan(plan,selected))).toBe(selected)
    const emit = jest.fn(async (_plan: typeof plan, ctx: object) => {
      expect(replayForContext(ctx)?.reference).toBe(selected.descriptorReference)
      expect(replayForContext(other)).toBeUndefined()
      throw new Error('test failure')
    })
    await expect(serializeWithReplay(plan,context,undefined,selected,emit)).rejects.toThrow('test failure')
    expect(replayForContext(context)).toBeUndefined()
    const legacy = jest.fn(async () => 'ok')
    await expect(serializeWithReplay(plan,context,undefined,undefined,legacy)).resolves.toBe('ok')
    expect(replayForContext(context)).toBeUndefined()
  })
})
