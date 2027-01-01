'use strict'

// Diagnostic probes may fail the old performance guard, but their publicly
// archived bytes must still prove every measurement. No failed probe becomes
// lineage or deployment evidence. Recompute using the normal compressor and
// exact Metro metadata removal; never trust a report's self-declared breach.
const fs=require('node:fs')
const path=require('node:path')
const {createHash}=require('node:crypto')
const {registryFromSources,stripCompactChunkMetadata}=require('./webChunkMetadataArtifact')
const {compressedSizesSync}=require('./compressedSizes')
const {readRouteVariants,resolveEagerRoutePolicy}=require('./eagerRouteVariants')
const {roundedByteLimit}=require('./bundleBudgetReport')
const {nativeExpoManifestFields}=require('./nativeExpoManifestFields')
const JS='_expo/static/js/web/'
const hash=b=>createHash('sha256').update(b).digest('hex')
const fail=()=>{throw new Error('Unverified reviewed performance budget archive')}
const assert=v=>{if(!v)fail()}
const record=v=>v&&typeof v==='object'&&!Array.isArray(v)
const stable=v=>Array.isArray(v)?v.map(stable):record(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v
const equal=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b))
const size=(raw=0,gzip=0,brotli=0)=>({raw,gzip,brotli})
const add=(a,b)=>size(a.raw+b.raw,a.gzip+b.gzip,a.brotli+b.brotli)
const subtract=(a,b)=>size(a.raw-b.raw,a.gzip-b.gzip,a.brotli-b.brotli)
const sum=rows=>Object.values(rows).reduce(add,size())
const routeKey=n=>n.split('/').filter(p=>!/^\([^/]+\)$/.test(p)).join('/').replace(/\/index\.html$/,'.html')
const logical=n=>n.replace(/\.js$/,'').replace(/-[0-9a-f]{6,}$/i,'')
const safe=n=>typeof n==='string'&&n.length<=512&&!n.includes('\\')&&n.split('/').every(p=>p&&p!=='.'&&p!=='..'&&![...p].some(c=>c.charCodeAt(0)<=31))

function readClient(dir,manifest) {
  const client=path.join(dir,'client'),files=manifest.files
  assert(record(files)&&Object.keys(files).length<=1024&&fs.realpathSync(client)===path.resolve(client))
  const buffers=new Map();let total=0,visited=0
  function walk(rel='') {
    assert(rel.split('/').length<=64)
    for(const entry of fs.readdirSync(path.join(client,rel),{withFileTypes:true})) {
      const name=path.posix.join(rel,entry.name);assert(++visited<=4096&&safe(name)&&!entry.isSymbolicLink())
      if(entry.isDirectory()) {walk(name);continue}
      assert(entry.isFile()&&Object.hasOwn(files,name)&&!buffers.has(name)&&buffers.size<1024)
      const file=path.join(client,name),stat=fs.lstatSync(file),row=files[name]
      assert(stat.isFile()&&Number.isSafeInteger(row.raw)&&row.raw>=0&&stat.size===row.raw&&fs.realpathSync(file)===path.resolve(file))
      total+=stat.size;assert(total<=64*1024*1024)
      const bytes=fs.readFileSync(file);assert(bytes.length===row.raw&&hash(bytes)===row.sha256)
      buffers.set(name,bytes)
    }
  }
  walk();assert(buffers.size===Object.keys(files).length&&buffers.has('.build-source.json')&&buffers.has('index.html'))
  const marker=JSON.parse(buffers.get('.build-source.json').toString('utf8'));assert(marker.sha===manifest.source_sha&&marker.dirty===false)
  return buffers
}
function measureJs(buffers,budget) {
  const js=new Map([...buffers].filter(([n])=>n.startsWith(JS)&&n.endsWith('.js')).map(([n,b])=>[n.slice(JS.length),b]))
  assert(js.size>0&&[...js.keys()].every(n=>!n.includes('/')))
  const sources=new Map([...js].map(([n,b])=>{const s=b.toString('utf8');assert(Buffer.from(s).equals(b));return[n,s]}))
  const registry=registryFromSources(sources.values()), rows=[...js].map(([name,buf])=>{
    const source=sources.get(name),normalized=stripCompactChunkMetadata(source,registry),basis=normalized.length===source.length?buf:Buffer.from(normalized)
    return {name,buf,normalized,basis}
  })
  // Re-use the exact normal production compressor incl loader-aware Brotli.
  const compressed=compressedSizesSync(rows.flatMap(r=>r.buf===r.basis?[r.buf]:[r.buf,r.basis]));let i=0
  const files=Object.create(null),named=Object.create(null),owners=new Map()
  for(const [key,row] of Object.entries(budget.chunks||{})) if(key.includes(':')) {
    const group=key.split(':')[0];if(!owners.has(group))owners.set(group,[]);owners.get(group).push({key,marker:row.marker})
  }
  for(const r of rows) {
    const full=compressed[i++],normalized=r.buf===r.basis?full:compressed[i++],actual=size(r.buf.length,full.gzip,full.brotli),feature=size(r.basis.length,normalized.gzip,normalized.brotli)
    files[r.name]=actual
    let key=logical(r.name);const group=/^__shared-[0-9a-f]+$/.test(key)?'__shared':key
    const candidates=owners.get(group)||[],matches=candidates.filter(owner=>r.normalized.includes(owner.marker))
    assert(matches.length<=1&&(group==='__shared'||candidates.length===0||matches.length===1))
    if(matches.length===1)key=matches[0].key
    const prior=named[key]||{...size(),files:{}}
    named[key]={...add(prior,feature),files:{...prior.files,[r.name]:feature}}
  }
  for(const rows of owners.values())for(const owner of rows)assert(Object.keys(named[owner.key]?.files||{}).length===1)
  const all={...sum(files),files:Object.keys(files).length},deferred=sum(Object.entries(named).filter(([k])=>(budget.deferredChunks||[]).includes(k)).map(([,row])=>row)),total=subtract(all,deferred)
  return {files,named,all,deferred,total,sources}
}
function routePins(effective) {
  const requestPins=new Map(),bytePins=new Map()
  for(const [key,limit] of Object.entries(effective.maxRequestsByRoute||{}))requestPins.set(routeKey(key),Math.min(limit,requestPins.get(routeKey(key))??Infinity))
  for(const [key,limit] of Object.entries(effective.maxBrotliKBByRoute||{}))bytePins.set(routeKey(key),Math.min(limit,bytePins.get(routeKey(key))??Infinity))
  return {requestPins,bytePins}
}
function measureHtml(buffers,budget,js) {
  const documents=Object.create(null), routeRows=Object.create(null), delivery=Object.create(null)
  const variants=readRouteVariants(budget.eager)
  for(const variant of variants) delivery[routeKey(variant.route)]={chunk:variant.chunk,marker:variant.whenHtml,emitted:Object.keys(js.files).some(file=>logical(file)===variant.chunk),documents:[]}
  const html=new Map([...buffers].filter(([n])=>n.endsWith('.html')).map(([n,b])=>[n,b.toString('utf8')]))
  const effective=resolveEagerRoutePolicy(budget.eager,variant=>{
    const key=routeKey(variant.route);return delivery[key].emitted&&[variant.route,key].some(n=>html.get(n)?.includes(variant.whenHtml))
  }).policy
  const {requestPins,bytePins}=routePins(effective)
  for(const [name,body] of html) {
    const key=routeKey(name), scripts=new Set([...body.matchAll(/<script\b[^>]*\bsrc=["']([^"']+\.js(?:\?[^"']*)?)["']/gi)].map(m=>{try{return path.basename(new URL(m[1],'https://metravel.invalid').pathname)}catch{return null}}).filter(Boolean))
    if(delivery[key])delivery[key].documents.push({rendered:body.includes(delivery[key].marker),initial_script:[...scripts].some(f=>logical(f)===delivery[key].chunk)})
    if(!scripts.size)continue
    assert([...scripts].every(f=>Object.hasOwn(js.files,f)))
    const row={...sum([...scripts].map(f=>js.files[f])),requests:scripts.size,missing_files:[]}
    documents[name]=row
    routeRows[key]={requests:Math.max(row.requests,routeRows[key]?.requests||0),limit:requestPins.get(key)??effective.maxRequests??null,missing_files:[]}
  }
  assert(Object.keys(documents).length>0&&delivery['assistant.html']?.documents.length>0&&Object.values(delivery).every(row=>row.documents.length&&row.documents.every(d=>d.rendered===row.emitted&&d.initial_script===row.emitted)))
  const worst=Math.max(...Object.values(documents).map(d=>d.requests)),worstBytes=Math.max(...Object.values(documents).map(d=>d.brotli))
  const routeBrotli=Object.create(null);for(const [name,row] of Object.entries(documents))routeBrotli[routeKey(name)]=Math.max(routeBrotli[routeKey(name)]||0,row.brotli)
  return {documents,routeRows,delivery,worst,worstBytes,routeBrotli,effective,requestPins,bytePins}
}
function assertHardBreaches(report,budget,js,html) {
  const rows=new Map(),tol=1+(budget.tolerancePct||0)/100,eagerTol=1+(html.effective.tolerancePct||0)/100
  const add=(label,actual,limit,unit,basis,rounded)=>{
    assert(Number.isSafeInteger(actual)&&actual>=0&&Number.isSafeInteger(limit)&&limit>=0)
    if(actual>limit)rows.set(label,{actual,limit,unit,basis,policy:unit==='bytes'?'exact_bytes':undefined,...rounded})
  }
  const checkKiB=(label,actual,kb,tolerance,basis,jitter=0)=>{
    const checked=Math.round(kb*tolerance*10)/10
    // The guard charges jitter after rounding and reports that final limit in bytes.
    add(label,actual,roundedByteLimit(checked)+jitter,'bytes',basis,jitter?undefined:
      {policy:'rounded_kib_0.1',configured_limit_kib:kb,checked_limit_kib:checked})
  }
  const ceilings=[['maxRawKB','raw'],['maxGzipKB','gzip'],['maxBrotliKB','brotli']]
  for(const [name,chunk] of Object.entries(budget.chunks||{})) {
    const measured=js.named[name];if(!measured){assert(!Object.hasOwn(chunk,'maxBrotliBytes'));continue}
    for(const [k,metric] of ceilings)if(Object.hasOwn(chunk,k)){
      const jitter=metric==='brotli'?chunk.brotliJitterBytes:0
      checkKiB(`${name} (${metric})`,measured[metric],chunk[k],tol,jitter?'configured_chunks_without_loader_metadata':undefined,jitter)
    }
    if(Object.hasOwn(chunk,'maxBrotliBytes'))add(`${name} (brotli bytes)`,sum(Object.keys(measured.files).map(f=>js.files[f])).brotli,chunk.maxBrotliBytes+(chunk.brotliHeadroomBytes||0),'bytes','full_chunk_with_loader_metadata')
  }
  const eager=html.effective
  for(const [k,m] of ceilings)if(Object.hasOwn(eager,k))checkKiB(`EAGER (${m})`,report.measurements.eager[m],eager[k],eagerTol,'html_scripts_with_loader_metadata')
  for(const [key,lim] of html.bytePins)checkKiB(`EAGER (brotli, ${key})`,html.routeBrotli[key],lim,eagerTol,'html_scripts_with_loader_metadata')
  for(const [key,lim] of Object.entries(eager.maxBrotliBytesByRoute||{}))add(`EAGER (brotli bytes, ${routeKey(key)})`,html.routeBrotli[routeKey(key)],lim,'bytes','html_scripts_with_loader_metadata')
  for(const [key,lim] of html.requestPins)add(`EAGER (requests, ${key})`,html.routeRows[key]?.requests,lim,'count')
  const worstLabel=`EAGER (requests, worst HTML ${report.measurements.eager.requests_route})`
  if(eager.maxRequests!==undefined)add(worstLabel,html.worst,eager.maxRequests,'count')
  const claimed=[...report.breaches,...(report.warnings||[])].filter(b=>!b.label.startsWith('GROWTH '));assert(claimed.length===rows.size)
  const warnings=new Set(report.warnings||[])
  for(const row of claimed){
    const expected=rows.get(row.label)
    assert(expected&&row.actual===expected.actual&&row.limit===expected.limit&&row.unit===expected.unit&&row.basis===expected.basis)
    // Historical failed probes may omit rounding metadata. New warnings must match it.
    if(warnings.has(row))assert(row.policy===expected.policy&&row.checked_limit_kib===expected.checked_limit_kib
      &&row.configured_limit_kib===expected.configured_limit_kib)
    rows.delete(row.label)
  }
  assert(rows.size===0)
}
function assertSupportedPolicy(report,budget) {
  // The actual current policy has no payload-route or legacy TOTAL Brotli
  // ceiling; do not silently admit an unsupported older/newer policy shape.
  assert(budget.growthPolicy==='config/bundle-growth-policy.json'&&budget.eager?.htmlRoutes===true&&Array.isArray(budget.eager.chunks)&&budget.eager.chunks.length>0
    && Object.keys(budget.eager.payloadRoutes||{}).length===0&&Object.keys(report.measurements.eager.payload_routes||{}).length===0
    && !Object.hasOwn(budget.total||{},'maxBrotliKB'))
}

// Only for the current canonical build. Reuse its measured rows rather than
// recompressing the entire export. Reconstruct the applicable limits without
// trusting either the presence of warnings or the limits supplied in them.
function verifyMeasuredThresholds(report,budget) {
  assertSupportedPolicy(report,budget)
  const m=report.measurements,e=m.eager
  assert(e.source==='html_routes'&&e.status==='complete'&&report.verdict==='pass'&&report.breaches.length===0)
  const effective=resolveEagerRoutePolicy(budget.eager,variant=>{
    const delivery=e.route_variants[routeKey(variant.route)]
    const emitted=Object.keys(m.files).some(file=>logical(file)===variant.chunk)
    assert(delivery?.chunk===variant.chunk&&delivery.marker===variant.whenHtml&&delivery.emitted===emitted
      &&delivery.documents.length&&delivery.documents.every(d=>d.rendered===emitted&&d.initial_script===emitted))
    return emitted
  }).policy
  const {requestPins,bytePins}=routePins(effective)
  const routeBrotli=Object.create(null),routeRows=Object.create(null)
  let worst=0,worstBytes=0
  for(const [file,row] of Object.entries(e.bytes_by_document)) {
    const key=routeKey(file)
    assert(row.missing_files.length===0)
    routeBrotli[key]=Math.max(routeBrotli[key]||0,row.brotli)
    routeRows[key]={requests:Math.max(routeRows[key]?.requests||0,row.requests),
      limit:requestPins.get(key)??effective.maxRequests??null,missing_files:[]}
    worst=Math.max(worst,row.requests)
    worstBytes=Math.max(worstBytes,row.brotli)
  }
  const heaviest=e.bytes_by_document[e.route]
  assert(heaviest?.brotli===worstBytes&&e.brotli===worstBytes&&e.raw===heaviest.raw&&e.gzip===heaviest.gzip)
  assert(worst===e.requests&&routeRows[e.requests_route]?.requests===worst&&equal(routeRows,e.requests_by_route))
  assertHardBreaches(report,budget,m,{effective,requestPins,bytePins,routeBrotli,routeRows,worst})
}
function verifyArchiveMeasurements(dir,manifest,report,budget) {
  assertSupportedPolicy(report,budget)
  const buffers=readClient(dir,manifest),js=measureJs(buffers,budget),html=measureHtml(buffers,budget,js),m=report.measurements
  for(const key of ['files','named','all','deferred','total'])assert(equal(js[key],m[key]))
  assert((budget.forbiddenChunks||[]).every(key=>!Object.hasOwn(js.named,key)))
  assert(budget.eager.chunks.every(key=>Object.hasOwn(js.named,key)))
  assert([...js.sources.values()].every(code=>nativeExpoManifestFields(code).length===0))
  for(const payload of Object.values(budget.forbiddenPayloads||{}))assert(payload.markers.every(marker=>[...js.sources.values()].every(code=>!code.includes(marker))))
  assert(equal(html.documents,m.eager.bytes_by_document)&&equal(html.routeRows,m.eager.requests_by_route)&&equal(html.delivery,m.eager.route_variants))
  const matched=Object.entries(html.documents).filter(([name,row])=>name===m.eager.route&&row.brotli===html.worstBytes&&row.raw===m.eager.raw&&row.gzip===m.eager.gzip)
  assert(matched.length>0&&m.eager.brotli===html.worstBytes&&m.eager.requests===html.worst&&html.routeRows[m.eager.requests_route]?.requests===html.worst)
  assertHardBreaches(report,budget,js,html)
}
module.exports={readClient,measureJs,measureHtml,assertHardBreaches,verifyMeasuredThresholds,verifyArchiveMeasurements}
