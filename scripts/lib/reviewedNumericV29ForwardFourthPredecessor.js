'use strict'
// Exact fourth pushed-but-unpublished predecessor history. Fresh eight-row
// registry, actual current owner and full live native closure remain mandatory.
const fs=require('node:fs'),path=require('node:path')
const { createHash }=require('node:crypto'),{ inflateSync }=require('node:zlib'),{ execFileSync }=require('node:child_process')
const PREDECESSOR_SHA='176842cde5d4c2b155d5e397784b77a7b4a8d3d6'
const PREDECESSOR_TREE='331c4b4aaea491910d322eeace0a349f7c6c9a2e'
const FIRST_PARENT_SHA='1fed147c347b23a3a049fc2cab7b25271ee42e80'
const PRIOR_SHA='898862ec05e40ec878939948e3066a387689a8c2'
const PRIOR_TREE='968f39b493836057bf1cfb7480cb4e295a3dc479'
const FAILED_BUSY_SHA='b95880b2cfa28f11c6b9b78e0549a99746aa741d'
const EMPTY_TREE_SHA='4b825dc642cb6eb9a060e54bf8d69288fbee4904'
const OWNER_SHA='01b48819cd64d085cdc224e3904e8f98e5402c29'
const PUBLIC_SHA='04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1'
const EVIDENCE_SHA256='841f09dcf59854afdd8c0189947e63afe3587c9bd025c0ce8880d8ac48874dad'
const HISTORY_REVIEW_SHA256='dc0c6f074aa6932f7a391b4ef712b02992fa06b2e1602dbbb6819070a0dcad3e'
const BASELINE_SHA256='c5559597fa23b32e9addb1e9396a19a6efa3cd08fabe48be9f264ba6347d5ea6'
const PRIOR_STAGE_CAPTURE_SHA256='cdbd26fe64f6f3c74ed22295450ec0e9e7fae9d4d271c6042092011ab8a941ee'
const PRIOR_STAGE_HISTORY_SHA256='2cfbe03f74b5a858dad949557e120b65e5402cd643286d5cfcb19c9e01877acf'
const earlierPriorSha='fbf81bbef2728375ffa5ef9ae8730727722498a3'
const earlierFinalSha='5dc35f5f5815786ec5bb545805abf9dcc7e45266'
const renewalPriorSha='6d0e8078a560f41da058c3aa56c118c5a7df7a07'
const nodeExactPriorSha='68280513d09af1db6fb2c116566fabd7a1d3320b'
const nodeExactFinalSha='62e5c3efcb3c1637e9207057b00ac3c52ff456ab'
const RUN=53022247488
const SELECTION_SHA256='dde405a6dfa162054e1b17728045b581bd8ca0fe7b2bf67896b84c674b1c48ac'
const SCOPE_SHA256='a06c62896ded7f180954d4f941c658f47143634a2475ab9365831d20e92bca25'
const need=b=>{if(!b)throw new Error('Unverified fourth V29 predecessor history')}
const H=b=>createHash('sha256').update(b).digest('hex')
const stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x
const same=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b))
const objectPath=x=>x.slice(0,2)+'/'+x.slice(2)
const hex=(x,n=64)=>typeof x==='string'&&x.length===n&&/^[a-f0-9]+$/.test(x)
const metadata=s=>({dev:s.dev,ino:s.ino,uid:s.uid,gid:s.gid,mode:s.mode,links:s.nlink,size:s.size,mtime_ms:s.mtimeMs,ctime_ms:s.ctimeMs})
const verified=new WeakSet()
function assertVerifiedForwardFourthPredecessor(x){need(verified.has(x));return x}
function validateFourthAdditions(previousIds,previousRows,ids,rows) {
  need(previousIds.length===148789&&previousRows.length===626&&ids.length===148825&&rows.length===662
    && ids.every(x=>hex(x,40))&&new Set(ids).size===ids.length&&same(ids,[...ids].sort()))
  const old=new Set(previousIds), current=new Set(ids), extras=ids.filter(x=>!old.has(x)), by=new Map(rows.map(r=>[r.path,r]))
  need(previousIds.every(x=>current.has(x))&&extras.length===36&&extras.includes(FAILED_BUSY_SHA)&&by.size===662
    && previousRows.every(row=>same(row,by.get(row.path)))
    && same([...by.keys()].sort(),[...previousRows.map(r=>r.path),...extras.map(objectPath)].sort()))
  return extras
}
function verifyActualForwardFourthPredecessor({root,canonicalRoot,evidenceDir,evidenceSha,nativeContext,thirdPredecessor}) {
  const third=require('./reviewedNumericV29ForwardThirdPredecessor').assertVerifiedForwardThirdPredecessor(thirdPredecessor)
  const native=require('./reviewedNumericV29NativeContext'), context=native.assertVerifiedContext(nativeContext)
  need(evidenceSha===EVIDENCE_SHA256&&third.predecessorSha===FIRST_PARENT_SHA&&third.baselineSha256===BASELINE_SHA256&&third.noPublicationClaim===true
    && context.canonicalRoot===canonicalRoot&&context.commonGitDir===path.join(canonicalRoot,'.git')&&[context.ownerRoot,context.canonicalRoot,context.deployRoot].includes(root)
    && evidenceDir===path.join(canonicalRoot,'.codex-temp/deploy/dependency-transitions'))
  const runtime=require('./reviewedNumericV29RuntimeBinding'),read=d=>runtime.readRawEvidence(evidenceDir,d,64*1024*1024),json=d=>runtime.verifySealedJson(read(d),d,64*1024*1024)
  const m=json(evidenceSha),e=m.evidence
  need(m.schema==='reviewed-v29-forward-fourth-predecessor-publication-failure-v1'&&m.status==='ACTUAL_FOURTH_PREDECESSOR_HISTORY_ONLY_NO_PUBLICATION_CLAIM'
    && m.predecessor_sha===PREDECESSOR_SHA&&m.predecessor_tree===PREDECESSOR_TREE&&m.historical_parent_sha===FIRST_PARENT_SHA&&m.preserved_prior_sha===PRIOR_SHA&&m.preserved_prior_tree===PRIOR_TREE
    && m.last_published_sha===PUBLIC_SHA&&m.actual_failed_busy_sha===FAILED_BUSY_SHA&&m.actual_native_suites===68&&m.actual_native_tests===1142&&m.actual_hosted_run===RUN
    && m.third_predecessor_evidence_sha256===third.historicalEvidenceSha256&&m.prior_stage_capture_sha256===PRIOR_STAGE_CAPTURE_SHA256
    && m.fresh_eight_row_registry_still_required===true&&m.no_release_claim===true&&m.release_authorized===false&&e.independent_history===HISTORY_REVIEW_SHA256)
  const n=json(e.native_terminal),i=json(e.native_independent),r=n.receipt,ex=r.execution
  need(n.status==='PASS_ACTUAL_NON_FORCE_PUSH_AND_MANDATORY_RECEIPT'&&n.candidate===PREDECESSOR_SHA&&n.tree===PREDECESSOR_TREE
    && n.production_authorized===false&&n.worker_count===1&&n.error===null&&same(n.remote_after,{'refs/heads/main':PREDECESSOR_SHA,'refs/release/owner':OWNER_SHA})
    && n.results['ordinary-native-push'].exit_code===0&&n.results['ordinary-native-push'].sha256===H(read(e.native_log))
    && r.sha===PREDECESSOR_SHA&&r.tree===PREDECESSOR_TREE&&same(r.bases,[FIRST_PARENT_SHA])&&same(r.advertised,[FIRST_PARENT_SHA])
    && r.mode==='related'&&r.scopeDigest===SCOPE_SHA256&&r.selected===68&&r.selectedDigest===SELECTION_SHA256
    && ex.suites===68&&ex.passed===1142&&ex.pending===0&&ex.todo===0&&same(ex.nonExecutedAssertions,[])&&ex.actualDigest===SELECTION_SHA256
    && ex.partitions.length===1&&ex.partitions[0].suites===68&&ex.partitions[0].passed===1142&&ex.partitions[0].actualDigest===SELECTION_SHA256
    && i.status==='GO_ACTUAL_SUCCESSFUL_NATIVE_FORWARD_THIRD_CHILD_EXACT_READBACK'&&i.source===PREDECESSOR_SHA&&i.tree===PREDECESSOR_TREE
    && i.actual_native_terminal_sha256===e.native_terminal&&i.actual_native_log_sha256===e.native_log&&same(i.actual_native_receipt,r)
    && i.actual_guard_count===27&&i.actual_runtime_metadata_delta_count===0&&i.native_push_succeeded===true&&i.production_authorized===false&&i.release_authorized===false)
  const list=json(e.ci_list),initial=json(e.ci_initial_list),ci=json(e.ci_run),row=list[0]
  const good=['agent-tooling','commit-identities','dependency-audit','lint','quality-summary','runtime-config-diagnostics','smoke-critical'],skip=['app-targeted-tests','e2e-selective','schema-contract-checks','validator-contract-checks']
  need(list.length===1&&row.databaseId===RUN&&row.headSha===PREDECESSOR_SHA&&row.workflowName==='CI Smoke'&&row.event==='push'&&row.status==='completed'&&row.conclusion==='success'
    && initial.length===1&&initial[0].databaseId===RUN&&initial[0].headSha===PREDECESSOR_SHA&&initial[0].status==='in_progress'
    && ['headSha','workflowName','event','status','conclusion'].every(k=>ci[k]===row[k])&&ci.jobs.length===11&&new Set(ci.jobs.map(j=>j.name)).size===11
    && ci.jobs.every(j=>j.status==='completed'&&(good.includes(j.name)&&j.conclusion==='success'||skip.includes(j.name)&&j.conclusion==='skipped')))
  const failure=json(e.failed_production_readback),archive=json(e.failed_archive_manifest),log=read(e.failed_deploy_log).toString('utf8')
  need(failure.source_sha===PREDECESSOR_SHA&&failure.source_tree===PREDECESSOR_TREE&&failure.source_parent===FIRST_PARENT_SHA&&failure.actual_failed_busy_sha===FAILED_BUSY_SHA
    && failure.actual_failed_busy_parentless===true&&failure.public_live_sha===PUBLIC_SHA&&failure.public_head_http_status===200&&failure.public_release_accepted===false&&failure.release_authorized===false
    && failure.actual_failure_stage==='OPTIONAL_WRAPPER_STABLE_REFERENCE_PREFLIGHT_300000_TIMEOUT_BEFORE_METRO'&&failure.stable_numeric_lineage_verified_prebuild===true
    && failure.actual_export_seconds===301&&failure.actual_production_seconds===412&&failure.actual_failed_production_log_sha256===e.failed_deploy_log&&failure.actual_failed_archive_manifest_sha256===e.failed_archive_manifest
    && archive.source_sha===PREDECESSOR_SHA&&archive.original_exit_code===1&&archive.reference_eligible===false&&archive.report_sha256===null
    && log.includes('[granular-chunks] reviewed release stable numeric ID lineage verified')&&log.includes('Required stable numeric lineage preflight failed before Metro')
    && log.includes('экспорт Metro: 301 с')&&log.includes('Выкат целиком: 412 с, код выхода 1')&&log.includes('release-queue: прод свободен'))
  const capture=json(e.actual_prechange_readback),independent=json(HISTORY_REVIEW_SHA256),previous=json(PRIOR_STAGE_CAPTURE_SHA256)
  need(capture.source_sha===PREDECESSOR_SHA&&capture.source_tree===PREDECESSOR_TREE&&capture.parent_sha===FIRST_PARENT_SHA&&capture.prior_sha===PRIOR_SHA
    && capture.prior_stage_capture_sha256===PRIOR_STAGE_CAPTURE_SHA256&&capture.actual_object_ids_sha256===e.actual_object_ids&&capture.actual_object_layout_sha256===e.actual_object_layout
    && capture.all_baseline_rows_unchanged===true&&capture.all_nonbusy_additions_reachable===true&&same(capture.exact_unexplained_without_preservation_root,[FAILED_BUSY_SHA])&&capture.release_authorized===false
    && independent.schema==='reviewed-v29-forward-fourth-prechange-independent-readback-v1'&&independent.status==='GO_ACTUAL_HISTORY_ONLY_NO_PUBLICATION_ADMISSION'&&independent.reviewed_by==='/root/v29_local_readback'
    && Date.parse(independent.reviewed_at)>=Date.parse(capture.observed_end_at)&&Date.parse(independent.reviewed_at)<=Date.now()
    && independent.actual_prechange_readback_sha256===e.actual_prechange_readback&&independent.actual_failed_production_readback_sha256===e.failed_production_readback
    && independent.actual_primary_physical_review_sha256===e.independent_physical&&independent.actual_object_ids_sha256===e.actual_object_ids&&independent.actual_object_layout_sha256===e.actual_object_layout
    && independent.prior_stage_capture_sha256===PRIOR_STAGE_CAPTURE_SHA256&&independent.prior_hold_independent_sha256===PRIOR_STAGE_HISTORY_SHA256
    && independent.all_added_oids_verified===true&&independent.all_baseline_rows_unchanged===true&&independent.all_raw_physical_bytes_and_exact_node_metadata_verified===true
    && independent.all_failed_evidence_bytes_verified===true&&independent.all_nonbusy_additions_reachable===true&&independent.failed_busy_sha===FAILED_BUSY_SHA
    && independent.diagnostic_timeout_inferred_not_directly_reported===true&&independent.no_publication_claim===true&&independent.release_authorized===false)
  const ids=json(e.actual_object_ids),layout=json(e.actual_object_layout),previousIds=json(previous.actual_object_ids_sha256),previousLayout=json(previous.actual_object_layout_sha256)
  const added=validateFourthAdditions(previousIds,previousLayout.rows,ids,layout.rows)
  need(same(added,capture.all_added_ids)&&same(added,independent.all_added_ids))
  const safe=native.protectedEnvironmentFor(context,root)
  const git=(...args)=>execFileSync('/usr/bin/git',args,{cwd:root,env:safe,stdio:['ignore','pipe','pipe'],timeout:120000,maxBuffer:32*1024*1024}).toString().trim()
  const roots=[PREDECESSOR_SHA,PRIOR_SHA,OWNER_SHA,earlierPriorSha,earlierFinalSha,renewalPriorSha,nodeExactPriorSha,nodeExactFinalSha],reach=new Set(git('rev-list','--objects','--no-object-names',...roots).split('\n'))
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
module.exports={EVIDENCE_SHA256,validateFourthAdditions,verifyActualForwardFourthPredecessor,assertVerifiedForwardFourthPredecessor}
