'use strict'
// A new source-bound OFF-only transition, not a continuation of an expired
// V29 live-owner proof. The first accepted OFF anchor remains immutable;
// a real independent current observation and a two-file pin bridge are required.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),{createHash}=require('node:crypto'),{execFileSync}=require('node:child_process')
const anchor=require('./reviewedNumericAcceptedOffAnchor693161'),oldAnchor=require('./reviewedNumericAcceptedOffAnchor4830'),policy=require('./granularNumericReleasePolicy')
const runtime=require('./reviewedNumericV29RuntimeBinding'),old=require('./reviewedNumericC67UaRecovery'),native=require('./reviewedNumericV29NativeContext')
const FILE='config/reviewed-numeric-dependency-transition.json', POL='config/granular-numeric-policy.json'
const BASE_SHA=anchor.ANCHOR_SHA,BASE_TREE=anchor.ANCHOR_TREE,REF_SHA256=anchor.REFERENCE_SHA256
// Exact historic unpublished transport ancestry preceding accepted OFF693161.
const EARLIER_TRANSPORT_PARENT_SHA='3cdd5fbecb7864e2017c4d3f945f8d8e31b4ad7e',EARLIER_TRANSPORT_PARENT_TREE='aefb5ba06cb48643ecce12854498afda4d53ba07'
const MIDDLE_TRANSPORT_PARENT_SHA='d8eb7bac704cfae9b4c7e0befd6d054c11bbdabf',MIDDLE_TRANSPORT_PARENT_TREE='ce3fb8b81812a3c8836df3d814080f06ec20e0f8'
const TRANSPORT_PARENT_SHA='2f6aacea4e6ec0876dd52d872f9885c9506e5856',TRANSPORT_PARENT_TREE='2506b074d1d37ab751a20b01d9f472ff503fbb70'
const TRANSPORT_PARENT_CHAIN=Object.freeze([Object.freeze({sourceSha:TRANSPORT_PARENT_SHA,sourceTree:TRANSPORT_PARENT_TREE}),Object.freeze({sourceSha:MIDDLE_TRANSPORT_PARENT_SHA,sourceTree:MIDDLE_TRANSPORT_PARENT_TREE}),Object.freeze({sourceSha:EARLIER_TRANSPORT_PARENT_SHA,sourceTree:EARLIER_TRANSPORT_PARENT_TREE})])
const ORIGINAL_TRANSITION_SHA256='52f3e0dbf9ecf228e98d964191889691d95426fad20bd61df40b10495c4d7c6a'
const CANONICAL='/Users/juliasavran/PhpstormProjects/.s49-fe-v29-prior-proof-20261231/canonical',OWNER_ROOT=path.join(path.dirname(CANONICAL),'release-owner')
const COMMON_GIT=path.join(CANONICAL,'.git'),OWNER_GIT=path.join(COMMON_GIT,'worktrees/release-owner')
const DEPLOY_ROOT=path.join(path.dirname(CANONICAL),'worktrees/deploy-prod'),DEPLOY_GIT=path.join(COMMON_GIT,'worktrees/deploy-prod')
const ORIGIN='https://github.com/kelios/metravel2.git',SYSTEM_GIT='/usr/bin/git',GIT_EXEC='/Applications/Xcode.app/Contents/Developer/usr/libexec/git-core'
const RECORD_KEYS=['schema','task','base_sha','base_tree','reference_sha256','proof_base_sha','proof_base_tree','current_proof_sha256']
const VALID_VERSIONS=Object.freeze({node:'22.24.0',expo:'58.0.21',metro:'0.87.1',zlib:'1.4-02826db',brotli:'1.1.0'})

const hash=b=>createHash('sha256').update(b).digest('hex')
const stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x
const same=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b)),canonical=x=>Buffer.from(JSON.stringify(stable(x)))
const need=v=>{if(!v)throw new Error('Unverified actual current OFF-only dependency context')}
const hex=(x,n=64)=>typeof x==='string'&&x.length===n&&/^[a-f0-9]+$/.test(x)
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&same(Object.keys(x).sort(),[...k].sort())
const json=b=>JSON.parse(b.toString('utf8')),date=x=>{const t=Date.parse(x);need(Number.isFinite(t));return t}
function meta(s){return [s.dev,s.ino,s.uid,s.gid,s.mode,s.nlink,s.size,s.mtimeMs,s.ctimeMs]}
function rootIdentity(p){const s=fs.lstatSync(p);need(path.isAbsolute(p)&&fs.realpathSync(p)===p&&s.isDirectory()&&!s.isSymbolicLink()&&s.uid===501&&s.gid===20&&(s.mode&0o022)===0);return meta(s)}
function owned(p,max=1024*1024,privateMode=false){const s=fs.lstatSync(p);need(s.isFile()&&!s.isSymbolicLink()&&fs.realpathSync(p)===p&&s.uid===501&&s.gid===20&&s.nlink===1&&s.size>0&&s.size<=max&&(!privateMode||(s.mode&0o077)===0));const fd=fs.openSync(p,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);try{need(same(meta(s),meta(fs.fstatSync(fd))));const bytes=fs.readFileSync(fd);need(bytes.length===s.size&&same(meta(s),meta(fs.fstatSync(fd)))&&same(meta(s),meta(fs.lstatSync(p))));return bytes}finally{fs.closeSync(fd)}}
function absent(p){try{fs.lstatSync(p);need(false)}catch(e){if(e.code!=='ENOENT')throw e}}
function objectMetadata(s){return {dev:s.dev,ino:s.ino,uid:s.uid,gid:s.gid,mode:s.mode,links:s.nlink,size:s.size,mtime_ms:s.mtimeMs,ctime_ms:s.ctimeMs}}
function objectFile(file,withHash){const s=fs.lstatSync(file);need(s.isFile()&&!s.isSymbolicLink()&&s.uid===501&&s.gid===20&&s.nlink===1&&s.size>=0&&s.size<=8*1024**3&&fs.realpathSync(file)===file);let sha256;if(withHash){const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);try{need(same(meta(s),meta(fs.fstatSync(fd))));const chunk=Buffer.allocUnsafe(1048576),digest=createHash('sha256');let n,total=0;while((n=fs.readSync(fd,chunk,0,chunk.length,null))>0){total+=n;need(total<=s.size);digest.update(chunk.subarray(0,n))}need(total===s.size&&same(meta(s),meta(fs.fstatSync(fd))));sha256=digest.digest('hex')}finally{fs.closeSync(fd)}}need(same(meta(s),meta(fs.lstatSync(file))));return {metadata:objectMetadata(s),...(withHash?{sha256}:{})}}
function objectLayout(withHash){const base=path.join(COMMON_GIT,'objects'),rows=[],dirs=[];let total=0;function walk(dir,rel){const before=rootIdentity(dir),names=fs.readdirSync(dir).sort();dirs.push({path:rel,metadata:objectMetadata(fs.lstatSync(dir))});for(const name of names){const file=path.join(dir,name),r=rel?`${rel}/${name}`:name,st=fs.lstatSync(file);if(st.isDirectory()){need((!rel&&(/^[a-f0-9]{2}$/.test(name)||['pack','info'].includes(name)))||(rel==='info'&&name==='commit-graphs'));walk(file,r)}else{need(rows.length<200000);const x=objectFile(file,withHash);total+=x.metadata.size;need(total<=24*1024**3);rows.push({path:r,...x})}}need(same(before,rootIdentity(dir))&&same(names,fs.readdirSync(dir).sort()))}walk(base,'');rows.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);dirs.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);return {rows,dirs}}
// Narrow permanent freshness for two independently verified immutable Git packs.
// This helper is a pure row predicate, not a way to create a protected context.
// Same raw SHA binds previously independently verified pack trailer; all live
// bytes/identity are read by objectLayout(true), with a strict final bracket.
const KNOWN_IMMUTABLE_PACKS=Object.freeze({
 'pack/pack-5dad65c57f2782aedf20833002e74ac47520bb8b.pack':Object.freeze({sha256:'ec48776e2823f245c1db3749d82874dc38448cdcca9fd0ff1b99d44acd023fe7',dev:16777234,ino:148001722,uid:501,gid:20,mode:33024,links:1,size:243556517}),
 'pack/pack-d36040ed55765f8e63726af52a867c4a7342025d.pack':Object.freeze({sha256:'ebb054776644eb0a511ad27a914c837508163e2d810948f73dba3728e9ddcb2e',dev:16777234,ino:153647446,uid:501,gid:20,mode:33060,links:1,size:14284800})
})
function immutableKnownPackFreshnessMatches(before,after,now=Date.now()){
 if(same(before,after))return true
 if(!before||!after||before.path!==after.path||!Object.hasOwn(KNOWN_IMMUTABLE_PACKS,before.path)||!Number.isFinite(now))return false
 const pin=KNOWN_IMMUTABLE_PACKS[before.path],keys=['dev','ino','uid','gid','mode','links','size','mtime_ms','ctime_ms']
 if(!exact(before,['path','metadata','sha256'])||!exact(after,['path','metadata','sha256'])||before.sha256!==pin.sha256||after.sha256!==pin.sha256||!exact(before.metadata,keys)||!exact(after.metadata,keys))return false
 for(const key of keys.filter(k=>k!=='mtime_ms'&&k!=='ctime_ms'))if(before.metadata[key]!==pin[key]||after.metadata[key]!==pin[key])return false
 const b=before.metadata,a=after.metadata
 return [b.mtime_ms,b.ctime_ms,a.mtime_ms,a.ctime_ms].every(Number.isFinite)&&b.mtime_ms>=0&&b.ctime_ms>=b.mtime_ms&&a.mtime_ms>=b.mtime_ms&&a.ctime_ms>=b.ctime_ms&&a.ctime_ms>=a.mtime_ms&&a.ctime_ms<=now
}
function verifyActualAccepted693161Baseline({read,live}){
 const historySha256='b89d749c082c6e9098320059cbc52ed30d9c35ac3b451029ecad8b93b4e495a9',priorCaptureSha256='055cb92bd59486487dc3dce71cd5f7a3252f17492fcd2c891f31cc5f8b882667'
 const idsSha256='899e70f28f447adb443d43161ae84611d576dfef1288b329c1448ccb7e327ca2',layoutSha256='e912e4c0f917eb3485e8229859a8f18c2fbc0465814fcf2eceb1b42de2def348',naturalSha256='0781caa8f55328a0970ef403b467ea33e2c4331a46775debb9a74c6464921c99'
 const acceptedPriorSha='71e43aee1084ad65fdbd6872e35543ecaef8e262',acceptedPriorTreeSha='1f2d345befd9fde77d1d44c11a236ff4933c0628',acceptedBusySha='c27dc795d735884f042655f004fc09e6eb108978'
 const bodySha256='4f0dda503982ce4d7be29d6848afa5b15ad22bf3a9ab5d725398a51ac480b41d',compressedSha256='9c51aeaa0c1ab746bd463043e4504de8f51e29a04732d5355469ab5d960f046c'
 const history=json(read(historySha256)),readPrior=(name,digest)=>{const b=owned(path.join(CANONICAL,'.codex-temp/deploy/dependency-transitions',`accepted-193e-unpublished-2f6aa-production-hold-${name}`),16*1024*1024,true);need(hash(b)===digest);return b}
 const prior=json(readPrior('actual-object-continuity-readback.json',priorCaptureSha256))
 need(history.schema==='reviewed-v29-third-accepted-off693161-physical-continuity-v1'&&history.status==='ACTUAL_READ_ONLY_HISTORY_ONLY_KNOWN_PACK_METADATA_REVIEW_REQUIRED'&&history.reviewed_by==='/root/accepted_c35'&&history.source_sha===BASE_SHA&&history.source_tree===BASE_TREE&&history.parent_sha===TRANSPORT_PARENT_SHA&&history.prior_sha===acceptedPriorSha&&history.prior_tree===acceptedPriorTreeSha&&history.prior_capture_sha256===priorCaptureSha256&&history.baseline_rows===978&&history.baseline_object_count===152929&&history.actual_physical_rows===998&&history.actual_object_count===152949&&history.actual_object_ids_sha256===idsSha256&&history.actual_object_layout_sha256===layoutSha256&&history.actual_natural_reachable_new_ids_sha256===naturalSha256&&history.actual_successful_busy_sha===acceptedBusySha&&history.actual_successful_busy_raw_body_sha256===bodySha256&&history.actual_successful_busy_raw_compressed_sha256===compressedSha256&&history.all_baseline_bytes_unchanged===true&&history.all_non_pack_baseline_rows_unchanged===true&&history.all_added_oids_verified===true&&history.all_nonbusy_additions_reachable===true&&same(history.new_pack_rows,[])&&same(history.unexplained_added_ids,[])&&history.source_changes===false&&history.object_mutations===false&&history.no_new_publication_claim===true&&history.release_authorized===false)
 const independent=json(read('03859961291bf6de6123f525535c62932efa963f43c259935dae5d8746571069'))
 need(independent.schema==='reviewed-v29-third-accepted-off693161-physical-continuity-independent-v1'&&independent.status==='GO_ACTUAL_HISTORY_ONLY_EXACT_NAMED_PACK_METADATA_CONTINUITY'&&independent.reviewed_by==='/root/article_nav_qa'&&independent.prepared_by===history.reviewed_by&&date(independent.reviewed_at)>=date(history.observed_end_at)&&independent.source_sha===BASE_SHA&&independent.source_tree===BASE_TREE&&independent.parent_sha===TRANSPORT_PARENT_SHA&&independent.prior_sha===acceptedPriorSha&&independent.prior_tree===acceptedPriorTreeSha&&independent.actual_capture_sha256===historySha256&&independent.prior_capture_sha256===priorCaptureSha256&&independent.baseline_object_ids_sha256===prior.actual_object_ids_sha256&&independent.baseline_object_layout_sha256===prior.actual_object_layout_sha256&&independent.actual_object_ids_sha256===idsSha256&&independent.actual_object_layout_sha256===layoutSha256&&independent.actual_natural_reachable_new_ids_sha256===naturalSha256&&independent.baseline_rows===978&&independent.actual_rows===998&&independent.baseline_object_count===152929&&independent.actual_object_count===152949&&same(independent.exact_known_pack_metadata_changes,history.exact_known_pack_metadata_changes)&&same(independent.all_added_ids,history.all_added_ids)&&independent.all_prior_paths_preserved===true&&independent.all_other_prior_rows_unchanged===true&&independent.all_added_loose_oids_and_raw_sha256_verified===true&&independent.all_nonbusy_additions_reachable===true&&independent.actual_successful_busy_sha===acceptedBusySha&&independent.actual_successful_busy_raw_body_sha256===bodySha256&&independent.actual_successful_busy_raw_compressed_sha256===compressedSha256&&independent.actual_successful_busy_parentless_empty_tree_verified===true&&independent.actual_successful_busy_not_naturally_reachable===true&&independent.actual_successful_busy_within_production_interval===true&&independent.actual_successful_production_terminal_sha256===history.actual_successful_production_terminal_sha256&&independent.actual_successful_production_independent_sha256===history.actual_successful_production_independent_sha256&&independent.actual_anchor_evidence_sha256===history.actual_anchor_evidence_sha256&&same(independent.unexplained_added_ids,[])&&independent.generic_waiver===false&&independent.current_admission===false&&independent.release_authorized===false)
 need(prior.source_sha===TRANSPORT_PARENT_SHA&&prior.source_tree===TRANSPORT_PARENT_TREE&&prior.actual_object_count===152929&&prior.actual_physical_rows===978)
 const priorIds=json(readPrior('actual-object-ids.json',prior.actual_object_ids_sha256)),priorLayout=json(readPrior('actual-object-layout.json',prior.actual_object_layout_sha256)),baselineIds=json(read(idsSha256)),baselineLayout=json(read(layoutSha256)),natural=json(read(naturalSha256)),priorSet=new Set(priorIds),currentSet=new Set(baselineIds),rowMap=new Map(baselineLayout.rows.map(x=>[x.path,x]))
 need(priorIds.length===152929&&priorSet.size===priorIds.length&&baselineIds.length===152949&&currentSet.size===baselineIds.length&&priorIds.every(x=>currentSet.has(x))&&priorLayout.rows.length===978&&baselineLayout.rows.length===998&&same(baselineIds.filter(x=>!priorSet.has(x)),history.all_added_ids)&&history.all_added_ids.length===20&&natural.length===19&&same(history.all_added_ids.filter(x=>x!==acceptedBusySha),natural)&&history.all_added_ids.includes(acceptedBusySha))
 const changed=[];for(const oldRow of priorLayout.rows){const current=rowMap.get(oldRow.path);need(immutableKnownPackFreshnessMatches(oldRow,current,date(history.observed_end_at)));if(!same(oldRow,current))changed.push({path:oldRow.path,sha256:oldRow.sha256,before:oldRow.metadata,after:current.metadata})}need(changed.length===1&&same(changed,history.exact_known_pack_metadata_changes))
 for(const [commit,tree] of [[acceptedPriorSha,acceptedPriorTreeSha],[BASE_SHA,BASE_TREE]])need(live.call(OWNER_ROOT,['rev-list','--parents','-n1',commit])===commit+' '+TRANSPORT_PARENT_SHA&&live.call(OWNER_ROOT,['rev-parse',commit+'^{tree}'])===tree)
 const reach=live.call(OWNER_ROOT,['rev-list','--objects','--no-object-names',acceptedPriorSha,BASE_SHA,live.ownerToken],120000).split('\n');need(!reach.includes(acceptedBusySha)&&same(natural,history.all_added_ids.filter(x=>reach.includes(x))));runtime.validateReachableObjectIds(priorIds,[...reach,acceptedBusySha],baselineIds);runtime.validatePhysicalObjectPaths(priorLayout.rows,priorIds,baselineIds,baselineLayout.rows)
 const raw=read(compressedSha256),body=read(bodySha256),inf=zlib.inflateSync(raw,{info:true,maxOutputLength:1024*1024}),object=Buffer.concat([Buffer.from(`commit ${body.length}\0`),body]),busyPath=acceptedBusySha.slice(0,2)+'/'+acceptedBusySha.slice(2)
 need(inf.engine.bytesWritten===raw.length&&inf.buffer.equals(object)&&createHash('sha1').update(object).digest('hex')===acceptedBusySha&&same(rowMap.get(busyPath),{path:busyPath,metadata:history.actual_successful_busy_metadata,sha256:compressedSha256})&&history.actual_successful_busy_uuid==='5f94afee-1073-4566-8bb5-a05d75217fa4'&&body.toString().trim().endsWith(history.actual_successful_busy_uuid))
 native.validateBusyCommit(body.toString().trim(),acceptedBusySha,live.call(OWNER_ROOT,['rev-list','--parents','-n1',acceptedBusySha]),live.call(OWNER_ROOT,['cat-file','-t',acceptedBusySha]),BASE_SHA)
 // Independently retained exact three real staged blobs superseded solely by
 // the scanner-context correction and its mandatory policy/evidence rebind.
 const stageHoldSha256='9779f3cfe4c06b1a96819d03e023b64f9c063fdb1a63b600b4c7533686e8165a',stageIndexSha256='3367eaa4b232d57541ad6353b81ec416ec554a5c643e23cc0fe3b0768935c07d',stageGuardLogSha256='727728d0a3ba971a90420fa2b512895b0188c63557c810e3eab032c3b4e0bd7f'
 const heldAnchorBlobSha='370c4a31594091c1f04b082ec45150e40f23b729',heldPolicyBlobSha='a6e70b52e3b4b1d6fd8b0346412e2c668692c297',heldVerifierBlobSha='704cdf7f7d1d6938aa953ba900a2303e29affdc5'
 const stageHold=json(read(stageHoldSha256)),stageIndex=read(stageIndexSha256).toString('utf8').split('\0').filter(Boolean),stageGuard=read(stageGuardLogSha256).toString('utf8')
 need(stageHold.schema==='reviewed-v29-693161-guard-hold-three-stage-blobs-v1'&&stageHold.status==='ACTUAL_READ_ONLY_SOURCE_STAGE_HOLD_NO_TREE_OR_PUBLICATION'&&stageHold.source_sha===BASE_SHA&&stageHold.source_manifest_sha256==='d6786096c512fb3086653acd8af3255130f1ebec28a5494578e8d8df2ae95d61'&&stageHold.baseline_ids_sha256===idsSha256&&stageHold.baseline_layout_sha256===layoutSha256&&stageHold.actual_staged_index_raw_sha256===stageIndexSha256&&stageHold.actual_staged_index_entries===11839&&stageIndex.length===11839&&stageHold.guard_log_sha256===stageGuardLogSha256&&stageGuard.split('40-hex key literal').length===4&&stageHold.no_new_commit===true&&stageHold.no_source_mutation===true&&stageHold.no_object_mutation===true&&stageHold.release_authorized===false)
 const stageReview=json(read('5cb9b0f85964a0eebc229738020256f05d4d4b08f21918ccfd7ce8ff73fa3425'))
 need(stageReview.schema==='reviewed-v29-693161-guard-hold-three-stage-blobs-independent-v1'&&stageReview.status==='GO_ACTUAL_HISTORY_ONLY_EXACT_THREE_STAGE_BLOBS'&&stageReview.reviewed_by==='/root/be5523_runner_review'&&stageReview.prepared_by===stageHold.reviewed_by&&stageReview.source_sha===BASE_SHA&&stageReview.source_manifest_sha256===stageHold.source_manifest_sha256&&stageReview.original_projected_tree===stageHold.original_projected_tree&&stageReview.actual_capture_sha256===stageHoldSha256&&stageReview.actual_staged_index_raw_sha256===stageIndexSha256&&stageReview.actual_staged_index_entries===11839&&stageReview.actual_guard_log_sha256===stageGuardLogSha256&&stageReview.baseline_ids_sha256===idsSha256&&stageReview.baseline_layout_sha256===layoutSha256&&same(stageReview.selected_superseded_stage_blobs,stageHold.selected_superseded_stage_blobs)&&stageReview.all_three_absent_prior_exact_baseline===true&&stageReview.actual_live_stage_listing_exact===true&&stageReview.actual_live_head_unchanged===true&&stageReview.all_three_exact_stage0_mode100644===true&&stageReview.all_three_actual_loose_raw_metadata_and_sha256_verified===true&&stageReview.all_three_complete_zlib_and_git_blob_oid_and_body_verified===true&&stageReview.all_three_exact_original_projected_source_body===true&&stageReview.no_new_commit===true&&stageReview.source_mutation===false&&stageReview.object_mutation===false&&stageReview.generic_waiver===false&&stageReview.current_admission===false&&stageReview.release_authorized===false)
 const pins=[
 ['scripts/lib/reviewedNumericAcceptedOffAnchor693161.js',heldAnchorBlobSha,'d34ceb7b45dfd7c673a0409e8581863b778e1ae883422a0a24a1886a9aa1690c','64dba584d0573168c32cf61299a626e6a89657a49bf5f1f08f74e66730b3d9ba'],
 ['config/granular-numeric-policy.json',heldPolicyBlobSha,'6f09cf72f91481c435bdc68517313d16fcabac85f350eccf9264877da7ae6e95','d7b32f4e963b18ba9dce91c746a79f693e9a840b59bb01032355c718d05a030a'],
 ['scripts/lib/reviewedNumericOffOnlyCurrentTransition693161.js',heldVerifierBlobSha,'056daa8b343160e6838b069498f17ef32ea4fd453d92161660a43aac2a51b656','65b1628578bb5fc0fbd5711903e065ad0d1217003e86908c3e4c682e89ea41cf']]
 need(stageHold.selected_superseded_stage_blobs.length===pins.length)
 const stageExtraRows=[],stageExtraIds=[]
 for(let i=0;i<pins.length;i++){const [file,oid,rawDigest,bodyDigest]=pins[i],row=stageHold.selected_superseded_stage_blobs[i],rel=oid.slice(0,2)+'/'+oid.slice(2)
  need(row.file===file&&row.oid===oid&&row.path===rel&&row.sha256===rawDigest&&row.body_sha256===bodyDigest&&!currentSet.has(oid)&&!rowMap.has(rel)&&stageIndex.filter(x=>x===('100644 '+oid+' 0\t'+file)).length===1&&baselineLayout.dirs.some(x=>x.path===oid.slice(0,2)))
  const raw=read(rawDigest),inflated=zlib.inflateSync(raw,{info:true,maxOutputLength:1024*1024}),boundary=inflated.buffer.indexOf(0),body=inflated.buffer.subarray(boundary+1)
  need(inflated.engine.bytesWritten===raw.length&&createHash('sha1').update(inflated.buffer).digest('hex')===oid&&inflated.buffer.subarray(0,boundary).toString()===('blob '+body.length)&&hash(body)===bodyDigest&&row.metadata.size===raw.length&&row.metadata.uid===501&&row.metadata.gid===20&&row.metadata.links===1)
  stageExtraRows.push({path:rel,metadata:row.metadata,sha256:rawDigest});stageExtraIds.push(oid)
 }
 const historicalIds=[...baselineIds,...stageExtraIds].sort(),historicalLayout={...baselineLayout,rows:[...baselineLayout.rows,...stageExtraRows].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0)}
 runtime.validatePhysicalObjectPaths(baselineLayout.rows,baselineIds,historicalIds,historicalLayout.rows)
 return {baselineIds:historicalIds,baselineLayout:historicalLayout}
}
// These two unpublished siblings failed the descriptor check. Preserve their
// independently observed loose objects without admitting either as a release.
function validateDeclinedRows(ids,rows,actualMap){
 need(ids.length===40&&new Set(ids).size===40&&rows.length===ids.length)
 for(const [i,oid] of ids.entries()){
  const rel=oid.slice(0,2)+'/'+oid.slice(2)
  need(hex(oid,40)&&rows[i].path===rel&&same(rows[i],actualMap.get(rel)))
 }
}
function verifyDeclinedHistory(read,live,baselineIds,actualMap,currentSha,priorSha){
 const h=json(read('67f862f7454529a201d3b90ddd356f1bb8bd229b01bde524cdc3ae5a523ae134'))
 need(h.schema==='reviewed-v29-693161-declined-local-physical-history-v1'&&h.status==='GO_ACTUAL_HISTORY_ONLY_EXACT_TWO_DECLINED_LOCAL_COMMITS'&&h.reviewed_by==='/root/prior')
 need(h.source_sha===BASE_SHA&&h.source_tree===BASE_TREE&&h.remote_main===BASE_SHA&&h.actual_reference_sha256===REF_SHA256&&h.release_authorized===false&&h.current_admission===false&&h.generic_waiver===false)
 const roots=[h.prior_sha,h.final_sha]
 need(h.commits.length===2&&roots[0]!==roots[1]&&!roots.includes(currentSha)&&!roots.includes(priorSha))
 for(const [i,sha] of roots.entries()){
  const tree=i===0?h.prior_tree:h.final_tree
  need(same(h.commits[i],{sha,tree,parent:BASE_SHA}))
  need(live.call(OWNER_ROOT,['rev-list','--parents','-n1',sha])===sha+' '+BASE_SHA&&live.call(OWNER_ROOT,['rev-parse',sha+'^{tree}'])===tree)
 }
 const known=new Set(baselineIds)
 const ids=live.call(OWNER_ROOT,['rev-list','--objects','--no-object-names',...roots,'^'+BASE_SHA],120000).split('\n').filter(id=>!known.has(id)).sort()
 need(same(ids,h.actual_added_ids))
 validateDeclinedRows(ids,h.rows,actualMap)
 return ids
}
// Only fixed, reviewed profiles are instantiated below. Each one has its
// own live brand, so facts from one release cannot authorize another.
// The transport is a Git parent only. Never advance the accepted site here.
const recoveryScope=Object.freeze([
  '__tests__/scripts/reviewedNumericOffHistory.test.ts',
  '__tests__/scripts/reviewedOffHeldDeployment.test.ts',
  '__tests__/scripts/reviewedOffRecovery.test.ts',
  'config/granular-numeric-policy.json',
  'config/reviewed-numeric-dependency-transition.json',
  'docs/GRANULAR_NUMERIC_RELEASE.md',
  'openspec/changes/recover-off-deployment/.openspec.yaml',
  'openspec/changes/recover-off-deployment/design.md',
  'openspec/changes/recover-off-deployment/proposal.md',
  'openspec/changes/recover-off-deployment/specs/off-publication-history/spec.md',
  'openspec/changes/recover-off-deployment/tasks.md',
  'scripts/lib/granularNumericLineage.js',
  'scripts/lib/granularNumericReleasePolicy.js',
  'scripts/lib/granularPackingReplayReceipt.js',
  'scripts/lib/reviewedNumericDependencyContinuity5519.js',
  'scripts/lib/reviewedNumericDependencyTransition.js',
  'scripts/lib/reviewedNumericOffHistory.js',
  'scripts/lib/reviewedNumericOffOnlyCurrentTransition693161.js',
  'scripts/lib/reviewedOffHeldDeployment.js',
  'scripts/probe-off-only-recovery-registry.py',
  'scripts/run-pre-push-guards.js',
  'scripts/run-preflight-checks.js'
])
function checkRecoveryScope(paths){
 need(Array.isArray(paths)&&same(paths,recoveryScope))
 return true
}
function checkRecoveryAbsence(v){
 const held=require('./reviewedOffHeldDeployment')
 for(const [key,sha] of [['unpublished_absent',held.PARENT_SHA],['unpublished_prior_absent',held.PRIOR_SHA]]){
  need(same(v[key],{sha,receipt_exists:false,receipt_lexists:false,release_exists:false,release_lexists:false}))
 }
 return true
}
function createVerifier(profile,recover=false){
const chain=profile!==anchor
const SCHEMA=recover?profile.RECOVERY_SCHEMA:chain?profile.SCHEMA:'reviewed-numeric-dependency-transition-off-only-693161-v1'
const BASE_SHA=profile.ANCHOR_SHA,BASE_TREE=profile.ANCHOR_TREE,REF_SHA256=profile.REFERENCE_SHA256
const held=recover?require('./reviewedOffHeldDeployment'):null
const gitParent=recover?held.PARENT_SHA:BASE_SHA
const acceptedContexts=new WeakSet()
const schema=name=>'reviewed-off-only-'+(recover?'recovery':chain?'chain':'693161')+'-current-'+name+'-v1'
function recordShape(r,hold=false){need(exact(r,RECORD_KEYS)&&r.schema===SCHEMA&&r.task===5539&&r.base_sha===BASE_SHA&&r.base_tree===BASE_TREE&&r.reference_sha256===REF_SHA256);if(hold)need(r.proof_base_sha===null&&r.proof_base_tree===null&&r.current_proof_sha256===null);else need(hex(r.proof_base_sha,40)&&hex(r.proof_base_tree,40)&&hex(r.current_proof_sha256)&&r.proof_base_sha!==BASE_SHA&&r.proof_base_sha!==gitParent&&r.proof_base_sha!==held?.LOCAL_SHA&&r.proof_base_sha!==held?.RETRY_PRIOR_SHA&&r.proof_base_sha!==held?.RETRY_FINAL_SHA&&r.proof_base_sha!==TRANSPORT_PARENT_SHA&&r.proof_base_sha!==EARLIER_TRANSPORT_PARENT_SHA&&r.proof_base_sha!==MIDDLE_TRANSPORT_PARENT_SHA)}
// Shape-only helpers are deliberately separate from live protected authority.
function validateOffOnlyTransitionRecordShape(r,hold=false){recordShape(r,hold);return true}
function validateCurrentNativePhaseShape(env,cwd,candidate){need(hex(candidate,40)&&candidate!==BASE_SHA&&candidate!==gitParent&&candidate!==held?.LOCAL_SHA&&candidate!==held?.RETRY_PRIOR_SHA&&candidate!==held?.RETRY_FINAL_SHA&&candidate!==TRANSPORT_PARENT_SHA&&candidate!==EARLIER_TRANSPORT_PARENT_SHA&&candidate!==MIDDLE_TRANSPORT_PARENT_SHA);const hook=Object.hasOwn(env,'GIT_EXEC_PATH'),keys=Object.keys(env).filter(k=>['GIT_DIR','GIT_PREFIX','GIT_EXEC_PATH'].includes(k.toUpperCase())).sort();if(hook)need(same(keys,['GIT_EXEC_PATH'])&&env.GIT_EXEC_PATH===GIT_EXEC&&env.MT_PRE_PUSH_REQUIRED==='1'&&env.MT_PRE_PUSH_RANGES===`\n${gitParent} ${gitParent} ${candidate}`&&cwd===OWNER_ROOT);else need(keys.length===0&&env.MT_PRE_PUSH_REQUIRED!=='1'&&!env.MT_PRE_PUSH_RANGES);return hook}
function safeEnvironment(candidate){const env=process.env,hook=validateCurrentNativePhaseShape(env,process.cwd(),candidate);if(hook)old.verifyActualGitPath(env,true);const ordinary={...env,PATH:hook?old.isolatedChildPath(env.PATH):env.PATH};delete ordinary.GIT_EXEC_PATH;old.verifyActualGitPath(ordinary,false);return {hook,safe:old.isoGitSafeEnvironment(ordinary)}}
function verifyLiveSource({root,sourceSha,sourceTree,p}){
  const {hook,safe}=safeEnvironment(sourceSha),call=(r,args,timeout=30000)=>execFileSync(SYSTEM_GIT,args,{cwd:r,env:safe,timeout,maxBuffer:32*1024*1024,stdio:['ignore','pipe','pipe']}).toString().trim()
  const n=p.native_context,lease=p.owner_lease;need(exact(n,['owner_root','canonical_root','common_git_dir','owner_git_dir','owner_token','origin','root_identities','hooks'])&&n.owner_root===OWNER_ROOT&&n.canonical_root===CANONICAL&&n.common_git_dir===COMMON_GIT&&n.owner_git_dir===OWNER_GIT&&n.origin===ORIGIN&&hex(n.owner_token,40))
  need([OWNER_ROOT,CANONICAL,DEPLOY_ROOT].includes(root)&&(!hook||root===OWNER_ROOT));const deploy=root===DEPLOY_ROOT,roots=[OWNER_ROOT,CANONICAL,COMMON_GIT,OWNER_GIT,...(deploy?[DEPLOY_ROOT,DEPLOY_GIT]:[])],before=roots.map(rootIdentity);need(same(before.slice(0,4).map(x=>x.slice(0,5)),n.root_identities))
  const verifyOrigin=r=>execFileSync(process.execPath,['-e','require(process.argv[1]).verifyIsolatedOrigin(process.argv[2],process.argv[3])',require.resolve('./reviewedNumericC67UaRecovery'),r,ORIGIN],{cwd:r,env:native.verifierChildEnvironment(safe),timeout:120000,maxBuffer:16384,stdio:['ignore','pipe','pipe']})
  const rootFiles=()=>{need(owned(path.join(OWNER_ROOT,'.git')).toString()===`gitdir: ${OWNER_GIT}\n`&&owned(path.join(OWNER_GIT,'commondir')).toString()==='../..\n'&&owned(path.join(OWNER_GIT,'gitdir')).toString()===`${OWNER_ROOT}/.git\n`&&owned(path.join(OWNER_GIT,'HEAD')).toString()===sourceSha+'\n')
    const leaseFile=path.join(OWNER_GIT,'refs/worktree/release-owner');need(owned(leaseFile).toString()===n.owner_token+'\n'&&same(meta(fs.lstatSync(leaseFile)),lease.lease_metadata))
    need(exact(lease,['owner_pid','owner_start_identity','owner_process_cwd','lease_metadata','observed_at'])&&Number.isSafeInteger(lease.owner_pid)&&lease.owner_pid>1&&lease.owner_process_cwd===OWNER_ROOT)
    const ps=execFileSync('/bin/ps',['-p',String(lease.owner_pid),'-o','uid=,lstart='],{env:{PATH:'/usr/bin:/bin:/usr/sbin:/sbin',LANG:'C',LC_ALL:'C'},encoding:'utf8'}).trim().split(/\s+/);need(ps[0]==='501'&&ps.slice(1).join(' ')===lease.owner_start_identity)
    const cwd=execFileSync('/usr/sbin/lsof',['-a','-p',String(lease.owner_pid),'-d','cwd','-Fn'],{env:{PATH:'/usr/bin:/bin:/usr/sbin:/sbin',LANG:'C',LC_ALL:'C'},encoding:'utf8'}).split('\n').filter(l=>l.startsWith('n'));need(same(cwd,['n'+OWNER_ROOT]))
    if(deploy)need(owned(path.join(DEPLOY_ROOT,'.git')).toString()===`gitdir: ${DEPLOY_GIT}\n`&&owned(path.join(DEPLOY_GIT,'commondir')).toString()==='../..\n'&&owned(path.join(DEPLOY_GIT,'gitdir')).toString()===`${DEPLOY_ROOT}/.git\n`&&owned(path.join(DEPLOY_GIT,'HEAD')).toString()===sourceSha+'\n')
    for(const r of [OWNER_ROOT,CANONICAL,...(deploy?[DEPLOY_ROOT]:[])]){need(call(r,['rev-parse','HEAD'])===sourceSha&&call(r,['rev-parse','HEAD^{tree}'])===sourceTree&&call(r,['rev-list','--parents','-n1','HEAD'])===sourceSha+' '+gitParent&&call(r,['status','--porcelain=v1','--untracked-files=all'])===''&&call(r,['rev-parse','--path-format=absolute','--git-common-dir'])===COMMON_GIT&&call(r,['--exec-path'])===GIT_EXEC);verifyOrigin(r);for(const k of ['pre-commit','pre-push']){const f=path.join(r,'githooks',k);need((fs.lstatSync(f).mode&0o111)!==0&&hash(owned(f))===n.hooks[k])}}
    need(call(OWNER_ROOT,['rev-parse','--verify','refs/worktree/release-owner'])===n.owner_token&&call(OWNER_ROOT,['rev-parse','--path-format=absolute','--git-dir'])===OWNER_GIT);if(deploy)need(call(DEPLOY_ROOT,['rev-parse','--path-format=absolute','--git-dir'])===DEPLOY_GIT);need(same(before,roots.map(rootIdentity)))}
  const refs=()=>{const text=call(OWNER_ROOT,['-c','http.followRedirects=false','ls-remote','--refs','origin','refs/release/owner','refs/release/busy','refs/heads/main']);const rows=text.split('\n').map(l=>l.split('\t'));need([2,3].includes(rows.length)&&rows.every(x=>x.length===2&&hex(x[0],40)&&['refs/release/owner','refs/release/busy','refs/heads/main'].includes(x[1]))&&new Set(rows.map(x=>x[1])).size===rows.length);const map=Object.fromEntries(rows.map(([sha,ref])=>[ref,sha]));need(map['refs/release/owner']===n.owner_token&&[gitParent,sourceSha].includes(map['refs/heads/main']));const busy=map['refs/release/busy'],busyFile=path.join(OWNER_GIT,'refs/worktree/release-busy');if(hook)need(map['refs/heads/main']===gitParent&&busy===undefined);if(process.env.DEPLOY==='1')need(map['refs/heads/main']===sourceSha&&busy!==undefined);if(busy!==undefined){need(!hook&&map['refs/heads/main']===sourceSha&&busy!==sourceSha&&busy!==n.owner_token&&owned(busyFile).toString()===busy+'\n'&&call(OWNER_ROOT,['rev-parse','--verify','refs/worktree/release-busy'])===busy);native.validateBusyCommit(call(OWNER_ROOT,['cat-file','-p',busy]),busy,call(OWNER_ROOT,['rev-list','--parents','-n1',busy]),call(OWNER_ROOT,['cat-file','-t',busy]),sourceSha);for(const file of ['scripts/deploy-prod.sh','scripts/release-queue.js'])need(call(OWNER_ROOT,['hash-object','--no-filters',path.join(OWNER_ROOT,file)])===call(OWNER_ROOT,['rev-parse',`${BASE_SHA}:${file}`]))}else absent(busyFile);return text}
  rootFiles();const first=refs(),liveRefs=Object.fromEntries(first.split('\n').map(l=>l.split('\t').reverse()));return {call,finalCheck(){rootFiles();need(refs()===first)},ownerToken:n.owner_token,busyToken:liveRefs['refs/release/busy']}
}
// Actual new successful baseline must be independently captured before source binding.
function verifyPublishedObjects(read,live,baselineIds,declined,actualMap,currentSha,priorSha){
 const retained=new Set([...baselineIds,...declined]), additions=[]
 let parent=anchor.ANCHOR_SHA
 for(const pin of profile.roster){
  const h=json(read(pin.objects)),review=json(read(pin.independent))
  need(review.status==='GO_ACTUAL_HISTORY_ONLY'&&review.source_sha===pin.sourceSha&&review.source_tree===pin.tree&&review.reviewed_by&&review.reviewed_by!==h.reviewed_by&&review.actual_capture_sha256===pin.objects&&review.release_authorized===false&&review.current_admission===false)
  need(h.source_sha===pin.sourceSha&&h.source_tree===pin.tree&&h.parent_sha===parent&&h.prior_sha===pin.priorSha&&h.prior_tree===pin.priorTree)
  need(h.release_authorized===false&&h.all_added_oids_verified===true&&h.all_nonbusy_additions_reachable===true&&same(h.unexplained_added_ids,[]))
  need(![currentSha,priorSha].includes(pin.sourceSha)&&![currentSha,priorSha].includes(pin.priorSha))
  const natural=live.call(OWNER_ROOT,['rev-list','--objects','--no-object-names',pin.sourceSha,pin.priorSha,'^'+parent],120000).split('\n').filter(x=>!retained.has(x)).sort()
  const busy=h.actual_successful_busy_sha
  need(!retained.has(busy)&&!natural.includes(busy)&&hex(busy,40))
  const body=read(h.actual_successful_busy_raw_body_sha256)
  need(live.call(OWNER_ROOT,['cat-file','-p',busy])===body.toString().trim())
  native.validateBusyCommit(body.toString().trim(),busy,live.call(OWNER_ROOT,['rev-list','--parents','-n1',busy]),live.call(OWNER_ROOT,['cat-file','-t',busy]),pin.sourceSha)
  const added=[...natural,busy].sort()
  need(same(added,h.all_added_ids)&&same(natural,json(read(h.actual_natural_reachable_new_ids_sha256))))
  for(const id of added){retained.add(id);additions.push(id)}
  const layout=json(read(h.actual_object_layout_sha256))
  need(same([...retained].sort(),json(read(h.actual_object_ids_sha256)))&&retained.size===h.actual_object_count&&layout.rows.length===h.actual_physical_rows)
  for(const row of layout.rows)need(immutableKnownPackFreshnessMatches(row,actualMap.get(row.path)))
  const busyRow=actualMap.get(busy.slice(0,2)+'/'+busy.slice(2))
  need(busyRow.sha256===h.actual_successful_busy_raw_compressed_sha256&&same(busyRow.metadata,h.actual_successful_busy_metadata))
  const reachable=tree=>live.call(OWNER_ROOT,['rev-list','--objects','--no-object-names',tree,'^'+pin.sourceSha],120000).split('\n').filter(x=>!retained.has(x)).sort()
  const replay=pin===profile.roster[0]&&(recover||profile.replaysRecovery(OWNER_ROOT))
  const transport=replay?require('./reviewedOffHeldDeployment'):null
  const historicalMap=replay?transport.beforeLocalAttempt(read):actualMap
  const context={currentSha,priorSha,git:args=>live.call(OWNER_ROOT,args,120000),packMatches:immutableKnownPackFreshnessMatches}
  for(const id of profile.heldAfterFirst(pin,h,read,reachable,historicalMap,context)){need(!retained.has(id));retained.add(id);additions.push(id)}
  parent=pin.sourceSha
  if(replay){
   const inputs={
    read,git:args=>live.call(OWNER_ROOT,args,120000),retained,actualMap,
    packMatches:immutableKnownPackFreshnessMatches,canonicalRoot:CANONICAL,
   }
   const ids=transport.verifyHeldDeployment({...inputs,actualMap:historicalMap})
   need(ids.length===19)
   for(const id of ids){need(!retained.has(id));retained.add(id);additions.push(id)}
   const local=transport.verifyLocalAttempt(inputs,historicalMap)
   need(local.length===34)
   for(const id of local){need(!retained.has(id));retained.add(id);additions.push(id)}
   const replayPin=recover?{priorSha,sourceSha:currentSha}:profile.roster[1]
   const retry=transport.verifyRetries(inputs,replayPin.priorSha,replayPin.sourceSha)
   for(const id of retry){need(!retained.has(id));retained.add(id);additions.push(id)}
   parent=transport.PARENT_SHA
  }
 }
 if(recover)need(parent===gitParent)
 return additions
}
function verifyActualCurrentObjectClosure({read,live,currentSha,priorSha}){
 // Exact actual independently reviewed post-success physical baseline.
 const {baselineIds,baselineLayout}=verifyActualAccepted693161Baseline({read,live})
 const actualIds=live.call(CANONICAL,['cat-file','--batch-all-objects','--unordered','--batch-check=%(objectname)'],120000).split('\n').sort();need(live.call(CANONICAL,['for-each-ref','--format=%(refname)','refs/replace'])==='');const roots=[currentSha,priorSha,live.ownerToken,...(live.busyToken?[live.busyToken]:[])],reach=[...new Set(live.call(OWNER_ROOT,['rev-list','--objects','--no-object-names',...roots],120000).split('\n'))]
 const actual=objectLayout(true),actualMap=new Map(actual.rows.map(x=>[x.path,x]))
 const declined=verifyDeclinedHistory(read,live,baselineIds,actualMap,currentSha,priorSha)
 const published=chain?verifyPublishedObjects(read,live,baselineIds,declined,actualMap,currentSha,priorSha):[]
 runtime.validateReachableObjectIds(baselineIds,[...new Set([...reach,...declined,...published])],actualIds)
 runtime.validatePhysicalObjectPaths(baselineLayout.rows,baselineIds,actualIds,actual.rows);const packFreshnessObservations=[];for(const x of baselineLayout.rows){const current=actualMap.get(x.path);need(immutableKnownPackFreshnessMatches(x,current));if(!same(x,current))packFreshnessObservations.push(Object.freeze({before:Object.freeze(x),after:Object.freeze(current),causal_claim:false}))}
 const known=new Set(baselineIds),extraIds=actualIds.filter(x=>!known.has(x)),actualDirs=new Set(baselineLayout.dirs.map(x=>x.path));for(const oid of extraIds){const rel=oid.slice(0,2)+'/'+oid.slice(2),row=actualMap.get(rel);actualDirs.add(oid.slice(0,2));const b=fs.readFileSync(path.join(COMMON_GIT,'objects',rel));need(row&&hash(b)===row.sha256&&same(row.metadata,objectMetadata(fs.lstatSync(path.join(COMMON_GIT,'objects',rel)))));const inf=zlib.inflateSync(b,{info:true,maxOutputLength:64*1024*1024});need(inf.engine.bytesWritten===b.length&&createHash('sha1').update(inf.buffer).digest('hex')===oid);const n=inf.buffer.indexOf(0),head=inf.buffer.subarray(0,n).toString();need(/^(?:blob|tree|commit|tag) [0-9]+$/.test(head)&&Number(head.split(' ')[1])===inf.buffer.length-n-1)}
 need(same([...actualDirs].sort(),actual.dirs.map(x=>x.path).sort()));live.call(CANONICAL,['fsck','--full','--strict','--no-reflogs'],300000);const second=objectLayout(false);need(same(actual.dirs,second.dirs)&&same(actual.rows.map(({path,metadata})=>({path,metadata})),second.rows));return Object.freeze(packFreshnessObservations)
}
function validateAcceptedInstallOriginShape(install,original){need(install.exit_code===0&&install.source_sha===original.proof_base_sha&&install.source_tree===original.proof_base_tree&&install.dependency_root===path.join(CANONICAL,'node_modules'));return true}
function validateActualAuditCommandShape(audit,rawArgv,strictArgv,proof,evidence){
 need(exact(audit,['schema','source_sha','source_tree','raw_sha256','strict_log_sha256','strict_exit_sha256','raw_argv_sha256','strict_argv_sha256','raw_stderr_sha256','strict_stderr_sha256','raw_exit_code','strict_exit_code','raw_started_at','raw_finished_at','strict_started_at','strict_finished_at'])&&audit.schema===schema('audit-command')&&audit.source_sha===proof.source_sha&&audit.source_tree===proof.source_tree&&audit.raw_sha256===evidence.audit_raw&&audit.strict_log_sha256===evidence.audit_log&&audit.strict_exit_sha256===evidence.audit_exit&&audit.raw_exit_code===6&&audit.strict_exit_code===0&&[audit.raw_argv_sha256,audit.strict_argv_sha256,audit.raw_stderr_sha256,audit.strict_stderr_sha256].every(x=>hex(x)))
 need(same(rawArgv,{cwd:CANONICAL,argv:['yarn','audit','--json']})&&same(strictArgv,{cwd:CANONICAL,argv:['node','scripts/yarn-audit-high.js']}));return true
}
function currentAudit(raw,oldRaw){
  const parse=b=>b.toString('utf8').trimEnd().split('\n').map(l=>JSON.parse(l));const a=parse(raw),b=parse(oldRaw)
  need(a.length>0&&same(a.map(x=>canonical(x).toString()).sort(),b.map(x=>canonical(x).toString()).sort()))
  const result=require('../yarn-audit-high').evaluateSuccessfulAudit(raw.toString('utf8'));need(result.exitCode===0)
}
function verifyCurrentOffOnlyDependencyContext({root,canonicalRoot,currentSha,currentBinding}){
  need(canonicalRoot===CANONICAL&&root===fs.realpathSync(root)&&hex(currentSha,40)&&currentSha!==BASE_SHA&&currentSha!==TRANSPORT_PARENT_SHA&&currentSha!==EARLIER_TRANSPORT_PARENT_SHA&&currentSha!==MIDDLE_TRANSPORT_PARENT_SHA&&currentBinding?.bound===true&&hash(currentBinding.referenceBytes)===REF_SHA256)
  const {safe}=safeEnvironment(currentSha),call=(r,args,timeout=30000)=>execFileSync(SYSTEM_GIT,args,{cwd:r,env:safe,timeout,maxBuffer:32*1024*1024,stdio:['ignore','pipe','pipe']}).toString().trim(),show=(r,sha,file)=>execFileSync(SYSTEM_GIT,['show',`${sha}:${file}`],{cwd:r,env:safe,timeout:30000,maxBuffer:32*1024*1024,stdio:['ignore','pipe','pipe']})
  const actualBinding=policy.validateCommittedPolicyAt(root,currentSha);need(actualBinding.referenceBytes.equals(currentBinding.referenceBytes)&&actualBinding.policyBytes.equals(currentBinding.policyBytes));const sourceTree=call(root,['rev-parse','HEAD^{tree}']);need(call(root,['rev-parse','HEAD'])===currentSha&&hex(sourceTree,40)&&call(root,['rev-list','--parents','-n1','HEAD'])===currentSha+' '+gitParent)
  const recordBytes=show(root,currentSha,FILE),r=json(recordBytes);recordShape(r);const priorRecord=json(show(root,r.proof_base_sha,FILE));recordShape(priorRecord,true)
  need(call(root,['rev-list','--parents','-n1',r.proof_base_sha])===r.proof_base_sha+' '+gitParent&&call(root,['rev-parse',`${r.proof_base_sha}^{tree}`])===r.proof_base_tree)
  const priorBinding=policy.validateCommittedPolicyAt(root,r.proof_base_sha);need(priorBinding.referenceBytes.equals(currentBinding.referenceBytes))
  const bridgePaths=call(root,['diff','--name-only','--no-renames',r.proof_base_sha,currentSha]).split('\n').sort();need(same(bridgePaths,[POL,FILE].sort()))
  const scope=call(root,['diff','--name-only','--no-renames',gitParent,currentSha]).split('\n').sort(),priorScope=call(root,['diff','--name-only','--no-renames',gitParent,r.proof_base_sha]).split('\n').sort();need(same(scope,priorScope)&&scope.includes(FILE)&&scope.includes(POL))
  if(recover){
   checkRecoveryScope(scope)
   need(currentSha!==held.LOCAL_SHA&&r.proof_base_sha!==held.LOCAL_SHA)
   const amended=call(root,['diff','--name-only','--no-renames',held.RETRY_PRIOR_SHA,r.proof_base_sha]).split('\n')
   need(same(amended,['__tests__/scripts/reviewedOffHeldDeployment.test.ts','config/granular-numeric-policy.json','scripts/lib/reviewedNumericOffOnlyCurrentTransition693161.js','scripts/lib/reviewedOffHeldDeployment.js','scripts/probe-off-only-recovery-registry.py']))
   for(const sha of [currentSha,r.proof_base_sha]){
    const files=call(root,['ls-tree','-r',sha,'--',...scope]).split('\n')
    need(files.length===scope.length&&files.every(row=>/^100644 blob [0-9a-f]{40}\t/.test(row)))
   }
  }
  const originalRaw=show(root,oldAnchor.ANCHOR_SHA,FILE);need(hash(originalRaw)===ORIGINAL_TRANSITION_SHA256);const original=json(originalRaw),origDependency=original.dependency
  const descriptor=json(currentBinding.referenceBytes);require('./granularNumericLineage').offOnlyDescriptorShape(descriptor)
  const historicalBinding=policy.validateCommittedPolicyAt(root,BASE_SHA)
  const acceptedAnchor=chain?profile.verifyHistory({root,canonicalRoot,currentSha,descriptor,recovery:recover}):anchor.verifyAcceptedOffAnchor693161({root,canonicalRoot,history:anchor.TRANSPORT_CHAIN,previousSha:anchor.BASE_SHA,currentSha:BASE_SHA,currentBinding:historicalBinding,descriptor}),historicalAnchor=acceptedAnchor.historicalAnchor
  const dir=path.join(canonicalRoot,'.codex-temp/deploy/dependency-transitions'),read=(d,max=128*1024*1024,empty=false)=>runtime.readRawEvidence(dir,d,max,empty)
  const p=json(read(r.current_proof_sha256));need(exact(p,['schema','source_sha','source_tree','base_sha','base_tree','reference_sha256','scope_sha256','native_context','owner_lease','fresh_window','evidence','backend_command_pins'])&&p.schema===schema('dependency-proof')&&p.source_sha===r.proof_base_sha&&p.source_tree===r.proof_base_tree&&p.base_sha===BASE_SHA&&p.base_tree===BASE_TREE&&p.reference_sha256===REF_SHA256&&p.scope_sha256===hash(Buffer.from(JSON.stringify(scope))))
  const live=verifyLiveSource({root,sourceSha:currentSha,sourceTree,p});const w=p.fresh_window;need(exact(w,['observed_start_at','observed_end_at','reviewed_at','expires_at']));const start=date(w.observed_start_at),end=date(w.observed_end_at),reviewed=date(w.reviewed_at),expires=date(w.expires_at);need(start<end&&end<=reviewed&&reviewed-end<=600000&&expires-reviewed===3600000&&Date.now()>=reviewed&&Date.now()<expires&&date(p.owner_lease.observed_at)>=start&&date(p.owner_lease.observed_at)<=end)
  const evidence=p.evidence;need(exact(evidence,['accepted_install_origin','accepted_install_inventory','inventory_before','inventory_after','audit_raw','audit_log','audit_exit','audit_command','registry_before','registry_after','backend_tracking','independent_review'])&&Object.values(evidence).every(x=>hex(x)))
  need(evidence.accepted_install_origin===original.evidence.install_lifecycle&&evidence.accepted_install_inventory===original.evidence.raw_final_after)
  const independent=json(read(evidence.independent_review));const body={...p,evidence:Object.fromEntries(Object.entries(evidence).filter(([k])=>k!=='independent_review'))}
  need(exact(independent,['schema','status','source_sha','source_tree','scope_sha256','binding_sha256','prepared_by','reviewed_by','reviewed_at','no_publication_claim'])&&independent.schema===schema('dependency-independent')&&independent.status==='PASS_ACTUAL_CURRENT_OBSERVATION_ONLY'&&independent.source_sha===p.source_sha&&independent.source_tree===p.source_tree&&independent.scope_sha256===p.scope_sha256&&independent.binding_sha256===hash(canonical(body))&&independent.reviewed_at===w.reviewed_at&&typeof independent.reviewed_by==='string'&&independent.reviewed_by!==independent.prepared_by&&independent.no_publication_claim===true)
  const pointer=owned(path.join(dir,`off-only-current-final-${currentSha}.sha256`),65,true).toString();need(/^[a-f0-9]{64}\n$/.test(pointer));const finalReceipt=json(read(pointer.trim()));
  need(exact(finalReceipt,['schema','status','prior_sha','prior_tree','final_sha','final_tree','final_transition_sha256','current_proof_sha256','prior_review_sha256','owner_token','remote_main','reviewed_by','prepared_by','observed_at','no_publication_claim'])&&finalReceipt.schema===schema('final-source-independent')&&finalReceipt.status==='PASS_ACTUAL_FINAL_SOURCE_OBSERVATION_ONLY'&&finalReceipt.prior_sha===p.source_sha&&finalReceipt.prior_tree===p.source_tree&&finalReceipt.final_sha===currentSha&&finalReceipt.final_tree===sourceTree&&finalReceipt.final_transition_sha256===hash(recordBytes)&&finalReceipt.current_proof_sha256===r.current_proof_sha256&&finalReceipt.prior_review_sha256===evidence.independent_review&&finalReceipt.owner_token===live.ownerToken&&finalReceipt.remote_main===gitParent&&finalReceipt.reviewed_by===independent.reviewed_by&&finalReceipt.prepared_by===independent.prepared_by&&date(finalReceipt.observed_at)>=reviewed&&date(finalReceipt.observed_at)<expires&&finalReceipt.no_publication_claim===true)
  const install=json(read(evidence.accepted_install_origin)),oldInv=json(read(evidence.accepted_install_inventory));validateAcceptedInstallOriginShape(install,original)
  const before=json(read(evidence.inventory_before)),after=json(read(evidence.inventory_after));for(const x of [before,after])need(exact(x,['schema','source_sha','source_tree','observed_at','inventory'])&&x.schema===schema('install-equivalence-observation')&&x.source_sha===p.source_sha&&x.source_tree===p.source_tree&&date(x.observed_at)>=start&&date(x.observed_at)<=end&&same(x.inventory,oldInv.inventory));need(date(before.observed_at)<date(after.observed_at)&&evidence.inventory_before!==evidence.inventory_after)
  // The original install retains its original source identity. The current
  // source only obtains equality after full actual readback of its same root.
  const deps=path.join(CANONICAL,'node_modules');need(fs.realpathSync(path.join(root,'node_modules'))===deps);runtime.verifyActualInventory(deps,after.inventory,hash(canonical(after.inventory)))
  const pkg=json(show(root,BASE_SHA,'package.json')),post=(pkg.scripts?.postinstall||'').matchAll(/node\s+(?:\.\/)?(scripts\/[\w./-]+\.js)/g),inputs=['package.json','yarn.lock','scripts/yarn-audit-accepted.json','scripts/yarn-audit-high.js','config/bundle-growth-policy.json','config/bundle-budget.json','scripts/deploy-target.sh','scripts/deploy-prod.sh','scripts/release-queue.js','scripts/guard-env-secrets.js','scripts/run-fast-scope-checks.js','githooks/pre-commit','githooks/pre-push',...Array.from(post,m=>m[1])]
  for(const file of inputs)need(show(root,currentSha,file).equals(show(root,BASE_SHA,file)));need(call(root,['ls-tree','-r',BASE_SHA,'--','patches'])===call(root,['ls-tree','-r',currentSha,'--','patches']))
  for(const file of inputs)need(fs.readFileSync(path.join(root,file)).equals(show(root,currentSha,file)))
  need(hash(show(root,currentSha,'yarn.lock'))===origDependency.new_lock_sha256&&hash(show(root,currentSha,'config/bundle-growth-policy.json'))===origDependency.new_growth_sha256&&hash(fs.readFileSync(path.join(deps,'.yarn-integrity')))===origDependency.new_integrity_sha256&&require('./metroCacheInputs').getToolchainRevision(root)===origDependency.new_context_toolchain)
  need(process.version==='v'+VALID_VERSIONS.node&&process.versions.zlib===VALID_VERSIONS.zlib&&process.versions.brotli===VALID_VERSIONS.brotli);for(const k of ['expo','metro'])need(json(fs.readFileSync(path.join(deps,k,'package.json'))).version===VALID_VERSIONS[k])
  const report=hash(JSON.stringify({versions:VALID_VERSIONS,lockfile:{name:'yarn.lock',fingerprint:origDependency.new_lock_sha256}}));need(report===origDependency.new_report_toolchain)
  const audit=json(read(evidence.audit_command));validateActualAuditCommandShape(audit,json(read(audit.raw_argv_sha256)),json(read(audit.strict_argv_sha256)),p,evidence);read(audit.raw_stderr_sha256,1024*1024,true);need(read(audit.strict_stderr_sha256,1024*1024,true).length===0)
  const auditTimes=[audit.raw_started_at,audit.raw_finished_at,audit.strict_started_at,audit.strict_finished_at].map(date);need(auditTimes.every((t,i)=>t>=start&&t<=end&&(!i||t>=auditTimes[i-1])));need(read(evidence.audit_exit).toString()==='0\n'&&read(evidence.audit_log).toString().includes('yarn audit: OK (high/critical: 0, moderate: 38, low: 1)'));currentAudit(read(evidence.audit_raw),read(original.evidence.audit_raw))
  const registry=[evidence.registry_before,evidence.registry_after].map(d=>json(read(d)));need(evidence.registry_before!==evidence.registry_after)
  for(const v of registry){
    let retryBinding
    if(recover){
     checkRecoveryAbsence(v)
     retryBinding=held.retryPrefix(v.retry_history,p.source_sha,currentSha,read).binding
     const head=owned(path.join(dir,'off-only-retry-history-'+p.source_sha+'.sha256'),65,true)
     need(head.toString()===v.retry_history.head_sha256+'\n')
    }
    need(exact(v,['schema','observed_at','current_sha','client_marker_sha256','backend_sha','publication_helper_sha256','accepted_release','candidate_absent',...(recover?['unpublished_absent','unpublished_prior_absent','retry_history']:[]),'transport_parent_absent','transport_ancestor_absent','transport_earlier_ancestor_absent','actual_command_sha256'])&&v.schema===schema('registry')&&v.current_sha===BASE_SHA&&v.client_marker_sha256===descriptor.published_marker_sha256&&v.backend_sha===runtime.BE_SHA&&v.publication_helper_sha256===runtime.HELPER_SHA256&&date(v.observed_at)>=start&&date(v.observed_at)<=end)
    need(exact(v.accepted_release,['sha','state','mode','receipt_exists','release_exists','publication','receipt_sha256'])&&v.accepted_release.sha===BASE_SHA&&v.accepted_release.state==='finalized'&&v.accepted_release.mode==='code'&&v.accepted_release.receipt_exists===true&&v.accepted_release.release_exists===true&&v.accepted_release.publication===(chain?profile.publication:'b5c55d664eedb8df11b8b553e7e3d6f6')&&hex(v.accepted_release.receipt_sha256));const acceptedReceipt=json(read(v.accepted_release.receipt_sha256));need(acceptedReceipt.sha===BASE_SHA&&acceptedReceipt.state==='finalized'&&acceptedReceipt.mode==='code'&&acceptedReceipt.schema_version===2&&acceptedReceipt.previous===profile.BASE_SHA&&acceptedReceipt.restore===profile.BASE_SHA&&acceptedReceipt.publication===v.accepted_release.publication&&acceptedReceipt.previous_client==='../web-ssr/current/client'&&acceptedReceipt.restore_client==='../web-ssr/current/client')
    need(same(v.candidate_absent,{sha:p.source_sha,receipt_exists:false,receipt_lexists:false,release_exists:false,release_lexists:false})&&same(v.transport_parent_absent,{sha:TRANSPORT_PARENT_SHA,receipt_exists:false,receipt_lexists:false,release_exists:false,release_lexists:false})&&same(v.transport_ancestor_absent,{sha:MIDDLE_TRANSPORT_PARENT_SHA,receipt_exists:false,receipt_lexists:false,release_exists:false,release_lexists:false})&&same(v.transport_earlier_ancestor_absent,{sha:EARLIER_TRANSPORT_PARENT_SHA,receipt_exists:false,receipt_lexists:false,release_exists:false,release_lexists:false}));const cmd=json(read(v.actual_command_sha256));need(exact(cmd,['schema','argv_sha256','stdin_probe_sha256','stdout_sha256','stderr_sha256','exit_code','started_at','finished_at'])&&cmd.schema===schema('registry-command')&&cmd.exit_code===0&&date(cmd.started_at)>=start&&date(cmd.finished_at)<=end&&date(cmd.started_at)<=date(cmd.finished_at));
    const template=show(root,currentSha,recover?'scripts/probe-off-only-recovery-registry.py':chain?'scripts/probe-off-only-current-registry.py':'scripts/probe-off-only-693161-current-registry.py').toString('utf8');if(recover)need(hash(Buffer.from(template))==='8909669786e9b23e0e0111d43720e635b2caa6a215c79d42b72eba1855842a66');need(template.split('__ACTUAL_PRIOR_SHA__').length===2);const source=template.replace('__ACTUAL_PRIOR_SHA__',p.source_sha)
    if(recover)need(source.split('__ACTUAL_RETRY_PREFIX__').length===2)
    const bound=Buffer.from(recover?source.replace('__ACTUAL_RETRY_PREFIX__',retryBinding):source);need(hash(bound)===cmd.stdin_probe_sha256&&read(cmd.stdin_probe_sha256).equals(bound));const argv=json(read(cmd.argv_sha256));const sshScriptSha256='e10729619474d9de49a368605055d5038b0a13350a1fc59121f5056921727414',envDeploySha256='af3811e72c713ff17c19b1d898f4417289f909101ac234ee9232ad64520f1083';need(exact(argv,['cwd','argv','stdin_probe_sha256','approved_env_path','approved_env_sha256','prior_env_receipt_sha256'])&&argv.cwd===OWNER_ROOT&&argv.stdin_probe_sha256===cmd.stdin_probe_sha256&&argv.approved_env_path===path.join(path.dirname(path.dirname(CANONICAL)),'metravel2/.env.deploy')&&argv.approved_env_sha256===envDeploySha256&&hash(owned(argv.approved_env_path,8192))===envDeploySha256&&same(argv.prior_env_receipt_sha256,['c424b6bcc5dbc44f352a6ac7983a7fcfcfc0825f54b9ff05669c80c170f8ba08','7256f344a169ee531eec1a34c7e844b7711440015ee5cd2d9a59d4c3db615952'])&&argv.argv.length===5&&argv.argv[0]==='/bin/bash'&&argv.argv[1]==='-c'&&hash(Buffer.from(argv.argv[2]))===sshScriptSha256&&argv.argv[3]==='verified-env-fd'&&/^\d+$/.test(argv.argv[4]));
    const envStat=fs.lstatSync(argv.approved_env_path),envIdentity={dev:envStat.dev,gid:envStat.gid,ino:envStat.ino,mode:envStat.mode&0o777,sha256:envDeploySha256,size:envStat.size,uid:envStat.uid};for(const d of argv.prior_env_receipt_sha256){const oldEnv=json(read(d)).value.env['.env.deploy'];need(same(oldEnv.source_before,envIdentity)&&same(oldEnv.source_after,envIdentity))}
    const observed=json(read(cmd.stdout_sha256));need(typeof observed.accepted_receipt_base64==='string'&&Buffer.from(observed.accepted_receipt_base64,'base64').equals(read(v.accepted_release.receipt_sha256))&&same(Object.fromEntries(Object.entries(observed).filter(([k])=>k!=='accepted_receipt_base64')),Object.fromEntries(Object.entries(v).filter(([k])=>k!=='actual_command_sha256'))));read(cmd.stderr_sha256,1024*1024,true)}
  need(date(registry[0].observed_at)<date(registry[1].observed_at)&&same(registry[0].accepted_release,registry[1].accepted_release));runtime.verifyBackendTrackingEvidence(json(read(evidence.backend_tracking)),dir,w.observed_start_at,w.observed_end_at,p.backend_command_pins)
  const packFreshnessObservations=verifyActualCurrentObjectClosure({read,live,currentSha,priorSha:p.source_sha});live.finalCheck();need(Date.now()<expires)
  const dependency=Object.freeze(Object.fromEntries(['lock_sha256','integrity_sha256','context_toolchain','report_toolchain','growth_sha256'].flatMap(k=>[[`old_${k}`,origDependency[`new_${k}`]],[`new_${k}`,origDependency[`new_${k}`]]])))
  const facts=Object.freeze({sourceSha:currentSha,sourceTree,baseSha:BASE_SHA,baseTree:BASE_TREE,canonicalRoot,dependency,versions:VALID_VERSIONS,acceptedAnchor,historicalAnchor,packFreshnessObservations,unpublishedTransportParents:Object.freeze(recover?[Object.freeze({sourceSha:gitParent,sourceTree:held.PARENT_TREE})]:[])});acceptedContexts.add(facts);return facts
}
function assertVerifiedCurrentOffOnlyDependencyContext(facts){need(acceptedContexts.has(facts));return facts}
function assertVerifiedUnpublishedTransportParents(facts){return assertVerifiedCurrentOffOnlyDependencyContext(facts).unpublishedTransportParents}
// Authenticating the actual native coordinator precedes conversion to
// the existing ordinary-child environment. Routing shape alone cannot issue
// a branded current context or a sanitized environment.
function selectOffOnlyNativeGuardRoute(env,cwd,committedSchema,candidate){
 if(cwd!==OWNER_ROOT||!Object.keys(env).some(k=>k.toUpperCase()==='GIT_EXEC_PATH')||committedSchema!==SCHEMA)return false
 return validateCurrentNativePhaseShape(env,cwd,candidate)
}
function prepareReviewedGuardChildEnvironment(env){
 const prior=recover?chainVerifier:chain?legacy:require('./reviewedNumericOffOnlyCurrentTransition193e'),cwd=process.cwd()
 if(cwd!==OWNER_ROOT||!Object.keys(env).some(k=>k.toUpperCase()==='GIT_EXEC_PATH'))return prior.prepareReviewedGuardChildEnvironment(env)
 need(env===process.env&&env.GIT_EXEC_PATH===GIT_EXEC);old.verifyActualGitPath(env,true)
 const child={...env,PATH:old.isolatedChildPath(env.PATH)};delete child.GIT_EXEC_PATH;old.verifyActualGitPath(child,false);const safe=old.isoGitSafeEnvironment(child)
 const git=args=>execFileSync(SYSTEM_GIT,args,{cwd,env:safe,timeout:30000,maxBuffer:16384,stdio:['ignore','pipe','pipe']})
 const candidate=git(['rev-parse','HEAD']).toString().trim();need(hex(candidate,40));const record=json(git(['show',`${candidate}:${FILE}`]))
 if(!selectOffOnlyNativeGuardRoute(env,cwd,record.schema,candidate))return prior.prepareReviewedGuardChildEnvironment(env)
 const binding=policy.validateCommittedPolicyAt(cwd,candidate)
 const facts=assertVerifiedCurrentOffOnlyDependencyContext(verifyCurrentOffOnlyDependencyContext({root:cwd,canonicalRoot:CANONICAL,currentSha:candidate,currentBinding:binding}))
 need(facts.sourceSha===candidate&&facts.baseSha===BASE_SHA&&facts.canonicalRoot===CANONICAL)
 // Caller retains real native env for mandatory coordinator; its ordinary
 // fixture children then remove their own runner-only range controls.
 return child
}

function verifyCurrentDependencyTransition({root,revision,binding}){return verifyCurrentOffOnlyDependencyContext({root,canonicalRoot:CANONICAL,currentSha:revision,currentBinding:binding})}
return Object.freeze({...(recover?{checkRecoveryScope,checkRecoveryAbsence}:{}),validateDeclinedRows,SCHEMA,FILE,TRANSPORT_PARENT_SHA,TRANSPORT_PARENT_TREE,TRANSPORT_PARENT_CHAIN,assertVerifiedUnpublishedTransportParents,immutableKnownPackFreshnessMatches,validateOffOnlyTransitionRecordShape,validateCurrentNativePhaseShape,selectOffOnlyNativeGuardRoute,prepareReviewedGuardChildEnvironment,validateAcceptedInstallOriginShape,validateActualAuditCommandShape,verifyCurrentOffOnlyDependencyContext,assertVerifiedCurrentOffOnlyDependencyContext,verifyCurrentDependencyTransition,assertVerifiedCurrentDependencyTransition:assertVerifiedCurrentOffOnlyDependencyContext})
}
const legacy=createVerifier(anchor)
const history=require('./reviewedNumericOffHistory')
const chainVerifier=createVerifier(history)
const recovery=createVerifier(history,true)
module.exports={...legacy,chain:chainVerifier,recovery}
