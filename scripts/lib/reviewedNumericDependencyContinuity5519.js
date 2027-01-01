'use strict'
// #5519: one exact accepted transition and explicit consecutive publication
// links; never generic historical mode, a second transition, or a skipped tip.
const fs=require('node:fs')
const path=require('node:path')
const {createHash}=require('node:crypto')
const {execFileSync}=require('node:child_process')
const policy=require('./granularNumericReleasePolicy')
const FILE='config/reviewed-numeric-dependency-continuity-5519.json'
const TRANSITION='config/reviewed-numeric-dependency-transition.json'
const C27_SHA='3faa9f2130a7b879f5cd11da7af060022b2bf686'
const SKIPPED_SHA='1c1ebc7754b520c69bcbe36dd4d1bc62c910849d'
const PREVIOUS_SHA='0a3fb53e957e43f12a4a510cfe39501342ee103b'
const C27_POLICY='5052ddc9bb14a9a7601fa532485fc35d241b6ae60bb33dd73c64c23d9b713889'
const C27_OLD_REFERENCE='4e7633eaa7643459035b4da5ce33aa6438b39ec0cdc6c36e9faf139a12435163'
const C27_TREE='7e976e1f7faf2c41559f39facf3cc24533eb25b7ea04ad0019bd3a4923a52d93'
const C27_REFERENCE='35264e218f37641cef56d82ae6b86af2f455380ef973658d2d9a3f4bdd7bf71a'
const C27_MARKER='723b6ee05c710575f53b1157ac73890f5ce0c19410e11dd457ee7ee5d93d9fd6'
const C27_PUBLICATION='9d892b033bcfaec165b23d178258722e'
const C27_BACKEND_SHA='0109808851c948e25a554d006d79ee739f2fc46d'
const C27_HELPER='56e70c7e224e885591943b22088ddb2ffefef564830c56a11f10ff71dee3470d'
const C27_TRANSITION='922f2dbc7ef1e25f37b53ce6af036fd4f98ba6fc8ca662b6fea9d0d4c40877d3'
const NEW_CONTEXT='6c03aa12edbe037768d46af9bd1b021c2b6c356c3499738b0853577348234ae8'
const NEW_REPORT='f96326beb0025bbc3e504bdcd8188b98b896e9241e42e224fd1f59e055baa8cb'
const NEW_LOCK='5cdc9e2459ee4f064a5b187dbc0241fbe1269e50fb5770656f3c03f58775e03d'
const BRIDGE='../web-ssr/current/client'
// Exact independently captured finalized C27 registry evidence.
const CONTINUITY_SHA256='9942251ad16f4c250306225239a3af73fc94bf8c08c812f1c198967c21455d8c'
const REGISTRY_SHA256='7e046ade72a348807c609f5f4b2efa372a3b1c4e9bac7ed4c7e04af33210d4f1'
const RECEIPT_SHA256='cae87e91d901e7f383569c67063b46dd6ba5bd4f0659766e00105c61b1623e84'
const OBSERVED_AT='2026-12-29T01:22:49Z'
const hash=b=>createHash('sha256').update(b).digest('hex')
const hex=(v,n=64)=>typeof v==='string'&&v.length===n&&/^[a-f0-9]+$/.test(v)
const record=v=>v&&typeof v==='object'&&!Array.isArray(v)
const exact=(v,k)=>record(v)&&JSON.stringify(Object.keys(v).sort())===JSON.stringify([...k].sort())
const requireThat=v=>{if(!v)throw new Error('Unverified reviewed accepted #5519 continuity')}
const json=b=>JSON.parse(b.toString('utf8'))
const git=(root,args)=>execFileSync('git',args,{cwd:root,stdio:['ignore','pipe','pipe'],maxBuffer:32*1024*1024})
const tracked=(root,rev,file)=>{const entry=git(root,['ls-tree','-z',rev,'--',file]).toString('utf8');if(!entry)return null;requireThat(/^100644 blob [a-f0-9]{40}\t[^\0]+\0$/.test(entry)&&entry.endsWith(`\t${file}\0`));return git(root,['show',`${rev}:${file}`])}
const identity=s=>[s.dev,s.ino,s.uid,s.gid,s.mode,s.nlink,s.size,s.mtimeMs,s.ctimeMs]
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
function readStable(file,max){
  const s=fs.lstatSync(file)
  requireThat(s.isFile()&&s.size>0&&s.size<=max&&fs.realpathSync(file)===path.resolve(file))
  const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK)
  try{
    requireThat(same(identity(fs.fstatSync(fd)),identity(s)))
    const b=Buffer.alloc(s.size+1);let length=0
    while(length<b.length){const count=fs.readSync(fd,b,length,b.length-length,null);if(!count)break;length+=count}
    requireThat(length===s.size&&same(identity(fs.fstatSync(fd)),identity(s))&&same(identity(fs.lstatSync(file)),identity(s)))
    return b.subarray(0,length)
  }finally{fs.closeSync(fd)}
}
function verifyContinuityRecord(bytes){
  requireThat(hex(CONTINUITY_SHA256)&&hex(REGISTRY_SHA256)&&hex(RECEIPT_SHA256)&&typeof OBSERVED_AT==='string'
    &&Buffer.isBuffer(bytes)&&bytes.length<=8192&&hash(bytes)===CONTINUITY_SHA256)
  const r=json(bytes)
  requireThat(exact(r,['schema','task','accepted_sha','accepted_policy_sha256','accepted_tree_sha256','accepted_original_reference_sha256','accepted_descriptor_sha256','published_marker_sha256','published_receipt_sha256','registry_sha256','registry_observed_at','dependency_transition_sha256'])
    &&r.schema==='reviewed-accepted-numeric-dependency-continuity-5519-v1'&&r.task===5519&&r.accepted_sha===C27_SHA
    &&r.accepted_policy_sha256===C27_POLICY&&r.accepted_tree_sha256===C27_TREE&&r.accepted_original_reference_sha256===C27_OLD_REFERENCE
    &&r.accepted_descriptor_sha256===C27_REFERENCE&&r.published_marker_sha256===C27_MARKER&&r.published_receipt_sha256===RECEIPT_SHA256
    &&r.registry_sha256===REGISTRY_SHA256&&r.registry_observed_at===OBSERVED_AT&&r.dependency_transition_sha256===C27_TRANSITION)
  return r
}
function verifyRegistryBytes(bytes,r){
  requireThat(Buffer.isBuffer(bytes)&&bytes.length<=8192&&hash(bytes)===REGISTRY_SHA256&&r.registry_sha256===REGISTRY_SHA256)
  const value=json(bytes)
  requireThat(exact(value,['schema','observed_at','server_backend_sha','publication_helper_sha256','receipts_regular_dir','current_sha','client_marker_sha256','client_bridge','release_records'])
    &&value.schema==='reviewed-authoritative-code-receipt-read-c27-v1'&&value.observed_at===OBSERVED_AT&&value.server_backend_sha===C27_BACKEND_SHA
    &&value.publication_helper_sha256===C27_HELPER&&value.receipts_regular_dir===true&&value.current_sha===C27_SHA
    &&value.client_marker_sha256===C27_MARKER&&value.client_bridge===BRIDGE&&Array.isArray(value.release_records)&&value.release_records.length===2)
  const [accepted,skipped]=value.release_records
  requireThat(exact(accepted,['sha','receipt_exists','receipt_lexists','release_exists','schema_version','mode','state','previous','restore','publication','previous_client','restore_client','receipt_sha256'])
    &&accepted.sha===C27_SHA&&accepted.receipt_exists===true&&accepted.receipt_lexists===true&&accepted.release_exists===true&&accepted.schema_version===2
    &&accepted.mode==='code'&&accepted.state==='finalized'&&accepted.previous===PREVIOUS_SHA&&accepted.restore===PREVIOUS_SHA
    &&accepted.publication===C27_PUBLICATION&&accepted.previous_client===BRIDGE&&accepted.restore_client===BRIDGE&&accepted.receipt_sha256===RECEIPT_SHA256
    &&exact(skipped,['sha','receipt_exists','receipt_lexists','release_exists','release_lexists'])&&skipped.sha===SKIPPED_SHA
    &&skipped.receipt_exists===false&&skipped.receipt_lexists===false&&skipped.release_exists===false&&skipped.release_lexists===false)
}
// Pure bounded traversal: every adjacent policy before the exact accepted
// anchor must carry its immediately prior published descriptor. The candidate
// at history[0] is not itself treated as published.
function collectLinks(history,head,readBinding,verify7808){
  requireThat(Array.isArray(history)&&history[0]===head&&history.length<=policy.MAX_LINEAGE_RELEASES+1
    &&history.every(sha=>hex(sha,40))&&new Set(history).size===history.length)
  const end=history.indexOf(C27_SHA)
  requireThat(end>0&&same(history.slice(end,end+3),[C27_SHA,SKIPPED_SHA,PREVIOUS_SHA]))
  const links=[]
  let binding=readBinding(head)
  for(let i=0;i<end;i++){
    requireThat(binding.bound===true&&Buffer.isBuffer(binding.referenceBytes))
    const descriptor=json(binding.referenceBytes)
    require('./granularNumericLineage').descriptorShape(descriptor,true)
    let previous=history[i+1]
    const recovery=require('./reviewedNumericUnpublished7808')
    const candidate=history[i]
    if(previous===recovery.SKIPPED_SHA){
      requireThat(history[i+2]===C27_SHA&&descriptor.release_sha===C27_SHA&&typeof verify7808==='function')
      verify7808({history:[previous],currentBinding:binding,previousSha:C27_SHA,currentSha:candidate})
      previous=history[i+2]
      i++
    }
    requireThat(descriptor.release_sha===previous)
    const previousBinding=readBinding(previous)
    requireThat(previousBinding.bound===true&&Buffer.isBuffer(previousBinding.referenceBytes)&&hash(previousBinding.referenceBytes)===descriptor.previous_reference_sha256)
    links.push({candidate,previous,descriptor})
    if(previous===C27_SHA)requireThat(hash(binding.referenceBytes)===C27_REFERENCE&&hash(previousBinding.referenceBytes)===C27_OLD_REFERENCE
      &&hash(previousBinding.policyBytes)===C27_POLICY&&previousBinding.policy.release_tree_sha256===C27_TREE)
    binding=previousBinding
  }
  return {links,anchorBinding:binding}
}
function verifyPublishedPair(root,canonical,descriptor){
  const evidence=require('./productionBundleEvidence')
  const proof=require('./granularNumericReleaseEvidence')
  const publication=require('./granularNumericPublicationProof')
  for(const variant of ['assistant-off','assistant-on']){
    const row=descriptor.variants[variant],dir=path.join(canonical,'.codex-temp/deploy/bundle-artifacts',row.archive)
    const exactJson=(file,digest)=>{const b=readStable(path.join(dir,file),4*1024*1024);requireThat(hash(b)===digest);return json(b)}
    const manifest=exactJson('manifest.json',row.manifest_sha256),report=exactJson('budget-report.json',row.report_sha256)
    const context=evidence.shapeContext(manifest.context)
    requireThat(manifest.reference_eligible===true&&manifest.original_exit_code===0&&same(manifest.reasons,[])
      &&manifest.source_sha===row.source_sha&&manifest.report_sha256===row.report_sha256&&context.source_sha===row.source_sha
      &&context.run_id===row.build_run_id&&context.layout.canonical===true&&context.source_dirty===false
      &&(context.flags.EXPO_PUBLIC_AI_ASSISTANT==='1')===(variant==='assistant-on')
      &&context.toolchain_fingerprint===NEW_CONTEXT&&evidence.browserInputFingerprint(root,row.source_sha)===context.browser_input_fingerprint)
    require('./bundleBudgetReport').validateReport(report)
    requireThat(proof.assertReport(report,context)===variant&&report.toolchain.fingerprint===NEW_REPORT&&report.toolchain.lockfile?.fingerprint===NEW_LOCK)
    const archivedMarker=readStable(path.join(dir,'client/.build-source.json'),4096),marker=json(archivedMarker)
    requireThat(marker.sha===row.source_sha&&marker.dirty===false&&manifest.files['.build-source.json']?.sha256===hash(archivedMarker))
    if(variant==='assistant-off'){
      const observedMarker=readStable(path.join(dir,'published-marker.json'),4096)
      const actual=publication.verifyAcceptedPublication({canonicalRoot:canonical,manifest,context,descriptor,row,report,archivedMarker,observedMarker,requiresMachineProof:true})
      if(row.source_sha===C27_SHA)requireThat(actual.publicationId===C27_PUBLICATION&&hash(observedMarker)===C27_MARKER)
    }
  }
}
function verifyAcceptedContinuationAt(root,canonical,head,expectedActualHead){
  const raw=tracked(root,head,FILE),r=verifyContinuityRecord(raw)
  requireThat(!tracked(root,head,TRANSITION))
  const registry=readStable(path.join(canonical,'.codex-temp/deploy/unpublished-lineage',`${r.registry_sha256}.json`),8192)
  verifyRegistryBytes(registry,r)
  const history=policy.policyHistory(root,head)
  const {links,anchorBinding}=collectLinks(history,head,sha=>policy.validateCommittedPolicyAt(root,sha),
    args=>require('./reviewedNumericUnpublished7808').verifyReviewedUnpublished7808({root,canonicalRoot:canonical,...args}))
  for(const {candidate,previous,descriptor} of links){
    requireThat(hash(tracked(root,candidate,FILE))===CONTINUITY_SHA256&&!tracked(root,candidate,TRANSITION))
    git(root,['merge-base','--is-ancestor',previous,candidate])
    verifyPublishedPair(root,canonical,descriptor)
  }
  requireThat(hash(tracked(root,C27_SHA,TRANSITION))===C27_TRANSITION)
  require('./reviewedNumericUnpublished1c1e').verifyReviewedUnpublished1c1e({root,canonicalRoot:canonical,history:[SKIPPED_SHA],currentBinding:anchorBinding,previousSha:PREVIOUS_SHA,currentSha:C27_SHA})
  requireThat(git(root,['rev-parse','HEAD']).toString('utf8').trim()===expectedActualHead)
  return {anchorSha:C27_SHA,anchorBinding}
}
function verifyAcceptedContinuation(root,canonical,head){
  return verifyAcceptedContinuationAt(root,canonical,head,head)
}
// C67 recovery is one exact direct-child exception, not an arbitrary historical
// HEAD substitution. The new verifier first proves the real C65/C67 boundary,
// actual active frozen installation and old retained installation identity.
function verifyC67RecoveryContinuation(root,canonical,actualHead){
  const recovery=require('./reviewedNumericC67UaRecovery')
  requireThat(git(root,['rev-parse','HEAD']).toString('utf8').trim()===actualHead&&recovery.isActive(root))
  const retained=recovery.verifyActiveRetained5519(root,canonical,actualHead)
  const anchor=verifyAcceptedContinuationAt(root,canonical,recovery.ACCEPTED,actualHead)
  return {...anchor,retained}
}
// The current protected successor has its own live source/owner/window proof;
// it cannot reuse C67's old active owner. Only after that actual admission may
// the same fixed C65 published history be traversed to the #5519 anchor. The
// returned physical roots are the exact previously retained #5519 and #5400
// roots, never a caller-selected historical checkout or a substitute HEAD.
function verifyV29SuccessorContinuation(root,canonical,actualHead){
  const successor=require('./reviewedNumericUnpublishedV29Successor')
  requireThat(git(root,['rev-parse','HEAD']).toString('utf8').trim()===actualHead)
  const currentTransition=tracked(root,actualHead,TRANSITION)
  requireThat(currentTransition&&json(currentTransition).schema===successor.SCHEMA)
  requireThat(successor.verifyCurrentHistoricalPerformanceReadContext(root)===canonical)
  git(root,['merge-base','--is-ancestor',successor.ACCEPTED,actualHead])
  const anchor=verifyAcceptedContinuationAt(root,canonical,successor.ACCEPTED,actualHead)
  const retained='/Users/juliasavran/PhpstormProjects/metravel2/node_modules'
  const historicalRoot='/Users/juliasavran/PhpstormProjects/.s49-fe5519-frozen.amR5E8/worktree/node_modules'
  requireThat(fs.realpathSync(retained)===retained&&fs.realpathSync(historicalRoot)===historicalRoot
    &&fs.lstatSync(retained).isDirectory()&&fs.lstatSync(historicalRoot).isDirectory()&&retained!==historicalRoot
    &&git(root,['rev-parse','HEAD']).toString('utf8').trim()===actualHead)
  // The caller must still check exact locator/adoption, historical root paths,
  // inode/owner/integrity, installed packages, source, growth and logs.
  return {...anchor,retained,historicalRoot}
}
// Current OFF-only source is admitted independently of the already published
// paired history. Keep every historical pair and retained install check exact;
// neither an old v2 source nor a bare descriptor can substitute for live v3.
function isCurrentOffOnlyHistoricalPerformanceSchema(schema){
  return schema==='reviewed-numeric-dependency-transition-off-only-recovery-v1'||schema==='reviewed-numeric-dependency-transition-off-only-chain-v1'||schema==='reviewed-numeric-dependency-transition-off-only-4830-v1'||schema==='reviewed-numeric-dependency-transition-off-only-193e-v1'||schema==='reviewed-numeric-dependency-transition-off-only-693161-v1'
}
function verifyCurrentOffOnlyHistoricalPerformanceContext(root,canonical,actualHead){
  requireThat(git(root,['rev-parse','HEAD']).toString('utf8').trim()===actualHead)
  const raw=tracked(root,actualHead,TRANSITION)
  const schema=raw&&json(raw).schema
  requireThat(isCurrentOffOnlyHistoricalPerformanceSchema(schema))
  const recovering=schema==='reviewed-numeric-dependency-transition-off-only-recovery-v1'
  const extended=recovering||schema==='reviewed-numeric-dependency-transition-off-only-chain-v1'
  const third=schema==='reviewed-numeric-dependency-transition-off-only-693161-v1'
  const second=schema==='reviewed-numeric-dependency-transition-off-only-193e-v1'
  const current=recovering?require('./reviewedNumericOffOnlyCurrentTransition693161').recovery:extended?require('./reviewedNumericOffOnlyCurrentTransition693161').chain:third?require('./reviewedNumericOffOnlyCurrentTransition693161')
    :second?require('./reviewedNumericOffOnlyCurrentTransition193e'):require('./reviewedNumericOffOnlyCurrentTransition4830')
  const accepted=extended?require('./reviewedNumericOffHistory'):third?require('./reviewedNumericAcceptedOffAnchor693161')
    :second?require('./reviewedNumericAcceptedOffAnchor193e'):require('./reviewedNumericAcceptedOffAnchor4830')
  requireThat(schema===current.SCHEMA)
  const binding=policy.validateCommittedPolicyAt(root,actualHead)
  const facts=current.verifyCurrentOffOnlyDependencyContext({root,canonicalRoot:canonical,currentSha:actualHead,currentBinding:binding})
  current.assertVerifiedCurrentOffOnlyDependencyContext(facts)
  requireThat(facts.sourceSha===actualHead&&facts.canonicalRoot===canonical&&facts.baseSha===accepted.ANCHOR_SHA
    &&facts.baseTree===accepted.ANCHOR_TREE&&facts.acceptedAnchor.sourceSha===accepted.ANCHOR_SHA
    &&facts.acceptedAnchor.sourceTree===accepted.ANCHOR_TREE&&facts.acceptedAnchor.historyOnly===true)
  // Access to the actual historically observed marker is itself brand-gated.
  requireThat(Buffer.isBuffer(accepted.observedMarkerForAcceptedAnchor(facts.acceptedAnchor)))
  if(third||extended){
    const tip=extended?accepted.steps(root,actualHead,binding,facts).third:facts.acceptedAnchor
    const secondAnchor=require('./reviewedNumericAcceptedOffAnchor193e')
    const first=require('./reviewedNumericAcceptedOffAnchor4830')
    const historical=tip.historicalAnchor
    requireThat(tip.previousSha===secondAnchor.ANCHOR_SHA&&facts.historicalAnchor===facts.acceptedAnchor.historicalAnchor
      &&historical.sourceSha===secondAnchor.ANCHOR_SHA&&historical.sourceTree===secondAnchor.ANCHOR_TREE&&historical.historyOnly===true
      &&historical.previousSha===first.ANCHOR_SHA&&Buffer.isBuffer(secondAnchor.observedMarkerForAcceptedAnchor(historical)))
    const firstHistorical=historical.historicalAnchor
    requireThat(firstHistorical.sourceSha===first.ANCHOR_SHA&&firstHistorical.sourceTree===first.ANCHOR_TREE
      &&firstHistorical.historyOnly===true&&firstHistorical.previousSha===first.BASE_SHA
      &&Buffer.isBuffer(first.observedMarkerForAcceptedAnchor(firstHistorical)))
  }else if(second){
    const first=require('./reviewedNumericAcceptedOffAnchor4830')
    const historical=facts.historicalAnchor
    requireThat(facts.acceptedAnchor.previousSha===first.ANCHOR_SHA&&historical===facts.acceptedAnchor.historicalAnchor
      &&historical.sourceSha===first.ANCHOR_SHA&&historical.sourceTree===first.ANCHOR_TREE&&historical.historyOnly===true
      &&historical.previousSha===first.BASE_SHA&&Buffer.isBuffer(first.observedMarkerForAcceptedAnchor(historical)))
  }
  requireThat(git(root,['rev-parse','HEAD']).toString('utf8').trim()===actualHead)
  return facts
}
function verifyAcceptedOffAnchorContinuation(root,canonical,actualHead){
  const facts=verifyCurrentOffOnlyHistoricalPerformanceContext(root,canonical,actualHead)
  const successor=require('./reviewedNumericUnpublishedV29Successor')
  // The new independently branded live context also carries the immutable
  // first-OFF anchor. Only that exact historical chain reaches the C65 pair.
  const first=require('./reviewedNumericAcceptedOffAnchor4830')
  let historical=facts.acceptedAnchor
  for(let n=0;historical.sourceSha!==first.ANCHOR_SHA;n++){
    requireThat(n<policy.MAX_LINEAGE_RELEASES&&historical.historyOnly===true&&historical.previousSha===historical.historicalAnchor?.sourceSha)
    historical=historical.historicalAnchor
  }
  requireThat(historical.sourceSha===first.ANCHOR_SHA&&historical.sourceTree===first.ANCHOR_TREE
    &&historical.historyOnly===true&&historical.previousSha===successor.ACCEPTED
    &&Buffer.isBuffer(first.observedMarkerForAcceptedAnchor(historical)))
  git(root,['merge-base','--is-ancestor',successor.ACCEPTED,actualHead])
  const anchor=verifyAcceptedContinuationAt(root,canonical,successor.ACCEPTED,actualHead)
  const retained='/Users/juliasavran/PhpstormProjects/metravel2/node_modules'
  const historicalRoot='/Users/juliasavran/PhpstormProjects/.s49-fe5519-frozen.amR5E8/worktree/node_modules'
  requireThat(fs.realpathSync(retained)===retained&&fs.realpathSync(historicalRoot)===historicalRoot
    &&fs.lstatSync(retained).isDirectory()&&fs.lstatSync(historicalRoot).isDirectory()&&retained!==historicalRoot
    &&git(root,['rev-parse','HEAD']).toString('utf8').trim()===actualHead)
  return {...anchor,retained,historicalRoot}
}
module.exports={FILE,C27_SHA,collectLinks,verifyContinuityRecord,verifyRegistryBytes,verifyPublishedPair,verifyAcceptedContinuation,verifyC67RecoveryContinuation,verifyV29SuccessorContinuation,isCurrentOffOnlyHistoricalPerformanceSchema,verifyCurrentOffOnlyHistoricalPerformanceContext,verifyAcceptedOffAnchorContinuation}
