/** @jest-environment node */
export {}
const recovery=require('../../scripts/lib/reviewedNumericC67UaRecovery')
const policy=require('../../scripts/lib/granularNumericReleasePolicy')
const path=require('node:path')
const {makeTempDir,runNodeCli}=require('./cli-test-utils')
const root=path.resolve(__dirname,'../..')
const hash=(n:string)=>n.repeat(64)
const shape=()=>({schema:recovery.SCHEMA,task:5539,base_sha:recovery.ACCEPTED,reference_sha256:'7d044735034360eacc0f9839a2f58354155c8b55ac14caaa006500042deb9373',
  inputs:{'yarn.lock':{old:'5cdc9e2459ee4f064a5b187dbc0241fbe1269e50fb5770656f3c03f58775e03d',new:'c6d218cbb3a17651874c2e243e97a562456b3748a65b8d0f3aed66d8ab7b024d'}},
  old_integrity_sha256:'b25a6de48429c79af90cec1bd6b5f5c088b4ad4b09807ca8034fa2d2dae0a572',new_integrity_sha256:'aefa5e44a7c16d5ed6bb0c8b0542f7d775837687bab958d202b170ea227f68ae',
  old_context_toolchain:'6c03aa12edbe037768d46af9bd1b021c2b6c356c3499738b0853577348234ae8',new_context_toolchain:'f9fce33880864ae20ef1796c10208c50a496cf43ddbe6279c3426159979c7d6f',
  old_report_toolchain:'f96326beb0025bbc3e504bdcd8188b98b896e9241e42e224fd1f59e055baa8cb',new_report_toolchain:'cf78e42d2551024cc5fcf7d94af96ed654e107574a2cb508fc31e31156197dff',
  versions:{node:'22.24.0',expo:'58.0.21',metro:'0.87.1',zlib:'1.4-02826db',brotli:'1.1.0'},
  old_growth_sha256:'bd746f8305fb10e1f8961a9ca77c0753e6d00811450df854f05861279d5c136b',new_growth_sha256:'072290d62e3df46e67a4ea95e6690a2f591820723bcd85bb3d95800f3086b36a',
  evidence:{install_log:'aeb1dc08de2a0a67984738aeb1011df4267541ab8aa96efc6a4227f84684c169',install_exit:'9a271f2a916b0b6ee6cecb2426f0b3206ef074578be55d9bc94f6f3fe3ab86aa',audit_log:'32068be03542613a73cf0779f8768e46edb759ad690f019458ba31e7fb69c471',audit_exit:'9a271f2a916b0b6ee6cecb2426f0b3206ef074578be55d9bc94f6f3fe3ab86aa',manifest_lock:'e1ecb6b3ebc2c38a67b3c9438a5a72b0c42858facf1ececf7c8fb4db30e4c437',adoption:hash('6'),inventory:'650470ff5de433c97794a19ec53f59deff59a2fef23604dc70c9bf3ca74aa308',v3b_red:'4048e07d621cb78e4bafb08d585b8ac89b41a471d2334d5b6353c58dc1b4d0a4',inventory_diff:'6759b28572c613c783822886a9fd7a4a0ab524bcc9cfc622b998c4c3a9f6d98a'}})
// Synthetic pure-validation fixtures only, never persisted or used as a real
// reviewed receipt. Production reads require the independent content hash.
function registry(){
  const bridge='../web-ssr/current/client'; const c57Sha='b82ffc6930d9706275366d3cdef991fbd014f0d9'
  const c57PredecessorSha='56a2f5ae1ac4d117a10b2e10a4e89bd0c1a36983'
  const yes=(sha:string,prev:string,publication:string,receipt:string)=>({sha,state:'finalized',mode:'code',schema_version:2,previous:prev,restore:prev,publication,previous_client:bridge,restore_client:bridge,receipt_sha256:receipt,receipt_exists:true,receipt_lexists:true,release_exists:true,release_lexists:true})
  const value={schema:'reviewed-authoritative-code-receipt-read-c67-absence-v1',observed_at:'2026-12-30T01:03:22.932649+00:00',current_sha:recovery.ACCEPTED,
    client_marker_sha256:'771d0795b1e1c7ecc9754fbac3c011971e37d1181a9fd5c57a1e2dd6bd089f41',client_bridge:bridge,
    server_backend_sha:'7763a99d5d64e495290a62fe8e0135472e6f943d',publication_helper_sha256:'56e70c7e224e885591943b22088ddb2ffefef564830c56a11f10ff71dee3470d',receipts_regular_dir:true,
    previous_client_marker_sha256:'21ec4366b7a0d6de24efd818d1b1ff221b59e2451c208b227f226b21564993dd',absence_checked_before_after_stable_metadata:true,
    release_records:[yes(recovery.ACCEPTED,c57Sha,'309b6f35874a7bb6ff543a3b50cf34f7','eb10ce41386a1af394b0ad6925b8925a7430b9a7b90391fbf9968542b21eb041'),yes(c57Sha,c57PredecessorSha,'88a0a3a22a0cb47178a166f91bfcdad6','e2564d949558e1c211e06935a12ef6791b4cc92c4d2fc5cad2727d804f7cdc19'),{sha:recovery.SKIPPED,receipt_exists:false,receipt_lexists:false,release_exists:false,release_lexists:false}]}
  return {value,review:{registry_read_sha256:'0f20fe7d9d4127edb5a89b18fc4b025f42720d9fd2287ccb69511172fc6af0ec',registry_observed_at:value.observed_at,registry_backend_sha:value.server_backend_sha}}
}
function adoption(r:ReturnType<typeof shape>){return {schema:'reviewed-c67-ua-retained-install-v1',task:r.task,status:'PASS',prior_main:recovery.SKIPPED,swap_attempted:true,swap_returned:true,old_tree_preserved:true,old_root:'/private/tmp/synthetic/node_modules',old:{dev:1,ino:2,uid:process.getuid!(),integrity_sha256:r.old_integrity_sha256},new:{dev:1,ino:3,uid:process.getuid!(),integrity_sha256:r.new_integrity_sha256},package_sha256:'9ef270b44004e815225ea141b49b5a2b59cd42b8b38b1c8866eb4b00839c509a',lock_sha256:r.inputs['yarn.lock'].new,install_log:r.evidence.install_log,audit_log:r.evidence.audit_log,install_exit:r.evidence.install_exit,audit_exit:r.evidence.audit_exit,manifest_lock:r.evidence.manifest_lock,inventory:r.evidence.inventory,v3b_red:r.evidence.v3b_red,inventory_diff:r.evidence.inventory_diff}}
describe('exact direct C67 dependency recovery cannot generalize to other releases',()=>{
  it('applies the macOS loader transform once while repeated postinstall preserves exact bytes',()=>{
    if(process.platform!=='darwin')return
    const fs=require('node:fs')
    const lab=fs.realpathSync(makeTempDir('c67-lightningcss-idempotence-'))
    try{
      const script=path.join(lab,'scripts/fix-lightningcss.js'),driver=path.join(lab,'node_modules/@expo/metro-config/node_modules/lightningcss/node/index.js')
      fs.mkdirSync(path.dirname(script),{recursive:true});fs.mkdirSync(path.dirname(driver),{recursive:true})
      fs.copyFileSync(path.join(root,'scripts/fix-lightningcss.js'),script)
      fs.writeFileSync(driver,"if (process.env.CSS_TRANSFORMER_WASM) {\n  module.exports = require(`../pkg`);\n} else {\n  try {\n    module.exports = require(`lightningcss-${parts.join('-')}`);\n  } catch (err) {\n    module.exports = require(`../lightningcss.${parts.join('-')}.node`);\n  }\n}")
      expect(runNodeCli([script]).status).toBe(0);const once=fs.readFileSync(driver)
      expect(once.toString('utf8')).toContain('On macOS, always prefer ARM64 if available')
      expect(runNodeCli([script]).status).toBe(0);expect(fs.readFileSync(driver)).toEqual(once)
      expect(runNodeCli([script]).status).toBe(0);expect(fs.readFileSync(driver)).toEqual(once)
    }finally{fs.rmSync(lab,{recursive:true,force:true})}
  })

  it('recognizes contaminated skipped history only to reject it; unsealed bytes cannot activate',()=>{
    expect(recovery.isRecoverySegment([recovery.SKIPPED])).toBe(true)
    expect(recovery.isRecoverySegment(['f'.repeat(40),recovery.SKIPPED])).toBe(true)
    expect(recovery.isRecoverySegment(['f'.repeat(40)])).toBe(false)
    expect(()=>recovery.readReviewBytes(Buffer.from('{}'))).toThrow()
    expect(()=>recovery.readReviewBytes(Buffer.from(JSON.stringify(shape())))).toThrow()
    expect(()=>recovery.readReviewBytes(null)).toThrow()
  })
  it('requires exact lock-only old and fixed rows, genuine evidence keys, and no old task reuse',()=>{
    const r=shape();expect(()=>recovery.verifyTransitionShape(r)).not.toThrow()
    for(const bad of [{...r,task:5519},{...r,base_sha:recovery.SKIPPED},{...r,reference_sha256:hash('a')},{...r,inputs:{...r.inputs,'package.json':{old:hash('1'),new:hash('2')}}},{...r,inputs:{'yarn.lock':{...r.inputs['yarn.lock'],new:hash('c')}}},{...r,versions:{...r.versions,metro:'new'}},{...r,new_integrity_sha256:r.old_integrity_sha256},{...r,new_context_toolchain:'pending'},{...r,evidence:{...r.evidence,audit_exit:null}},{...r,evidence:{...r.evidence,skip:true}}])expect(()=>recovery.verifyTransitionShape(bad)).toThrow()
  })
  it('pins real C65/C57 finalized source and rejects C67 existence or substituted private receipt',()=>{
    const {value,review}=registry();expect(()=>recovery.validateRegistrySnapshot(value,review)).not.toThrow()
    for(const bad of [{...value,current_sha:recovery.SKIPPED},{...value,observed_at:'2026-12-29T01:00:00Z'},{...value,absence_checked_before_after_stable_metadata:false},{...value,client_marker_sha256:hash('d')},{...value,release_records:[{...value.release_records[0],state:'prepared'},...value.release_records.slice(1)]},{...value,release_records:[{...value.release_records[0],receipt_sha256:hash('e')},...value.release_records.slice(1)]},{...value,release_records:[...value.release_records.slice(0,2),{...value.release_records[2],receipt_lexists:true}]},{...value,release_records:[...value.release_records.slice(0,2),{...value.release_records[2],release_lexists:true}]},{...value,release_records:value.release_records.slice(0,2)}])expect(()=>recovery.validateRegistrySnapshot(bad,review)).toThrow()
    // JSON fixture shape alone NEVER authorizes: byte hash is independently pinned.
    expect(()=>recovery.verifyRegistryBytes(Buffer.from(JSON.stringify(value)),review)).toThrow()
  })
  it('rejects incorrect predecessor, contaminated skipped history, extra product path or unbound tree',()=>{
    const base=policy.validateCommittedPolicyAt(root,recovery.ACCEPTED),skipped=policy.validateCommittedPolicyAt(root,recovery.SKIPPED)
    const currentSha='a'.repeat(40),params={history:[recovery.SKIPPED],previousSha:recovery.ACCEPTED,currentSha,parents:[currentSha,recovery.SKIPPED],actualHistory:[currentSha,recovery.SKIPPED,recovery.ACCEPTED],changedPaths:recovery.PATHS,currentBinding:skipped,base,skipped}
    expect(()=>recovery.verifyPolicySegment(params)).not.toThrow()
    for(const bad of [{...params,history:['f'.repeat(40),recovery.SKIPPED]},{...params,previousSha:recovery.SKIPPED},{...params,parents:[currentSha,recovery.ACCEPTED]},{...params,actualHistory:[currentSha,recovery.ACCEPTED]},{...params,changedPaths:[...params.changedPaths,'app/extra.tsx']},{...params,currentBinding:{...skipped,bound:false}},{...params,base:{...base,policyBytes:Buffer.from('{}')}},{...params,skipped:{...skipped,referenceBytes:Buffer.from('{}')}}])expect(()=>recovery.verifyPolicySegment(bad)).toThrow()
  })
  it('appends exactly two context rows and refuses grant/cap mutation, one variant or unnamed lock input',()=>{
    const r=shape(),before={anchors:{off:'same'},maintenance:{files:4},grant_cap:{files:8},grants:[],context_transitions:[] as object[]}
    const row=(field:string,from:string,to:string)=>({task:r.task,field,from,to,base_sha:r.base_sha,variants:['assistant-off','assistant-on'],inputs:[{path:'yarn.lock',before_sha256:r.inputs['yarn.lock'].old}],owner:'source',reviewed_by:'peer',reviewed_at:'2026-12-30T02:00:00Z',reason:'synthetic pure check'})
    const next={...before,context_transitions:[row('report_toolchain',r.old_report_toolchain,r.new_report_toolchain),row('context_toolchain',r.old_context_toolchain,r.new_context_toolchain)]}
    expect(()=>recovery.verifyGrowthTransition(before,next,r)).not.toThrow()
    for(const bad of [{...next,maintenance:{files:100}},{...next,grants:[{unknown:1}]},{...next,context_transitions:[next.context_transitions[0]]},{...next,context_transitions:[next.context_transitions[0],{...next.context_transitions[1],variants:['assistant-off']}]},{...next,context_transitions:[next.context_transitions[0],{...next.context_transitions[1],inputs:[{path:'package.json',before_sha256:hash('a')}]}]},{...next,context_transitions:[next.context_transitions[0],{...next.context_transitions[1],reviewed_by:'source'}]}])expect(()=>recovery.verifyGrowthTransition(before,bad,r)).toThrow()
  })
  it('requires actual ordinary frozen installation, returned atomic swap, old retained tree, and audit evidence',()=>{
    const r=shape(),a=adoption(r);expect(()=>recovery.validateAdoption(a,r)).not.toThrow()
    for(const bad of [{...a,swap_returned:false},{...a,old_tree_preserved:false},{...a,prior_main:recovery.ACCEPTED},{...a,old_root:'../node_modules'},{...a,old:{...a.old,ino:a.new.ino}},{...a,new:{...a.new,uid:a.new.uid+1}},{...a,new:{...a.new,integrity_sha256:hash('f')}},{...a,audit_exit:hash('f')},{...a,lock_sha256:hash('f')},{...a,package_sha256:hash('f')}])expect(()=>recovery.validateAdoption(bad,r)).toThrow()
  })
  it('requires exact failed audit job, every other expected job, and actual red advisory excerpt',()=>{
    const result={"headSha":"5e7fcb263c461075d479f4512ea3ac73ec6cae9e","status":"completed","conclusion":"failure","jobs":[{"name":"agent-tooling","databaseId":162932661231,"status":"completed","conclusion":"success"},{"name":"lint","databaseId":162932661640,"status":"completed","conclusion":"success"},{"name":"runtime-config-diagnostics","databaseId":162932661677,"status":"completed","conclusion":"success"},{"name":"commit-identities","databaseId":162932661723,"status":"completed","conclusion":"success"},{"name":"smoke-critical","databaseId":162932661729,"status":"completed","conclusion":"success"},{"name":"dependency-audit","databaseId":162932661976,"status":"completed","conclusion":"failure"},{"name":"e2e-selective","databaseId":162932663894,"status":"completed","conclusion":"skipped"},{"name":"app-targeted-tests","databaseId":162932664230,"status":"completed","conclusion":"skipped"},{"name":"validator-contract-checks","databaseId":162932664631,"status":"completed","conclusion":"skipped"},{"name":"schema-contract-checks","databaseId":162932665486,"status":"completed","conclusion":"skipped"},{"name":"quality-summary","databaseId":162934157064,"status":"completed","conclusion":"success"}]};const excerpt=Buffer.from("2026-12-30T00:55:29.2419223Z 5e7fcb263c461075d479f4512ea3ac73ec6cae9e\n2026-12-30T00:55:31.4581409Z yarn audit: untriaged low/moderate advisories (high/critical: 0, moderate: 80, low: 1):\n2026-12-30T00:55:31.4582060Z   - GHSA-XMCR-VGRJ-VXJ8 ua-parser-js (moderate)\n2026-12-30T00:55:31.4773461Z ##[error]Process completed with exit code 1.\n")
    expect(()=>recovery.verifyCi(result,excerpt)).not.toThrow()
    for(const bad of [{...result,headSha:recovery.ACCEPTED},{...result,status:'in_progress'},{...result,conclusion:'success'},{...result,jobs:result.jobs.filter(j=>j.name!=='quality-summary')},{...result,jobs:result.jobs.map(j=>j.name==='dependency-audit'?{...j,conclusion:'success'}:j)},{...result,jobs:result.jobs.map(j=>j.name==='smoke-critical'?{...j,conclusion:'failure'}:j)}])expect(()=>recovery.verifyCi(bad,excerpt)).toThrow()
    expect(()=>recovery.verifyCi(result,Buffer.from('forged'))).toThrow()
  })
  it('requires both fixed versions, distinct actual resolved paths and no traversal/extra input',()=>{
    const r=shape(),inventory={schema:'reviewed-c67-ua-complete-install-inventory-v1',source_lock_sha256:r.inputs['yarn.lock'].new,package_sha256:'9ef270b44004e815225ea141b49b5a2b59cd42b8b38b1c8866eb4b00839c509a',integrity_sha256:r.new_integrity_sha256,all_packages_checked:10,ua_parser_packages:[{path:'ua-parser-js/package.json',version:'0.7.42',package_sha256:hash('e')},{path:'other/node_modules/ua-parser-js/package.json',version:'1.0.42',package_sha256:hash('f')}]}
    expect(()=>recovery.validateInventory(inventory,r)).not.toThrow()
    for(const bad of [{...inventory,all_packages_checked:0},{...inventory,integrity_sha256:hash('c')},{...inventory,ua_parser_packages:[inventory.ua_parser_packages[0]]},{...inventory,ua_parser_packages:[inventory.ua_parser_packages[0],{...inventory.ua_parser_packages[1],version:'1.0.41'}]},{...inventory,ua_parser_packages:[inventory.ua_parser_packages[0],{...inventory.ua_parser_packages[1],path:'../ua-parser-js/package.json'}]},{...inventory,ua_parser_packages:[inventory.ua_parser_packages[0],{...inventory.ua_parser_packages[1],path:inventory.ua_parser_packages[0].path}]}])expect(()=>recovery.validateInventory(bad,r)).toThrow()
  })

  it('counts exact ordinary package roots, including scopes and nesting, not Yarn metadata',()=>{
    const fs=require('node:fs'),crypto=require('node:crypto')
    const lab=fs.realpathSync(makeTempDir('c67-ua-inventory-test-')),deps=path.join(lab,'node_modules');fs.mkdirSync(deps)
    const put=(rel:string,name:string,version:string)=>{const dir=path.join(deps,rel);fs.mkdirSync(dir,{recursive:true});const bytes=Buffer.from(JSON.stringify({name,version}));fs.writeFileSync(path.join(dir,'package.json'),bytes);return {path:rel+'/package.json',version,package_sha256:crypto.createHash('sha256').update(bytes).digest('hex')}}
    try{
      const a=put('ua-parser-js','ua-parser-js','0.7.42');put('fbjs','fbjs','1.0.0');const b=put('fbjs/node_modules/ua-parser-js','ua-parser-js','1.0.42');put('@example/tool','@example/tool','1.0.0')
      fs.mkdirSync(path.join(deps,'.bin'));fs.mkdirSync(path.join(deps,'.cache'));fs.writeFileSync(path.join(deps,'.yarn-integrity'),'{}')
      expect(recovery.actualPackageGraph(deps)).toEqual({paths:[b.path,a.path],count:4})
      const r=shape(),inventory={schema:'reviewed-c67-ua-complete-install-inventory-v1',source_lock_sha256:r.inputs['yarn.lock'].new,package_sha256:'9ef270b44004e815225ea141b49b5a2b59cd42b8b38b1c8866eb4b00839c509a',integrity_sha256:r.new_integrity_sha256,all_packages_checked:4,ua_parser_packages:[a,b]}
      expect(()=>recovery.verifyActualInventory(deps,inventory,r)).not.toThrow()
      expect(()=>recovery.verifyActualInventory(deps,{...inventory,all_packages_checked:3},r)).toThrow()
      expect(()=>recovery.verifyActualInventory(deps,{...inventory,all_packages_checked:5},r)).toThrow()
      expect(()=>recovery.verifyActualInventory(deps,{...inventory,ua_parser_packages:[a,{...b,package_sha256:hash('e')}]},r)).toThrow()
    }finally{fs.rmSync(lab,{recursive:true,force:true})}
  })
  it.each(['ordinary','scope','scoped package','nested node_modules'])("refuses %s links, both live and dangling, without traversing",kind=>{
    const fs=require('node:fs');const lab=fs.realpathSync(makeTempDir('c67-ua-link-test-'))
    try{
      const deps=path.join(lab,'node_modules'),target=path.join(lab,'outside-package');fs.mkdirSync(deps);fs.mkdirSync(target);fs.writeFileSync(path.join(target,'package.json'),'{}')
      const host=path.join(deps,'host');fs.mkdirSync(host);fs.writeFileSync(path.join(host,'package.json'),'{}')
      const scope=path.join(deps,'@example')
      let link=path.join(deps,'linked');if(kind==='scope')link=scope;else if(kind==='scoped package'){fs.mkdirSync(scope);link=path.join(scope,'linked')}else if(kind==='nested node_modules')link=path.join(host,'node_modules')
      fs.symlinkSync(target,link,'dir');expect(()=>recovery.actualPackageGraph(deps)).toThrow();fs.unlinkSync(link)
      fs.symlinkSync(path.join(lab,'not-present'),link,'dir');expect(()=>recovery.actualPackageGraph(deps)).toThrow()
    }finally{fs.rmSync(lab,{recursive:true,force:true})}
  })
  it('refuses symlink manifest, unknown metadata and non-directory package roots',()=>{
    const fs=require('node:fs');const lab=fs.realpathSync(makeTempDir('c67-ua-manifest-test-'))
    try{
      const deps=path.join(lab,'node_modules'),pkg=path.join(deps,'pkg'),outside=path.join(lab,'outside.json');fs.mkdirSync(pkg,{recursive:true});fs.writeFileSync(outside,'{}');fs.symlinkSync(outside,path.join(pkg,'package.json'))
      expect(()=>recovery.actualPackageGraph(deps)).toThrow();fs.unlinkSync(path.join(pkg,'package.json'));fs.writeFileSync(path.join(pkg,'package.json'),'{}')
      const extra=path.join(deps,'.unrecognized');fs.writeFileSync(extra,'x');expect(()=>recovery.actualPackageGraph(deps)).toThrow();fs.unlinkSync(extra)
      fs.writeFileSync(path.join(deps,'not-a-directory'),'x');expect(()=>recovery.actualPackageGraph(deps)).toThrow()
    }finally{fs.rmSync(lab,{recursive:true,force:true})}
  })

  it('keeps the original V3b red and requires exactly one raw generated seam, no normalized success',()=>{
    const red={"schema":"reviewed-actual-ua-v3b-red-diagnostic-v1","source_sha":"5e7fcb263c461075d479f4512ea3ac73ec6cae9e","verdict":"HOLD_ORIGINAL_RED_ONE_EXACT_ACCUMULATED_POSTINSTALL_FILE","original_run_exit":1,"install_exit":0,"audit_exit":0,"adoption_authorized":false,"publication_acceptance":false,"final_original_wrapper_receipt_present":false,"old_before_after_equal":true,"non_target_path_counts":[83967,83967],"other_path_changes":0,"path_additions":0,"path_deletions":0,"integrity":{"changed_rows":{"ua-parser-js@^0.7.33":{"new":"https://registry.npmjs.org/ua-parser-js/-/ua-parser-js-0.7.42.tgz#aa06d8c132b2b31ccc4a6b093f9bf7ba3603ff57","old":"https://registry.yarnpkg.com/ua-parser-js/-/ua-parser-js-0.7.41.tgz#9f6dee58c389e8afababa62a4a2dc22edb69a452"},"ua-parser-js@^1.0.35":{"new":"https://registry.npmjs.org/ua-parser-js/-/ua-parser-js-1.0.42.tgz#ac012c8667a0f2607bc67a5a12621fcd11cabf34","old":"https://registry.npmjs.org/ua-parser-js/-/ua-parser-js-1.0.41.tgz"}},"entry_count":1683,"new_sha256":"aefa5e44a7c16d5ed6bb0c8b0542f7d775837687bab958d202b170ea227f68ae","old_sha256":"b25a6de48429c79af90cec1bd6b5f5c088b4ad4b09807ca8034fa2d2dae0a572","other_metadata_equal":true},"evidence_sha256":{"primary-before-inventory.jsonl":"8dc2f0eaea4f0f3bc194a322a7d43d5e6b0220b80a24be49e1a15e9bb94d91e0","primary-after-inventory.jsonl":"8dc2f0eaea4f0f3bc194a322a7d43d5e6b0220b80a24be49e1a15e9bb94d91e0","new-inventory.jsonl":"5015cee9a4c401101a4a04dd2744e7535c108e3418198fd8c6ecd9f86538bc5e","install.log":"aeb1dc08de2a0a67984738aeb1011df4267541ab8aa96efc6a4227f84684c169","audit.log":"32068be03542613a73cf0779f8768e46edb759ad690f019458ba31e7fb69c471","install.exit":"9a271f2a916b0b6ee6cecb2426f0b3206ef074578be55d9bc94f6f3fe3ab86aa","audit.exit":"9a271f2a916b0b6ee6cecb2426f0b3206ef074578be55d9bc94f6f3fe3ab86aa"},"exact_changed_file":{"classification":"historical cumulative repeated postinstall transformation, not path-specific and not a new package version","exact_in_memory_repetitions_candidate_to_old":89,"fresh_marker_count":2,"new_bytes":2124,"new_sha256":"7726736a5ee9912290c48312ecf6540eeedc567ecf60afc5f67660f5285e732d","normalization_used_for_acceptance":false,"old_bytes":59173,"old_marker_count":91,"old_sha256":"bfff3f6bd0ae6de738c6e432ff6981423372515b75dc83b9373d65bf74411e71","original_pattern_sha256":"04d0cc1bd1f85c0c2e048ac1fa63d385195087813d28405347ac39e8e135718a","package_json_sha256":"65d48ab9113cfcc2fc447734ade2e9f59e33efb0243650c9c5c0261fd9a7372b","package_version":"1.31.1","patched_pattern_sha256":"c977b204c566e3512d3db6678b96e8b5beb5d8ae59caa9e3f30f5a0e2ce61dc7","path":"@expo/metro-config/node_modules/lightningcss/node/index.js","reconstructed_old_sha256":"bfff3f6bd0ae6de738c6e432ff6981423372515b75dc83b9373d65bf74411e71","replacement_delta_bytes":641,"source_postinstall_script_sha256":"75d40622117e175b4e2e6aba58e4ed3e8a3b021a6e753ac9256c0db86435e32e"}}
    expect(()=>recovery.validateOriginalV3bRed(red)).not.toThrow()
    for(const bad of [{...red,original_run_exit:0},{...red,adoption_authorized:true},{...red,other_path_changes:1},{...red,path_additions:1},{...red,non_target_path_counts:[83967,83966]},{...red,exact_changed_file:{...red.exact_changed_file,path:'different/node/index.js'}},{...red,exact_changed_file:{...red.exact_changed_file,normalization_used_for_acceptance:true}},{...red,exact_changed_file:{...red.exact_changed_file,new_sha256:hash('f')}}])expect(()=>recovery.validateOriginalV3bRed(bad)).toThrow()
    const r=shape(),continuation={schema:'reviewed-c67-ua-v3b-continuation-v1',source_sha:recovery.SKIPPED,original_red_sha256:r.evidence.v3b_red,status:'PASS',original_run_exit:1,install_exit:0,audit_exit:0,normalization_used_for_acceptance:false,old_before_after_equal:true,candidate_before_after_equal:true,non_target_path_counts:[83967,83967],other_path_changes:0,path_additions:0,path_deletions:0,generated_file:{path:red.exact_changed_file.path,old_sha256:red.exact_changed_file.old_sha256,new_sha256:red.exact_changed_file.new_sha256},primary_inventory_sha256:red.evidence_sha256['primary-before-inventory.jsonl'],candidate_inventory_sha256:red.evidence_sha256['new-inventory.jsonl'],inventory_sha256:r.evidence.inventory,new_integrity_sha256:r.new_integrity_sha256,new_context_toolchain:r.new_context_toolchain,new_report_toolchain:r.new_report_toolchain}
    expect(()=>recovery.validateInventoryContinuation(continuation,r)).not.toThrow()
    for(const bad of [{...continuation,status:'HOLD'},{...continuation,original_run_exit:0},{...continuation,normalization_used_for_acceptance:true},{...continuation,old_before_after_equal:false},{...continuation,candidate_before_after_equal:false},{...continuation,other_path_changes:1},{...continuation,generated_file:{...continuation.generated_file,old_sha256:hash('e')}},{...continuation,inventory_sha256:hash('f')},{...continuation,new_context_toolchain:hash('e')}])expect(()=>recovery.validateInventoryContinuation(bad,r)).toThrow()
  })

})

// Synthetic pure-schema-only checks for the mutually exclusive isolated route;
// no fixture is written to a real canonical root or accepted as source evidence.
describe('exact C67 isolated canonical alternate',()=>{
  const q='/Users/juliasavran/PhpstormProjects/.s49-fe-c68-ua-frozen.hVOqGg5P/worktree',p='/Users/juliasavran/PhpstormProjects/metravel2',h='/Users/juliasavran/PhpstormProjects/.s49-fe5519-frozen.amR5E8/worktree/node_modules'
  const linked=path.join(path.dirname(q),'worktrees/dot-release-c67-ua')
  function mode(){const r:any=shape();delete r.evidence.adoption;for(const k of ['isolated_install','isolated_archive','isolated_owner','isolated_objects','isolated_env'])r.evidence[k]=hash('d');return r}
  it('requires exact mutually exclusive evidence keys, and retains caps/source pins',()=>{
    const r=mode();expect(recovery.isIsolated(r)).toBe(true);expect(()=>recovery.verifyTransitionShape(r)).not.toThrow()
    for(const bad of [{...r,evidence:{...r.evidence,adoption:hash('e')}},{...r,evidence:{...r.evidence,isolated_owner:'__PENDING__'}},{...r,task:5519},{...r,new_growth_sha256:hash('a')},{...r,base_sha:recovery.SKIPPED},{...r,inputs:{'yarn.lock':{old:hash('a'),new:hash('b')}}}])expect(()=>recovery.verifyTransitionShape(bad)).toThrow()
    const a=adoption(shape());expect(()=>recovery.validateAdoption(a,r)).toThrow();expect(()=>recovery.validateIsolatedInstall(a,r)).toThrow()
  })
  it('rejects stale/foreign owner, nonlinked root, wrong prior state, or fake lease',()=>{
    const observed='2026-12-30T01:40:00Z',now=Date.parse('2026-12-30T01:41:00Z'),o={schema:'reviewed-c67-ua-isolated-owner-v1',task:5539,observed_at:observed,reviewed_at:'2026-12-30T01:40:10Z',expires_at:'2026-12-30T02:00:00Z',origin:'https://github.com/kelios/metravel2.git',remote_main:recovery.SKIPPED,live_sha:recovery.ACCEPTED,marker_sha256:'771d0795b1e1c7ecc9754fbac3c011971e37d1181a9fd5c57a1e2dd6bd089f41',canonical_root:q,old_owner_worktree:'/Users/juliasavran/PhpstormProjects/worktrees/dot-release-macbook-20261224',new_owner_worktree:linked,old_owner_token:'a'.repeat(40),new_owner_token:'b'.repeat(40),ordinary_lease_receipt_sha256:hash('a'),old_owner_ceased:true,remote_busy_clear:true,scope_independently_reviewed:true}
    expect(()=>recovery.validateIsolatedOwner(o,now)).not.toThrow()
    for(const bad of [{...o,origin:'https://example.invalid/repo'},{...o,canonical_root:p},{...o,new_owner_worktree:q},{...o,new_owner_token:o.old_owner_token},{...o,old_owner_ceased:false},{...o,remote_busy_clear:false},{...o,remote_main:recovery.ACCEPTED},{...o,live_sha:recovery.SKIPPED},{...o,reviewed_at:'2026-12-30T01:39:00Z'}])expect(()=>recovery.validateIsolatedOwner(bad,now)).toThrow()
    expect(()=>recovery.validateIsolatedOwner(o,Date.parse('2026-12-30T02:01:00Z'))).toThrow()
    const obj={schema:'reviewed-c67-ua-isolated-object-closure-v1',task:5539,canonical_root:q,common_git_dir:path.join(q,'.git'),owner_git_dir:path.join(q,'.git/worktrees/dot-release-c67-ua'),origin:o.origin,base_sha:recovery.SKIPPED,shallow:false,promisor:false,alternates_absent:true,no_external_objects:true,reachable_history_verified:true,closure_manifest_sha256:hash('a'),independent_review_sha256:hash('b')}
    expect(()=>recovery.validateIsolatedObjects(obj,o)).not.toThrow();for(const bad of [{...obj,alternates_absent:false},{...obj,no_external_objects:false},{...obj,promisor:true},{...obj,shallow:true},{...obj,owner_git_dir:obj.common_git_dir},{...obj,common_git_dir:path.join(p,'.git')},{...obj,reachable_history_verified:false}])expect(()=>recovery.validateIsolatedObjects(bad,o)).toThrow()
    expect(()=>recovery.verifyIsolatedHistoricalRoots(root,p,path.join(p,'node_modules'),h)).not.toThrow();expect(recovery.verifyIsolatedHistoricalRoots(root,p,path.join(p,'node_modules'),h)).toBe(false)
  })
  it('requires only the three exact historical published-loss members, without a broad directory exception',()=>{
    const skippedSha='5e7fcb263c461075d479f4512ea3ac73ec6cae9e',acceptedSha='04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1'
    const files:Record<string,string>={
      'published-lineage/b65ae-actual-observed-public-marker.json':'74a0bc68aaaa4a6ca1ceb10d07afbd69748f29e3d6d537489080cac6389651f0',
      'published-lineage/b65ae-actual-ssr-finalized-receipt.json':'d39169b7551d1d5d9d79ca3810b86f5b89ecd2e8299f595557a4ab236dcd4ee4',
      'published-lineage/b65ae-actual-standalone-server.json':'d0e919b130366efd20f91f1bd5cd778cdb90f32c580c6d68a4605c5e935c5811',
      'unpublished-lineage/0f20fe7d9d4127edb5a89b18fc4b025f42720d9fd2287ccb69511172fc6af0ec.json':'0f20fe7d9d4127edb5a89b18fc4b025f42720d9fd2287ccb69511172fc6af0ec',
      'unpublished-lineage/4afa409b162833d1f3c6c38d177fb28555f281c8b767e62e082273864be31afd.json':'4afa409b162833d1f3c6c38d177fb28555f281c8b767e62e082273864be31afd',
      'unpublished-lineage/13c76a1b0aa6639c18d9473d4d66af918adb7e6f88a94c3c74054fd9cafb8f10.log':'13c76a1b0aa6639c18d9473d4d66af918adb7e6f88a94c3c74054fd9cafb8f10',
      [`bundle-artifacts/${skippedSha}-20261230T003630130Z-19302/manifest.json`]:'14bd39a113f2169b3ccfc60a7516a7c758bf6e3725bc9fda6ff35a0d8b2b6a24',
      [`bundle-artifacts/${skippedSha}-20261230T003630130Z-19302/budget-report.json`]:'1c2ab1f0ea0b8f7d67fb228d2b700a370e1563972c2e38b728748ace47ce96d9',
      [`bundle-artifacts/${skippedSha}-20261230T005142714Z-93382/manifest.json`]:'07b9458910e7a6d66196abb3a505092bd0e56cd89580bbd2910cde39ca44ae62',
      [`bundle-artifacts/${skippedSha}-20261230T005142714Z-93382/budget-report.json`]:'077fc8e807891cf5f9b870f30303f7f3ecc68867d995515866d2f3e70f88fc06',
      [`bundle-artifacts/${acceptedSha}-20261229T233813732Z-36296/published-marker.json`]:'771d0795b1e1c7ecc9754fbac3c011971e37d1181a9fd5c57a1e2dd6bd089f41',
    }
    const make=(rows:Record<string,string>)=>({schema:'reviewed-c67-ua-isolated-portable-archive-v1',task:5539,source_root:p,destination_root:q,accepted_sha:acceptedSha,skipped_sha:skippedSha,reference_sha256:shape().reference_sha256,source_untouched:true,original_publication_unchanged:true,transfer_complete:true,independent_review_sha256:hash('a'),files:[...Object.keys(rows).map(path=>({path,sha256:rows[path],size:1})),...recovery.isolatedArchiveBracketPins()].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0)})
    expect(()=>recovery.validateIsolatedArchive(make(files))).not.toThrow()
    const full=make(files),pins=recovery.isolatedArchiveBracketPins();expect(pins).toHaveLength(145)
    for(const pin of [pins[0],pins[72],pins[144]]){
      expect(()=>recovery.validateIsolatedArchive({...full,files:full.files.filter((row:any)=>row.path!==pin.path)})).toThrow()
      for(const field of [{sha256:hash('f')},{size:pin.size+1}])expect(()=>recovery.validateIsolatedArchive({...full,files:full.files.map((row:any)=>row.path===pin.path?{...row,...field}:row)})).toThrow()
      const unknown={...pin,path:pin.path.replace('[','[unapproved-')};expect(()=>recovery.validateIsolatedArchive({...full,files:[...full.files,unknown].sort((a:any,b:any)=>a.path<b.path?-1:a.path>b.path?1:0)})).toThrow()
    }
    for(const name of Object.keys(files).filter(name=>name.startsWith('published-lineage/'))){const missing={...files};delete missing[name];expect(()=>recovery.validateIsolatedArchive(make(missing))).toThrow();expect(()=>recovery.validateIsolatedArchive(make({...files,[name]:hash('f')}))).toThrow()}
    for(const path of ['published-lineage/other.json','published-lineage/b65ae-actual-observed-public-marker.json.extra','published-lineage/../unpublished-lineage/anything.json'])expect(()=>recovery.validateIsolatedArchive(make({...files,[path]:hash('a')}))).toThrow()
  })
  it('requires genuine independent portable archive closure and private env shape',()=>{
    const a={schema:'reviewed-c67-ua-isolated-portable-archive-v1',task:5539,source_root:p,destination_root:q,accepted_sha:recovery.ACCEPTED,skipped_sha:recovery.SKIPPED,reference_sha256:shape().reference_sha256,source_untouched:true,original_publication_unchanged:true,transfer_complete:true,independent_review_sha256:hash('a'),files:[]}
    for(const bad of [a,{...a,transfer_complete:false},{...a,files:[{path:'../private',sha256:hash('a'),size:1}]},{...a,files:[{path:'bundle-artifacts/fake/manifest.json',sha256:hash('a'),size:1}]},{...a,source_root:q},{...a,accepted_sha:recovery.SKIPPED}])expect(()=>recovery.validateIsolatedArchive(bad)).toThrow()
    const source={sha256:hash('a'),size:10,dev:16777234,ino:10,uid:501,gid:20,mode:0o644},dest={...source,ino:11,mode:0o600},file={source_before:source,source_after:source,destination:dest},source2={...source,ino:12},dest2={...dest,ino:13},file2={source_before:source2,source_after:source2,destination:dest2},owner={observed_at:'2026-12-30T01:40:00Z',expires_at:'2026-12-30T02:00:00Z'},now=Date.parse('2026-12-30T01:45:00Z'),env={schema:'reviewed-c67-ua-isolated-env-v2',task:5539,observed_at:'2026-12-30T01:41:00Z',source_root:p,destination_root:q,owner_sha256:hash('c'),copy_scope_sha256:hash('d'),same_owner_private_copy:true,source_untouched:true,no_secret_output:true,files:{'.env.prod':file,'.env.deploy':file2},independent_review_sha256:hash('b')}
    expect(()=>recovery.validateIsolatedEnv(env,owner,now)).not.toThrow();for(const bad of [{...env,source_untouched:false},{...env,no_secret_output:false},{...env,observed_at:'2026-12-30T01:39:00Z'},{...env,files:{'.env.prod':file}},{...env,files:{'.env.prod':file,'.env.deploy':file}},{...env,files:{...env.files,'.env.deploy':{...file,destination:{...dest,mode:0o644}}}},{...env,files:{...env.files,'.env.deploy':{...file,source_after:{...source,sha256:hash('e')}}}},{...env,files:{...env.files,'.env.deploy':{...file,destination:{...dest,sha256:hash('e')}}}}])expect(()=>recovery.validateIsolatedEnv(bad,owner,now)).toThrow()
    const stable=(v:any):any=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v
    const snapshot=require('node:crypto').createHash('sha256').update(JSON.stringify(stable({'.env.prod':source,'.env.deploy':source2}))).digest('hex')
    const scope={schema:'reviewed-c67-ua-isolated-env-copy-scope-v1',task:5539,observed_at:env.observed_at,source_root:p,destination_root:q,approved_paths:['.env.deploy','.env.prod'],source_snapshot_sha256:snapshot,owner_sha256:env.owner_sha256,authorized_local_private_copy:true,no_other_files_or_external_destination:true,authorization_receipt_sha256:hash('e')}
    expect(()=>recovery.validateIsolatedEnvCopyScope(scope,env)).not.toThrow();for(const bad of [{...scope,source_snapshot_sha256:hash('f')},{...scope,approved_paths:['.env.prod']},{...scope,authorized_local_private_copy:false},{...scope,destination_root:p}])expect(()=>recovery.validateIsolatedEnvCopyScope(bad,env)).toThrow()
    const authorization={schema:'reviewed-c67-ua-isolated-env-copy-authorization-v1',task:5539,authorized_at:'2026-12-30T01:40:30Z',source_root:p,destination_root:q,approved_paths:scope.approved_paths,source_snapshot_sha256:snapshot,authorization_evidence_ref:'fixture-only',same_user_local_private_copy_only:true,no_other_files_or_external_destination:true,authorized:true}
    expect(()=>recovery.validateIsolatedEnvAuthorization(authorization,scope)).not.toThrow();for(const bad of [{...authorization,authorized:false},{...authorization,authorized_at:'2026-12-30T01:42:00Z'},{...authorization,source_snapshot_sha256:hash('f')}])expect(()=>recovery.validateIsolatedEnvAuthorization(bad,scope)).toThrow()
  })
  it('refuses partial, invented or swapped isolated proof and generic retained historical root',()=>{
    const r=mode(),refs={...r.evidence};delete refs.isolated_install
    const a={schema:'reviewed-c67-ua-isolated-canonical-install-v1',task:5539,status:'PASS_UNMOVED_OBSERVATION_ONLY',prior_main:recovery.SKIPPED,accepted_sha:recovery.ACCEPTED,swap_performed:false,move_performed:false,old_tree_preserved:true,historical_tree_preserved:true,old_root:path.join(p,'node_modules'),new_root:path.join(q,'node_modules'),historical_root:h,canonical_root:q,deploy_root:path.join(path.dirname(q),'worktrees/deploy-prod'),old:{dev:16777234,ino:129737897,uid:501,gid:20,mode:0o755,integrity_sha256:r.old_integrity_sha256},new:{dev:16777234,ino:140420857,uid:501,gid:20,mode:0o755,integrity_sha256:r.new_integrity_sha256},historical:{dev:16777234,ino:88447292,uid:501,gid:0,mode:0o755,integrity_sha256:'49fd2571ef22f51d9c6d2468367c54f588b255a74033d659727ba7f968ca9c4c'},package_sha256:'9ef270b44004e815225ea141b49b5a2b59cd42b8b38b1c8866eb4b00839c509a',lock_sha256:r.inputs['yarn.lock'].new,prior_scope_sha256:'1ce45f96dc9a11ad2bfa5d21b24c2eaa117b6c67be0129fba902a1ff1273582e',actual_continuation_proof_sha256:'63198dc1219b1c213bfb7707f1c388bae2f54e54d997a1cb869d339da28c97a4',preserved_user_file:{path:'__tests__/utils/guestQuestClaim.test.ts',dev:16777234,ino:85905539,uid:501,gid:20,mode:0o644,sha256:'92388f0cc563075e3becde006783bf5e20f3127bbdfcf682e94c5bad261add7c'},owner_no_dependency_writes_confirmed:true,preservation_ack_sha256:hash('e'),fresh_full_inventory_readback_sha256:hash('f'),...refs}
    expect(()=>recovery.validateIsolatedInstall(a,r)).not.toThrow()
    for(const bad of [{...a,swap_performed:true},{...a,move_performed:true},{...a,old_root:'/private/tmp/node_modules'},{...a,new_root:path.join(p,'node_modules')},{...a,historical_root:path.join(p,'node_modules')},{...a,old:{...a.old,ino:a.new.ino}},{...a,old_tree_preserved:false},{...a,owner_no_dependency_writes_confirmed:false},{...a,isolated_owner:hash('a')},{...a,accepted_sha:recovery.SKIPPED}])expect(()=>recovery.validateIsolatedInstall(bad,r)).toThrow()
    expect(()=>recovery.validateIsolatedRawReadback({schema:'reviewed-c67-ua-isolated-retained-readback-v1',normalization_used_for_acceptance:true})).toThrow()
    expect(recovery.verifyIsolatedHistoricalRoots(root,q,path.join(p,'node_modules'),'/private/tmp/node_modules')).toBe(false)
  })
})

describe('isolated V2 object, effective origin and preservation freshness',()=>{
  const q='/Users/juliasavran/PhpstormProjects/.s49-fe-c68-ua-frozen.hVOqGg5P/worktree',p='/Users/juliasavran/PhpstormProjects/metravel2/node_modules',h='/Users/juliasavran/PhpstormProjects/.s49-fe5519-frozen.amR5E8/worktree/node_modules'
  it('rejects loose/pack/info file symlinks, hardlinks, aliases and unrecognized metadata',()=>{
    const loose='ab/'+'c'.repeat(38),pack='pack/pack-'+'d'.repeat(40)+'.pack',meta={regular:true,symlink:false,links:1,uid:501,gid:20,size:123,realpath_exact:true}
    for(const file of [loose,pack,'info/commit-graph'])expect(()=>recovery.validateIsolatedObjectMetadata(file,meta)).not.toThrow()
    for(const file of [loose,pack,'info/packs'])for(const bad of [{...meta,symlink:true},{...meta,links:2},{...meta,uid:0},{...meta,realpath_exact:false},{...meta,regular:false}])expect(()=>recovery.validateIsolatedObjectMetadata(file,bad)).toThrow()
    for(const file of ['info/alternates','info/http-alternates','pack/pack-'+'d'.repeat(40)+'.promisor','ab/../file','ab/link','config','../objects'])expect(()=>recovery.validateIsolatedObjectMetadata(file,meta)).toThrow()
    const inventory={schema:'reviewed-c67-ua-isolated-object-files-v2',task:5539,canonical_root:q,source_sha:recovery.SKIPPED,no_external_objects:true,entries:[{path:loose,size:123,sha256:hash('e'),mode:0o444,uid:501,gid:20}],object_ids:['a'.repeat(40)]}
    expect(()=>recovery.validateIsolatedObjectInventory(inventory)).not.toThrow();for(const bad of [{...inventory,no_external_objects:false},{...inventory,entries:[...inventory.entries,...inventory.entries]},{...inventory,entries:[{...inventory.entries[0],path:'info/alternates'}]},{...inventory,object_ids:[...inventory.object_ids,...inventory.object_ids]},{...inventory,canonical_root:p}])expect(()=>recovery.validateIsolatedObjectInventory(bad)).toThrow()
  })
  it('rejects raw/effective fetch/push redirection and environmental override inputs',()=>{
    const origin='https://github.com/kelios/metravel2.git',base=['remote.origin.url\n'+origin,'remote.origin.fetch\n+refs/heads/main:refs/remotes/origin/main','core.repositoryformatversion\n0','core.bare\nfalse','core.hookspath\ngithooks','http.followredirects\nfalse','credential.helper\nosxkeychain','credential.https://github.com.helper\n','credential.https://github.com.helper\n!/opt/homebrew/bin/gh auth git-credential'].join('\0')+'\0'
    expect(recovery.validateIsolatedEffectiveConfig(base)).toBe(origin)
    for(const row of ['url.ssh://other.insteadof\ngit@github.com:','url.ssh://other.pushinsteadof\ngit@github.com:','remote.origin.pushurl\nssh://other/repo','http.followredirects\ntrue','remote.origin.url\nssh://other/repo','core.sshcommand\nunsafe','http.sslverify\nfalse','http.proxy\nother','http.curloptResolve\ngithub.com:443:127.0.0.1','http.https://github.com.curloptresolve\ngithub.com:443:127.0.0.1','remote.origin.fetch\n+refs/heads/*:refs/remotes/origin/*','extensions.partialclone\norigin','trace2.eventTarget\n/tmp/trace','core.fsmonitor\n/tmp/script','include.path\n/tmp/config','credential.helper\n!unsafe','credential.https://github.com.helper\n!unsafe','http.extraheader\nAuthorization: synthetic','core.hookspath\n/dev/null','protocol.ext.allow\nalways'])expect(()=>recovery.validateIsolatedEffectiveConfig(base+row+'\0')).toThrow()
    const child=recovery.isoGitSafeEnvironment({PATH:'/usr/bin',SSH_AUTH_SOCK:'/tmp/agent',UNRELATED_SECRET:'not-forwarded',GIT_PAGER:'cat',GH_PAGER:'less'});expect(child).not.toHaveProperty('SSH_AUTH_SOCK');expect(child).not.toHaveProperty('UNRELATED_SECRET');expect(child.PATH).toBe('/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin')
    for(const key of ['GIT_CONFIG_GLOBAL','GIT_CONFIG_KEY_0','GIT_SSH_COMMAND','GIT_OBJECT_DIRECTORY','GIT_ALTERNATE_OBJECT_DIRECTORIES','GIT_SSL_NO_VERIFY','HTTPS_PROXY','SSL_CERT_FILE','GIT_CONFIG_PARAMETERS','GIT_TRACE','GIT_TRACE_PACKET','GIT_TRACE_CURL','GIT_TRACE2_EVENT','GIT_TRACE2_ENV_VARS','GIT_TRACE2_CONFIG_PARAMS','GH_DEBUG','GH_TOKEN','GITHUB_TOKEN','DEVELOPER_DIR','DYLD_INSERT_LIBRARIES','XDG_CONFIG_HOME','CURL_CA_BUNDLE'])expect(()=>recovery.isoGitSafeEnvironment({[key]:'unsafe'})).toThrow()
  })
  it('rejects stale/foreign scope, incomplete or duplicate actual old-root owners and unbound raw observation',()=>{
    const owner={observed_at:'2026-12-30T01:40:00Z'},ack={schema:'reviewed-c67-ua-isolated-old-root-preservation-v1',task:5539,observed_at:owner.observed_at,scope_sha256:'1ce45f96dc9a11ad2bfa5d21b24c2eaa117b6c67be0129fba902a1ff1273582e',actual_scope_sha256:hash('a'),old_root:p,historical_root:h,all_relevant_owners_confirmed:true,no_dependency_writes_until_new_lineage:true,owners:[{owner:'fixture-peer',ack_id:'fixture-ack',scope:'preserve_exact_old_dependency_trees_no_writes_or_replacement'}],independent_review_sha256:hash('b')}
    expect(()=>recovery.validateIsolatedPreservationAck(ack,owner)).not.toThrow();for(const bad of [{...ack,observed_at:'2026-12-30T01:20:00Z'},{...ack,owners:[]},{...ack,owners:[...ack.owners,...ack.owners]},{...ack,no_dependency_writes_until_new_lineage:false}])expect(()=>recovery.validateIsolatedPreservationAck(bad,owner)).toThrow()
    const scope={schema:'reviewed-c67-ua-isolated-current-old-root-scope-v1',task:5539,observed_at:owner.observed_at,original_scope_sha256:ack.scope_sha256,old_root:p,historical_root:h,actual_relevant_owners:[{owner:'fixture-peer',identity_evidence:'fixture-ref'}],no_unaccounted_dependency_writers:true,evidence_refs:['fixture-scan']}
    expect(()=>recovery.validateIsolatedPreservationScope(scope,ack)).not.toThrow();for(const bad of [{...scope,actual_relevant_owners:[]},{...scope,actual_relevant_owners:[{owner:'unacknowledged',identity_evidence:'fixture-ref'}]},{...scope,no_unaccounted_dependency_writers:false},{...scope,evidence_refs:[]}])expect(()=>recovery.validateIsolatedPreservationScope(bad,ack)).toThrow()
    expect(()=>recovery.validateIsolatedRawReadback({schema:'reviewed-c67-ua-isolated-retained-readback-v2',observed_at:owner.observed_at},owner,{},ack)).toThrow()
  })
})

// Synthetic pure validation only; never valid admission evidence or persisted.
describe('expired V13 continuity requires a fresh independently reviewed admission',()=>{
  const owner={new_owner_token:'a'.repeat(40)}
  const ownerDigest=hash('a')
  const prior={owner_sha256:ownerDigest,owner_token:owner.new_owner_token,expires_at:'2026-12-30T12:43:50.261594Z'}
  const sample=()=>({schema:'reviewed-c67-fresh-isolated-admission-v1',task:5539,prior_expired_receipt_sha256:'85dbfcf744dd4cf61e913e69b7e144093410664ac8ade7e674ad01991a6822bb',source_sha:'b3eb350ca034072fbc679f24bf5c9d1bd4f331fe',source_tree_sha256:'75e8b1f37f20f2a09204a05773288c7bb4f312443621fca9a8c2a23454305810',owner_sha256:ownerDigest,observed_start_at:'2026-12-30T13:40:00Z',observed_end_at:'2026-12-30T13:45:00Z',reviewed_at:'2026-12-30T13:46:00Z',expires_at:'2026-12-30T14:46:00Z',registry_before_sha256:hash('b'),registry_after_sha256:hash('e'),registry_backend_sha:'3a4ffda96a7688fff7e0e24befd0112a6ecdfd5c',registry_helper_sha256:'56e70c7e224e885591943b22088ddb2ffefef564830c56a11f10ff71dee3470d',backend_tracking_receipt_sha256:hash('a'),generated_cache_sha256:'dc9c19f81ef5ce34ec538dc3fcb9c59a0d603b31b79232a6a4eefa7c15daa6eb',observation_sha256:hash('c'),independent_review_sha256:hash('d'),no_continuity_claim:true})
  const now=Date.parse('2026-12-30T14:00:00Z')
  it('accepts a structurally valid new observation window only, without vouching for actual evidence',()=>{
    expect(()=>recovery.validateFreshEpoch(sample(),prior,owner,ownerDigest,now)).not.toThrow()
  })
  it.each([
    {observed_start_at:prior.expires_at},
    {observed_start_at:'2026-12-30T12:43:00Z'},
    {observed_end_at:'2026-12-30T14:10:01Z'},
    {reviewed_at:'2026-12-30T13:55:01Z'},
    {expires_at:'2026-12-30T14:46:01Z'},
    {source_sha:'a'.repeat(40)},
    {owner_sha256:hash('b')},
    {prior_expired_receipt_sha256:hash('e')},
    {observation_sha256:'pending'},
    {no_continuity_claim:false},
    {same_lease_continuity:true},
  ])('refuses malformed/relaxed or stale continuity scope %o',(overrides:Record<string,unknown>)=>{
    expect(()=>recovery.validateFreshEpoch({...sample(),...overrides},prior,owner,ownerDigest,now)).toThrow()
  })
  it('refuses expired or not-yet-reviewed observations and changed current owner',()=>{
    expect(()=>recovery.validateFreshEpoch(sample(),prior,owner,ownerDigest,Date.parse('2026-12-30T14:46:01Z'))).toThrow()
    expect(()=>recovery.validateFreshEpoch(sample(),prior,owner,ownerDigest,Date.parse('2026-12-30T13:45:59Z'))).toThrow()
    expect(()=>recovery.validateFreshEpoch(sample(),prior,{new_owner_token:'b'.repeat(40)},ownerDigest,now)).toThrow()
  })
  it('requires a new registry observation, preserves exact historical immutable facts and refuses changes',()=>{
    const historic=registry().value
    const observed={...historic,observed_at:'2026-12-30T13:43:00Z',server_backend_sha:'3a4ffda96a7688fff7e0e24befd0112a6ecdfd5c'}
    expect(()=>recovery.validateFreshRegistry(observed,historic,sample())).not.toThrow()
    expect(()=>recovery.validateFreshRegistry(historic,historic,sample())).toThrow()
    expect(()=>recovery.validateFreshRegistry({...observed,server_backend_sha:'a'.repeat(40)},historic,sample())).toThrow()
    expect(()=>recovery.validateFreshRegistry({...observed,current_sha:recovery.SKIPPED},historic,sample())).toThrow()
    expect(()=>recovery.validateFreshRegistry({...observed,publication_helper_sha256:hash('f')},historic,sample())).toThrow()
    expect(()=>recovery.validateFreshRegistry({...observed,release_records:historic.release_records.slice(0,2)},historic,sample())).toThrow()
  })
})

// Pure validators use synthetic structures only. No private evidence output.
describe('fresh current C67 admission mechanical observations',()=>{
  const q='/Users/juliasavran/PhpstormProjects/.s49-fe-c68-ua-frozen.hVOqGg5P/worktree'
  const w='/Users/juliasavran/PhpstormProjects/.s49-fe-c68-ua-frozen.hVOqGg5P/worktrees/dot-release-c67-ua'
  const baseSha='b3eb350ca034072fbc679f24bf5c9d1bd4f331fe'
  const tree='75e8b1f37f20f2a09204a05773288c7bb4f312443621fca9a8c2a23454305810'
  const epoch={source_sha:baseSha,source_tree_sha256:tree,observed_start_at:'2026-12-30T13:40:00Z',observed_end_at:'2026-12-30T13:45:00Z'}
  const pathScope=['__tests__/scripts/reviewedNumericC67UaRecovery.test.ts','config/granular-numeric-policy.json','config/reviewed-numeric-dependency-transition.json','docs/GRANULAR_NUMERIC_RELEASE.md','scripts/lib/reviewedNumericC67UaRecovery.js']
  it('requires exact direct-child and exact reviewed scope in actual owner/deploy worktrees',()=>{
    const valid=()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,tree,recovery.SKIPPED,pathScope)
    expect(valid).not.toThrow()
    expect(()=>recovery.validateFreshCandidateScope('/tmp/other',q,w,recovery.SKIPPED,tree,recovery.SKIPPED,pathScope)).toThrow()
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,tree,recovery.SKIPPED,[...pathScope,'app/other.ts'])).toThrow()
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,tree,recovery.SKIPPED,pathScope.slice(1))).toThrow()
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,tree,recovery.ACCEPTED,pathScope)).toThrow()
  })
  const inventory=(ids:string[])=>({schema:'reviewed-c67-ua-isolated-object-files-v2',task:5539,canonical_root:q,source_sha:recovery.SKIPPED,no_external_objects:true,entries:ids.map(x=>({path:x.slice(0,2)+'/'+x.slice(2),size:10,sha256:hash('e'),mode:0o444,uid:501,gid:20})),object_ids:ids})
  it('requires immutable full prior inventory and exact reachable additions, not an arbitrary observed subset',()=>{
    const a='a'.repeat(40),b='b'.repeat(40),c='c'.repeat(40)
    const prior=inventory([a]),actual=inventory([a,b]),current=inventory([a,b,c])
    expect(()=>recovery.validateFreshInventory(actual,prior,[b],current)).not.toThrow()
    expect(()=>recovery.validateFreshInventory(prior,prior,[b],current)).toThrow()
    expect(()=>recovery.validateFreshInventory(inventory([b]),prior,[b],current)).toThrow()
    expect(()=>recovery.validateFreshInventory(current,prior,[b],current)).toThrow()
    expect(()=>recovery.validateFreshInventory(actual,prior,[b],prior)).toThrow()
    expect(()=>recovery.validateFreshInventory({...actual,entries:[{...actual.entries[0],sha256:hash('f')},actual.entries[1]]},prior,[b],current)).toThrow()
  })
  const phase=()=>({schema:'reviewed-c67-fresh-phase-command-v1',task:5539,phase:'before',source_sha:baseSha,collector_sha256:hash('a'),collector_argv:['/usr/bin/python3','-I','-B','/private/tmp/dot-c67-fresh-epoch-20261230/collect-final.py','before'],started_at:'2026-12-30T13:41:00Z',finished_at:'2026-12-30T13:43:00Z',exit_code:0,stdout_sha256:hash('b'),owner_sha256:hash('c'),raw_sha256:hash('d'),private_sha256:hash('e'),archive_sha256:hash('f'),performance_sha256:hash('0')})
  it('requires exact phase collector/argv, actual artifact hashes, zero exit and timestamp bracket',()=>{
    expect(()=>recovery.validateFreshPhaseReceipt(phase(),'before',epoch,hash('a'))).not.toThrow()
    for(const overrides of [{exit_code:1},{stdout_sha256:'pending'},{collector_argv:['python3']},{finished_at:'2026-12-30T13:46:00Z'},{started_at:'2026-12-30T13:39:59Z'}])expect(()=>recovery.validateFreshPhaseReceipt({...phase(),...overrides},'before',epoch,hash('a'))).toThrow()
    expect(()=>recovery.validateFreshPhaseReceipt(phase(),'after',epoch,hash('a'))).toThrow()
    expect(()=>recovery.validateFreshPhaseReceipt(phase(),'before',epoch,hash('b'))).toThrow()
  })
  it('requires exact fresh observation raw/owner/private/archive scopes and rejects replayed old cache',()=>{
    const crypto=require('node:crypto');const h=(x:unknown)=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex')
    const owner={origin:'https://github.com/kelios/metravel2.git',new_owner_worktree:w,new_owner_token:'a'.repeat(40)}
    const oldRaw={old_inventory_sha256:hash('1'),old_targets_sha256:hash('2'),old_cache_sha256:hash('3'),historical_tree:{paths:1,file_bytes:1,sha256:hash('4')},old_integrity_sha256:hash('5'),historical_integrity_sha256:hash('6'),new_inventory_sha256:hash('7'),new_targets_sha256:hash('8'),new_cache_sha256:hash('9'),new_integrity_sha256:hash('a')}
    const raw={...oldRaw,new_cache_sha256:'2d08943cd49c9979e70ddbd86ef6242284e9932472599870ecd67d961ded7372'}
    const tar={retained_root:'/synthetic',retained_meta:{},prior_inventory_sha256:hash('a'),prior_targets_sha256:hash('b'),prior_cache_sha256:hash('c'),non_tar_inventory_sha256:hash('d'),retained_tar_members:[],final_tar_members:[]}
    const retained={root:tar.retained_root,meta:tar.retained_meta,inventory_sha256:tar.prior_inventory_sha256,targets_sha256:tar.prior_targets_sha256,cache_sha256:tar.prior_cache_sha256,non_tar_inventory_sha256:tar.non_tar_inventory_sha256,retained_tar_members_sha256:h([]),final_tar_members_sha256:h([])}
    const ownerValue={origin:owner.origin,canonical_root:q,owner_worktree:w,owner_token:owner.new_owner_token,remote_main:recovery.SKIPPED,remote_busy:null,local_busy:null,canonical_head:baseSha,owner_head:baseSha,source_tree_sha256:tree,canonical_clean:true,owner_clean:true}
    const protectedUser={path:'__tests__/utils/guestQuestClaim.test.ts',dev:16777234,ino:85905539,uid:501,gid:20,mode:0o644,sha256:'92388f0cc563075e3becde006783bf5e20f3127bbdfcf682e94c5bad261add7c'}
    const known={raw:oldRaw,tar,env:{files:{}},archives:{files:[]},performance:{files:[]}}
    const observation={schema:'reviewed-c67-current-state-observation-v1',task:5539,owner_before:ownerValue,owner_after:ownerValue,raw_before:raw,raw_after:raw,retained_before:retained,retained_after:retained,env_before:{},env_after:{},archives_before:h([]),archives_after:h([]),performance_before:h([]),performance_after:h([]),protected_user_before:protectedUser,protected_user_after:protectedUser,object_inventory_sha256:hash('1'),object_terminal_sha256:hash('2'),object_command_receipt_sha256:hash('5'),before_receipt_sha256:hash('3'),after_receipt_sha256:hash('4'),fsck_exit:0,no_dependency_writes_during_observation:true,source_untouched:true}
    expect(()=>recovery.validateFreshObservation(observation,owner,epoch,known)).not.toThrow()
    for(const overrides of [{raw_after:oldRaw},{owner_after:{...ownerValue,remote_busy:'a'.repeat(40)}},{archives_before:hash('0')},{env_after:{unexpected:true}},{after_receipt_sha256:observation.before_receipt_sha256},{object_inventory_sha256:'pending'}])expect(()=>recovery.validateFreshObservation({...observation,...overrides},owner,epoch,known)).toThrow()
  })
})

// Structural test fixture only, not a loaded review receipt.
describe('exact generated cache transition rejects unrelated files',()=>{
  const value=()=>({"files":{"eslint":{"gid":20,"mode":420,"mtime_ns":"1798631926470800159","path":".cache/eslint/check-fast/.eslintcache","sha256":"0859ef4d3bd54774e79df2ec97c130b5533d7107e607eb59b2d5abc74548d598","size":3844,"uid":501,"validation_sha256":"c3957e08877a2ded9e071aa9c0834cbe9365675055e46d6883f06534ba965e97"},"metro":{"gid":20,"mode":420,"mtime_ns":"1798632454086291104","path":".cache/metravel-metro-cache-inputs/066334dc049486a3.json","sha256":"52e196166a225a7b661ae29b1c6476da0bbd660e51e4623e8474f233180efd54","size":6531537,"uid":501,"validation_sha256":"a2f29a35a64b9598447299b876d57962b1475aa09b4ef8683371b15a24ae6a25"}},"logs":{"assistant_on":{"mtime_ns":"1798632849324227886","sha256":"9523fb2debe21cf43c9ddb55efa857576753f7b4b7ea0cabf63a3153247c6b11"},"canonical":{"mtime_ns":"1798632849328429272","sha256":"f204828e229cbe7a44d615c66b2a3bd853c6fb4c699c291e846a5d974251c4e9"},"commit":{"mtime_ns":"1798631926501720443","sha256":"7b9b9458e019b276a8ae17058504cca15869ad8dddaf5d3f1398cb8a37701b0b"}},"new_cache_sha256":"2d08943cd49c9979e70ddbd86ef6242284e9932472599870ecd67d961ded7372","old_cache_sha256":"4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945","rows":[[".cache/eslint","d",null],[".cache/eslint/check-fast","d",null],[".cache/eslint/check-fast/.eslintcache","f","0859ef4d3bd54774e79df2ec97c130b5533d7107e607eb59b2d5abc74548d598"],[".cache/metravel-metro-cache-inputs","d",null],[".cache/metravel-metro-cache-inputs/066334dc049486a3.json","f","52e196166a225a7b661ae29b1c6476da0bbd660e51e4623e8474f233180efd54"]],"schema":"reviewed-c67-fresh-generated-cache-observation-v1","source":"b3eb350ca034072fbc679f24bf5c9d1bd4f331fe","status":"PRELIMINARY_ACTUAL_ONLY","task":5539,"writers":{"eslint":"fa7ee259692a33560049c903c55fccc76989f6506e5d5c09ab4383ee6abc6fd1","metro":"d2572ce374399f305bd4d156934d45a023bfa37d355dc4b941fa61cd690f71f6"}})
  it('requires exact old empty and observed writer artifacts',()=>{
    expect(()=>recovery.validateFreshGeneratedProof(value())).not.toThrow()
    expect(()=>recovery.validateFreshGeneratedProof({...value(),new_cache_sha256:hash('f')})).toThrow()
    expect(()=>recovery.validateFreshGeneratedProof({...value(),rows:[...value().rows,['.cache/other','f',hash('f')]]})).toThrow()
    expect(()=>recovery.validateFreshGeneratedProof({...value(),files:{...value().files,metro:{...value().files.metro,sha256:hash('f')}}})).toThrow()
  })
})

// Only the complete native pre-push placement of the exact reviewed W2 is
// structural context; existing runtime checks authenticate actual ownership.
describe('exact native linked-worktree pre-push environment',()=>{
  const ownerRoot='/Users/juliasavran/PhpstormProjects/.s49-fe-c68-ua-frozen.hVOqGg5P/worktrees/dot-release-c67-ua'
  const gitdir='/Users/juliasavran/PhpstormProjects/.s49-fe-c68-ua-frozen.hVOqGg5P/worktree/.git/worktrees/dot-release-c67-ua'
  const candidateSha='a'.repeat(40)
  const valid=()=>({GIT_EXEC_PATH:'/Applications/Xcode.app/Contents/Developer/usr/libexec/git-core',MT_PRE_PUSH_REQUIRED:'1',MT_PRE_PUSH_RANGES:`\n${recovery.SKIPPED} ${recovery.SKIPPED} ${candidateSha}`})
  it('recognizes only exact ordinary main-push placement and direct source range',()=>{
    expect(()=>recovery.validateIsolatedHookContextShape(valid(),ownerRoot,candidateSha)).not.toThrow()
    for(const overrides of [{GIT_DIR:'/tmp/wrong'},{GIT_DIR:gitdir},{GIT_EXEC_PATH:'/tmp/git-core'},{GIT_PREFIX:'subdir/'},{GIT_PREFIX:''},{MT_PRE_PUSH_REQUIRED:'0'},{MT_PRE_PUSH_RANGES:`\n${recovery.SKIPPED} ${recovery.SKIPPED} ${'b'.repeat(40)}`},{MT_PRE_PUSH_RANGES:valid().MT_PRE_PUSH_RANGES+'\n'+valid().MT_PRE_PUSH_RANGES},{git_dir:gitdir}])expect(()=>recovery.validateIsolatedHookContextShape({...valid(),...overrides},ownerRoot,candidateSha)).toThrow()
    const partial=valid();delete (partial as Partial<typeof partial>).GIT_EXEC_PATH
    expect(()=>recovery.validateIsolatedHookContextShape(partial,ownerRoot,candidateSha)).toThrow()
    expect(()=>recovery.validateIsolatedHookContextShape(valid(),'/tmp/other-owner',candidateSha)).toThrow()
    expect(()=>recovery.validateIsolatedHookContextShape(valid(),ownerRoot,recovery.SKIPPED)).toThrow()
  })
  it('does not silently ignore injected Git controls outside the exact verified live hook context',()=>{
    for(const env of [{GIT_DIR:gitdir},{GIT_EXEC_PATH:valid().GIT_EXEC_PATH},{GIT_PREFIX:''},{...valid(),GIT_DIR:gitdir},{...valid(),GIT_PREFIX:''},{...valid(),GIT_WORK_TREE:'/tmp/other'},{...valid(),GIT_CONFIG_PARAMETERS:'unsafe'},{...valid(),GIT_NO_REPLACE_OBJECTS:'0'}])expect(()=>recovery.isoGitSafeEnvironment(env)).toThrow()
  })
})

describe('independent renewed actual observation semantics',()=>{
  const owner={new_owner_token:'a'.repeat(40)},ownerDigest=hash('a')
  const prior={owner_sha256:ownerDigest,owner_token:owner.new_owner_token,expires_at:'2026-12-30T12:43:50.261594Z'}
  const previous=()=>({schema:'reviewed-c67-fresh-isolated-admission-v1',task:5539,prior_expired_receipt_sha256:'85dbfcf744dd4cf61e913e69b7e144093410664ac8ade7e674ad01991a6822bb',source_sha:'b3eb350ca034072fbc679f24bf5c9d1bd4f331fe',source_tree_sha256:'75e8b1f37f20f2a09204a05773288c7bb4f312443621fca9a8c2a23454305810',owner_sha256:ownerDigest,observed_start_at:'2026-12-30T13:40:00Z',observed_end_at:'2026-12-30T13:45:00Z',reviewed_at:'2026-12-30T13:46:00Z',expires_at:'2026-12-30T14:46:00Z',registry_before_sha256:hash('b'),registry_after_sha256:hash('e'),registry_backend_sha:'3a4ffda96a7688fff7e0e24befd0112a6ecdfd5c',registry_helper_sha256:'56e70c7e224e885591943b22088ddb2ffefef564830c56a11f10ff71dee3470d',backend_tracking_receipt_sha256:hash('a'),generated_cache_sha256:'dc9c19f81ef5ce34ec538dc3fcb9c59a0d603b31b79232a6a4eefa7c15daa6eb',observation_sha256:hash('c'),independent_review_sha256:hash('d'),no_continuity_claim:true})
  const current=()=>({...previous(),schema:'reviewed-c67-renewed-isolated-admission-v1',previous_fresh_epoch_sha256:'83fe882f51f536ad62fdd2431fc4c9b157e18deb37d8a0a17d5fad6de7d4f9f2',observation_mode:'renewed_while_current',source_sha:'64afdd0ea2ca875b9f6492adaab4f610516146e5',source_tree_sha256:'2ac1495429a15e42f807848d53f42d8604ab1d4c300805c60bb006497ed0eec0',observed_start_at:'2026-12-30T14:10:00Z',observed_end_at:'2026-12-30T14:12:00Z',reviewed_at:'2026-12-30T14:13:00Z',expires_at:'2026-12-30T15:13:00Z',observation_sha256:hash('2'),independent_review_sha256:hash('3'),current_cache_sha256:'61938ae8c5e36d4c3836ea22254780b4849302d6d0526719a28d19cdd87fe76f',current_eslint_before_sha256:hash('4'),current_eslint_after_sha256:hash('5')})
  const now=Date.parse('2026-12-30T14:20:00Z')
  it('permits a genuinely independent overlapping observation and a factual after-expiry gap, not an old expiry extension',()=>{
    expect(()=>recovery.validateRenewedFreshEpoch(current(),previous(),prior,owner,ownerDigest,now)).not.toThrow()
    const gap={...current(),observation_mode:'after_expiry_gap',observed_start_at:'2026-12-30T14:47:00Z',observed_end_at:'2026-12-30T14:48:00Z',reviewed_at:'2026-12-30T14:49:00Z',expires_at:'2026-12-30T15:49:00Z'}
    expect(()=>recovery.validateRenewedFreshEpoch(gap,previous(),prior,owner,ownerDigest,Date.parse('2026-12-30T15:00:00Z'))).not.toThrow()
    expect(()=>recovery.validateRenewedFreshEpoch({...gap,observation_mode:'renewed_while_current'},previous(),prior,owner,ownerDigest,Date.parse('2026-12-30T15:00:00Z'))).toThrow()
  })
  it('rejects stale/replayed evidence, incorrect chronology/flags, wrong exact source/cache/owner and expiry',()=>{
    for(const overrides of [{observation_mode:'after_expiry_gap'},{observed_start_at:previous().reviewed_at},{observation_sha256:previous().observation_sha256},{independent_review_sha256:previous().independent_review_sha256},{source_sha:previous().source_sha},{current_cache_sha256:hash('a')},{previous_fresh_epoch_sha256:hash('a')},{current_eslint_before_sha256:current().current_eslint_after_sha256},{expires_at:'2026-12-30T15:13:01Z'},{no_continuity_claim:false}])expect(()=>recovery.validateRenewedFreshEpoch({...current(),...overrides},previous(),prior,owner,ownerDigest,now)).toThrow()
    expect(()=>recovery.validateRenewedFreshEpoch(current(),previous(),prior,owner,ownerDigest,Date.parse('2026-12-30T15:13:01Z'))).toThrow()
    expect(()=>recovery.validateRenewedFreshEpoch(current(),previous(),prior,{new_owner_token:'b'.repeat(40)},ownerDigest,now)).toThrow()
  })
})


describe('renewed lint source scope preserves application/tooling boundary',()=>{
  const delta=Array.from({length:14},(_,index)=>'scripts/scope-'+index+'.js')
  const rows=delta.slice(0,9).map(path=>({path}))
  const authority={selector:hash('a'),config:hash('b')}
  it('requires exact full historical/current delta, unchanged selector/config and nine unique admitted targets',()=>{
    const check=(changed=delta,historical=delta.slice().reverse(),current=delta,targets=rows,renewed=authority,live=authority)=>recovery.validateRenewedLintScope(changed,historical,current,targets,authority,renewed,live)
    expect(check()).toEqual(delta.slice(0,9).sort())
    expect(()=>check(delta.slice(1))).toThrow()
    expect(()=>check(delta,[...delta.slice(1),'app/unrelated.ts'])).toThrow()
    expect(()=>check(delta,delta,[...delta.slice(1),'app/unrelated.ts'])).toThrow()
    expect(()=>check(delta,delta,delta,rows.slice(1))).toThrow()
    expect(()=>check(delta,delta,delta,[...rows.slice(1),rows[1]])).toThrow()
    expect(()=>check(delta,delta,delta,[...rows.slice(1),{path:'app/unrelated.ts'}])).toThrow()
    expect(()=>check(delta,delta,delta,rows,{...authority,selector:hash('c')})).toThrow()
    expect(()=>check(delta,delta,delta,rows,authority,{...authority,config:hash('c')})).toThrow()
  })
})

describe('actual native Git hook PATH provenance',()=>{
  const actual=()=>({verifiedHook:true,file:'/Applications/Xcode.app/Contents/Developer/usr/libexec/git-core/git',real:'/Applications/Xcode.app/Contents/Developer/usr/bin/git',link:'../../bin/git',linkUid:0,linkGid:0,linkMode:0o755,linkCount:1,targetUid:0,targetGid:0,targetMode:0o755,targetCount:1,targetSize:3838240,digest:'5a2701e55d3e440d1dea1ede8a5444eebdcd238fc620f205fe2b7b43269ddc65'})
  it('accepts only the independently observed exact trusted Xcode alias in a verified native hook, rejects arbitrary/mutable Git',()=>{
    expect(()=>recovery.validateIsolatedNativeGitPathShape(actual())).not.toThrow()
    for(const overrides of [{verifiedHook:false},{file:'/tmp/git'},{file:actual().real},{real:'/usr/local/bin/git'},{link:'/tmp/git'},{linkUid:501},{linkGid:20},{linkMode:0o777},{linkCount:2},{targetUid:501},{targetGid:20},{targetMode:0o775},{targetCount:2},{targetSize:1},{digest:hash('e')}])expect(()=>recovery.validateIsolatedNativeGitPathShape({...actual(),...overrides})).toThrow()
  })
})

describe('second independent renewed admission chronology',()=>{
  const owner={new_owner_token:'a'.repeat(40)},ownerDigest=hash('a')
  const prior={owner_sha256:ownerDigest,owner_token:owner.new_owner_token,expires_at:'2026-12-30T12:43:50.261594Z'}
  const previous=()=>({schema:'reviewed-c67-fresh-isolated-admission-v1',task:5539,prior_expired_receipt_sha256:'85dbfcf744dd4cf61e913e69b7e144093410664ac8ade7e674ad01991a6822bb',source_sha:'b3eb350ca034072fbc679f24bf5c9d1bd4f331fe',source_tree_sha256:'75e8b1f37f20f2a09204a05773288c7bb4f312443621fca9a8c2a23454305810',owner_sha256:ownerDigest,observed_start_at:'2026-12-30T13:40:00Z',observed_end_at:'2026-12-30T13:45:00Z',reviewed_at:'2026-12-30T13:46:00Z',expires_at:'2026-12-30T14:46:00Z',registry_before_sha256:hash('b'),registry_after_sha256:hash('e'),registry_backend_sha:'3a4ffda96a7688fff7e0e24befd0112a6ecdfd5c',registry_helper_sha256:'56e70c7e224e885591943b22088ddb2ffefef564830c56a11f10ff71dee3470d',backend_tracking_receipt_sha256:hash('a'),generated_cache_sha256:'dc9c19f81ef5ce34ec538dc3fcb9c59a0d603b31b79232a6a4eefa7c15daa6eb',observation_sha256:hash('c'),independent_review_sha256:hash('d'),no_continuity_claim:true})
  const current=()=>({...previous(),schema:'reviewed-c67-renewed-isolated-admission-v1',previous_fresh_epoch_sha256:'83fe882f51f536ad62fdd2431fc4c9b157e18deb37d8a0a17d5fad6de7d4f9f2',observation_mode:'renewed_while_current',source_sha:'64afdd0ea2ca875b9f6492adaab4f610516146e5',source_tree_sha256:'2ac1495429a15e42f807848d53f42d8604ab1d4c300805c60bb006497ed0eec0',observed_start_at:'2026-12-30T14:10:00Z',observed_end_at:'2026-12-30T14:12:00Z',reviewed_at:'2026-12-30T14:13:00Z',expires_at:'2026-12-30T15:13:00Z',observation_sha256:hash('2'),independent_review_sha256:hash('3'),current_cache_sha256:'61938ae8c5e36d4c3836ea22254780b4849302d6d0526719a28d19cdd87fe76f',current_eslint_before_sha256:hash('4'),current_eslint_after_sha256:hash('5')})
  const second=()=>({...current(),schema:'reviewed-c67-renewed-isolated-admission-v2',previous_fresh_epoch_sha256:'2c848c37c0848aee4506bcf414b324a4f9ad339d348c57a9517542a165dacce9',source_sha:'ea3845f0f7c5483a2e77a76f2dd519b8dcf25ea3',source_tree_sha256:'761145805e568696ebdfada597e241593594ca3479ef23b2e503867488fbfdfb',current_cache_sha256:'8fe1de968399ee3bac0981c72022c7fd018363cffd709f57725bf730090f23ed',observed_start_at:'2026-12-30T14:30:00Z',observed_end_at:'2026-12-30T14:32:00Z',reviewed_at:'2026-12-30T14:33:00Z',expires_at:'2026-12-30T15:33:00Z',observation_sha256:hash('6'),independent_review_sha256:hash('7'),current_eslint_before_sha256:hash('8'),current_eslint_after_sha256:hash('9')})
  const now=Date.parse('2026-12-30T14:40:00Z')
  it('requires a separate genuinely later independent observation and the untouched previous reviewed epoch',()=>{
    expect(()=>recovery.validateSecondRenewedFreshEpoch(second(),current(),previous(),prior,owner,ownerDigest,now)).not.toThrow()
    for(const overrides of [{observation_mode:'after_expiry_gap'},{observed_start_at:current().reviewed_at},{observation_sha256:current().observation_sha256},{observation_sha256:previous().observation_sha256},{independent_review_sha256:current().independent_review_sha256},{current_eslint_before_sha256:current().current_eslint_after_sha256},{source_sha:current().source_sha},{expires_at:'2026-12-30T15:33:01Z'},{no_continuity_claim:false}])expect(()=>recovery.validateSecondRenewedFreshEpoch({...second(),...overrides},current(),previous(),prior,owner,ownerDigest,now)).toThrow()
    expect(()=>recovery.validateSecondRenewedFreshEpoch(second(),{...current(),expires_at:'2026-12-30T15:13:01Z'},previous(),prior,owner,ownerDigest,now)).toThrow()
    expect(()=>recovery.validateSecondRenewedFreshEpoch(second(),current(),previous(),prior,owner,ownerDigest,Date.parse('2026-12-30T15:33:01Z'))).toThrow()
    const gap={...second(),observation_mode:'after_expiry_gap',observed_start_at:'2026-12-30T15:14:00Z',observed_end_at:'2026-12-30T15:15:00Z',reviewed_at:'2026-12-30T15:16:00Z',expires_at:'2026-12-30T16:16:00Z'}
    expect(()=>recovery.validateSecondRenewedFreshEpoch(gap,current(),previous(),prior,owner,ownerDigest,Date.parse('2026-12-30T15:20:00Z'))).not.toThrow()
  })
  it('pins the exact next independently observed direct-parent scope and no extra source path',()=>{
    const q='/Users/juliasavran/PhpstormProjects/.s49-fe-c68-ua-frozen.hVOqGg5P/worktree',w='/Users/juliasavran/PhpstormProjects/.s49-fe-c68-ua-frozen.hVOqGg5P/worktrees/dot-release-c67-ua'
    const scope=['__tests__/scripts/reviewedNumericC67UaRecovery.test.ts','config/granular-numeric-policy.json','config/reviewed-numeric-dependency-transition.json','scripts/lib/reviewedNumericC67UaRecovery.js','scripts/run-pre-push-guards.js','__tests__/scripts/related-jest-tests.test.ts']
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,second().source_tree_sha256,recovery.SKIPPED,scope,true,true)).not.toThrow()
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,current().source_tree_sha256,recovery.SKIPPED,scope,true,true)).toThrow()
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,second().source_tree_sha256,recovery.SKIPPED,[...scope,'app/unrelated.ts'],true,true)).toThrow()
  })
})


describe('bounded mandatory related Jest concurrency',()=>{
  const {relatedWorkerCount}=require('../../scripts/run-pre-push-guards')
  it('keeps four by default and permits only exact bounded worker counts',()=>{
    expect(relatedWorkerCount({})).toBe(4)
    expect(relatedWorkerCount({MT_RELATED_MAX_WORKERS:'1'})).toBe(1)
    expect(relatedWorkerCount({MT_RELATED_MAX_WORKERS:'2'})).toBe(2)
    expect(relatedWorkerCount({MT_RELATED_MAX_WORKERS:'3'})).toBe(3)
    expect(relatedWorkerCount({MT_RELATED_MAX_WORKERS:'4'})).toBe(4)
    for(const value of ['','0','5','50%','2.0',' 1','1 '])expect(()=>relatedWorkerCount({MT_RELATED_MAX_WORKERS:value})).toThrow()
  })
})

describe('exact bounded-worker source expansion preserves historical lint receipts',()=>{
  const delta=Array.from({length:14},(_,index)=>'scripts/scope-'+index+'.js')
  const rows=delta.slice(0,9).map(path=>({path}))
  const authority={selector:hash('a'),config:hash('b')}
  it('only admits the exact extra runner in the expanded current candidate, not in old nine-target receipts',()=>{
    const expanded=[...delta,'scripts/run-pre-push-guards.js']
    expect(recovery.validateRenewedLintScope(delta,delta,expanded,rows,authority,authority,authority,true)).toEqual(delta.slice(0,9).sort())
    expect(()=>recovery.validateRenewedLintScope(delta,delta,expanded,rows,authority,authority,authority)).toThrow()
    expect(()=>recovery.validateRenewedLintScope(delta,delta,[...delta,'app/other.js'],rows,authority,authority,authority,true)).toThrow()
    const child=[...expanded,'__tests__/scripts/related-jest-tests.test.ts']
    expect(recovery.validateRenewedLintScope(delta,delta,child,rows,authority,authority,authority,'child-context')).toEqual(delta.slice(0,9).sort())
    expect(()=>recovery.validateRenewedLintScope(delta,delta,expanded,rows,authority,authority,authority,'child-context')).toThrow()
    expect(()=>recovery.validateRenewedLintScope(delta,delta,[...child,'app/other.js'],rows,authority,authority,authority,'child-context')).toThrow()
    const disabled=[...child,...["__tests__/scripts/bundle-budget-assistant-variants.test.ts","__tests__/scripts/granularNumericReleasePolicy.test.ts","config/assistant-release-mode.json","scripts/guard-assistant-bundle-variants.js","scripts/lib/granularNumericReleaseEvidence.js","scripts/lib/productionBundleEvidence.js"]]
    expect(recovery.validateRenewedLintScope(delta,delta,disabled,rows,authority,authority,authority,'disabled-current')).toEqual(delta.slice(0,9).sort())
    expect(()=>recovery.validateRenewedLintScope(delta,delta,child,rows,authority,authority,authority,'disabled-current')).toThrow()
    expect(()=>recovery.validateRenewedLintScope(delta,delta,[...disabled,'app/other.js'],rows,authority,authority,authority,'disabled-current')).toThrow()
    const worker=[...disabled,'jest.config.js']
    expect(recovery.validateRenewedLintScope(delta,delta,worker,rows,authority,authority,authority,'worker-recycle-current')).toEqual(delta.slice(0,9).sort())
    expect(()=>recovery.validateRenewedLintScope(delta,delta,disabled,rows,authority,authority,authority,'worker-recycle-current')).toThrow()
    expect(()=>recovery.validateRenewedLintScope(delta,delta,[...worker,'app/other.js'],rows,authority,authority,authority,'worker-recycle-current')).toThrow()
    const partition=[...worker,'__tests__/scripts/mandatory-related-gate.test.ts','__tests__/utils/mapImageGenerator.test.ts','docs/WORKFLOW_OPERATIONS.md','scripts/related-jest-tests.js']
    expect(recovery.validateRenewedLintScope(delta,delta,partition,rows,authority,authority,authority,'partition-current')).toEqual(delta.slice(0,9).sort())
    expect(()=>recovery.validateRenewedLintScope(delta,delta,worker,rows,authority,authority,authority,'partition-current')).toThrow()
  })
})


describe('exact authenticated native injection child PATH normalization',()=>{
  const native='/Applications/Xcode.app/Contents/Developer/usr/libexec/git-core'
  it('removes precisely one exact native injection and preserves npm and ordinary PATH order',()=>{
    const ordinary='/usr/bin:/bin:/opt/homebrew/bin'
    expect(recovery.isolatedChildPath(native+':'+ordinary)).toBe(ordinary)
    expect(recovery.isolatedChildPath('/opt/npm/bin:'+native+':'+ordinary)).toBe('/opt/npm/bin:'+ordinary)
    for(const bad of [ordinary,native,native+':',native+':'+native+':'+ordinary,native+':relative:'+ordinary])expect(()=>recovery.isolatedChildPath(bad)).toThrow()
  })
})

describe('third independent renewed admission chronology',()=>{
  const owner={new_owner_token:'a'.repeat(40)},ownerDigest=hash('a')
  const prior={owner_sha256:ownerDigest,owner_token:owner.new_owner_token,expires_at:'2026-12-30T12:43:50.261594Z'}
  const previous=()=>({schema:'reviewed-c67-fresh-isolated-admission-v1',task:5539,prior_expired_receipt_sha256:'85dbfcf744dd4cf61e913e69b7e144093410664ac8ade7e674ad01991a6822bb',source_sha:'b3eb350ca034072fbc679f24bf5c9d1bd4f331fe',source_tree_sha256:'75e8b1f37f20f2a09204a05773288c7bb4f312443621fca9a8c2a23454305810',owner_sha256:ownerDigest,observed_start_at:'2026-12-30T13:40:00Z',observed_end_at:'2026-12-30T13:45:00Z',reviewed_at:'2026-12-30T13:46:00Z',expires_at:'2026-12-30T14:46:00Z',registry_before_sha256:hash('b'),registry_after_sha256:hash('e'),registry_backend_sha:'3a4ffda96a7688fff7e0e24befd0112a6ecdfd5c',registry_helper_sha256:'56e70c7e224e885591943b22088ddb2ffefef564830c56a11f10ff71dee3470d',backend_tracking_receipt_sha256:hash('a'),generated_cache_sha256:'dc9c19f81ef5ce34ec538dc3fcb9c59a0d603b31b79232a6a4eefa7c15daa6eb',observation_sha256:hash('c'),independent_review_sha256:hash('d'),no_continuity_claim:true})
  const current=()=>({...previous(),schema:'reviewed-c67-renewed-isolated-admission-v1',previous_fresh_epoch_sha256:'83fe882f51f536ad62fdd2431fc4c9b157e18deb37d8a0a17d5fad6de7d4f9f2',observation_mode:'renewed_while_current',source_sha:'64afdd0ea2ca875b9f6492adaab4f610516146e5',source_tree_sha256:'2ac1495429a15e42f807848d53f42d8604ab1d4c300805c60bb006497ed0eec0',observed_start_at:'2026-12-30T14:10:00Z',observed_end_at:'2026-12-30T14:12:00Z',reviewed_at:'2026-12-30T14:13:00Z',expires_at:'2026-12-30T15:13:00Z',observation_sha256:hash('2'),independent_review_sha256:hash('3'),current_cache_sha256:'61938ae8c5e36d4c3836ea22254780b4849302d6d0526719a28d19cdd87fe76f',current_eslint_before_sha256:hash('4'),current_eslint_after_sha256:hash('5')})
  const second=()=>({...current(),schema:'reviewed-c67-renewed-isolated-admission-v2',previous_fresh_epoch_sha256:'2c848c37c0848aee4506bcf414b324a4f9ad339d348c57a9517542a165dacce9',source_sha:'ea3845f0f7c5483a2e77a76f2dd519b8dcf25ea3',source_tree_sha256:'761145805e568696ebdfada597e241593594ca3479ef23b2e503867488fbfdfb',current_cache_sha256:'8fe1de968399ee3bac0981c72022c7fd018363cffd709f57725bf730090f23ed',observed_start_at:'2026-12-30T14:30:00Z',observed_end_at:'2026-12-30T14:32:00Z',reviewed_at:'2026-12-30T14:33:00Z',expires_at:'2026-12-30T15:33:00Z',observation_sha256:hash('6'),independent_review_sha256:hash('7'),current_eslint_before_sha256:hash('8'),current_eslint_after_sha256:hash('9')})
  const third=()=>({...second(),schema:'reviewed-c67-renewed-isolated-admission-v3',previous_fresh_epoch_sha256:'0207d7e8fd87d71657a7af03b038570d8544dbec2c4aabfd5a21bdd5073329ec',source_sha:'cb3d0dad6c604211f2b82bad1b6e905acf96a42e',source_tree_sha256:'bb827b0356b529df9738f8f6cada5a067247ef23913c8ff98c7e93295f233b6d',current_cache_sha256:'241da4ffa7cc3aac1a14345b96a68223675afc85abc3658a316d87e222dafd36',observed_start_at:'2026-12-30T14:40:00Z',observed_end_at:'2026-12-30T14:42:00Z',reviewed_at:'2026-12-30T14:43:00Z',expires_at:'2026-12-30T15:43:00Z',observation_sha256:hash('0'),independent_review_sha256:hash('1'),current_eslint_before_sha256:hash('d'),current_eslint_after_sha256:hash('f')})
  const now=Date.parse('2026-12-30T14:44:00Z')
  it('requires genuinely new actual scope with all earlier immutable reviews valid at their original timestamps',()=>{
    const check=(v=third(),at=now)=>recovery.validateThirdRenewedFreshEpoch(v,second(),current(),previous(),prior,owner,ownerDigest,at)
    expect(()=>check()).not.toThrow()
    for(const overrides of [{observation_mode:'after_expiry_gap'},{observed_start_at:second().reviewed_at},{observation_sha256:second().observation_sha256},{observation_sha256:previous().observation_sha256},{independent_review_sha256:current().independent_review_sha256},{current_eslint_before_sha256:second().current_eslint_after_sha256},{source_sha:second().source_sha},{expires_at:'2026-12-30T15:43:01Z'},{no_continuity_claim:false}])expect(()=>check({...third(),...overrides})).toThrow()
    expect(()=>check(third(),Date.parse('2026-12-30T15:43:01Z'))).toThrow()
    expect(()=>check({...third(),observation_mode:'after_expiry_gap',observed_start_at:'2026-12-30T15:34:00Z',observed_end_at:'2026-12-30T15:35:00Z',reviewed_at:'2026-12-30T15:36:00Z',expires_at:'2026-12-30T16:36:00Z'},Date.parse('2026-12-30T15:37:00Z'))).not.toThrow()
  })
  it('pins only the exact four final binding paths after the actual V22 source',()=>{
    const q='/Users/juliasavran/PhpstormProjects/.s49-fe-c68-ua-frozen.hVOqGg5P/worktree',w='/Users/juliasavran/PhpstormProjects/.s49-fe-c68-ua-frozen.hVOqGg5P/worktrees/dot-release-c67-ua'
    const scope=['__tests__/scripts/reviewedNumericC67UaRecovery.test.ts','config/granular-numeric-policy.json','config/reviewed-numeric-dependency-transition.json','scripts/lib/reviewedNumericC67UaRecovery.js']
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,third().source_tree_sha256,recovery.SKIPPED,scope,true,true,true)).not.toThrow()
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,second().source_tree_sha256,recovery.SKIPPED,scope,true,true,true)).toThrow()
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,third().source_tree_sha256,recovery.SKIPPED,[...scope,'scripts/run-pre-push-guards.js'],true,true,true)).toThrow()
    const disabled=["__tests__/scripts/bundle-budget-assistant-variants.test.ts","__tests__/scripts/granularNumericReleasePolicy.test.ts","__tests__/scripts/reviewedNumericC67UaRecovery.test.ts","config/assistant-release-mode.json","config/granular-numeric-policy.json","config/reviewed-numeric-dependency-transition.json","docs/GRANULAR_NUMERIC_RELEASE.md","scripts/guard-assistant-bundle-variants.js","scripts/lib/granularNumericLineage.js","scripts/lib/granularNumericReleaseEvidence.js","scripts/lib/granularNumericReleasePolicy.js","scripts/lib/productionBundleEvidence.js","scripts/lib/reviewedNumericC67UaRecovery.js"]
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,third().source_tree_sha256,recovery.SKIPPED,disabled,true,true,true,true)).not.toThrow()
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,third().source_tree_sha256,recovery.SKIPPED,scope,true,true,true,true)).toThrow()
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,third().source_tree_sha256,recovery.SKIPPED,[...disabled,'app/other.js'],true,true,true,true)).toThrow()
  })
})

describe('fourth independent renewed admission chronology',()=>{
  const owner={new_owner_token:'a'.repeat(40)},ownerDigest=hash('a')
  const prior={owner_sha256:ownerDigest,owner_token:owner.new_owner_token,expires_at:'2026-12-30T12:43:50.261594Z'}
  const previous=()=>({schema:'reviewed-c67-fresh-isolated-admission-v1',task:5539,prior_expired_receipt_sha256:'85dbfcf744dd4cf61e913e69b7e144093410664ac8ade7e674ad01991a6822bb',source_sha:'b3eb350ca034072fbc679f24bf5c9d1bd4f331fe',source_tree_sha256:'75e8b1f37f20f2a09204a05773288c7bb4f312443621fca9a8c2a23454305810',owner_sha256:ownerDigest,observed_start_at:'2026-12-30T13:40:00Z',observed_end_at:'2026-12-30T13:45:00Z',reviewed_at:'2026-12-30T13:46:00Z',expires_at:'2026-12-30T14:46:00Z',registry_before_sha256:hash('b'),registry_after_sha256:hash('e'),registry_backend_sha:'3a4ffda96a7688fff7e0e24befd0112a6ecdfd5c',registry_helper_sha256:'56e70c7e224e885591943b22088ddb2ffefef564830c56a11f10ff71dee3470d',backend_tracking_receipt_sha256:hash('a'),generated_cache_sha256:'dc9c19f81ef5ce34ec538dc3fcb9c59a0d603b31b79232a6a4eefa7c15daa6eb',observation_sha256:hash('c'),independent_review_sha256:hash('d'),no_continuity_claim:true})
  const current=()=>({...previous(),schema:'reviewed-c67-renewed-isolated-admission-v1',previous_fresh_epoch_sha256:'83fe882f51f536ad62fdd2431fc4c9b157e18deb37d8a0a17d5fad6de7d4f9f2',observation_mode:'renewed_while_current',source_sha:'64afdd0ea2ca875b9f6492adaab4f610516146e5',source_tree_sha256:'2ac1495429a15e42f807848d53f42d8604ab1d4c300805c60bb006497ed0eec0',observed_start_at:'2026-12-30T14:10:00Z',observed_end_at:'2026-12-30T14:12:00Z',reviewed_at:'2026-12-30T14:13:00Z',expires_at:'2026-12-30T15:13:00Z',observation_sha256:hash('2'),independent_review_sha256:hash('3'),current_cache_sha256:'61938ae8c5e36d4c3836ea22254780b4849302d6d0526719a28d19cdd87fe76f',current_eslint_before_sha256:hash('4'),current_eslint_after_sha256:hash('5')})
  const second=()=>({...current(),schema:'reviewed-c67-renewed-isolated-admission-v2',previous_fresh_epoch_sha256:'2c848c37c0848aee4506bcf414b324a4f9ad339d348c57a9517542a165dacce9',source_sha:'ea3845f0f7c5483a2e77a76f2dd519b8dcf25ea3',source_tree_sha256:'761145805e568696ebdfada597e241593594ca3479ef23b2e503867488fbfdfb',current_cache_sha256:'8fe1de968399ee3bac0981c72022c7fd018363cffd709f57725bf730090f23ed',observed_start_at:'2026-12-30T14:30:00Z',observed_end_at:'2026-12-30T14:32:00Z',reviewed_at:'2026-12-30T14:33:00Z',expires_at:'2026-12-30T15:33:00Z',observation_sha256:hash('6'),independent_review_sha256:hash('7'),current_eslint_before_sha256:hash('8'),current_eslint_after_sha256:hash('9')})
  const third=()=>({...second(),schema:'reviewed-c67-renewed-isolated-admission-v3',previous_fresh_epoch_sha256:'0207d7e8fd87d71657a7af03b038570d8544dbec2c4aabfd5a21bdd5073329ec',source_sha:'cb3d0dad6c604211f2b82bad1b6e905acf96a42e',source_tree_sha256:'bb827b0356b529df9738f8f6cada5a067247ef23913c8ff98c7e93295f233b6d',current_cache_sha256:'241da4ffa7cc3aac1a14345b96a68223675afc85abc3658a316d87e222dafd36',observed_start_at:'2026-12-30T14:40:00Z',observed_end_at:'2026-12-30T14:42:00Z',reviewed_at:'2026-12-30T14:43:00Z',expires_at:'2026-12-30T15:43:00Z',observation_sha256:hash('0'),independent_review_sha256:hash('1'),current_eslint_before_sha256:hash('d'),current_eslint_after_sha256:hash('f')})
  const fourth=()=>({...third(),schema:'reviewed-c67-renewed-isolated-admission-v4',previous_fresh_epoch_sha256:'b355894ba36776e6c5ca9641051ce139f7d4958ee5e3c56cd39b2261784bce82',source_sha:'12654a28299101098c28bf290212dfd0fad0ff6a',source_tree_sha256:'717ee1e691d00abec2d5c62b67dd088249daaa70a171b40b8bd1731a184a6ac8',current_cache_sha256:'7cf310b50e66f58cf1889ed2352a55719a0933c9a00037cdbd366278634eafb7',observed_start_at:'2026-12-30T14:50:00Z',observed_end_at:'2026-12-30T14:52:00Z',reviewed_at:'2026-12-30T14:53:00Z',expires_at:'2026-12-30T15:53:00Z',observation_sha256:'ab'.repeat(32),independent_review_sha256:'ac'.repeat(32),current_eslint_before_sha256:'ba'.repeat(32),current_eslint_after_sha256:'bc'.repeat(32)})
  const now=Date.parse('2026-12-30T14:54:00Z')
  it('requires genuinely new actual scope with all earlier immutable reviews valid at their original timestamps',()=>{
    const check=(v=fourth(),at=now)=>recovery.validateFourthRenewedFreshEpoch(v,third(),second(),current(),previous(),prior,owner,ownerDigest,at)
    expect(()=>check()).not.toThrow()
    for(const overrides of [{observation_mode:'after_expiry_gap'},{observed_start_at:third().reviewed_at},{observation_sha256:third().observation_sha256},{observation_sha256:previous().observation_sha256},{independent_review_sha256:current().independent_review_sha256},{current_eslint_before_sha256:third().current_eslint_after_sha256},{source_sha:third().source_sha},{expires_at:'2026-12-30T15:53:01Z'},{no_continuity_claim:false}])expect(()=>check({...fourth(),...overrides})).toThrow()
    expect(()=>check(fourth(),Date.parse('2026-12-30T15:53:01Z'))).toThrow()
    expect(()=>check({...fourth(),observation_mode:'after_expiry_gap',observed_start_at:'2026-12-30T15:44:00Z',observed_end_at:'2026-12-30T15:45:00Z',reviewed_at:'2026-12-30T15:46:00Z',expires_at:'2026-12-30T16:46:00Z'},Date.parse('2026-12-30T15:47:00Z'))).not.toThrow()
  })
  it('pins only the exact four final binding paths after the actual disabled V24 source',()=>{
    const q='/Users/juliasavran/PhpstormProjects/.s49-fe-c68-ua-frozen.hVOqGg5P/worktree',w='/Users/juliasavran/PhpstormProjects/.s49-fe-c68-ua-frozen.hVOqGg5P/worktrees/dot-release-c67-ua'
    const scope=['__tests__/scripts/reviewedNumericC67UaRecovery.test.ts','config/granular-numeric-policy.json','config/reviewed-numeric-dependency-transition.json','scripts/lib/reviewedNumericC67UaRecovery.js']
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,fourth().source_tree_sha256,recovery.SKIPPED,scope,true,true,true,true,true)).not.toThrow()
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,third().source_tree_sha256,recovery.SKIPPED,scope,true,true,true,true,true)).toThrow()
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,fourth().source_tree_sha256,recovery.SKIPPED,[...scope,'scripts/run-pre-push-guards.js'],true,true,true,true,true)).toThrow()
  })
})

describe('separately observed exact old primary generated cache',()=>{
  const historical={"observed_at":"2026-12-30T08:14:49Z","root":"/Users/juliasavran/PhpstormProjects/metravel2/node_modules","exact_helper_sha256":"2134ffe8b57fd316bf05cb8a351098879f5d57ff77044a8ffb751ec4eb4a4f50","original_cache_sha256":"74af599c8007e70dac556906a575489ba4c9aa69f67c34f1ddb09f67e3c88ac0","actual":{"present":true,"entries":7,"sha256":"252bda0576c16f2924038f8a2c21f038113f5baa52c29b5e77458db83ba1ba8c","excluded_from_dependency_payload_only":true},"rows":[[".cache/eslint","d",null],[".cache/eslint/check-fast","d",null],[".cache/eslint/check-fast/.eslintcache","f","67eec0e5344c6987aaa00dce4dc8b27a7b6a3989fe9275fcd5211027fc9d6b0d"],[".cache/metravel-metro-cache-inputs","d",null],[".cache/metravel-metro-cache-inputs/004064785761b108.json","f","0b521841f66fd2a7e374809a7c748845a41352e9352c8144ed0e00446278bcaf"],[".cache/metravel-metro-cache-inputs/4e80728fc95ddb6b.json","f","9e4d3dc0dfb4c53683fae36007643fadcf427d239e30e0a9822d1399c113a128"],[".cache/metravel-metro-cache-inputs/e1e553ce202d6ef9.json","f","fc9cfab464ccedd812ca5d5bd18c7496bb98f3499fe91c9710e9831672a6e3a2"]],"two_readbacks_match":true,"writes_to_source":false}
  const proof=JSON.parse("{\"current_cache_sha256\":\"af3a6d5fd0c6997c46c8de46566ad80d57ff20c37d2d94342392f389e16104e8\",\"eslint\":{\"ctime_ns\":1798651643045561638,\"dev\":16777234,\"gid\":20,\"ino\":129860204,\"mode\":420,\"mtime_ns\":1798651643045561638,\"sha256\":\"9dea4097f71e8d9c6932919d324298b38234982465599b4bb384f0d3ad288729\",\"size\":155344,\"uid\":501},\"historical_cache_sha256\":\"252bda0576c16f2924038f8a2c21f038113f5baa52c29b5e77458db83ba1ba8c\",\"historical_observation_sha256\":\"bb78b128d1c5e04100e3ff687981c2e4581a307d8a1cf6b2ad458425aff18ad4\",\"observed_at\":\"2026-12-30T17:46:02.524017+00:00\",\"root\":\"/Users/juliasavran/PhpstormProjects/metravel2/node_modules\",\"rows\":[[\".cache/eslint\",\"d\",null],[\".cache/eslint/check-fast\",\"d\",null],[\".cache/eslint/check-fast/.eslintcache\",\"f\",\"9dea4097f71e8d9c6932919d324298b38234982465599b4bb384f0d3ad288729\"],[\".cache/metravel-metro-cache-inputs\",\"d\",null],[\".cache/metravel-metro-cache-inputs/004064785761b108.json\",\"f\",\"0b521841f66fd2a7e374809a7c748845a41352e9352c8144ed0e00446278bcaf\"],[\".cache/metravel-metro-cache-inputs/4e80728fc95ddb6b.json\",\"f\",\"9e4d3dc0dfb4c53683fae36007643fadcf427d239e30e0a9822d1399c113a128\"],[\".cache/metravel-metro-cache-inputs/e1e553ce202d6ef9.json\",\"f\",\"fc9cfab464ccedd812ca5d5bd18c7496bb98f3499fe91c9710e9831672a6e3a2\"]],\"schema\":\"reviewed-c67-old-generated-cache-continuation-v1\",\"task\":5539,\"two_readbacks_match\":true,\"writer\":{\"command\":\"npm run check:fast\",\"config\":{\"ctime_ns\":1798650998096246486,\"dev\":16777234,\"gid\":20,\"ino\":144814754,\"mode\":420,\"mtime_ns\":1798650998096246486,\"sha256\":\"d507f91a2320c8a33a4fa6464a7229e31cdcd1356eab7246b59e73b1c89360ec\",\"size\":10429,\"uid\":501},\"log\":{\"ctime_ns\":1798651640932435865,\"dev\":16777234,\"gid\":20,\"ino\":144943225,\"mode\":420,\"mtime_ns\":1798651640932435865,\"sha256\":\"d825ec10448e9a27a9bf3ad9b56f93a183b4d3d459629e5714280e7eaffb4556\",\"size\":8299,\"uid\":501},\"pid\":75375,\"result\":{\"cache_rows\":[\"__tests__/api/travelListQueries.session.test.ts\",\"__tests__/components/listTravel/routeEvidenceFilters.test.tsx\",\"__tests__/components/listTravel/useListTravelData.test.tsx\",\"__tests__/components/listTravel/useListTravelFacets.deferred.test.tsx\",\"__tests__/components/travel/TravelRouteEvidence.test.tsx\",\"api/queryKeys.ts\",\"api/travelListQueries.ts\",\"api/travelRouteEvidence.ts\",\"api/travelsNormalize.ts\",\"components/listTravel/ListTravelBase.helpers.ts\",\"components/listTravel/ListTravelBase.tsx\",\"components/listTravel/ModernFilters.tsx\",\"components/listTravel/hooks/useListTravelData.ts\",\"components/listTravel/hooks/useListTravelFilterData.ts\",\"components/listTravel/hooks/useListTravelFilters.ts\",\"components/listTravel/hooks/useListTravelInitialFilter.ts\",\"components/listTravel/listTravelBaseModel.ts\",\"components/listTravel/planning/catalogPlanning.ts\",\"components/listTravel/utils/catalogUrlQuery.ts\",\"components/listTravel/utils/filterGroups.ts\",\"components/listTravel/utils/listTravelTypes.ts\",\"components/travel/details/sections/TravelDetailsMapSection.tsx\",\"components/travel/details/sections/TravelRouteEvidence.tsx\",\"i18n/locales/be/generated/travel_01.ts\",\"i18n/locales/en/generated/travel_01.ts\",\"i18n/locales/pl/generated/travel_01.ts\",\"i18n/locales/ru/generated/travel_01.ts\",\"i18n/locales/uk/generated/travel_01.ts\",\"utils/catalogRouteEvidence.ts\",\"utils/catalogRouteEvidenceLabels.ts\",\"utils/filterQuery.ts\",\"utils/travelListPreload.ts\"],\"cache_used_for_acceptance\":false,\"results_zero\":true,\"targets\":[\"__tests__/api/travelListQueries.session.test.ts\",\"__tests__/components/listTravel/routeEvidenceFilters.test.tsx\",\"__tests__/components/listTravel/useListTravelData.test.tsx\",\"__tests__/components/listTravel/useListTravelFacets.deferred.test.tsx\",\"__tests__/components/travel/TravelRouteEvidence.test.tsx\",\"api/queryKeys.ts\",\"api/travelListQueries.ts\",\"api/travelRouteEvidence.ts\",\"api/travelsNormalize.ts\",\"components/listTravel/ListTravelBase.helpers.ts\",\"components/listTravel/ListTravelBase.tsx\",\"components/listTravel/ModernFilters.tsx\",\"components/listTravel/hooks/useListTravelData.ts\",\"components/listTravel/hooks/useListTravelFilterData.ts\",\"components/listTravel/hooks/useListTravelFilters.ts\",\"components/listTravel/hooks/useListTravelInitialFilter.ts\",\"components/listTravel/listTravelBaseModel.ts\",\"components/listTravel/planning/catalogPlanning.ts\",\"components/listTravel/utils/catalogUrlQuery.ts\",\"components/listTravel/utils/filterGroups.ts\",\"components/listTravel/utils/listTravelTypes.ts\",\"components/travel/details/sections/TravelDetailsMapSection.tsx\",\"components/travel/details/sections/TravelRouteEvidence.tsx\",\"i18n/locales/be/generated/travel_01.ts\",\"i18n/locales/en/generated/travel_01.ts\",\"i18n/locales/pl/generated/travel_01.ts\",\"i18n/locales/ru/generated/travel_01.ts\",\"i18n/locales/uk/generated/travel_01.ts\",\"utils/catalogRouteEvidence.ts\",\"utils/catalogRouteEvidenceLabels.ts\",\"utils/filterQuery.ts\",\"utils/travelListPreload.ts\"]},\"root\":\"/Users/juliasavran/PhpstormProjects/worktrees/s49-routefacts-4801-4852\",\"script\":{\"ctime_ns\":1798650998452578464,\"dev\":16777234,\"gid\":20,\"ino\":144818929,\"mode\":420,\"mtime_ns\":1798650998452578464,\"sha256\":\"fa7ee259692a33560049c903c55fccc76989f6506e5d5c09ab4383ee6abc6fd1\",\"size\":23009,\"uid\":501},\"source_sha\":\"5e7fcb263c461075d479f4512ea3ac73ec6cae9e\"},\"writes_to_source\":false}")
  it('preserves historical rows and admits only the exact independently observed one generated file transition',()=>{
    expect(()=>recovery.validateFourthOldGeneratedProof(proof,historical)).not.toThrow()
    for(const changed of [{...proof,historical_cache_sha256:hash('0')},{...proof,current_cache_sha256:hash('1')},{...proof,rows:proof.rows.slice(1)},{...proof,rows:proof.rows.map((r,i)=>i===4?[r[0],r[1],hash('a')]:r)},{...proof,eslint:{...proof.eslint,sha256:hash('2')}},{...proof,writer:{...proof.writer,command:'other command'}},{...proof,writer:{...proof.writer,result:{...proof.writer.result,cache_used_for_acceptance:true}}},{...proof,writer:{...proof.writer,result:{...proof.writer.result,cache_rows:proof.writer.result.cache_rows.slice(1)}}}])expect(()=>recovery.validateFourthOldGeneratedProof(changed,historical)).toThrow()
    expect(()=>recovery.validateFourthOldGeneratedProof(proof,{...historical,rows:historical.rows.slice(1)})).toThrow()
  })
})

describe('fifth independent renewed admission chronology',()=>{
  const owner={new_owner_token:'a'.repeat(40)},ownerDigest=hash('a')
  const prior={owner_sha256:ownerDigest,owner_token:owner.new_owner_token,expires_at:'2026-12-30T12:43:50.261594Z'}
  const previous=()=>({schema:'reviewed-c67-fresh-isolated-admission-v1',task:5539,prior_expired_receipt_sha256:'85dbfcf744dd4cf61e913e69b7e144093410664ac8ade7e674ad01991a6822bb',source_sha:'b3eb350ca034072fbc679f24bf5c9d1bd4f331fe',source_tree_sha256:'75e8b1f37f20f2a09204a05773288c7bb4f312443621fca9a8c2a23454305810',owner_sha256:ownerDigest,observed_start_at:'2026-12-30T13:40:00Z',observed_end_at:'2026-12-30T13:45:00Z',reviewed_at:'2026-12-30T13:46:00Z',expires_at:'2026-12-30T14:46:00Z',registry_before_sha256:hash('b'),registry_after_sha256:hash('e'),registry_backend_sha:'3a4ffda96a7688fff7e0e24befd0112a6ecdfd5c',registry_helper_sha256:'56e70c7e224e885591943b22088ddb2ffefef564830c56a11f10ff71dee3470d',backend_tracking_receipt_sha256:hash('a'),generated_cache_sha256:'dc9c19f81ef5ce34ec538dc3fcb9c59a0d603b31b79232a6a4eefa7c15daa6eb',observation_sha256:hash('c'),independent_review_sha256:hash('d'),no_continuity_claim:true})
  const current=()=>({...previous(),schema:'reviewed-c67-renewed-isolated-admission-v1',previous_fresh_epoch_sha256:'83fe882f51f536ad62fdd2431fc4c9b157e18deb37d8a0a17d5fad6de7d4f9f2',observation_mode:'renewed_while_current',source_sha:'64afdd0ea2ca875b9f6492adaab4f610516146e5',source_tree_sha256:'2ac1495429a15e42f807848d53f42d8604ab1d4c300805c60bb006497ed0eec0',observed_start_at:'2026-12-30T14:10:00Z',observed_end_at:'2026-12-30T14:12:00Z',reviewed_at:'2026-12-30T14:13:00Z',expires_at:'2026-12-30T15:13:00Z',observation_sha256:hash('2'),independent_review_sha256:hash('3'),current_cache_sha256:'61938ae8c5e36d4c3836ea22254780b4849302d6d0526719a28d19cdd87fe76f',current_eslint_before_sha256:hash('4'),current_eslint_after_sha256:hash('5')})
  const second=()=>({...current(),schema:'reviewed-c67-renewed-isolated-admission-v2',previous_fresh_epoch_sha256:'2c848c37c0848aee4506bcf414b324a4f9ad339d348c57a9517542a165dacce9',source_sha:'ea3845f0f7c5483a2e77a76f2dd519b8dcf25ea3',source_tree_sha256:'761145805e568696ebdfada597e241593594ca3479ef23b2e503867488fbfdfb',current_cache_sha256:'8fe1de968399ee3bac0981c72022c7fd018363cffd709f57725bf730090f23ed',observed_start_at:'2026-12-30T14:30:00Z',observed_end_at:'2026-12-30T14:32:00Z',reviewed_at:'2026-12-30T14:33:00Z',expires_at:'2026-12-30T15:33:00Z',observation_sha256:hash('6'),independent_review_sha256:hash('7'),current_eslint_before_sha256:hash('8'),current_eslint_after_sha256:hash('9')})
  const third=()=>({...second(),schema:'reviewed-c67-renewed-isolated-admission-v3',previous_fresh_epoch_sha256:'0207d7e8fd87d71657a7af03b038570d8544dbec2c4aabfd5a21bdd5073329ec',source_sha:'cb3d0dad6c604211f2b82bad1b6e905acf96a42e',source_tree_sha256:'bb827b0356b529df9738f8f6cada5a067247ef23913c8ff98c7e93295f233b6d',current_cache_sha256:'241da4ffa7cc3aac1a14345b96a68223675afc85abc3658a316d87e222dafd36',observed_start_at:'2026-12-30T14:40:00Z',observed_end_at:'2026-12-30T14:42:00Z',reviewed_at:'2026-12-30T14:43:00Z',expires_at:'2026-12-30T15:43:00Z',observation_sha256:hash('0'),independent_review_sha256:hash('1'),current_eslint_before_sha256:hash('d'),current_eslint_after_sha256:hash('f')})
  const fourth=()=>({...third(),schema:'reviewed-c67-renewed-isolated-admission-v4',previous_fresh_epoch_sha256:'b355894ba36776e6c5ca9641051ce139f7d4958ee5e3c56cd39b2261784bce82',source_sha:'12654a28299101098c28bf290212dfd0fad0ff6a',source_tree_sha256:'717ee1e691d00abec2d5c62b67dd088249daaa70a171b40b8bd1731a184a6ac8',current_cache_sha256:'7cf310b50e66f58cf1889ed2352a55719a0933c9a00037cdbd366278634eafb7',observed_start_at:'2026-12-30T14:50:00Z',observed_end_at:'2026-12-30T14:52:00Z',reviewed_at:'2026-12-30T14:53:00Z',expires_at:'2026-12-30T15:53:00Z',observation_sha256:'ab'.repeat(32),independent_review_sha256:'ac'.repeat(32),current_eslint_before_sha256:'ba'.repeat(32),current_eslint_after_sha256:'bc'.repeat(32)})
  const fifth=()=>({...fourth(),schema:'reviewed-c67-renewed-isolated-admission-v5',previous_fresh_epoch_sha256:'947dcaf2cce7242a7640870852ff49e7bc5ed71f649a17a4a8de660130e21851',source_sha:'34d55659627e297f350c546f3e1c8221d4456e6c',source_tree_sha256:'df7b0e805b3150342d368440e22b15f13c3e26e80ef3b95fdf00c4c2f792c762',current_cache_sha256:'3c105b2f4d37eac70e1c9c29f65afc169e45edb5cd5bf7937f2eec879e550a53',observation_mode:'after_expiry_gap',observed_start_at:'2026-12-30T15:54:00Z',observed_end_at:'2026-12-30T15:56:00Z',reviewed_at:'2026-12-30T15:57:00Z',expires_at:'2026-12-30T16:57:00Z',observation_sha256:'cd'.repeat(32),independent_review_sha256:'ce'.repeat(32),current_eslint_before_sha256:'da'.repeat(32),current_eslint_after_sha256:'dc'.repeat(32)})
  const now=Date.parse('2026-12-30T15:58:00Z')
  it('requires genuinely new actual observation after the fourth expiry, with earlier reviews unchanged',()=>{
    const check=(v=fifth(),at=now)=>recovery.validateFifthRenewedFreshEpoch(v,fourth(),third(),second(),current(),previous(),prior,owner,ownerDigest,at)
    expect(()=>check()).not.toThrow()
    for(const overrides of [{observation_mode:'renewed_while_current'},{observed_start_at:fourth().expires_at},{observation_sha256:fourth().observation_sha256},{observation_sha256:previous().observation_sha256},{independent_review_sha256:current().independent_review_sha256},{current_eslint_before_sha256:fourth().current_eslint_after_sha256},{source_sha:fourth().source_sha},{expires_at:'2026-12-30T16:57:01Z'},{no_continuity_claim:false}])expect(()=>check({...fifth(),...overrides})).toThrow()
    expect(()=>check(fifth(),Date.parse('2026-12-30T16:57:01Z'))).toThrow()
  })
  it('pins only the exact worker config, related test/docs and four binding paths after V25',()=>{
    const q='/Users/juliasavran/PhpstormProjects/.s49-fe-c68-ua-frozen.hVOqGg5P/worktree',w='/Users/juliasavran/PhpstormProjects/.s49-fe-c68-ua-frozen.hVOqGg5P/worktrees/dot-release-c67-ua'
    const scope=['__tests__/scripts/related-jest-tests.test.ts','__tests__/scripts/reviewedNumericC67UaRecovery.test.ts','config/granular-numeric-policy.json','config/reviewed-numeric-dependency-transition.json','docs/GRANULAR_NUMERIC_RELEASE.md','jest.config.js','scripts/lib/reviewedNumericC67UaRecovery.js']
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,fifth().source_tree_sha256,recovery.SKIPPED,scope,true,true,true,true,true,true)).not.toThrow()
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,fourth().source_tree_sha256,recovery.SKIPPED,scope,true,true,true,true,true,true)).toThrow()
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,fifth().source_tree_sha256,recovery.SKIPPED,scope.filter(p=>p!=='jest.config.js'),true,true,true,true,true,true)).toThrow()
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,fifth().source_tree_sha256,recovery.SKIPPED,[...scope,'scripts/run-pre-push-guards.js'],true,true,true,true,true,true)).toThrow()
  })
})

describe('sixth independent renewed admission chronology',()=>{
  const owner={new_owner_token:'a'.repeat(40)},ownerDigest=hash('a')
  const prior={owner_sha256:ownerDigest,owner_token:owner.new_owner_token,expires_at:'2026-12-30T12:43:50.261594Z'}
  const previous=()=>({schema:'reviewed-c67-fresh-isolated-admission-v1',task:5539,prior_expired_receipt_sha256:'85dbfcf744dd4cf61e913e69b7e144093410664ac8ade7e674ad01991a6822bb',source_sha:'b3eb350ca034072fbc679f24bf5c9d1bd4f331fe',source_tree_sha256:'75e8b1f37f20f2a09204a05773288c7bb4f312443621fca9a8c2a23454305810',owner_sha256:ownerDigest,observed_start_at:'2026-12-30T13:40:00Z',observed_end_at:'2026-12-30T13:45:00Z',reviewed_at:'2026-12-30T13:46:00Z',expires_at:'2026-12-30T14:46:00Z',registry_before_sha256:hash('b'),registry_after_sha256:hash('e'),registry_backend_sha:'3a4ffda96a7688fff7e0e24befd0112a6ecdfd5c',registry_helper_sha256:'56e70c7e224e885591943b22088ddb2ffefef564830c56a11f10ff71dee3470d',backend_tracking_receipt_sha256:hash('a'),generated_cache_sha256:'dc9c19f81ef5ce34ec538dc3fcb9c59a0d603b31b79232a6a4eefa7c15daa6eb',observation_sha256:hash('c'),independent_review_sha256:hash('d'),no_continuity_claim:true})
  const current=()=>({...previous(),schema:'reviewed-c67-renewed-isolated-admission-v1',previous_fresh_epoch_sha256:'83fe882f51f536ad62fdd2431fc4c9b157e18deb37d8a0a17d5fad6de7d4f9f2',observation_mode:'renewed_while_current',source_sha:'64afdd0ea2ca875b9f6492adaab4f610516146e5',source_tree_sha256:'2ac1495429a15e42f807848d53f42d8604ab1d4c300805c60bb006497ed0eec0',observed_start_at:'2026-12-30T14:10:00Z',observed_end_at:'2026-12-30T14:12:00Z',reviewed_at:'2026-12-30T14:13:00Z',expires_at:'2026-12-30T15:13:00Z',observation_sha256:hash('2'),independent_review_sha256:hash('3'),current_cache_sha256:'61938ae8c5e36d4c3836ea22254780b4849302d6d0526719a28d19cdd87fe76f',current_eslint_before_sha256:hash('4'),current_eslint_after_sha256:hash('5')})
  const second=()=>({...current(),schema:'reviewed-c67-renewed-isolated-admission-v2',previous_fresh_epoch_sha256:'2c848c37c0848aee4506bcf414b324a4f9ad339d348c57a9517542a165dacce9',source_sha:'ea3845f0f7c5483a2e77a76f2dd519b8dcf25ea3',source_tree_sha256:'761145805e568696ebdfada597e241593594ca3479ef23b2e503867488fbfdfb',current_cache_sha256:'8fe1de968399ee3bac0981c72022c7fd018363cffd709f57725bf730090f23ed',observed_start_at:'2026-12-30T14:30:00Z',observed_end_at:'2026-12-30T14:32:00Z',reviewed_at:'2026-12-30T14:33:00Z',expires_at:'2026-12-30T15:33:00Z',observation_sha256:hash('6'),independent_review_sha256:hash('7'),current_eslint_before_sha256:hash('8'),current_eslint_after_sha256:hash('9')})
  const third=()=>({...second(),schema:'reviewed-c67-renewed-isolated-admission-v3',previous_fresh_epoch_sha256:'0207d7e8fd87d71657a7af03b038570d8544dbec2c4aabfd5a21bdd5073329ec',source_sha:'cb3d0dad6c604211f2b82bad1b6e905acf96a42e',source_tree_sha256:'bb827b0356b529df9738f8f6cada5a067247ef23913c8ff98c7e93295f233b6d',current_cache_sha256:'241da4ffa7cc3aac1a14345b96a68223675afc85abc3658a316d87e222dafd36',observed_start_at:'2026-12-30T14:40:00Z',observed_end_at:'2026-12-30T14:42:00Z',reviewed_at:'2026-12-30T14:43:00Z',expires_at:'2026-12-30T15:43:00Z',observation_sha256:hash('0'),independent_review_sha256:hash('1'),current_eslint_before_sha256:hash('d'),current_eslint_after_sha256:hash('f')})
  const fourth=()=>({...third(),schema:'reviewed-c67-renewed-isolated-admission-v4',previous_fresh_epoch_sha256:'b355894ba36776e6c5ca9641051ce139f7d4958ee5e3c56cd39b2261784bce82',source_sha:'12654a28299101098c28bf290212dfd0fad0ff6a',source_tree_sha256:'717ee1e691d00abec2d5c62b67dd088249daaa70a171b40b8bd1731a184a6ac8',current_cache_sha256:'7cf310b50e66f58cf1889ed2352a55719a0933c9a00037cdbd366278634eafb7',observed_start_at:'2026-12-30T14:50:00Z',observed_end_at:'2026-12-30T14:52:00Z',reviewed_at:'2026-12-30T14:53:00Z',expires_at:'2026-12-30T15:53:00Z',observation_sha256:'ab'.repeat(32),independent_review_sha256:'ac'.repeat(32),current_eslint_before_sha256:'ba'.repeat(32),current_eslint_after_sha256:'bc'.repeat(32)})
  const fifth=()=>({...fourth(),schema:'reviewed-c67-renewed-isolated-admission-v5',previous_fresh_epoch_sha256:'947dcaf2cce7242a7640870852ff49e7bc5ed71f649a17a4a8de660130e21851',source_sha:'34d55659627e297f350c546f3e1c8221d4456e6c',source_tree_sha256:'df7b0e805b3150342d368440e22b15f13c3e26e80ef3b95fdf00c4c2f792c762',current_cache_sha256:'3c105b2f4d37eac70e1c9c29f65afc169e45edb5cd5bf7937f2eec879e550a53',observation_mode:'after_expiry_gap',observed_start_at:'2026-12-30T15:54:00Z',observed_end_at:'2026-12-30T15:56:00Z',reviewed_at:'2026-12-30T15:57:00Z',expires_at:'2026-12-30T16:57:00Z',observation_sha256:'cd'.repeat(32),independent_review_sha256:'ce'.repeat(32),current_eslint_before_sha256:'da'.repeat(32),current_eslint_after_sha256:'dc'.repeat(32)})
  const sixth=()=>({...fifth(),schema:'reviewed-c67-renewed-isolated-admission-v6',previous_fresh_epoch_sha256:'8a625a4be793a221366f7d74194992e1c64e589f4dee39f0693f7d2332eb1d36',source_sha:'ab021cbcab9f7bc87665f919932457de2326abbe',source_tree_sha256:'c5bc4fc8f4ec1cc5bf4bf137c424862edbe4e5be787f560130af99811eac80ba',current_cache_sha256:'fe875a037c914ec150b259e0871032bf6cc7f66426dd73ddefcc26bef1478020',observation_mode:'after_expiry_gap',observed_start_at:'2026-12-30T16:58:00Z',observed_end_at:'2026-12-30T16:59:00Z',reviewed_at:'2026-12-30T17:00:00Z',expires_at:'2026-12-30T18:00:00Z',observation_sha256:'e1'.repeat(32),independent_review_sha256:'e2'.repeat(32),current_eslint_before_sha256:'e3'.repeat(32),current_eslint_after_sha256:'e4'.repeat(32)})
  const now=Date.parse('2026-12-30T17:01:00Z')
  it('requires a new independent sixth observation after fifth expiry',()=>{
    const check=(v=sixth(),at=now)=>recovery.validateSixthRenewedFreshEpoch(v,fifth(),fourth(),third(),second(),current(),previous(),prior,owner,ownerDigest,at)
    expect(()=>check()).not.toThrow()
    for(const overrides of [{observation_mode:'renewed_while_current'},{observed_start_at:fifth().expires_at},{observation_sha256:fifth().observation_sha256},{observation_sha256:previous().observation_sha256},{current_eslint_before_sha256:fifth().current_eslint_after_sha256},{source_sha:fifth().source_sha},{expires_at:'2026-12-30T18:00:01Z'},{no_continuity_claim:false}])expect(()=>check({...sixth(),...overrides})).toThrow()
    expect(()=>check(sixth(),Date.parse('2026-12-30T18:00:01Z'))).toThrow()
  })
  it('pins exactly the partition inputs and four binding paths',()=>{
    const q='/Users/juliasavran/PhpstormProjects/.s49-fe-c68-ua-frozen.hVOqGg5P/worktree',w='/Users/juliasavran/PhpstormProjects/.s49-fe-c68-ua-frozen.hVOqGg5P/worktrees/dot-release-c67-ua'
    const scope=["__tests__/scripts/mandatory-related-gate.test.ts", "__tests__/scripts/reviewedNumericC67UaRecovery.test.ts", "__tests__/utils/mapImageGenerator.test.ts", "config/granular-numeric-policy.json", "config/reviewed-numeric-dependency-transition.json", "docs/WORKFLOW_OPERATIONS.md", "scripts/lib/reviewedNumericC67UaRecovery.js", "scripts/related-jest-tests.js", "scripts/run-pre-push-guards.js"]
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,sixth().source_tree_sha256,recovery.SKIPPED,scope,true,true,true,true,true,true,true)).not.toThrow()
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,fifth().source_tree_sha256,recovery.SKIPPED,scope,true,true,true,true,true,true,true)).toThrow()
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,sixth().source_tree_sha256,recovery.SKIPPED,scope.filter(p=>p!=='scripts/related-jest-tests.js'),true,true,true,true,true,true,true)).toThrow()
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,sixth().source_tree_sha256,recovery.SKIPPED,[...scope,'jest.config.js'],true,true,true,true,true,true,true)).toThrow()
  })
})

describe('seventh independent renewed admission chronology',()=>{
  const owner={new_owner_token:'a'.repeat(40)},ownerDigest=hash('a')
  const prior={owner_sha256:ownerDigest,owner_token:owner.new_owner_token,expires_at:'2026-12-30T12:43:50.261594Z'}
  const previous=()=>({schema:'reviewed-c67-fresh-isolated-admission-v1',task:5539,prior_expired_receipt_sha256:'85dbfcf744dd4cf61e913e69b7e144093410664ac8ade7e674ad01991a6822bb',source_sha:'b3eb350ca034072fbc679f24bf5c9d1bd4f331fe',source_tree_sha256:'75e8b1f37f20f2a09204a05773288c7bb4f312443621fca9a8c2a23454305810',owner_sha256:ownerDigest,observed_start_at:'2026-12-30T13:40:00Z',observed_end_at:'2026-12-30T13:45:00Z',reviewed_at:'2026-12-30T13:46:00Z',expires_at:'2026-12-30T14:46:00Z',registry_before_sha256:hash('b'),registry_after_sha256:hash('e'),registry_backend_sha:'3a4ffda96a7688fff7e0e24befd0112a6ecdfd5c',registry_helper_sha256:'56e70c7e224e885591943b22088ddb2ffefef564830c56a11f10ff71dee3470d',backend_tracking_receipt_sha256:hash('a'),generated_cache_sha256:'dc9c19f81ef5ce34ec538dc3fcb9c59a0d603b31b79232a6a4eefa7c15daa6eb',observation_sha256:hash('c'),independent_review_sha256:hash('d'),no_continuity_claim:true})
  const current=()=>({...previous(),schema:'reviewed-c67-renewed-isolated-admission-v1',previous_fresh_epoch_sha256:'83fe882f51f536ad62fdd2431fc4c9b157e18deb37d8a0a17d5fad6de7d4f9f2',observation_mode:'renewed_while_current',source_sha:'64afdd0ea2ca875b9f6492adaab4f610516146e5',source_tree_sha256:'2ac1495429a15e42f807848d53f42d8604ab1d4c300805c60bb006497ed0eec0',observed_start_at:'2026-12-30T14:10:00Z',observed_end_at:'2026-12-30T14:12:00Z',reviewed_at:'2026-12-30T14:13:00Z',expires_at:'2026-12-30T15:13:00Z',observation_sha256:hash('2'),independent_review_sha256:hash('3'),current_cache_sha256:'61938ae8c5e36d4c3836ea22254780b4849302d6d0526719a28d19cdd87fe76f',current_eslint_before_sha256:hash('4'),current_eslint_after_sha256:hash('5')})
  const second=()=>({...current(),schema:'reviewed-c67-renewed-isolated-admission-v2',previous_fresh_epoch_sha256:'2c848c37c0848aee4506bcf414b324a4f9ad339d348c57a9517542a165dacce9',source_sha:'ea3845f0f7c5483a2e77a76f2dd519b8dcf25ea3',source_tree_sha256:'761145805e568696ebdfada597e241593594ca3479ef23b2e503867488fbfdfb',current_cache_sha256:'8fe1de968399ee3bac0981c72022c7fd018363cffd709f57725bf730090f23ed',observed_start_at:'2026-12-30T14:30:00Z',observed_end_at:'2026-12-30T14:32:00Z',reviewed_at:'2026-12-30T14:33:00Z',expires_at:'2026-12-30T15:33:00Z',observation_sha256:hash('6'),independent_review_sha256:hash('7'),current_eslint_before_sha256:hash('8'),current_eslint_after_sha256:hash('9')})
  const third=()=>({...second(),schema:'reviewed-c67-renewed-isolated-admission-v3',previous_fresh_epoch_sha256:'0207d7e8fd87d71657a7af03b038570d8544dbec2c4aabfd5a21bdd5073329ec',source_sha:'cb3d0dad6c604211f2b82bad1b6e905acf96a42e',source_tree_sha256:'bb827b0356b529df9738f8f6cada5a067247ef23913c8ff98c7e93295f233b6d',current_cache_sha256:'241da4ffa7cc3aac1a14345b96a68223675afc85abc3658a316d87e222dafd36',observed_start_at:'2026-12-30T14:40:00Z',observed_end_at:'2026-12-30T14:42:00Z',reviewed_at:'2026-12-30T14:43:00Z',expires_at:'2026-12-30T15:43:00Z',observation_sha256:hash('0'),independent_review_sha256:hash('1'),current_eslint_before_sha256:hash('d'),current_eslint_after_sha256:hash('f')})
  const fourth=()=>({...third(),schema:'reviewed-c67-renewed-isolated-admission-v4',previous_fresh_epoch_sha256:'b355894ba36776e6c5ca9641051ce139f7d4958ee5e3c56cd39b2261784bce82',source_sha:'12654a28299101098c28bf290212dfd0fad0ff6a',source_tree_sha256:'717ee1e691d00abec2d5c62b67dd088249daaa70a171b40b8bd1731a184a6ac8',current_cache_sha256:'7cf310b50e66f58cf1889ed2352a55719a0933c9a00037cdbd366278634eafb7',observed_start_at:'2026-12-30T14:50:00Z',observed_end_at:'2026-12-30T14:52:00Z',reviewed_at:'2026-12-30T14:53:00Z',expires_at:'2026-12-30T15:53:00Z',observation_sha256:'ab'.repeat(32),independent_review_sha256:'ac'.repeat(32),current_eslint_before_sha256:'ba'.repeat(32),current_eslint_after_sha256:'bc'.repeat(32)})
  const fifth=()=>({...fourth(),schema:'reviewed-c67-renewed-isolated-admission-v5',previous_fresh_epoch_sha256:'947dcaf2cce7242a7640870852ff49e7bc5ed71f649a17a4a8de660130e21851',source_sha:'34d55659627e297f350c546f3e1c8221d4456e6c',source_tree_sha256:'df7b0e805b3150342d368440e22b15f13c3e26e80ef3b95fdf00c4c2f792c762',current_cache_sha256:'3c105b2f4d37eac70e1c9c29f65afc169e45edb5cd5bf7937f2eec879e550a53',observation_mode:'after_expiry_gap',observed_start_at:'2026-12-30T15:54:00Z',observed_end_at:'2026-12-30T15:56:00Z',reviewed_at:'2026-12-30T15:57:00Z',expires_at:'2026-12-30T16:57:00Z',observation_sha256:'cd'.repeat(32),independent_review_sha256:'ce'.repeat(32),current_eslint_before_sha256:'da'.repeat(32),current_eslint_after_sha256:'dc'.repeat(32)})
  const sixth=()=>({...fifth(),schema:'reviewed-c67-renewed-isolated-admission-v6',previous_fresh_epoch_sha256:'8a625a4be793a221366f7d74194992e1c64e589f4dee39f0693f7d2332eb1d36',source_sha:'ab021cbcab9f7bc87665f919932457de2326abbe',source_tree_sha256:'c5bc4fc8f4ec1cc5bf4bf137c424862edbe4e5be787f560130af99811eac80ba',current_cache_sha256:'fe875a037c914ec150b259e0871032bf6cc7f66426dd73ddefcc26bef1478020',observation_mode:'after_expiry_gap',observed_start_at:'2026-12-30T16:58:00Z',observed_end_at:'2026-12-30T16:59:00Z',reviewed_at:'2026-12-30T17:00:00Z',expires_at:'2026-12-30T18:00:00Z',observation_sha256:'e1'.repeat(32),independent_review_sha256:'e2'.repeat(32),current_eslint_before_sha256:'e3'.repeat(32),current_eslint_after_sha256:'e4'.repeat(32)})
  const seventh=()=>({...sixth(),schema:'reviewed-c67-renewed-isolated-admission-v7',previous_fresh_epoch_sha256:'630ac9de082ea5f922e494570259f2df562577c2e309b3ec3f5116af6bb43683',source_sha:'f6b58568d037d39c6a270e58e091fca26107a3b6',source_tree_sha256:'53459524f409aea89b99edecc4c0b988ba0e80ee9381172c9e1f9cff499dde2b',current_cache_sha256:'5d811bd47f85503f83d00032f008bb1a41b23f160f766189c55b3ed69c937c79',observation_mode:'after_expiry_gap',observed_start_at:'2026-12-30T18:01:00Z',observed_end_at:'2026-12-30T18:02:00Z',reviewed_at:'2026-12-30T18:03:00Z',expires_at:'2026-12-30T19:03:00Z',observation_sha256:'f1'.repeat(32),independent_review_sha256:'f2'.repeat(32),current_eslint_before_sha256:'f3'.repeat(32),current_eslint_after_sha256:'f4'.repeat(32)})
  const now=Date.parse('2026-12-30T18:04:00Z')
  it('requires a new independent seventh observation after sixth expiry',()=>{
    const check=(v=seventh(),at=now)=>recovery.validateSeventhRenewedFreshEpoch(v,sixth(),fifth(),fourth(),third(),second(),current(),previous(),prior,owner,ownerDigest,at)
    expect(()=>check()).not.toThrow()
    for(const overrides of [{observation_mode:'renewed_while_current'},{observed_start_at:sixth().expires_at},{observation_sha256:sixth().observation_sha256},{observation_sha256:previous().observation_sha256},{current_eslint_before_sha256:sixth().current_eslint_after_sha256},{source_sha:sixth().source_sha},{expires_at:'2026-12-30T19:03:01Z'},{no_continuity_claim:false}])expect(()=>check({...seventh(),...overrides})).toThrow()
    expect(()=>check(seventh(),Date.parse('2026-12-30T19:03:01Z'))).toThrow()
  })
  it('pins only the four refreshed binding paths after V27',()=>{
    const q='/Users/juliasavran/PhpstormProjects/.s49-fe-c68-ua-frozen.hVOqGg5P/worktree',w='/Users/juliasavran/PhpstormProjects/.s49-fe-c68-ua-frozen.hVOqGg5P/worktrees/dot-release-c67-ua'
    const scope=['__tests__/scripts/reviewedNumericC67UaRecovery.test.ts','config/granular-numeric-policy.json','config/reviewed-numeric-dependency-transition.json','scripts/lib/reviewedNumericC67UaRecovery.js']
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,seventh().source_tree_sha256,recovery.SKIPPED,scope,true,true,true,true,true,true,true,true)).not.toThrow()
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,sixth().source_tree_sha256,recovery.SKIPPED,scope,true,true,true,true,true,true,true,true)).toThrow()
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,seventh().source_tree_sha256,recovery.SKIPPED,scope.slice(1),true,true,true,true,true,true,true,true)).toThrow()
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,seventh().source_tree_sha256,recovery.SKIPPED,[...scope,'scripts/related-jest-tests.js'],true,true,true,true,true,true,true,true)).toThrow()
  })
})

describe('eighth independent renewed admission chronology',()=>{
  const owner={new_owner_token:'a'.repeat(40)},ownerDigest=hash('a')
  const prior={owner_sha256:ownerDigest,owner_token:owner.new_owner_token,expires_at:'2026-12-30T12:43:50.261594Z'}
  const previous=()=>({schema:'reviewed-c67-fresh-isolated-admission-v1',task:5539,prior_expired_receipt_sha256:'85dbfcf744dd4cf61e913e69b7e144093410664ac8ade7e674ad01991a6822bb',source_sha:'b3eb350ca034072fbc679f24bf5c9d1bd4f331fe',source_tree_sha256:'75e8b1f37f20f2a09204a05773288c7bb4f312443621fca9a8c2a23454305810',owner_sha256:ownerDigest,observed_start_at:'2026-12-30T13:40:00Z',observed_end_at:'2026-12-30T13:45:00Z',reviewed_at:'2026-12-30T13:46:00Z',expires_at:'2026-12-30T14:46:00Z',registry_before_sha256:hash('b'),registry_after_sha256:hash('e'),registry_backend_sha:'3a4ffda96a7688fff7e0e24befd0112a6ecdfd5c',registry_helper_sha256:'56e70c7e224e885591943b22088ddb2ffefef564830c56a11f10ff71dee3470d',backend_tracking_receipt_sha256:hash('a'),generated_cache_sha256:'dc9c19f81ef5ce34ec538dc3fcb9c59a0d603b31b79232a6a4eefa7c15daa6eb',observation_sha256:hash('c'),independent_review_sha256:hash('d'),no_continuity_claim:true})
  const current=()=>({...previous(),schema:'reviewed-c67-renewed-isolated-admission-v1',previous_fresh_epoch_sha256:'83fe882f51f536ad62fdd2431fc4c9b157e18deb37d8a0a17d5fad6de7d4f9f2',observation_mode:'renewed_while_current',source_sha:'64afdd0ea2ca875b9f6492adaab4f610516146e5',source_tree_sha256:'2ac1495429a15e42f807848d53f42d8604ab1d4c300805c60bb006497ed0eec0',observed_start_at:'2026-12-30T14:10:00Z',observed_end_at:'2026-12-30T14:12:00Z',reviewed_at:'2026-12-30T14:13:00Z',expires_at:'2026-12-30T15:13:00Z',observation_sha256:hash('2'),independent_review_sha256:hash('3'),current_cache_sha256:'61938ae8c5e36d4c3836ea22254780b4849302d6d0526719a28d19cdd87fe76f',current_eslint_before_sha256:hash('4'),current_eslint_after_sha256:hash('5')})
  const second=()=>({...current(),schema:'reviewed-c67-renewed-isolated-admission-v2',previous_fresh_epoch_sha256:'2c848c37c0848aee4506bcf414b324a4f9ad339d348c57a9517542a165dacce9',source_sha:'ea3845f0f7c5483a2e77a76f2dd519b8dcf25ea3',source_tree_sha256:'761145805e568696ebdfada597e241593594ca3479ef23b2e503867488fbfdfb',current_cache_sha256:'8fe1de968399ee3bac0981c72022c7fd018363cffd709f57725bf730090f23ed',observed_start_at:'2026-12-30T14:30:00Z',observed_end_at:'2026-12-30T14:32:00Z',reviewed_at:'2026-12-30T14:33:00Z',expires_at:'2026-12-30T15:33:00Z',observation_sha256:hash('6'),independent_review_sha256:hash('7'),current_eslint_before_sha256:hash('8'),current_eslint_after_sha256:hash('9')})
  const third=()=>({...second(),schema:'reviewed-c67-renewed-isolated-admission-v3',previous_fresh_epoch_sha256:'0207d7e8fd87d71657a7af03b038570d8544dbec2c4aabfd5a21bdd5073329ec',source_sha:'cb3d0dad6c604211f2b82bad1b6e905acf96a42e',source_tree_sha256:'bb827b0356b529df9738f8f6cada5a067247ef23913c8ff98c7e93295f233b6d',current_cache_sha256:'241da4ffa7cc3aac1a14345b96a68223675afc85abc3658a316d87e222dafd36',observed_start_at:'2026-12-30T14:40:00Z',observed_end_at:'2026-12-30T14:42:00Z',reviewed_at:'2026-12-30T14:43:00Z',expires_at:'2026-12-30T15:43:00Z',observation_sha256:hash('0'),independent_review_sha256:hash('1'),current_eslint_before_sha256:hash('d'),current_eslint_after_sha256:hash('f')})
  const fourth=()=>({...third(),schema:'reviewed-c67-renewed-isolated-admission-v4',previous_fresh_epoch_sha256:'b355894ba36776e6c5ca9641051ce139f7d4958ee5e3c56cd39b2261784bce82',source_sha:'12654a28299101098c28bf290212dfd0fad0ff6a',source_tree_sha256:'717ee1e691d00abec2d5c62b67dd088249daaa70a171b40b8bd1731a184a6ac8',current_cache_sha256:'7cf310b50e66f58cf1889ed2352a55719a0933c9a00037cdbd366278634eafb7',observed_start_at:'2026-12-30T14:50:00Z',observed_end_at:'2026-12-30T14:52:00Z',reviewed_at:'2026-12-30T14:53:00Z',expires_at:'2026-12-30T15:53:00Z',observation_sha256:'ab'.repeat(32),independent_review_sha256:'ac'.repeat(32),current_eslint_before_sha256:'ba'.repeat(32),current_eslint_after_sha256:'bc'.repeat(32)})
  const fifth=()=>({...fourth(),schema:'reviewed-c67-renewed-isolated-admission-v5',previous_fresh_epoch_sha256:'947dcaf2cce7242a7640870852ff49e7bc5ed71f649a17a4a8de660130e21851',source_sha:'34d55659627e297f350c546f3e1c8221d4456e6c',source_tree_sha256:'df7b0e805b3150342d368440e22b15f13c3e26e80ef3b95fdf00c4c2f792c762',current_cache_sha256:'3c105b2f4d37eac70e1c9c29f65afc169e45edb5cd5bf7937f2eec879e550a53',observation_mode:'after_expiry_gap',observed_start_at:'2026-12-30T15:54:00Z',observed_end_at:'2026-12-30T15:56:00Z',reviewed_at:'2026-12-30T15:57:00Z',expires_at:'2026-12-30T16:57:00Z',observation_sha256:'cd'.repeat(32),independent_review_sha256:'ce'.repeat(32),current_eslint_before_sha256:'da'.repeat(32),current_eslint_after_sha256:'dc'.repeat(32)})
  const sixth=()=>({...fifth(),schema:'reviewed-c67-renewed-isolated-admission-v6',previous_fresh_epoch_sha256:'8a625a4be793a221366f7d74194992e1c64e589f4dee39f0693f7d2332eb1d36',source_sha:'ab021cbcab9f7bc87665f919932457de2326abbe',source_tree_sha256:'c5bc4fc8f4ec1cc5bf4bf137c424862edbe4e5be787f560130af99811eac80ba',current_cache_sha256:'fe875a037c914ec150b259e0871032bf6cc7f66426dd73ddefcc26bef1478020',observation_mode:'after_expiry_gap',observed_start_at:'2026-12-30T16:58:00Z',observed_end_at:'2026-12-30T16:59:00Z',reviewed_at:'2026-12-30T17:00:00Z',expires_at:'2026-12-30T18:00:00Z',observation_sha256:'e1'.repeat(32),independent_review_sha256:'e2'.repeat(32),current_eslint_before_sha256:'e3'.repeat(32),current_eslint_after_sha256:'e4'.repeat(32)})
  const seventh=()=>({...sixth(),schema:'reviewed-c67-renewed-isolated-admission-v7',previous_fresh_epoch_sha256:'630ac9de082ea5f922e494570259f2df562577c2e309b3ec3f5116af6bb43683',source_sha:'f6b58568d037d39c6a270e58e091fca26107a3b6',source_tree_sha256:'53459524f409aea89b99edecc4c0b988ba0e80ee9381172c9e1f9cff499dde2b',current_cache_sha256:'5d811bd47f85503f83d00032f008bb1a41b23f160f766189c55b3ed69c937c79',observation_mode:'after_expiry_gap',observed_start_at:'2026-12-30T18:01:00Z',observed_end_at:'2026-12-30T18:02:00Z',reviewed_at:'2026-12-30T18:03:00Z',expires_at:'2026-12-30T19:03:00Z',observation_sha256:'f1'.repeat(32),independent_review_sha256:'f2'.repeat(32),current_eslint_before_sha256:'f3'.repeat(32),current_eslint_after_sha256:'f4'.repeat(32)})
  const eighth=()=>({...seventh(),schema:'reviewed-c67-renewed-isolated-admission-v8',previous_fresh_epoch_sha256:'6986be4ec819b211804c189ba6c54b27942b0c012d4363ba77fa961c2293dad4',source_sha:'a746abfaf7176321fcaf8b3bcba659a8d5c0964a',source_tree_sha256:'3ba0deaa48985f90f0f57addfb87b254eba803ac005742c8c4dcc3f6e51822e0',current_cache_sha256:'2a20420c51573c70ccdaffdd8e230f7e95a5da12a2861be06b3b52ae193a3b67',observation_mode:'after_expiry_gap',observed_start_at:'2026-12-30T19:04:00Z',observed_end_at:'2026-12-30T19:05:00Z',reviewed_at:'2026-12-30T19:06:00Z',expires_at:'2026-12-30T21:06:00Z',observation_sha256:'41'.repeat(32),independent_review_sha256:'42'.repeat(32),current_eslint_before_sha256:'43'.repeat(32),current_eslint_after_sha256:'45'.repeat(32)})
  const now=Date.parse('2026-12-30T19:07:00Z')
  it('requires a new independent eighth observation after seventh expiry; one shot maximum120m only for this candidate',()=>{
    const check=(v=eighth(),at=now)=>recovery.validateEighthRenewedFreshEpoch(v,seventh(),sixth(),fifth(),fourth(),third(),second(),current(),previous(),prior,owner,ownerDigest,at)
    expect(()=>check()).not.toThrow()
    expect(()=>check(eighth(),Date.parse('2026-12-30T20:45:00Z'))).not.toThrow()
    for(const overrides of [{observation_mode:'renewed_while_current'},{observed_start_at:seventh().expires_at},{observation_sha256:seventh().observation_sha256},{observation_sha256:previous().observation_sha256},{current_eslint_before_sha256:seventh().current_eslint_after_sha256},{source_sha:seventh().source_sha},{expires_at:'2026-12-30T21:06:01Z'},{no_continuity_claim:false}])expect(()=>check({...eighth(),...overrides})).toThrow()
    expect(()=>check(eighth(),Date.parse('2026-12-30T21:06:01Z'))).toThrow()
    expect(()=>recovery.validateSeventhRenewedFreshEpoch({...seventh(),expires_at:'2026-12-30T20:03:00Z'},sixth(),fifth(),fourth(),third(),second(),current(),previous(),prior,owner,ownerDigest,Date.parse('2026-12-30T18:04:00Z'))).toThrow()
  })
  it('pins only the four refreshed binding paths after V28',()=>{
    const q='/Users/juliasavran/PhpstormProjects/.s49-fe-c68-ua-frozen.hVOqGg5P/worktree',w='/Users/juliasavran/PhpstormProjects/.s49-fe-c68-ua-frozen.hVOqGg5P/worktrees/dot-release-c67-ua'
    const scope=['__tests__/scripts/reviewedNumericC67UaRecovery.test.ts','config/granular-numeric-policy.json','config/reviewed-numeric-dependency-transition.json','scripts/lib/reviewedNumericC67UaRecovery.js']
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,eighth().source_tree_sha256,recovery.SKIPPED,scope,true,true,true,true,true,true,true,true,true)).not.toThrow()
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,seventh().source_tree_sha256,recovery.SKIPPED,scope,true,true,true,true,true,true,true,true,true)).toThrow()
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,eighth().source_tree_sha256,recovery.SKIPPED,scope.slice(1),true,true,true,true,true,true,true,true,true)).toThrow()
    expect(()=>recovery.validateFreshCandidateScope(w,q,w,recovery.SKIPPED,eighth().source_tree_sha256,recovery.SKIPPED,[...scope,'scripts/related-jest-tests.js'],true,true,true,true,true,true,true,true,true)).toThrow()
  })
})

describe('exact generated Android inventory shape',()=>{
  const required=['app/build.gradle','app/src/main/AndroidManifest.xml','settings.gradle','gradle.properties','app/src/main/res/values/styles.xml']
  const rows=[...required,...Array.from({length:95},(_,i)=>'generated/file-'+i)].map(p=>[p,'f',0o644,'aa'.repeat(32)])
  it('rejects unknown paths, traversal, credentials, duplicate paths and malformed digests',()=>{
    expect(recovery.validateGeneratedAndroidInventory(rows)).toHaveLength(100)
    for(const row of [['../escape','f',0o644,'aa'.repeat(32)],['/absolute','f',0o644,'aa'.repeat(32)],['app/google-services.json','f',0o644,'aa'.repeat(32)],['app/release.keystore','f',0o644,'aa'.repeat(32)],['settings.gradle','f',0o644,'aa'.repeat(32)],['generated/other','f',0o644,'bad']])expect(()=>recovery.validateGeneratedAndroidInventory([...rows.slice(0,-1),row])).toThrow()
    expect(()=>recovery.validateGeneratedAndroidInventory(rows.slice(1))).toThrow()
  })
})
