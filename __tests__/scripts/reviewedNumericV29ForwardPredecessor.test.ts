/** @jest-environment node */
export {}
const r = require('../../scripts/lib/reviewedNumericV29ForwardPredecessor')
const sha = (n: number) => n.toString(16).padStart(64,'0')
// Pure shape fixtures only. A matching shape is never historical admission;
// the public verifier also requires the exact sealed manifest and raw bytes.
const manifest = () => ({schema:'reviewed-v29-forward-predecessor-publication-failure-v1',status:'ACTUAL_PREDECESSOR_HISTORY_ONLY_NO_PUBLICATION_CLAIM',
  prepared_by:'/root/v29_rebind_readiness',prepared_at:'2026-12-31T14:45:00Z',predecessor_sha:r.PREDECESSOR,predecessor_tree:r.PREDECESSOR_TREE,
  historical_parent_sha:r.HISTORICAL_PARENT,last_published_sha:r.LAST_PUBLISHED,actual_failed_busy_sha:r.FAILED_BUSY,
  actual_native_suites:3193,actual_native_tests:38479,actual_hosted_run:52982150774,actual_failed_before_build:true,fresh_five_row_registry_still_required:true,
  evidence:Object.fromEntries(['native_terminal','native_log','native_independent','ci_list','ci_run','failed_deploy_log','original_baseline','actual_prechange_readback','actual_object_ids','actual_object_layout','classification'].map((k,i)=>[k,sha(i+1)])),
  historical_provenance_receipt_sha256:Array.from({length:24},(_,i)=>sha(i+100)),no_release_claim:true,release_authorized:false})
const run = () => { const row={databaseId:52982150774,headSha:r.PREDECESSOR,workflowName:'CI Smoke',event:'push',status:'completed',conclusion:'success'}
  const jobs=[...['agent-tooling','commit-identities','dependency-audit','lint','quality-summary','runtime-config-diagnostics','smoke-critical'].map(name=>({name,conclusion:'success'})),...['app-targeted-tests','e2e-selective','schema-contract-checks','validator-contract-checks'].map(name=>({name,conclusion:'skipped'}))].map((j,i)=>({...j,status:'completed',databaseId:i+1}))
  return {list:[row],detail:{...row,jobs}} }
describe('exact historical forward predecessor evidence (not current authorization)',()=>{
  it('requires explicit actual-failure-only and fresh five-row registry condition',()=>{
    const m=manifest();expect(r.validateManifestShape(m)).toBe(m)
    expect(()=>r.validateManifestShape({...m,fresh_five_row_registry_still_required:false})).toThrow()
    expect(()=>r.validateManifestShape({...m,release_authorized:true})).toThrow()
    expect(()=>r.validateManifestShape({...m,actual_failed_before_build:false})).toThrow()
  })
  it('refuses different predecessor, earlier publication marker, or historical busy object',()=>{
    const m=manifest();for(const key of ['predecessor_sha','predecessor_tree','historical_parent_sha','last_published_sha','actual_failed_busy_sha'])expect(()=>r.validateManifestShape({...m,[key]:'a'.repeat(40)})).toThrow()
  })
  it('fails closed on missing, duplicate or unrecognized historical provenance',()=>{
    const m=manifest();expect(()=>r.validateManifestShape({...m,historical_provenance_receipt_sha256:m.historical_provenance_receipt_sha256.slice(1)})).toThrow()
    expect(()=>r.validateManifestShape({...m,historical_provenance_receipt_sha256:Array(24).fill(sha(5))})).toThrow()
    expect(()=>r.validateManifestShape({...m,evidence:{...m.evidence,synthetic:sha(99)}})).toThrow()
  })
  it('does not accept a wrong manifest digest or missing directory before sealed reads',()=>{
    expect(()=>r.verifyActualForwardPredecessor({root:'/does-not-exist',canonicalRoot:'/does-not-exist',evidenceDir:'/does-not-exist',evidenceSha:sha(1)})).toThrow()
    expect(()=>r.verifyActualForwardPredecessor({root:'/does-not-exist',canonicalRoot:'/does-not-exist',evidenceDir:'/does-not-exist',evidenceSha:r.EVIDENCE_SHA256})).toThrow()
  })
  it('requires exact successful hosted run and all expected jobs, not cherry-picked green jobs',()=>{
    const q=run();expect(r.validateHostedPredecessor(q.list,q.detail)).toBe(true)
    expect(()=>r.validateHostedPredecessor(q.list,{...q.detail,headSha:'a'.repeat(40)})).toThrow()
    expect(()=>r.validateHostedPredecessor(q.list,{...q.detail,jobs:q.detail.jobs.slice(1)})).toThrow()
    expect(()=>r.validateHostedPredecessor(q.list,{...q.detail,jobs:q.detail.jobs.map(j=>j.name==='dependency-audit'?{...j,conclusion:'failure'}:j)})).toThrow()
  })
  it('rejects native partial shape or prior source, and does not infer a deploy from hosted green',()=>{
    expect(()=>r.validateNativePredecessor({}, {},sha(3),sha(4))).toThrow()
    expect(()=>r.validateNativePredecessor({status:'PASS_ACTUAL_NON_FORCE_PUSH_AND_MANDATORY_RECEIPT',candidate:r.HISTORICAL_PARENT}, {},sha(3),sha(4))).toThrow()
    expect(()=>r.validateFailedDeployment(Buffer.from('CI Smoke success'))).toThrow()
  })
  it('requires the actual pre-build failure markers, not an already published result',()=>{
    const log=['выкат web 8291247a5','Живая ревизия прода 04b3c87ba','LINEAGE_METADATA 8291247a5','отказ до сборки, прод не менялся','прод свободен','код выхода 1'].join('\n')
    expect(r.validateFailedDeployment(Buffer.from(log))).toBe(true)
    expect(()=>r.validateFailedDeployment(Buffer.from(log.replace('код выхода 1','код выхода 0')))).toThrow()
    expect(()=>r.validateFailedDeployment(Buffer.from(log.replace('прод не менялся','публикация завершена')))).toThrow()
  })
})
