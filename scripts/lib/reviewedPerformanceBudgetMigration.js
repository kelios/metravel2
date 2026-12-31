'use strict'

// One reviewed release-bound performance adjustment, not an allocator or
// integrity exception. Old reports remain immutable, including failed probes.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { execFileSync } = require('node:child_process')
const { validateReport, roundedByteLimit } = require('./bundleBudgetReport')
const releasePolicy = require('./granularNumericReleasePolicy')
const dependency = require('./reviewedNumericDependencyTransition')
const FILE = 'config/reviewed-performance-budget-migration.json'
const BUDGET = 'config/bundle-budget.json'
const GROWTH = 'config/bundle-growth-policy.json'
const RENEWAL_SCHEMA = 'reviewed-performance-budget-renewal-v2'
const standing = require('./reviewedPerformanceStanding')
const {STANDING_SCHEMA,CARRY_SCHEMA}=standing
const VARIANTS = ['assistant-off','assistant-on']
const METRICS = ['total.raw','total.gzip','all.raw','all.gzip','all.files']
const MAXIMUM_EXTRA = {'total.raw':4194304,'total.gzip':1048576,'all.raw':4194304,'all.gzip':1048576,'all.files':64}
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const hex = (v,n=64) => typeof v === 'string' && v.length === n && /^[a-f0-9]+$/.test(v)
const record = v => v && typeof v === 'object' && !Array.isArray(v)
const exact = (v,keys) => record(v) && JSON.stringify(Object.keys(v).sort()) === JSON.stringify([...keys].sort())
const integer = v => Number.isSafeInteger(v) && v >= 0
const fail = () => { throw new Error('Unverified reviewed performance budget migration') }
const requireThat = v => { if (!v) fail() }
const stable = v => Array.isArray(v) ? v.map(stable) : record(v) ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])) : v
const equal = (a,b) => JSON.stringify(stable(a)) === JSON.stringify(stable(b))
const routeKey = n => n.split('/').filter(part => !/^\([^/]+\)$/.test(part)).join('/').replace(/\/index\.html$/,'.html')
const git = (root,args) => execFileSync('git',args,{cwd:root,stdio:['ignore','pipe','pipe'],maxBuffer:32*1024*1024})
const tracked = (root,rev,file) => {
  const row=git(root,['ls-tree','-z',rev,'--',file]).toString('utf8')
  requireThat(/^100644 blob [a-f0-9]{40}\t[^\0]+\0$/.test(row) && row.endsWith(`\t${file}\0`))
  return git(root,['show',`${rev}:${file}`])
}
const read = (file,max) => {
  const stat=fs.lstatSync(file)
  requireThat(stat.isFile() && stat.size>0 && stat.size<=max && fs.realpathSync(file)===path.resolve(file))
  const bytes=fs.readFileSync(file)
  requireThat(bytes.length===stat.size)
  return bytes
}
const json = bytes => JSON.parse(bytes.toString('utf8'))
const limitBytes = (kb,tol,jitter=0) => roundedByteLimit(Math.round(kb * tol *10)/10)+jitter

// Deliberately narrow: exact byte calibration, payload ownership, markers,
// tolerances, forbidden rows, request reserve, and all non-ceiling values are
// invariant. A changed value must cover an actual previous breach, and no
// more than one 0.1 KiB rounding step of additional bytes.
function verifyThresholds(before,after,reports) {
  const expected=new Map(), consumed=new Set()
  const add=(keys,label,unit,tol=1,jitter=0,variant=null)=>expected.set(JSON.stringify(keys),{label,unit,tol,jitter,variant})
  for (const [name,row] of Object.entries(before.chunks||{})) for (const [key,label] of [['maxRawKB','raw'],['maxGzipKB','gzip'],['maxBrotliKB','brotli']])
    if (Object.hasOwn(row,key)) add(['chunks',name,key],`${name} (${label})`,'bytes',1+(before.tolerancePct||0)/100,key==='maxBrotliKB'?(row.brotliJitterBytes||0):0)
  const eager=before.eager||{}, tol=1+(eager.tolerancePct||0)/100
  for (const [key,label] of [['maxRawKB','raw'],['maxGzipKB','gzip'],['maxBrotliKB','brotli']]) if (Object.hasOwn(eager,key)) add(['eager',key],`EAGER (${label})`,'bytes',tol)
  if (Object.hasOwn(eager,'maxRequests')) add(['eager','maxRequests'],'worst','count')
  for (const [key,what,unit] of [['maxRequestsByRoute','requests','count'],['maxBrotliKBByRoute','brotli','bytes']]) for (const name of Object.keys(eager[key]||{}))
    add(['eager',key,name],`EAGER (${what}, ${routeKey(name)})`,unit,tol,0,routeKey(name)==='assistant.html'?'assistant-off':null)
  for (const [name,row] of Object.entries(eager.routeVariants||{})) {
    if (routeKey(name)!=='assistant.html') continue
    if (Object.hasOwn(row,'maxRequests')) add(['eager','routeVariants',name,'maxRequests'],'EAGER (requests, assistant.html)','count',1,0,'assistant-on')
    if (Object.hasOwn(row,'maxBrotliKB')) add(['eager','routeVariants',name,'maxBrotliKB'],'EAGER (brotli, assistant.html)','bytes',tol,0,'assistant-on')
  }
  function compare(a,b,keys=[]) {
    if (equal(a,b)) return
    if (record(a)&&record(b)) {
      requireThat(exact(b,Object.keys(a)))
      for(const key of Object.keys(a)) compare(a[key],b[key],[...keys,key])
      return
    }
    const spec=expected.get(JSON.stringify(keys))
    requireThat(spec && Number.isFinite(a) && Number.isFinite(b) && a>=0 && b>a)
    const rows=VARIANTS.flatMap(variant => spec.variant && spec.variant!==variant ? [] : reports[variant].breaches.filter(row => row.unit===spec.unit && (spec.label==='worst'?row.label.startsWith('EAGER (requests, worst HTML '):row.label===spec.label)))
    requireThat(rows.length>0)
    const oldLimit=spec.unit==='count'?a:limitBytes(a,spec.tol,spec.jitter), newLimit=spec.unit==='count'?b:limitBytes(b,spec.tol,spec.jitter)
    requireThat(rows.every(row=>row.limit===oldLimit && integer(row.actual) && row.actual>oldLimit))
    const measured=Math.max(...rows.map(row=>row.actual))
    requireThat(spec.unit==='count'?integer(b)&&b===measured&&b-a<=32:Number.isSafeInteger(Math.round(b*10))&&Math.abs(b*10-Math.round(b*10))<1e-6&&newLimit>=measured&&limitBytes(b-.1,spec.tol,spec.jitter)<measured&&newLimit-oldLimit<=1048576)
    for (const row of rows) consumed.add(row)
  }
  compare(before,after)
  // No forbidden/missing/attribution, exact calibrated entry/home, or merely
  // unrecognized performance breach is admitted by this migration.
  for(const variant of VARIANTS) for(const row of reports[variant].breaches)
    requireThat(consumed.has(row) || METRICS.some(metric=>row.label===`GROWTH ${metric}`))
}
function verifyGrowthDelta(reports,delta) {
  requireThat(exact(delta,VARIANTS))
  for(const variant of VARIANTS) {
    requireThat(exact(delta[variant],METRICS))
    const growth=reports[variant].growth
    requireThat(growth?.variant===variant && growth.migration_sha256===undefined && exact(growth.metrics,METRICS))
    for(const metric of METRICS) {
      const row=growth.metrics[metric], amount=delta[variant][metric]
      requireThat(row.migration===undefined && integer(row.actual) && integer(row.limit))
      requireThat(integer(amount)&&amount<=MAXIMUM_EXTRA[metric]&&amount===Math.max(0,row.actual-row.limit))
      const breaches=reports[variant].breaches.filter(b=>b.label===`GROWTH ${metric}`)
      requireThat(amount===0?breaches.length===0:breaches.length===1&&breaches[0].actual===row.actual&&breaches[0].limit===row.limit&&breaches[0].unit===(metric==='all.files'?'count':'bytes'))
    }
  }
}
function verifyReceiptShape(receipt) {
  const renewal=receipt?.schema===RENEWAL_SCHEMA||receipt?.schema===CARRY_SCHEMA
  const carry=receipt?.schema===CARRY_SCHEMA
  requireThat(exact(receipt,['schema','task','base_sha','reference_sha256','probe_sha','old_budget_sha256','new_budget_sha256','growth_policy_sha256','variants','growth_delta',...(renewal?['renewal']:[])])
    && (renewal||receipt.schema==='reviewed-performance-budget-migration-v1'||receipt.schema===STANDING_SCHEMA) && receipt.task===5381
    && hex(receipt.base_sha,40)&&hex(receipt.probe_sha,40)&&receipt.base_sha!==receipt.probe_sha
    && ['reference_sha256','old_budget_sha256','new_budget_sha256','growth_policy_sha256'].every(k=>hex(receipt[k]))&&exact(receipt.variants,VARIANTS))
  for(const row of Object.values(receipt.variants)) requireThat(exact(row,['archive','manifest_sha256','report_sha256','log_name','report_name'])
    && new RegExp(`^${receipt.probe_sha}-[0-9]{8}T[0-9]{9}Z-[0-9]+$`).test(row.archive)&&hex(row.manifest_sha256)&&hex(row.report_sha256)
    && require('./granularNumericPublicationProof').logNameValid(row.log_name,receipt.probe_sha)
    && new RegExp(`^bundle-budget-v1-${receipt.probe_sha}-[0-9]{8}T[0-9]{9}Z-[a-f0-9]{16}\\.json$`).test(row.report_name))
  requireThat(['archive','log_name','report_name'].every(key=>receipt.variants['assistant-off'][key]!==receipt.variants['assistant-on'][key])&&exact(receipt.growth_delta,VARIANTS))
  for(const delta of Object.values(receipt.growth_delta))requireThat(exact(delta,METRICS)&&METRICS.every(k=>integer(delta[k])&&delta[k]<=MAXIMUM_EXTRA[k]))
  if(renewal) requireThat(receipt.old_budget_sha256===receipt.new_budget_sha256
    && exact(receipt.renewal,['accepted_migration_sha256','off_dry_archive'])
    && hex(receipt.renewal.accepted_migration_sha256)
    && new RegExp(`^${receipt.base_sha}-[0-9]{8}T[0-9]{9}Z-[0-9]+$`).test(receipt.renewal.off_dry_archive)
    && VARIANTS.every(v=>receipt.growth_delta[v]['all.files']===0)
    && (carry?VARIANTS.every(v=>METRICS.every(k=>receipt.growth_delta[v][k]===0)):VARIANTS.some(v=>METRICS.some(k=>receipt.growth_delta[v][k]>0))))
}
function verifySourceBinding(receipt,binding,probeBinding,old,next,growth,probeBudget,baseGrowth,probeGrowth,diff,dependencyTransition=null) {
  verifyReceiptShape(receipt)
  const descriptor=json(binding.referenceBytes)
  requireThat(binding.bound===true&&probeBinding.bound===true&&descriptor.release_sha===receipt.base_sha
    && hash(binding.referenceBytes)===receipt.reference_sha256&&probeBinding.referenceBytes.equals(binding.referenceBytes))
  requireThat(hash(old)===receipt.old_budget_sha256&&hash(next)===receipt.new_budget_sha256&&hash(growth)===receipt.growth_policy_sha256
    && probeBudget.equals(old)&&probeGrowth.equals(growth)
    && ([RENEWAL_SCHEMA,CARRY_SCHEMA].includes(receipt.schema) ? !dependencyTransition&&old.equals(next)&&!baseGrowth.equals(growth) : dependency.growthPolicyMatches(baseGrowth,growth,dependencyTransition)))
  requireThat(diff.includes(FILE)&&diff.includes(releasePolicy.POLICY)&&diff.every(f=>[FILE,BUDGET,releasePolicy.POLICY].includes(f)))
  requireThat(diff.includes(BUDGET)===!old.equals(next))
  return descriptor
}
function readReviewedMigration(root,rev,binding) {
  if (!git(root,['ls-tree','-z',rev,'--',FILE]).length) return null
  requireThat(hex(rev,40))
  binding=binding||releasePolicy.validateCommittedPolicyAt(root,rev)
  requireThat(binding.bound===true)
  const receiptBytes=tracked(root,rev,FILE)
  requireThat(receiptBytes.length<=16384)
  const receipt=json(receiptBytes)
  verifyReceiptShape(receipt)
  // The byte-identical once-approved grant on exactly one operational recovery
  // descendant. This proves the original bound migration, not a second grant;
  // no other descriptor, hard budget or growth ledger is permitted to change.
  const publishedLoss=require('./reviewedNumericPublishedLoss')
  if(receipt.schema===STANDING_SCHEMA&&publishedLoss.isContinuation(root,rev,binding)){
    const canonicalRoot=fs.realpathSync(path.dirname(path.resolve(root,git(root,['rev-parse','--git-common-dir']).toString('utf8').trim())))
    publishedLoss.readReviewedPublishedLoss({root,canonicalRoot,currentBinding:binding,currentSha:rev,previousSha:publishedLoss.PREVIOUS_SHA,
      history:releasePolicy.policyHistory(root,rev).slice(1)})
    const verified=readReviewedMigration(root,publishedLoss.SOURCE_SHA)
    requireThat(verified?.sha256===hash(receiptBytes))
    return verified
  }
  git(root,['merge-base','--is-ancestor',receipt.base_sha,rev]);git(root,['merge-base','--is-ancestor',receipt.base_sha,receipt.probe_sha])
  const probeBinding=releasePolicy.validateCommittedPolicyAt(root,receipt.probe_sha)
  const old=tracked(root,receipt.base_sha,BUDGET), next=tracked(root,rev,BUDGET), growth=tracked(root,rev,GROWTH)
  // Same actual source/compiler input tree as the dry probe except exact policy
  // binding and the two public performance receipt/config files. Never permit
  // an unrelated source edit to inherit the temporary budget decision.
  const diff=git(root,['diff','--name-only','-z',receipt.probe_sha,rev]).toString('utf8').split('\0').filter(Boolean)
  const dependencyTransition=dependency.readReviewedDependencyTransition(root,rev,binding)
  const probeDependency=dependency.readReviewedDependencyTransition(root,receipt.probe_sha,probeBinding)
  requireThat(equal(dependencyTransition,probeDependency))
  const descriptor=verifySourceBinding(receipt,binding,probeBinding,old,next,growth,tracked(root,receipt.probe_sha,BUDGET),tracked(root,receipt.base_sha,GROWTH),tracked(root,receipt.probe_sha,GROWTH),diff,dependencyTransition)
  requireThat(!git(root,['ls-tree','-z',receipt.probe_sha,'--',FILE,'config/granular-closure-preservation-experiment.json']).length
    && !git(root,['ls-tree','-z',rev,'--','config/granular-closure-preservation-experiment.json']).length)
  const canonicalRoot=fs.realpathSync(path.dirname(path.resolve(root,git(root,['rev-parse','--git-common-dir']).toString('utf8').trim())))
  const evidence=require('./productionBundleEvidence')
  const renewal=[RENEWAL_SCHEMA,CARRY_SCHEMA].includes(receipt.schema)
  const carry=receipt.schema===CARRY_SCHEMA
  if(receipt.schema===STANDING_SCHEMA) {
    const ancestors=git(root,['log','--full-history','--format=%H',rev+'^','--',FILE]).toString('utf8').trim().split('\n').filter(Boolean)
    standing.verifyStandingOnce(ancestors.filter(sha=>git(root,['ls-tree','-z',sha,'--',FILE]).length).map(sha=>tracked(root,sha,FILE)),receiptBytes)
  }
  if(renewal) {
    // At most one explicit historical v1 verification: never recurse through a
    // renewal or through the current numeric lineage/producer planner.
    const historical=tracked(root,receipt.base_sha,FILE)
    requireThat(hash(historical)===receipt.renewal.accepted_migration_sha256
      && json(historical).schema===(carry?STANDING_SCHEMA:'reviewed-performance-budget-migration-v1'))
    const accepted=readReviewedMigration(root,receipt.base_sha)
    requireThat(accepted?.sha256===receipt.renewal.accepted_migration_sha256&&accepted.newFingerprint===receipt.old_budget_sha256)
    require('./reviewedPerformanceRenewal').verifyRenewal({root,rev,canonicalRoot,receipt,descriptor,oldBudget:json(old),
      baseGrowth:json(tracked(root,receipt.base_sha,GROWTH)),growth:json(growth),carry,
      tracked:(sha,file)=>tracked(root,sha,file)})
  }
  const reports={}
  for(const variant of VARIANTS) {
    const row=receipt.variants[variant]
    const originalProbeRoot=require('./reviewedNumericV29HistoricalPerformance').readOriginalProbeOrigin(root,canonicalRoot,rev,receiptBytes,variant,row)
    const probeArchiveRoot=originalProbeRoot||canonicalRoot,dir=path.join(probeArchiveRoot,'.codex-temp/deploy/bundle-artifacts',row.archive)
    const manifestBytes=read(path.join(dir,'manifest.json'),4*1024*1024),reportBytes=read(path.join(dir,'budget-report.json'),4*1024*1024)
    requireThat(hash(manifestBytes)===row.manifest_sha256&&hash(reportBytes)===row.report_sha256)
    const manifest=json(manifestBytes),report=validateReport(json(reportBytes)),context=evidence.shapeContext(manifest.context)
    const priorRow=descriptor.variants?.[variant]
    requireThat(priorRow&&new RegExp(`^${receipt.base_sha}-[0-9]{8}T[0-9]{9}Z-[0-9]+$`).test(priorRow.archive)&&hex(priorRow.manifest_sha256)&&hex(priorRow.report_sha256)&&hex(priorRow.build_run_id,32))
    const priorDir=path.join(canonicalRoot,'.codex-temp/deploy/bundle-artifacts',priorRow.archive)
    const priorBytes=read(path.join(priorDir,'manifest.json'),4*1024*1024)
    requireThat(hash(priorBytes)===priorRow.manifest_sha256)
    const priorManifest=json(priorBytes), prior=evidence.shapeContext(priorManifest.context)
    const priorReportBytes=read(path.join(priorDir,'budget-report.json'),4*1024*1024)
    requireThat(hash(priorReportBytes)===priorRow.report_sha256&&priorManifest.report_sha256===priorRow.report_sha256)
    const priorReport=validateReport(json(priorReportBytes))
    requireThat(priorReport.sha===receipt.base_sha&&priorReport.build_run_id===prior.run_id&&priorReport.verdict==='pass'&&priorReport.measurement_status==='complete'&&priorReport.errors.length===0&&priorReport.breaches.length===0&&priorReport.config.fingerprint===receipt.old_budget_sha256
      && dependency.reportToolchainMatches(priorReport.toolchain,report.toolchain,dependencyTransition)&&report.toolchain.fingerprint===hash(JSON.stringify({versions:report.toolchain.versions,lockfile:report.toolchain.lockfile}))
      && report.toolchain.versions.node===process.versions.node&&report.toolchain.versions.zlib===process.versions.zlib&&report.toolchain.versions.brotli===process.versions.brotli)
    requireThat(priorManifest.schema_version===1&&priorManifest.contract==='canonical-isolated-ssr-v1'&&Array.isArray(priorManifest.reasons)&&priorManifest.reasons.length===0&&priorManifest.source_sha===receipt.base_sha&&priorManifest.reference_eligible===true&&priorManifest.original_exit_code===0&&prior.run_id===priorRow.build_run_id)
    for (const key of ['contract','node','flags','compiled_env_fingerprint','compiler_env_contract','prod_env_fingerprint','budget_fingerprint','expo_public_config_fingerprint']) requireThat(equal(prior[key],context[key]))
    requireThat(dependency.contextToolchainMatches(prior.toolchain_fingerprint,context.toolchain_fingerprint,dependencyTransition))
    requireThat(manifest.schema_version===1&&manifest.contract==='canonical-isolated-ssr-v1'&&Array.isArray(manifest.reasons)&&manifest.reasons.length===0&&manifest.source_sha===receipt.probe_sha&&manifest.report_sha256===row.report_sha256&&manifest.original_exit_code===(report.verdict==='pass'?0:1)&&context.source_sha===receipt.probe_sha&&!context.source_dirty&&context.layout.canonical
      && report.sha===receipt.probe_sha&&report.dirty===false&&report.build_run_id===context.run_id&&report.measurement_status==='complete'&&report.verdict!=='error'&&report.errors.length===0&&report.config.fingerprint===receipt.old_budget_sha256&&context.budget_fingerprint===receipt.old_budget_sha256
      && context.browser_input_fingerprint===evidence.browserInputFingerprint(root,receipt.probe_sha)&&context.flags.NODE_ENV==='production'&&context.flags.METRAVEL_WEB_OUTPUT==='server'&&context.flags.EXPO_WEB_BUILD_MINIFY==='true'
      && (context.flags.EXPO_PUBLIC_AI_ASSISTANT==='1')===(variant==='assistant-on'))
    const historicalRoot=originalProbeRoot||require('./reviewedNumericC67UaRecovery').isolatedHistoricalPerformanceOrigin(root,canonicalRoot,rev,receiptBytes,variant,row)
    const expectedRoot=path.join(path.dirname(historicalRoot),'worktrees','deploy-prod'),expectedDeps=path.join(historicalRoot,'node_modules')
    const layout=context.layout
    requireThat(layout.canonical_root===historicalRoot&&layout.project_root===expectedRoot&&layout.expected_project_root===expectedRoot
      && layout.dependency_root===expectedDeps&&layout.expected_dependency_root===expectedDeps
      && Date.parse(report.generated_at)>=Date.parse(context.captured_at)&&Date.parse(report.generated_at)<=Date.now()
      && context.flags.EXPO_WEB_BUILD_GENERATE_SOURCE_MAP==='false'&&context.flags.EXPO_PUBLIC_WEB_RUNTIME_SSR==='true'&&context.flags.EXPO_PUBLIC_QUEST_WEB_RUNTIME_SSR==='true')
    const logBytes=read(path.join(probeArchiveRoot,'.codex-temp/deploy',row.log_name),16*1024*1024), logPrefix=manifest.log_prefix
    requireThat(exact(logPrefix,['bytes','sha256'])&&integer(logPrefix.bytes)&&logPrefix.bytes>0&&logPrefix.bytes<=logBytes.length&&hex(logPrefix.sha256))
    const prefix=logBytes.subarray(0,logPrefix.bytes);requireThat(hash(prefix)===logPrefix.sha256)
    const stamp=(name,pattern)=>{const m=name.match(pattern);requireThat(m);return Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}${m[7]?'.'+m[7]:''}Z`)}
    const started=stamp(row.log_name,/-([0-9]{4})([0-9]{2})([0-9]{2})T([0-9]{2})([0-9]{2})([0-9]{2})Z\.log$/),persisted=stamp(row.report_name,/-([0-9]{4})([0-9]{2})([0-9]{2})T([0-9]{2})([0-9]{2})([0-9]{2})([0-9]{3})Z-/)
    requireThat(Number.isFinite(started)&&Number.isFinite(persisted)&&started<=Date.parse(context.captured_at)&&persisted>=Date.parse(report.generated_at)&&persisted-started<=2*60*60*1000)
    const lines=prefix.toString('utf8').split(/\r?\n/)
    requireThat(lines[0]===`🚀 Прод-выкат ${receipt.probe_sha.slice(0,9)} из ${expectedRoot} (DEPLOY=0)`
      && lines.filter(line=>line===`📊 Bundle budget report: ${path.join(historicalRoot,'.codex-temp/deploy',row.report_name)}`).length===1)
    requireThat(hash(read(path.join(probeArchiveRoot,'.codex-temp/deploy',row.report_name),4*1024*1024))===row.report_sha256)
    requireThat(require('./bundleGrowthPolicy').reportVariant(report)===variant)
    require('./bundleGrowthPolicy').validateMeasurement(report)
    require('./reviewedPerformanceBudgetArchive').verifyArchiveMeasurements(dir,manifest,report,json(old))
    if(renewal) require('./reviewedPerformanceRenewal').verifyProbeGrowth(report,json(growth).anchors[variant],variant,carry,carry?json(tracked(root,rev,`config/bundle-growth/${variant}.json`)):null)
    reports[variant]=report
  }
  requireThat(reports['assistant-off'].build_run_id!==reports['assistant-on'].build_run_id)
  if(receipt.schema===STANDING_SCHEMA){
    standing.standingThresholds(json(old),json(next),reports)
    standing.standingGrowthDelta(reports,receipt.growth_delta)
  }else{
    verifyThresholds(json(old),json(next),reports)
    verifyGrowthDelta(reports,receipt.growth_delta)
  }
  return {...(renewal?{renewal:true}:{}),oldBudget:json(old),newBudget:json(next),oldFingerprint:receipt.old_budget_sha256,newFingerprint:receipt.new_budget_sha256,delta:receipt.growth_delta,sha256:hash(receiptBytes),reports}
}
// A green accepted report must describe exactly the tracked performance
// migration, not merely a syntactically valid additive report field.
function verifyRecordedMigration(root,rev,growth) {
  const exists=git(root,['ls-tree','-z',rev,'--',FILE]).length>0
  if(!exists) { requireThat(growth.migration_sha256===undefined); return }
  const bytes=tracked(root,rev,FILE), receipt=json(bytes)
  verifyReceiptShape(receipt)
  requireThat(growth.migration_sha256===hash(bytes)&&VARIANTS.includes(growth.variant))
  for(const metric of METRICS) requireThat(integer(receipt.growth_delta[growth.variant]?.[metric])&&receipt.growth_delta[growth.variant][metric]<=MAXIMUM_EXTRA[metric]
    && growth.metrics[metric].migration===receipt.growth_delta[growth.variant][metric])
}
// All remaining numeric-lineage context keys must still compare literally.
function budgetContextMatches(before,current,migration) {
  return before===current ? !migration||migration.oldFingerprint===before&&migration.newFingerprint===current
    : !!migration&&migration.oldFingerprint===before&&migration.newFingerprint===current
}
module.exports={FILE,RENEWAL_SCHEMA,STANDING_SCHEMA,CARRY_SCHEMA,MAXIMUM_EXTRA,verifyThresholds,verifyGrowthDelta,verifyReceiptShape,verifySourceBinding,readReviewedMigration,budgetContextMatches,verifyRecordedMigration}
