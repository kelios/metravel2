'use strict'

const fs=require('node:fs')
const path=require('node:path')
const { createHash }=require('node:crypto')
const assert=require('node:assert/strict')
const packing=require('./granularPackingReference')
const eager=require('./granularEagerProvenance')
const {historicalContract}=require('./granularClosurePrior')
const {createClosurePreservationObjective}=require('./granularClosurePreservation')
const SCHEMA='granular-closure-selection-v1'
const FINAL_SCHEMA='granular-closure-prepublication-v1'
const LIMIT=packing.LIMIT.bytes+eager.LIMIT.bytes+2*1024*1024
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
const hex=(value,length)=>typeof value==='string'&&value.length===length&&/^[a-f0-9]+$/.test(value)
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&equal(Object.keys(value).sort(),[...keys].sort())
const read=(file,max)=>{
  const stat=fs.lstatSync(file)
  assert(stat.isFile()&&stat.size<=max&&fs.realpathSync(file)===path.resolve(file))
  const bytes=fs.readFileSync(file);assert(bytes.length===stat.size);return bytes
}
const json=bytes=>JSON.parse(bytes.toString('utf8'))
const encoded=value=>{const bytes=Buffer.from(JSON.stringify(value)+'\n');assert(bytes.length<=LIMIT);return bytes}
const dirOf=root=>path.join(root,'.codex-temp/deploy')
const fileOf=(root,run)=>{assert(hex(run,32));return path.join(dirOf(root),`granular-closure-selection-${run}.json`)}
const eagerFile=(root,run)=>{assert(hex(run,32));return path.join(dirOf(root),`granular-eager-${run}.json`)}
const proofFile=(canonicalRoot,run)=>{assert(hex(run,32));return path.join(dirOf(canonicalRoot),`granular-closure-prepublication-${run}.json`)}
const writeExact=(file,bytes)=>{
  try{fs.writeFileSync(file,bytes,{mode:0o600,flag:'wx'})}
  catch(error){assert(error.code==='EEXIST'&&read(file,LIMIT).equals(bytes))}
}

function captureDecision({root,context,graphSha256,prior,ordinaryGraph,ordinaryRoutes,mandatoryLayoutGroups,selection}) {
  const identity=packing.contextIdentity(context),policy=require('./granularNumericReleasePolicy').readStableNumericPolicy(root)
  assert(policy&&hex(graphSha256,64)&&hex(prior.sidecarSha256,64)&&['ordinary','alternate'].includes(selection))
  const receipt={schema:SCHEMA,...identity,policy_sha256:policy.sha256,prior_sha256:prior.sidecarSha256,
    graph_sha256:graphSha256,selection,ordinary_graph:ordinaryGraph,ordinary_routes:ordinaryRoutes,mandatory_layout_groups:mandatoryLayoutGroups}
  // The trusted current committed serializer is the producer. This records
  // the actual ordinary final serialized graph, not reconstructed old assets.
  const file=fileOf(root,context.run_id)
  try {
    assert(!fs.existsSync(file+'.invalid'))
    writeExact(file,encoded(receipt))
  } catch (error) {
    // Conflicting repeated capture in the same run is not harmless. Never
    // leave the earlier candidate usable after a failed second decision.
    try {fs.writeFileSync(file+'.invalid','unavailable\n',{mode:0o600,flag:'wx'})} catch { /* fail closed at prepublication */ }
    throw error
  }
}

function compareHtmlCeiling(prior,current) {
  // Both inputs are independently recalculated from actual measured HTML;
  // source template paths including no-script documents must match exactly.
  assert(Array.isArray(prior?.documents)&&Array.isArray(current?.documents)&&Array.isArray(prior?.routes)&&Array.isArray(current?.routes))
  assert(prior.documents.length===current.documents.length&&prior.routes.length===current.routes.length&&prior.documents.length>0&&prior.documents.length<=eager.LIMIT.routes)
  for(const [index,row] of current.documents.entries()){
    const before=prior.documents[index]
    assert(row.name===before.name&&hex(row.sha256,64)&&hex(before.sha256,64)&&Number.isSafeInteger(row.requests)
      && Number.isSafeInteger(before.requests)&&row.requests>=0&&before.requests>=0&&row.requests<=before.requests)
  }
  for(const [index,row] of current.routes.entries()){
    const before=prior.routes[index]
    assert(row.key===before.key&&row.limit===before.limit&&Number.isSafeInteger(row.requests)
      && Number.isSafeInteger(before.requests)&&row.requests>=0&&before.requests>=0&&row.requests<=before.requests
      && (row.limit===null||Number.isSafeInteger(row.limit)&&row.requests<=row.limit))
  }
}

function verifyDecision({root,stage,context,policy,prior,graph,graphSha256,budget,report,budgetSha256}) {
  const identity=packing.contextIdentity(context),run=context.run_id
  const selectionFile=fileOf(root,run),plannerFile=eagerFile(root,run)
  assert(!fs.existsSync(plannerFile+'.invalid')&&!fs.existsSync(selectionFile+'.invalid'))
  const selectedBytes=read(selectionFile,LIMIT),selected=json(selectedBytes)
  assert(exact(selected,['schema',...Object.keys(identity),'policy_sha256','prior_sha256','graph_sha256','selection','ordinary_graph','ordinary_routes','mandatory_layout_groups'])
    && selected.schema===SCHEMA&&Object.entries(identity).every(([key,value])=>selected[key]===value)
    && selected.policy_sha256===policy.sha256&&selected.prior_sha256===prior.sidecarSha256&&selected.graph_sha256===graphSha256
    && ['ordinary','alternate'].includes(selected.selection))
  const plannerBytes=read(plannerFile,eager.LIMIT.bytes),planner=json(plannerBytes)
  assert(exact(planner,['schema',...Object.keys(identity),'metrics','graph_sha256','policy_sha256','budget_sha256','toolchain_sha256','planner_semantics_sha256','routes'])
    && planner.schema===eager.SCHEMA&&equal(planner.metrics,eager.METRICS)
    && Object.entries(identity).every(([key,value])=>planner[key]===value)
    && planner.graph_sha256===graphSha256&&planner.policy_sha256===policy.sha256
    && planner.budget_sha256===context.budget_fingerprint&&planner.toolchain_sha256===context.toolchain_fingerprint
    && planner.planner_semantics_sha256===historicalContract(root,context.source_sha))
  eager.validateRows(graph,planner.routes)
  const objective=createClosurePreservationObjective({priorGraph:prior.graph,priorRoutes:prior.routes,
    scopeIds:prior.scopeIds,mandatoryLayoutGroups:selected.mandatory_layout_groups})
  let decision
  if(selected.selection==='ordinary'){
    assert(equal(selected.ordinary_graph,graph)&&equal(selected.ordinary_routes,planner.routes))
    decision=objective.validateOrdinary(graph,planner.routes)
  } else decision=objective.compare(selected.ordinary_graph,selected.ordinary_routes,graph,planner.routes)
  assert(decision.eligible)
  // Standard verifyMeasuredFiles already checked exact stage/dist bytes,
  // compressed variants and executable inventory before this independently
  // recounts the actual exported HTML, not its planner estimate.
  const currentHtml=eager.verifyHtmlRows(budget.files,report,name=>read(path.join(stage,name),budget.files[name].raw))
  compareHtmlCeiling(prior.htmlReceipt,currentHtml)
  const proof={schema:FINAL_SCHEMA,...identity,policy_sha256:policy.sha256,prior_sha256:prior.sidecarSha256,
    graph_sha256:graphSha256,selection_sha256:hash(selectedBytes),planner_sha256:hash(plannerBytes),
    budget_sha256:budgetSha256,report_sha256:budget.reportSha256,html_sha256:hash(JSON.stringify(currentHtml)),selection:selected.selection}
  writeExact(proofFile(context.layout.canonical_root,run),encoded(proof))
  return proof
}

function archiveDecision({worktree,archive,context,packingReference,stableNumericEvidence,eagerProvenance}) {
  // Called only for an active accepted candidate by the archive producer.
  // Never claim a prior/selection proof when normal prepublication was absent.
  const identity=packing.contextIdentity(context),run=context.run_id
  const proofBytes=read(proofFile(context.layout.canonical_root,run),16*1024),proof=json(proofBytes)
  assert(!fs.existsSync(fileOf(worktree,run)+'.invalid')&&!fs.existsSync(eagerFile(worktree,run)+'.invalid'))
  const selected=read(fileOf(worktree,run),LIMIT),planner=read(eagerFile(worktree,run),eager.LIMIT.bytes)
  const receipt=json(read(path.join(archive,stableNumericEvidence.prepublication.file),16*1024))
  const archivedEager=json(read(path.join(archive,eagerProvenance.file),eager.LIMIT.bytes))
  const rawPlanner=Object.fromEntries(Object.entries(archivedEager).filter(([key])=>key!=='html_receipt'))
  assert(exact(proof,['schema',...Object.keys(identity),'policy_sha256','prior_sha256','graph_sha256','selection_sha256','planner_sha256','budget_sha256','report_sha256','html_sha256','selection'])
    && proof.schema===FINAL_SCHEMA&&Object.entries(identity).every(([key,value])=>proof[key]===value)
    && proof.graph_sha256===packingReference.sha256&&proof.policy_sha256===receipt.policySha256
    && proof.budget_sha256===stableNumericEvidence.budget.sha256&&proof.report_sha256===receipt.reportSha256
    && proof.selection_sha256===hash(selected)&&proof.planner_sha256===hash(planner)&&equal(rawPlanner,json(planner))
    && proof.html_sha256===hash(JSON.stringify(Object.fromEntries(Object.entries(archivedEager.html_receipt).filter(([key])=>key!=='report_sha256')))))
  const out={}
  for(const [name,bytes] of [['granular-closure-selection.json',selected],['granular-closure-prepublication.json',proofBytes]]){
    fs.writeFileSync(path.join(archive,name),bytes,{mode:0o600,flag:'wx'})
    out[name]={file:name,bytes:bytes.length,sha256:hash(bytes)}
  }
  return out
}

module.exports={captureDecision,verifyDecision,compareHtmlCeiling,archiveDecision}
