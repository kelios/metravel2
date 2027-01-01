'use strict'
// #5400: exact reviewed lock/install transition, never a new ledger or a
// generic compiler-environment exception. The old accepted archive remains
// authoritative for every immutable ID and historical artifact.
const fs=require('node:fs')
const path=require('node:path')
const {createHash}=require('node:crypto')
const {execFileSync}=require('node:child_process')
const releasePolicy=require('./granularNumericReleasePolicy')
const FILE='config/reviewed-numeric-dependency-transition.json'
const GROWTH='config/bundle-growth-policy.json'
const INPUTS=['package.json','yarn.lock','patches/tr46+3.0.0.patch']
const VARIANTS=['assistant-off','assistant-on']
const hash=b=>createHash('sha256').update(b).digest('hex')
const hex=(v,n=64)=>typeof v==='string'&&v.length===n&&/^[a-f0-9]+$/.test(v)
const record=v=>v&&typeof v==='object'&&!Array.isArray(v)
const exact=(v,k)=>record(v)&&JSON.stringify(Object.keys(v).sort())===JSON.stringify([...k].sort())
const stable=v=>Array.isArray(v)?v.map(stable):record(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v
const equal=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b))
const requireThat=v=>{if(!v)throw new Error('Unverified reviewed dependency transition')}
const git=(root,args)=>execFileSync('git',args,{cwd:root,stdio:['ignore','pipe','pipe'],maxBuffer:32*1024*1024})
const json=b=>JSON.parse(b.toString('utf8'))
const tracked=(root,rev,file)=>{const row=git(root,['ls-tree','-z',rev,'--',file]).toString('utf8');if(!row)return null;requireThat((file.startsWith('scripts/')?/^100(?:644|755) blob [a-f0-9]{40}\t[^\0]+\0$/:/^100644 blob [a-f0-9]{40}\t[^\0]+\0$/).test(row)&&row.endsWith(`\t${file}\0`));return git(root,['show',`${rev}:${file}`])}
const read=(file,max)=>{const stat=fs.lstatSync(file);requireThat(stat.isFile()&&stat.size>0&&stat.size<=max&&fs.realpathSync(file)===path.resolve(file));const bytes=fs.readFileSync(file);requireThat(bytes.length===stat.size);return bytes}
const digestEntries=rows=>{const h=createHash('sha256');for(const row of rows)h.update(JSON.stringify(row));return h.digest('hex')}
function verifyShape(r){
  requireThat(exact(r,['schema','task','base_sha','reference_sha256','inputs','old_integrity_sha256','new_integrity_sha256','old_context_toolchain','new_context_toolchain','old_report_toolchain','new_report_toolchain','versions','old_growth_sha256','new_growth_sha256','evidence'])
    &&r.schema==='reviewed-numeric-dependency-transition-v1'&&r.task===5400&&hex(r.base_sha,40)&&exact(r.inputs,INPUTS)&&exact(r.versions,['node','expo','metro','zlib','brotli'])
    &&Object.values(r.versions).every(v=>typeof v==='string'&&v.length>0&&v.length<128))
  for(const key of ['reference_sha256','old_integrity_sha256','new_integrity_sha256','old_context_toolchain','new_context_toolchain','old_report_toolchain','new_report_toolchain','old_growth_sha256','new_growth_sha256'])requireThat(hex(r[key]))
  for(const file of INPUTS)requireThat(exact(r.inputs[file],['old','new'])&&hex(r.inputs[file].old)&&(file===INPUTS[2]?r.inputs[file].new===null:hex(r.inputs[file].new))&&r.inputs[file].old!==r.inputs[file].new)
  requireThat(r.old_integrity_sha256!==r.new_integrity_sha256&&r.old_context_toolchain!==r.new_context_toolchain&&r.old_report_toolchain!==r.new_report_toolchain)
  requireThat(exact(r.evidence,['install_log','audit_log','manifest_lock','install_exit','audit_exit'])&&Object.values(r.evidence).every(v=>hex(v)))
}
function verifyGrowthTransition(before,after,r){
  const old=before.context_transitions||[],next=after.context_transitions||[]
  requireThat(Array.isArray(old)&&Array.isArray(next)&&next.length===old.length+2&&equal(next.slice(0,old.length),old))
  const withoutOld={...before},withoutNext={...after}
  delete withoutOld.context_transitions;delete withoutNext.context_transitions
  requireThat(equal(withoutOld,withoutNext))
  for(const [field,from,to,files] of [['report_toolchain',r.old_report_toolchain,r.new_report_toolchain,['yarn.lock']],['context_toolchain',r.old_context_toolchain,r.new_context_toolchain,INPUTS]]){
    const matches=next.slice(old.length).filter(t=>t.field===field);requireThat(matches.length===1)
    const t=matches[0];requireThat(exact(t,['task','field','variants','from','to','base_sha','owner','reviewed_by','reviewed_at','reason','inputs'])&&t.task===5400&&t.base_sha===r.base_sha&&t.from===from&&t.to===to&&equal([...t.variants].sort(),VARIANTS)
      &&equal([...t.inputs].sort((a,b)=>a.path.localeCompare(b.path)),files.map(file=>({path:file,before_sha256:r.inputs[file].old})).sort((a,b)=>a.path.localeCompare(b.path))))
    requireThat(typeof t.owner==='string'&&t.owner.trim()&&typeof t.reviewed_by==='string'&&t.reviewed_by.trim()&&t.owner!==t.reviewed_by&&typeof t.reason==='string'&&t.reason.trim()&&Number.isFinite(Date.parse(t.reviewed_at)))
  }
}
function contextToolchain(root,revision,integrity){
  const packageBytes=tracked(root,revision,'package.json'),postinstall=json(packageBytes).scripts?.postinstall||''
  const scripts=[...postinstall.matchAll(/node\s+(?:\.\/)?(scripts\/[\w./-]+\.js)/g)].map(m=>m[1])
  const patches=git(root,['ls-tree','-z','--name-only',revision+':patches']).toString('utf8').split('\0').filter(n=>n.endsWith('.patch')).sort().map(n=>`patches/${n}`)
  const inputs=['yarn.lock','node_modules/.yarn-integrity',...scripts,...patches].map(file=>{
    if(file==='node_modules/.yarn-integrity')return[file,integrity]
    const bytes=tracked(root,revision,file);requireThat(bytes);return[file,hash(bytes)]
  })
  return {postinstall,scripts,patches,rows:inputs,fingerprint:digestEntries([['node',process.version],['postinstall',postinstall],['files',digestEntries(inputs)]])}
}
function verifyInputs(root,rev,r){
  for(const file of INPUTS){const old=tracked(root,r.base_sha,file),next=tracked(root,rev,file);requireThat(old&&hash(old)===r.inputs[file].old&&(next?hash(next):null)===r.inputs[file].new)}
  const before=contextToolchain(root,r.base_sha,r.old_integrity_sha256),after=contextToolchain(root,rev,r.new_integrity_sha256)
  requireThat(before.fingerprint===r.old_context_toolchain&&after.fingerprint===r.new_context_toolchain&&before.postinstall===after.postinstall&&equal(before.scripts,after.scripts)
    &&equal(before.patches.filter(file=>file!==INPUTS[2]),after.patches))
  const invariant=rows=>rows.filter(([file])=>file!=='yarn.lock'&&file!=='node_modules/.yarn-integrity'&&file!==INPUTS[2]);requireThat(equal(invariant(before.rows),invariant(after.rows)))
  requireThat(process.version==='v'+r.versions.node&&process.versions.zlib===r.versions.zlib&&process.versions.brotli===r.versions.brotli)
  const versions=Object.fromEntries(['node','expo','metro','zlib','brotli'].map(key=>[key,r.versions[key]]))
  const reportFingerprint=lock=>hash(JSON.stringify({versions,lockfile:{name:'yarn.lock',fingerprint:lock}}))
  requireThat(reportFingerprint(r.inputs['yarn.lock'].old)===r.old_report_toolchain&&reportFingerprint(r.inputs['yarn.lock'].new)===r.new_report_toolchain)
}
function verifyEvidence(root,canonical,r,rev){
  const dir=path.join(canonical,'.codex-temp/deploy/dependency-transitions')
  const content={};for(const [kind,digest] of Object.entries(r.evidence)){const bytes=read(path.join(dir,digest),4*1024*1024);requireThat(hash(bytes)===digest);content[kind]=bytes.toString('utf8')}
  requireThat(content.install_exit==='0\n'&&content.audit_exit==='0\n'&&content.manifest_lock===`${r.inputs['package.json'].new}  package.json\n${r.inputs['yarn.lock'].new}  yarn.lock\n`)
  requireThat(content.install_log.startsWith('yarn install v1.22.22\n')&&content.install_log.includes('Applying patches...')&&/Done in [0-9.]+s\.\s*$/.test(content.install_log))
  requireThat(content.audit_log.startsWith('yarn run v1.22.22\n$ node scripts/yarn-audit-high.js\n')&&content.audit_log.split('\n').filter(line=>/^yarn audit: OK \(high\/critical: 0, moderate: \d+, low: \d+\)$/.test(line)).length===1&&/Done in [0-9.]+s\.\s*$/.test(content.audit_log))
  const deps=fs.realpathSync(path.join(root,'node_modules'));requireThat(deps===fs.realpathSync(path.join(canonical,'node_modules')))
  const currentIntegrity=hash(read(path.join(deps,'.yarn-integrity'),16*1024*1024))
  const currentContext=require('./metroCacheInputs').getToolchainRevision(root)
  if(currentIntegrity!==r.new_integrity_sha256||currentContext!==r.new_context_toolchain){
    // Only the exact historical #5400 planner receipt and its exact probe may
    // use the actual retained pre-#5519 installation. All original receipt,
    // committed input/context, growth and log verification above remains.
    requireThat(require('./reviewedNumericDependencyTransition5519').verifyRetainedHistoricalInstall(root,canonical,rev,r))
    return
  }
  for(const name of ['expo','metro'])requireThat(json(fs.readFileSync(path.join(deps,name,'package.json'))).version===r.versions[name])
}
// The accepted first disabled anchor advances the reference without changing
// dependencies. A new fully protected current observation is still mandatory.
// Historical C65 -> 4830 transitions are not reinterpreted as current ones.
function readOffOnlyIdentityTransition(root,rev,binding,r){
  const lineage=require('./granularNumericLineage')
  const anchor=require('./reviewedNumericAcceptedOffAnchor4830')
  const current=require('./reviewedNumericOffOnlyCurrentTransition4830')
  requireThat(r.schema===current.SCHEMA)
  const committed=releasePolicy.validateCommittedPolicyAt(root,rev)
  requireThat(binding.bound===true&&committed.bound===true
    &&Buffer.isBuffer(binding.referenceBytes)&&binding.referenceBytes.equals(committed.referenceBytes))
  const descriptor=json(committed.referenceBytes)
  lineage.offOnlyDescriptorShape(descriptor)
  requireThat(descriptor.schema===lineage.OFF_ONLY_SCHEMA&&descriptor.release_sha===anchor.ANCHOR_SHA
    &&git(root,['rev-parse','HEAD']).toString('utf8').trim()===rev
    &&git(root,['rev-parse',rev+'^']).toString('utf8').trim()===anchor.ANCHOR_SHA)
  const canonicalRoot=fs.realpathSync(path.dirname(path.resolve(root,git(root,['rev-parse','--git-common-dir']).toString('utf8').trim())))
  const facts=current.assertVerifiedCurrentOffOnlyDependencyContext(
    current.verifyCurrentOffOnlyDependencyContext({root,canonicalRoot,currentSha:rev,currentBinding:committed}))
  requireThat(facts.sourceSha===rev&&facts.sourceTree===git(root,['rev-parse',rev+'^{tree}']).toString('utf8').trim()
    &&facts.baseSha===anchor.ANCHOR_SHA&&facts.baseTree===anchor.ANCHOR_TREE&&facts.canonicalRoot===canonicalRoot)
  const accepted=json(tracked(root,anchor.ANCHOR_SHA,FILE)).dependency
  const dep=facts.dependency
  const identity=['lock_sha256','integrity_sha256','context_toolchain','report_toolchain','growth_sha256']
  requireThat(record(accepted)&&record(dep)&&identity.every(k=>hex(accepted['new_'+k])
    &&dep['old_'+k]===accepted['new_'+k]&&dep['new_'+k]===accepted['new_'+k]))
  const expectedVersions={node:'22.24.0',expo:'58.0.21',metro:'0.87.1',zlib:'1.4-02826db',brotli:'1.1.0'}
  requireThat(equal(facts.versions,expectedVersions)&&process.versions.node===expectedVersions.node
    &&process.versions.zlib===expectedVersions.zlib&&process.versions.brotli===expectedVersions.brotli)
  for(const file of ['package.json','yarn.lock',GROWTH]){
    const before=tracked(root,anchor.ANCHOR_SHA,file),after=tracked(root,rev,file)
    requireThat(before&&after&&before.equals(after))
  }
  requireThat(hash(tracked(root,rev,'yarn.lock'))===dep.new_lock_sha256
    &&hash(tracked(root,rev,GROWTH))===dep.new_growth_sha256)
  // Ordinary comparators consume a positive identity proof, not a null
  // transition (which would silently omit the current admission checks).
  const endpoints=Object.fromEntries(identity.flatMap(k=>[['old_'+k,dep['old_'+k]],['new_'+k,dep['new_'+k]]]))
  return Object.freeze({...endpoints,base_sha:anchor.ANCHOR_SHA,
    versions:Object.freeze({...facts.versions}),inputs:Object.freeze({'yarn.lock':Object.freeze({old:dep.old_lock_sha256,new:dep.new_lock_sha256})})})
}
// Exact second accepted OFF anchor. The first current verifier and historical
// V2/paired consumers remain untouched; an old accepted source is not current.
function readSecondOffOnlyIdentityTransition(root,rev,binding,r){
  const lineage=require('./granularNumericLineage')
  const first=require('./reviewedNumericAcceptedOffAnchor4830')
  const anchor=require('./reviewedNumericAcceptedOffAnchor193e')
  const current=require('./reviewedNumericOffOnlyCurrentTransition193e')
  requireThat(r.schema===current.SCHEMA)
  const committed=releasePolicy.validateCommittedPolicyAt(root,rev)
  requireThat(binding.bound===true&&committed.bound===true
    &&Buffer.isBuffer(binding.referenceBytes)&&binding.referenceBytes.equals(committed.referenceBytes)
    &&hash(committed.referenceBytes)==='95315798919a6e6f1edab231759a2913d100d2efb44605076598dccbcc86157d')
  const descriptor=json(committed.referenceBytes)
  lineage.offOnlyDescriptorShape(descriptor)
  requireThat(descriptor.schema===lineage.OFF_ONLY_SCHEMA&&descriptor.release_sha===anchor.ANCHOR_SHA
    &&git(root,['rev-parse','HEAD']).toString('utf8').trim()===rev
    &&git(root,['rev-parse',rev+'^']).toString('utf8').trim()===current.TRANSPORT_PARENT_SHA
    &&anchor.BASE_SHA===first.ANCHOR_SHA&&git(root,['rev-parse',anchor.ANCHOR_SHA+'^']).toString('utf8').trim()===first.ANCHOR_SHA)
  const canonicalRoot=fs.realpathSync(path.dirname(path.resolve(root,git(root,['rev-parse','--git-common-dir']).toString('utf8').trim())))
  const facts=current.assertVerifiedCurrentOffOnlyDependencyContext(
    current.verifyCurrentOffOnlyDependencyContext({root,canonicalRoot,currentSha:rev,currentBinding:committed}))
  requireThat(facts.sourceSha===rev&&facts.sourceTree===git(root,['rev-parse',rev+'^{tree}']).toString('utf8').trim()
    &&facts.baseSha===anchor.ANCHOR_SHA&&facts.baseTree===anchor.ANCHOR_TREE&&facts.canonicalRoot===canonicalRoot)
  releasePolicy.assertVerifiedSecondOffTransportParent(root,rev,committed,facts,current.TRANSPORT_PARENT_CHAIN.map(x=>x.sourceSha))
  // Both opaque anchor proofs must be genuine, even though neither grants
  // current authority. The new current brand above is independently mandatory.
  requireThat(facts.acceptedAnchor.historicalAnchor===facts.historicalAnchor
    &&hash(anchor.observedMarkerForAcceptedAnchor(facts.acceptedAnchor))===descriptor.published_marker_sha256)
  const firstBinding=releasePolicy.validateCommittedPolicyAt(root,anchor.ANCHOR_SHA)
  const firstDescriptor=json(firstBinding.referenceBytes)
  requireThat(firstDescriptor.release_sha===first.ANCHOR_SHA
    &&hash(first.observedMarkerForAcceptedAnchor(facts.historicalAnchor))===firstDescriptor.published_marker_sha256)
  const accepted=json(tracked(root,first.ANCHOR_SHA,FILE)).dependency
  const dep=facts.dependency
  const identity=['lock_sha256','integrity_sha256','context_toolchain','report_toolchain','growth_sha256']
  requireThat(record(accepted)&&record(dep)&&identity.every(k=>hex(accepted['new_'+k])
    &&dep['old_'+k]===accepted['new_'+k]&&dep['new_'+k]===accepted['new_'+k]))
  const expectedVersions={node:'22.24.0',expo:'58.0.21',metro:'0.87.1',zlib:'1.4-02826db',brotli:'1.1.0'}
  requireThat(equal(facts.versions,expectedVersions)&&process.versions.node===expectedVersions.node
    &&process.versions.zlib===expectedVersions.zlib&&process.versions.brotli===expectedVersions.brotli)
  for(const file of ['package.json','yarn.lock',GROWTH]){
    const firstBytes=tracked(root,first.ANCHOR_SHA,file),before=tracked(root,anchor.ANCHOR_SHA,file),after=tracked(root,rev,file)
    requireThat(firstBytes&&before&&after&&firstBytes.equals(before)&&before.equals(after))
  }
  requireThat(hash(tracked(root,rev,'yarn.lock'))===dep.new_lock_sha256
    &&hash(tracked(root,rev,GROWTH))===dep.new_growth_sha256)
  const endpoints=Object.fromEntries(identity.flatMap(k=>[['old_'+k,dep['old_'+k]],['new_'+k,dep['new_'+k]]]))
  return Object.freeze({...endpoints,base_sha:anchor.ANCHOR_SHA,
    versions:Object.freeze({...facts.versions}),inputs:Object.freeze({'yarn.lock':Object.freeze({old:dep.old_lock_sha256,new:dep.new_lock_sha256})})})
}
// Third OFF identity: authenticate current proof independently, then consume
// the two already verified historical brands without reattesting them as current.
function readThirdOffOnlyIdentityTransition(root,rev,binding,r,replay){
  const lineage=require('./granularNumericLineage')
  const first=require('./reviewedNumericAcceptedOffAnchor4830')
  const second=require('./reviewedNumericAcceptedOffAnchor193e')
  const anchor=require('./reviewedNumericAcceptedOffAnchor693161')
  const recovering=r.schema===require('./reviewedNumericOffHistory').RECOVERY_SCHEMA
  const extended=recovering||r.schema===require('./reviewedNumericOffHistory').SCHEMA
  const route=require('./reviewedNumericOffOnlyCurrentTransition693161')
  const current=recovering?route.recovery:extended?route.chain:route
  const tip=extended?require('./reviewedNumericOffHistory'):anchor
  requireThat(r.schema===current.SCHEMA)
  const committed=releasePolicy.validateCommittedPolicyAt(root,rev)
  requireThat(binding.bound===true&&committed.bound===true&&Buffer.isBuffer(binding.referenceBytes)
    &&binding.referenceBytes.equals(committed.referenceBytes)&&hash(committed.referenceBytes)===tip.REFERENCE_SHA256)
  const descriptor=json(committed.referenceBytes);lineage.offOnlyDescriptorShape(descriptor)
  requireThat(descriptor.schema===lineage.OFF_ONLY_SCHEMA&&descriptor.release_sha===tip.ANCHOR_SHA
    &&git(root,['rev-parse','HEAD']).toString('utf8').trim()===rev
    &&git(root,['rev-parse',rev+'^']).toString('utf8').trim()===(recovering?require('./reviewedOffHeldDeployment').PARENT_SHA:tip.ANCHOR_SHA)
    &&anchor.BASE_SHA===second.ANCHOR_SHA&&second.BASE_SHA===first.ANCHOR_SHA)
  const canonicalRoot=fs.realpathSync(path.dirname(path.resolve(root,git(root,['rev-parse','--git-common-dir']).toString('utf8').trim())))
  const facts=current.assertVerifiedCurrentOffOnlyDependencyContext(current.verifyCurrentOffOnlyDependencyContext({root,canonicalRoot,currentSha:rev,currentBinding:committed}))
  const steps=extended?tip.steps(root,rev,committed,facts):null
  if(replay){
    requireThat(current===route.chain && replay.canonicalRoot===canonicalRoot &&
      facts.sourceSha===rev && facts.sourceTree===replay.tree &&
      committed.policyBytes.equals(replay.policy) && committed.referenceBytes.equals(replay.reference) &&
      hash(JSON.stringify(steps))===replay.history)
  }
  const third=extended?steps.third:facts.acceptedAnchor
  if(!extended)releasePolicy.assertVerifiedThirdOffDirectParent(root,rev,committed,facts,[])
  requireThat(facts.canonicalRoot===canonicalRoot&&facts.acceptedAnchor.historicalAnchor===facts.historicalAnchor)
  const secondDescriptor=json(releasePolicy.validateCommittedPolicyAt(root,anchor.ANCHOR_SHA).referenceBytes)
  const firstDescriptor=json(releasePolicy.validateCommittedPolicyAt(root,second.ANCHOR_SHA).referenceBytes)
  requireThat(secondDescriptor.release_sha===second.ANCHOR_SHA&&firstDescriptor.release_sha===first.ANCHOR_SHA
    &&hash(second.observedMarkerForAcceptedAnchor(third.historicalAnchor))===secondDescriptor.published_marker_sha256
    &&hash(first.observedMarkerForAcceptedAnchor(third.historicalAnchor.historicalAnchor))===firstDescriptor.published_marker_sha256)
  const accepted=json(tracked(root,first.ANCHOR_SHA,FILE)).dependency,dep=facts.dependency
  const identity=['lock_sha256','integrity_sha256','context_toolchain','report_toolchain','growth_sha256']
  requireThat(record(accepted)&&record(dep)&&identity.every(k=>hex(accepted['new_'+k])&&dep['old_'+k]===accepted['new_'+k]&&dep['new_'+k]===accepted['new_'+k]))
  const expectedVersions={node:'22.24.0',expo:'58.0.21',metro:'0.87.1',zlib:'1.4-02826db',brotli:'1.1.0'}
  requireThat(equal(facts.versions,expectedVersions)&&process.versions.node===expectedVersions.node&&process.versions.zlib===expectedVersions.zlib&&process.versions.brotli===expectedVersions.brotli)
  for(const file of ['package.json','yarn.lock',GROWTH]){
    const versions=[first.ANCHOR_SHA,second.ANCHOR_SHA,anchor.ANCHOR_SHA,...(extended?tip.roster.map(x=>x.sourceSha):[]),rev].map(sha=>tracked(root,sha,file))
    requireThat(versions.every(bytes=>bytes&&bytes.equals(versions[0])))
  }
  requireThat(hash(tracked(root,rev,'yarn.lock'))===dep.new_lock_sha256&&hash(tracked(root,rev,GROWTH))===dep.new_growth_sha256)
  const endpoints=Object.fromEntries(identity.flatMap(k=>[['old_'+k,dep['old_'+k]],['new_'+k,dep['new_'+k]]]))
  return Object.freeze({...endpoints,base_sha:tip.ANCHOR_SHA,versions:Object.freeze({...facts.versions}),inputs:Object.freeze({'yarn.lock':Object.freeze({old:dep.old_lock_sha256,new:dep.new_lock_sha256})})})
}
// One synchronous direct OFF replay. The initial result contains historical
// markers only. Every completion must enter the regular live verifier with
// fresh inputs, including a second, independent read of those same archives.
function beginDirectReplay(root,canonicalRoot,rev,binding){
  const tip=require('./reviewedNumericOffHistory')
  const head=()=>git(root,['rev-parse','HEAD','HEAD^{tree}']).toString('utf8').trim().split('\n')
  const [sha,tree]=head()
  requireThat(hex(rev,40) && sha===rev && hex(tree,40) && fs.realpathSync(root)===root &&
    fs.realpathSync(path.dirname(path.resolve(root,git(root,['rev-parse','--git-common-dir']).toString('utf8').trim())))===canonicalRoot)
  const committed=releasePolicy.validateCommittedPolicyAt(root,rev)
  const policy=Buffer.from(committed.policyBytes),reference=Buffer.from(committed.referenceBytes)
  const bytes=tracked(root,rev,FILE)
  requireThat(binding.bound===true && policy.equals(binding.policyBytes) && reference.equals(binding.referenceBytes)
    && bytes && bytes.length<=16384 && json(bytes).schema===tip.SCHEMA)
  const archives=tip.archiveSteps(root,canonicalRoot,rev,committed)
  const history=hash(JSON.stringify(archives))
  let closed=false
  return Object.freeze({archives,verify(source,bound){
    requireThat(!closed)
    closed=true
    requireThat(source===rev && bound.bound===true && bound.policyBytes.equals(policy) &&
      bound.referenceBytes.equals(reference) && equal(head(),[rev,tree]) && hash(JSON.stringify(archives))===history)
    const actual=tracked(root,rev,FILE)
    requireThat(actual && actual.equals(bytes))
    return readThirdOffOnlyIdentityTransition(root,rev,bound,json(actual),{canonicalRoot,tree,policy,reference,history})
  }})
}
function readReviewedDependencyTransition(root,rev,binding){
  if(!git(root,['ls-tree','-z',rev,'--',FILE]).length)return null
  binding=binding||releasePolicy.validateCommittedPolicyAt(root,rev);requireThat(binding.bound===true)
  const bytes=tracked(root,rev,FILE);requireThat(bytes.length<=16384);const r=json(bytes);
  if(r.schema==='reviewed-numeric-dependency-transition-off-only-recovery-v1'||r.schema==='reviewed-numeric-dependency-transition-off-only-693161-v1'||r.schema==='reviewed-numeric-dependency-transition-off-only-chain-v1')return readThirdOffOnlyIdentityTransition(root,rev,binding,r)
  if(r.schema==='reviewed-numeric-dependency-transition-off-only-193e-v1')return readSecondOffOnlyIdentityTransition(root,rev,binding,r)
  if(r.schema==='reviewed-numeric-dependency-transition-off-only-4830-v1')return readOffOnlyIdentityTransition(root,rev,binding,r)
  if(r.schema==='reviewed-numeric-dependency-transition-5519-v2')return require('./reviewedNumericDependencyTransition5519').readReviewedDependencyTransition(root,rev,binding)
  if(r.schema===require('./reviewedNumericUnpublishedV29Successor').SCHEMA)return require('./reviewedNumericUnpublishedV29Successor').readActiveDependencyTransition(root,rev,binding)
  if(r.schema===require('./reviewedNumericC67UaRecovery').SCHEMA)return require('./reviewedNumericC67UaRecovery').readActiveDependencyTransition(root,rev,binding)
  verifyShape(r)
  const descriptor=json(binding.referenceBytes);requireThat(descriptor.release_sha===r.base_sha&&hash(binding.referenceBytes)===r.reference_sha256)
  git(root,['merge-base','--is-ancestor',r.base_sha,rev]);verifyInputs(root,rev,r)
  const oldGrowth=tracked(root,r.base_sha,GROWTH),newGrowth=tracked(root,rev,GROWTH)
  requireThat(hash(oldGrowth)===r.old_growth_sha256&&hash(newGrowth)===r.new_growth_sha256);verifyGrowthTransition(json(oldGrowth),json(newGrowth),r)
  const canonical=fs.realpathSync(path.dirname(path.resolve(root,git(root,['rev-parse','--git-common-dir']).toString('utf8').trim())))
  verifyEvidence(root,canonical,r,rev)
  return r
}
function contextToolchainMatches(old,current,r){return r?old===r.old_context_toolchain&&current===r.new_context_toolchain:old===current}
function reportToolchainMatches(old,current,r){
  if(!r)return equal(old,current)
  return equal(old.versions,r.versions)&&equal(current.versions,r.versions)&&old.lockfile?.name==='yarn.lock'&&current.lockfile?.name==='yarn.lock'
    &&old.lockfile.fingerprint===r.inputs['yarn.lock'].old&&current.lockfile.fingerprint===r.inputs['yarn.lock'].new&&old.fingerprint===r.old_report_toolchain&&current.fingerprint===r.new_report_toolchain
}
function growthPolicyMatches(base,current,r){return r?hash(base)===r.old_growth_sha256&&hash(current)===r.new_growth_sha256:base.equals(current)}
module.exports={FILE,verifyShape,verifyGrowthTransition,contextToolchain,verifyInputs,readReviewedDependencyTransition,beginDirectReplay,contextToolchainMatches,reportToolchainMatches,growthPolicyMatches}
