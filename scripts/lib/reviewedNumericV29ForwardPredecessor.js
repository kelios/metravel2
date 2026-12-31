'use strict'
// Exact historical predecessor evidence for a NORMAL descendant of 8291247.
// This module cannot authorize publication or establish current registry absence.
const fs = require('node:fs')
const path = require('node:path')
const zlib = require('node:zlib')
const { createHash } = require('node:crypto')
const { execFileSync } = require('node:child_process')
const PREDECESSOR_SHA = '8291247a5908cd55c71e8fa850a87eb4d61ab4f2'
const PREDECESSOR_TREE = '6ad078f427122a5a505b30f1f9f488ec445abdde'
const HISTORICAL_PARENT_SHA = '2cc5b84b987c8bb096632f760e71d3ac347fb1f4'
const LAST_PUBLISHED_SHA = '04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1'
const FAILED_BUSY_SHA = '6d07828e027ab963dc5e8a8c5614ad3c4c32c0f4'
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904'
const EVIDENCE_SHA256 = '95729b65837d1664e36c524ed907e0a1a089bb44d4347cb9a1f24cb062185911'
const INDEPENDENT_HISTORY_REVIEW_SHA256 = '6bbe58e221e2576d7882a134788e5523f6d933e123ef86c56bc3352ec07cd363'
const PRIVATE_COPY_MAP_SHA256 = '1722bcb3ded29de4f5a74d295c197b820354cd29e1d2a9bc589d47dfe9776c21'
const OWNER_SHA = '01b48819cd64d085cdc224e3904e8f98e5402c29'
const RUN = 52982150774
const need = condition => { if (!condition) throw new Error('Unverified V29 forward predecessor historical evidence') }
const verifiedForwardPredecessors = new WeakSet()
function assertVerifiedForwardPredecessor(result) { need(verifiedForwardPredecessors.has(result)); return result }
const hex = (x, n=64) => typeof x === 'string' && x.length === n && /^[a-f0-9]+$/.test(x)
const H = b => createHash('sha256').update(b).digest('hex')
const stable = x => Array.isArray(x) ? x.map(stable) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])) : x
const same = (a,b) => JSON.stringify(stable(a)) === JSON.stringify(stable(b))
const exact = (x,keys) => x && typeof x === 'object' && !Array.isArray(x) && same(Object.keys(x).sort(),[...keys].sort())
const objectPath = id => id.slice(0,2)+'/'+id.slice(2)
const NATIVE_SCOPE = '582c85fdfc804c2cf1a41a6a27081549280dc5c23737043cf840b23d00be3d28'
const NATIVE_SELECTION = '47b384a8d06bd179d6f76d795ee9e07deecb6ba2e4f12d9a05e78de1691a0a52'
const KEYS = ['native_terminal','native_log','native_independent','ci_list','ci_run','failed_deploy_log','original_baseline','actual_prechange_readback','actual_object_ids','actual_object_layout','classification']
const SUCCESS = ['agent-tooling','commit-identities','dependency-audit','lint','quality-summary','runtime-config-diagnostics','smoke-critical']
const SKIPPED = ['app-targeted-tests','e2e-selective','schema-contract-checks','validator-contract-checks']
function validateManifestShape(m) {
  need(exact(m,['schema','status','prepared_by','prepared_at','predecessor_sha','predecessor_tree','historical_parent_sha','last_published_sha','actual_failed_busy_sha','actual_native_suites','actual_native_tests','actual_hosted_run','actual_failed_before_build','fresh_five_row_registry_still_required','evidence','historical_provenance_receipt_sha256','no_release_claim','release_authorized'])
    && m.schema === 'reviewed-v29-forward-predecessor-publication-failure-v1' && m.status === 'ACTUAL_PREDECESSOR_HISTORY_ONLY_NO_PUBLICATION_CLAIM'
    && m.prepared_by === '/root/v29_rebind_readiness' && Number.isFinite(Date.parse(m.prepared_at))
    && m.predecessor_sha === PREDECESSOR_SHA && m.predecessor_tree === PREDECESSOR_TREE && m.historical_parent_sha === HISTORICAL_PARENT_SHA
    && m.last_published_sha === LAST_PUBLISHED_SHA && m.actual_failed_busy_sha === FAILED_BUSY_SHA && m.actual_native_suites === 3193 && m.actual_native_tests === 38479 && m.actual_hosted_run === RUN
    && m.actual_failed_before_build === true && m.fresh_five_row_registry_still_required === true && m.no_release_claim === true && m.release_authorized === false
    && exact(m.evidence,KEYS) && Object.values(m.evidence).every(v=>hex(v)) && Array.isArray(m.historical_provenance_receipt_sha256)
    && m.historical_provenance_receipt_sha256.length === 24 && m.historical_provenance_receipt_sha256.every(v=>hex(v))
    && new Set(m.historical_provenance_receipt_sha256).size === m.historical_provenance_receipt_sha256.length)
  return m
}
function validateHostedPredecessor(list, run) {
  const row = list?.[0]
  need(Array.isArray(list) && list.length === 1 && row && row.databaseId === RUN && row.headSha === PREDECESSOR_SHA && row.workflowName === 'CI Smoke'
    && row.event === 'push' && row.status === 'completed' && row.conclusion === 'success'
    && run && ['databaseId','headSha','workflowName','event','status','conclusion'].every(k=>run[k]===row[k]) && Array.isArray(run.jobs)
    && run.jobs.length === SUCCESS.length+SKIPPED.length && new Set(run.jobs.map(j=>j.name)).size===run.jobs.length)
  for(const job of run.jobs) need(job.status==='completed' && Number.isSafeInteger(job.databaseId) && job.databaseId>0
    && (SUCCESS.includes(job.name) && job.conclusion==='success' || SKIPPED.includes(job.name) && job.conclusion==='skipped'))
  return true
}
function validateNativePredecessor(n,i,logHash,terminalHash) {
  const r=n?.receipt, e=r?.execution
  need(n?.status==='PASS_ACTUAL_NON_FORCE_PUSH_AND_MANDATORY_RECEIPT' && n.candidate===PREDECESSOR_SHA && n.tree===PREDECESSOR_TREE
    && n.production_authorized===false && n.error===null && n.worker_count===1 && same(n.remote_after,{'refs/heads/main':PREDECESSOR_SHA,'refs/release/owner':OWNER_SHA})
    && n.results['ordinary-native-push'].exit_code===0 && n.results['ordinary-native-push'].sha256===logHash
    && r?.sha===PREDECESSOR_SHA && r.tree===PREDECESSOR_TREE && same(r.bases,[HISTORICAL_PARENT_SHA]) && same(r.advertised,[HISTORICAL_PARENT_SHA])
    && r.mode==='full' && r.scopeDigest===NATIVE_SCOPE && r.selectedDigest===NATIVE_SELECTION && r.selected===3193
    && e?.suites===3193 && e.passed===38479 && e.pending===0 && e.todo===0 && same(e.nonExecutedAssertions,[]) && e.actualDigest===NATIVE_SELECTION
    && Array.isArray(e.partitions) && e.partitions.length===25 && e.partitions.every((p,x)=>p.index===x+1&&p.actualDigest===p.selectedDigest&&hex(p.reportDigest))
    && e.partitions.reduce((s,p)=>s+p.suites,0)===3193 && e.partitions.reduce((s,p)=>s+p.passed,0)===38479
    && i?.status==='GO_ACTUAL_SUCCESSFUL_NATIVE_MAP_LOCK_EXACT_READBACK' && i.source===PREDECESSOR_SHA && i.tree===PREDECESSOR_TREE
    && i.actual_native_terminal_sha256===terminalHash && i.actual_native_log_sha256===logHash && same(i.actual_native_receipt,r)
    && i.actual_guard_count===27 && i.actual_runtime_metadata_delta_count===0 && i.native_push_succeeded===true && i.production_authorized===false && i.release_authorized===false)
  return true
}
function validateFailedDeployment(log) {
  const s=log.toString('utf8')
  need(s.includes('выкат web 8291247a5') && s.includes('Живая ревизия прода 04b3c87ba') && s.includes('LINEAGE_METADATA 8291247a5')
    && s.includes('отказ до сборки, прод не менялся') && s.includes('прод свободен') && s.includes('код выхода 1'))
  return true
}
function verifyActualForwardPredecessor({root,canonicalRoot,evidenceDir,evidenceSha,nativeContext}) {
  need(evidenceSha===EVIDENCE_SHA256 && typeof root==='string' && typeof canonicalRoot==='string' && fs.realpathSync(root)===root && fs.realpathSync(canonicalRoot)===canonicalRoot
    && evidenceDir===path.join(canonicalRoot,'.codex-temp/deploy/dependency-transitions'))
  const native=require('./reviewedNumericV29NativeContext')
  const context=native.assertVerifiedContext(nativeContext)
  need(context.canonicalRoot===canonicalRoot && context.commonGitDir===path.join(canonicalRoot,'.git') && [context.ownerRoot,context.canonicalRoot,context.deployRoot].includes(root))
  const safe=native.protectedEnvironmentFor(context,root)
  const runtime=require('./reviewedNumericV29RuntimeBinding')
  const read=d=>runtime.readRawEvidence(evidenceDir,d,64*1024*1024)
  const json=d=>runtime.verifySealedJson(read(d),d,64*1024*1024)
  const m=validateManifestShape(json(evidenceSha)), e=m.evidence
  const independent=json(INDEPENDENT_HISTORY_REVIEW_SHA256), copyMap=json(PRIVATE_COPY_MAP_SHA256)
  need(exact(independent,["actual_deploy_failed_before_build","actual_failed_deploy_log_sha256","actual_hosted_run","actual_hosted_skipped_jobs","actual_hosted_success_jobs","actual_native_independent_sha256","actual_native_log_sha256","actual_native_terminal_sha256","actual_prechange_readback_sha256","exact_all_34_physical_object_bytes_hash_verified","exact_failed_busy_sha","exact_historical_stage_roots","exact_prechange_extra_objects","exact_standalone_source_proposal_blobs","exact_unclassified_objects","fresh_five_row_registry_still_required","historical_classification_sha256","last_published_sha","no_publication_claim","object_mutation","predecessor_evidence_sha256","predecessor_sha","predecessor_tree","private_copy_map_sha256","release_authorized","reviewed_at","reviewed_by","schema","source_mutation","status","verified_all_unique_content_addressed_evidence"])
    && independent.schema==='reviewed-v29-forward-predecessor-publication-failure-independent-v1' && independent.status==='GO_EXACT_PREDECESSOR_HISTORY_ONLY_NO_PUBLICATION_ADMISSION'
    && independent.reviewed_by==='/root/v29_local_readback' && independent.reviewed_by!==m.prepared_by && independent.reviewed_at==='2026-12-31T14:47:27.178702+00:00'
    && Date.parse(independent.reviewed_at)>=Date.parse(m.prepared_at) && Date.parse(independent.reviewed_at)<=Date.now()
    && independent.predecessor_evidence_sha256===evidenceSha && independent.predecessor_sha===PREDECESSOR_SHA && independent.predecessor_tree===PREDECESSOR_TREE && independent.last_published_sha===LAST_PUBLISHED_SHA
    && independent.actual_native_terminal_sha256===e.native_terminal && independent.actual_native_log_sha256===e.native_log && independent.actual_native_independent_sha256===e.native_independent
    && independent.actual_failed_deploy_log_sha256===e.failed_deploy_log && independent.actual_deploy_failed_before_build===true && independent.actual_hosted_run===RUN
    && independent.actual_hosted_success_jobs===7 && independent.actual_hosted_skipped_jobs===4 && independent.actual_prechange_readback_sha256===e.actual_prechange_readback
    && independent.historical_classification_sha256===e.classification && independent.exact_failed_busy_sha===FAILED_BUSY_SHA && independent.exact_historical_stage_roots===13 && independent.exact_standalone_source_proposal_blobs===4
    && independent.exact_all_34_physical_object_bytes_hash_verified===true && same(independent.exact_unclassified_objects,[]) && independent.verified_all_unique_content_addressed_evidence===36
    && independent.private_copy_map_sha256===PRIVATE_COPY_MAP_SHA256 && same([...new Set(Object.values(copyMap))].sort(),[...new Set([...Object.values(e),...m.historical_provenance_receipt_sha256])].sort())
    && independent.fresh_five_row_registry_still_required===true && independent.no_publication_claim===true && independent.release_authorized===false && independent.source_mutation===false && independent.object_mutation===false)
  validateNativePredecessor(json(e.native_terminal),json(e.native_independent),H(read(e.native_log)),e.native_terminal)
  validateHostedPredecessor(json(e.ci_list),json(e.ci_run)); validateFailedDeployment(read(e.failed_deploy_log))
  const baseline=json(e.original_baseline), actual=json(e.actual_prechange_readback), classification=json(e.classification), ids=json(e.actual_object_ids), layout=json(e.actual_object_layout)
  need(baseline.schema==='reviewed-v29-successor-native-object-baseline-v1' && baseline.common_git_dir===path.join(canonicalRoot,'.git')
    && baseline.object_ids.length===148357 && baseline.rows.length===194 && actual.status==='HOLD_ACTUAL_DIAGNOSTIC_CAPTURED_HISTORICAL_ORPHAN_PROVENANCE_PENDING'
    && actual.source_sha===PREDECESSOR_SHA && actual.source_tree===PREDECESSOR_TREE && actual.parent_sha===HISTORICAL_PARENT_SHA && actual.original_baseline_sha256===e.original_baseline
    && actual.actual_object_ids_sha256===e.actual_object_ids && actual.actual_object_layout_sha256===e.actual_object_layout
    && actual.actual_native_terminal_sha256===e.native_terminal && actual.actual_native_log_sha256===e.native_log && actual.actual_failed_deploy_log_sha256===e.failed_deploy_log
    && actual.actual_deploy_failed_before_build===true && actual.source_changes===false && actual.object_mutations===false && actual.no_publication_claim===true && actual.release_authorized===false
    && actual.current_remote_idle_before.remote_main===PREDECESSOR_SHA && actual.current_remote_idle_before.remote_owner===OWNER_SHA && actual.current_remote_idle_before.busy_absent===true && same(actual.current_remote_idle_before,actual.current_remote_idle_after)
    && ids.length===148641 && ids.every(v=>hex(v,40)) && new Set(ids).size===ids.length && layout.rows.length===478 && actual.baseline_unchanged_rows===193)
  const byPath=new Map(layout.rows.map(row=>[row.path,row])), changed=baseline.rows.filter(row=>!same(row,byPath.get(row.path)))
  need(changed.length===1 && changed[0].path===objectPath(EMPTY_TREE) && same(changed[0],actual.exact_empty_tree_metadata_transition.before)
    && same(byPath.get(objectPath(EMPTY_TREE)),actual.exact_empty_tree_metadata_transition.after))
  const old=changed[0], after=byPath.get(old.path), {mtime_ms:om,ctime_ms:oc,...oldStable}=old.metadata, {mtime_ms:nm,ctime_ms:nc,...newStable}=after.metadata
  need(old.sha256===after.sha256 && same(oldStable,newStable) && nm>om && nc>oc && actual.exact_empty_tree_metadata_transition.object===EMPTY_TREE)
  const busy=actual.actual_failed_busy
  need(busy.object===FAILED_BUSY_SHA && busy.tree===EMPTY_TREE && busy.parentless===true && busy.message==='выкат web 8291247a5'
    && same(busy.actual_row,byPath.get(objectPath(FAILED_BUSY_SHA))) && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(busy.uuid)
    && busy.actual_row.metadata.mtime_ms>=nm && busy.actual_row.metadata.mtime_ms-nm<1000)
  need(classification.status==='GO_EXACT_CLASSIFICATION_ONLY_NOT_RELEASE_ADMISSION' && classification.source_sha===PREDECESSOR_SHA && classification.source_tree===PREDECESSOR_TREE
    && classification.actual_prechange_readback_sha256===e.actual_prechange_readback && classification.actual_object_layout_sha256===e.actual_object_layout && classification.actual_object_ids_sha256===e.actual_object_ids
    && classification.original_baseline_sha256===e.original_baseline && same(classification.exact_failed_busy,busy) && classification.no_release_claim===true && classification.release_authorized===false
    && classification.source_mutation===false && classification.object_mutation===false && same(classification.exact_unclassified_objects,[]) && classification.exact_actual_stage_roots.length===13
    && classification.exact_standalone_proposal_blobs.length===4 && same(classification.all_34_prechange_extra_objects_exactly_classified,actual.exact_unexplained_without_preservation_root)
    && classification.all_34_prechange_extra_objects_exactly_classified.length===34 && same(independent.exact_prechange_extra_objects,classification.all_34_prechange_extra_objects_exactly_classified))
  const coverage=new Set([FAILED_BUSY_SHA]), support=new Set(), admitSupport=d=>{need(m.historical_provenance_receipt_sha256.includes(d));support.add(d);return read(d)}
  for(const row of classification.exact_actual_stage_roots) {
    need(hex(row.physical_tree,40)&&hex(row.actual_stage_tree,40)&&row.exact_covered_unreachable_objects.includes(row.physical_tree))
    const stage=JSON.parse(admitSupport(row.actual_stage_receipt_sha256).toString('utf8'));need(stage.actual_staged_tree===row.actual_stage_tree)
    if(row.classification==='exact_actual_failed_stage') need(row.physical_tree===row.actual_stage_tree&&same(row.stage_tree_diff_paths,[])&&row.prior_policy===null)
    else {need(row.classification==='deterministic_exact_pre_policy_rebind_stage_tree'&&same(row.stage_tree_diff_paths,['config/granular-numeric-policy.json'])&&hex(row.prior_policy.old_policy_blob,40)&&hex(row.prior_policy.old_policy_sha256));if(row.prior_policy.stage_receipt) admitSupport(row.prior_policy.sha256)}
    for(const rr of row.actual_stage_review_receipts){const r=JSON.parse(admitSupport(rr.sha256).toString('utf8'));need(r.actual_staged_tree===row.actual_stage_tree)}
    for(const id of row.exact_covered_unreachable_objects){need(hex(id,40));coverage.add(id)}
  }
  for(const row of classification.exact_standalone_proposal_blobs) {
    need(hex(row.object,40)&&hex(row.blob_sha256));coverage.add(row.object)
    if(row.classification==='exact_intermediate_source_proposal_blob') admitSupport(row.historical_source_proposal_receipt_sha256)
    else {need(row.classification==='exact_intermediate_source_proposal_patch_application_read_only');admitSupport(row.actual_saved_patch_sha256)}
  }
  need(same([...support].sort(),m.historical_provenance_receipt_sha256)&&same([...coverage].sort(),classification.all_34_prechange_extra_objects_exactly_classified))
  // Re-read the exact current physical bytes of the admitted historical objects.
  // The separate source-bound actual object-layout verifier owns current metadata
  // and full physical closure. This historical verifier cannot substitute for it.
  const objects=path.join(canonicalRoot,'.git/objects')
  const actualBytes=id=>{const file=path.join(objects,objectPath(id)), st=fs.lstatSync(file), row=byPath.get(objectPath(id));need(row&&st.isFile()&&!st.isSymbolicLink()&&fs.realpathSync(file)===file&&st.uid===501&&st.gid===20&&st.nlink===1&&st.size===row.metadata.size&&st.ino===row.metadata.ino&&st.dev===row.metadata.dev&&st.mode===row.metadata.mode&&st.size<=16*1024*1024);const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);try{const before=fs.fstatSync(fd);need(before.ino===st.ino&&before.dev===st.dev&&before.size===st.size);const compressed=fs.readFileSync(fd),after=fs.fstatSync(fd),last=fs.lstatSync(file);need(H(compressed)===row.sha256&&before.mtimeMs===after.mtimeMs&&before.ctimeMs===after.ctimeMs&&before.ino===last.ino&&before.mtimeMs===last.mtimeMs&&before.ctimeMs===last.ctimeMs);const inflated=zlib.inflateSync(compressed,{maxOutputLength:16*1024*1024});need(createHash('sha1').update(inflated).digest('hex')===id);return inflated}finally{fs.closeSync(fd)}}
  for(const id of coverage) actualBytes(id)
  need(actualBytes(EMPTY_TREE).equals(Buffer.from('tree 0\0')))
  const raw=actualBytes(FAILED_BUSY_SHA), body=raw.subarray(raw.indexOf(0)+1);need(H(body)===busy.commit_body_sha256&&body.toString('utf8').includes('tree '+EMPTY_TREE+'\n')&&body.toString('utf8').includes('\n\n'+busy.message+'\n\n'+busy.uuid+'\n'))
  // Check exact actual Git identity through system Git and the existing protected transport environment.
  const git=(...args)=>execFileSync('/usr/bin/git',args,{cwd:root,env:safe,stdio:['ignore','pipe','pipe'],timeout:20000,maxBuffer:32*1024*1024}).toString().trim()
  need(git('rev-list','--parents','-n1',PREDECESSOR_SHA)===PREDECESSOR_SHA+' '+HISTORICAL_PARENT_SHA&&git('rev-parse',PREDECESSOR_SHA+'^{tree}')===PREDECESSOR_TREE)
  const result = Object.freeze({predecessorSha:PREDECESSOR_SHA,predecessorTree:PREDECESSOR_TREE,failedBusy:FAILED_BUSY_SHA,historicalEvidenceSha256:evidenceSha,independentHistoricalReviewSha256:INDEPENDENT_HISTORY_REVIEW_SHA256,originalBaselineSha256:e.original_baseline,actualPrechangeReadbackSha256:e.actual_prechange_readback,actualPrechangeObjectIdsSha256:e.actual_object_ids,actualPrechangeObjectLayoutSha256:e.actual_object_layout,noPublicationClaim:true})
  verifiedForwardPredecessors.add(result)
  return result
}
module.exports={PREDECESSOR:PREDECESSOR_SHA,PREDECESSOR_TREE,HISTORICAL_PARENT:HISTORICAL_PARENT_SHA,LAST_PUBLISHED:LAST_PUBLISHED_SHA,FAILED_BUSY:FAILED_BUSY_SHA,EVIDENCE_SHA256,validateManifestShape,validateHostedPredecessor,validateNativePredecessor,validateFailedDeployment,verifyActualForwardPredecessor,assertVerifiedForwardPredecessor}
