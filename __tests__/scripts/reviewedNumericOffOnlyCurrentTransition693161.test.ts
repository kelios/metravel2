/** @jest-environment node */
export {}
const current=require('../../scripts/lib/reviewedNumericOffOnlyCurrentTransition693161')
const anchor=require('../../scripts/lib/reviewedNumericAcceptedOffAnchor693161')
const second=require('../../scripts/lib/reviewedNumericAcceptedOffAnchor193e')
const first=require('../../scripts/lib/reviewedNumericAcceptedOffAnchor4830')
const lineage=require('../../scripts/lib/granularNumericLineage')
const policy=require('../../scripts/lib/granularNumericReleasePolicy')
const {runIsolatedGit}=require('./cli-test-utils')
const fourthSourceSha='5a018a00a22368de5637029d6cb521212015ae38'
const historical=runIsolatedGit(['show',fourthSourceSha+':config/granular-numeric-reference.json'],process.cwd())
if(historical.status!==0)throw new Error('Third OFF historical descriptor unavailable')
const descriptor=JSON.parse(historical.stdout)
const {createHash}=require('node:crypto')
const candidate='a'.repeat(40),tree='b'.repeat(40),digest='c'.repeat(64)
const hold={schema:current.SCHEMA,task:5539,base_sha:anchor.ANCHOR_SHA,base_tree:anchor.ANCHOR_TREE,reference_sha256:anchor.REFERENCE_SHA256,proof_base_sha:null,proof_base_tree:null,current_proof_sha256:null}
describe('third reviewed OFF direct predecessor source boundary',()=>{
 it('admits only the pinned current OFF descriptor and retains dormant historical ON',()=>{
  expect(lineage.offOnlyDescriptorShape(descriptor)).toBe(true)
  expect(descriptor.release_sha).toBe(anchor.ANCHOR_SHA)
  expect(descriptor.previous_reference_sha256).toBe(lineage.SECOND_OFF_ONLY_REFERENCE_SHA256)
  expect(createHash('sha256').update(JSON.stringify(descriptor,null,2)+'\n').digest('hex')).toBe(lineage.THIRD_OFF_ONLY_REFERENCE_SHA256)
  expect(descriptor.dormant_historical_on.source_sha).toBe(first.BASE_SHA)
  for(const change of [{release_sha:second.ANCHOR_SHA},{previous_reference_sha256:digest},{assistant_off:{...descriptor.assistant_off,source_sha:candidate}},{dormant_historical_on:{...descriptor.dormant_historical_on,source_sha:anchor.ANCHOR_SHA}}])expect(()=>lineage.offOnlyDescriptorShape({...descriptor,...change})).toThrow()
 })
 it('requires exact HOLD/final record pins and refuses all historical or forged brand shapes',()=>{
  const final={...hold,proof_base_sha:candidate,proof_base_tree:tree,current_proof_sha256:digest}
  expect(current.validateOffOnlyTransitionRecordShape(hold,true)).toBe(true)
  expect(current.validateOffOnlyTransitionRecordShape(final)).toBe(true)
  expect(()=>current.validateOffOnlyTransitionRecordShape(hold)).toThrow()
  expect(()=>current.validateOffOnlyTransitionRecordShape({...final,base_sha:second.ANCHOR_SHA})).toThrow()
  for(const parent of anchor.TRANSPORT_CHAIN){expect(()=>current.validateOffOnlyTransitionRecordShape({...final,proof_base_sha:parent})).toThrow()}
  const forged=Object.freeze({sourceSha:anchor.ANCHOR_SHA,sourceTree:anchor.ANCHOR_TREE,historyOnly:true})
  for(const verifier of [anchor,second,first])expect(()=>verifier.observedMarkerForAcceptedAnchor(forged)).toThrow()
  expect(()=>current.assertVerifiedCurrentOffOnlyDependencyContext(forged)).toThrow()
  expect(()=>policy.assertVerifiedThirdOffDirectParent('/synthetic',candidate,{bound:true},forged,[])).toThrow()
 })
 it('requires native advertised base to be the exact accepted direct predecessor, never old transport',()=>{
  const ownerRoot='/Users/juliasavran/PhpstormProjects/.s49-fe-v29-prior-proof-20261231/release-owner'
  const env={GIT_EXEC_PATH:'/Applications/Xcode.app/Contents/Developer/usr/libexec/git-core',MT_PRE_PUSH_REQUIRED:'1',MT_PRE_PUSH_RANGES:`\n${anchor.ANCHOR_SHA} ${anchor.ANCHOR_SHA} ${candidate}`}
  expect(current.validateCurrentNativePhaseShape(env,ownerRoot,candidate)).toBe(true)
  for(const parent of anchor.TRANSPORT_CHAIN){
   expect(()=>current.validateCurrentNativePhaseShape({...env,MT_PRE_PUSH_RANGES:`\n${parent} ${parent} ${candidate}`},ownerRoot,candidate)).toThrow()
   expect(()=>current.validateCurrentNativePhaseShape(env,ownerRoot,parent)).toThrow()
  }
 })
})

describe('stable release inputs',()=>{
 it('binds every mode to the actual reference file bytes',()=>{
  const bytes=require('node:fs').readFileSync(require.resolve('../../config/granular-numeric-reference.json'))
  const expected=createHash('sha256').update(bytes).digest('hex')
  for(const mode of [require('../../config/granular-async-descriptor-experiment.json'),require('../../config/assistant-release-mode.json'),require('../../config/granular-numeric-policy.json')]){
   expect(mode.reference_sha256).toBe(expected)
  }
 })
 it('preserves only the exact independently recorded loose rows',()=>{
  const ids=Array.from({length:40},(_,i)=>i.toString(16).padStart(40,'0'))
  const rows=ids.map(id=>({path:id.slice(0,2)+'/'+id.slice(2),metadata:{size:2},sha256:digest}))
  const actual=new Map(rows.map(row=>[row.path,row]))
  expect(()=>current.validateDeclinedRows(ids,rows,actual)).not.toThrow()
  expect(()=>current.validateDeclinedRows([...ids,candidate],rows,actual)).toThrow()
  expect(()=>current.validateDeclinedRows(ids.slice(1),rows,actual)).toThrow()
  actual.set(rows[0].path,{...rows[0],metadata:{size:3}})
  expect(()=>current.validateDeclinedRows(ids,rows,actual)).toThrow()
 })
})
