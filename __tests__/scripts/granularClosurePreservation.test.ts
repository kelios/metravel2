/** @jest-environment node */
import path from 'node:path'

const { capturePackingGraph, createPathIdentity } = require('../../scripts/lib/granularPackingReference')
const { recountPlannerRows } = require('../../scripts/lib/granularEagerProvenance')
const { createClosurePreservationObjective } = require('../../scripts/lib/granularClosurePreservation')

type Arrangement = 'prior' | 'drift' | 'separate' | 'merged'
function fixture({ arrangement = 'prior', change = false, extension = false, badAnchor = false, splitAtom = false, removeX = false, growX = false, siblingX = false, shrinkSibling = false }:
  { arrangement?: Arrangement; change?: boolean; extension?: boolean; badAnchor?: boolean; splitAtom?: boolean; removeX?: boolean; growX?: boolean; siblingX?: boolean; shrinkSibling?: boolean } = {}) {
  const root = '/fixture/preservation'
  const roots = { projectRoot:root, dependencyRoot:path.join(root,'node_modules') }
  const id = createPathIdentity(root,roots.dependencyRoot)
  const mod = (filename:string, code:string = filename) => ({path:path.join(root,filename), dependencies:new Map(), output:[{type:'js/module',data:{code}}]})
  const a=mod('app/a.tsx'),b=mod('app/b.tsx',change?'changedB':'originalB'),c=mod('app/c.tsx'),d=mod('app/d.tsx'),e=mod('app/e.tsx')
  const layout=mod('app/_layout.tsx'),initial=mod('index.js')
  const x=mod('components/x.ts',growX?'xxx-current-authored-body':'xxx'),y=mod('components/y.ts','yyy'),z=mod('components/z.ts','zzz'),w=mod('components/w.ts','www')
  const xs=mod('components/xSibling.ts',shrinkSibling?'x':'x'.repeat(100))
  const xFamily=[x,...(siblingX?[xs]:[])]
  const extra=mod('components/newAuth.ts','newAuth')
  const entries=[a,b,c,d,e,layout,initial]
  type Module = ReturnType<typeof mod>
  type Chunk = {ownerEntries: bigint; modules:Set<Module>}
  const chunk = (ownerEntries:bigint,...modules:Module[]):Chunk => ({ownerEntries,modules:new Set(modules)})
  const entryChunks=entries.slice(0,5).map((entry,index)=>chunk(1n<<BigInt(index),entry))
  const all=127n,layoutOwners=63n
  const rawAtoms=[...entryChunks,chunk(layoutOwners,layout),chunk(all,initial),...(removeX?[]:[chunk(3n,...xFamily,...(splitAtom?[extra]:[]))]),chunk(5n,y),chunk(9n,z),chunk(17n,w)]
  if(extension && !splitAtom) rawAtoms.push(chunk(6n,extra))
  const layoutChunk=chunk(32n,layout,...(extension?[extra]:[]))
  const initialChunk=chunk(64n,initial)
  const shared=arrangement==='prior'?[chunk(7n,...xFamily,y),chunk(25n,z,w)]
    : arrangement==='drift'?[chunk(11n,...xFamily,z),chunk(21n,y,w)]
      : arrangement==='merged'?[chunk(31n,...xFamily,y,z,w)]
        : [chunk(3n,...xFamily),chunk(5n,y),chunk(9n,z),chunk(17n,w)]
  if(removeX) for(const group of shared) group.modules.delete(x)
  const chunks=[...entryChunks,layoutChunk,initialChunk,...shared.filter(group=>group.modules.size>0)]
  if(badAnchor && extension) {
    // Move a pre-existing unrelated factory into the anchor instead of only
    // accepting the pre-optional mandatory new module.
    shared[0].modules.delete(x)
    layoutChunk.modules.add(x)
  }
  const owners=new Map(rawAtoms.flatMap(atom=>[...atom.modules].map(module=>[module,atom.ownerEntries] as const)))
  const requiredChunksByEntryPath=new Map(entries.map((entry,index)=>[entry.path,chunks.filter(group=>
    group===initialChunk || group===layoutChunk && index<6 ||
    [...group.modules].some(module=>(owners.get(module)! & (1n<<BigInt(index)))!==0n),
  )]))
  const plan={entryPoints:entries.map(module=>({module,kind:module===initial?'initial':'dynamic'})),rawAtoms,chunks,dependentEntriesByModule:owners,requiredChunksByEntryPath}
  const assets=chunks.map((group,index)=>({filename:'fixture-'+index+'.js',type:'js',source:[...group.modules].map(module=>module.output[0].data.code).join(';'),
    metadata:{modulePaths:[...group.modules].map(module=>module.path),entryChunks:undefined as Record<string,string[]>|undefined}}))
  assets[chunks.indexOf(initialChunk)].metadata.entryChunks=Object.fromEntries([...requiredChunksByEntryPath].map(([entry,groups])=>[
    entry,groups.filter(group=>group!==initialChunk).map(group=>assets[chunks.indexOf(group)].filename),
  ]))
  const graph=capturePackingGraph(plan,roots,assets)
  const routes=entries.slice(0,5).map(entry=>{
    const routeEntries=[id(entry.path),id(layout.path)].sort()
    const sourceOwners=entries.indexOf(entry)
    // Noninitial group counts are determined from raw required owner masks,
    // not entryChunks or an invented HTML count.
    const routeMask=(1n<<BigInt(sourceOwners))|32n
    const planner_requests=2+chunks.filter(group=>group!==initialChunk && [...group.modules].some(module=>(owners.get(module)!&routeMask)!==0n)).length
    return {id:id(entry.path),key:path.basename(entry.path,'.tsx')+'.html',source_entries:routeEntries,delivery_entries:routeEntries,layout_entries:[id(layout.path)],shadowed_aliases:[],lazy_links:[],planner_requests,hard_pin:15}
  }).sort((l,r)=>l.id.localeCompare(r.id))
  return {graph,routes:recountPlannerRows(graph,routes),extraId:id(extra.path),xId:id(x.path),mandatoryLayoutGroups:[{placement:[id(layout.path)],modules:[id(layout.path),id(extra.path)].sort()}]}
}

describe('all-entry prior closure preservation (inactive experiment core)',()=>{
  it('restores a representable whole-carrier alternative even for a changed entry, preserving exact previous delivery and request ceilings',()=>{
    const old=fixture(),ordinary=fixture({arrangement:'drift',change:true}),candidate=fixture({change:true})
    const objective=createClosurePreservationObjective({priorGraph:old.graph,priorRoutes:old.routes,scopeIds:[]})
    const result=objective.compare(ordinary.graph,ordinary.routes,candidate.graph,candidate.routes)
    expect(result).toMatchObject({eligible:true,reason:'strict-preservation',remainingDrift:0})
    expect(result.ordinaryDrift).toBeGreaterThan(0)
    // A changed entry is not declared ineligible or copied from the old body:
    // exact current raw graph must be identical across both whole plans.
    expect(candidate.graph.modules).not.toEqual(old.graph.modules)
    expect(candidate.graph.modules).toEqual(ordinary.graph.modules)
  })
  it('preserves the accepted partition when an unpublished ordinary merge reduced file count by corrupting distinct deliveries',()=>{
    const old=fixture(),ordinary=fixture({arrangement:'merged',change:true}),candidate=fixture({change:true})
    expect(ordinary.graph.groups.length).toBe(old.graph.groups.length-1)
    expect(candidate.graph.groups.length).toBe(old.graph.groups.length)
    const create=()=>createClosurePreservationObjective({priorGraph:old.graph,priorRoutes:old.routes,scopeIds:[]})
    expect(create().compare(ordinary.graph,ordinary.routes,candidate.graph,candidate.routes)).toMatchObject({
      eligible:true,reason:'strict-preservation',remainingDrift:0,
      ordinaryChunks:ordinary.graph.groups.length,candidateChunks:old.graph.groups.length,
    })
    const abovePrior=fixture({arrangement:'separate',change:true})
    expect(create().compare(ordinary.graph,ordinary.routes,abovePrior.graph,abovePrior.routes)).toMatchObject({
      eligible:false,reason:'more chunks than prior',
    })
  })
  it('allows only exact scoped current byte growth in an otherwise historical foreign factory, also for the ordinary decision',()=>{
    const old=fixture(),ordinary=fixture({arrangement:'merged',growX:true}),candidate=fixture({growX:true})
    const create=(scopeIds:string[])=>createClosurePreservationObjective({priorGraph:old.graph,priorRoutes:old.routes,scopeIds})
    expect(create([candidate.xId]).compare(ordinary.graph,ordinary.routes,candidate.graph,candidate.routes)).toMatchObject({
      eligible:true,reason:'strict-preservation',
    })
    expect(create([]).compare(ordinary.graph,ordinary.routes,candidate.graph,candidate.routes)).toMatchObject({
      eligible:false,reason:'unscoped historical foreign byte growth',
    })
    expect(create([]).validateOrdinary(candidate.graph,candidate.routes)).toMatchObject({
      eligible:false,reason:'unscoped historical foreign byte growth',
    })
    expect(create([candidate.xId]).validateOrdinary(candidate.graph,candidate.routes)).toMatchObject({
      eligible:true,reason:'ordinary-preserved',
    })
  })
  it('rejects unscoped per-factory growth even when a sibling with identical owners shrank by more',()=>{
    const old=fixture({siblingX:true}),ordinary=fixture({arrangement:'merged',siblingX:true,growX:true,shrinkSibling:true}),
      candidate=fixture({siblingX:true,growX:true,shrinkSibling:true})
    const bytes=(graph:typeof old.graph)=>graph.modules.reduce((sum:number,row:{bytes:number})=>sum+row.bytes,0)
    expect(bytes(candidate.graph)).toBeLessThan(bytes(old.graph))
    expect(createClosurePreservationObjective({priorGraph:old.graph,priorRoutes:old.routes,scopeIds:[]})
      .compare(ordinary.graph,ordinary.routes,candidate.graph,candidate.routes)).toMatchObject({
      eligible:false,reason:'unscoped historical foreign byte growth',
    })
  })
  it('rejects ordinary/tie, unrelated old-module relocation, and a request-gaining whole partition',()=>{
    const old=fixture(),ordinary=fixture({arrangement:'drift',change:true}),candidate=fixture({change:true})
    const create=()=>createClosurePreservationObjective({priorGraph:old.graph,priorRoutes:old.routes,scopeIds:[]})
    expect(create().compare(ordinary.graph,ordinary.routes,ordinary.graph,ordinary.routes)).toMatchObject({eligible:false,reason:'historical foreign membership not preserved'})
    expect(create().compare(candidate.graph,candidate.routes,candidate.graph,candidate.routes)).toMatchObject({eligible:false,reason:'no strict historical preservation gain'})
    const split=fixture({arrangement:'separate',change:true})
    expect(create().compare(ordinary.graph,ordinary.routes,split.graph,split.routes).eligible).toBe(false)
  })
  it('accepts an exact newly added scoped mandatory layout extension but rejects missing source scope, missing minimum anchor or unrelated existing relocation',()=>{
    const old=fixture(),ordinary=fixture({arrangement:'drift',extension:true}),candidate=fixture({extension:true})
    const create=(scopeIds:string[],mandatoryLayoutGroups:unknown[])=>createClosurePreservationObjective({
      priorGraph:old.graph,priorRoutes:old.routes,scopeIds,mandatoryLayoutGroups,
    })
    expect(create([candidate.extraId],candidate.mandatoryLayoutGroups).compare(ordinary.graph,ordinary.routes,candidate.graph,candidate.routes).eligible).toBe(true)
    expect(create([],candidate.mandatoryLayoutGroups).compare(ordinary.graph,ordinary.routes,candidate.graph,candidate.routes)).toMatchObject({eligible:false,reason:'unscoped new identity'})
    expect(create([candidate.extraId],[]).compare(ordinary.graph,ordinary.routes,candidate.graph,candidate.routes)).toMatchObject({eligible:false,reason:'historical foreign membership not preserved'})
    const moved=fixture({extension:true,badAnchor:true})
    expect(create([candidate.extraId],candidate.mandatoryLayoutGroups).compare(ordinary.graph,ordinary.routes,moved.graph,moved.routes).eligible).toBe(false)
  })
  it('rejects a split current raw atom and a scoped deleted factory which was foreign to another old entry',()=>{
    const old=fixture()
    const ordinary=fixture({arrangement:'drift',extension:true})
    const split=fixture({extension:true,splitAtom:true})
    const objective=createClosurePreservationObjective({priorGraph:old.graph,priorRoutes:old.routes,scopeIds:[split.extraId],mandatoryLayoutGroups:split.mandatoryLayoutGroups})
    expect(objective.compare(ordinary.graph,ordinary.routes,split.graph,split.routes)).toMatchObject({eligible:false,reason:'split raw atom'})
    const removed=fixture({removeX:true})
    const removedOrdinary=fixture({arrangement:'drift',removeX:true})
    expect(createClosurePreservationObjective({priorGraph:old.graph,priorRoutes:old.routes,scopeIds:[removed.xId]})
      .compare(removedOrdinary.graph,removedOrdinary.routes,removed.graph,removed.routes)).toMatchObject({eligible:false,reason:'removed historical foreign factory'})
  })
  it('fails closed without verified prior planner rows, on stale route coverage, different raw content and a different ordinary baseline; caps trials',()=>{
    const old=fixture(),ordinary=fixture({arrangement:'drift'}),candidate=fixture()
    expect(createClosurePreservationObjective({priorGraph:old.graph,priorRoutes:[],scopeIds:[]})
      .compare(ordinary.graph,ordinary.routes,candidate.graph,candidate.routes)).toMatchObject({eligible:false,reason:'unverified-prior-or-work-bound'})
    const invalid=ordinary.routes.map((row:Record<string,unknown>,i:number)=>i===0?{...row,planner_requests:999}:row)
    expect(createClosurePreservationObjective({priorGraph:old.graph,priorRoutes:old.routes,scopeIds:[]})
      .compare(ordinary.graph,invalid,candidate.graph,candidate.routes).eligible).toBe(false)
    const objective=createClosurePreservationObjective({priorGraph:old.graph,priorRoutes:old.routes,scopeIds:[]})
    expect(objective.compare(ordinary.graph,ordinary.routes,candidate.graph,candidate.routes).eligible).toBe(true)
    expect(objective.compare({...ordinary.graph},ordinary.routes,candidate.graph,candidate.routes)).toMatchObject({eligible:false,reason:'ordinary baseline changed'})
    const different=fixture({change:true})
    expect(objective.compare(ordinary.graph,ordinary.routes,different.graph,different.routes)).toMatchObject({eligible:false,reason:'candidate raw inputs changed'})
    expect(objective.compare(ordinary.graph,ordinary.routes,candidate.graph,candidate.routes)).toMatchObject({eligible:false,reason:'trial-bound'})
  })
})


describe('trusted prior sidecar admission comparison',()=>{
  it('binds exact historical producer, source/run/variant, graph/policy and independently checked exported HTML receipt',()=>{
    const {graph,routes}=fixture()
    const raw=routes.map((row:Record<string,unknown>)=>Object.fromEntries(Object.entries(row).filter(([key])=>!['required_signature_sha256','initial_signature_sha256','comparable_key'].includes(key))))
    const {makePlannerReceipt}=require('../../scripts/lib/granularEagerProvenance')
    const {validateCapturedPrior}=require('../../scripts/lib/granularClosurePrior')
    const identity={source_sha:'a'.repeat(40),run_id:'b'.repeat(32),assistant:'off',proof:'c'.repeat(64)}
    const graphSha256='d'.repeat(64),policySha256='e'.repeat(64),budgetSha256='f'.repeat(64),toolchainSha256='a'.repeat(64),semanticsSha256='b'.repeat(64)
    const htmlReceipt={report_sha256:'1'.repeat(64),documents:[{name:'a.html',sha256:'2'.repeat(64),requests:3}],routes:[{key:'a.html',requests:3,limit:8}]}
    const receipt={...makePlannerReceipt(identity,graph,graphSha256,policySha256,budgetSha256,toolchainSha256,semanticsSha256,raw),html_receipt:htmlReceipt}
    const verified={identity,graph,graphSha256,policySha256,budgetSha256,toolchainSha256,semanticsSha256,htmlReceipt}
    expect(validateCapturedPrior({receipt,...verified})).toEqual({routes,htmlReceipt})
    for (const key of ['graph_sha256','policy_sha256','planner_semantics_sha256','toolchain_sha256','source_sha','run_id','assistant']) {
      expect(()=>validateCapturedPrior({receipt:{...receipt,[key]:'stale'},...verified})).toThrow()
    }
    expect(()=>validateCapturedPrior({receipt:{...receipt,html_receipt:{...htmlReceipt,documents:[]}},...verified})).toThrow()
    expect(()=>validateCapturedPrior({receipt:{...receipt,routes:routes.map((row:Record<string,unknown>,i:number)=>i===0?{...row,planner_requests:999}:row)},...verified})).toThrow()
    expect(()=>validateCapturedPrior({receipt:null,...verified})).toThrow()
  })
})


describe('historical carrier-constrained legal pack probe',()=>{
  it('creates a representable alternate using existing pair constraints, without selecting it or mutating ordinary output',()=>{
    const root='/fixture/prior-pack'
    const roots={projectRoot:root,dependencyRoot:path.join(root,'node_modules')}
    const mod=(file:string)=>({path:path.join(root,file),dependencies:new Map(),output:[{type:'js/module',data:{code:'x'.repeat(3000)}}]})
    type Module=ReturnType<typeof mod>
    type Chunk={ownerEntries:bigint;modules:Set<Module>}
    const chunk=(owners:bigint,...modules:Module[]):Chunk=>({ownerEntries:owners,modules:new Set(modules)})
    const i=mod('entry.js'),a=mod('app/a.tsx'),b=mod('app/b.tsx'),c=mod('app/c.tsx'),d=mod('app/d.tsx'),e=mod('app/e.tsx')
    const x=mod('x.ts'),y=mod('y.ts'),z=mod('z.ts'),w=mod('w.ts')
    const entries=[i,a,b,c,d,e]
    const entryAtoms=entries.slice(1).map((entry,index)=>chunk(1n<<BigInt(index+1),entry))
    const all=63n,initial=chunk(1n,i)
    const rawAtoms=[chunk(all,i),...entryAtoms,chunk(6n,x),chunk(10n,y),chunk(18n,z),chunk(34n,w)]
    const dependentEntriesByModule=new Map(rawAtoms.flatMap(atom=>[...atom.modules].map(module=>[module,atom.ownerEntries] as const)))
    const raw={entryPoints:entries.map(module=>({module,kind:module===i?'initial':'dynamic'})),rawAtoms,dependentEntriesByModule}
    const priorChunks=[initial,...entryAtoms,chunk(22n,x,z),chunk(42n,y,w)]
    const serialize=(chunks:Chunk[])=>{
      const requiredChunksByEntryPath=new Map(entries.map((entry,index)=>[entry.path,chunks.filter(group=>
        [...group.modules].some(module=>(dependentEntriesByModule.get(module)!&(1n<<BigInt(index)))!==0n),
      )]))
      const assets=chunks.map((group,index)=>({filename:'real-shape-'+index+'.js',type:'js',source:[...group.modules].map(module=>module.output[0].data.code).join(';'),
        metadata:{modulePaths:[...group.modules].map(module=>module.path),entryChunks:undefined as Record<string,string[]>|undefined}}))
      const owner=chunks.findIndex(group=>group.modules.has(i))
      assets[owner].metadata.entryChunks=Object.fromEntries([...requiredChunksByEntryPath].map(([entry,groups])=>[entry,groups.filter(group=>group!==chunks[owner]).map(group=>assets[chunks.indexOf(group)].filename)]))
      return capturePackingGraph({...raw,chunks,requiredChunksByEntryPath},roots,assets)
    }
    const prior=serialize(priorChunks)
    const {mergeGranularChunkPlan}=require('../../scripts/lib/granularChunkMerge')
    const context={options:{projectRoot:root}}
    const settings={routeForeignBudgetBytes:3000,stableReference:null}
    const names=(chunks:Chunk[])=>chunks.map(group=>[...group.modules].map(module=>path.basename(module.path)).sort().join(',')).sort()
    const ordinary=mergeGranularChunkPlan(raw,context,settings)
    const observe=jest.fn()
    const unchanged=mergeGranularChunkPlan(raw,context,{...settings,historicalCarrierProbe:{priorGraph:prior,roots,scopeIds:[],observe}})
    expect(names(unchanged.chunks)).toEqual(names(ordinary.chunks))
    expect(observe).toHaveBeenCalledTimes(1)
    const alternative=observe.mock.calls[0][0].candidate
    expect(alternative).not.toBeNull()
    expect(names(alternative.chunks)).toEqual(expect.arrayContaining(['x.ts,z.ts','w.ts,y.ts']))
    expect(serialize(alternative.chunks).groups.map((group:{id:string})=>group.id)).toEqual(prior.groups.map((group:{id:string})=>group.id))
    // Invalid prior cannot trigger an alternate; ordinary output remains.
    const rejected=jest.fn()
    const same=mergeGranularChunkPlan(raw,context,{...settings,historicalCarrierProbe:{priorGraph:null,roots,scopeIds:[],observe:rejected}})
    expect(names(same.chunks)).toEqual(names(ordinary.chunks))
    expect(rejected).not.toHaveBeenCalled()
  })
})


describe('failure-only projected raw compatibility evidence',()=>{
  it('reports the retained historical receiver lower bound without approving a drifting current partition',()=>{
    const old=fixture(),current=fixture({arrangement:'merged',change:true})
    const {describeProjectedRawCompatibility}=require('../../scripts/lib/granularClosurePreservation')
    expect(describeProjectedRawCompatibility(old.graph,current.graph)).toMatchObject({
      status:'measured-lower-bound',retained:old.graph.modules.length,added:0,removed:0,
      minimumGroups:old.graph.groups.length,conflictingAtoms:0,examples:[],
    })
    expect(describeProjectedRawCompatibility(old.graph,{...current.graph,entries:[]})).toEqual({status:'unverified'})
  })
  it('distinguishes a new scoped inseparable raw member from historical cross-carrier movement (diagnostic only)',()=>{
    const old=fixture(),current=fixture({extension:true,splitAtom:true})
    const {describeProjectedRawCompatibility}=require('../../scripts/lib/granularClosurePreservation')
    expect(describeProjectedRawCompatibility(old.graph,current.graph,[current.extraId],old.routes)).toMatchObject({
      status:'measured-lower-bound',added:1,unscopedAdded:0,conflictingAtoms:0,crossCarrierAtoms:0,
      sameCarrierNewForeign:1,nonLayoutNewForeign:1,
    })
    expect(describeProjectedRawCompatibility(old.graph,current.graph,[],old.routes)).toMatchObject({
      added:1,unscopedAdded:1,sameCarrierNewForeign:0,
    })
  })
})

describe('strict ordinary proof and actual HTML prior ceilings',()=>{
  it('allows ordinary if already exactly preserved but does not choose an alternate on tie',()=>{
    const old=fixture(),same=fixture()
    const objective=createClosurePreservationObjective({priorGraph:old.graph,priorRoutes:old.routes,scopeIds:[]})
    expect(objective.validateOrdinary(same.graph,same.routes)).toMatchObject({eligible:true,reason:'ordinary-preserved'})
    expect(objective.compare(same.graph,same.routes,same.graph,same.routes)).toMatchObject({eligible:false,reason:'no strict historical preservation gain'})
  })
  it('does not confuse a good planner count with an actual extra exported HTML request or document',()=>{
    const {compareHtmlCeiling}=require('../../scripts/lib/granularClosureDecisionEvidence')
    const prior={documents:[{name:'a.html',sha256:'1'.repeat(64),requests:3},{name:'b.html',sha256:'2'.repeat(64),requests:0}],
      routes:[{key:'a.html',requests:3,limit:8}]}
    const current={documents:[{...prior.documents[0],sha256:'3'.repeat(64),requests:2},prior.documents[1]],routes:[{...prior.routes[0],requests:2}]}
    expect(()=>compareHtmlCeiling(prior,current)).not.toThrow()
    expect(()=>compareHtmlCeiling(prior,{...current,documents:[{...current.documents[0],requests:4},current.documents[1]]})).toThrow()
    expect(()=>compareHtmlCeiling(prior,{...current,routes:[{...current.routes[0],requests:4}]})).toThrow()
    expect(()=>compareHtmlCeiling(prior,{...current,documents:[current.documents[0],{...current.documents[1],requests:1}]})).toThrow()
    expect(()=>compareHtmlCeiling(prior,{...current,documents:[...current.documents,{name:'new.html',sha256:'4'.repeat(64),requests:0}]})).toThrow()
  })
})
