/** @jest-environment node */
import path from 'node:path'
import fs from 'node:fs'
import { makeTempDir, removeDir } from './cli-test-utils'
import { createHash } from 'node:crypto'

const { capturePackingGraph, createPathIdentity } = require('../../scripts/lib/granularPackingReference')
const { recountPlannerRows, makePlannerReceipt, validateRows, verifyHtmlRows, METRICS } = require('../../scripts/lib/granularEagerProvenance')
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

function graphFixture() {
  const root = '/fixture/route-proof'
  const mod = (filename: string) => ({ path:path.join(root,filename), dependencies:new Map(), output:[{type:'js/module',data:{code:filename}}] })
  const a=mod('app/(tabs)/a.tsx'),b=mod('app/(tabs)/b.tsx'),initial=mod('index.js'),shared=mod('components/shared.ts')
  const aa={ownerEntries:1n,modules:new Set([a])}, bb={ownerEntries:2n,modules:new Set([b])}, ss={ownerEntries:3n,modules:new Set([shared])}
  const ii={ownerEntries:4n,modules:new Set([initial])}, ir={ownerEntries:7n,modules:new Set([initial])}
  const chunks=[aa,bb,ss,ii], rawAtoms=[aa,bb,ss,ir]
  const plan={entryPoints:[a,b,initial].map(module=>({module,kind:module===initial?'initial':'dynamic'})),rawAtoms,chunks,
    dependentEntriesByModule:new Map(rawAtoms.flatMap(atom=>[...atom.modules].map(module=>[module,atom.ownerEntries]))),
    requiredChunksByEntryPath:new Map([[a.path,[aa,ss,ii]],[b.path,[bb,ss,ii]],[initial.path,[ii]]])}
  const assets=chunks.map((chunk,index)=>({filename:'fixture-'+index+'.js',type:'js',source:[...chunk.modules].map(m=>m.output[0].data.code).join(';'),
    metadata:{modulePaths:[...chunk.modules].map(module=>module.path),entryChunks:undefined as Record<string,string[]>|undefined}}))
  assets[3].metadata.entryChunks={[a.path]:[assets[0].filename,assets[2].filename],[b.path]:[assets[1].filename,assets[2].filename],[initial.path]:[]}
  const roots={projectRoot:root,dependencyRoot:path.join(root,'node_modules')}, id=createPathIdentity(root,roots.dependencyRoot)
  const graph=capturePackingGraph(plan,roots,assets)
  const routes=[a,b].map((module,index)=>({id:id(module.path),key:index?'b.html':'a.html',source_entries:[id(module.path)],delivery_entries:[id(module.path)],layout_entries:[],shadowed_aliases:[],lazy_links:[],planner_requests:4,hard_pin:8})).sort((x,y)=>x.id<y.id?-1:1)
  return {graph,routes}
}

describe('capture-only selected eager planner provenance',()=>{
  it('uses the actual planner source and lazy coverage with shadowed web layout/route aliases',()=>{
    const root=makeTempDir('eager-plan-coverage-')
    try {
      fs.mkdirSync(path.join(root,'config'))
      fs.writeFileSync(path.join(root,'config/bundle-budget.json'),JSON.stringify({eager:{htmlRoutes:true,maxRequests:8,maxBrotliBytesByRoute:{'a.html':100}}}))
      const entryPoints=['app/_layout.tsx','app/_layout.web.tsx','app/a.tsx','app/a.web.tsx','components/lazy.tsx','index.js'].map((file,index)=>({module:{path:path.join(root,file)},kind:index===5?'initial':'dynamic'}))
      const chunks=entryPoints.map(({module},index)=>({ownerEntries:1n<<BigInt(index),modules:new Set([module])}))
      const plan={entryPoints,chunks,dependentEntriesByModule:new Map(chunks.map(chunk=>[[...chunk.modules][0],chunk.ownerEntries])),routeLazyScreens:[[entryPoints[3].module.path,entryPoints[4].module.path]]}
      const {selectedPlannerRouteRows}=require('../../scripts/lib/granularChunkMerge')
      const rootId=createPathIdentity(root,path.join(root,'node_modules'))
      const rows=selectedPlannerRouteRows(plan,root,path.join(root,'node_modules'))
      expect(rows).toEqual([{id:rootId(entryPoints[2].module.path),key:'a.html',source_entries:[rootId(entryPoints[1].module.path),rootId(entryPoints[3].module.path)].sort(),
        delivery_entries:[rootId(entryPoints[1].module.path),rootId(entryPoints[3].module.path),rootId(entryPoints[4].module.path)].sort(),layout_entries:[rootId(entryPoints[1].module.path)],
        shadowed_aliases:[[rootId(entryPoints[0].module.path),rootId(entryPoints[1].module.path)],[rootId(entryPoints[2].module.path),rootId(entryPoints[3].module.path)]].sort((a,b)=>JSON.stringify(a)<JSON.stringify(b)?-1:1),
        lazy_links:[[rootId(entryPoints[3].module.path),rootId(entryPoints[4].module.path)]],planner_requests:5,hard_pin:8}])
    } finally { removeDir(root) }
  })
  it('recounts elected groups with the same planner unit, excluding initial and adding two; detects tampering',()=>{
    const {graph,routes}=graphFixture()
    const rows=recountPlannerRows(graph,routes)
    expect(rows.map((row:any)=>row.planner_requests)).toEqual([4,4])
    expect(rows[0].required_signature_sha256).not.toBe(rows[1].required_signature_sha256)
    expect(rows[0].initial_signature_sha256).toBe(rows[1].initial_signature_sha256)
    const identity={source_sha:'a'.repeat(40),run_id:'b'.repeat(32),assistant:'off',proof:'c'.repeat(64)}
    const receipt=makePlannerReceipt(identity,graph,...['d','e','f','a','b'].map(x=>x.repeat(64)),routes)
    expect(receipt.metrics).toEqual(METRICS)
    expect(validateRows(graph,receipt.routes)).toEqual(rows)
    expect(JSON.stringify(receipt)).not.toContain('/fixture')
    expect(()=>recountPlannerRows(graph,[{...routes[0],planner_requests:3},routes[1]])).toThrow()
    expect(()=>validateRows(graph,[{...rows[0],required_signature_sha256:'0'.repeat(64)},rows[1]])).toThrow()
    expect(()=>recountPlannerRows(graph,[routes[0],routes[0]])).toThrow()
    expect(()=>recountPlannerRows(graph,[{...routes[0],delivery_entries:['0'.repeat(64)]},routes[1]])).toThrow()
    expect(recountPlannerRows(graph,routes.map(row=>({...row,key:'same.html'}))).every((row:any)=>!row.comparable_key)).toBe(true)
  })
  it('validates actual HTML counts independently of planner counts, includes no-script rows and refuses stale report data',()=>{
    const html:Record<string,Buffer>={
      'a.html':Buffer.from('<script src="/entry.js?a=1"></script><script src="/entry.js?a=2"></script><script src="/extra.js"></script><script src="/?empty-path=ignored.js"></script>'),
      '(tabs)/a/index.html':Buffer.from('<script src="/entry.js"></script>'),
      'b.html':Buffer.from('<html>no scripts</html>'),
    }
    const files:Record<string,{raw:number,sha256:string}>={...Object.fromEntries(Object.entries(html).map(([name,bytes])=>[name,{raw:bytes.length,sha256:hash(bytes)}])),
      '_expo/static/js/web/entry.js':{raw:4,sha256:'1'.repeat(64)},'_expo/static/js/web/extra.js':{raw:6,sha256:'2'.repeat(64)}}
    const report={measurements:{files:{'entry.js':{raw:4,gzip:3,brotli:2},'extra.js':{raw:6,gzip:5,brotli:4}},eager:{status:'complete',source:'html_routes',
      bytes_by_document:{'a.html':{raw:10,gzip:8,brotli:6,requests:2,missing_files:[]},'(tabs)/a/index.html':{raw:4,gzip:3,brotli:2,requests:1,missing_files:[]}},
      requests_by_route:{'a.html':{requests:2,limit:8,missing_files:[]}}}}}
    const actual=verifyHtmlRows(files,report,(name:string)=>html[name])
    expect(actual.documents).toEqual(expect.arrayContaining([{name:'b.html',sha256:hash(html['b.html']),requests:0}]))
    expect(actual.routes).toEqual([{key:'a.html',requests:2,limit:8}])
    const {graph,routes}=graphFixture()
    expect(recountPlannerRows(graph,routes)[0].planner_requests).toBe(4)
    expect(actual.routes[0].requests).toBe(2)
    expect(()=>verifyHtmlRows(files,{...report,measurements:{...report.measurements,eager:{...report.measurements.eager,requests_by_route:{'a.html':{requests:1,limit:8,missing_files:[]}}}}},(name:string)=>html[name])).toThrow()
    expect(()=>verifyHtmlRows(files,report,(name:string)=>name==='a.html'?Buffer.from('different'):html[name])).toThrow()
    const missing={...files};delete missing['_expo/static/js/web/extra.js']
    expect(()=>verifyHtmlRows(missing,report,(name:string)=>html[name])).toThrow()
  })
})
