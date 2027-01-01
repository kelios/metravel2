/** @jest-environment node */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { makeTempDir, removeDir, runIsolatedCli, writeJsonFile, writeTextFile } from './cli-test-utils'
const transition=require('../../scripts/lib/reviewedNumericDependencyTransition')
const policy=require('../../scripts/lib/granularNumericReleasePolicy')
const hash=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex')
const inputs=['package.json','yarn.lock','patches/tr46+3.0.0.patch']
const growthFile='config/bundle-growth-policy.json'
const env={GIT_CONFIG_GLOBAL:'/dev/null',GIT_CONFIG_SYSTEM:'/dev/null',GIT_AUTHOR_NAME:'transition fixture',GIT_AUTHOR_EMAIL:'fixture@example.invalid',GIT_COMMITTER_NAME:'transition fixture',GIT_COMMITTER_EMAIL:'fixture@example.invalid'}
const git=(root:string,...args:string[])=>{const out=runIsolatedCli('git',args,root,env);if(out.status!==0)throw new Error(out.stderr);return out.stdout.trim()}
const write=(root:string,file:string,value:unknown)=>writeJsonFile(path.join(root,file),value)
const commit=(root:string,message:string)=>{git(root,'add','.');git(root,'commit','-qm',message);return git(root,'rev-parse','HEAD')}
const versions={node:process.versions.node,expo:'58.0.21',metro:'0.87.1',zlib:process.versions.zlib,brotli:process.versions.brotli}
const reportToolchain=(lock:string)=>({versions,lockfile:{name:'yarn.lock',fingerprint:lock},fingerprint:hash(JSON.stringify({versions,lockfile:{name:'yarn.lock',fingerprint:lock}}))})
function fixture(){
  const root=fs.realpathSync(makeTempDir('numeric-dependency-transition-'))
  git(root,'init','-q');writeTextFile(path.join(root,'.gitignore'),'.codex-temp/\nnode_modules/\n')
  write(root,'package.json',{scripts:{postinstall:'node scripts/patch.js'},dependencies:{fixture:'1'}});writeTextFile(path.join(root,'yarn.lock'),'old lock');writeTextFile(path.join(root,'scripts/patch.js'),'/* same */');writeTextFile(path.join(root,'patches/tr46+3.0.0.patch'),'removed');writeTextFile(path.join(root,'patches/other.patch'),'unchanged')
  const oldGrowth={anchors:{off:'same'},maintenance:{files:4},grant_cap:{files:8},grants:[],context_transitions:[] as object[]};write(root,growthFile,oldGrowth)
  const original=Object.fromEntries(inputs.map(f=>[f,hash(fs.readFileSync(path.join(root,f)))])),oldGrowthSha=hash(fs.readFileSync(path.join(root,growthFile))),base=commit(root,'accepted source')
  const oldIntegrity=hash('old integrity'),newIntegrity=hash('new integrity');writeTextFile(path.join(root,'node_modules/.yarn-integrity'),'new integrity');write(root,'node_modules/expo/package.json',{version:versions.expo});write(root,'node_modules/metro/package.json',{version:versions.metro})
  write(root,'package.json',{scripts:{postinstall:'node scripts/patch.js'},dependencies:{fixture:'2'}});writeTextFile(path.join(root,'yarn.lock'),'new lock');fs.rmSync(path.join(root,inputs[2]))
  const records=Object.fromEntries(inputs.map(f=>[f,{old:original[f],new:fs.existsSync(path.join(root,f))?hash(fs.readFileSync(path.join(root,f))):null}]))
  const reference=Buffer.from(JSON.stringify({release_sha:base}));write(root,policy.REFERENCE,JSON.parse(reference.toString()));const interim=commit(root,'reviewed dependencies')
  const oldContext=transition.contextToolchain(root,base,oldIntegrity).fingerprint,newContext=transition.contextToolchain(root,interim,newIntegrity).fingerprint
  const oldReport=reportToolchain(records['yarn.lock'].old),newReport=reportToolchain(records['yarn.lock'].new!)
  const transitionRow=(field:string,from:string,to:string,files:string[])=>({task:5400,field,from,to,base_sha:base,variants:['assistant-off','assistant-on'],inputs:files.map(f=>({path:f,before_sha256:records[f].old})),owner:'source',reviewed_by:'peer',reviewed_at:'2026-01-01T10:00:00Z',reason:'exact synthetic dependency update'})
  const newGrowth={...oldGrowth,context_transitions:[transitionRow('report_toolchain',oldReport.fingerprint,newReport.fingerprint,['yarn.lock']),transitionRow('context_toolchain',oldContext,newContext,inputs)]};write(root,growthFile,newGrowth)
  const e={install_log:'yarn install v1.22.22\nApplying patches...\nDone in 1.0s.\n',audit_log:'yarn run v1.22.22\n$ node scripts/yarn-audit-high.js\nyarn audit: OK (high/critical: 0, moderate: 78, low: 1)\nDone in 1.0s.\n',manifest_lock:`${records['package.json'].new}  package.json\n${records['yarn.lock'].new}  yarn.lock\n`,install_exit:'0\n',audit_exit:'0\n'}
  const proofs=Object.fromEntries(Object.entries(e).map(([k,v])=>[k,hash(v)]));for(const [k,v] of Object.entries(e))writeTextFile(path.join(root,'.codex-temp/deploy/dependency-transitions',proofs[k]),v)
  const receipt={schema:'reviewed-numeric-dependency-transition-v1',task:5400,base_sha:base,reference_sha256:hash(reference),inputs:records,old_integrity_sha256:oldIntegrity,new_integrity_sha256:newIntegrity,old_context_toolchain:oldContext,new_context_toolchain:newContext,old_report_toolchain:oldReport.fingerprint,new_report_toolchain:newReport.fingerprint,versions,old_growth_sha256:oldGrowthSha,new_growth_sha256:hash(fs.readFileSync(path.join(root,growthFile))),evidence:proofs}
  write(root,transition.FILE,receipt);commit(root,'reviewed transition');write(root,policy.POLICY,{schema:'reviewed-stable-numeric-release-v1',task:5353,mode:'stable',release_tree_sha256:policy.fingerprintReleaseTree(root),reference_sha256:hash(reference)});const candidate=commit(root,'bind exact tree')
  return {root,base,interim,candidate,receipt,oldGrowth,newGrowth,oldReport,newReport}
}
it('replays direct archives before a single fresh admission and rejects drift during replay',()=>{
  jest.isolateModules(()=>{
    const root=fs.realpathSync(process.cwd()), rev='a'.repeat(40), tree='b'.repeat(40)
    const history=require('../../scripts/lib/reviewedNumericOffHistory')
    const current=require('../../scripts/lib/reviewedNumericOffOnlyCurrentTransition693161')
    const release=require('../../scripts/lib/granularNumericReleasePolicy')
    const binding={bound:true,policyBytes:Buffer.from('initial policy'),referenceBytes:fs.readFileSync(path.join(root,release.REFERENCE))}
    const archive=()=>({links:[],gitPath:[history.ANCHOR_SHA]})
    const live=jest.fn(()=>({sourceSha:rev,sourceTree:tree,canonicalRoot:root,acceptedAnchor:{}}))
    current.chain={...current.chain,verifyCurrentOffOnlyDependencyContext:live,assertVerifiedCurrentOffOnlyDependencyContext:(value:unknown)=>value}
    history.archiveSteps=archive
    history.steps=jest.fn(archive)
    release.validateCommittedPolicyAt=(_root:string,sha:string)=>{
      if(sha!==rev)throw Error('reached independent historical checks')
      return binding
    }
    let headTree=tree, receipt=JSON.stringify({schema:history.SCHEMA})
    const child=require('node:child_process')
    const spy=jest.spyOn(child,'execFileSync').mockImplementation((...params:unknown[])=>{
      const args=params[1] as string[]
      if(args[0]==='ls-tree')return Buffer.from('100644 blob '+tree+'\t'+transition.FILE+'\0')
      if(args[0]==='show')return Buffer.from(receipt)
      if(args[0]==='rev-parse'){
        if(args[1]==='--git-common-dir')return Buffer.from('.git')
        if(args[1]===rev+'^')return Buffer.from(history.ANCHOR_SHA)
        if(args[1]==='HEAD')return Buffer.from(args.length===2?rev:rev+'\n'+headTree)
      }
      throw Error('unanticipated Git read')
    })
    try{
      const dep=require('../../scripts/lib/reviewedNumericDependencyTransition')
      const start=()=>dep.beginDirectReplay(root,root,rev,binding)
      const replay=start()
      expect(live).not.toHaveBeenCalled()
      expect(()=>replay.verify(rev,binding)).toThrow('reached independent historical checks')
      expect(()=>replay.verify(rev,binding)).toThrow('Unverified')
      expect(live).toHaveBeenCalledTimes(1)
      expect(()=>start().verify('c'.repeat(40),binding)).toThrow('Unverified')
      for(const field of ['policyBytes','referenceBytes']){
        expect(()=>start().verify(rev,{...binding,[field]:Buffer.from('changed')})).toThrow('Unverified')
      }
      const treeDrift=start()
      headTree='d'.repeat(40)
      expect(()=>treeDrift.verify(rev,binding)).toThrow('Unverified')
      headTree=tree
      const receiptDrift=start()
      receipt+=' '
      expect(()=>receiptDrift.verify(rev,binding)).toThrow('Unverified')
      const mutated=start()
      mutated.archives.gitPath.push(rev)
      expect(()=>mutated.verify(rev,binding)).toThrow('Unverified')
      expect(live).toHaveBeenCalledTimes(1)
      history.steps.mockReturnValueOnce({...archive(),gitPath:[rev]})
      expect(()=>start().verify(rev,binding)).toThrow('Unverified')
      expect(live).toHaveBeenCalledTimes(2)
      expect(()=>dep.readReviewedDependencyTransition(root,rev,binding)).toThrow('reached independent historical checks')
      expect(live).toHaveBeenCalledTimes(3)
      const late=start()
      live.mockImplementationOnce(()=>{throw Error('expired live proof')})
      expect(()=>late.verify(rev,binding)).toThrow('expired live proof')
      expect(()=>late.verify(rev,binding)).toThrow('Unverified')
      expect(live).toHaveBeenCalledTimes(4)
    }finally{spy.mockRestore()}
  })
})
describe('reviewed dependency transition preserves exact stable lineage context',()=>{
  it('binds exact installed integrity and audited logs, never changes the ordinary growth envelope',()=>{
    const f=fixture();try{
      expect(transition.readReviewedDependencyTransition(f.root,f.interim)).toBeNull()
      expect(transition.readReviewedDependencyTransition(f.root,f.candidate)).toEqual(f.receipt)
      expect(transition.contextToolchainMatches(f.receipt.old_context_toolchain,f.receipt.new_context_toolchain,f.receipt)).toBe(true)
      expect(transition.contextToolchainMatches(f.receipt.old_context_toolchain,'unreviewed',f.receipt)).toBe(false)
      expect(transition.contextToolchainMatches(f.receipt.old_context_toolchain,f.receipt.new_context_toolchain,null)).toBe(false)
      expect(transition.reportToolchainMatches(f.oldReport,f.newReport,f.receipt)).toBe(true)
      expect(transition.reportToolchainMatches(f.oldReport,{...f.newReport,versions:{...versions,brotli:'other'}},f.receipt)).toBe(false)
      expect(()=>transition.verifyInputs(f.root,f.candidate,{...f.receipt,inputs:{...f.receipt.inputs,'yarn.lock':{...f.receipt.inputs['yarn.lock'],new:'f'.repeat(64)}}})).toThrow()
      expect(()=>transition.verifyGrowthTransition(f.oldGrowth,{...f.newGrowth,maintenance:{files:100}},f.receipt)).toThrow()
      expect(()=>transition.verifyGrowthTransition(f.oldGrowth,{...f.newGrowth,context_transitions:[...f.newGrowth.context_transitions,f.newGrowth.context_transitions[0]]},f.receipt)).toThrow()
      const integrity=path.join(f.root,'node_modules/.yarn-integrity');fs.writeFileSync(integrity,'unreviewed');expect(()=>transition.readReviewedDependencyTransition(f.root,f.candidate)).toThrow();fs.writeFileSync(integrity,'new integrity')
      const audit=path.join(f.root,'.codex-temp/deploy/dependency-transitions',f.receipt.evidence.audit_log);fs.writeFileSync(audit,'forged');expect(()=>transition.readReviewedDependencyTransition(f.root,f.candidate)).toThrow()
    }finally{removeDir(f.root)}
  })
})
