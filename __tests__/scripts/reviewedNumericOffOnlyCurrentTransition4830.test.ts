/** @jest-environment node */
export {}
const current = require('../../scripts/lib/reviewedNumericOffOnlyCurrentTransition4830')
const anchor = require('../../scripts/lib/reviewedNumericAcceptedOffAnchor4830')
const lineage = require('../../scripts/lib/granularNumericLineage')
const policy = require('../../scripts/lib/granularNumericReleasePolicy')
const {runIsolatedGit}=require('./cli-test-utils')
const firstReferenceSourceSha='193e6bb2295aebb827c3c30c55a5ef4918e1df5b'
const historical=runIsolatedGit(['show',`${firstReferenceSourceSha}:config/granular-numeric-reference.json`],process.cwd())
if(historical.status!==0)throw new Error('First OFF historical descriptor unavailable')
const descriptor=JSON.parse(historical.stdout)
const baseSha = anchor.ANCHOR_SHA, baseTree = anchor.ANCHOR_TREE
const referenceSha256 = 'c99a9ed8594b6ca7dbc7dd0b36149b1cd3d8bace4649910397c44b4ca8592b3f'
const priorSha = 'a'.repeat(40), priorTree = 'b'.repeat(40), proofSha256 = 'c'.repeat(64)
const currentSha = 'd'.repeat(40), currentTree = 'e'.repeat(40)
const hold = {schema:current.SCHEMA,task:5539,base_sha:baseSha,base_tree:baseTree,reference_sha256:referenceSha256,proof_base_sha:null,proof_base_tree:null,current_proof_sha256:null}
const final = {...hold,proof_base_sha:priorSha,proof_base_tree:priorTree,current_proof_sha256:proofSha256}

describe('reviewed first OFF-only source transition: shape is not admission',()=>{
  it('requires exact HOLD placeholder and complete current final proof pins',()=>{
    expect(current.validateOffOnlyTransitionRecordShape(hold,true)).toBe(true)
    expect(current.validateOffOnlyTransitionRecordShape(final)).toBe(true)
    expect(()=>current.validateOffOnlyTransitionRecordShape(hold)).toThrow()
    expect(()=>current.validateOffOnlyTransitionRecordShape(final,true)).toThrow()
    for (const change of [{base_sha:priorSha},{base_tree:priorTree},{reference_sha256:proofSha256},
      {proof_base_sha:baseSha},{proof_base_tree:null},{current_proof_sha256:null},{current_proof_sha256:'x'.repeat(64)},
      {schema:'reviewed-numeric-dependency-transition-c67-v29-forward-sixth-ba026-v7'}, {task:5353},{extra:true}]) {
      expect(()=>current.validateOffOnlyTransitionRecordShape({...final,...change})).toThrow()
    }
  })
  it('never promotes a shape-only or copied historical receipt to current or historical authority',()=>{
    const forged=Object.freeze({sourceSha:currentSha,sourceTree:currentTree,baseSha,baseTree,historyOnly:true})
    expect(()=>current.assertVerifiedCurrentOffOnlyDependencyContext(forged)).toThrow()
    expect(()=>current.assertVerifiedCurrentDependencyTransition(forged)).toThrow()
    expect(()=>anchor.observedMarkerForAcceptedAnchor(forged)).toThrow()
    expect(()=>current.verifyCurrentOffOnlyDependencyContext({root:'/synthetic',canonicalRoot:'/synthetic',currentSha,currentBinding:{bound:true,referenceBytes:Buffer.from('{}')}})).toThrow()
    expect(()=>anchor.verifyAcceptedOffAnchor4830({root:'/synthetic',canonicalRoot:'/synthetic',history:[],previousSha:baseSha,currentSha,currentBinding:{bound:true,referenceBytes:Buffer.from('{}')},descriptor})).toThrow()
  })
  it('requires an actual numeric zero install exit, not the differently typed string or a failing result',()=>{
    const acceptedOrigin={proof_base_sha:priorSha,proof_base_tree:priorTree}
    const install={source_sha:priorSha,source_tree:priorTree,dependency_root:'/Users/juliasavran/PhpstormProjects/.s49-fe-v29-prior-proof-20261231/canonical/node_modules',exit_code:0}
    expect(current.validateAcceptedInstallOriginShape(install,acceptedOrigin)).toBe(true)
    expect(()=>current.validateAcceptedInstallOriginShape({...install,exit_code:'0'},acceptedOrigin)).toThrow()
    expect(()=>current.validateAcceptedInstallOriginShape({...install,exit_code:1},acceptedOrigin)).toThrow()
    expect(()=>current.validateAcceptedInstallOriginShape({...install,source_sha:currentSha},acceptedOrigin)).toThrow()
  })
  it('requires the actual ordinary audit argv and numeric exit statuses',()=>{
    const proof={source_sha:priorSha,source_tree:priorTree},evidence={audit_raw:proofSha256,audit_log:proofSha256,audit_exit:proofSha256}
    const audit={schema:'reviewed-off-only-4830-current-audit-command-v1',source_sha:priorSha,source_tree:priorTree,raw_sha256:proofSha256,strict_log_sha256:proofSha256,strict_exit_sha256:proofSha256,raw_argv_sha256:proofSha256,strict_argv_sha256:proofSha256,raw_stderr_sha256:proofSha256,strict_stderr_sha256:proofSha256,raw_exit_code:6,strict_exit_code:0,raw_started_at:'fixture',raw_finished_at:'fixture',strict_started_at:'fixture',strict_finished_at:'fixture'}
    const cwd='/Users/juliasavran/PhpstormProjects/.s49-fe-v29-prior-proof-20261231/canonical',rawArgv={cwd,argv:['yarn','audit','--json']},strictArgv={cwd,argv:['node','scripts/yarn-audit-high.js']}
    expect(current.validateActualAuditCommandShape(audit,rawArgv,strictArgv,proof,evidence)).toBe(true)
    expect(()=>current.validateActualAuditCommandShape({...audit,raw_exit_code:0},rawArgv,strictArgv,proof,evidence)).toThrow()
    expect(()=>current.validateActualAuditCommandShape({...audit,strict_exit_code:'0'},rawArgv,strictArgv,proof,evidence)).toThrow()
    expect(()=>current.validateActualAuditCommandShape(audit,{cwd,argv:['yarn','audit']},strictArgv,proof,evidence)).toThrow()
    expect(()=>current.validateActualAuditCommandShape(audit,rawArgv,{cwd:'/synthetic',argv:strictArgv.argv},proof,evidence)).toThrow()
    expect(()=>current.validateActualAuditCommandShape({...audit,strict_stderr_sha256:null},rawArgv,strictArgv,proof,evidence)).toThrow()
  })
  it('requires the exact accepted OFF parent in native hook ranges; rejects ambient Git overrides',()=>{
    const ownerRoot='/Users/juliasavran/PhpstormProjects/.s49-fe-v29-prior-proof-20261231/release-owner'
    const nativeEnv={GIT_EXEC_PATH:'/Applications/Xcode.app/Contents/Developer/usr/libexec/git-core',MT_PRE_PUSH_REQUIRED:'1',MT_PRE_PUSH_RANGES:`\n${baseSha} ${baseSha} ${currentSha}`}
    expect(current.validateCurrentNativePhaseShape(nativeEnv,ownerRoot,currentSha)).toBe(true)
    expect(current.validateCurrentNativePhaseShape({},ownerRoot,currentSha)).toBe(false)
    for(const change of [{GIT_DIR:'/synthetic'},{GIT_PREFIX:'other'},{GIT_EXEC_PATH:'/tmp/git'},
      {MT_PRE_PUSH_REQUIRED:'0'},{MT_PRE_PUSH_RANGES:`\n${priorSha} ${priorSha} ${currentSha}`},{git_exec_path:'/tmp/git'}]){
      expect(()=>current.validateCurrentNativePhaseShape({...nativeEnv,...change},ownerRoot,currentSha)).toThrow()
    }
    expect(()=>current.validateCurrentNativePhaseShape(nativeEnv,'/synthetic',currentSha)).toThrow()
    expect(()=>current.validateCurrentNativePhaseShape({},ownerRoot,baseSha)).toThrow()
    expect(()=>current.validateCurrentNativePhaseShape({MT_PRE_PUSH_REQUIRED:'1'},ownerRoot,currentSha)).toThrow()
  })
  it('accepts only the independently observed one-pack historical metadata transition, never arbitrary refreshes',()=>{
    const packPath='pack/pack-5dad65c57f2782aedf20833002e74ac47520bb8b.pack'
    const packSha256='ec48776e2823f245c1db3749d82874dc38448cdcca9fd0ff1b99d44acd023fe7'
    const shared={dev:16777234,ino:148001722,uid:501,gid:20,mode:33024,links:1,size:243556517}
    const accepted={old:{path:packPath,metadata:{...shared,mtime_ms:1798681588649.1777,ctime_ms:1798681588687.5735},sha256:packSha256},after:{path:packPath,metadata:{...shared,mtime_ms:1798757661316.293,ctime_ms:1798757661316.3005},sha256:packSha256},bytes_unchanged:true,provenance_not_claimed:true}
    expect(current.assertExactAcceptedPackMetadataTransition(accepted)).toBe(true)
    for(const after of [{...accepted.after,path:'pack/other.pack'}, {...accepted.after,sha256:proofSha256},
      {...accepted.after,metadata:{...accepted.after.metadata,ino:148001723}},
      {...accepted.after,metadata:{...accepted.after.metadata,mtime_ms:1798757661316.5}},
      {...accepted.after,metadata:{...accepted.after.metadata,mode:33060}}]){
      expect(()=>current.assertExactAcceptedPackMetadataTransition({...accepted,after})).toThrow()
    }
    expect(()=>current.assertExactAcceptedPackMetadataTransition({...accepted,provenance_not_claimed:false})).toThrow()
  })
  it('requires the exact first accepted OFF descriptor and does not qualify dormant ON',()=>{
    expect(lineage.offOnlyDescriptorShape(descriptor)).toBe(true)
    expect(descriptor.release_sha).toBe(baseSha)
    expect(descriptor.schema).toBe(lineage.OFF_ONLY_SCHEMA)
    for(const change of [{release_sha:priorSha},{accepted_anchor_evidence_sha256:proofSha256},{variants:{'assistant-off':descriptor.assistant_off,'assistant-on':descriptor.assistant_off}},
      {assistant_off:{...descriptor.assistant_off,source_sha:priorSha}},{dormant_historical_on:{...descriptor.dormant_historical_on,source_sha:baseSha}},{extra:true}]){
      expect(()=>lineage.offOnlyDescriptorShape({...descriptor,...change})).toThrow()
    }
    expect(()=>lineage.descriptorShape(descriptor,true)).toThrow()
  })
  it('accepts explicit disabled v2 only with the exact v3 reference; compiler remains OFF',()=>{
    const childProcess=require('node:child_process')
    const ref=Buffer.from(JSON.stringify(descriptor,null,2)+'\n')
    let mode={schema:'reviewed-assistant-release-mode-v2',task:5353,mode:'disabled',reference_sha256:referenceSha256}
    const spy=jest.spyOn(childProcess,'execFileSync').mockImplementation(((_cmd:string,args:string[])=>{
      if(args[0]==='ls-tree')return Buffer.from(`100644 blob ${priorSha}\tconfig/assistant-release-mode.json\0`)
      if(args[0]==='show')return Buffer.from(JSON.stringify(mode))
      throw new Error('unexpected fixture command')
    }) as any)
    try{
      const binding={bound:true,referenceBytes:ref}
      expect(policy.readCommittedAssistantReleaseMode('/synthetic',currentSha,binding)).toBe('disabled')
      expect(policy.assertAssistantBuildMode('/synthetic',{source_sha:currentSha,flags:{EXPO_PUBLIC_AI_ASSISTANT:'<unset>'}},binding)).toBe('disabled')
      expect(()=>policy.assertAssistantBuildMode('/synthetic',{source_sha:currentSha,flags:{EXPO_PUBLIC_AI_ASSISTANT:'1'}},binding)).toThrow()
      expect(()=>policy.assertAssistantBuildMode('/synthetic',{source_sha:currentSha,flags:{}},binding)).toThrow()
      mode={...mode,mode:'enabled'};expect(()=>policy.readCommittedAssistantReleaseMode('/synthetic',currentSha,binding)).toThrow()
      mode={...mode,mode:'disabled',reference_sha256:proofSha256};expect(()=>policy.readCommittedAssistantReleaseMode('/synthetic',currentSha,binding)).toThrow()
      mode={...mode,reference_sha256:referenceSha256,schema:'reviewed-assistant-release-mode-v1'};expect(()=>policy.readCommittedAssistantReleaseMode('/synthetic',currentSha,binding)).toThrow()
    }finally{spy.mockRestore()}
  })
})
