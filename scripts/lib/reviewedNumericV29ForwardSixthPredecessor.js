'use strict'
// Exact sixth pushed-but-unpublished predecessor history. Fresh ten-row
// registry, actual current owner and full live native closure remain mandatory.
const fs=require('node:fs'),path=require('node:path')
const { createHash }=require('node:crypto'),{ inflateSync }=require('node:zlib'),{ execFileSync }=require('node:child_process')
const PREDECESSOR_SHA='ba02692e8d73b5b6591da33cba06bb58845979a8'
const PREDECESSOR_TREE='47560d17fa8d97a7f4e59177a55c7da5495f8c6f'
const FIRST_PARENT_SHA='021f7adbd1915ad25ee76d3f92ab629258081cdb'
const PRIOR_SHA='fa69f0226e80d3d2453b2e42cf78e475d9c2d7b0'
const PRIOR_TREE='8dc45f32abfee993cff9af6b9ba288da19ec97d5'
const FAILED_BUSY_SHA='fb49bfdab11e76bff3dd13f3673ef24178758881'
const EMPTY_TREE_SHA='4b825dc642cb6eb9a060e54bf8d69288fbee4904'
const OWNER_SHA='01b48819cd64d085cdc224e3904e8f98e5402c29'
const PUBLIC_SHA='04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1'
const EVIDENCE_SHA256='c7b6104597efc3b4593b9ce715bec696df60d97fae8f2722b59a004e18bcb081'
const HISTORY_REVIEW_SHA256='302474f7fe5460717322e69b2f978889460e46b55e638023dfa8dbbbd45dbc3c'
const BASELINE_SHA256='c5559597fa23b32e9addb1e9396a19a6efa3cd08fabe48be9f264ba6347d5ea6'
const PRIOR_STAGE_CAPTURE_SHA256='82bc99434dd3e28693906655c2be22de09dede6b262673a6a9a2dbbad2caf915'
const RUN=53035315523
const SELECTION_SHA256='fc47f155b7d201c2febde320748f7373a3dfdda66af028e3630ad9cc836a0bd8'
const SCOPE_SHA256='15dd9e59f7960b20ff276a28d0e581db7c8d17b0e016f25a8d72d1fa738b006d'
const need=b=>{if(!b)throw new Error('Unverified sixth V29 predecessor history')}
const H=b=>createHash('sha256').update(b).digest('hex')
const stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x
const same=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b))
const objectPath=x=>x.slice(0,2)+'/'+x.slice(2)
const hex=(x,n=64)=>typeof x==='string'&&x.length===n&&/^[a-f0-9]+$/.test(x)
const metadata=s=>({dev:s.dev,ino:s.ino,uid:s.uid,gid:s.gid,mode:s.mode,links:s.nlink,size:s.size,mtime_ms:s.mtimeMs,ctime_ms:s.ctimeMs})
const verified=new WeakSet()
function assertVerifiedForwardSixthPredecessor(x){need(verified.has(x));return x}
function validateSixthAdditions(previousIds,previousRows,ids,rows) {
  need(previousIds.length===148856&&previousRows.length===693&&ids.length===148889&&rows.length===726
    && ids.every(x=>hex(x,40))&&new Set(ids).size===ids.length&&same(ids,[...ids].sort()))
  const old=new Set(previousIds), current=new Set(ids), extras=ids.filter(x=>!old.has(x)), by=new Map(rows.map(r=>[r.path,r]))
  need(previousIds.every(x=>current.has(x))&&extras.length===33&&extras.includes(FAILED_BUSY_SHA)&&by.size===726
    && previousRows.every(row=>same(row,by.get(row.path)))
    && same([...by.keys()].sort(),[...previousRows.map(r=>r.path),...extras.map(objectPath)].sort()))
  return extras
}
function verifyActualForwardSixthPredecessor({root,canonicalRoot,evidenceDir,evidenceSha,nativeContext,fifthPredecessor}) {
  const fifth=require('./reviewedNumericV29ForwardFifthPredecessor').assertVerifiedForwardFifthPredecessor(fifthPredecessor)
  const native=require('./reviewedNumericV29NativeContext'), context=native.assertVerifiedContext(nativeContext)
  need(evidenceSha===EVIDENCE_SHA256&&fifth.predecessorSha===FIRST_PARENT_SHA&&fifth.baselineSha256===BASELINE_SHA256&&fifth.noPublicationClaim===true
    && context.canonicalRoot===canonicalRoot&&context.commonGitDir===path.join(canonicalRoot,'.git')&&[context.ownerRoot,context.canonicalRoot,context.deployRoot].includes(root)
    && evidenceDir===path.join(canonicalRoot,'.codex-temp/deploy/dependency-transitions'))
  const runtime=require('./reviewedNumericV29RuntimeBinding'),read=d=>runtime.readRawEvidence(evidenceDir,d,64*1024*1024),json=d=>runtime.verifySealedJson(read(d),d,64*1024*1024)
  const m=json(evidenceSha),e=m.evidence
  need(m.schema==='reviewed-v29-forward-sixth-predecessor-publication-failure-v1'&&m.status==='ACTUAL_SIXTH_PREDECESSOR_HISTORY_ONLY_NO_PUBLICATION_CLAIM'
    && m.predecessor_sha===PREDECESSOR_SHA&&m.predecessor_tree===PREDECESSOR_TREE&&m.historical_parent_sha===FIRST_PARENT_SHA&&m.preserved_prior_sha===PRIOR_SHA&&m.preserved_prior_tree===PRIOR_TREE
    && m.last_published_sha===PUBLIC_SHA&&m.actual_failed_busy_sha===FAILED_BUSY_SHA&&m.actual_native_suites===82&&m.actual_native_tests===1414&&m.actual_hosted_run===RUN
    && m.fifth_predecessor_evidence_sha256===fifth.historicalEvidenceSha256&&m.prior_stage_capture_sha256===PRIOR_STAGE_CAPTURE_SHA256
    && m.fresh_ten_row_registry_still_required===true&&m.no_release_claim===true&&m.release_authorized===false&&e.independent_history===HISTORY_REVIEW_SHA256)
  const n=json(e.native_terminal),i=json(e.native_independent),r=n.receipt,ex=r.execution
  need(n.status==='PASS_ACTUAL_NON_FORCE_PUSH_AND_MANDATORY_RECEIPT'&&n.candidate===PREDECESSOR_SHA&&n.tree===PREDECESSOR_TREE
    && n.production_authorized===false&&n.worker_count===1&&n.error===null&&same(n.remote_after,{'refs/heads/main':PREDECESSOR_SHA,'refs/release/owner':OWNER_SHA})
    && n.results['ordinary-native-push'].exit_code===0&&n.results['ordinary-native-push'].sha256===H(read(e.native_log))
    && r.sha===PREDECESSOR_SHA&&r.tree===PREDECESSOR_TREE&&same(r.bases,[FIRST_PARENT_SHA])&&same(r.advertised,[FIRST_PARENT_SHA])
    && r.mode==='related'&&r.scopeDigest===SCOPE_SHA256&&r.selected===82&&r.selectedDigest===SELECTION_SHA256
    && ex.suites===82&&ex.passed===1414&&ex.pending===0&&ex.todo===0&&same(ex.nonExecutedAssertions,[])&&ex.actualDigest===SELECTION_SHA256
    && ex.partitions.length===1&&ex.partitions[0].suites===82&&ex.partitions[0].passed===1414&&ex.partitions[0].actualDigest===SELECTION_SHA256
    && i.status==='GO_ACTUAL_SUCCESSFUL_NATIVE_FORWARD_FIFTH_CHILD_EXACT_READBACK'&&i.source===PREDECESSOR_SHA&&i.tree===PREDECESSOR_TREE
    && i.actual_native_terminal_sha256===e.native_terminal&&i.actual_native_log_sha256===e.native_log&&same(i.actual_native_receipt,r)
    && i.actual_guard_count===27&&i.actual_runtime_metadata_delta_count===0&&i.native_push_succeeded===true&&i.production_authorized===false&&i.release_authorized===false)
  const ci=json(e.ci_run)
  const good=['agent-tooling','commit-identities','dependency-audit','lint','quality-summary','runtime-config-diagnostics','smoke-critical'],skip=['app-targeted-tests','e2e-selective','schema-contract-checks','validator-contract-checks']
  need(ci.headSha===PREDECESSOR_SHA&&ci.status==='completed'&&ci.conclusion==='success'&&ci.jobs.length===11&&new Set(ci.jobs.map(j=>j.name)).size===11
    && ci.jobs.every(j=>j.status==='completed'&&j.url.startsWith('https://github.com/kelios/metravel2/actions/runs/'+RUN+'/job/')&&(good.includes(j.name)&&j.conclusion==='success'||skip.includes(j.name)&&j.conclusion==='skipped')))
  const failure=json(e.failed_production_readback),archive=json(e.failed_archive_manifest),budget=json(e.failed_archive_budget_report),prepub=json(e.stable_numeric_prepublication),prod=json(e.ordinary_production_terminal),log=read(e.failed_deploy_log).toString('utf8')
  need(failure.source_sha===PREDECESSOR_SHA&&failure.source_tree===PREDECESSOR_TREE&&failure.source_parent===FIRST_PARENT_SHA&&failure.actual_failed_busy_sha===FAILED_BUSY_SHA
    && failure.actual_failed_busy_parentless===true&&failure.public_live_sha===PUBLIC_SHA&&failure.public_head_http_status===200&&failure.public_release_accepted===false&&failure.release_authorized===false
    && failure.actual_failure_stage==='SSR_CANDIDATE_LOCAL_PUBLIC_QUILL_STYLESHEET_MODE_600_BEFORE_UPLOAD'&&failure.stable_numeric_lineage_verified_prebuild===true
    && failure.actual_export_seconds===633&&failure.actual_production_seconds===974&&failure.actual_failed_production_log_sha256===e.failed_deploy_log&&failure.actual_failed_archive_manifest_sha256===e.failed_archive_manifest
    && archive.source_sha===PREDECESSOR_SHA&&archive.original_exit_code===1&&archive.reference_eligible===true&&same(archive.reasons,[])&&archive.report_sha256===e.failed_archive_budget_report
    && budget.sha===PREDECESSOR_SHA&&budget.dirty===false&&budget.measurement_status==='complete'&&budget.verdict==='pass'
    && prepub.source_sha===PREDECESSOR_SHA&&prepub.variant==='assistant-off'&&prepub.run_id===archive.context.run_id&&prepub.reportSha256===archive.report_sha256
    && prod.source_sha===PREDECESSOR_SHA&&prod.source_tree===PREDECESSOR_TREE&&prod.ordinary_deploy_exit_code===1&&prod.release_claim===false
    && log.includes('[granular-chunks] reviewed release stable numeric ID lineage verified')&&log.includes('Stable numeric prepublication evidence verified')
    && log.includes('SSR candidate is not accessible to serving uids: client/quill.snow.css (mode 600)')&&log.includes('экспорт Metro: 633 с')&&log.includes('Выкат целиком: 974 с, код выхода 1')&&log.includes('release-queue: прод свободен'))
  const capture=json(e.actual_prechange_readback),independent=json(HISTORY_REVIEW_SHA256),previous=json(PRIOR_STAGE_CAPTURE_SHA256)
  need(capture.source_sha===PREDECESSOR_SHA&&capture.source_tree===PREDECESSOR_TREE&&capture.parent_sha===FIRST_PARENT_SHA&&capture.prior_sha===PRIOR_SHA
    && capture.prior_stage_capture_sha256===PRIOR_STAGE_CAPTURE_SHA256&&capture.actual_object_ids_sha256===e.actual_object_ids&&capture.actual_object_layout_sha256===e.actual_object_layout
    && capture.all_baseline_rows_unchanged===true&&capture.all_nonbusy_additions_reachable===true&&same(capture.exact_unexplained_without_preservation_root,[FAILED_BUSY_SHA])&&capture.release_authorized===false
    && independent.schema==='reviewed-v29-forward-sixth-prechange-independent-readback-v1'&&independent.status==='GO_ACTUAL_HISTORY_ONLY_NO_PUBLICATION_ADMISSION'&&independent.reviewed_by==='/root/v29_local_readback'
    && Date.parse(independent.reviewed_at)>=Date.parse(capture.observed_end_at)&&Date.parse(independent.reviewed_at)<=Date.now()
    && independent.actual_prechange_readback_sha256===e.actual_prechange_readback&&independent.actual_failed_production_readback_sha256===e.failed_production_readback
    && independent.actual_object_ids_sha256===e.actual_object_ids&&independent.actual_object_layout_sha256===e.actual_object_layout
    && independent.prior_stage_capture_sha256===PRIOR_STAGE_CAPTURE_SHA256
    && independent.all_added_oids_verified===true&&independent.all_baseline_rows_unchanged===true&&independent.all_raw_physical_bytes_and_exact_node_metadata_verified===true
    && independent.all_failed_evidence_bytes_verified===true&&independent.all_nonbusy_additions_reachable===true&&independent.failed_busy_sha===FAILED_BUSY_SHA
    &&independent.no_publication_claim===true&&independent.release_authorized===false)
  const artifact=json(e.actual_archive_mode_audit),physicalReview=json(e.independent_physical)
  const quillSource=artifact.original_explicit_copy_sources.filter(row=>row.path==='canonical/node_modules/quill/dist/quill.snow.css')
  need(fifth.actualCaptureSha256===PRIOR_STAGE_CAPTURE_SHA256
    && independent.actual_primary_physical_review_sha256===e.independent_physical
    && independent.actual_filtered_archive_and_original_source_modes_sha256===e.actual_archive_mode_audit
    && independent.actual_supervisor_argv_sha256===e.actual_supervisor_argv&&independent.actual_supervisor_output_sha256===e.actual_supervisor_output&&independent.actual_supervisor_source_sha256===e.actual_supervisor_source
    && artifact.source_sha===PREDECESSOR_SHA&&artifact.archive_manifest_sha256===e.failed_archive_manifest&&artifact.archive_original_exit_code===1
    && artifact.status==='ACTUAL_FILTERED_ARCHIVE_AND_ORIGINAL_SOURCE_ONLY_NOT_FULL_DELETED_CANDIDATE'&&artifact.archive_reference_eligible===true
    && artifact.archive_all_manifest_raw_sha_verified===true&&artifact.archive_excludes_root_quill_css_and_ssr_runtime===true&&artifact.archive_filtered_client_file_count===474
    && artifact.actual_guard_failure==='client/quill.snow.css mode 600'&&!artifact.release_authorized
    && quillSource.length===1&&quillSource[0].mode===0o600&&quillSource[0].source_in_frozen_dependency_root===true
    && physicalReview.release_authorized===false
    && independent.actual_archive_not_complete_deployable_ssr_candidate===true&&independent.actual_failed_archive_reference_eligible===true
    && independent.actual_budget_report_sha256===e.failed_archive_budget_report&&independent.actual_stable_numeric_prepublication_sha256===e.stable_numeric_prepublication)
  read(e.actual_supervisor_argv);read(e.actual_supervisor_output);read(e.actual_supervisor_source)
  need(json(e.native_terminal).candidate===PREDECESSOR_SHA&&same(failure.remote_idle_refs,{'refs/heads/main':PREDECESSOR_SHA,'refs/release/owner':OWNER_SHA}))
  const marker=read(e.actual_public_marker).toString('utf8');need(marker.trim().endsWith('200')&&JSON.parse(marker.slice(0,marker.lastIndexOf('\n200'))).sha===PUBLIC_SHA)
  need(read(e.actual_remote_idle).toString('utf8')===PREDECESSOR_SHA+'\trefs/heads/main\n'+OWNER_SHA+'\trefs/release/owner\n')
  const ids=json(e.actual_object_ids),layout=json(e.actual_object_layout),previousIds=json(previous.actual_object_ids_sha256),previousLayout=json(previous.actual_object_layout_sha256)
  const added=validateSixthAdditions(previousIds,previousLayout.rows,ids,layout.rows)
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
module.exports={EVIDENCE_SHA256,validateSixthAdditions,verifyActualForwardSixthPredecessor,assertVerifiedForwardSixthPredecessor}
