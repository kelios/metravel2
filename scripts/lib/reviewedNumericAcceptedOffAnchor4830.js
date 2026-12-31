'use strict'
// Source-only proposal. Exact historical acceptance of the first ordinary
// OFF release. Never authorizes a current deploy, enables ON, renews an owner
// window, or treats a failed/unpublished parent as accepted.
const path = require('node:path')
const fs = require('node:fs')
const { createHash } = require('node:crypto')
const { execFileSync } = require('node:child_process')
const { readRawEvidence } = require('./reviewedNumericV29RuntimeBinding')
const publication = require('./granularNumericPublicationProof')
const ANCHOR_SHA = '4830e7e240e4f717c4659c3f2fe68bfff6221867'
const ANCHOR_TREE = '9b435cb3b0501171d74766d2c4c89219b6787a7d'
const BASE_SHA = '04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1'
const PRIOR_SHA = '5bdaef4b1d4a2545ac3f64b5d30309b87664978d'
const PRIOR_TREE = 'edea1006d712e748a3d540168e3e1f289511cab2'
const SIXTH_FORWARD_PARENT_SHA = 'ba02692e8d73b5b6591da33cba06bb58845979a8'
const FIFTH_FORWARD_PARENT_SHA = '021f7adbd1915ad25ee76d3f92ab629258081cdb'
const FOURTH_FORWARD_PARENT_SHA = '176842cde5d4c2b155d5e397784b77a7b4a8d3d6'
const THIRD_FORWARD_PARENT_SHA = '1fed147c347b23a3a049fc2cab7b25271ee42e80'
const SECOND_FORWARD_PARENT_SHA = 'aeabb62fb9762d4a8e19320dafbeb3f0da1e953f'
const FIRST_FORWARD_PARENT_SHA = '8291247a5908cd55c71e8fa850a87eb4d61ab4f2'
const V29_SHA = '2cc5b84b987c8bb096632f760e71d3ac347fb1f4'
const C67_SHA = '5e7fcb263c461075d479f4512ea3ac73ec6cae9e'
const HISTORY_SHAS = Object.freeze([SIXTH_FORWARD_PARENT_SHA,FIFTH_FORWARD_PARENT_SHA,FOURTH_FORWARD_PARENT_SHA,
  THIRD_FORWARD_PARENT_SHA,SECOND_FORWARD_PARENT_SHA,FIRST_FORWARD_PARENT_SHA,V29_SHA,C67_SHA])
const ANCHOR_EVIDENCE_SHA256 = 'e660e27cf6549a5cdb4f881f12bc25b2522f1f676355d3a60966b969cd8e0408'
const PREVIOUS_REFERENCE_SHA256 = '7d044735034360eacc0f9839a2f58354155c8b55ac14caaa006500042deb9373'
const ORIGINAL_TRANSITION_SHA256 = '52f3e0dbf9ecf228e98d964191889691d95426fad20bd61df40b10495c4d7c6a'
const ORIGINAL_POLICY_TREE_SHA256 = 'cd68e16cb80f2d7647a0608bb08c7ce81f33d95dbe64593e053f2eec17a93035'
const NATIVE_TERMINAL_SHA256 = '4a6bc9a66ac84a2145711771a59a318892769c65bf6cb0ba019426859bb1ec0b'
const NATIVE_LOG_SHA256 = '30dbaffa9254714244ddbd9e4d11d3f063304885c4f884615d5087f2766896c8'
const OFF_SCHEMA = 'reviewed-stable-numeric-lineage-off-only-v3'
const MARKER_SHA256 = '28bca1fdd404d8e91f400dc6c2f8219e6de8506d8a0b0d08a29e268dcdd9a016'
const PUBLISHED_LOG = 'prod-4830e7e24-20261231T223131Z.log'
const row = Object.freeze({
  source_sha: ANCHOR_SHA,
  build_run_id: '6a85d29eb39912c26330e6c93ee7d237',
  manifest_sha256: '1de06347b6db565360aca68d32ae659fd96dac7d7e5c4add38687eb5b063ec55',
  report_sha256: '40631d5d5f28c6760b2cce8b93475d03120b4203bc30e6ffa6f0f57f31278ccd',
  archive: `${ANCHOR_SHA}-20261231T225026893Z-60557`,
  graph_sha256: '32e8c5921e4fd8c898450c459e8878a424a6ff40a7861512ead8af42fb64ba88', graph_bytes: 3729958,
  numeric_id_sha256: 'ff98660f03a6eed00d992c3be6cc7f917ff2669784582d8ba014e6ac15bfb27d', numeric_id_bytes: 785605,
  prepublication_sha256: 'd26c49e82ff076b99adbe118e5b3490b96847aa71876a6c584cb56faf2b29796',
  budget_sha256: '6d13edbb1be37b38e5ca08d07daf6315502921dc010b026dce8551e2df3e1ed1',
  emission_sha256: 'c416b2c85ba0cc0ed32ba3b1bedc5633665176de92a0eb0d476b538afcdb59c7',
})
const verified = new WeakMap()
const hash = b => createHash('sha256').update(b).digest('hex')
const stable = x => Array.isArray(x) ? x.map(stable) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map(k => [k,stable(x[k])])) : x
const same = (a,b) => JSON.stringify(stable(a)) === JSON.stringify(stable(b))
const need = v => { if (!v) throw new Error('Unverified actual historical OFF acceptance 4830') }
const hex = (x,n=64) => typeof x === 'string' && x.length === n && /^[a-f0-9]+$/.test(x)
const json = b => JSON.parse(b.toString('utf8'))
const git = (root,args) => execFileSync('git',args,{cwd:root,stdio:['ignore','pipe','pipe'],maxBuffer:32*1024*1024})
const show = (root,sha,file) => git(root,['show',`${sha}:${file}`])
const date = x => { const t=Date.parse(x);need(Number.isFinite(t));return t }
const exact = (x,keys) => x && typeof x === 'object' && !Array.isArray(x) && same(Object.keys(x).sort(),[...keys].sort())
function verifyAcceptedOffAnchor4830({root,canonicalRoot,history,previousSha,currentSha,currentBinding,descriptor}) {
  need(currentSha===ANCHOR_SHA && previousSha===BASE_SHA && same(history,HISTORY_SHAS))
  need(currentBinding && currentBinding.bound===true && Buffer.isBuffer(currentBinding.referenceBytes) && hash(currentBinding.referenceBytes)===PREVIOUS_REFERENCE_SHA256)
  const old=json(currentBinding.referenceBytes), oldOn=old.variants['assistant-on']
  need(old.schema==='reviewed-stable-numeric-lineage-v2' && old.release_sha===BASE_SHA && oldOn.source_sha===BASE_SHA)
  need(same(descriptor,{schema:OFF_SCHEMA,task:5353,release_sha:ANCHOR_SHA,previous_reference_sha256:PREVIOUS_REFERENCE_SHA256,
    published_marker_sha256:MARKER_SHA256,published_log_name:PUBLISHED_LOG,assistant_off:row,
    dormant_historical_on:{historical_reference_sha256:PREVIOUS_REFERENCE_SHA256,source_sha:oldOn.source_sha,build_run_id:oldOn.build_run_id,manifest_sha256:oldOn.manifest_sha256},
    accepted_anchor_evidence_sha256:ANCHOR_EVIDENCE_SHA256}))
  // Read original source bytes by their committed historical identities only.
  // No current HEAD substitution or historical clock/socket fabrication.
  need(git(root,['rev-parse',`${ANCHOR_SHA}^{tree}`]).toString().trim()===ANCHOR_TREE)
  need(git(root,['rev-parse',`${PRIOR_SHA}^{tree}`]).toString().trim()===PRIOR_TREE)
  for (const [i,sha] of [ANCHOR_SHA,...HISTORY_SHAS].entries()) need(git(root,['rev-parse',`${sha}^`]).toString().trim()===[...HISTORY_SHAS,BASE_SHA][i])
  need(git(root,['rev-parse',`${PRIOR_SHA}^`]).toString().trim()===HISTORY_SHAS[0])
  need(show(root,ANCHOR_SHA,'config/granular-numeric-reference.json').equals(currentBinding.referenceBytes))
  const policy=json(show(root,ANCHOR_SHA,'config/granular-numeric-policy.json'))
  need(policy.release_tree_sha256===ORIGINAL_POLICY_TREE_SHA256 && policy.reference_sha256===PREVIOUS_REFERENCE_SHA256)
  const mode=json(show(root,ANCHOR_SHA,'config/assistant-release-mode.json'))
  need(same(mode,{schema:'reviewed-assistant-release-mode-v1',task:5353,mode:'disabled',reference_sha256:PREVIOUS_REFERENCE_SHA256}))
  const transitionRaw=show(root,ANCHOR_SHA,'config/reviewed-numeric-dependency-transition.json');need(hash(transitionRaw)===ORIGINAL_TRANSITION_SHA256)
  const tr=json(transitionRaw);need(tr.proof_base_sha===PRIOR_SHA && tr.proof_base_tree===PRIOR_TREE && same(tr.history,HISTORY_SHAS) && tr.base_sha===BASE_SHA)
  const dir=path.join(canonicalRoot,'.codex-temp/deploy/dependency-transitions')
  const read=(sha,limit=128*1024*1024)=>{need(hex(sha));return readRawEvidence(dir,sha,limit)}
  const evidence=json(read(ANCHOR_EVIDENCE_SHA256,16*1024))
  need(evidence.schema==='actual-first-accepted-off-anchor-evidence-v1' && evidence.status==='ACTUAL_OFF_PUBLICATION_HISTORY_ONLY_NO_NEW_RELEASE_ADMISSION'
    && evidence.source_sha===ANCHOR_SHA && evidence.source_tree===ANCHOR_TREE && evidence.mode==='OFF' && evidence.archive===row.archive
    && evidence.actual_run_id===row.build_run_id && evidence.actual_original_publication_proof_verified===true && evidence.actual_marker_equals_archive===true
    && evidence.previous_reference_sha256===PREVIOUS_REFERENCE_SHA256 && evidence.dormant_historical_on_only===true && evidence.new_release_authorized===false)
  need(exact(evidence.files,['archive_manifest','archive_report','archive_graph','archive_numeric_ledger','archive_eager_provenance','archive_prepublication','archive_budget','archive_emission','actual_public_marker','actual_public_health','actual_independent_live','ordinary_supervisor_terminal','ordinary_supervisor_log','ordinary_canonical_wrapper_log','ordinary_ci_capture','ordinary_native_independent','actual_external_source_review','actual_combined_review','previous_reference','actual_postdeploy_be']))
  const raw={};for(const [k,p] of Object.entries(evidence.files)){need(exact(p,['sha256','bytes'])&&Number.isSafeInteger(p.bytes)&&p.bytes>0&&p.bytes<=16*1024*1024);raw[k]=read(p.sha256,p.bytes);need(raw[k].length===p.bytes)}
  need(raw.previous_reference.equals(currentBinding.referenceBytes))
  for(const [k,d] of Object.entries({archive_manifest:row.manifest_sha256,archive_report:row.report_sha256,archive_graph:row.graph_sha256,archive_numeric_ledger:row.numeric_id_sha256,archive_prepublication:row.prepublication_sha256,archive_budget:row.budget_sha256,archive_emission:row.emission_sha256,actual_public_marker:MARKER_SHA256}))need(evidence.files[k].sha256===d)
  const manifest=json(raw.archive_manifest), report=json(raw.archive_report), marker=json(raw.actual_public_marker)
  need(manifest.reference_eligible===true&&manifest.original_exit_code===0&&manifest.context.flags.EXPO_PUBLIC_AI_ASSISTANT==='<unset>'&&manifest.context.source_dirty===false&&manifest.context.layout.canonical===true)
  need(marker.sha===ANCHOR_SHA&&marker.dirty===false&&marker.deploy===true&&marker.ok===true)
  const markerFile=path.join(canonicalRoot,'.codex-temp/deploy/bundle-artifacts',row.archive,'client/.build-source.json'); const markerStat=fs.lstatSync(markerFile)
  need(markerStat.isFile()&&markerStat.size===raw.actual_public_marker.length&&fs.realpathSync(markerFile)===markerFile)
  const archivedMarker=fs.readFileSync(markerFile);need(hash(archivedMarker)===MARKER_SHA256&&archivedMarker.equals(raw.actual_public_marker))
  const proof=publication.verifyAcceptedPublication({canonicalRoot,manifest,context:manifest.context,descriptor,row,report,archivedMarker,observedMarker:raw.actual_public_marker,requiresMachineProof:true})
  // Full artifact caller MUST still check archive graph/ledger/budget and all
  // client bytes using the separately sealed observed marker below.
  need(proof.publicationId===evidence.actual_publication_id && proof.variant==='assistant-off')
  const combined=json(raw.actual_combined_review), external=json(raw.actual_external_source_review), live=json(raw.actual_independent_live), native=json(raw.ordinary_native_independent), ci=json(raw.ordinary_ci_capture), term=json(raw.ordinary_supervisor_terminal), be=json(raw.actual_postdeploy_be)
  need(tr.evidence.independent_review===evidence.files.actual_combined_review.sha256 && combined.source_sha===PRIOR_SHA && combined.source_tree===PRIOR_TREE && combined.status==='PASS_ACTUAL_OBSERVATION_ONLY' && combined.no_publication_claim===true)
  need(external.prior_review_sha256===tr.evidence.independent_review && external.reviewed_by===combined.reviewed_by && external.final_sha===ANCHOR_SHA && external.final_tree===ANCHOR_TREE && external.prior_sha===PRIOR_SHA && external.prior_tree===PRIOR_TREE && external.final_transition_sha256===ORIGINAL_TRANSITION_SHA256 && external.final_policy_tree_sha256===ORIGINAL_POLICY_TREE_SHA256 && external.status==='PASS_ACTUAL_FINAL_SOURCE_OBSERVATION_ONLY' && external.no_publication_claim===true)
  const originalOwner=json(read(tr.evidence.fresh_owner)),window=originalOwner.fresh_window
  need(originalOwner.source_sha===PRIOR_SHA&&originalOwner.source_tree===PRIOR_TREE&&originalOwner.remote_main===HISTORY_SHAS[0]&&originalOwner.remote_busy_absent===true&&originalOwner.local_busy_absent===true)
  // Historical times only, in their original ordering; never Date.now().
  const times=[window.observed_start_at,window.observed_end_at,combined.reviewed_at,external.observed_at,native.reviewed_at,term.actual_started_at,term.actual_finished_at,live.observed_at,be.reviewed_at].map(date)
  need(times.every((t,i)=>!i||t>=times[i-1])&&date(window.reviewed_at)===times[2]&&times[4]<date(window.expires_at)&&date(window.expires_at)-times[2]===3600000)
  for(const [key,d] of Object.entries(tr.evidence)){const original=read(d);need(original.length>0&&hex(d));if(key==='registry_before'||key==='registry_after'){const reg=json(original);need(reg.current_sha===BASE_SHA&&reg.release_records.length===10&&reg.absence_checked_before_after_stable_metadata===true);const absent=reg.release_records.slice(2);need(same(absent.map(x=>x.sha),[...HISTORY_SHAS].reverse()));for(const x of absent)need(x.receipt_exists===false&&x.receipt_lexists===false&&x.release_exists===false&&x.release_lexists===false)}}
  const nativeTerminal=json(read(NATIVE_TERMINAL_SHA256));read(NATIVE_LOG_SHA256)
  need(native.status==='GO_ACTUAL_SUCCESSFUL_NATIVE_FORWARD_SIXTH_CHILD_EXACT_READBACK'&&native.source===ANCHOR_SHA&&native.tree===ANCHOR_TREE&&native.native_push_succeeded===true&&native.actual_guard_count===27&&native.actual_native_terminal_sha256===NATIVE_TERMINAL_SHA256&&native.actual_native_log_sha256===NATIVE_LOG_SHA256)
  need(nativeTerminal.status==='PASS_ACTUAL_NON_FORCE_PUSH_AND_MANDATORY_RECEIPT'&&nativeTerminal.candidate===ANCHOR_SHA&&nativeTerminal.tree===ANCHOR_TREE&&nativeTerminal.actual_final_external_receipt_sha256===evidence.files.actual_external_source_review.sha256&&nativeTerminal.fresh_owner_sha256===tr.evidence.fresh_owner&&nativeTerminal.receipt.sha===ANCHOR_SHA&&nativeTerminal.receipt.tree===ANCHOR_TREE&&nativeTerminal.receipt.execution.suites===84&&nativeTerminal.receipt.execution.passed===1391&&nativeTerminal.receipt.execution.pending===0&&nativeTerminal.receipt.execution.todo===0)
  need(ci.status==='completed'&&ci.conclusion==='success'&&ci.headSha===ANCHOR_SHA&&ci.jobs.length===11&&same(ci.jobs.filter(x=>x.conclusion==='success').map(x=>x.name).sort(),['agent-tooling','commit-identities','dependency-audit','lint','quality-summary','runtime-config-diagnostics','smoke-critical'])&&same(ci.jobs.filter(x=>x.conclusion==='skipped').map(x=>x.name).sort(),['app-targeted-tests','e2e-selective','schema-contract-checks','validator-contract-checks']))
  need(term.source_sha===ANCHOR_SHA&&term.source_tree===ANCHOR_TREE&&term.mode==='OFF'&&term.ordinary_deploy_exit_code===0&&term.error===null&&term.actual_log_sha256===evidence.files.ordinary_supervisor_log.sha256)
  need(live.status==='GO_ACTUAL_PRODUCTION_LIVE_EXACT'&&live.source_sha===ANCHOR_SHA&&live.source_tree===ANCHOR_TREE&&live.mode==='OFF'&&live.actual_terminal_sha256===evidence.files.ordinary_supervisor_terminal.sha256&&live.actual_public_marker_sha256===MARKER_SHA256&&live.actual_archive_manifest_sha256===row.manifest_sha256&&live.publication_claim===true&&live.public_health_http===200&&live.actual_remote_busy_absent===true)
  need(be.status==='GO_ACTUAL_POSTDEPLOY_BACKEND_UNCHANGED'&&be.actual_frontend_live===ANCHOR_SHA&&be.read_only===true)
  const facts=Object.freeze({sourceSha:ANCHOR_SHA,sourceTree:ANCHOR_TREE,previousSha:BASE_SHA,historyOnly:true})
  verified.set(facts,Buffer.from(raw.actual_public_marker));return facts
}
function observedMarkerForAcceptedAnchor(facts) {need(verified.has(facts));return Buffer.from(verified.get(facts))}
module.exports={ANCHOR_SHA,ANCHOR_TREE,BASE_SHA,OFF_SCHEMA,verifyAcceptedOffAnchor4830,observedMarkerForAcceptedAnchor}
