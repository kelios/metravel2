import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'

const { parseArgs, checkSyntheticPacket } = require('../../scripts/quest-route-evidence-check')
const { prepareExpected } = require('../../scripts/lib/questRouteEvidence')
const digest = (b: Buffer) => createHash('sha256').update(b).digest('hex')
const compact = (value: unknown) => Buffer.from(JSON.stringify(value))
const tiny = { maxReceiptBytes: 524288, maxWaypoints: 32, maxVertices: 4096 }
const source = () => ({ schema: 'quest-route-synthetic-source-v1', questId: 'synthetic-quest', intro: 'Synthetic intro text only',
  variantId: 'synthetic-core', mode: 'foot', loop: false, points: [
    {id:'synthetic-a',role:'start',lat:0,lng:1},{id:'synthetic-b',role:'required',lat:0,lng:1.01},{id:'synthetic-c',role:'final',lat:0,lng:1.02},
  ] })
const receiptFor = (data: ReturnType<typeof source>) => {
  const expected = { questId:data.questId,sourceDigest:digest(compact(data)),introDigest:digest(Buffer.from(data.intro)),
    variantId:data.variantId,mode:data.mode,loop:data.loop,points:data.points }
  const prepared=prepareExpected(expected,tiny)
  return { schema:'quest-route-evidence-v1',request:{fingerprint:prepared.fingerprint,transport_mode:'foot',points:prepared.waypoints},
    response:{status:200,provider:'ors',is_optimal:true,warnings:[],distance_m:2200,geometry:prepared.waypoints} }
}
function fixture(data = source()) {
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'quest-route-shape-')))
  fs.chmodSync(root,0o700)
  const write=(name:string, bytes:Buffer) => fs.writeFileSync(path.join(root,name),bytes,{mode:0o600})
  const sourceBytes=compact(data), receiptBytes=compact(receiptFor(data))
  const approval={schema:'quest-route-synthetic-approval-v1',scope:'synthetic-diagnostic-only',sourceSha256:digest(sourceBytes),receiptSha256:digest(receiptBytes)}
  const approvalBytes=compact(approval)
  write('source.json',sourceBytes);write('receipt.json',receiptBytes);write('approval.json',approvalBytes)
  return { root, write, approval, args:{offline:true,syntheticOnly:true,root,approvalSha256:digest(approvalBytes)},
    cleanup:()=>fs.rmSync(root,{recursive:true,force:true}) }
}

describe('synthetic-only offline #5335 CLI', () => {
  it('requires explicit offline+synthetic-only+root+independent digest, no other flags', () => {
    const valid=['--offline','--synthetic-only','--root=/private/tmp/synthetic-fixture',`--approval-sha256=${'a'.repeat(64)}`]
    expect(parseArgs(valid)).toMatchObject({offline:true,syntheticOnly:true})
    for (let i=0;i<valid.length;i++) expect(()=>parseArgs(valid.filter((_,idx)=>idx!==i))).toThrow()
    expect(()=>parseArgs([...valid,'--api-url=https://invalid.example'])).toThrow()
    expect(()=>parseArgs([...valid,'--apply'])).toThrow()
    expect(()=>parseArgs([...valid,'--source-file=other.js'])).toThrow()
  })
  it('proves only a pinned synthetic shape; no evaluation or network', () => {
    const f=fixture({...source(),intro:'process.exit(77); fetch("https://invalid.example")'})
    const net=jest.spyOn(globalThis,'fetch').mockImplementation(async()=>{throw new Error('network forbidden')})
    try {
      expect(checkSyntheticPacket(f.args)).toMatchObject({status:'verified-synthetic-shape',scope:'synthetic-shape-only',distanceM:2200})
      expect(net).not.toHaveBeenCalled()
      expect(checkSyntheticPacket({...f.args,offline:false})).toMatchObject({status:'HOLD'})
      expect(checkSyntheticPacket({...f.args,syntheticOnly:false})).toMatchObject({status:'HOLD'})
    } finally {net.mockRestore();f.cleanup()}
  })
  it('requires external fixture pin and rejects altered/stale source or receipt', () => {
    const f=fixture();try {
      expect(checkSyntheticPacket({...f.args,approvalSha256:''})).toMatchObject({status:'HOLD'})
      expect(checkSyntheticPacket({...f.args,approvalSha256:'0'.repeat(64)})).toMatchObject({status:'HOLD',reason:'approval-digest'})
      f.write('source.json',compact({...source(),intro:'changed'}));expect(checkSyntheticPacket(f.args)).toMatchObject({status:'HOLD',reason:'source-digest'})
      f.write('source.json',compact(source()));f.write('receipt.json',Buffer.from('{}'));expect(checkSyntheticPacket(f.args)).toMatchObject({status:'HOLD',reason:'receipt-digest'})
    }finally{f.cleanup()}
  })
  it('rejects source outside synthetic namespace and malformed independently pinned fixture manifest', () => {
    const f=fixture({...source(),questId:'not-synthetic'});try{expect(checkSyntheticPacket(f.args)).toMatchObject({status:'HOLD',reason:'source-not-synthetic'})}finally{f.cleanup()}
    const g=fixture();try {
      const malformed=Buffer.from(JSON.stringify(g.approval).replace('"scope":','"scope":"other","scope":'))
      g.write('approval.json',malformed)
      expect(checkSyntheticPacket({...g.args,approvalSha256:digest(malformed)})).toMatchObject({status:'HOLD',reason:'fixture-noncanonical-json'})
    }finally{g.cleanup()}
  })
  it.each([['approval.json',8193],['source.json',65537],['receipt.json',524289]])('rejects oversize %s before reading', (name,size)=>{
    const f=fixture();try{f.write(String(name),Buffer.alloc(Number(size)));expect(checkSyntheticPacket(f.args)).toMatchObject({status:'HOLD',reason:'file-size-limit'})}finally{f.cleanup()}
  })
  it('rejects root alias, file symlink, hardlink and non-private root',()=>{
    const f=fixture();const alias=`${f.root}-alias`;try {
      fs.symlinkSync(f.root,alias);expect(checkSyntheticPacket({...f.args,root:alias})).toMatchObject({status:'HOLD'})
      fs.unlinkSync(path.join(f.root,'receipt.json'));fs.symlinkSync('source.json',path.join(f.root,'receipt.json'))
      expect(checkSyntheticPacket(f.args)).toMatchObject({status:'HOLD',reason:'file-not-private-regular'})
      fs.unlinkSync(path.join(f.root,'receipt.json'));fs.linkSync(path.join(f.root,'source.json'),path.join(f.root,'receipt.json'))
      expect(checkSyntheticPacket(f.args)).toMatchObject({status:'HOLD',reason:'file-not-private-regular'})
      fs.chmodSync(f.root,0o755);expect(checkSyntheticPacket(f.args)).toMatchObject({status:'HOLD',reason:'root-not-canonical-private'})
    }finally{if(fs.existsSync(alias))fs.unlinkSync(alias);f.cleanup()}
  })
  it('fails closed if the opened file identity differs or changes during read',()=>{
    const f=fixture();const real=fs.fstatSync;try {for(const changeAt of [1,2]){
      let calls=0;const stat=jest.spyOn(fs,'fstatSync').mockImplementation((fd, options?: unknown)=>{
        const value=real(fd, options as never);if(++calls!==changeAt)return value
        const changed=Object.create(value);Object.defineProperty(changed,'ino',{value:Number(value.ino)+1});return changed
      })
      try{expect(checkSyntheticPacket(f.args)).toMatchObject({status:'HOLD',reason:'file-identity-changed'})}finally{stat.mockRestore()}
    }}finally{f.cleanup()}
  })
  it('rechecks all three named file identities after reading the final receipt',()=>{
    const f=fixture();const real=fs.lstatSync;let sourceStats=0
    const spy=jest.spyOn(fs,'lstatSync').mockImplementation((filename, options?: unknown)=>{
      const value=real(filename,options as never)
      if(String(filename)!==path.join(f.root,'source.json')||++sourceStats!==3)return value
      const changed=Object.create(value);Object.defineProperty(changed,'ino',{value:Number(value.ino)+1});return changed
    })
    try{expect(checkSyntheticPacket(f.args)).toMatchObject({status:'HOLD',reason:'file-identity-changed'})}
    finally{spy.mockRestore();f.cleanup()}
  })
  it('never follows a manifest-specified path or evaluates non-JSON source',()=>{
    const f=fixture();try {
      const bad=compact({...f.approval,sourceFile:'../outside.js'});f.write('approval.json',bad)
      expect(checkSyntheticPacket({...f.args,approvalSha256:digest(bad)})).toMatchObject({status:'HOLD',reason:'approval-shape'})
      const js=Buffer.from('throw new Error("must not execute")');const approval=compact({...f.approval,sourceSha256:digest(js)})
      f.write('approval.json',approval);f.write('source.json',js)
      expect(checkSyntheticPacket({...f.args,approvalSha256:digest(approval)})).toMatchObject({status:'HOLD',reason:'fixture-noncanonical-json'})
    }finally{f.cleanup()}
  })
})
