'use strict'

// Capture-only. Never changes packing, serialization, measured budgets or policy.
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const SCHEMA = 'granular-eager-provenance-v1'
const METRICS = Object.freeze({ planner: 'planner-source-route-requests-v1', html: 'exported-html-unique-js-src-v1' })
const LIMIT = Object.freeze({ bytes: 2 * 1024 * 1024, routes: 1024, edges: 500000, archiveBytes: 64 * 1024 * 1024 })
const hash = value => createHash('sha256').update(value).digest('hex')
const digest = value => hash(JSON.stringify(value))
const sorted = values => [...values].sort()
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const exact = (obj, keys) => obj && typeof obj === 'object' && !Array.isArray(obj) && JSON.stringify(sorted(Object.keys(obj))) === JSON.stringify(sorted(keys))
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const routeKey = name => name.split('/').filter(part => !/^\([^/]+\)$/.test(part)).join('/').replace(/\/index\.html$/, '.html')
const safeTemplate = name => typeof name === 'string' && name.length <= 512 && /^[A-Za-z0-9_+.[\]()/-]+\.html$/.test(name) && !name.startsWith('/') && !name.split('/').some(s => !s || s === '.' || s === '..')
const safeFile = name => typeof name === 'string' && /^[A-Za-z0-9_+.[\]()/-]+$/.test(name) && !name.startsWith('/') && !name.split('/').some(s => !s || s === '.' || s === '..')
const read = (file, max) => {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
  try {
    const stat = fs.fstatSync(fd)
    assert(stat.isFile() && stat.size <= max)
    const bytes = Buffer.alloc(stat.size + 1)
    let offset = 0
    while (offset < bytes.length) {
      const count = fs.readSync(fd,bytes,offset,bytes.length-offset,null)
      if (!count) break
      offset += count
    }
    assert(offset === stat.size)
    return bytes.subarray(0,offset)
  }
  finally { fs.closeSync(fd) }
}
const sidecarPath = (root, runId) => {
  assert(/^[a-f0-9]{32}$/.test(runId))
  return path.join(root, '.codex-temp/deploy', `granular-eager-${runId}.json`)
}
const sourceContract = root => digest([
  'scripts/lib/granularChunkMerge.js','scripts/lib/granularEagerProvenance.js',
  'scripts/lib/eagerRouteVariants.js','scripts/guard-bundle-budget.js',
].map(file=>[file,hash(read(path.join(root,file),512*1024))]))
const encoded = value => {
  const bytes = Buffer.from(JSON.stringify(value) + '\n')
  assert(bytes.length <= LIMIT.bytes)
  return bytes
}

// Existing graph validation proves raw atom and final group partitions. Recount
// the exact planner metric independently from the producer's bitset routine.
// Route/layout/alias/lazy coverage itself is producer-captured provenance, not
// independently derivable from opaque graph identities. A future comparator
// must authenticate the immutable actual archive, source, run and policy;
// a self-consistent caller-edited sidecar or recount alone is not authority.
function recountPlannerRows(graph, routes) {
  const packing = require('./granularPackingReference')
  assert(packing.isPackingGraphValid(graph) && Array.isArray(routes) && routes.length > 0 && routes.length <= LIMIT.routes)
  const ids = new Set(graph.entries.map(row => row.id))
  const initial = graph.entries.find(row => row.kind === 'initial')?.id
  assert(initial && graph.entries.filter(row => row.kind === 'initial').length === 1)
  const keyCounts = new Map(), byEntry = new Map(), routeIds = new Set()
  let work = 0
  const account = amount => { work += amount; assert(work <= LIMIT.edges) }
  const validIds = values => Array.isArray(values) && values.length <= ids.size && equal(values, sorted(new Set(values))) && values.every(id => ids.has(id))
  const routeHashes = routes.map(() => createHash('sha256'))
  const initialHash = createHash('sha256')
  const rowFields = ['id','key','source_entries','delivery_entries','layout_entries','shadowed_aliases','lazy_links','planner_requests','hard_pin']
  for (const [index,row] of routes.entries()) {
    assert(exact(row,rowFields) && hex(row.id) && !routeIds.has(row.id) && safeTemplate(row.key) && row.key === routeKey(row.key)
      && validIds(row.source_entries) && row.source_entries.length > 0 && validIds(row.delivery_entries) && validIds(row.layout_entries)
      && Number.isSafeInteger(row.planner_requests) && row.planner_requests >= 2 && Number.isSafeInteger(row.hard_pin) && row.hard_pin >= 1)
    routeIds.add(row.id)
    const delivery = new Set(row.delivery_entries), source = new Set(row.source_entries)
    assert(row.source_entries.every(id => delivery.has(id)) && row.layout_entries.every(id => source.has(id)))
    const pairs = values => {
      assert(Array.isArray(values) && values.length <= ids.size)
      const serialized = values.map(pair => {
        account(1); assert(Array.isArray(pair) && pair.length === 2 && pair[0] !== pair[1] && pair.every(id => ids.has(id)) && pair.some(id => delivery.has(id)))
        return JSON.stringify(pair)
      })
      assert(equal(serialized, sorted(new Set(serialized))))
    }
    pairs(row.shadowed_aliases); pairs(row.lazy_links)
    account(row.delivery_entries.length + row.source_entries.length + row.layout_entries.length + 1)
    for (const id of delivery) byEntry.set(id, (byEntry.get(id) ?? 0n) | (1n << BigInt(index)))
    keyCounts.set(row.key, (keyCounts.get(row.key) ?? 0) + 1)
  }
  assert(equal(routes.map(row => row.id), sorted(routeIds)))
  const atomMask = new Map(), initialMembers = new Set()
  for (const atom of graph.atoms) {
    let mask = 0n
    for (const id of atom.owners) { account(1); mask |= byEntry.get(id) ?? 0n }
    const initialOwned = atom.owners.includes(initial)
    for (const id of atom.modules) { account(1); atomMask.set(id,mask); if (initialOwned) initialMembers.add(id) }
  }
  const bitIndex = new Map(routes.map((_,i) => [1n << BigInt(i),i]))
  const each = (mask, visit) => {
    while (mask) { account(1); const bit = mask & -mask; visit(bitIndex.get(bit)); mask ^= bit }
  }
  const counts = routes.map(() => 2)
  let initialGroups = 0
  for (const group of graph.groups) {
    account(1)
    if (group.placement.includes(initial)) { assert(group.placement.length === 1); initialGroups++; continue }
    let mask = 0n
    for (const id of group.modules) { account(1); assert(atomMask.has(id)); mask |= atomMask.get(id) }
    each(mask,index => { counts[index]++ })
  }
  assert(initialGroups === 1)
  for (const module of [...graph.modules].sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) {
    account(1)
    const bytes = JSON.stringify([module.id,module.signature]) + '\n'
    if (initialMembers.has(module.id)) initialHash.update(bytes)
    each(atomMask.get(module.id),index => routeHashes[index].update(bytes))
  }
  const initialSignature = initialHash.digest('hex')
  return routes.map((row,index) => {
    assert(counts[index] === row.planner_requests)
    return { ...row, required_signature_sha256:routeHashes[index].digest('hex'), initial_signature_sha256:initialSignature,
      comparable_key: keyCounts.get(row.key) === 1 }
  })
}

const rawRow = row => Object.fromEntries(Object.entries(row).filter(([key]) => !['required_signature_sha256','initial_signature_sha256','comparable_key'].includes(key)))
function validateRows(graph, routes) { assert(equal(recountPlannerRows(graph,routes.map(rawRow)),routes)); return routes }
function makePlannerReceipt(identity, graph, graphSha256, policySha256, budgetSha256, toolchainSha256, semanticsSha256, routes) {
  assert([graphSha256,policySha256,budgetSha256,toolchainSha256,semanticsSha256].every(hex))
  const result = { schema:SCHEMA,...identity,metrics:METRICS,graph_sha256:graphSha256,policy_sha256:policySha256,budget_sha256:budgetSha256,
    toolchain_sha256:toolchainSha256,planner_semantics_sha256:semanticsSha256,routes:recountPlannerRows(graph,routes) }
  encoded(result)
  return result
}
function captureSelected({root,context,graph,graphSha256,routes}) {
  let target
  try {
    target=sidecarPath(root,context.run_id)
    const policy=require('./granularNumericReleasePolicy').readStableNumericPolicy(root)
    if (!policy) return
    if (fs.existsSync(`${target}.invalid`)) return
    const identity=require('./granularPackingReference').contextIdentity(context)
    const receipt=makePlannerReceipt(identity,graph,graphSha256,policy.sha256,context.budget_fingerprint,context.toolchain_fingerprint,sourceContract(root),routes())
    const bytes=encoded(receipt)
    try { fs.writeFileSync(target,bytes,{mode:0o600,flag:'wx'}) }
    catch (error) { assert(error.code==='EEXIST' && read(target,LIMIT.bytes).equals(bytes)) }
  } catch {
    if (target) try { fs.writeFileSync(`${target}.invalid`,'unavailable\n',{mode:0o600,flag:'wx'}) } catch { /* optional */ }
    console.warn('[granular-chunks] selected eager provenance unavailable')
  }
}

// Use exactly the existing guard's basename/unique-src units without changing
// the guard. Compare every document row and route aggregate, not planner counts.
function verifyHtmlRows(files,report,readHtml) {
  const eager=report.measurements.eager, measured=report.measurements.files
  assert(eager.status==='complete' && eager.source==='html_routes')
  const docs=[], maxima=new Map();let total=0,work=0,nonempty=0
  for (const name of sorted(Object.keys(files).filter(name=>name.endsWith('.html')))) {
    assert(docs.length<LIMIT.routes && safeTemplate(name))
    const raw=readHtml(name);total+=raw.length;assert(total<=LIMIT.archiveBytes)
    assert(raw.length===files[name].raw && hash(raw)===files[name].sha256)
    const src=new Set()
    for (const match of raw.toString('utf8').matchAll(/<script\b[^>]*\bsrc=["']([^"']+\.js(?:\?[^"']*)?)["']/gi)) {
      assert(++work<=LIMIT.edges)
      try {
        const basename=path.basename(new URL(match[1],'https://metravel.invalid').pathname)
        if (basename) src.add(basename) // the guard filters falsey names
      } catch { /* exact guard behavior */ }
    }
    const actual={raw:0,gzip:0,brotli:0,requests:src.size,missing_files:[]}
    for (const file of src) {
      assert(++work<=LIMIT.edges && safeFile(file) && !file.includes('/') && Object.hasOwn(measured,file))
      const sizes=measured[file];assert(files['_expo/static/js/web/'+file]?.raw===sizes.raw)
      for (const key of ['raw','gzip','brotli']) { assert(Number.isSafeInteger(sizes[key]) && sizes[key]>=0);actual[key]+=sizes[key] }
    }
    if (src.size) {
      nonempty++;assert(equal(actual,eager.bytes_by_document[name]))
      const key=routeKey(name);maxima.set(key,Math.max(maxima.get(key)??0,src.size))
    } else assert(!Object.hasOwn(eager.bytes_by_document,name))
    docs.push({name,sha256:files[name].sha256,requests:src.size})
  }
  assert(docs.length && nonempty===Object.keys(eager.bytes_by_document).length && maxima.size===Object.keys(eager.requests_by_route).length)
  const routes=sorted(maxima.keys()).map(key=>{
    const value=eager.requests_by_route[key],requests=maxima.get(key)
    assert(value?.requests===requests && equal(value.missing_files,[]) && (value.limit===null || Number.isSafeInteger(value.limit) &&
      (requests<=value.limit || require('./bundleBudgetWarnings').requestOverageRecorded(report,key,requests,value.limit))))
    return {key,requests,limit:value.limit}
  })
  return {documents:docs,routes}
}
function archiveSelected({worktree,archive,context,report,packingReference,stableNumericEvidence,files,exitCode}) {
  try {
    if (!packingReference || !stableNumericEvidence || Number(exitCode)!==0 || report?.verdict!=='pass' || report?.measurement_status!=='complete' || !require('./bundleBudgetReport').acceptsGrowth(report)) return null
    const target=sidecarPath(worktree,context.run_id)
    if (fs.existsSync(`${target}.invalid`)) return null
    const receipt=JSON.parse(read(target,LIMIT.bytes))
    const identity=require('./granularPackingReference').contextIdentity(context)
    assert(exact(receipt,['schema',...Object.keys(identity),'metrics','graph_sha256','policy_sha256','budget_sha256','toolchain_sha256','planner_semantics_sha256','routes']) && receipt.schema===SCHEMA
      && Object.entries(identity).every(([key,value])=>receipt[key]===value) && equal(receipt.metrics,METRICS)
      && receipt.graph_sha256===packingReference.sha256 && receipt.budget_sha256===context.budget_fingerprint && receipt.toolchain_sha256===context.toolchain_fingerprint && receipt.planner_semantics_sha256===sourceContract(worktree))
    const packingBytes=read(path.join(archive,packingReference.file),require('./granularPackingReference').LIMIT.bytes+4096)
    assert(hash(packingBytes)===receipt.graph_sha256 && packingBytes.length===packingReference.bytes)
    const record=JSON.parse(packingBytes);assert(Object.entries(identity).every(([key,value])=>record[key]===value));validateRows(record.graph,receipt.routes)
    const stable=stableNumericEvidence.budget
    assert(stable.file==='granular-numeric-budget.json' && hex(stable.sha256))
    const budgetBytes=read(path.join(archive,stable.file),4*1024*1024);assert(hash(budgetBytes)===stable.sha256 && budgetBytes.length===stable.bytes)
    const bound=JSON.parse(budgetBytes),reportBytes=read(path.join(archive,'budget-report.json'),4*1024*1024)
    assert(bound.policySha256===receipt.policy_sha256 && bound.reportSha256===hash(reportBytes) && bound.source_sha===context.source_sha && bound.run_id===context.run_id)
    const actualReport=require('./bundleBudgetReport').validateReport(JSON.parse(reportBytes))
    const relevant=name=>name.endsWith('.html') || name.startsWith('_expo/static/js/web/')
    assert(equal(sorted(Object.keys(bound.files).filter(relevant)),sorted(Object.keys(files).filter(relevant))))
    for (const [name,meta] of Object.entries(files)) if (relevant(name)) assert(equal(meta,bound.files[name]))
    assert(equal(actualReport,report))
    const html=verifyHtmlRows(files,actualReport,name=>{assert(bound.files[name]?.sha256===files[name].sha256);return read(path.join(archive,'client',name),LIMIT.archiveBytes)})
    const bytes=encoded({...receipt,html_receipt:{report_sha256:hash(reportBytes),...html}}),file='granular-eager-provenance.json'
    fs.writeFileSync(path.join(archive,file),bytes,{mode:0o600,flag:'wx'})
    return {file,bytes:bytes.length,sha256:hash(bytes)}
  } catch { return null }
}
module.exports={SCHEMA,METRICS,LIMIT,recountPlannerRows,validateRows,makePlannerReceipt,verifyHtmlRows,captureSelected,archiveSelected}
