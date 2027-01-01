'use strict'
// #5519: exact node-forge lock/install transition, never a new ledger or a
// generic compiler-environment exception. The old accepted archive remains
// authoritative for every immutable ID and historical artifact.
const fs=require('node:fs')
const path=require('node:path')
const {createHash}=require('node:crypto')
const {execFileSync}=require('node:child_process')
const releasePolicy=require('./granularNumericReleasePolicy')
const FILE='config/reviewed-numeric-dependency-transition.json'
const GROWTH='config/bundle-growth-policy.json'
const INPUTS=['package.json','yarn.lock']
const BASE_SHA='0a3fb53e957e43f12a4a510cfe39501342ee103b'
const REFERENCE='4e7633eaa7643459035b4da5ce33aa6438b39ec0cdc6c36e9faf139a12435163'
const EXPECTED_INPUTS={
  'package.json':{old:'60fcaae550f676db45b9a25aacdc3b3edeb28b819b5be52c010f0f49d9adeac8',new:'9ef270b44004e815225ea141b49b5a2b59cd42b8b38b1c8866eb4b00839c509a'},
  'yarn.lock':{old:'b082470387a7081f66ebab1fd385a6952f5dfb1c4078f0acece17dbc3ecdae61',new:'5cdc9e2459ee4f064a5b187dbc0241fbe1269e50fb5770656f3c03f58775e03d'},
}
const AUDIT_ACCEPTED='2401431214673942b110b678acd636ce3cea50f6b85937bbea9e9cc600ff3bdd'
const OLD_INTEGRITY='49fd2571ef22f51d9c6d2468367c54f588b255a74033d659727ba7f968ca9c4c'
const NEW_INTEGRITY='b25a6de48429c79af90cec1bd6b5f5c088b4ad4b09807ca8034fa2d2dae0a572'
const NEW_CONTEXT='6c03aa12edbe037768d46af9bd1b021c2b6c356c3499738b0853577348234ae8'
const EXPECTED_EVIDENCE={"install_log":"ff7aa00c2b59dea85785e7ef1dbadbc4a459f5df0baef4b82279655c29c91b64","audit_log":"f12f4949b24ac42138b29a197fb7eee6eeee5ef35ae6b16a500069fba1756d54","install_exit":"9a271f2a916b0b6ee6cecb2426f0b3206ef074578be55d9bc94f6f3fe3ab86aa","audit_exit":"9a271f2a916b0b6ee6cecb2426f0b3206ef074578be55d9bc94f6f3fe3ab86aa","manifest_lock":"3ad2940c969687a6367d117f69057152177e4bc98a9ed52eb7e754c93e9250ba"}
const OLD_CONTEXT='6bea7e1b234e4679887f7b6dcc18a900d7c810d6bd5ded5e1800f99c9d330653'
const OLD_REPORT='ce0d36ea061054ca5d797e0e10ae233fa326b84073c9e2f17b0d4ab1c8719712'
const NEW_REPORT='f96326beb0025bbc3e504bdcd8188b98b896e9241e42e224fd1f59e055baa8cb'
const OLD_GROWTH='8a8b846c149d25134927c07f770f34655afc905458a74740e60a85404e291ae8'
const EXPECTED_VERSIONS={node:'22.24.0',expo:'58.0.21',metro:'0.87.1',zlib:'1.4-02826db',brotli:'1.1.0'}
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
    &&r.schema==='reviewed-numeric-dependency-transition-5519-v2'&&r.task===5519&&r.base_sha===BASE_SHA&&r.reference_sha256===REFERENCE&&equal(r.inputs,EXPECTED_INPUTS)&&equal(r.versions,EXPECTED_VERSIONS)
    &&Object.values(r.versions).every(v=>typeof v==='string'&&v.length>0&&v.length<128))
  for(const key of ['reference_sha256','old_integrity_sha256','new_integrity_sha256','old_context_toolchain','new_context_toolchain','old_report_toolchain','new_report_toolchain','old_growth_sha256','new_growth_sha256'])requireThat(hex(r[key]))
  requireThat(r.old_integrity_sha256===OLD_INTEGRITY&&r.old_context_toolchain===OLD_CONTEXT&&r.old_report_toolchain===OLD_REPORT&&r.new_report_toolchain===NEW_REPORT&&r.old_growth_sha256===OLD_GROWTH&&r.new_integrity_sha256===NEW_INTEGRITY&&r.new_context_toolchain===NEW_CONTEXT&&equal(r.evidence,EXPECTED_EVIDENCE))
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
    const t=matches[0];requireThat(exact(t,['task','field','variants','from','to','base_sha','owner','reviewed_by','reviewed_at','reason','inputs'])&&t.task===5519&&t.base_sha===r.base_sha&&t.from===from&&t.to===to&&equal([...t.variants].sort(),VARIANTS)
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
  for(const file of INPUTS){const old=tracked(root,r.base_sha,file),next=tracked(root,rev,file);requireThat(old&&next&&hash(old)===r.inputs[file].old&&hash(next)===r.inputs[file].new)}
  const audit=tracked(root,rev,'scripts/yarn-audit-accepted.json');requireThat(audit&&hash(audit)===AUDIT_ACCEPTED)
  const before=contextToolchain(root,r.base_sha,r.old_integrity_sha256),after=contextToolchain(root,rev,r.new_integrity_sha256)
  requireThat(before.fingerprint===r.old_context_toolchain&&after.fingerprint===r.new_context_toolchain&&before.postinstall===after.postinstall&&equal(before.scripts,after.scripts)
    &&equal(before.patches,after.patches))
  const invariant=rows=>rows.filter(([file])=>file!=='yarn.lock'&&file!=='node_modules/.yarn-integrity');requireThat(equal(invariant(before.rows),invariant(after.rows)))
  requireThat(process.version==='v'+r.versions.node&&process.versions.zlib===r.versions.zlib&&process.versions.brotli===r.versions.brotli)
  const versions=Object.fromEntries(['node','expo','metro','zlib','brotli'].map(key=>[key,r.versions[key]]))
  const reportFingerprint=lock=>hash(JSON.stringify({versions,lockfile:{name:'yarn.lock',fingerprint:lock}}))
  requireThat(reportFingerprint(r.inputs['yarn.lock'].old)===r.old_report_toolchain&&reportFingerprint(r.inputs['yarn.lock'].new)===r.new_report_toolchain)
}
function verifyEvidenceLogs(canonical,r){
  const dir=path.join(canonical,'.codex-temp/deploy/dependency-transitions')
  const content={};for(const [kind,digest] of Object.entries(r.evidence)){const bytes=read(path.join(dir,digest),4*1024*1024);requireThat(hash(bytes)===digest);content[kind]=bytes.toString('utf8')}
  requireThat(content.install_exit==='0\n'&&content.audit_exit==='0\n'&&content.manifest_lock===`${r.inputs['package.json'].new}  package.json\n${r.inputs['yarn.lock'].new}  yarn.lock\n`)
  requireThat(content.install_log.startsWith('yarn install v1.22.22\n')&&content.install_log.includes('Applying patches...')&&/Done in [0-9.]+s\.\s*$/.test(content.install_log))
  requireThat(content.audit_log.startsWith('yarn run v1.22.22\n$ node scripts/yarn-audit-high.js\n')&&content.audit_log.split('\n').filter(line=>/^yarn audit: OK \(high\/critical: 0, moderate: \d+, low: \d+\)$/.test(line)).length===1&&/Done in [0-9.]+s\.\s*$/.test(content.audit_log))
}
function verifyInstalled5519Deps(deps,r){
  requireThat(hash(read(path.join(deps,'.yarn-integrity'),16*1024*1024))===r.new_integrity_sha256)
  for(const name of ['expo','metro'])requireThat(json(read(path.join(deps,name,'package.json'),1024*1024)).version===r.versions[name])
  const forge=json(read(path.join(deps,'node-forge/package.json'),1024*1024));requireThat(forge.name==='node-forge'&&forge.version==='1.5.0')
  const integrity=json(read(path.join(deps,'.yarn-integrity'),16*1024*1024));const entries=Object.entries(integrity.lockfileEntries||{}).filter(([key])=>key.startsWith('node-forge@'));requireThat(entries.length===2&&equal(entries.map(([key])=>key).sort(),['node-forge@^1.4.0','node-forge@^1.5.0'])&&entries.every(([,value])=>value==='https://registry.yarnpkg.com/node-forge/-/node-forge-1.5.0.tgz#327a95429451fbe740c22f6874c195cdad133847'))
}
function verifyEvidence(root,canonical,r){
  verifyEvidenceLogs(canonical,r)
  const deps=fs.realpathSync(path.join(root,'node_modules'));requireThat(deps===fs.realpathSync(path.join(canonical,'node_modules'))&&require('./metroCacheInputs').getToolchainRevision(root)===r.new_context_toolchain)
  verifyInstalled5519Deps(deps,r)
}
function readReviewedDependencyTransition(root,rev,binding){
  if(!git(root,['ls-tree','-z',rev,'--',FILE]).length)return null
  binding=binding||releasePolicy.validateCommittedPolicyAt(root,rev);requireThat(binding.bound===true)
  const bytes=tracked(root,rev,FILE);requireThat(bytes.length<=16384);const r=json(bytes);verifyShape(r)
  const descriptor=json(binding.referenceBytes);requireThat(descriptor.release_sha===r.base_sha&&hash(binding.referenceBytes)===r.reference_sha256)
  git(root,['merge-base','--is-ancestor',r.base_sha,rev]);verifyInputs(root,rev,r)
  const oldGrowth=tracked(root,r.base_sha,GROWTH),newGrowth=tracked(root,rev,GROWTH)
  requireThat(hash(oldGrowth)===r.old_growth_sha256&&hash(newGrowth)===r.new_growth_sha256);verifyGrowthTransition(json(oldGrowth),json(newGrowth),r)
  const canonical=fs.realpathSync(path.dirname(path.resolve(root,git(root,['rev-parse','--git-common-dir']).toString('utf8').trim())))
  verifyEvidence(root,canonical,r)
  return r
}
// Exact actual historical planner/probe, not a generic historical mode.
const HISTORICAL_SHA_LIST=['82e9a2f0dc9b0a23ae5fc86391d3903467ce0bd5','23ec61d75bb0786ac5310b9da145547f516ed795']
const HISTORICAL_RECEIPT_SHA256='f82cf7d46279b3dfee679fc1d6fd8b62fa784cdcd602cb8c5d5619d36643d425'
const SKIPPED_SHA='1c1ebc7754b520c69bcbe36dd4d1bc62c910849d'
const CONTINUITY_RECEIPT_SHA256='69d14fdbf62f2841f80984337c81522a9874e77aeade6a58a2393adf40679ea0'
const ADOPTION_RECEIPT_SHA256='88f30db58b1a1f00392a4ee5f8d4ca766954de4d0d2ee4046bda641d9f80526d'
const CURRENT_TRANSITION_SHA256='922f2dbc7ef1e25f37b53ce6af036fd4f98ba6fc8ca662b6fea9d0d4c40877d3'
function verifyHistoricalChain(rev,historicalBytes,historical,current){
  requireThat(HISTORICAL_SHA_LIST.includes(rev)&&Buffer.isBuffer(historicalBytes)&&hash(historicalBytes)===HISTORICAL_RECEIPT_SHA256
    &&equal(json(historicalBytes),historical)&&historical.schema==='reviewed-numeric-dependency-transition-v1'&&historical.task===5400)
  verifyShape(current)
  requireThat(historical.new_integrity_sha256===current.old_integrity_sha256
    &&historical.new_context_toolchain===current.old_context_toolchain
    &&historical.new_report_toolchain===current.old_report_toolchain
    &&historical.inputs['yarn.lock'].new===current.inputs['yarn.lock'].old
    &&equal(historical.versions,current.versions))
}
const identity=s=>[s.dev,s.ino,s.uid,s.gid,s.mode,s.nlink,s.size,s.mtimeMs,s.ctimeMs]
function readStable(file,max){
  const stat=fs.lstatSync(file)
  requireThat(stat.isFile()&&stat.size>0&&stat.size<=max&&fs.realpathSync(file)===path.resolve(file))
  const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK)
  try{
    requireThat(equal(identity(fs.fstatSync(fd)),identity(stat)))
    const buffer=Buffer.alloc(stat.size+1)
    let offset=0
    while(offset<buffer.length){
      const count=fs.readSync(fd,buffer,offset,buffer.length-offset,null)
      if(count===0)break
      offset+=count
    }
    requireThat(offset===stat.size&&equal(identity(fs.fstatSync(fd)),identity(stat))&&equal(identity(fs.lstatSync(file)),identity(stat)))
    return buffer.subarray(0,offset)
  }finally{fs.closeSync(fd)}
}
function verifyRetainedHistoricalInstall(root,canonical,rev,historical){
  // Old installations still use the original live-root rule. A mismatching
  // installation cannot gain an exception from an arbitrary historic commit.
  if(!HISTORICAL_SHA_LIST.includes(rev))return false
  const head=git(root,['rev-parse','HEAD']).toString('utf8').trim()
  const parents=git(root,['rev-list','--parents','-n1',head]).toString('utf8').trim().split(' ')
  let transitionSha=head,binding,retained5519=null,successorHistoricalRoot=null
  const recovery=require('./reviewedNumericC67UaRecovery')
  const successor=require('./reviewedNumericUnpublishedV29Successor')
  const activeTransition=tracked(root,head,FILE)
  if(activeTransition&&require('./reviewedNumericDependencyContinuity5519').isCurrentOffOnlyHistoricalPerformanceSchema(json(activeTransition).schema)){
    const continuity=require('./reviewedNumericDependencyContinuity5519').verifyAcceptedOffAnchorContinuation(root,canonical,head)
    transitionSha=continuity.anchorSha;binding=continuity.anchorBinding;retained5519=continuity.retained;successorHistoricalRoot=continuity.historicalRoot
  }else if(activeTransition&&json(activeTransition).schema===successor.SCHEMA){
    const continuity=require('./reviewedNumericDependencyContinuity5519').verifyV29SuccessorContinuation(root,canonical,head)
    transitionSha=continuity.anchorSha;binding=continuity.anchorBinding;retained5519=continuity.retained;successorHistoricalRoot=continuity.historicalRoot
  }else if(recovery.isActive(root)){
    const continuity=require('./reviewedNumericDependencyContinuity5519').verifyC67RecoveryContinuation(root,canonical,head)
    transitionSha=continuity.anchorSha;binding=continuity.anchorBinding;retained5519=continuity.retained
  }else if(equal(parents,[head,SKIPPED_SHA])){
    const history=releasePolicy.policyHistory(root,head)
    requireThat(equal(history.slice(0,3),[head,SKIPPED_SHA,BASE_SHA]))
    binding=releasePolicy.validateCommittedPolicyAt(root,head)
  }else{
    // Once C27 is actually accepted, only explicit consecutive finalized
    // descriptors may carry the exact transition as historical evidence.
    const continuity=require('./reviewedNumericDependencyContinuity5519').verifyAcceptedContinuation(root,canonical,head)
    transitionSha=continuity.anchorSha;binding=continuity.anchorBinding
  }
  const transitionBytes=tracked(root,transitionSha,FILE)
  requireThat(transitionBytes&&hash(transitionBytes)===CURRENT_TRANSITION_SHA256)
  // Full archived transition verifier still measures the actual current
  // primary install, frozen audit and current Metro toolchain; not recursive.
  let current
  if(retained5519){
    // Same exact #5519 receipt, original inputs, previous growth, actual install
    // and audit logs. Only the directory was retained by independently reviewed
    // C67 atomic adoption; its actual integrity drives the tracked historical
    // context fingerprint. The live new primary is checked by the new verifier.
    current=json(transitionBytes);verifyShape(current)
    requireThat(binding.bound===true&&hash(binding.referenceBytes)===current.reference_sha256&&json(binding.referenceBytes).release_sha===current.base_sha)
    git(root,['merge-base','--is-ancestor',current.base_sha,transitionSha]);verifyInputs(root,transitionSha,current)
    const before=tracked(root,current.base_sha,GROWTH),after=tracked(root,transitionSha,GROWTH)
    requireThat(hash(before)===current.old_growth_sha256&&hash(after)===current.new_growth_sha256);verifyGrowthTransition(json(before),json(after),current)
    verifyEvidenceLogs(canonical,current);verifyInstalled5519Deps(retained5519,current)
    const actualIntegrity=hash(readStable(path.join(retained5519,'.yarn-integrity'),16*1024*1024))
    requireThat(contextToolchain(root,recovery.ACCEPTED,actualIntegrity).fingerprint===current.new_context_toolchain)
    verifyInputs(root,recovery.ACCEPTED,current);requireThat(hash(tracked(root,recovery.ACCEPTED,GROWTH))===current.new_growth_sha256)
  }else{
    current=readReviewedDependencyTransition(root,transitionSha,binding)
    if(transitionSha!==head){
      requireThat(!tracked(root,head,FILE))
      verifyInputs(root,head,current)
      requireThat(hash(tracked(root,head,GROWTH))===current.new_growth_sha256)
    }
  }
  verifyHistoricalChain(rev,tracked(root,rev,FILE),historical,current)
  const dir=path.join(canonical,'.codex-temp/deploy/dependency-transitions')
  const locatorBytes=readStable(path.join(dir,CONTINUITY_RECEIPT_SHA256),8192)
  const adoptionBytes=readStable(path.join(dir,ADOPTION_RECEIPT_SHA256),8192)
  requireThat(hash(locatorBytes)===CONTINUITY_RECEIPT_SHA256&&hash(adoptionBytes)===ADOPTION_RECEIPT_SHA256)
  const locator=json(locatorBytes),adoption=json(adoptionBytes)
  requireThat(exact(locator,['schema','adoption_sha256','old_root','old_dev','old_ino','old_uid','old_integrity_sha256','new_dev','new_ino','new_uid','new_integrity_sha256'])
    &&locator.schema==='reviewed-5519-retained-historical-install-v1'&&locator.adoption_sha256===ADOPTION_RECEIPT_SHA256
    &&locator.old_integrity_sha256===current.old_integrity_sha256&&locator.new_integrity_sha256===current.new_integrity_sha256
    &&adoption.status==='PASS'&&adoption.old_tree_preserved===true&&adoption.swap_attempted===true&&adoption.swap_returned===true
    &&adoption.prior_main===SKIPPED_SHA&&adoption.expected_before_primary===adoption.after_private&&adoption.after_private===locator.old_ino
    &&adoption.expected_before_private===adoption.after_primary&&adoption.after_primary===locator.new_ino
    &&adoption.package_sha256===current.inputs['package.json'].new&&adoption.lock_sha256===current.inputs['yarn.lock'].new)
  const old=locator.old_root,deps=retained5519||fs.realpathSync(path.join(root,'node_modules'))
  requireThat(typeof old==='string'&&path.isAbsolute(old)&&path.resolve(old)===old&&(successorHistoricalRoot!==null?old===successorHistoricalRoot:(old.startsWith(path.dirname(canonical)+path.sep)||(retained5519!==null&&recovery.verifyIsolatedHistoricalRoots(root,canonical,retained5519,old))))
    &&path.basename(old)==='node_modules'&&fs.realpathSync(old)===old&&old!==deps)
  if(retained5519)requireThat(deps===retained5519&&deps!==fs.realpathSync(path.join(canonical,'node_modules')))
  else requireThat(deps===fs.realpathSync(path.join(canonical,'node_modules')))
  const oldStat=fs.lstatSync(old),newStat=fs.lstatSync(deps)
  requireThat(oldStat.isDirectory()&&newStat.isDirectory()&&oldStat.uid===process.getuid()&&newStat.uid===process.getuid()
    &&oldStat.dev===locator.old_dev&&oldStat.ino===locator.old_ino&&oldStat.uid===locator.old_uid
    &&newStat.dev===locator.new_dev&&newStat.ino===locator.new_ino&&newStat.uid===locator.new_uid
    &&oldStat.dev===newStat.dev&&oldStat.ino!==newStat.ino)
  requireThat(hash(readStable(path.join(old,'.yarn-integrity'),16*1024*1024))===historical.new_integrity_sha256
    &&hash(readStable(path.join(deps,'.yarn-integrity'),16*1024*1024))===current.new_integrity_sha256)
  for(const name of ['expo','metro'])requireThat(json(readStable(path.join(old,name,'package.json'),1024*1024)).version===historical.versions[name])
  const forge=json(readStable(path.join(old,'node-forge/package.json'),1024*1024))
  requireThat(forge.name==='node-forge'&&forge.version==='1.4.4'&&equal(identity(fs.lstatSync(old)),identity(oldStat))&&equal(identity(fs.lstatSync(deps)),identity(newStat)))
  requireThat(git(root,['rev-parse','HEAD']).toString('utf8').trim()===head)
  return true
}
module.exports={FILE,verifyShape,verifyGrowthTransition,contextToolchain,verifyInputs,readReviewedDependencyTransition,verifyHistoricalChain,verifyRetainedHistoricalInstall}
