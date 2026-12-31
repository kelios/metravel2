/** @jest-environment node */
export {}
const r = require('../../scripts/lib/reviewedNumericV29ForwardFifthPredecessor')
const sha256=(n:number)=>n.toString(16).padStart(64,'0')
const objectId=(n:number)=>n.toString(16).padStart(40,'0')
const physicalPath=(id:string)=>id.slice(0,2)+'/'+id.slice(2)
const failedBusySha='08ed5ffc8ed6f1a3299df6939bcc46e2d5b64f3e'
const preservedSourceSha='021f7adbd1915ad25ee76d3f92ab629258081cdb'
describe('fifth historical predecessor object continuity',()=>{
  it('rejects fabricated branded history',()=>{
    expect(()=>r.assertVerifiedForwardFifthPredecessor({failedBusy:failedBusySha})).toThrow()
    expect(()=>r.verifyActualForwardFifthPredecessor({evidenceSha:r.EVIDENCE_SHA256,fourthPredecessor:{predecessorSha:preservedSourceSha}})).toThrow()
  })
  it('requires exact old rows, thirty natural additions and the one exact failed busy',()=>{
    const oldIds=Array.from({length:148825},(_,i)=>objectId(i+1))
    const extras=[...Array.from({length:30},(_,i)=>objectId(200000+i)),failedBusySha].sort()
    const ids=[...oldIds,...extras].sort()
    const row=(id:string,n:number)=>({path:physicalPath(id),sha256:sha256(n),metadata:{mtime_ms:n}})
    const oldRows=oldIds.slice(0,662).map(row), addedRows=extras.map((id,i)=>row(id,1000+i))
    const rows=[...oldRows,...addedRows].sort((a,b)=>a.path.localeCompare(b.path))
    expect(r.validateFifthAdditions(oldIds,oldRows,ids,rows)).toEqual(extras)
    const wrongIds=ids.filter(id=>id!==failedBusySha).concat(objectId(300000)).sort()
    expect(()=>r.validateFifthAdditions(oldIds,oldRows,wrongIds,rows)).toThrow()
    const changed=rows.map((x,i)=>i===0?{...x,metadata:{mtime_ms:-1}}:x)
    expect(()=>r.validateFifthAdditions(oldIds,oldRows,ids,changed)).toThrow()
  })
})
