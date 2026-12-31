'use strict'
// Historical evidence ONLY for the second failed production attempt. Current
// registry absence, owner window and complete native object closure are separate.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { inflateSync } = require('node:zlib')
const { execFileSync } = require('node:child_process')
const PREDECESSOR_SHA = 'aeabb62fb9762d4a8e19320dafbeb3f0da1e953f'
const PREDECESSOR_TREE = 'addc1fa5bf3b983abd523fabba061c8bdcad68b1'
const FIRST_PARENT_SHA = '8291247a5908cd55c71e8fa850a87eb4d61ab4f2'
const PRIOR_SHA = 'a35865bbaa14a3a08373978cd812cb9b7be54943'
const PRIOR_TREE = '71fbff2a0c90574d5fa27cb2a79d9e4a41d87774'
const FAILED_BUSY_SHA = '07fe6ea1668dfc8ef89b52f1ae9d5bf17ea82d22'
const EMPTY_TREE_SHA = '4b825dc642cb6eb9a060e54bf8d69288fbee4904'
const OWNER_SHA = '01b48819cd64d085cdc224e3904e8f98e5402c29'
const PUBLIC_SHA = '04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1'
const EVIDENCE_SHA256 = 'f74230f00e11dfae9c2f5bd9b2661f679344bebc4340013548270092513304d1'
const HISTORY_REVIEW_SHA256 = 'cfd2589de7053f685b2133b62b2c35d16fa143d52404f35ce35df7a82e63af46'
const PRIOR_BASELINE_SHA256 = 'f483e399517f2b89c11a164165fa07fc3b2ad60eca9805b080ac4fd3490f81c6'
const NEXT_BASELINE_SHA256 = 'c5559597fa23b32e9addb1e9396a19a6efa3cd08fabe48be9f264ba6347d5ea6'
const RUN = 52991151295
const SELECTION_SHA256 = 'abce7abf30e1b02064fcff4d04e25bd2957d1e1b2d5a080cbcd4cde79027e17d'
const need = b => { if (!b) throw new Error('Unverified second V29 predecessor history') }
const H = b => createHash('sha256').update(b).digest('hex')
const stable = x => Array.isArray(x) ? x.map(stable) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map(k => [k, stable(x[k])])) : x
const same = (a,b) => JSON.stringify(stable(a)) === JSON.stringify(stable(b))
const objectPath = x => x.slice(0,2)+'/'+x.slice(2)
const hex = (x,n=64) => typeof x === 'string' && x.length === n && /^[a-f0-9]+$/.test(x)
const verified = new WeakSet()
function assertVerifiedForwardSecondPredecessor(x) { need(verified.has(x)); return x }
function validateSecondBaselineTransform(prior, next, ids, layout, classification) {
  need(prior.schema === 'reviewed-v29-successor-native-object-baseline-v1' && prior.object_ids.length === 148641 && prior.rows.length === 478
    && Array.isArray(ids) && ids.length === 148674 && ids.every(x=>hex(x,40)) && new Set(ids).size===ids.length
    && same(ids,[...ids].sort()) && Array.isArray(layout.rows) && layout.rows.length===511
    && same(next,{schema:prior.schema,common_git_dir:prior.common_git_dir,object_ids:ids,rows:layout.rows}))
  const existing = new Set(prior.object_ids), observed = new Set(ids)
  need(prior.object_ids.every(x=>observed.has(x)))
  const newIds = ids.filter(x=>!existing.has(x)), byPath = new Map(layout.rows.map(row=>[row.path,row]))
  need(newIds.length===33 && newIds.includes(FAILED_BUSY_SHA) && byPath.size===511 && prior.rows.every(row=>same(row,byPath.get(row.path)))
    && same([...byPath.keys()].sort(),[...prior.rows.map(r=>r.path),...newIds.map(objectPath)].sort())
    && layout.rows.every((row,i)=>hex(row.sha256) && (i===0 || layout.rows[i-1].path<row.path)))
  need(classification.all_478_original_physical_rows_preserved===true && classification.all_33_added_ids_exactly_classified===true
    && Array.isArray(classification.added) && same(classification.added.map(r=>r.object),newIds))
  for (const row of classification.added) {
    need(row.physical_path===objectPath(row.object) && row.actual_row_sha256===byPath.get(row.physical_path)?.sha256
      && Array.isArray(row.reachable_from) && (row.object===FAILED_BUSY_SHA
        ? row.classification==='EXACT_FAILED_PARENTLESS_BUSY' && row.reachable_from.length===0
        : row.classification==='EXACT_REACHABLE_FROM_CURRENT_PRESERVED_SOURCE' && row.reachable_from.length>0
          && row.reachable_from.every(x=>[PREDECESSOR_SHA,PRIOR_SHA,OWNER_SHA].includes(x))))
  }
  return newIds
}
function verifyActualForwardSecondPredecessor({root,canonicalRoot,evidenceDir,evidenceSha,nativeContext,firstPredecessor}) {
  const first=require('./reviewedNumericV29ForwardPredecessor').assertVerifiedForwardPredecessor(firstPredecessor)
  const context=require('./reviewedNumericV29NativeContext').assertVerifiedContext(nativeContext)
  need(evidenceSha===EVIDENCE_SHA256 && first.predecessorSha===FIRST_PARENT_SHA && first.noPublicationClaim===true
    && context.canonicalRoot===canonicalRoot && context.commonGitDir===path.join(canonicalRoot,'.git')
    && [context.ownerRoot,context.canonicalRoot,context.deployRoot].includes(root)
    && evidenceDir===path.join(canonicalRoot,'.codex-temp/deploy/dependency-transitions'))
  const runtime=require('./reviewedNumericV29RuntimeBinding')
  const read=d=>runtime.readRawEvidence(evidenceDir,d,64*1024*1024)
  const json=d=>runtime.verifySealedJson(read(d),d,64*1024*1024)
  const m=json(evidenceSha), e=m.evidence
  need(m.schema==='reviewed-v29-forward-second-predecessor-publication-failure-v1' && m.status==='ACTUAL_SECOND_PREDECESSOR_HISTORY_ONLY_NO_PUBLICATION_CLAIM'
    && m.predecessor_sha===PREDECESSOR_SHA && m.predecessor_tree===PREDECESSOR_TREE && m.historical_parent_sha===FIRST_PARENT_SHA
    && m.preserved_prior_sha===PRIOR_SHA && m.last_published_sha===PUBLIC_SHA && m.actual_failed_busy_sha===FAILED_BUSY_SHA && m.actual_hosted_run===RUN
    && m.actual_native_suites===67 && m.actual_native_tests===1152 && m.first_predecessor_evidence_sha256===first.historicalEvidenceSha256
    && m.fresh_six_row_registry_still_required===true && m.no_release_claim===true && m.release_authorized===false)
  const n=json(e.native_terminal), i=json(e.native_independent), r=n.receipt, ex=r.execution
  need(n.status==='PASS_ACTUAL_NON_FORCE_PUSH_AND_MANDATORY_RECEIPT' && n.candidate===PREDECESSOR_SHA && n.tree===PREDECESSOR_TREE
    && n.production_authorized===false && n.worker_count===1 && n.error===null && same(n.remote_after,{'refs/heads/main':PREDECESSOR_SHA,'refs/release/owner':OWNER_SHA})
    && n.results['ordinary-native-push'].exit_code===0 && n.results['ordinary-native-push'].sha256===H(read(e.native_log))
    && r.sha===PREDECESSOR_SHA && r.tree===PREDECESSOR_TREE && same(r.bases,[FIRST_PARENT_SHA]) && same(r.advertised,[FIRST_PARENT_SHA])
    && r.mode==='related' && r.scopeDigest==='75e12155687b7918fbc12fd8c7a2f20865faa351b9d5dfe8fa5b4ad34bda2a03' && r.selected===67 && r.selectedDigest===SELECTION_SHA256
    && ex.suites===67 && ex.passed===1152 && ex.pending===0 && ex.todo===0 && same(ex.nonExecutedAssertions,[]) && ex.actualDigest===SELECTION_SHA256
    && ex.partitions.length===1 && ex.partitions[0].suites===67 && ex.partitions[0].passed===1152 && ex.partitions[0].actualDigest===SELECTION_SHA256
    && i.status==='GO_ACTUAL_SUCCESSFUL_NATIVE_FORWARD_CHILD_EXACT_READBACK' && i.source===PREDECESSOR_SHA && i.tree===PREDECESSOR_TREE
    && i.actual_native_terminal_sha256===e.native_terminal && i.actual_native_log_sha256===e.native_log && same(i.actual_native_receipt,r)
    && i.actual_guard_count===27 && i.actual_runtime_metadata_delta_count===0 && i.native_push_succeeded===true && i.production_authorized===false && i.release_authorized===false)
  const list=json(e.ci_list), ci=json(e.ci_run), row=list[0]
  const good=['agent-tooling','commit-identities','dependency-audit','lint','quality-summary','runtime-config-diagnostics','smoke-critical'], skip=['app-targeted-tests','e2e-selective','schema-contract-checks','validator-contract-checks']
  need(list.length===1 && row.databaseId===RUN && row.headSha===PREDECESSOR_SHA && row.workflowName==='CI Smoke' && row.event==='push' && row.status==='completed' && row.conclusion==='success'
    && ['databaseId','headSha','workflowName','event','status','conclusion'].every(k=>ci[k]===row[k]) && ci.jobs.length===11 && new Set(ci.jobs.map(j=>j.name)).size===11
    && ci.jobs.every(j=>j.status==='completed' && (good.includes(j.name)&&j.conclusion==='success'||skip.includes(j.name)&&j.conclusion==='skipped')))
  const failure=json(e.failed_production_readback), archive=json(e.failed_archive_manifest), log=read(e.failed_deploy_log).toString('utf8')
  need(failure.source_sha===PREDECESSOR_SHA && failure.source_tree===PREDECESSOR_TREE && failure.source_parent===FIRST_PARENT_SHA && failure.actual_failed_busy_sha===FAILED_BUSY_SHA
    && failure.actual_failed_busy_parentless===true && failure.actual_failed_busy_tree===EMPTY_TREE_SHA && failure.public_live_sha===PUBLIC_SHA && failure.archive_reference_eligible===false
    && failure.public_release_accepted===false && failure.release_authorized===false && failure.actual_failure_stage==='METRO_STABLE_NUMERIC_REFERENCE_UNAVAILABLE'
    && failure.actual_failed_production_log_sha256===e.failed_deploy_log && failure.actual_failed_archive_manifest_sha256===e.failed_archive_manifest
    && failure.empty_tree_exact_bytes_and_metadata_unchanged===true && archive.source_sha===PREDECESSOR_SHA && archive.original_exit_code===1 && archive.reference_eligible===false && archive.report_sha256===null
    && log.includes('Required stable numeric reference unavailable') && log.includes('release-queue: прод свободен') && log.includes('код выхода 1'))
  const capture=json(e.actual_prechange_readback), classification=json(e.classification), independent=json(HISTORY_REVIEW_SHA256)
  need(e.prior_transformed_baseline===PRIOR_BASELINE_SHA256 && e.new_canonical_baseline===NEXT_BASELINE_SHA256
    && capture.source_sha===PREDECESSOR_SHA && capture.source_tree===PREDECESSOR_TREE && capture.parent_sha===FIRST_PARENT_SHA && capture.prior_sha===PRIOR_SHA
    && capture.transformed_baseline_sha256===PRIOR_BASELINE_SHA256 && capture.actual_object_ids_sha256===e.actual_object_ids && capture.actual_object_layout_sha256===e.actual_object_layout
    && capture.all_baseline_rows_unchanged===true && same(capture.exact_unexplained_without_preservation_root,[FAILED_BUSY_SHA])
    && capture.source_changes===false && capture.object_mutations===false && capture.release_authorized===false
    && same(capture.current_remote_idle_before,capture.current_remote_idle_after) && capture.current_remote_idle_before.remote_main===PREDECESSOR_SHA && capture.current_remote_idle_before.busy_absent===true
    && classification.actual_capture_sha256===e.actual_prechange_readback && classification.actual_second_failed_production_readback_sha256===e.failed_production_readback
    && classification.release_authorized===false && classification.no_publication_claim===true
    && independent.status==='GO_EXACT_PRECHANGE_HISTORY_ONLY_NO_PUBLICATION_ADMISSION' && independent.reviewed_by==='/root/v29_local_readback'
    && Date.parse(independent.reviewed_at)>=Date.parse(capture.observed_end_at) && Date.parse(independent.reviewed_at)<=Date.now()
    && independent.actual_capture_sha256===e.actual_prechange_readback && independent.actual_classification_sha256===e.classification
    && independent.actual_object_ids_sha256===e.actual_object_ids && independent.actual_object_layout_sha256===e.actual_object_layout
    && independent.actual_second_failed_production_readback_sha256===e.failed_production_readback && independent.actual_original_rows_exact_capture_and_live_metadata===478
    && independent.actual_added_physical_bytes_verified===33 && independent.actual_reachable_from_preserved_current_sources===32
    && same(independent.exact_unclassified_objects,[]) && independent.exact_failed_busy_sha===FAILED_BUSY_SHA
    && independent.fresh_registry_required===true && independent.no_publication_claim===true && independent.release_authorized===false)
  const prior=json(PRIOR_BASELINE_SHA256), next=json(NEXT_BASELINE_SHA256), ids=json(e.actual_object_ids), layout=json(e.actual_object_layout)
  const added=validateSecondBaselineTransform(prior,next,ids,layout,classification)
  need(same(added,independent.actual_added_object_ids) && read(NEXT_BASELINE_SHA256).equals(Buffer.from(JSON.stringify(stable(next))+'\n')))
  const safe=require('./reviewedNumericV29NativeContext').protectedEnvironmentFor(context,root)
  const git=(...args)=>execFileSync('/usr/bin/git',args,{cwd:root,env:safe,stdio:['ignore','pipe','pipe'],timeout:120000,maxBuffer:32*1024*1024}).toString().trim()
  const roots=[PREDECESSOR_SHA,PRIOR_SHA,OWNER_SHA], reach=new Set(git('rev-list','--objects','--no-object-names',...roots).split('\n'))
  need(added.every(x=>x===FAILED_BUSY_SHA?!reach.has(x):reach.has(x))
    && git('rev-list','--parents','-n1',PREDECESSOR_SHA)===PREDECESSOR_SHA+' '+FIRST_PARENT_SHA
    && git('rev-list','--parents','-n1',PRIOR_SHA)===PRIOR_SHA+' '+FIRST_PARENT_SHA
    && git('rev-parse',PREDECESSOR_SHA+'^{tree}')===PREDECESSOR_TREE
    && git('rev-parse',PRIOR_SHA+'^{tree}')===PRIOR_TREE
    && git('rev-list','--parents','-n1',FAILED_BUSY_SHA)===FAILED_BUSY_SHA
    && git('rev-parse',FAILED_BUSY_SHA+'^{tree}')===EMPTY_TREE_SHA)
  // Re-read exactly the actual failed busy object; full live layout equality
  // for every baseline row is required by verifyNativeObjectClosure.
  const file=path.join(context.commonGitDir,'objects',objectPath(FAILED_BUSY_SHA)), st=fs.lstatSync(file), sealed=read(e.failed_busy_raw)
  need(st.isFile()&&!st.isSymbolicLink()&&st.uid===501&&st.gid===20&&st.nlink===1&&fs.realpathSync(file)===file&&st.size===sealed.length)
  const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK)
  try {
    const before=fs.fstatSync(fd), actual=fs.readFileSync(fd), after=fs.fstatSync(fd), last=fs.lstatSync(file)
    need(actual.equals(sealed)&&before.ino===st.ino&&before.dev===st.dev&&after.ino===before.ino&&last.ino===before.ino
      && after.mtimeMs===before.mtimeMs&&last.mtimeMs===before.mtimeMs&&after.ctimeMs===before.ctimeMs&&last.ctimeMs===before.ctimeMs)
    const raw=inflateSync(actual,{maxOutputLength:1024*1024})
    need(createHash('sha1').update(raw).digest('hex')===FAILED_BUSY_SHA && raw.subarray(raw.indexOf(0)+1).equals(read(e.failed_busy_body)))
  } finally { fs.closeSync(fd) }
  const result=Object.freeze({predecessorSha:PREDECESSOR_SHA,priorBaselineSha256:PRIOR_BASELINE_SHA256,nextBaselineSha256:NEXT_BASELINE_SHA256,
    actualPrechangeObjectIdsSha256:e.actual_object_ids,actualPrechangeObjectLayoutSha256:e.actual_object_layout,classificationSha256:e.classification,
    failedBusy:FAILED_BUSY_SHA,historicalEvidenceSha256:evidenceSha,noPublicationClaim:true})
  verified.add(result)
  return result
}
module.exports={EVIDENCE_SHA256,PRIOR_BASELINE_SHA256,NEXT_BASELINE_SHA256,validateSecondBaselineTransform,verifyActualForwardSecondPredecessor,assertVerifiedForwardSecondPredecessor}
