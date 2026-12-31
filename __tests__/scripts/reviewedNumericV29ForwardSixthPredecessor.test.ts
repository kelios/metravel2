/** @jest-environment node */
export {}
const r = require('../../scripts/lib/reviewedNumericV29ForwardSixthPredecessor')
const sha256=(n:number)=>n.toString(16).padStart(64,'0')
const objectId=(n:number)=>n.toString(16).padStart(40,'0')
const physicalPath=(id:string)=>id.slice(0,2)+'/'+id.slice(2)
const failedBusySha='fb49bfdab11e76bff3dd13f3673ef24178758881'
const preservedSourceSha='ba02692e8d73b5b6591da33cba06bb58845979a8'
describe('sixth historical predecessor object continuity',()=>{
  it('rejects fabricated branded history',()=>{
    expect(()=>r.assertVerifiedForwardSixthPredecessor({failedBusy:failedBusySha})).toThrow()
    expect(()=>r.verifyActualForwardSixthPredecessor({evidenceSha:r.EVIDENCE_SHA256,fifthPredecessor:{predecessorSha:preservedSourceSha}})).toThrow()
  })
  it('requires exact old rows, thirty-two natural additions and the one exact failed busy',()=>{
    const oldIds=Array.from({length:148856},(_,i)=>objectId(i+1))
    const extras=[...Array.from({length:32},(_,i)=>objectId(200000+i)),failedBusySha].sort()
    const ids=[...oldIds,...extras].sort()
    const row=(id:string,n:number)=>({path:physicalPath(id),sha256:sha256(n),metadata:{mtime_ms:n}})
    const oldRows=oldIds.slice(0,693).map(row), addedRows=extras.map((id,i)=>row(id,1000+i))
    const rows=[...oldRows,...addedRows].sort((a,b)=>a.path.localeCompare(b.path))
    expect(r.validateSixthAdditions(oldIds,oldRows,ids,rows)).toEqual(extras)
    const wrongIds=ids.filter(id=>id!==failedBusySha).concat(objectId(300000)).sort()
    expect(()=>r.validateSixthAdditions(oldIds,oldRows,wrongIds,rows)).toThrow()
    const changed=rows.map((x,i)=>i===0?{...x,metadata:{mtime_ms:-1}}:x)
    expect(()=>r.validateSixthAdditions(oldIds,oldRows,ids,changed)).toThrow()
  })
})
