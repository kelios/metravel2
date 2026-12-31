/** @jest-environment node */
export {}
const r = require('../../scripts/lib/reviewedNumericV29ForwardThirdPredecessor')
const sha256=(n:number)=>n.toString(16).padStart(64,'0')
const objectId=(n:number)=>n.toString(16).padStart(40,'0')
const physicalPath=(id:string)=>id.slice(0,2)+'/'+id.slice(2)
const failedBusySha='e0cc243ed3f0ebe8b06a7a9500ebb58a54ac95b7'
const preservedSourceSha='1fed147c347b23a3a049fc2cab7b25271ee42e80'
describe('third historical predecessor object continuity',()=>{
  it('rejects fabricated historical admission even with matching-looking fields',()=>{
    expect(()=>r.assertVerifiedForwardThirdPredecessor({failedBusy:failedBusySha})).toThrow()
    expect(()=>r.verifyActualForwardThirdPredecessor({evidenceSha:r.EVIDENCE_SHA256,secondPredecessor:{predecessorSha:preservedSourceSha}})).toThrow()
  })
  it('requires exact old rows, sixteen reachable additions and the one exact named failed busy',()=>{
    const oldIds=Array.from({length:148710},(_,i)=>objectId(i+1))
    const extras=[...Array.from({length:16},(_,i)=>objectId(200000+i)),failedBusySha].sort()
    const ids=[...oldIds,...extras].sort()
    const row=(id:string,n:number)=>({path:physicalPath(id),sha256:sha256(n),metadata:{mtime_ms:n}})
    const oldRows=oldIds.slice(0,547).map(row), addedRows=extras.map((id,i)=>row(id,1000+i))
    const rows=[...oldRows,...addedRows].sort((a,b)=>a.path.localeCompare(b.path))
    const classification={all_17_added_ids_exactly_classified:true,added:extras.map((id,i)=>({object:id,physical_path:physicalPath(id),actual_row_sha256:addedRows[i].sha256,
      classification:id===failedBusySha?'EXACT_FAILED_PARENTLESS_BUSY':'EXACT_REACHABLE_FROM_CURRENT_PRESERVED_SOURCE',reachable_from:id===failedBusySha?[]:[preservedSourceSha]}))}
    expect(r.validateThirdAdditions(oldIds,oldRows,ids,rows,classification)).toEqual(extras)
    const wrong={...classification,added:classification.added.map(x=>x.object===failedBusySha?{...x,reachable_from:[preservedSourceSha]}:x)}
    expect(()=>r.validateThirdAdditions(oldIds,oldRows,ids,rows,wrong)).toThrow()
    const changed=rows.map((x,i)=>i===0?{...x,metadata:{mtime_ms:-1}}:x)
    expect(()=>r.validateThirdAdditions(oldIds,oldRows,ids,changed,classification)).toThrow()
  })
})
