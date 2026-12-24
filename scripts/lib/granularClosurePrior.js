'use strict'

// Inactive explicit experiment admission. The current standard lineage
// verifier must first validate both real predecessor archives, the production
// OFF publication, immutable marker/ledger, and complete byte proofs. Never
// reconstruct planner counts from old HTML, or use a dry candidate as prior.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { execFileSync } = require('node:child_process')
const assert = require('node:assert/strict')
const packing = require('./granularPackingReference')
const eager = require('./granularEagerProvenance')
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b)
const keys = value => Object.keys(value).sort()
const exact = (value, names) => value && typeof value === 'object' && !Array.isArray(value) && equal(keys(value),[...names].sort())
const hex = (value, length) => typeof value === 'string' && value.length === length && /^[a-f0-9]+$/.test(value)
const sourceFiles = ['scripts/lib/granularChunkMerge.js','scripts/lib/granularEagerProvenance.js','scripts/lib/eagerRouteVariants.js','scripts/guard-bundle-budget.js']
const read = (file,max) => {
  const stat=fs.lstatSync(file)
  assert(stat.isFile() && stat.size<=max && fs.realpathSync(file)===path.resolve(file))
  const bytes=fs.readFileSync(file)
  assert(bytes.length===stat.size)
  return bytes
}
const json = bytes => JSON.parse(bytes.toString('utf8'))
const git = (root,args,maxBuffer=4*1024*1024) => execFileSync('git',args,{cwd:root,stdio:['ignore','pipe','pipe'],maxBuffer})
const historicalContract = (root, revision) => {
  assert(hex(revision,40))
  return hash(JSON.stringify(sourceFiles.map(file => [file,hash(git(root,['show',revision+':'+file],512*1024))])))
}

// Only called with verified identity, graph, underlying capture producer and
// complete independently recounted HTML receipt from the admitted lineage.
function validateCapturedPrior({receipt,identity,graph,graphSha256,policySha256,budgetSha256,toolchainSha256,semanticsSha256,htmlReceipt}) {
  assert(exact(receipt,['schema',...Object.keys(identity),'metrics','graph_sha256','policy_sha256','budget_sha256','toolchain_sha256','planner_semantics_sha256','routes','html_receipt']))
  assert(receipt.schema===eager.SCHEMA && equal(receipt.metrics,eager.METRICS) &&
    Object.entries(identity).every(([key,value])=>receipt[key]===value))
  assert([graphSha256,policySha256,budgetSha256,toolchainSha256,semanticsSha256].every(value=>hex(value,64)))
  assert(receipt.graph_sha256===graphSha256 && receipt.policy_sha256===policySha256
    && receipt.budget_sha256===budgetSha256 && receipt.toolchain_sha256===toolchainSha256
    && receipt.planner_semantics_sha256===semanticsSha256)
  assert(equal(eager.validateRows(graph,receipt.routes),receipt.routes))
  assert(equal(receipt.html_receipt,htmlReceipt))
  // Defend the unit boundary: caller must use planner routes for packing and
  // separately use actual document receipts for the final exported HTML guard.
  return { routes:receipt.routes, htmlReceipt:receipt.html_receipt }
}

function admitAcceptedClosurePrior({root,canonicalRoot,current,receipt,roots,verified}) {
  // Called exactly once after the standard lineage function has proved both
  // actual archives and publication. Do not recurse/re-walk history.
  assert(receipt.release_sha===verified.referenceSource)
  const priorPolicy=require('./granularNumericReleasePolicy').validateCommittedPolicyAt(root,receipt.release_sha)
  const policySha256=hash(priorPolicy.policyBytes)
  // Recompute the *historical* committed capture producer identity. The
  // current optional selection implementation may legitimately differ; it
  // cannot substitute a different planner count unit or route coverage.
  const semanticsSha256=historicalContract(root,receipt.release_sha)
  const variants={}
  for (const [variant,row] of Object.entries(receipt.variants)) {
    const dir=path.join(canonicalRoot,'.codex-temp/deploy/bundle-artifacts',row.archive)
    const manifestBytes=read(path.join(dir,'manifest.json'),4*1024*1024)
    assert(hash(manifestBytes)===row.manifest_sha256)
    const manifest=json(manifestBytes)
    const context=manifest.context
    assert(manifest.source_sha===receipt.release_sha && manifest.original_exit_code===0 && manifest.reference_eligible
      && context.source_sha===receipt.release_sha && context.run_id===row.build_run_id && context.source_dirty===false
      && (context.flags.EXPO_PUBLIC_AI_ASSISTANT==='1')===(variant==='assistant-on'))
    const ref=manifest.granular_eager_provenance
    assert(exact(ref,['file','bytes','sha256']) && ref.file==='granular-eager-provenance.json' && hex(ref.sha256,64)
      && Number.isSafeInteger(ref.bytes) && ref.bytes>0 && ref.bytes<=eager.LIMIT.bytes)
    const sidecar=read(path.join(dir,ref.file),eager.LIMIT.bytes)
    assert(sidecar.length===ref.bytes && hash(sidecar)===ref.sha256)
    const graphBytes=read(path.join(dir,'granular-packing-reference.json'),packing.LIMIT.bytes+4096)
    assert(hash(graphBytes)===row.graph_sha256 && graphBytes.length===row.graph_bytes)
    const graphRecord=json(graphBytes),identity=packing.contextIdentity(context),graph=graphRecord.graph
    assert(Object.entries(identity).every(([key,value])=>graphRecord[key]===value))
    const reportBytes=read(path.join(dir,'budget-report.json'),4*1024*1024)
    assert(hash(reportBytes)===row.report_sha256)
    const report=require('./bundleBudgetReport').validateReport(json(reportBytes))
    const budgetBytes=read(path.join(dir,'granular-numeric-budget.json'),4*1024*1024)
    assert(hash(budgetBytes)===row.budget_sha256)
    const budget=json(budgetBytes)
    assert(budget.policySha256===policySha256 && budget.reportSha256===row.report_sha256
      && budget.source_sha===receipt.release_sha && budget.run_id===row.build_run_id)
    const relevant=name=>name.endsWith('.html')||name.startsWith('_expo/static/js/web/')
    assert(equal(keys(budget.files).filter(relevant),keys(manifest.files).filter(relevant)))
    for (const [name,meta] of Object.entries(manifest.files)) if(relevant(name)) assert(equal(meta,budget.files[name]))
    const observedHtml=eager.verifyHtmlRows(manifest.files,report,name=>read(path.join(dir,'client',name),eager.LIMIT.archiveBytes))
    const result=validateCapturedPrior({
      receipt:json(sidecar),identity,graph,graphSha256:row.graph_sha256,policySha256,
      budgetSha256:context.budget_fingerprint,toolchainSha256:context.toolchain_fingerprint,semanticsSha256,
      htmlReceipt:{report_sha256:row.report_sha256,...observedHtml},
    })
    variants[variant]={ graph,...result,sidecarSha256:ref.sha256 }
  }
  const variant=current.flags.EXPO_PUBLIC_AI_ASSISTANT==='1'?'assistant-on':'assistant-off'
  const selected=variants[variant]
  assert(equal(selected.graph,verified.packingReference.graph))
  // Exact changed tracked browser paths only, both old/new names for renames.
  // This is a conservative new/removal scope, not permission to move common
  // factories merely because their transformed signatures or owners changed.
  const rootsPattern=/^(?:app|components|hooks|context|constants|utils|i18n|api|services|stores|types|screens|data|assets|metro-stubs|patches)\//
  const changed=git(root,['diff','--name-only','--no-renames','-z',receipt.release_sha,current.source_sha]).toString('utf8').split('\0')
  assert(changed.pop()==='' && changed.length<=packing.LIMIT.modules)
  const identity=packing.createPathIdentity(roots.projectRoot,roots.dependencyRoot)
  const scopeIds=[...new Set(changed.filter(file=>rootsPattern.test(file)).map(file=>identity(path.join(roots.projectRoot,file))))].sort()
  return { variant,referenceSource:receipt.release_sha,graph:selected.graph,routes:selected.routes,htmlReceipt:selected.htmlReceipt,
    scopeIds,sidecarSha256:selected.sidecarSha256 }
}

module.exports={admitAcceptedClosurePrior,validateCapturedPrior,historicalContract}
