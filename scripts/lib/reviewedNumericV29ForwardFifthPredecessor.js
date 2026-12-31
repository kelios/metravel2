'use strict'
// Exact fifth pushed-but-unpublished predecessor history. Fresh nine-row
// registry, actual current owner and full live native closure remain mandatory.
const fs=require('node:fs'),path=require('node:path')
const { createHash }=require('node:crypto'),{ inflateSync }=require('node:zlib'),{ execFileSync }=require('node:child_process')
const PREDECESSOR_SHA='021f7adbd1915ad25ee76d3f92ab629258081cdb'
const PREDECESSOR_TREE='062d096153a00414f101476b66a6e71f44decb47'
const FIRST_PARENT_SHA='176842cde5d4c2b155d5e397784b77a7b4a8d3d6'
const PRIOR_SHA='d108cce929f38e84dc08d5b352952cec3c94b829'
const PRIOR_TREE='547b92f74091d5ac88a622d6a305b9a1547310ac'
const FAILED_BUSY_SHA='08ed5ffc8ed6f1a3299df6939bcc46e2d5b64f3e'
const EMPTY_TREE_SHA='4b825dc642cb6eb9a060e54bf8d69288fbee4904'
const OWNER_SHA='01b48819cd64d085cdc224e3904e8f98e5402c29'
const PUBLIC_SHA='04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1'
const EVIDENCE_SHA256='73ce9af89b4c29590a95c3404deca68f9e4aa896d91a9528ab5458d97c038b29'
const HISTORY_REVIEW_SHA256='825ecba26334ad1bfea3c787a52931388e208f98abc97f63f65400a370ef1f74'
const BASELINE_SHA256='c5559597fa23b32e9addb1e9396a19a6efa3cd08fabe48be9f264ba6347d5ea6'
const PRIOR_STAGE_CAPTURE_SHA256='f34611b46f38c2ac1677970719529c91845b73a3b65f991047f5e5bd3114f3e0'
const RUN=53028657076
const SELECTION_SHA256='5cccc09127cb51b81d7e533bce7209d7811a5f89ab9969884ef4ef69f744cb3a'
const SCOPE_SHA256='861bbe36bfbba454d9812539780f2629f80096e77341495d38109f247ff944ef'
const need=b=>{if(!b)throw new Error('Unverified fifth V29 predecessor history')}
const H=b=>createHash('sha256').update(b).digest('hex')
const stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x
const same=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b))
const objectPath=x=>x.slice(0,2)+'/'+x.slice(2)
const hex=(x,n=64)=>typeof x==='string'&&x.length===n&&/^[a-f0-9]+$/.test(x)
const metadata=s=>({dev:s.dev,ino:s.ino,uid:s.uid,gid:s.gid,mode:s.mode,links:s.nlink,size:s.size,mtime_ms:s.mtimeMs,ctime_ms:s.ctimeMs})
const verified=new WeakSet()
function assertVerifiedForwardFifthPredecessor(x){need(verified.has(x));return x}
function validateFifthAdditions(previousIds,previousRows,ids,rows) {
  need(previousIds.length===148825&&previousRows.length===662&&ids.length===148856&&rows.length===693
    && ids.every(x=>hex(x,40))&&new Set(ids).size===ids.length&&same(ids,[...ids].sort()))
  const old=new Set(previousIds), current=new Set(ids), extras=ids.filter(x=>!old.has(x)), by=new Map(rows.map(r=>[r.path,r]))
  need(previousIds.every(x=>current.has(x))&&extras.length===31&&extras.includes(FAILED_BUSY_SHA)&&by.size===693
    && previousRows.every(row=>same(row,by.get(row.path)))
    && same([...by.keys()].sort(),[...previousRows.map(r=>r.path),...extras.map(objectPath)].sort()))
  return extras
}
function verifyActualForwardFifthPredecessor({root,canonicalRoot,evidenceDir,evidenceSha,nativeContext,fourthPredecessor}) {
  const fourth=require('./reviewedNumericV29ForwardFourthPredecessor').assertVerifiedForwardFourthPredecessor(fourthPredecessor)
  const native=require('./reviewedNumericV29NativeContext'), context=native.assertVerifiedContext(nativeContext)
  need(evidenceSha===EVIDENCE_SHA256&&fourth.predecessorSha===FIRST_PARENT_SHA&&fourth.baselineSha256===BASELINE_SHA256&&fourth.noPublicationClaim===true
    && context.canonicalRoot===canonicalRoot&&context.commonGitDir===path.join(canonicalRoot,'.git')&&[context.ownerRoot,context.canonicalRoot,context.deployRoot].includes(root)
    && evidenceDir===path.join(canonicalRoot,'.codex-temp/deploy/dependency-transitions'))
  const runtime=require('./reviewedNumericV29RuntimeBinding'),read=d=>runtime.readRawEvidence(evidenceDir,d,64*1024*1024),json=d=>runtime.verifySealedJson(read(d),d,64*1024*1024)
  const m=json(evidenceSha),e=m.evidence
  need(m.schema==='reviewed-v29-forward-fifth-predecessor-publication-failure-v1'&&m.status==='ACTUAL_FIFTH_PREDECESSOR_HISTORY_ONLY_NO_PUBLICATION_CLAIM'
    && m.predecessor_sha===PREDECESSOR_SHA&&m.predecessor_tree===PREDECESSOR_TREE&&m.historical_parent_sha===FIRST_PARENT_SHA&&m.preserved_prior_sha===PRIOR_SHA&&m.preserved_prior_tree===PRIOR_TREE
    && m.last_published_sha===PUBLIC_SHA&&m.actual_failed_busy_sha===FAILED_BUSY_SHA&&m.actual_native_suites===69&&m.actual_native_tests===1144&&m.actual_hosted_run===RUN
    && m.fourth_predecessor_evidence_sha256===fourth.historicalEvidenceSha256&&m.prior_stage_capture_sha256===PRIOR_STAGE_CAPTURE_SHA256
    && m.fresh_nine_row_registry_still_required===true&&m.no_release_claim===true&&m.release_authorized===false&&e.independent_history===HISTORY_REVIEW_SHA256)
  const n=json(e.native_terminal),i=json(e.native_independent),r=n.receipt,ex=r.execution
  need(n.status==='PASS_ACTUAL_NON_FORCE_PUSH_AND_MANDATORY_RECEIPT'&&n.candidate===PREDECESSOR_SHA&&n.tree===PREDECESSOR_TREE
    && n.production_authorized===false&&n.worker_count===1&&n.error===null&&same(n.remote_after,{'refs/heads/main':PREDECESSOR_SHA,'refs/release/owner':OWNER_SHA})
    && n.results['ordinary-native-push'].exit_code===0&&n.results['ordinary-native-push'].sha256===H(read(e.native_log))
    && r.sha===PREDECESSOR_SHA&&r.tree===PREDECESSOR_TREE&&same(r.bases,[FIRST_PARENT_SHA])&&same(r.advertised,[FIRST_PARENT_SHA])
    && r.mode==='related'&&r.scopeDigest===SCOPE_SHA256&&r.selected===69&&r.selectedDigest===SELECTION_SHA256
    && ex.suites===69&&ex.passed===1144&&ex.pending===0&&ex.todo===0&&same(ex.nonExecutedAssertions,[])&&ex.actualDigest===SELECTION_SHA256
    && ex.partitions.length===1&&ex.partitions[0].suites===69&&ex.partitions[0].passed===1144&&ex.partitions[0].actualDigest===SELECTION_SHA256
    && i.status==='GO_ACTUAL_SUCCESSFUL_NATIVE_FORWARD_FOURTH_CHILD_EXACT_READBACK'&&i.source===PREDECESSOR_SHA&&i.tree===PREDECESSOR_TREE
    && i.actual_native_terminal_sha256===e.native_terminal&&i.actual_native_log_sha256===e.native_log&&same(i.actual_native_receipt,r)
    && i.actual_guard_count===27&&i.actual_runtime_metadata_delta_count===0&&i.native_push_succeeded===true&&i.production_authorized===false&&i.release_authorized===false)
  const ci=json(e.ci_run)
  const good=['agent-tooling','commit-identities','dependency-audit','lint','quality-summary','runtime-config-diagnostics','smoke-critical'],skip=['app-targeted-tests','e2e-selective','schema-contract-checks','validator-contract-checks']
  need(ci.headSha===PREDECESSOR_SHA&&ci.status==='completed'&&ci.conclusion==='success'&&ci.jobs.length===11&&new Set(ci.jobs.map(j=>j.name)).size===11
    && ci.jobs.every(j=>j.status==='completed'&&j.url.startsWith('https://github.com/kelios/metravel2/actions/runs/'+RUN+'/job/')&&(good.includes(j.name)&&j.conclusion==='success'||skip.includes(j.name)&&j.conclusion==='skipped')))
  const failure=json(e.failed_production_readback),archive=json(e.failed_archive_manifest),budget=json(e.failed_archive_budget_report),prepub=json(e.stable_numeric_prepublication),prod=json(e.ordinary_production_terminal),log=read(e.failed_deploy_log).toString('utf8')
  need(failure.source_sha===PREDECESSOR_SHA&&failure.source_tree===PREDECESSOR_TREE&&failure.source_parent===FIRST_PARENT_SHA&&failure.actual_failed_busy_sha===FAILED_BUSY_SHA
    && failure.actual_failed_busy_parentless===true&&failure.public_live_sha===PUBLIC_SHA&&failure.public_head_http_status===200&&failure.public_release_accepted===false&&failure.release_authorized===false
    && failure.actual_failure_stage==='SSR_CANDIDATE_LOCAL_PUBLIC_FILE_MODE_600_BEFORE_UPLOAD'&&failure.stable_numeric_lineage_verified_prebuild===true
    && failure.actual_export_seconds===647&&failure.actual_production_seconds===1050&&failure.actual_failed_production_log_sha256===e.failed_deploy_log&&failure.actual_failed_archive_manifest_sha256===e.failed_archive_manifest
    && archive.source_sha===PREDECESSOR_SHA&&archive.original_exit_code===1&&archive.reference_eligible===true&&same(archive.reasons,[])&&archive.report_sha256===e.failed_archive_budget_report
    && budget.sha===PREDECESSOR_SHA&&budget.dirty===false&&budget.measurement_status==='complete'&&budget.verdict==='pass'
    && prepub.source_sha===PREDECESSOR_SHA&&prepub.variant==='assistant-off'&&prepub.run_id===archive.context.run_id&&prepub.reportSha256===archive.report_sha256
    && prod.source_sha===PREDECESSOR_SHA&&prod.source_tree===PREDECESSOR_TREE&&prod.ordinary_deploy_exit_code===1&&prod.release_claim===false
    && log.includes('[granular-chunks] reviewed release stable numeric ID lineage verified')&&log.includes('Stable numeric prepublication evidence verified')
    && log.includes('SSR candidate is not accessible to serving uids: .build-source.json (mode 600)')&&log.includes('экспорт Metro: 647 с')&&log.includes('Выкат целиком: 1050 с, код выхода 1')&&log.includes('release-queue: прод свободен'))
  const capture=json(e.actual_prechange_readback),independent=json(HISTORY_REVIEW_SHA256),previous=json(PRIOR_STAGE_CAPTURE_SHA256)
  need(capture.source_sha===PREDECESSOR_SHA&&capture.source_tree===PREDECESSOR_TREE&&capture.parent_sha===FIRST_PARENT_SHA&&capture.prior_sha===PRIOR_SHA
    && capture.prior_stage_capture_sha256===PRIOR_STAGE_CAPTURE_SHA256&&capture.actual_object_ids_sha256===e.actual_object_ids&&capture.actual_object_layout_sha256===e.actual_object_layout
    && capture.all_baseline_rows_unchanged===true&&capture.all_nonbusy_additions_reachable===true&&same(capture.exact_unexplained_without_preservation_root,[FAILED_BUSY_SHA])&&capture.release_authorized===false
    && independent.schema==='reviewed-v29-forward-fifth-prechange-independent-readback-v1'&&independent.status==='GO_ACTUAL_HISTORY_ONLY_NO_PUBLICATION_ADMISSION'&&independent.reviewed_by==='/root/v29_local_readback'
    && Date.parse(independent.reviewed_at)>=Date.parse(capture.observed_end_at)&&Date.parse(independent.reviewed_at)<=Date.now()
    && independent.actual_prechange_readback_sha256===e.actual_prechange_readback&&independent.actual_failed_production_readback_sha256===e.failed_production_readback
    && independent.actual_object_ids_sha256===e.actual_object_ids&&independent.actual_object_layout_sha256===e.actual_object_layout
    && independent.prior_stage_capture_sha256===PRIOR_STAGE_CAPTURE_SHA256
    && independent.all_added_oids_verified===true&&independent.all_baseline_rows_unchanged===true&&independent.all_raw_physical_bytes_and_exact_node_metadata_verified===true
    && independent.all_failed_evidence_bytes_verified===true&&independent.all_nonbusy_additions_reachable===true&&independent.failed_busy_sha===FAILED_BUSY_SHA
    &&independent.no_publication_claim===true&&independent.release_authorized===false)
  const otherCapture=json(e.independent_same_physical_capture),otherFailure=json(e.independent_failed_production_readback)
  need(fourth.actualCaptureSha256===PRIOR_STAGE_CAPTURE_SHA256
    && independent.actual_independent_failed_production_readback_sha256===e.independent_failed_production_readback
    && independent.actual_independent_same_physical_capture_sha256===e.independent_same_physical_capture
    && otherCapture.source_sha===PREDECESSOR_SHA&&otherCapture.source_tree===PREDECESSOR_TREE
    && otherCapture.actual_object_ids_sha256===e.actual_object_ids&&otherCapture.actual_object_layout_sha256===e.actual_object_layout
    && same(otherCapture.all_added_ids,capture.all_added_ids)&&same(otherCapture.failed_busy_metadata,capture.failed_busy_metadata)
    && otherFailure.source_sha===PREDECESSOR_SHA&&otherFailure.source_tree===PREDECESSOR_TREE&&otherFailure.source_parent===FIRST_PARENT_SHA
    && otherFailure.actual_prechange_capture_sha256===e.independent_same_physical_capture
    && otherFailure.actual_failed_production_log_sha256===e.failed_deploy_log&&otherFailure.actual_failed_archive_manifest_sha256===e.failed_archive_manifest
    && otherFailure.actual_public_marker_mode===0o600&&otherFailure.archive_not_complete_deployable_ssr_candidate===true
    && otherFailure.public_release_accepted===false&&otherFailure.release_authorized===false
    && independent.actual_archive_not_complete_deployable_ssr_candidate===true&&independent.actual_failed_archive_reference_eligible===true
    && independent.actual_public_marker_mode===0o600&&independent.actual_budget_report_sha256===e.failed_archive_budget_report
    && independent.actual_stable_numeric_prepublication_sha256===e.stable_numeric_prepublication)
  need(json(e.native_terminal).candidate===PREDECESSOR_SHA&&same(failure.remote_idle_refs,{'refs/heads/main':PREDECESSOR_SHA,'refs/release/owner':OWNER_SHA}))
  const marker=read(e.actual_public_marker).toString('utf8');need(marker.trim().endsWith('200')&&JSON.parse(marker.slice(0,marker.lastIndexOf('\n200'))).sha===PUBLIC_SHA)
  need(read(e.actual_remote_idle).toString('utf8')===PREDECESSOR_SHA+'\trefs/heads/main\n'+OWNER_SHA+'\trefs/release/owner\n')
  const ids=json(e.actual_object_ids),layout=json(e.actual_object_layout),previousIds=json(previous.actual_object_ids_sha256),previousLayout=json(previous.actual_object_layout_sha256)
  const added=validateFifthAdditions(previousIds,previousLayout.rows,ids,layout.rows)
  need(same(added,capture.all_added_ids)&&same(added,independent.all_added_ids))
  const safe=native.protectedEnvironmentFor(context,root)
  const git=(...args)=>execFileSync('/usr/bin/git',args,{cwd:root,env:safe,stdio:['ignore','pipe','pipe'],timeout:120000,maxBuffer:32*1024*1024}).toString().trim()
  const roots=[PREDECESSOR_SHA,PRIOR_SHA,OWNER_SHA],reach=new Set(git('rev-list','--objects','--no-object-names',...roots).split('\n'))
  need(added.every(x=>x===FAILED_BUSY_SHA?!reach.has(x):reach.has(x))
    && git('rev-list','--parents','-n1',PREDECESSOR_SHA)===PREDECESSOR_SHA+' '+FIRST_PARENT_SHA&&git('rev-list','--parents','-n1',PRIOR_SHA)===PRIOR_SHA+' '+FIRST_PARENT_SHA
    && git('rev-parse',PREDECESSOR_SHA+'^{tree}')===PREDECESSOR_TREE&&git('rev-parse',PRIOR_SHA+'^{tree}')===PRIOR_TREE
    && git('rev-list','--parents','-n1',FAILED_BUSY_SHA)===FAILED_BUSY_SHA&&git('rev-parse',FAILED_BUSY_SHA+'^{tree}')===EMPTY_TREE_SHA)
  const file=path.join(context.commonGitDir,'objects',objectPath(FAILED_BUSY_SHA)),st=fs.lstatSync(file),sealed=read(e.failed_busy_raw)
  need(st.isFile()&&!st.isSymbolicLink()&&st.uid===501&&st.gid===20&&st.nlink===1&&fs.realpathSync(file)===file&&st.size===sealed.length
    && same(metadata(st),capture.failed_busy_metadata)&&same(metadata(st),independent.failed_busy_metadata)
    && H(sealed)===failure.actual_failed_busy_raw_sha256&&H(read(e.failed_busy_body))===failure.actual_failed_busy_body_sha256)
  const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK)
  try {
    const before=fs.fstatSync(fd),actual=fs.readFileSync(fd),after=fs.fstatSync(fd),last=fs.lstatSync(file)
    need(actual.equals(sealed)&&same(metadata(before),metadata(st))&&same(metadata(after),metadata(st))&&same(metadata(last),metadata(st)))
    const z=inflateSync(actual,{info:true,maxOutputLength:1024*1024}), raw=z.buffer, idx=raw.indexOf(0),body=read(e.failed_busy_body)
    need(z.engine.bytesWritten===actual.length&&raw.subarray(0,idx).toString()===('commit '+body.length)&&createHash('sha1').update(raw).digest('hex')===FAILED_BUSY_SHA&&raw.subarray(idx+1).equals(body))
  }finally{fs.closeSync(fd)}
  const result=Object.freeze({predecessorSha:PREDECESSOR_SHA,baselineSha256:BASELINE_SHA256,actualPrechangeObjectIdsSha256:e.actual_object_ids,
    actualPrechangeObjectLayoutSha256:e.actual_object_layout,actualCaptureSha256:e.actual_prechange_readback,
    failedBusy:FAILED_BUSY_SHA,historicalEvidenceSha256:evidenceSha,noPublicationClaim:true})
  verified.add(result);return result
}
module.exports={EVIDENCE_SHA256,validateFifthAdditions,verifyActualForwardFifthPredecessor,assertVerifiedForwardFifthPredecessor}
