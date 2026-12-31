/** @jest-environment node */
export {}
const r = require('../../scripts/lib/reviewedNumericV29ForwardSecondPredecessor')
const sha256 = (n: number) => n.toString(16).padStart(64,'0')
const objectId = (n: number) => n.toString(16).padStart(40,'0')
const physicalPath = (id: string) => id.slice(0,2)+'/'+id.slice(2)
const failedBusySha = '07fe6ea1668dfc8ef89b52f1ae9d5bf17ea82d22'
const preservedSourceSha = 'aeabb62fb9762d4a8e19320dafbeb3f0da1e953f'
const fixture = () => {
  const priorIds = Array.from({length:148641},(_,i)=>objectId(i+1))
  const extra = [...Array.from({length:32},(_,i)=>objectId(200000+i)),failedBusySha].sort()
  const ids = [...priorIds,...extra].sort()
  const row = (id:string,n:number) => ({path:physicalPath(id),sha256:sha256(n),metadata:{mtime_ms:n}})
  const prior = {schema:'reviewed-v29-successor-native-object-baseline-v1',common_git_dir:'/fixture/.git',object_ids:priorIds,rows:priorIds.slice(0,478).map(row)}
  const added = extra.map((id,i)=>row(id,1000+i))
  const layout = {rows:[...prior.rows,...added].sort((a,b)=>a.path.localeCompare(b.path)),dirs:[]}
  const next = {...prior,object_ids:ids,rows:layout.rows}
  const classification = {all_478_original_physical_rows_preserved:true,all_33_added_ids_exactly_classified:true,added:extra.map((id,i)=>({object:id,physical_path:physicalPath(id),actual_row_sha256:added[i].sha256,
    classification:id===failedBusySha?'EXACT_FAILED_PARENTLESS_BUSY':'EXACT_REACHABLE_FROM_CURRENT_PRESERVED_SOURCE',
    reachable_from:id===failedBusySha?[]:[preservedSourceSha]}))}
  return {prior,next,ids,layout,classification,extra}
}
describe('second historical predecessor object continuity',()=>{
  it('refuses fabricated verifier brands and wrong source evidence',()=>{
    expect(()=>r.assertVerifiedForwardSecondPredecessor({noPublicationClaim:true})).toThrow()
    expect(()=>r.verifyActualForwardSecondPredecessor({evidenceSha:r.EVIDENCE_SHA256,firstPredecessor:{predecessorSha:preservedSourceSha}})).toThrow()
  })
  it('requires exact captured counts, same old physical rows, sole named failed busy and classified reachable additions',()=>{
    const f=fixture()
    expect(r.validateSecondBaselineTransform(f.prior,f.next,f.ids,f.layout,f.classification)).toEqual(f.extra)
    // The full-number fixture tests the strict transformed-baseline counts,
    // not current proof admission or a substitute for live metadata.
    const changed={...f.layout,rows:f.layout.rows.map((row,i)=>i===0?{...row,metadata:{mtime_ms:-1}}:row)}
    expect(()=>r.validateSecondBaselineTransform(f.prior,{...f.next,rows:changed.rows},f.ids,changed,f.classification)).toThrow()
    const unclassified={...f.classification,added:f.classification.added.map(row=>row.object===failedBusySha?{...row,reachable_from:[preservedSourceSha]}:row)}
    expect(()=>r.validateSecondBaselineTransform(f.prior,f.next,f.ids,f.layout,unclassified)).toThrow()
    const wrongRoot={...f.classification,added:f.classification.added.map(row=>row.object!==failedBusySha?{...row,reachable_from:['wrong']}:row)}
    expect(()=>r.validateSecondBaselineTransform(f.prior,f.next,f.ids,f.layout,wrongRoot)).toThrow()
    // Same exact counts and shape, but no actual named failed busy object:
    // even a fabricated reachable classification cannot replace it.
    const replacementSha = objectId(300000)
    const missingBusyIds = f.ids.map(id=>id===failedBusySha?replacementSha:id).sort()
    const missingBusyRows = f.layout.rows.map(row=>row.path===physicalPath(failedBusySha)?{...row,path:physicalPath(replacementSha)}:row).sort((a,b)=>a.path.localeCompare(b.path))
    const missingBusyClassification = {...f.classification,added:f.classification.added.map(row=>row.object===failedBusySha?{...row,object:replacementSha,physical_path:physicalPath(replacementSha),classification:'EXACT_REACHABLE_FROM_CURRENT_PRESERVED_SOURCE',reachable_from:[preservedSourceSha]}:row).sort((a,b)=>a.object.localeCompare(b.object))}
    expect(()=>r.validateSecondBaselineTransform(f.prior,{...f.next,object_ids:missingBusyIds,rows:missingBusyRows},missingBusyIds,{...f.layout,rows:missingBusyRows},missingBusyClassification)).toThrow()
    expect(()=>r.validateSecondBaselineTransform(f.prior,f.next,f.ids.slice(1),f.layout,f.classification)).toThrow()
  })
})
