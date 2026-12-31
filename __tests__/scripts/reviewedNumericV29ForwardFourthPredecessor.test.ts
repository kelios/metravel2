/** @jest-environment node */
export {}
const r = require('../../scripts/lib/reviewedNumericV29ForwardFourthPredecessor')
const sha256=(n:number)=>n.toString(16).padStart(64,'0')
const objectId=(n:number)=>n.toString(16).padStart(40,'0')
const physicalPath=(id:string)=>id.slice(0,2)+'/'+id.slice(2)
const failedBusySha='b95880b2cfa28f11c6b9b78e0549a99746aa741d'
const preservedSourceSha='176842cde5d4c2b155d5e397784b77a7b4a8d3d6'
describe('fourth historical predecessor object continuity',()=>{
  it('rejects fabricated branded history',()=>{
    expect(()=>r.assertVerifiedForwardFourthPredecessor({failedBusy:failedBusySha})).toThrow()
    expect(()=>r.verifyActualForwardFourthPredecessor({evidenceSha:r.EVIDENCE_SHA256,thirdPredecessor:{predecessorSha:preservedSourceSha}})).toThrow()
  })
  it('requires exact old rows, thirty-five natural additions and the one exact failed busy',()=>{
    const oldIds=Array.from({length:148789},(_,i)=>objectId(i+1))
    const extras=[...Array.from({length:35},(_,i)=>objectId(200000+i)),failedBusySha].sort()
    const ids=[...oldIds,...extras].sort()
    const row=(id:string,n:number)=>({path:physicalPath(id),sha256:sha256(n),metadata:{mtime_ms:n}})
    const oldRows=oldIds.slice(0,626).map(row), addedRows=extras.map((id,i)=>row(id,1000+i))
    const rows=[...oldRows,...addedRows].sort((a,b)=>a.path.localeCompare(b.path))
    expect(r.validateFourthAdditions(oldIds,oldRows,ids,rows)).toEqual(extras)
    const wrongIds=ids.filter(id=>id!==failedBusySha).concat(objectId(300000)).sort()
    expect(()=>r.validateFourthAdditions(oldIds,oldRows,wrongIds,rows)).toThrow()
    const changed=rows.map((x,i)=>i===0?{...x,metadata:{mtime_ms:-1}}:x)
    expect(()=>r.validateFourthAdditions(oldIds,oldRows,ids,changed)).toThrow()
  })
})
