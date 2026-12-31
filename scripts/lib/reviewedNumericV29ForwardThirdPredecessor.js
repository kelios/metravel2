'use strict'
// Exact third pushed-but-unpublished predecessor history. Current registry,
// fresh owner, full live object closure and actual release checks remain separate.
const fs=require('node:fs'),path=require('node:path')
const { createHash }=require('node:crypto'),{ inflateSync }=require('node:zlib'),{ execFileSync }=require('node:child_process')
const PREDECESSOR_SHA='1fed147c347b23a3a049fc2cab7b25271ee42e80'
const PREDECESSOR_TREE='78bfbb5ca21cf0deb7d41f5b1e27280bc680361a'
const FIRST_PARENT_SHA='aeabb62fb9762d4a8e19320dafbeb3f0da1e953f'
const PRIOR_SHA='214e7a06a34ba32266f86c000806aa3fc306dd46'
const PRIOR_TREE='1048f130ef6688bccbcb85124f79754bb1a78c56'
const FAILED_BUSY_SHA='e0cc243ed3f0ebe8b06a7a9500ebb58a54ac95b7'
const EMPTY_TREE_SHA='4b825dc642cb6eb9a060e54bf8d69288fbee4904'
const OWNER_SHA='01b48819cd64d085cdc224e3904e8f98e5402c29'
const PUBLIC_SHA='04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1'
const EVIDENCE_SHA256='14a9646dea424eb4f35a1eaef97acff012bec5c19d40b821106f963c6c83f211'
const HISTORY_REVIEW_SHA256='b6433ee4972016aecd56d94693d2e50f1ac6deae46c35dde8aba060753f56a78'
const BASELINE_SHA256='c5559597fa23b32e9addb1e9396a19a6efa3cd08fabe48be9f264ba6347d5ea6'
const PRIOR_STAGE_CAPTURE_SHA256='e6de9a6045f125cc602f1b6fec0a49767ae89cd6269fc6308007837876804554'
const PRIOR_STAGE_HISTORY_SHA256='eaee200628f1a25975d5483bf6faad08f8f9fd6aab179623b4042cb952a6920e'
const PRESERVED_STAGE_1_TREE_SHA='eccea7dacff143a61e4fe6ec80d8a05f7cef8724'
const PRESERVED_STAGE_2_TREE_SHA='7399827c1b677484f7fd7c21bfd94cf5f385d292'
const RUN=53003464144
const SELECTION_SHA256='5d5c33b8d251c41ea3a5fe06a2a6da6e99c4d7c7028d5dbb4d6178e629623829'
const need=b=>{if(!b)throw new Error('Unverified third V29 predecessor history')}
const H=b=>createHash('sha256').update(b).digest('hex')
const stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x
const same=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b))
const objectPath=x=>x.slice(0,2)+'/'+x.slice(2)
const hex=(x,n=64)=>typeof x==='string'&&x.length===n&&/^[a-f0-9]+$/.test(x)
const verified=new WeakSet()
function assertVerifiedForwardThirdPredecessor(x){need(verified.has(x));return x}
// Exactly seventeen additions to both previously reviewed stage histories;
// sixteen must be naturally reachable, not exceptions to current closure.
function validateThirdAdditions(previousIds,previousRows,ids,rows,classification){
  need(previousIds.length===148710&&previousRows.length===547&&ids.length===148727&&rows.length===564
    && ids.every(x=>hex(x,40))&&new Set(ids).size===ids.length&&same(ids,[...ids].sort()))
  const old=new Set(previousIds), current=new Set(ids), extras=ids.filter(x=>!old.has(x)), by=new Map(rows.map(r=>[r.path,r]))
  need(previousIds.every(x=>current.has(x))&&extras.length===17&&extras.includes(FAILED_BUSY_SHA)&&by.size===564
    && previousRows.every(row=>same(row,by.get(row.path)))&&same([...by.keys()].sort(),[...previousRows.map(r=>r.path),...extras.map(objectPath)].sort())
    && classification.all_17_added_ids_exactly_classified===true&&same(classification.added.map(x=>x.object),extras))
  for(const row of classification.added)need(row.physical_path===objectPath(row.object)&&row.actual_row_sha256===by.get(row.physical_path)?.sha256
    && Array.isArray(row.reachable_from)&&(row.object===FAILED_BUSY_SHA?row.classification==='EXACT_FAILED_PARENTLESS_BUSY'&&row.reachable_from.length===0
      :row.classification==='EXACT_REACHABLE_FROM_CURRENT_PRESERVED_SOURCE'&&row.reachable_from.length>0&&row.reachable_from.every(x=>[PREDECESSOR_SHA,PRIOR_SHA,OWNER_SHA,PRESERVED_STAGE_1_TREE_SHA,PRESERVED_STAGE_2_TREE_SHA].includes(x))))
  return extras
}
function verifyActualForwardThirdPredecessor({root,canonicalRoot,evidenceDir,evidenceSha,nativeContext,secondPredecessor}){
  const second=require('./reviewedNumericV29ForwardSecondPredecessor').assertVerifiedForwardSecondPredecessor(secondPredecessor)
  const nativeContextModule=require('./reviewedNumericV29NativeContext'), context=nativeContextModule.assertVerifiedContext(nativeContext)
  need(evidenceSha===EVIDENCE_SHA256&&second.predecessorSha===FIRST_PARENT_SHA&&second.nextBaselineSha256===BASELINE_SHA256&&second.noPublicationClaim===true
    && context.canonicalRoot===canonicalRoot&&context.commonGitDir===path.join(canonicalRoot,'.git')&&[context.ownerRoot,context.canonicalRoot,context.deployRoot].includes(root)
    && evidenceDir===path.join(canonicalRoot,'.codex-temp/deploy/dependency-transitions'))
  const runtime=require('./reviewedNumericV29RuntimeBinding'),read=d=>runtime.readRawEvidence(evidenceDir,d,64*1024*1024),json=d=>runtime.verifySealedJson(read(d),d,64*1024*1024)
  const m=json(evidenceSha),e=m.evidence
  need(m.schema==='reviewed-v29-forward-third-predecessor-publication-failure-v1'&&m.status==='ACTUAL_THIRD_PREDECESSOR_HISTORY_ONLY_NO_PUBLICATION_CLAIM'
    && m.predecessor_sha===PREDECESSOR_SHA&&m.predecessor_tree===PREDECESSOR_TREE&&m.historical_parent_sha===FIRST_PARENT_SHA&&m.preserved_prior_sha===PRIOR_SHA
    && m.last_published_sha===PUBLIC_SHA&&m.actual_failed_busy_sha===FAILED_BUSY_SHA&&m.actual_native_suites===69&&m.actual_native_tests===1183&&m.actual_hosted_run===RUN
    && m.second_predecessor_evidence_sha256===second.historicalEvidenceSha256&&m.prior_stage_capture_sha256===PRIOR_STAGE_CAPTURE_SHA256
    && m.fresh_seven_row_registry_still_required===true&&m.no_release_claim===true&&m.release_authorized===false)
  const n=json(e.native_terminal), i=json(e.native_independent), r=n.receipt, ex=r.execution
  need(n.status==='PASS_ACTUAL_NON_FORCE_PUSH_AND_MANDATORY_RECEIPT' && n.candidate===PREDECESSOR_SHA && n.tree===PREDECESSOR_TREE
    && n.production_authorized===false && n.worker_count===1 && n.error===null && same(n.remote_after,{'refs/heads/main':PREDECESSOR_SHA,'refs/release/owner':OWNER_SHA})
    && n.results['ordinary-native-push'].exit_code===0 && n.results['ordinary-native-push'].sha256===H(read(e.native_log))
    && r.sha===PREDECESSOR_SHA && r.tree===PREDECESSOR_TREE && same(r.bases,[FIRST_PARENT_SHA]) && same(r.advertised,[FIRST_PARENT_SHA])
    && r.mode==='related' && r.scopeDigest==='380f90815c451f925d3af84ec4fb94f6eac92220002d6db4e210483a0778b731' && r.selected===69 && r.selectedDigest===SELECTION_SHA256
    && ex.suites===69 && ex.passed===1183 && ex.pending===0 && ex.todo===0 && same(ex.nonExecutedAssertions,[]) && ex.actualDigest===SELECTION_SHA256
    && ex.partitions.length===1 && ex.partitions[0].suites===69 && ex.partitions[0].passed===1183 && ex.partitions[0].actualDigest===SELECTION_SHA256
    && i.status==='GO_ACTUAL_SUCCESSFUL_NATIVE_FORWARD_SECOND_CHILD_EXACT_READBACK' && i.source===PREDECESSOR_SHA && i.tree===PREDECESSOR_TREE
    && i.actual_native_terminal_sha256===e.native_terminal && i.actual_native_log_sha256===e.native_log && same(i.actual_native_receipt,r)
    && i.actual_guard_count===27 && i.actual_runtime_metadata_delta_count===0 && i.native_push_succeeded===true && i.production_authorized===false && i.release_authorized===false)
  const list=json(e.ci_list), ci=json(e.ci_run), row=list[0]
  const good=['agent-tooling','commit-identities','dependency-audit','lint','quality-summary','runtime-config-diagnostics','smoke-critical'], skip=['app-targeted-tests','e2e-selective','schema-contract-checks','validator-contract-checks']
  need(list.length===1 && row.databaseId===RUN && row.headSha===PREDECESSOR_SHA && row.workflowName==='CI Smoke' && row.event==='push' && row.status==='completed' && row.conclusion==='success'
    && ['databaseId','headSha','workflowName','event','status','conclusion'].every(k=>ci[k]===row[k]) && ci.jobs.length===11 && new Set(ci.jobs.map(j=>j.name)).size===11
    && ci.jobs.every(j=>j.status==='completed' && (good.includes(j.name)&&j.conclusion==='success'||skip.includes(j.name)&&j.conclusion==='skipped')))
  const failure=json(e.failed_production_readback),archive=json(e.failed_archive_manifest),log=read(e.failed_deploy_log).toString('utf8')
  need(failure.source_sha===PREDECESSOR_SHA&&failure.source_tree===PREDECESSOR_TREE&&failure.source_parent===FIRST_PARENT_SHA&&failure.actual_failed_busy_sha===FAILED_BUSY_SHA
    && failure.actual_failed_busy_parentless===true&&failure.actual_failed_busy_tree===EMPTY_TREE_SHA&&failure.public_live_sha===PUBLIC_SHA
    && failure.public_release_accepted===false&&failure.release_authorized===false&&failure.actual_failure_stage==='METRO_HISTORICAL_5519_CONTINUITY_LINE140'
    && failure.stable_numeric_lineage_verified_prebuild_and_metro===true&&failure.actual_failed_production_log_sha256===e.failed_deploy_log&&failure.actual_failed_archive_manifest_sha256===e.failed_archive_manifest
    && archive.source_sha===PREDECESSOR_SHA&&archive.original_exit_code===1&&archive.reference_eligible===false&&archive.report_sha256===null
    && log.includes('required stable numeric lineage preflight verified')&&log.includes('Unverified reviewed accepted #5519 continuity')
    && log.includes('reviewedNumericDependencyContinuity5519.js:140:3')&&log.includes('release-queue: прод свободен')&&log.includes('код выхода 1'))
  const capture=json(e.actual_prechange_readback),classification=json(e.classification),independent=json(HISTORY_REVIEW_SHA256),previous=json(PRIOR_STAGE_CAPTURE_SHA256)
  need(capture.source_sha===PREDECESSOR_SHA&&capture.source_tree===PREDECESSOR_TREE&&capture.parent_sha===FIRST_PARENT_SHA&&capture.prior_sha===PRIOR_SHA
    && capture.transformed_baseline_sha256===BASELINE_SHA256&&capture.previous_stage_capture_sha256===PRIOR_STAGE_CAPTURE_SHA256
    && capture.actual_object_ids_sha256===e.actual_object_ids&&capture.actual_object_layout_sha256===e.actual_object_layout&&capture.previous_stage_rows_unchanged===547
    && capture.all_baseline_rows_unchanged===true&&same(capture.exact_unexplained_without_preservation_root,[FAILED_BUSY_SHA])&&capture.release_authorized===false
    && classification.actual_capture_sha256===e.actual_prechange_readback&&classification.actual_failed_production_readback_sha256===e.failed_production_readback&&classification.release_authorized===false
    && independent.status==='GO_EXACT_PRECHANGE_HISTORY_ONLY_NO_PUBLICATION_ADMISSION'&&independent.reviewed_by==='/root/v29_local_readback'
    && Date.parse(independent.reviewed_at)>=Date.parse(capture.observed_end_at)&&Date.parse(independent.reviewed_at)<=Date.now()
    && independent.actual_capture_sha256===e.actual_prechange_readback&&independent.actual_classification_sha256===e.classification&&independent.actual_failed_production_readback_sha256===e.failed_production_readback
    && independent.actual_object_ids_sha256===e.actual_object_ids&&independent.actual_object_layout_sha256===e.actual_object_layout
    && independent.previous_stage_capture_sha256===PRIOR_STAGE_CAPTURE_SHA256&&independent.previous_stage_independent_sha256===PRIOR_STAGE_HISTORY_SHA256
    && independent.all_added_live_content_and_oid_verified===true&&independent.all_prior_captured_rows_unchanged===true&&independent.all_captured_live_metadata_verified===true
    && independent.exact_reachable_count===16&&independent.exact_failed_busy===FAILED_BUSY_SHA&&independent.no_publication_claim===true&&independent.release_authorized===false)
  const ids=json(e.actual_object_ids),layout=json(e.actual_object_layout),previousIds=json(previous.actual_object_ids_sha256),previousLayout=json(previous.actual_object_layout_sha256)
  const added=validateThirdAdditions(previousIds,previousLayout.rows,ids,layout.rows,classification)
  need(same(added,capture.added_after_both_stages)&&same(added,independent.exact_added_ids))
  const safe=nativeContextModule.protectedEnvironmentFor(context,root)
  const git=(...args)=>execFileSync('/usr/bin/git',args,{cwd:root,env:safe,stdio:['ignore','pipe','pipe'],timeout:120000,maxBuffer:32*1024*1024}).toString().trim()
  const roots=[PREDECESSOR_SHA,PRIOR_SHA,OWNER_SHA],reach=new Set(git('rev-list','--objects','--no-object-names',...roots).split('\n'))
  need(added.every(x=>x===FAILED_BUSY_SHA?!reach.has(x):reach.has(x))
    && git('rev-list','--parents','-n1',PREDECESSOR_SHA)===PREDECESSOR_SHA+' '+FIRST_PARENT_SHA&&git('rev-list','--parents','-n1',PRIOR_SHA)===PRIOR_SHA+' '+FIRST_PARENT_SHA
    && git('rev-parse',PREDECESSOR_SHA+'^{tree}')===PREDECESSOR_TREE&&git('rev-parse',PRIOR_SHA+'^{tree}')===PRIOR_TREE
    && git('rev-list','--parents','-n1',FAILED_BUSY_SHA)===FAILED_BUSY_SHA&&git('rev-parse',FAILED_BUSY_SHA+'^{tree}')===EMPTY_TREE_SHA)
  const file=path.join(context.commonGitDir,'objects',objectPath(FAILED_BUSY_SHA)),st=fs.lstatSync(file),sealed=read(e.failed_busy_raw)
  need(st.isFile()&&!st.isSymbolicLink()&&st.uid===501&&st.gid===20&&st.nlink===1&&fs.realpathSync(file)===file&&st.size===sealed.length)
  const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK)
  try {
    const before=fs.fstatSync(fd),actual=fs.readFileSync(fd),after=fs.fstatSync(fd),last=fs.lstatSync(file)
    need(actual.equals(sealed)&&before.ino===st.ino&&before.dev===st.dev&&after.ino===before.ino&&last.ino===before.ino&&after.mtimeMs===before.mtimeMs&&last.mtimeMs===before.mtimeMs&&after.ctimeMs===before.ctimeMs&&last.ctimeMs===before.ctimeMs)
    const raw=inflateSync(actual,{maxOutputLength:1024*1024})
    need(createHash('sha1').update(raw).digest('hex')===FAILED_BUSY_SHA&&raw.subarray(raw.indexOf(0)+1).equals(read(e.failed_busy_body)))
  }finally{fs.closeSync(fd)}
  const result=Object.freeze({predecessorSha:PREDECESSOR_SHA,baselineSha256:BASELINE_SHA256,actualPrechangeObjectIdsSha256:e.actual_object_ids,
    actualPrechangeObjectLayoutSha256:e.actual_object_layout,classificationSha256:e.classification,actualCaptureSha256:e.actual_prechange_readback,
    failedBusy:FAILED_BUSY_SHA,historicalEvidenceSha256:evidenceSha,noPublicationClaim:true})
  verified.add(result);return result
}
module.exports={EVIDENCE_SHA256,validateThirdAdditions,verifyActualForwardThirdPredecessor,assertVerifiedForwardThirdPredecessor}
