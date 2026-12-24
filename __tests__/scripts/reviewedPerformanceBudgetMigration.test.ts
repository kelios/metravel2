/** @jest-environment node */
const { verifyThresholds, verifyGrowthDelta, verifyReceiptShape, verifySourceBinding, budgetContextMatches } = require('../../scripts/lib/reviewedPerformanceBudgetMigration')
const { createHash } = require('node:crypto')
const { roundedByteLimit } = require('../../scripts/lib/bundleBudgetReport')
const variants = ['assistant-off','assistant-on'] as const
const metrics = ['total.raw','total.gzip','all.raw','all.gzip','all.files'] as const
const h = (char: string,n=64) => char.repeat(n)
const before = () => ({tolerancePct:0,forbiddenChunks:['danger'],forbiddenPayloads:{secret:['marker']},deferredChunks:['locale-en'],measurementReference:{entry_full_brotli_bytes:20},chunks:{entry:{maxBrotliBytes:20,marker:'entry'},foo:{maxGzipKB:2,marker:'foo'}},eager:{maxRequests:29,maxRequestsByRoute:{'search.html':13,'assistant.html':10},maxBrotliKB:690,requestPinReserve:2,payloadRoutes:{foo:{marker:'foo',mustNotLoad:['search.html'],maxRoutes:1}},routeVariants:{'assistant.html':{whenEntry:'screen',whenHtml:'screen-marker',maxRequests:21,maxBrotliKB:578.9}}}})
const breach=(label:string,actual:number,limit:number,unit='count')=>({label,actual,limit,unit})
type Breach=ReturnType<typeof breach>
const reports=(off:Breach[],on:Breach[]=[])=>({'assistant-off':{breaches:off},'assistant-on':{breaches:on}})

describe('reviewed one-release performance migration',()=>{
  it('only admits exact measured existing route and named ceilings including variant specificity',()=>{
    const old=before(),next=before()
    next.eager.maxRequestsByRoute['search.html']=16
    next.eager.routeVariants['assistant.html'].maxRequests=23
    next.chunks.foo.maxGzipKB=2.1
    const probe=reports([breach('EAGER (requests, search.html)',16,13),breach('foo (gzip)',roundedByteLimit(2)+1,roundedByteLimit(2),'bytes')],[breach('EAGER (requests, assistant.html)',23,21)])
    expect(()=>verifyThresholds(old,next,probe)).not.toThrow()
    next.eager.maxRequestsByRoute['search.html']=17
    expect(()=>verifyThresholds(old,next,probe)).toThrow()
    next.eager.maxRequestsByRoute['search.html']=16
    expect(()=>verifyThresholds(old,next,reports(probe['assistant-off'].breaches,[]))).toThrow()
    expect(()=>verifyThresholds(old,next,reports([...probe['assistant-off'].breaches,breach('Forbidden payload',1,0)],probe['assistant-on'].breaches))).toThrow()
  })
  it.each(['forbidden','payload','marker','tolerance','calibration','reserve','classification','newRoute'])('refuses non-performance or scope-expanding %s changes',(kind)=>{
    const old=before(),next=before()
    switch(kind){
    case 'forbidden':next.forbiddenChunks=[];break
    case 'payload':next.eager.payloadRoutes.foo.mustNotLoad=[];break
    case 'marker':next.chunks.foo.marker='other';break
    case 'tolerance':next.tolerancePct=100;break
    case 'calibration':next.chunks.entry.maxBrotliBytes=30;break
    case 'reserve':next.eager.requestPinReserve=0;break
    case 'classification':next.deferredChunks=[];break
    case 'newRoute':Object.assign(next.eager.maxRequestsByRoute,{'other.html':100});break
    }
    expect(()=>verifyThresholds(old,next,reports([]))).toThrow()
  })
  it('grants only positive measured delta per variant and leaves prior policy arithmetic separate',()=>{
    const delta=Object.fromEntries(variants.map(v=>[v,Object.fromEntries(metrics.map(m=>[m,0]))]))
    const probe=Object.fromEntries(variants.map(v=>[v,{breaches:[] as Breach[],growth:{variant:v,metrics:Object.fromEntries(metrics.map(m=>[m,{actual:100,limit:100}]))}}]))
    delta['assistant-off']['all.files']=2;probe['assistant-off'].growth.metrics['all.files'].actual=102;probe['assistant-off'].breaches=[breach('GROWTH all.files',102,100)]
    expect(()=>verifyGrowthDelta(probe,delta)).not.toThrow()
    delta['assistant-off']['all.files']=3;expect(()=>verifyGrowthDelta(probe,delta)).toThrow()
    delta['assistant-off']['all.files']=1000;probe['assistant-off'].growth.metrics['all.files'].actual=1100;probe['assistant-off'].breaches=[breach('GROWTH all.files',1100,100)];expect(()=>verifyGrowthDelta(probe,delta)).toThrow()
  })
  it('binds exact prior descriptor and old/new budget bytes, unchanged growth, same probe tree and current bound policy',()=>{
    const digest=(b:Buffer)=>createHash('sha256').update(b).digest('hex')
    const base=h('a',40),probe=h('b',40),referenceBytes=Buffer.from(JSON.stringify({release_sha:base}))
    const binding={bound:true,referenceBytes},old=Buffer.from('old'),next=Buffer.from('next'),growth=Buffer.from('stable growth')
    const receipt={schema:'reviewed-performance-budget-migration-v1',task:5381,base_sha:base,probe_sha:probe,reference_sha256:digest(referenceBytes),old_budget_sha256:digest(old),new_budget_sha256:digest(next),growth_policy_sha256:digest(growth),variants:Object.fromEntries(variants.map((v,i)=>[v,{archive:`${probe}-20261223T012345678Z-${i+1}`,manifest_sha256:h('1'),report_sha256:h('2'),log_name:`prod-${probe.slice(0,9)}-20261223T01234${i}Z.log`,report_name:`bundle-budget-v1-${probe}-20261223T012345678Z-${h('2',15)}${i}.json`}])) ,growth_delta:Object.fromEntries(variants.map(v=>[v,Object.fromEntries(metrics.map(m=>[m,0]))]))}
    const paths=['config/reviewed-performance-budget-migration.json','config/granular-numeric-policy.json','config/bundle-budget.json']
    expect(verifySourceBinding(receipt,binding,binding,old,next,growth,old,growth,growth,paths)).toEqual({release_sha:base})
    expect(()=>verifySourceBinding({...receipt,old_budget_sha256:h('f')},binding,binding,old,next,growth,old,growth,growth,paths)).toThrow()
    expect(()=>verifySourceBinding({...receipt,new_budget_sha256:h('f')},binding,binding,old,next,growth,old,growth,growth,paths)).toThrow()
    expect(()=>verifySourceBinding(receipt,binding,binding,old,next,growth,next,growth,growth,paths)).toThrow()
    expect(()=>verifySourceBinding(receipt,binding,binding,old,next,growth,old,Buffer.from('changed growth'),growth,paths)).toThrow()
    expect(()=>verifySourceBinding(receipt,{...binding,bound:false},binding,old,next,growth,old,growth,growth,paths)).toThrow()
    expect(()=>verifySourceBinding(receipt,binding,{...binding,referenceBytes:Buffer.from('{}')},old,next,growth,old,growth,growth,paths)).toThrow()
    expect(()=>verifySourceBinding(receipt,binding,binding,old,next,growth,old,growth,growth,[...paths,'components/Unreviewed.tsx'])).toThrow()
  })
  it('rejects forged/missing receipt scope and all non-exact context budget transitions',()=>{
    const receipt={schema:'reviewed-performance-budget-migration-v1',task:5381,base_sha:h('a',40),probe_sha:h('b',40),reference_sha256:h('c'),old_budget_sha256:h('d'),new_budget_sha256:h('e'),growth_policy_sha256:h('f'),variants:Object.fromEntries(variants.map((v,i)=>[v,{archive:`${h('b',40)}-20261223T012345678Z-${i+1}`,manifest_sha256:h('1'),report_sha256:h('2'),log_name:`prod-${h('b',9)}-20261223T01234${i}Z.log`,report_name:`bundle-budget-v1-${h('b',40)}-20261223T012345678Z-${h('2',15)}${i}.json`}])) ,growth_delta:Object.fromEntries(variants.map(v=>[v,Object.fromEntries(metrics.map(m=>[m,0]))]))}
    expect(()=>verifyReceiptShape(receipt)).not.toThrow()
    expect(()=>verifyReceiptShape({...receipt,reference_sha256:'forged'})).toThrow()
    expect(()=>verifyReceiptShape({...receipt,base_sha:receipt.probe_sha})).toThrow()
    expect(()=>verifyReceiptShape({...receipt,variants:{'assistant-off':receipt.variants['assistant-off']}})).toThrow()
    expect(budgetContextMatches(h('d'),h('e'),null)).toBe(false)
    const checked={oldFingerprint:h('d'),newFingerprint:h('e')}
    expect(budgetContextMatches(h('d'),h('e'),checked)).toBe(true)
    expect(budgetContextMatches(h('f'),h('e'),checked)).toBe(false)
    expect(budgetContextMatches(h('d'),h('f'),checked)).toBe(false)
    expect(budgetContextMatches(h('d'),h('d'),checked)).toBe(false)
    expect(budgetContextMatches(h('d'),h('d'),null)).toBe(true)
  })
})

describe('exhausted accepted growth renewal',()=>{
  const renewal=require('../../scripts/lib/reviewedPerformanceRenewal')
  const policyLib=require('../../scripts/lib/bundleGrowthPolicy')
  const vector=Object.fromEntries(metrics.map(m=>[m,100]))
  const source=h('a',40)
  const policy=()=>({schema_version:1,epoch:'2026-12-23',maintenance:policyLib.MAINTENANCE,grant_cap:policyLib.GRANT_CAP,
    anchors:Object.fromEntries(variants.map(variant=>[variant,{variant,kind:variant==='assistant-off'?'verified-production':'canonical-assistant-probe',epoch:'2026-12-23',generated_at:'2026-12-23T00:00:00Z',source_sha:source,previous_envelope:{...vector}}])),grants:[]})
  it('only carries the exact reviewed source with no active grant, transition or reserve reset',()=>{
    const old=policy(),next=policy()
    expect(()=>renewal.verifyRenewedPolicy(old,next,source)).not.toThrow()
    expect(()=>renewal.verifyRenewedPolicy(old,{...next,grants:[{task:1}]},source)).toThrow()
    expect(()=>renewal.verifyRenewedPolicy(old,{...next,context_transitions:[]},source)).toThrow()
    expect(()=>renewal.verifyRenewedPolicy(old,{...next,maintenance:{...next.maintenance,'all.raw':999}},source)).toThrow()
    expect(()=>renewal.verifyRenewedPolicy(old,next,h('b',40))).toThrow()
  })
  it('rejects a forged carried metric, hidden reserve, or probe total inconsistent with actual measurements',()=>{
    const variant='assistant-off',anchor=policy().anchors[variant]
    const report={measurement_status:'complete',dirty:false,sha:source,build_run_id:h('b',32),toolchain:{fingerprint:h('c')},config:{fingerprint:h('d')},
      errors:[],breaches:[],verdict:'pass',measurements:{eager:{status:'complete'},all:{raw:100,gzip:100,brotli:100,files:1},total:{raw:100,gzip:100,brotli:100},deferred:{raw:0,gzip:0,brotli:0},files:{'a.js':{raw:100,gzip:100,brotli:100}}},
      growth:{variant,pass:true,anchor_sha:source,epoch:anchor.epoch,metrics:Object.fromEntries(metrics.map(m=>[m,{actual:m==='all.files'?1:100,limit:m==='all.files'?1:100,remaining:0,delta:0,carried:m==='all.files'?1:100,baseline:m==='all.files'?1:100,reserve:policyLib.MAINTENANCE[m],granted:0}]))}}
    anchor.previous_envelope['all.files']=1
    expect(()=>renewal.verifyExhaustedEnvelope(anchor,report,variant)).not.toThrow()
    expect(()=>renewal.verifyProbeGrowth(report,anchor,variant)).not.toThrow()
    anchor.previous_envelope['all.raw']=101
    expect(()=>renewal.verifyExhaustedEnvelope(anchor,report,variant)).toThrow()
    anchor.previous_envelope['all.raw']=100
    report.growth.metrics['all.raw'].actual=101
    expect(()=>renewal.verifyProbeGrowth(report,anchor,variant)).toThrow()
    report.growth.metrics['all.raw'].actual=100
    report.growth.metrics['all.raw'].granted=1
    expect(()=>renewal.verifyProbeGrowth(report,anchor,variant)).toThrow()
  })
  it('binds a growth-only sibling with distinct exact renewal schema; no hard change or file growth',()=>{
    const digest=(b:Buffer)=>createHash('sha256').update(b).digest('hex')
    const probe=h('b',40),referenceBytes=Buffer.from(JSON.stringify({release_sha:source})),binding={bound:true,referenceBytes}
    const old=Buffer.from('same hard'),growth=Buffer.from('renewed exact policy')
    const receipt={schema:'reviewed-performance-budget-renewal-v2',task:5381,base_sha:source,probe_sha:probe,reference_sha256:digest(referenceBytes),
      old_budget_sha256:digest(old),new_budget_sha256:digest(old),growth_policy_sha256:digest(growth),
      variants:Object.fromEntries(variants.map((v,i)=>[v,{archive:`${probe}-20261223T012345678Z-${i+1}`,manifest_sha256:h('1'),report_sha256:h('2'),log_name:`prod-${probe.slice(0,9)}-20261223T01234${i}Z.log`,report_name:`bundle-budget-v1-${probe}-20261223T012345678Z-${h('2',15)}${i}.json`}])),
      growth_delta:Object.fromEntries(variants.map(v=>[v,Object.fromEntries(metrics.map(m=>[m,m.endsWith('raw')?1:0]))])),
      renewal:{accepted_migration_sha256:h('a'),off_dry_archive:`${source}-20261223T012345678Z-1`}}
    const paths=['config/reviewed-performance-budget-migration.json','config/granular-numeric-policy.json']
    expect(verifySourceBinding(receipt,binding,binding,old,old,growth,old,Buffer.from('old growth'),growth,paths)).toEqual({release_sha:source})
    expect(()=>verifySourceBinding(receipt,binding,binding,old,Buffer.from('different hard'),growth,old,Buffer.from('old growth'),growth,paths)).toThrow()
    expect(()=>verifySourceBinding(receipt,binding,binding,old,old,growth,old,Buffer.from('old growth'),growth,[...paths,'config/bundle-growth-policy.json'])).toThrow()
    expect(()=>verifyReceiptShape({...receipt,renewal:{...receipt.renewal,off_dry_archive:'../forged'}})).toThrow()
    receipt.growth_delta['assistant-on']['all.files']=1
    expect(()=>verifyReceiptShape(receipt)).toThrow()
  })
})
