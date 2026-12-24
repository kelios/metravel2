'use strict'

// Once-approved release envelope: the growth ceiling is an absolute cap from
// authenticated measured data, not a per-build ratchet. Critical route and
// entry/home pins, marker ownership, payload/forbidden rules and tolerances
// remain byte-for-byte unchanged.
const {roundedByteLimit}=require('./bundleBudgetReport')
const {METRICS,MAINTENANCE,GRANT_CAP}=require('./bundleGrowthPolicy')
const STANDING_SCHEMA='reviewed-performance-budget-standing-v3'
const CARRY_SCHEMA='reviewed-performance-budget-carry-v4'
const VARIANTS=['assistant-off','assistant-on']
const fail=()=>{throw new Error('Unverified reviewed performance standing envelope')}
const check=v=>{if(!v)fail()}
const record=v=>!!v&&typeof v==='object'&&!Array.isArray(v)
const integer=v=>Number.isSafeInteger(v)&&v>=0
const exact=(v,ks)=>record(v)&&Object.keys(v).sort().join('\0')===[...ks].sort().join('\0')
const equal=(a,b)=>a===b||record(a)&&record(b)&&exact(a,Object.keys(b))&&Object.keys(a).every(k=>equal(a[k],b[k]))||
  Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>equal(v,b[i]))
const routeKey=n=>n.split('/').filter(p=>!/^\([^/]+\)$/.test(p)).join('/').replace(/\/index\.html$/,'.html')
const effective=(kb,tol,jitter=0)=>roundedByteLimit(Math.round(kb*tol*10)/10)+jitter

// A small approved reserve is deterministic, so the operator cannot hide an
// oversized cap in a receipt. A currently green row remains untouched: no
// mass raising of dormant caps. Ordinary hard checks still run on the result.
function standingThresholds(before,after,reports){
  const specs=new Map(),consumed=new Set()
  const add=(keys,label,unit,tol=1,jitter=0)=>specs.set(JSON.stringify(keys),{label,unit,tol,jitter})
  for(const [name,row] of Object.entries(before.chunks||{})){
    if(name==='entry'||name==='index:home')continue
    for(const [key,label] of [['maxRawKB','raw'],['maxGzipKB','gzip'],['maxBrotliKB','brotli']])
      if(Object.hasOwn(row,key))add(['chunks',name,key],`${name} (${label})`,'bytes',1+(before.tolerancePct||0)/100,key==='maxBrotliKB'?(row.brotliJitterBytes||0):0)
  }
  if(Object.hasOwn(before.eager||{},'maxBrotliKB'))add(['eager','maxBrotliKB'],'EAGER (brotli)','bytes',1+(before.eager.tolerancePct||0)/100)
  // Only ordinary feature routes, not home, search/map, protected article
  // startup or separately measured assistant route.
  const allowed=new Set(['quests.html','roulette.html','profile.html','articles.html','trips/plan/[id].html'])
  for(const name of Object.keys(before.eager?.maxRequestsByRoute||{}))
    if(allowed.has(routeKey(name)))add(['eager','maxRequestsByRoute',name],`EAGER (requests, ${routeKey(name)})`,'count')
  function compare(a,b,keys=[]){
    if(equal(a,b))return
    if(record(a)&&record(b)){check(exact(a,Object.keys(b)));for(const k of Object.keys(a))compare(a[k],b[k],[...keys,k]);return}
    const spec=specs.get(JSON.stringify(keys))
    check(spec&&Number.isFinite(a)&&Number.isFinite(b)&&a>=0&&b>a)
    const rows=VARIANTS.flatMap(v=>reports[v].breaches.filter(row=>row.label===spec.label&&row.unit===spec.unit))
    check(rows.length>0)
    const oldLimit=spec.unit==='count'?a:effective(a,spec.tol,spec.jitter)
    check(rows.every(row=>integer(row.actual)&&row.actual>oldLimit&&row.limit===oldLimit))
    const measured=Math.max(...rows.map(row=>row.actual))
    if(spec.unit==='count'){
      check(integer(a)&&integer(b)&&integer(before.eager.maxRequests)&&measured<=a+4&&measured<=before.eager.maxRequests)
      check(b===Math.min(measured+2,before.eager.maxRequests))
    }else{
      const eager=keys[0]==='eager'
      // The measured growth must itself be modest. Give at most 5%/2 KiB
      // (named rows) and 1%/8 KiB (aggregate eager startup), rounded once.
      check(measured-oldLimit<=Math.min(eager?16384:65536,Math.max(1024,Math.floor(oldLimit*(eager?0.03:0.20)))))
      const target=measured+Math.min(eager?8192:2048,Math.max(32,Math.floor(oldLimit*(eager?0.01:0.05))))
      check(Number.isSafeInteger(Math.round(b*10))&&Math.abs(b*10-Math.round(b*10))<1e-6&&effective(b,spec.tol,spec.jitter)>=target
        &&effective(b-.1,spec.tol,spec.jitter)<target)
    }
    for(const row of rows)consumed.add(row)
  }
  compare(before,after)
  for(const v of VARIANTS)for(const row of reports[v].breaches)check(consumed.has(row)||METRICS.some(m=>row.label===`GROWTH ${m}`))
}

function standingGrowthDelta(reports,delta){
  check(exact(delta,VARIANTS))
  for(const variant of VARIANTS){
    const growth=reports[variant].growth
    check(growth?.variant===variant&&growth.migration_sha256===undefined&&exact(growth.metrics,METRICS)&&exact(delta[variant],METRICS))
    for(const key of METRICS){
      const row=growth.metrics[key],amount=delta[variant][key]
      check(row.migration===undefined&&integer(row.actual)&&integer(row.limit)&&integer(amount))
      const measured=Math.max(0,row.actual-row.limit)
      // No replenishment on cursor advancement: this exact allowance is
      // granted once, then carried as an absolute envelope by accepted proof.
      check(measured<=GRANT_CAP[key]&&amount===Math.max(0,row.actual+MAINTENANCE[key]-row.limit))
      const breaches=reports[variant].breaches.filter(b=>b.label===`GROWTH ${key}`)
      check(measured===0?breaches.length===0:breaches.length===1&&breaches[0].actual===row.actual&&breaches[0].limit===row.limit&&breaches[0].unit===(key==='all.files'?'count':'bytes'))
    }
  }
}

function verifyStandingOnce(history,receiptBytes){
  // Identical receipt bytes may be staged in an unbound parent before final
  // numeric policy binding. A different standing receipt anywhere in
  // ancestry is a second reset, including one merged from a side branch.
  check(history.every(bytes=>JSON.parse(bytes.toString('utf8')).schema!==STANDING_SCHEMA||bytes.equals(receiptBytes)))
}

module.exports={STANDING_SCHEMA,CARRY_SCHEMA,standingThresholds,standingGrowthDelta,verifyStandingOnce}
