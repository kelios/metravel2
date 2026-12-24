'use strict'

// A renewal is not a new allowance. Prove the exact exhausted production
// envelope before admitting the separately measured growth-only sibling.
const fs=require('node:fs')
const path=require('node:path')
const { createHash }=require('node:crypto')
const growthPolicy=require('./bundleGrowthPolicy')
const {validateReport}=require('./bundleBudgetReport')
const {shapeContext,browserInputFingerprint}=require('./productionBundleEvidence')
const {verifyArchiveMeasurements}=require('./reviewedPerformanceBudgetArchive')
const {verifyAcceptedPublication}=require('./granularNumericPublicationProof')
const hash=b=>createHash('sha256').update(b).digest('hex')
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v
const equal=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b))
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&equal(Object.keys(v).sort(),[...keys].sort())
const check=v=>{if(!v)throw new Error('Unverified reviewed performance renewal')}
const json=b=>JSON.parse(b.toString('utf8'))
const read=(file,max)=>{const s=fs.lstatSync(file);check(s.isFile()&&s.size>0&&s.size<=max&&fs.realpathSync(file)===path.resolve(file));const b=fs.readFileSync(file);check(b.length===s.size);return b}
const VARIANTS=['assistant-off','assistant-on']
const METRICS=growthPolicy.METRICS
function verifyRenewedPolicy(base,policy,source,standingReceipt=null) {
  growthPolicy.validatePolicy(base)
  growthPolicy.validatePolicy(policy)
  check(exact(policy,['schema_version','epoch','maintenance','grant_cap','anchors','grants'])
    && exact(policy.anchors,VARIANTS)&&policy.grants.length===0
    && equal(base.maintenance,policy.maintenance)&&equal(base.grant_cap,policy.grant_cap))
  for(const variant of VARIANTS) {
    const anchor=policy.anchors[variant]
    check(anchor.source_sha===source&&anchor.kind===(variant==='assistant-off'?'verified-production':'canonical-assistant-probe')
      && exact(anchor.previous_envelope,METRICS)
      && (standingReceipt===null?anchor.standing_receipt_sha256===undefined:anchor.standing_receipt_sha256===standingReceipt))
  }
}
function verifyExhaustedEnvelope(anchor,report,variant) {
  const values=growthPolicy.validateMeasurement(report)
  check(report.verdict==='pass'&&report.breaches.length===0&&report.growth?.pass===true&&report.growth.variant===variant)
  for(const metric of METRICS) {
    const row=report.growth.metrics[metric]
    check(Number.isSafeInteger(row.limit)&&row.limit>=0&&row.actual===values[metric]&&row.limit===row.actual
      && row.remaining===0&&anchor.previous_envelope[metric]===row.limit)
  }
}
function verifyCarriedEnvelope(anchor,report,variant) {
  const values=growthPolicy.validateMeasurement(report)
  check(report.verdict==='pass'&&report.breaches.length===0&&report.growth?.pass===true&&report.growth.variant===variant)
  for(const metric of METRICS){
    const row=report.growth.metrics[metric]
    check(Number.isSafeInteger(row.limit)&&row.limit>=row.actual&&row.actual===values[metric]&&row.remaining===row.limit-row.actual
      && anchor.previous_envelope[metric]===row.limit)
  }
}
function verifyProbeGrowth(report,anchor,variant,carry=false,reference=null) {
  const baseline=carry?growthPolicy.validateMeasurement(reference):null
  const values=growthPolicy.validateMeasurement(report)
  check(report.growth?.variant===variant&&report.growth.anchor_sha===anchor.source_sha&&report.growth.epoch===anchor.epoch)
  for(const metric of METRICS) {
    const row=report.growth.metrics[metric]
    check(row.carried===anchor.previous_envelope[metric]&&row.actual===values[metric]
      && row.granted===0&&row.reserve===growthPolicy.MAINTENANCE[metric]&&row.delta===row.actual-row.baseline&&row.remaining===row.limit-row.actual)
    if(carry)check(row.baseline===baseline[metric]&&row.limit===anchor.previous_envelope[metric])
    else check(row.limit===anchor.previous_envelope[metric]&&row.baseline===anchor.previous_envelope[metric])
  }
  check(report.growth.pass===METRICS.every(metric=>report.growth.metrics[metric].remaining>=0))
}
function verifyRenewal({root,rev,canonicalRoot,receipt,descriptor,oldBudget,baseGrowth,growth,tracked,carry=false}) {
  verifyRenewedPolicy(baseGrowth,growth,receipt.base_sha,carry?receipt.renewal.accepted_migration_sha256:null)
  require('./granularNumericLineage').descriptorShape(descriptor,true)
  const previous=require('./granularNumericReleasePolicy').validateCommittedPolicyAt(root,receipt.base_sha)
  check(hash(previous.referenceBytes)===descriptor.previous_reference_sha256)
  const dirFor=archive=>path.join(canonicalRoot,'.codex-temp/deploy/bundle-artifacts',archive)
  function load(archive,variant,manifestHash,reportHash,runId) {
    const dir=dirFor(archive),mb=read(path.join(dir,'manifest.json'),4*1024*1024),rb=read(path.join(dir,'budget-report.json'),4*1024*1024)
    check(hash(mb)===manifestHash&&hash(rb)===reportHash)
    const manifest=json(mb),report=validateReport(json(rb)),context=shapeContext(manifest.context)
    check(manifest.schema_version===1&&manifest.contract==='canonical-isolated-ssr-v1'&&manifest.reference_eligible===true
      && manifest.original_exit_code===0&&equal(manifest.reasons,[])&&manifest.source_sha===receipt.base_sha
      && manifest.report_sha256===reportHash&&context.source_sha===receipt.base_sha&&context.run_id===runId
      && context.layout.canonical&&!context.source_dirty&&context.budget_fingerprint===receipt.old_budget_sha256
      && context.browser_input_fingerprint===browserInputFingerprint(root,receipt.base_sha)
      && report.sha===receipt.base_sha&&report.build_run_id===runId&&report.config.fingerprint===receipt.old_budget_sha256
      && growthPolicy.reportVariant(report)===variant&&report.errors.length===0
      && ['node','zlib','brotli'].every(k=>report.toolchain.versions[k]===process.versions[k]))
    require('./granularNumericReleaseEvidence').assertReport(report,context)
    require('./reviewedPerformanceBudgetMigration').verifyRecordedMigration(root,receipt.base_sha,report.growth)
    verifyArchiveMeasurements(dir,manifest,report,oldBudget)
    const marker=read(path.join(dir,'client/.build-source.json'),4096)
    check(hash(marker)===manifest.files['.build-source.json'].sha256)
    return {dir,manifest,report,context,marker,rb}
  }
  for(const variant of VARIANTS) {
    const anchor=growth.anchors[variant],row=descriptor.variants[variant]
    const published=load(row.archive,variant,row.manifest_sha256,row.report_sha256,row.build_run_id)
    ;(carry?verifyCarriedEnvelope:verifyExhaustedEnvelope)(anchor,published.report,variant)
    if(variant==='assistant-off') check(receipt.renewal.off_dry_archive!==row.archive&&anchor.run_id!==row.build_run_id)
    const ref=variant==='assistant-off'
      ? load(receipt.renewal.off_dry_archive,variant,anchor.manifest_sha256,anchor.report_sha256,anchor.run_id)
      : published
    check(anchor.manifest_sha256===hash(read(path.join(ref.dir,'manifest.json'),4*1024*1024))
      && anchor.report_sha256===hash(ref.rb)&&tracked(rev,`config/bundle-growth/${variant}.json`).equals(ref.rb)
      && anchor.source_marker_sha256===hash(ref.marker)&&anchor.context_toolchain===ref.context.toolchain_fingerprint
      && anchor.compiled_env_fingerprint===ref.context.compiled_env_fingerprint&&anchor.expo_config_fingerprint===ref.context.expo_public_config_fingerprint)
    growthPolicy.validateReceipt(anchor,ref.report,variant,growthPolicy.measurementFingerprint(oldBudget),Date.parse(ref.report.generated_at))
    ;(carry?verifyCarriedEnvelope:verifyExhaustedEnvelope)(anchor,ref.report,variant)
    if(variant==='assistant-off') {
      const observed=read(path.join(published.dir,'published-marker.json'),4096), live=json(observed)
      check(live.sha===receipt.base_sha&&live.dirty===false&&live.deploy===true&&live.ok===true
        && anchor.live_marker_sha256===hash(observed)&&tracked(rev,'config/bundle-growth/assistant-off-marker.json').equals(observed)
        && anchor.published_report_sha256===row.report_sha256&&anchor.published_run_id===row.build_run_id
        && tracked(rev,'config/bundle-growth/assistant-off-published.json').equals(published.rb)
        && anchor.published_context_sha256===hash(Buffer.from(JSON.stringify(published.manifest.context,null,2)+'\n'))
        && equal(ref.report.measurements,published.report.measurements)
        && equal(ref.report.growth.metrics,published.report.growth.metrics)
        && ref.report.toolchain.fingerprint===published.report.toolchain.fingerprint
        && ['browser_input_fingerprint','toolchain_fingerprint','compiled_env_fingerprint','prod_env_fingerprint','budget_fingerprint','expo_public_config_fingerprint','flags'].every(k=>equal(ref.context[k],published.context[k])))
      verifyAcceptedPublication({canonicalRoot,manifest:published.manifest,context:published.context,descriptor,row,report:published.report,
        archivedMarker:published.marker,observedMarker:observed,requiresMachineProof:true})
    }
  }
}
module.exports={verifyRenewal,verifyRenewedPolicy,verifyExhaustedEnvelope,verifyCarriedEnvelope,verifyProbeGrowth}
