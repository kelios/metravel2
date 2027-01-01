/** @jest-environment node */
export {}
const current=require('../../scripts/lib/reviewedNumericOffOnlyCurrentTransition193e')
const anchor=require('../../scripts/lib/reviewedNumericAcceptedOffAnchor193e')
const oldAnchor=require('../../scripts/lib/reviewedNumericAcceptedOffAnchor4830')
const lineage=require('../../scripts/lib/granularNumericLineage')
const {createHash}=require('node:crypto')
const {runIsolatedGit}=require('./cli-test-utils')
const thirdReferenceSourceSha='6931612282bc7d6172f61e6cfa26a0859614bda7'
const historical=runIsolatedGit(['show',`${thirdReferenceSourceSha}:config/granular-numeric-reference.json`],process.cwd())
if(historical.status!==0)throw new Error('Second OFF historical descriptor unavailable')
const descriptor=JSON.parse(historical.stdout)
const fake='a'.repeat(40),tree='b'.repeat(40),digest='c'.repeat(64)
const hold={schema:current.SCHEMA,task:5539,base_sha:anchor.ANCHOR_SHA,base_tree:anchor.ANCHOR_TREE,reference_sha256:anchor.REFERENCE_SHA256,proof_base_sha:null,proof_base_tree:null,current_proof_sha256:null}
describe('exact second accepted OFF anchor source boundary',()=>{
 it('keeps the original dormant ON reference and exact accepted193e OFF descriptor',()=>{
  expect(lineage.offOnlyDescriptorShape(descriptor)).toBe(true)
  expect(descriptor.release_sha).toBe(anchor.ANCHOR_SHA)
  expect(descriptor.previous_reference_sha256).toBe(lineage.FIRST_OFF_ONLY_REFERENCE_SHA256)
  expect(createHash('sha256').update(JSON.stringify(descriptor,null,2)+'\n').digest('hex')).toBe(lineage.SECOND_OFF_ONLY_REFERENCE_SHA256)
  expect(descriptor.dormant_historical_on.source_sha).toBe(oldAnchor.BASE_SHA)
  for(const change of [{release_sha:oldAnchor.ANCHOR_SHA},{previous_reference_sha256:digest},{assistant_off:{...descriptor.assistant_off,source_sha:fake}},{dormant_historical_on:{...descriptor.dormant_historical_on,source_sha:anchor.ANCHOR_SHA}},{assistant_on:descriptor.assistant_off}])expect(()=>lineage.offOnlyDescriptorShape({...descriptor,...change})).toThrow()
 })
 it('requires new source-bound null and final pins and refuses a forged historical brand',()=>{
  expect(current.validateOffOnlyTransitionRecordShape(hold,true)).toBe(true)
  const final={...hold,proof_base_sha:fake,proof_base_tree:tree,current_proof_sha256:digest}
  expect(current.validateOffOnlyTransitionRecordShape(final)).toBe(true)
  expect(()=>current.validateOffOnlyTransitionRecordShape({...final,base_sha:oldAnchor.ANCHOR_SHA})).toThrow()
  expect(()=>current.validateOffOnlyTransitionRecordShape(hold)).toThrow()
  const forged=Object.freeze({sourceSha:anchor.ANCHOR_SHA,sourceTree:anchor.ANCHOR_TREE,historyOnly:true})
  expect(()=>anchor.observedMarkerForAcceptedAnchor(forged)).toThrow()
  expect(()=>oldAnchor.observedMarkerForAcceptedAnchor(forged)).toThrow()
  expect(()=>current.assertVerifiedCurrentOffOnlyDependencyContext(forged)).toThrow()
 })
 it('admits only the exact pushed unpublished parent as native transport, never as accepted production',()=>{
  const ownerRoot='/Users/juliasavran/PhpstormProjects/.s49-fe-v29-prior-proof-20261231/release-owner'
  const nativeEnv={GIT_EXEC_PATH:'/Applications/Xcode.app/Contents/Developer/usr/libexec/git-core',MT_PRE_PUSH_REQUIRED:'1',MT_PRE_PUSH_RANGES:`\n${current.TRANSPORT_PARENT_SHA} ${current.TRANSPORT_PARENT_SHA} ${fake}`}
  expect(current.TRANSPORT_PARENT_SHA).not.toBe(anchor.ANCHOR_SHA)
  expect(current.TRANSPORT_PARENT_CHAIN).toHaveLength(3)
  expect(current.TRANSPORT_PARENT_CHAIN[0].sourceSha).toBe(current.TRANSPORT_PARENT_SHA)
  expect(current.TRANSPORT_PARENT_CHAIN[1].sourceSha).not.toBe(anchor.ANCHOR_SHA)
  expect(current.TRANSPORT_PARENT_CHAIN[2].sourceSha).not.toBe(anchor.ANCHOR_SHA)
  expect(()=>current.validateCurrentNativePhaseShape(nativeEnv,ownerRoot,current.TRANSPORT_PARENT_CHAIN[2].sourceSha)).toThrow()
  expect(()=>current.validateCurrentNativePhaseShape({...nativeEnv,MT_PRE_PUSH_RANGES:`\n${current.TRANSPORT_PARENT_CHAIN[2].sourceSha} ${current.TRANSPORT_PARENT_CHAIN[2].sourceSha} ${fake}`},ownerRoot,fake)).toThrow()
  expect(()=>current.validateCurrentNativePhaseShape(nativeEnv,ownerRoot,current.TRANSPORT_PARENT_CHAIN[1].sourceSha)).toThrow()
  expect(()=>current.validateCurrentNativePhaseShape({...nativeEnv,MT_PRE_PUSH_RANGES:`\n${current.TRANSPORT_PARENT_CHAIN[1].sourceSha} ${current.TRANSPORT_PARENT_CHAIN[1].sourceSha} ${fake}`},ownerRoot,fake)).toThrow()
  expect(current.validateCurrentNativePhaseShape(nativeEnv,ownerRoot,fake)).toBe(true)
  expect(()=>current.validateCurrentNativePhaseShape({...nativeEnv,MT_PRE_PUSH_RANGES:`\n${anchor.ANCHOR_SHA} ${anchor.ANCHOR_SHA} ${fake}`},ownerRoot,fake)).toThrow()
  expect(()=>current.validateCurrentNativePhaseShape(nativeEnv,ownerRoot,current.TRANSPORT_PARENT_SHA)).toThrow()
  expect(()=>current.assertVerifiedUnpublishedTransportParents(Object.freeze({sourceSha:current.TRANSPORT_PARENT_SHA,historyOnly:true}))).toThrow()
 })
 it('allows only forward timestamp freshness on the two exact immutable pack rows',()=>{
  const old={path:'pack/pack-d36040ed55765f8e63726af52a867c4a7342025d.pack',sha256:'ebb054776644eb0a511ad27a914c837508163e2d810948f73dba3728e9ddcb2e',metadata:{dev:16777234,ino:153647446,uid:501,gid:20,mode:33060,links:1,size:14284800,mtime_ms:1798766179394.8757,ctime_ms:1798766179396.868}}
  const refreshed={...old,metadata:{...old.metadata,mtime_ms:1798767107282.776,ctime_ms:1798767107282.7837}},now=1798767107283
  expect(current.immutableKnownPackFreshnessMatches(old,refreshed,now)).toBe(true)
  for(const actual of [{...refreshed,sha256:digest},{...refreshed,metadata:{...refreshed.metadata,ino:1}},{...refreshed,metadata:{...refreshed.metadata,size:1}},{...refreshed,metadata:{...refreshed.metadata,mtime_ms:old.metadata.mtime_ms-1}},{...refreshed,metadata:{...refreshed.metadata,ctime_ms:now+1}}])expect(current.immutableKnownPackFreshnessMatches(old,actual,now)).toBe(false)
  expect(current.immutableKnownPackFreshnessMatches({...old,path:old.path+'.idx'},{...refreshed,path:old.path+'.idx'},now)).toBe(false)
  const second={path:'pack/pack-5dad65c57f2782aedf20833002e74ac47520bb8b.pack',sha256:'ec48776e2823f245c1db3749d82874dc38448cdcca9fd0ff1b99d44acd023fe7',metadata:{dev:16777234,ino:148001722,uid:501,gid:20,mode:33024,links:1,size:243556517,mtime_ms:1798757661316.293,ctime_ms:1798757661316.3005}}
  expect(current.immutableKnownPackFreshnessMatches(second,{...second,metadata:{...second.metadata,mtime_ms:1798764850314.061,ctime_ms:1798764850314.0676}},now)).toBe(true)
 })
})
