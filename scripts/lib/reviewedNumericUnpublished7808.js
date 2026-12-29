'use strict'
// A single reviewed unpublished assignment. No generic skipped-bound mode.
const fs=require('node:fs')
const path=require('node:path')
const {createHash}=require('node:crypto')
const {execFileSync}=require('node:child_process')
const policy=require('./granularNumericReleasePolicy')
const FILE='config/reviewed-numeric-unpublished-7808.json'
const SELF='scripts/lib/reviewedNumericUnpublished7808.js'
const POLICY='config/granular-numeric-policy.json'
const ACCEPTED_SHA='3faa9f2130a7b879f5cd11da7af060022b2bf686'
const SKIPPED_SHA='780809414601573e5aa29a0125e835f206f53df8'
const OLD_REFERENCE_SHA256='4e7633eaa7643459035b4da5ce33aa6438b39ec0cdc6c36e9faf139a12435163'
const REFERENCE_SHA256='35264e218f37641cef56d82ae6b86af2f455380ef973658d2d9a3f4bdd7bf71a'
const REGISTRY_SHA256='5c95a3a13df572fc9eb96b85dbfff55774139ab71c5f051b5877add9627057fb'
const REVIEW_SHA256='48e9eca0b5d49cab5ba8d60f33ef4e95720145f1c5f84a1979c9465a714b8c5d'
const hash=b=>createHash('sha256').update(b).digest('hex')
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
const keys=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&same(Object.keys(v).sort(),[...k].sort())
const need=v=>{if(!v)throw new Error('Unverified reviewed unpublished 7808 assignment')}
const hex=(v,n=64)=>typeof v==='string'&&v.length===n&&/^[a-f0-9]+$/.test(v)
const git=(root,args)=>execFileSync('git',args,{cwd:root,stdio:['ignore','pipe','pipe'],maxBuffer:32*1024*1024})
const json=b=>JSON.parse(b.toString('utf8'))
const identity=s=>[s.dev,s.ino,s.uid,s.gid,s.mode,s.nlink,s.size,s.mtimeMs,s.ctimeMs]
function readStable(file,max){
  const s=fs.lstatSync(file)
  need(s.isFile()&&s.size>0&&s.size<=max&&fs.realpathSync(file)===path.resolve(file))
  const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK)
  try{
    need(same(identity(fs.fstatSync(fd)),identity(s)))
    const b=Buffer.alloc(s.size+1);let length=0
    while(length<b.length){const count=fs.readSync(fd,b,length,b.length-length,null);if(!count)break;length+=count}
    need(length===s.size&&same(identity(fs.fstatSync(fd)),identity(s))&&same(identity(fs.lstatSync(file)),identity(s)))
    return b.subarray(0,length)
  }finally{fs.closeSync(fd)}
}
function blob(root,revision,file){
  need(hex(revision,40))
  const entry=git(root,['ls-tree','-z',revision,'--',file]).toString('utf8')
  if(!entry)return null
  const m=/^(100644|100755) blob ([a-f0-9]{40})\t([^\0]+)\0$/.exec(entry)
  need(m&&m[3]===file)
  return {mode:m[1],sha:m[2],bytes:git(root,['show',`${revision}:${file}`])}
}
const isRecoverySegment=history=>Array.isArray(history)&&history.includes(SKIPPED_SHA)
// Reviewed rollback of the exact nine unpublished navigation changes to live C27.
const rollbackPaths=[
  '__tests__/components/travel/CompactSideBarTravel.dom.web.test.tsx',
  '__tests__/components/travel/quickJumpFocus.dom.web.test.ts',
  '__tests__/hooks/useTravelDetailsNavigation.startupScroll.dom.web.test.tsx',
  'components/travel/compactSideBar/parts/NavRow.tsx',
  'components/travel/details/TravelHeroQuickJumps.tsx',
  'components/travel/details/quickJumpFocus.ts',
  'components/travel/details/quickJumpFocus.web.ts',
  'hooks/travelArticlePermalink.web.ts',
  'hooks/useTravelDetailsNavigation.ts',
].sort()
const boundPaths=[
  ...rollbackPaths,
  '__tests__/scripts/reviewedNumericUnpublished7808.test.ts',
  'scripts/lib/granularNumericLineage.js','scripts/lib/granularNumericReleasePolicy.js',
  'scripts/lib/reviewedNumericDependencyContinuity5519.js',
].sort()
function readReviewBytes(bytes){
  need(hex(REVIEW_SHA256)&&Buffer.isBuffer(bytes)&&bytes.length>0&&bytes.length<=16384&&hash(bytes)===REVIEW_SHA256)
  const r=json(bytes)
  need(keys(r,['schema','task','accepted_sha','skipped_sha','accepted_policy_sha256','accepted_tree_sha256','accepted_original_reference_sha256','recovery_reference_sha256','skipped_policy_sha256','skipped_tree_sha256','registry_sha256','registry_observed_at','published_marker_sha256','published_receipt_sha256','skipped_dry_pair','correction_paths'])
    &&r.schema==='reviewed-stable-numeric-unpublished-7808-v1'&&r.task===5353&&r.accepted_sha===ACCEPTED_SHA&&r.skipped_sha===SKIPPED_SHA
    &&r.accepted_original_reference_sha256===OLD_REFERENCE_SHA256&&r.recovery_reference_sha256===REFERENCE_SHA256&&r.registry_sha256===REGISTRY_SHA256
    &&r.registry_observed_at==='2026-12-29T03:02:34Z'&&r.published_marker_sha256==='723b6ee05c710575f53b1157ac73890f5ce0c19410e11dd457ee7ee5d93d9fd6'
    &&r.published_receipt_sha256==='cae87e91d901e7f383569c67063b46dd6ba5bd4f0659766e00105c61b1623e84'
    &&[r.accepted_policy_sha256,r.accepted_tree_sha256,r.skipped_policy_sha256,r.skipped_tree_sha256].every(v=>hex(v))
    &&keys(r.skipped_dry_pair,['assistant-off','assistant-on'])&&keys(r.correction_paths,boundPaths))
  for(const item of Object.values(r.skipped_dry_pair))need(keys(item,['archive','manifest_sha256','report_sha256'])
    &&new RegExp(`^${SKIPPED_SHA}-[0-9]{8}T[0-9]{9}Z-[0-9]+$`).test(item.archive)&&hex(item.manifest_sha256)&&hex(item.report_sha256))
  for(const item of Object.values(r.correction_paths)){
    need(keys(item,['before','after'])&&item.after!==null)
    for(const side of [item.before,item.after])if(side!==null)need(keys(side,['mode','blob','sha256'])&&side.mode==='100644'&&hex(side.blob,40)&&hex(side.sha256))
  }
  return r
}
function verifyRegistryBytes(bytes,r){
  need(Buffer.isBuffer(bytes)&&bytes.length>0&&bytes.length<=8192&&hash(bytes)===REGISTRY_SHA256&&r.registry_sha256===REGISTRY_SHA256)
  const v=json(bytes),bridge='../web-ssr/current/client',previousSha='0a3fb53e957e43f12a4a510cfe39501342ee103b',oldSkippedSha='1c1ebc7754b520c69bcbe36dd4d1bc62c910849d'
  need(keys(v,['schema','observed_at','server_backend_sha','publication_helper_sha256','receipts_regular_dir','current_sha','client_marker_sha256','client_bridge','release_records'])
    &&v.schema==='reviewed-authoritative-code-receipt-read-c32-unpublished-v1'&&v.observed_at===r.registry_observed_at&&v.current_sha===ACCEPTED_SHA
    &&v.server_backend_sha==='0109808851c948e25a554d006d79ee739f2fc46d'&&v.publication_helper_sha256==='56e70c7e224e885591943b22088ddb2ffefef564830c56a11f10ff71dee3470d'
    &&v.receipts_regular_dir===true&&v.client_marker_sha256===r.published_marker_sha256&&v.client_bridge===bridge&&Array.isArray(v.release_records)&&v.release_records.length===3)
  const [accepted,...absent]=v.release_records
  need(keys(accepted,['sha','receipt_exists','receipt_lexists','release_exists','schema_version','mode','state','previous','restore','publication','previous_client','restore_client','receipt_sha256'])
    &&accepted.sha===ACCEPTED_SHA&&accepted.receipt_exists===true&&accepted.receipt_lexists===true&&accepted.release_exists===true&&accepted.schema_version===2
    &&accepted.mode==='code'&&accepted.state==='finalized'&&accepted.previous===previousSha&&accepted.restore===previousSha
    &&accepted.publication==='9d892b033bcfaec165b23d178258722e'&&accepted.previous_client===bridge&&accepted.restore_client===bridge&&accepted.receipt_sha256===r.published_receipt_sha256)
  absent.forEach((item,i)=>need(keys(item,['sha','receipt_exists','receipt_lexists','release_exists','release_lexists'])&&item.sha===[oldSkippedSha,SKIPPED_SHA][i]
    &&item.receipt_exists===false&&item.receipt_lexists===false&&item.release_exists===false&&item.release_lexists===false))
}
function verifySegment(history,previousSha,currentSha){
  need(same(history,[SKIPPED_SHA])&&previousSha===ACCEPTED_SHA&&hex(currentSha,40)&&currentSha!==ACCEPTED_SHA&&currentSha!==SKIPPED_SHA)
}
const shapeBlob=b=>b&&{mode:b.mode,blob:b.sha,sha256:hash(b.bytes)}
function verifyRecoveryHistory(root,r,history,currentBinding,previousSha,currentSha){
  verifySegment(history,previousSha,currentSha)
  const actual=policy.policyHistory(root,currentSha)
  need(same(actual.slice(0,3),[currentSha,SKIPPED_SHA,ACCEPTED_SHA]))
  const parents=rev=>git(root,['rev-list','--parents','-n1',rev]).toString().trim().split(' ')
  need(same(parents(SKIPPED_SHA),[SKIPPED_SHA,ACCEPTED_SHA])&&same(parents(currentSha),[currentSha,SKIPPED_SHA]))
  const a=policy.validateCommittedPolicyAt(root,ACCEPTED_SHA),s=policy.validateCommittedPolicyAt(root,SKIPPED_SHA)
  need(a.bound===true&&s.bound===true&&currentBinding.bound===true&&hash(a.policyBytes)===r.accepted_policy_sha256&&a.policy.release_tree_sha256===r.accepted_tree_sha256
    &&hash(a.referenceBytes)===OLD_REFERENCE_SHA256&&hash(s.policyBytes)===r.skipped_policy_sha256&&s.policy.release_tree_sha256===r.skipped_tree_sha256
    &&hash(s.referenceBytes)===REFERENCE_SHA256&&s.referenceBytes.equals(currentBinding.referenceBytes))
  const changed=git(root,['diff','--name-only','--no-renames','-z',SKIPPED_SHA,currentSha]).toString().split('\0').filter(Boolean).sort()
  need(same(changed,[...boundPaths,FILE,SELF,POLICY].sort()))
  for(const file of boundPaths)for(const [side,rev] of [['before',SKIPPED_SHA],['after',currentSha]])need(same(shapeBlob(blob(root,rev,file)),r.correction_paths[file][side]))
  // Independently compare every restored blob with the actually published predecessor.
  for(const file of rollbackPaths)need(same(shapeBlob(blob(root,currentSha,file)),shapeBlob(blob(root,ACCEPTED_SHA,file))))
  for(const file of [FILE,SELF])need(!blob(root,SKIPPED_SHA,file)&&blob(root,currentSha,file)?.mode==='100644')
}
function verifySkippedDryPair(canonicalRoot,r){
  for(const [variant,item] of Object.entries(r.skipped_dry_pair)){
    const dir=path.join(canonicalRoot,'.codex-temp/deploy/bundle-artifacts',item.archive)
    const mb=readStable(path.join(dir,'manifest.json'),4*1024*1024),rb=readStable(path.join(dir,'budget-report.json'),4*1024*1024)
    need(hash(mb)===item.manifest_sha256&&hash(rb)===item.report_sha256)
    const m=json(mb),report=json(rb),ctx=m.context
    need(m.source_sha===SKIPPED_SHA&&m.reference_eligible===true&&m.original_exit_code===0&&same(m.reasons,[])&&!m.stable_numeric_publication
      &&m.report_sha256===item.report_sha256&&ctx.source_sha===SKIPPED_SHA&&ctx.source_dirty===false&&ctx.layout.canonical===true
      &&ctx.toolchain_fingerprint==='6c03aa12edbe037768d46af9bd1b021c2b6c356c3499738b0853577348234ae8'
      &&(ctx.flags.EXPO_PUBLIC_AI_ASSISTANT==='1')===(variant==='assistant-on')&&report.sha===SKIPPED_SHA&&report.dirty===false&&report.verdict==='pass'&&report.growth.variant===variant&&report.growth.pass===true)
    need(!fs.lstatSync(path.join(dir,'published-marker.json'),{throwIfNoEntry:false}))
  }
}
function verifyReviewedUnpublished7808({root,canonicalRoot,history,currentBinding,previousSha,currentSha}){
  const committed=blob(root,currentSha,FILE)
  need(committed?.mode==='100644')
  const r=readReviewBytes(committed.bytes)
  verifyRecoveryHistory(root,r,history,currentBinding,previousSha,currentSha)
  verifyRegistryBytes(readStable(path.join(canonicalRoot,'.codex-temp/deploy/unpublished-lineage',`${REGISTRY_SHA256}.json`),8192),r)
  verifySkippedDryPair(canonicalRoot,r)
}
module.exports={FILE,SKIPPED_SHA,isRecoverySegment,readReviewBytes,verifyRegistryBytes,verifySegment,verifyRecoveryHistory,verifySkippedDryPair,verifyReviewedUnpublished7808}
