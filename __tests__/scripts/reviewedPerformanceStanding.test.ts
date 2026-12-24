/** @jest-environment node */
const {standingThresholds,standingGrowthDelta,verifyStandingOnce,STANDING_SCHEMA,CARRY_SCHEMA}=require('../../scripts/lib/reviewedPerformanceStanding')
const {MAINTENANCE,METRICS,GRANT_CAP}=require('../../scripts/lib/bundleGrowthPolicy')
const {verifyReceiptShape,verifySourceBinding}=require('../../scripts/lib/reviewedPerformanceBudgetMigration')
const {verifyCarriedEnvelope,verifyProbeGrowth}=require('../../scripts/lib/reviewedPerformanceRenewal')
const {roundedByteLimit}=require('../../scripts/lib/bundleBudgetReport')
const {createHash}=require('node:crypto')
const variants=['assistant-off','assistant-on'] as const
const budget=()=>({tolerancePct:0,forbiddenChunks:['danger'],forbiddenPayloads:{secret:['marker']},deferredChunks:['locale-en'],measurementReference:{entry_full_brotli_bytes:20},chunks:{entry:{maxBrotliBytes:20,maxGzipKB:2,marker:'entry'},foo:{maxGzipKB:2,marker:'foo'}},eager:{maxRequests:29,maxRequestsByRoute:{'search.html':13,'quests.html':19},maxBrotliKB:690,requestPinReserve:2,payloadRoutes:{foo:{marker:'foo',mustNotLoad:['search.html'],maxRoutes:1}}}})
const breach=(label:string,actual:number,limit:number,unit='count')=>({label,actual,limit,unit})
const reports=(off:any[],on:any[]=[])=>({'assistant-off':{breaches:off},'assistant-on':{breaches:on}})
const h=(char:string,n=64)=>char.repeat(n)
const hash=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex')

describe('one-time standing reserve',()=>{
  it('grants deterministic bounded measured headroom without changing critical pins',()=>{
    const old=budget(),next=budget()
    const oldLimit=roundedByteLimit(2),actual=oldLimit+10
    const target=actual+Math.floor(oldLimit*.05)
    let kb=2
    while(roundedByteLimit(kb)<target)kb=Math.round((kb+.1)*10)/10
    next.chunks.foo.maxGzipKB=kb
    next.eager.maxRequestsByRoute['quests.html']=23
    const verified=reports([breach('foo (gzip)',actual,oldLimit,'bytes'),breach('EAGER (requests, quests.html)',21,19)])
    expect(()=>standingThresholds(old,next,verified)).not.toThrow()
    next.eager.maxRequestsByRoute['quests.html']=24
    expect(()=>standingThresholds(old,next,verified)).toThrow()
    next.eager.maxRequestsByRoute['quests.html']=23
    next.chunks.foo.maxGzipKB=kb+.1
    expect(()=>standingThresholds(old,next,verified)).toThrow()
  })
  it.each(['entry','home','protected route','forbidden','payload','reserve','tolerance','unused row','global request'])('rejects %s bypasses',(kind)=>{
    const old=budget(),next=budget()
    switch(kind){
      case 'entry':next.chunks.entry.maxGzipKB=3;break
      case 'home':Object.assign(next.chunks,{'index:home':{maxGzipKB:3}});break
      case 'protected route':next.eager.maxRequestsByRoute['search.html']=20;break
      case 'forbidden':next.forbiddenChunks=[];break
      case 'payload':next.eager.payloadRoutes.foo.mustNotLoad=[];break
      case 'reserve':next.eager.requestPinReserve=0;break
      case 'tolerance':next.tolerancePct=100;break
      case 'unused row':next.chunks.foo.maxGzipKB=2.2;break
      case 'global request':next.eager.maxRequests=100;break
    }
    expect(()=>standingThresholds(old,next,reports([]))).toThrow()
  })
  it('does not waive forbidden or unrecognized failures, and refuses runaway growth',()=>{
    const old=budget(),next=budget()
    expect(()=>standingThresholds(old,next,reports([breach('forbidden payload',1,0)]))).toThrow()
    next.chunks.foo.maxGzipKB=100
    expect(()=>standingThresholds(old,next,reports([breach('foo (gzip)',100000,2048,'bytes')]))).toThrow()
  })
  it('sets only exact positive measured growth plus fixed once-approved reserve',()=>{
    const delta=Object.fromEntries(variants.map(v=>[v,Object.fromEntries(METRICS.map((m:string)=>[m,MAINTENANCE[m]]))]))
    const measured=Object.fromEntries(variants.map(v=>[v,{breaches:[] as any[],growth:{variant:v,metrics:Object.fromEntries(METRICS.map((m:string)=>[m,{actual:100,limit:100}]))}}]))
    measured['assistant-off'].growth.metrics['all.raw'].actual=123
    measured['assistant-off'].breaches.push(breach('GROWTH all.raw',123,100,'bytes'))
    delta['assistant-off']['all.raw']+=23
    expect(()=>standingGrowthDelta(measured,delta)).not.toThrow()
    delta['assistant-off']['all.raw']++
    expect(()=>standingGrowthDelta(measured,delta)).toThrow()
    measured['assistant-off'].growth.metrics['all.raw'].actual=100+GRANT_CAP['all.raw']+1
    measured['assistant-off'].breaches=[breach('GROWTH all.raw',100+GRANT_CAP['all.raw']+1,100,'bytes')]
    delta['assistant-off']['all.raw']=GRANT_CAP['all.raw']+1+MAINTENANCE['all.raw']
    expect(()=>standingGrowthDelta(measured,delta)).toThrow()
  })
  it('cannot grant a second standing envelope in a source ancestry',()=>{
    const current=Buffer.from(JSON.stringify({schema:STANDING_SCHEMA,probe:'current'}))
    expect(()=>verifyStandingOnce([Buffer.from(JSON.stringify({schema:'reviewed-performance-budget-migration-v1'})),current],current)).not.toThrow()
    expect(()=>verifyStandingOnce([Buffer.from(JSON.stringify({schema:STANDING_SCHEMA,probe:'old'}))],current)).toThrow()
  })
  it('carry schema must retain the exact hard config and zero additional growth grants',()=>{
    const base=h('a',40),probe=h('b',40),referenceBytes=Buffer.from(JSON.stringify({release_sha:base})),binding={bound:true,referenceBytes}
    const old=Buffer.from('same hard'),growth=Buffer.from('carry'),prior=Buffer.from('prior')
    const receipt={schema:CARRY_SCHEMA,task:5381,base_sha:base,probe_sha:probe,reference_sha256:hash(referenceBytes),old_budget_sha256:hash(old),new_budget_sha256:hash(old),growth_policy_sha256:hash(growth),variants:Object.fromEntries(variants.map((v,i)=>[v,{archive:`${probe}-20261223T012345678Z-${i+1}`,manifest_sha256:h('1'),report_sha256:h('2'),log_name:`prod-${probe.slice(0,9)}-20261223T01234${i}Z.log`,report_name:`bundle-budget-v1-${probe}-20261223T012345678Z-${h('2',15)}${i}.json`}])),growth_delta:Object.fromEntries(variants.map(v=>[v,Object.fromEntries(METRICS.map((m:string)=>[m,0]))])),renewal:{accepted_migration_sha256:h('a'),off_dry_archive:`${base}-20261223T012345678Z-1`}}
    const paths=['config/reviewed-performance-budget-migration.json','config/granular-numeric-policy.json']
    expect(()=>verifyReceiptShape(receipt)).not.toThrow()
    expect(()=>verifySourceBinding(receipt,binding,binding,old,old,growth,old,prior,growth,paths)).not.toThrow()
    receipt.growth_delta['assistant-on']['all.raw']=1
    expect(()=>verifyReceiptShape(receipt)).toThrow()
  })
  it('carries accepted non-exhausted ceiling exactly: no refilling, fake baseline or unused headroom erasure',()=>{
    const variant='assistant-off',source=h('a',40),epoch='2026-12-24'
    const values=Object.fromEntries(METRICS.map((m:string)=>[m,m==='all.files'?1:100]))
    const measurement={measurement_status:'complete',dirty:false,sha:source,build_run_id:h('b',32),toolchain:{fingerprint:h('c')},config:{fingerprint:h('d')},errors:[],breaches:[],verdict:'pass',measurements:{eager:{status:'complete'},all:{raw:100,gzip:100,brotli:100,files:1},total:{raw:100,gzip:100,brotli:100},deferred:{raw:0,gzip:0,brotli:0},files:{'a.js':{raw:100,gzip:100,brotli:100}}}}
    const limits=Object.fromEntries(METRICS.map((m:string)=>[m,values[m]+MAINTENANCE[m]+1]))
    const anchor={source_sha:source,epoch,previous_envelope:limits}
    const report={...measurement,growth:{variant,pass:true,anchor_sha:source,epoch,metrics:Object.fromEntries(METRICS.map((m:string)=>[m,{actual:values[m],limit:limits[m],remaining:limits[m]-values[m],carried:limits[m],baseline:values[m],reserve:MAINTENANCE[m],granted:0,delta:0}]))}}
    expect(()=>verifyCarriedEnvelope(anchor,report,variant)).not.toThrow()
    expect(()=>verifyProbeGrowth(report,anchor,variant,true,measurement)).not.toThrow()
    report.growth.metrics['all.raw'].baseline++
    expect(()=>verifyProbeGrowth(report,anchor,variant,true,measurement)).toThrow()
    report.growth.metrics['all.raw'].baseline--
    report.growth.metrics['all.raw'].limit--
    expect(()=>verifyCarriedEnvelope(anchor,report,variant)).toThrow()
    expect(()=>verifyProbeGrowth(report,anchor,variant,true,measurement)).toThrow()
  })
})

describe('authenticated standing carry source',()=>{
  it('requires the original measured cap, not matching self-reported forged numbers',()=>{
    const fs=require('node:fs'),path=require('node:path')
    const {makeTempDir,removeDir,runIsolatedGit}=require('./cli-test-utils')
    const growth=require('../../scripts/lib/bundleGrowthPolicy')
    const migration=require('../../scripts/lib/reviewedPerformanceBudgetMigration')
    const root=makeTempDir('standing-proof-')
    try{
      const env={GIT_CONFIG_GLOBAL:'/dev/null',GIT_CONFIG_SYSTEM:'/dev/null',GIT_AUTHOR_NAME:'standing fixture',GIT_AUTHOR_EMAIL:'fixture@example.invalid',GIT_COMMITTER_NAME:'standing fixture',GIT_COMMITTER_EMAIL:'fixture@example.invalid'}
      const git=(args:string[])=>{const r=runIsolatedGit(args,root,env);if(r.status!==0)throw Error(r.stderr);return r.stdout.trim()}
      git(['init','-q']);fs.mkdirSync(path.join(root,'config'))
      const bytes=Buffer.from(JSON.stringify({schema:STANDING_SCHEMA}))
      fs.writeFileSync(path.join(root,migration.FILE),bytes)
      git(['add','.']);git(['commit','-qm','standing fixture'])
      const source=git(['rev-parse','HEAD']),digest=hash(bytes),variant='assistant-off'
      const limits=Object.fromEntries(METRICS.map((m:string)=>[m,101]))
      const anchor={source_sha:source,standing_receipt_sha256:digest,previous_envelope:{...limits}}
      const reference={sha:source,growth:{variant,pass:true,migration_sha256:digest,metrics:Object.fromEntries(METRICS.map((m:string)=>[m,{limit:101}]))}}
      jest.spyOn(migration,'verifyRecordedMigration').mockReturnValue(undefined)
      const verify=jest.spyOn(migration,'readReviewedMigration').mockReturnValue({sha256:digest,reports:{[variant]:{growth:{metrics:Object.fromEntries(METRICS.map((m:string)=>[m,{limit:100}]))}}},delta:{[variant]:Object.fromEntries(METRICS.map((m:string)=>[m,1]))}})
      expect(growth.validateStandingCarry(root,anchor,reference,variant)).toBe(true)
      expect(verify).toHaveBeenCalledWith(root,source)
      anchor.previous_envelope['all.raw']=102;reference.growth.metrics['all.raw'].limit=102
      expect(growth.validateStandingCarry(root,anchor,reference,variant)).toBe(false)
    }finally{jest.restoreAllMocks();removeDir(root)}
  })
})
