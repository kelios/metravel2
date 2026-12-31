'use strict'
// Single direct-C67 dependency remediation. Source TEMPLATE: production entry
// points refuse until independent review binds real registry/install evidence.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { execFileSync } = require('node:child_process')
const { execFileSyncWithStdin } = require('./runSyncWithStdin')
const policy = require('./granularNumericReleasePolicy')
const FILE = 'config/reviewed-numeric-dependency-transition.json'
const SCHEMA = 'reviewed-numeric-dependency-transition-c67-ua-v1'
const REVIEW_SHA256 = '52692114a7cb1257933e718cbbe8ebee4c48597226c4a0ade1458c410fd79ce6'
const ACCEPTED_SHA = '04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1'
const ACCEPTED = ACCEPTED_SHA
const SKIPPED_SHA = '5e7fcb263c461075d479f4512ea3ac73ec6cae9e'
const SKIPPED = SKIPPED_SHA
const C57_SHA = 'b82ffc6930d9706275366d3cdef991fbd014f0d9'
const C57 = C57_SHA
const C57_PREDECESSOR_SHA = '56a2f5ae1ac4d117a10b2e10a4e89bd0c1a36983'
const REF = '7d044735034360eacc0f9839a2f58354155c8b55ac14caaa006500042deb9373'
const PACKAGE = '9ef270b44004e815225ea141b49b5a2b59cd42b8b38b1c8866eb4b00839c509a'
const OLD_LOCK = '5cdc9e2459ee4f064a5b187dbc0241fbe1269e50fb5770656f3c03f58775e03d'
const NEW_LOCK = 'c6d218cbb3a17651874c2e243e97a562456b3748a65b8d0f3aed66d8ab7b024d'
// Exact V8 continuation. No placeholder is admissible before independently
// reviewed actual frozen install, raw inventory, toolchain and growth evidence.
const TAR_FINAL_LOCK='2a9a5e0e9dc95d7e8524c99546f36aa961f4f5adbc6cd22e21ff14e7f7d8aa66'
const TAR_FINAL_INTEGRITY='f4dd211cf4236dfb9f8953a051a50862425049d2c48ab7905459ec72037d03ba'
const TAR_FINAL_CONTEXT='a11c9b34ca1edb63dffcea06bb35d88258dde4b4dea11df849430e73cb637303'
const SEAM_SCRIPT='scripts/fix-lightningcss.js'
const SEAM_SCRIPT_OLD='75d40622117e175b4e2e6aba58e4ed3e8a3b021a6e753ac9256c0db86435e32e'
const SEAM_SCRIPT_NEW='2f6aa67728b65677f2fc36af39937c0609aa284312d5088a096abd55c4d5a47a'
const TAR_FINAL_REPORT='3fd7dc285b8d195fe3cadf9fa373f9d3bcf065af45073a4a1a0e22a2f5fab17c'
const TAR_FINAL_GROWTH='cd0ba27c570823aafafea7f5365a0403c8e5aa43e35106b0278dd7c4e9386e3e'
const TAR_FINAL_INVENTORY='38a3069812818355277ce7f0fa63777ac916604646566904e0f0b25eaf725e26'
const TAR_FINAL_TARGETS='38ca49a229fb85e6cdb9ef4f5ce2190e34df579dd87e4eba4c5a89509b62c7e3'
const TAR_FINAL_CACHE='4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945'
const TAR_RETAINED_ROOT='/Users/juliasavran/PhpstormProjects/.s49-fe-c68-ua-frozen.hVOqGg5P/retained-ua-only-node_modules-140420857'
const TAR_FINAL_INODE=141681487
const TAR_RECEIPT='b5778cb8b74f69cae88ebaed4b2bf77d85dd6f7e2298dbece9804c7bbb50bc73'
const TAR_OWNER_REFRESH='8f62829238c3235213215a233a50e5fea3929ff40cc99e6f654c9f7a7ab0a68f'
// The raw installation observation remains bound to its historical genuine
// continuity receipt. A separately attested current observation of the exact
// same ordinary owner token must be fresh at runtime; no timestamp extension.
const TAR_PRIOR_RUNTIME_OWNER_REFRESH='46453da7488383c2206d7aa4b4513d2ea0867aef684fe7fa49ba790c39ddaca6'
const TAR_PREVIOUS_RUNTIME_OWNER_REFRESH='ed53b17fcffe1dc1364608449fae66cfe0072464ed4b3abfca98a967eee54649'
const TAR_LAST_RUNTIME_OWNER_REFRESH='86757cd627eb6f1a57c4dee05aeba7cd814d4476fb76888d2e63277478504508'
const TAR_RUNTIME_OWNER_REFRESH='85dbfcf744dd4cf61e913e69b7e144093410664ac8ade7e674ad01991a6822bb'
const TAR_PACKAGE_URL='https://registry.npmjs.org/tar/-/tar-8.2.2.tgz#a1a226d95508c0e7ffa03647639ce99b29280abc'
const TAR_PACKAGE_INTEGRITY='sha512-SD0n5qq4mQyn/g6I2TpxzUPzMiCquZOH2E6dRmJ/E9PfV6XFz9Al2lKnGjFIBEVG69k8xnkBCmw+RmD1y7M90w=='
const finalLock=r=>isTarTransition(r)?TAR_FINAL_LOCK:NEW_LOCK
const OLD_GROWTH = 'bd746f8305fb10e1f8961a9ca77c0753e6d00811450df854f05861279d5c136b'
const BUDGET = '9dab0ba5e247d8bad816000ce64c7d4ba1ba877155d1ce9668865da743e2c027'
const AUDIT = '2401431214673942b110b678acd636ce3cea50f6b85937bbea9e9cc600ff3bdd'
const OLD_CONTEXT = '6c03aa12edbe037768d46af9bd1b021c2b6c356c3499738b0853577348234ae8'
const OLD_REPORT = 'f96326beb0025bbc3e504bdcd8188b98b896e9241e42e224fd1f59e055baa8cb'
const OLD_INTEGRITY = 'b25a6de48429c79af90cec1bd6b5f5c088b4ad4b09807ca8034fa2d2dae0a572'
const C65_POLICY = '23c639fa0ebf38b1156f70cb105e4a0435b65351f9eaba1a3abc8edb008aa3de'
const C65_REFERENCE = 'da67d3d5f54af1d0248e0002bc6c8bc68d39a2181485a4d5c322241a413b9d51'
const C67_POLICY = '876babfddb29624762199f1fd735208f40bf392d66bb64b2d81d7b2f7aed7123'
const C67_TREE = '0c9614053ee9a1e2cbc8979be85a5b06d42596bff96f22a4f66564d399adfbc9'
const MARKER = '771d0795b1e1c7ecc9754fbac3c011971e37d1181a9fd5c57a1e2dd6bd089f41'
const RECEIPT = 'eb10ce41386a1af394b0ad6925b8925a7430b9a7b90391fbf9968542b21eb041'
const PUBLICATION = '309b6f35874a7bb6ff543a3b50cf34f7'
const BRIDGE = '../web-ssr/current/client'
const HELPER = '56e70c7e224e885591943b22088ddb2ffefef564830c56a11f10ff71dee3470d'
const CI_RUN = 52649998619
const CI_AUDIT_JOB = 162932661976
const REGISTRY = '0f20fe7d9d4127edb5a89b18fc4b025f42720d9fd2287ccb69511172fc6af0ec'
const REGISTRY_TIME = '2026-12-30T01:03:22.932649+00:00'
const REGISTRY_BACKEND_SHA = '7763a99d5d64e495290a62fe8e0135472e6f943d'
const REGISTRY_BACKEND = REGISTRY_BACKEND_SHA
const CI_RESULT = '4afa409b162833d1f3c6c38d177fb28555f281c8b767e62e082273864be31afd'
const CI_EXCERPT = '13c76a1b0aa6639c18d9473d4d66af918adb7e6f88a94c3c74054fd9cafb8f10'
const TASK = 5539
const NEW_CONTEXT = 'f9fce33880864ae20ef1796c10208c50a496cf43ddbe6279c3426159979c7d6f'
const NEW_REPORT = 'cf78e42d2551024cc5fcf7d94af96ed654e107574a2cb508fc31e31156197dff'
const NEW_GROWTH = '072290d62e3df46e67a4ea95e6690a2f591820723bcd85bb3d95800f3086b36a'
const ACTUAL_MANIFEST_LOCK = 'e1ecb6b3ebc2c38a67b3c9438a5a72b0c42858facf1ececf7c8fb4db30e4c437'
const ACTUAL_INVENTORY = '650470ff5de433c97794a19ec53f59deff59a2fef23604dc70c9bf3ca74aa308'
const ACTUAL_CONTINUATION = '6759b28572c613c783822886a9fd7a4a0ab524bcc9cfc622b998c4c3a9f6d98a'
const VERSIONS = {node:'22.24.0',expo:'58.0.21',metro:'0.87.1',zlib:'1.4-02826db',brotli:'1.1.0'}
const VARIANTS = ['assistant-off','assistant-on']
const V3B_RED = '4048e07d621cb78e4bafb08d585b8ac89b41a471d2334d5b6353c58dc1b4d0a4'
const V3B_PRIMARY_INVENTORY = '8dc2f0eaea4f0f3bc194a322a7d43d5e6b0220b80a24be49e1a15e9bb94d91e0'
const V3B_CANDIDATE_INVENTORY = '5015cee9a4c401101a4a04dd2744e7535c108e3418198fd8c6ecd9f86538bc5e'
const V3B_NEW_INTEGRITY = 'aefa5e44a7c16d5ed6bb0c8b0542f7d775837687bab958d202b170ea227f68ae'
const SEAM = {path:'@expo/metro-config/node_modules/lightningcss/node/index.js',old_sha256:'bfff3f6bd0ae6de738c6e432ff6981423372515b75dc83b9373d65bf74411e71',new_sha256:'7726736a5ee9912290c48312ecf6540eeedc567ecf60afc5f67660f5285e732d'}
const SEAM_PACKAGE = '65d48ab9113cfcc2fc447734ade2e9f59e33efb0243650c9c5c0261fd9a7372b'
const EVIDENCE = ['install_log','install_exit','audit_log','audit_exit','manifest_lock','adoption','inventory','v3b_red','inventory_diff']
const DRY = {
  'assistant-off': {archive:`${SKIPPED}-20261230T003630130Z-19302`,manifest_sha256:'14bd39a113f2169b3ccfc60a7516a7c758bf6e3725bc9fda6ff35a0d8b2b6a24',report_sha256:'1c2ab1f0ea0b8f7d67fb228d2b700a370e1563972c2e38b728748ace47ce96d9'},
  'assistant-on': {archive:`${SKIPPED}-20261230T005142714Z-93382`,manifest_sha256:'07b9458910e7a6d66196abb3a505092bd0e56cd89580bbd2910cde39ca44ae62',report_sha256:'077fc8e807891cf5f9b870f30303f7f3ecc68867d995515866d2f3e70f88fc06'},
}
const BOUNDED_RELATED_RUNNER='scripts/run-pre-push-guards.js'
const BOUNDED_RELATED_RUNNER_OLD='b331268f5509aa9f7785abfa90c0e44ef9d847e37047e64942c69630569768e0'
const BOUNDED_RELATED_RUNNER_V21='2bc2c8ea57c7b94e2429e9be6b5937aaf20a767055a14ab001bdaaa931377f4a'
const BOUNDED_RELATED_RUNNER_NEW='215e6be3d1366e2aeac74d8e2a64373846c3abe5fc77f5aba0732bb0b07a37af'
const RELATED_LOADER_CONTRACT='__tests__/scripts/related-jest-tests.test.ts'
const RELATED_LOADER_CONTRACT_OLD='9f7fce674ff9f9418a8f34b1b9c85f92db1cc352e1b0383384584415b19dc139'
const RELATED_LOADER_CONTRACT_NEW='e420040d87ef4ee7de122fd1cbffd85c6d05664e4d9795a5ea279cc383b2ed66'
const V21_SOURCE_SHA='cc91d60287660b8d811e8beb6d36aeadbe57a006'
const V23_PATHS = [BOUNDED_RELATED_RUNNER,RELATED_LOADER_CONTRACT,FILE,'yarn.lock','config/bundle-growth-policy.json','config/granular-numeric-policy.json','docs/GRANULAR_NUMERIC_RELEASE.md',
  'scripts/lib/granularNumericLineage.js','scripts/lib/granularNumericReleasePolicy.js','scripts/lib/reviewedNumericDependencyTransition.js',
  'scripts/lib/reviewedNumericDependencyTransition5519.js','scripts/lib/reviewedNumericDependencyContinuity5519.js',
  'scripts/lib/reviewedNumericC67UaRecovery.js','__tests__/scripts/reviewedNumericC67UaRecovery.test.ts',SEAM_SCRIPT,'scripts/lib/reviewedPerformanceBudgetMigration.js'].sort()
// Explicit disabled-mode migration over actual stopped V23. Historic OFF
// is a clean diagnostic dry archive only; never claim it was published or
// synthesize the intentionally stopped ON. Every source input is exact.
const DISABLED_MIGRATION_SOURCE_SHA='e2d4fbc64ed28a1ba704365c15b91e113f54ffbb'
const DISABLED_MIGRATION_TREE='9ceea1975e2355a6139d44aa1d8f372a68ab8523d3285235c5ee64f5db8debaf'
const DISABLED_MIGRATION_INPUTS=[["__tests__/scripts/bundle-budget-assistant-variants.test.ts","84d30f1699d56ee24ed313be38bf6782a1cf462e9fdd85b63a36211aa0c855fc","4389e342ee89ee72bbb676554c061d3cc4b8e0914aeddf22613e928ed20f70dd"],["__tests__/scripts/granularNumericReleasePolicy.test.ts","c7192a31683172de4d4e9fe20709717a014c37cd5082c2b4fc978cec9192e687","e9d26d9aa41766f2c4c79c6c205e1f0aa4982ed901c2d5bad3d7befed5940770"],["config/assistant-release-mode.json",null,"5b743fa69661a204a933a4940f042e8a7f4e246e3bea8210271f964168ac2b2a"],["docs/GRANULAR_NUMERIC_RELEASE.md","cada13dab64274319719c531ff5d0968073815e921ff34c8420602c5b787b834","cab18a6094ec20c4c680f95ca93ee86a96ff34966edb215e5daef99a0bd0fc09"],["scripts/guard-assistant-bundle-variants.js","52f5344b7a5f6d82f9da541fb8ca06947019befe0f5a5c1ec7716e93659898ee","4fa7a34a2b74dec12bbeb794e1ab865977d0ad0cf2599b58698c7efbdef2e121"],["scripts/lib/granularNumericLineage.js","5daebc643b80c5b3f743bcd67613001d4b2deae2edbec19e6198145bb442076f","e73922c0c115ff75981e068aba3be2d4a2da7864522fcd9d7cfb1c7e995d8977"],["scripts/lib/granularNumericReleaseEvidence.js","61b673cbc019244cc9d9a7301cc375774ceeb648b1e61490793fd4485f4c6c97","3c964a7e2f68f8c07c8883c0a2b2c3e624ab37352873213c376a9cfa93a1b7ef"],["scripts/lib/granularNumericReleasePolicy.js","2f8cb892a45f817c16ddedb9e93a3a6a2e6b92bee91490dc4917f3c8988a1c23","7c1081d3ef15c011fe0c285356b63439b86fa9ff44ae9495a68dc98deb2c3113"],["scripts/lib/productionBundleEvidence.js","7e6ae3de4fd100ce6c7bd31276671dbebd724055201edb2951a1cc9d3131abed","151d48bd68329845526b629836860ea2b7a977a041138380e01c6031909d91fd"]]
const DISABLED_SCOPE_ADDITIONS=["__tests__/scripts/bundle-budget-assistant-variants.test.ts","__tests__/scripts/granularNumericReleasePolicy.test.ts","config/assistant-release-mode.json","scripts/guard-assistant-bundle-variants.js","scripts/lib/granularNumericReleaseEvidence.js","scripts/lib/productionBundleEvidence.js"]
const DISABLED_LINT_ADDITIONS=["__tests__/scripts/bundle-budget-assistant-variants.test.ts","__tests__/scripts/granularNumericReleasePolicy.test.ts","scripts/guard-assistant-bundle-variants.js","scripts/lib/granularNumericReleaseEvidence.js","scripts/lib/productionBundleEvidence.js"]
const V25_PATHS=[...new Set([...V23_PATHS,...DISABLED_SCOPE_ADDITIONS])].sort()
const WORKER_CONFIG='jest.config.js'
const WORKER_MIGRATION_INPUTS=[["jest.config.js","4734cd5fcfa535a74f8fced416c6cd683ebe163ac2326b05d7b2fd1c9e804d09","21c896a2e71765d020b93c604e4d44a5dfb6f310039e9868b1c9787a4340c04a"],["__tests__/scripts/related-jest-tests.test.ts","e420040d87ef4ee7de122fd1cbffd85c6d05664e4d9795a5ea279cc383b2ed66","1c06d1475cff1df8dfafe10c6be83d8fa5d4b6e959cf79ea0bb1ac1f9e484a2e"],["docs/GRANULAR_NUMERIC_RELEASE.md","cab18a6094ec20c4c680f95ca93ee86a96ff34966edb215e5daef99a0bd0fc09","e14439726a068fe64578b7580ea318365fd212d9765fb59319b0004257fce0f1"]]
const V26_PATHS=[...V25_PATHS,WORKER_CONFIG].sort()
const PARTITION_MIGRATION_INPUTS=[["__tests__/scripts/mandatory-related-gate.test.ts","37e3a786de755201745646a8c5dc4819036541aecb416060675ca5e09143f70c","44e14625a583ba1ab8abcc9ae557fe93769914cdd88646b471775355f4275f40"],["__tests__/utils/mapImageGenerator.test.ts","64abc7608361cdb23b3e858c5e1d4e4557661149a3fbec25ca97bc256aad0115","d87543e84c202b7febbae258ac97d7d68c1dfee1b9ead7085412d4199ae720a5"],["docs/WORKFLOW_OPERATIONS.md","53f29ddd1f25f2e46f6cdf8c0fb5ff2608284446f6823af02b12e9f355a61bec","d888d39574df7d7ef5411f1d50c6a5dfbb6cddf0d4de904827f93a1d3eac5fc1"],["scripts/related-jest-tests.js","7f23d64f2033c0748c71b38e860319ae714a6308e1f48715d1c98e271c4c96d0","078bda0488939d3397d8fc688ab84126c707925caf6f8d31ee147283a6adc558"],["scripts/run-pre-push-guards.js","215e6be3d1366e2aeac74d8e2a64373846c3abe5fc77f5aba0732bb0b07a37af","8ed8ddc81272cccd138deb412939efbcd699597c2105288421d87ac1fa4d9e9a"]]
const PARTITION_SCOPE_ADDITIONS=PARTITION_MIGRATION_INPUTS.map(row=>row[0]).filter(p=>!V26_PATHS.includes(p))
const PARTITION_LINT_ADDITIONS=PARTITION_SCOPE_ADDITIONS.filter(p=>!p.endsWith('.md'))
const PATHS=[...V26_PATHS,...PARTITION_SCOPE_ADDITIONS].sort()
const DISABLED_OFF_ARCHIVE='e2d4fbc64ed28a1ba704365c15b91e113f54ffbb-20261230T170253007Z-97063'
const DISABLED_OFF_MANIFEST='1e28ca3c29ab72a2caead2e6b9fba91e1724afe41233751b0fa804353a6a4a29'
const DISABLED_OFF_REPORT='0d36e1085a36abd91c2ab274e828f425dd8bacc6d159934fd9bbd10f813fc4c7'
const DISABLED_OFF_LOG='eb69c2787076352b37a285fa35e500a85ee77629eff6c60e45b3b196f2e2eec6'
const LOCK_RESOLUTIONS = {'ua-parser-js@^0.7.33':'https://registry.npmjs.org/ua-parser-js/-/ua-parser-js-0.7.42.tgz#aa06d8c132b2b31ccc4a6b093f9bf7ba3603ff57',
  'ua-parser-js@^1.0.35':'https://registry.npmjs.org/ua-parser-js/-/ua-parser-js-1.0.42.tgz#ac012c8667a0f2607bc67a5a12621fcd11cabf34'}
const hash = b => createHash('sha256').update(b).digest('hex')
const hex = (v,n=64) => typeof v==='string' && v.length===n && /^[a-f0-9]+$/.test(v)
const record = v=>v && typeof v==='object' && !Array.isArray(v)
const exact = (v,k)=>record(v)&&JSON.stringify(Object.keys(v).sort())===JSON.stringify([...k].sort())
const stable = v=>Array.isArray(v)?v.map(stable):record(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v
const same = (a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b))
const need = v=>{if(!v)throw new Error('Unverified exact C67 ua-parser dependency and unpublished recovery')}
const json = b=>JSON.parse(b.toString('utf8'))
const git = (root,args)=>execFileSync('git',args,{cwd:root,stdio:['ignore','pipe','pipe'],maxBuffer:32*1024*1024})
const head = root=>git(root,['rev-parse','HEAD']).toString('utf8').trim()
const tracked = (root,rev,file)=>{const entry=git(root,['ls-tree','-z',rev,'--',file]).toString('utf8');need((file==='scripts/fix-lightningcss.js'?/^100755 blob [a-f0-9]{40}\t[^\0]+\0$/:/^100644 blob [a-f0-9]{40}\t[^\0]+\0$/).test(entry)&&entry.endsWith(`\t${file}\0`));return git(root,['show',`${rev}:${file}`])}
const identity = s=>[s.dev,s.ino,s.uid,s.gid,s.mode,s.nlink,s.size,s.mtimeMs,s.ctimeMs]
function readStable(file,max){
  const st=fs.lstatSync(file)
  need(st.isFile()&&st.size>0&&st.size<=max&&fs.realpathSync(file)===path.resolve(file))
  const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK)
  try{
    need(same(identity(st),identity(fs.fstatSync(fd))))
    const b=Buffer.alloc(st.size+1);let n=0
    while(n<b.length){const count=fs.readSync(fd,b,n,b.length-n,null);if(!count)break;n+=count}
    need(n===st.size&&same(identity(st),identity(fs.fstatSync(fd)))&&same(identity(st),identity(fs.lstatSync(file))))
    return b.subarray(0,n)
  }finally{fs.closeSync(fd)}
}
function readExact(file,digest,max=4*1024*1024){need(hex(digest));const b=readStable(file,max);need(hash(b)===digest);return b}
function isRecoverySegment(history){return history.includes(SKIPPED)}
function isActive(root){
  const row=git(root,['ls-tree','-z','HEAD','--',FILE]);if(!row.length)return false
  return json(tracked(root,'HEAD',FILE)).schema===SCHEMA
}
function verifyTransitionShape(r){
  need(exact(r,['schema','task','base_sha','reference_sha256','inputs','old_integrity_sha256','new_integrity_sha256','old_context_toolchain','new_context_toolchain','old_report_toolchain','new_report_toolchain','versions','old_growth_sha256','new_growth_sha256','evidence'])
    &&r.schema===SCHEMA&&r.task===TASK
    &&r.base_sha===ACCEPTED&&r.reference_sha256===REF&&same(r.inputs,{'yarn.lock':{old:OLD_LOCK,new:finalLock(r)},...(isTarTransition(r)?{[SEAM_SCRIPT]:{old:SEAM_SCRIPT_OLD,new:SEAM_SCRIPT_NEW}}:{})})&&same(r.versions,VERSIONS)
    &&r.old_integrity_sha256===OLD_INTEGRITY&&r.old_context_toolchain===OLD_CONTEXT&&r.old_report_toolchain===OLD_REPORT&&r.old_growth_sha256===OLD_GROWTH
    &&['new_integrity_sha256','new_context_toolchain','new_report_toolchain','new_growth_sha256'].every(k=>hex(r[k])&&r[k]!==r[k.replace('new_','old_')])
    &&(isTarTransition(r)?hex(TAR_RECEIPT)&&r.evidence.tar_transition===TAR_RECEIPT&&hex(TAR_OWNER_REFRESH)&&hex(TAR_RUNTIME_OWNER_REFRESH)&&r.evidence.owner_refresh===TAR_OWNER_REFRESH&&r.new_integrity_sha256===TAR_FINAL_INTEGRITY&&r.new_context_toolchain===TAR_FINAL_CONTEXT&&r.new_report_toolchain===TAR_FINAL_REPORT&&r.new_growth_sha256===TAR_FINAL_GROWTH:r.new_integrity_sha256===V3B_NEW_INTEGRITY&&r.new_context_toolchain===NEW_CONTEXT&&r.new_report_toolchain===NEW_REPORT&&r.new_growth_sha256===NEW_GROWTH)&&(exact(r.evidence,EVIDENCE)||isIsolated(r))&&Object.values(r.evidence).every(v=>hex(v))&&r.evidence.v3b_red===V3B_RED&&r.evidence.install_log==='aeb1dc08de2a0a67984738aeb1011df4267541ab8aa96efc6a4227f84684c169'&&r.evidence.audit_log==='32068be03542613a73cf0779f8768e46edb759ad690f019458ba31e7fb69c471'&&r.evidence.install_exit==='9a271f2a916b0b6ee6cecb2426f0b3206ef074578be55d9bc94f6f3fe3ab86aa'&&r.evidence.audit_exit===r.evidence.install_exit&&r.evidence.manifest_lock===ACTUAL_MANIFEST_LOCK&&r.evidence.inventory===ACTUAL_INVENTORY&&r.evidence.inventory_diff===ACTUAL_CONTINUATION)
}
function readReviewBytes(bytes){
  // Deliberately impossible until the final record is independently reviewed.
  need(hex(REVIEW_SHA256)&&Buffer.isBuffer(bytes)&&bytes.length>0&&bytes.length<=16384&&hash(bytes)===REVIEW_SHA256)
  const r=json(bytes)
  need(exact(r,['schema','task','accepted_sha','skipped_sha','registry_read_sha256','registry_observed_at','registry_backend_sha','ci_run','ci_result_sha256','ci_excerpt_sha256','dependency'])
    &&r.schema===SCHEMA&&r.task===r.dependency?.task&&r.accepted_sha===ACCEPTED&&r.skipped_sha===SKIPPED&&r.registry_read_sha256===REGISTRY&&r.registry_backend_sha===REGISTRY_BACKEND&&r.registry_observed_at===REGISTRY_TIME
    &&r.ci_run===CI_RUN&&r.ci_result_sha256===CI_RESULT&&r.ci_excerpt_sha256===CI_EXCERPT&&Number.isFinite(Date.parse(r.registry_observed_at))
    &&Date.parse(r.registry_observed_at)>Date.parse('2026-12-30T00:55:31.477Z'))
  verifyTransitionShape(r.dependency);return r
}
function validateRegistrySnapshot(v,r){
  need(exact(v,['schema','observed_at','server_backend_sha','publication_helper_sha256','receipts_regular_dir','current_sha','client_marker_sha256','client_bridge','release_records','previous_client_marker_sha256','absence_checked_before_after_stable_metadata'])
    &&v.schema==='reviewed-authoritative-code-receipt-read-c67-absence-v1'&&v.observed_at===r.registry_observed_at&&v.observed_at===REGISTRY_TIME&&v.server_backend_sha===r.registry_backend_sha&&v.server_backend_sha===REGISTRY_BACKEND&&v.publication_helper_sha256===HELPER
    &&v.receipts_regular_dir===true&&v.current_sha===ACCEPTED&&v.client_marker_sha256===MARKER&&v.client_bridge===BRIDGE
    &&v.previous_client_marker_sha256==='21ec4366b7a0d6de24efd818d1b1ff221b59e2451c208b227f226b21564993dd'&&v.absence_checked_before_after_stable_metadata===true
    &&Array.isArray(v.release_records)&&v.release_records.length===3)
  const [yes,previous,no]=v.release_records
  const accepted=(row,sha,prev,publication,receipt)=>need(exact(row,['sha','receipt_exists','receipt_lexists','release_exists','release_lexists','schema_version','mode','state','previous','restore','publication','previous_client','restore_client','receipt_sha256'])
    &&row.sha===sha&&row.receipt_exists===true&&row.receipt_lexists===true&&row.release_exists===true&&row.release_lexists===true&&row.schema_version===2&&row.mode==='code'&&row.state==='finalized'
    &&row.previous===prev&&row.restore===prev&&row.publication===publication&&row.previous_client===BRIDGE&&row.restore_client===BRIDGE&&row.receipt_sha256===receipt)
  accepted(yes,ACCEPTED,C57,PUBLICATION,RECEIPT)
  accepted(previous,C57,C57_PREDECESSOR_SHA,'88a0a3a22a0cb47178a166f91bfcdad6','e2564d949558e1c211e06935a12ef6791b4cc92c4d2fc5cad2727d804f7cdc19')
  need(exact(no,['sha','receipt_exists','receipt_lexists','release_exists','release_lexists'])&&no.sha===SKIPPED&&no.receipt_exists===false&&no.receipt_lexists===false&&no.release_exists===false&&no.release_lexists===false)
}
function verifyRegistryBytes(bytes,r){need(Buffer.isBuffer(bytes)&&bytes.length>0&&bytes.length<=8192&&r.registry_read_sha256===REGISTRY&&hash(bytes)===REGISTRY);validateRegistrySnapshot(json(bytes),r)}
function verifyCi(v,excerpt){
  need(exact(v,['conclusion','headSha','jobs','status'])&&v.headSha===SKIPPED&&v.status==='completed'&&v.conclusion==='failure'&&Array.isArray(v.jobs))
  const expected={'agent-tooling':[162932661231,'success'],lint:[162932661640,'success'],'runtime-config-diagnostics':[162932661677,'success'],'commit-identities':[162932661723,'success'],'smoke-critical':[162932661729,'success'],'dependency-audit':[CI_AUDIT_JOB,'failure'],'e2e-selective':[162932663894,'skipped'],'app-targeted-tests':[162932664230,'skipped'],'validator-contract-checks':[162932664631,'skipped'],'schema-contract-checks':[162932665486,'skipped'],'quality-summary':[162934157064,'success']}
  need(v.jobs.length===Object.keys(expected).length&&new Set(v.jobs.map(j=>j.name)).size===v.jobs.length)
  for(const j of v.jobs)need(expected[j.name]&&j.databaseId===expected[j.name][0]&&j.conclusion===expected[j.name][1]&&j.status==='completed')
  need(Buffer.isBuffer(excerpt)&&hash(excerpt)===CI_EXCERPT&&excerpt.toString('utf8').includes('GHSA-XMCR-VGRJ-VXJ8 ua-parser-js (moderate)'))
}
function verifyGrowthTransition(before,after,r){
  const old=before.context_transitions||[],next=after.context_transitions||[]
  need(Array.isArray(old)&&Array.isArray(next)&&next.length===old.length+2&&same(next.slice(0,old.length),old))
  const a={...before},b={...after};delete a.context_transitions;delete b.context_transitions;need(same(a,b))
  for(const [field,from,to] of [['report_toolchain',r.old_report_toolchain,r.new_report_toolchain],['context_toolchain',r.old_context_toolchain,r.new_context_toolchain]]){
    const matches=next.slice(old.length).filter(t=>t.field===field);need(matches.length===1)
    const t=matches[0];need(exact(t,['task','field','variants','from','to','base_sha','owner','reviewed_by','reviewed_at','reason','inputs'])&&t.task===r.task&&t.base_sha===ACCEPTED&&t.from===from&&t.to===to&&Array.isArray(t.variants)&&same([...t.variants].sort(),VARIANTS)
      &&same(t.inputs,[{path:'yarn.lock',before_sha256:OLD_LOCK},...(field==='context_toolchain'&&isTarTransition(r)?[{path:SEAM_SCRIPT,before_sha256:SEAM_SCRIPT_OLD}]:[])])&&typeof t.owner==='string'&&t.owner.trim()&&typeof t.reviewed_by==='string'&&t.reviewed_by.trim()&&t.owner!==t.reviewed_by&&typeof t.reason==='string'&&t.reason.trim()&&Number.isFinite(Date.parse(t.reviewed_at)))
  }
}
function verifyPolicySegment({history,previousSha,currentSha,parents,actualHistory,changedPaths,currentBinding,base,skipped}){
  need(previousSha===ACCEPTED&&same(history,[SKIPPED])&&hex(currentSha,40)&&currentSha!==ACCEPTED&&currentSha!==SKIPPED&&same(parents,[currentSha,SKIPPED])
    &&same(actualHistory.slice(0,3),[currentSha,SKIPPED,ACCEPTED])&&same([...changedPaths].sort(),PATHS)&&currentBinding.bound===true&&hash(currentBinding.referenceBytes)===REF
    &&base.bound===true&&hash(base.policyBytes)===C65_POLICY&&hash(base.referenceBytes)===C65_REFERENCE
    &&skipped.bound===true&&hash(skipped.policyBytes)===C67_POLICY&&skipped.policy.release_tree_sha256===C67_TREE&&skipped.referenceBytes.equals(currentBinding.referenceBytes))
}
function verifyRecoveryHistory(root,r,history,currentBinding,previousSha,currentSha){
  const actualHistory=policy.policyHistory(root,currentSha)
  const parents=git(root,['rev-list','--parents','-n1',currentSha]).toString('utf8').trim().split(' ')
  const changedPaths=git(root,['diff','--name-only','--no-renames','-z',SKIPPED,currentSha]).toString('utf8').split('\0').filter(Boolean)
  verifyPolicySegment({history,previousSha,currentSha,parents,actualHistory,changedPaths,currentBinding,base:policy.validateCommittedPolicyAt(root,ACCEPTED),skipped:policy.validateCommittedPolicyAt(root,SKIPPED)})
  git(root,['merge-base','--is-ancestor',ACCEPTED,SKIPPED]);git(root,['merge-base','--is-ancestor',SKIPPED,currentSha])
  const check=(rev,name,digest)=>need(hash(tracked(root,rev,name))===digest)
  for(const rev of [ACCEPTED,SKIPPED,currentSha])for(const [file,digest] of [['package.json',PACKAGE],['scripts/yarn-audit-accepted.json',AUDIT],['config/bundle-budget.json',BUDGET]])check(rev,file,digest)
  for(const rev of [ACCEPTED,SKIPPED])check(rev,SEAM_SCRIPT,SEAM_SCRIPT_OLD)
  check(currentSha,SEAM_SCRIPT,isTarTransition(r.dependency)?SEAM_SCRIPT_NEW:SEAM_SCRIPT_OLD)
  check(SKIPPED,BOUNDED_RELATED_RUNNER,BOUNDED_RELATED_RUNNER_OLD);check(V21_SOURCE_SHA,BOUNDED_RELATED_RUNNER,BOUNDED_RELATED_RUNNER_V21);check(TAR_SIXTH_BASE_SHA,BOUNDED_RELATED_RUNNER,BOUNDED_RELATED_RUNNER_NEW)
  check(SKIPPED,RELATED_LOADER_CONTRACT,RELATED_LOADER_CONTRACT_OLD);check(V21_SOURCE_SHA,RELATED_LOADER_CONTRACT,RELATED_LOADER_CONTRACT_OLD);check(TAR_FIFTH_BASE_SHA,RELATED_LOADER_CONTRACT,RELATED_LOADER_CONTRACT_NEW)
  for(const [name,before,after] of DISABLED_MIGRATION_INPUTS){if(before===null)need(!git(root,['ls-tree','-z',DISABLED_MIGRATION_SOURCE_SHA,'--',name]).length);else check(DISABLED_MIGRATION_SOURCE_SHA,name,before);check(TAR_FIFTH_BASE_SHA,name,after);if(!WORKER_MIGRATION_INPUTS.some(row=>row[0]===name)){check(TAR_SIXTH_BASE_SHA,name,after);if(!PARTITION_MIGRATION_INPUTS.some(row=>row[0]===name))check(currentSha,name,after)}}
  for(const [name,before,after] of WORKER_MIGRATION_INPUTS){check(TAR_FIFTH_BASE_SHA,name,before);check(TAR_SIXTH_BASE_SHA,name,after);if(!PARTITION_MIGRATION_INPUTS.some(row=>row[0]===name))check(currentSha,name,after)}
  for(const [name,before,after] of PARTITION_MIGRATION_INPUTS){check(TAR_SIXTH_BASE_SHA,name,before);check(currentSha,name,after)}
  for(const rev of [ACCEPTED,SKIPPED]){check(rev,'yarn.lock',OLD_LOCK);check(rev,'config/bundle-growth-policy.json',OLD_GROWTH)}
  check(currentSha,'yarn.lock',finalLock(r.dependency));check(currentSha,'config/granular-numeric-reference.json',REF);check(currentSha,'config/bundle-growth-policy.json',r.dependency.new_growth_sha256)
  verifyGrowthTransition(json(tracked(root,ACCEPTED,'config/bundle-growth-policy.json')),json(tracked(root,currentSha,'config/bundle-growth-policy.json')),r.dependency)
  const helper=require('./reviewedNumericDependencyTransition5519').contextToolchain
  const old=helper(root,ACCEPTED,r.dependency.old_integrity_sha256),next=helper(root,currentSha,r.dependency.new_integrity_sha256)
  need(old.fingerprint===OLD_CONTEXT&&next.fingerprint===r.dependency.new_context_toolchain&&old.postinstall===next.postinstall&&same(old.scripts,next.scripts)&&same(old.patches,next.patches))
  const seam=isTarTransition(r.dependency)
  if(seam)need(same(old.rows.filter(([file])=>file===SEAM_SCRIPT),[[SEAM_SCRIPT,SEAM_SCRIPT_OLD]])&&same(next.rows.filter(([file])=>file===SEAM_SCRIPT),[[SEAM_SCRIPT,SEAM_SCRIPT_NEW]]))
  const invariant=rows=>rows.filter(([file])=>file!=='yarn.lock'&&file!=='node_modules/.yarn-integrity'&&(!seam||file!==SEAM_SCRIPT));need(same(invariant(old.rows),invariant(next.rows)))
  need(process.version==='v'+VERSIONS.node&&process.versions.zlib===VERSIONS.zlib&&process.versions.brotli===VERSIONS.brotli)
  const report=lock=>hash(Buffer.from(JSON.stringify({versions:VERSIONS,lockfile:{name:'yarn.lock',fingerprint:lock}})))
  need(report(OLD_LOCK)===OLD_REPORT&&report(finalLock(r.dependency))===r.dependency.new_report_toolchain)
}
function verifyDryPair(canonical){
  const runs=[]
  for(const [variant,item] of Object.entries(DRY)){
    const dir=path.join(canonical,'.codex-temp/deploy/bundle-artifacts',item.archive)
    const m=json(readExact(path.join(dir,'manifest.json'),item.manifest_sha256)),r=json(readExact(path.join(dir,'budget-report.json'),item.report_sha256))
    need(m.source_sha===SKIPPED&&m.original_exit_code===0&&m.reference_eligible===true&&same(m.reasons,[])&&m.context.layout.canonical===true&&m.context.source_dirty===false
      &&m.context.source_sha===SKIPPED&&m.context.run_id===r.build_run_id&&m.context.toolchain_fingerprint===OLD_CONTEXT&&m.report_sha256===item.report_sha256
      &&r.sha===SKIPPED&&r.dirty===false&&r.verdict==='pass'&&r.measurement_status==='complete'&&r.growth.variant===variant&&r.growth.pass===true
      &&same(r.toolchain.versions,VERSIONS)&&r.toolchain.fingerprint===OLD_REPORT&&r.toolchain.lockfile.fingerprint===OLD_LOCK
      &&(m.context.flags.EXPO_PUBLIC_AI_ASSISTANT==='1')===(variant==='assistant-on'))
    require('./bundleBudgetReport').validateReport(r)
    const context=require('./productionBundleEvidence').shapeContext(m.context)
    need(require('./granularNumericReleaseEvidence').assertReport(r,context)===variant)
    runs.push(r.build_run_id)
  }
  need(runs.length===2&&runs[0]!==runs[1])
}
function verifyReviewedUnpublishedC67({root,canonicalRoot,history,currentBinding,previousSha,currentSha}){
  const r=readReviewBytes(tracked(root,currentSha,FILE));verifyRecoveryHistory(root,r,history,currentBinding,previousSha,currentSha)
  const dir=path.join(canonicalRoot,'.codex-temp/deploy/unpublished-lineage')
  verifyRegistryBytes(readExact(path.join(dir,`${r.registry_read_sha256}.json`),r.registry_read_sha256,8192),r)
  verifyCi(json(readExact(path.join(dir,`${r.ci_result_sha256}.json`),r.ci_result_sha256)),readExact(path.join(dir,`${r.ci_excerpt_sha256}.log`),r.ci_excerpt_sha256))
  verifyDryPair(canonicalRoot);return r
}
function validateAdoption(a,r){
  need(!isIsolated(r)&&exact(r.evidence,EVIDENCE)&&exact(a,['schema','task','status','prior_main','swap_attempted','swap_returned','old_tree_preserved','old_root','old','new','package_sha256','lock_sha256','install_log','audit_log','install_exit','audit_exit','manifest_lock','inventory','v3b_red','inventory_diff'])
    &&a.schema==='reviewed-c67-ua-retained-install-v1'&&a.task===r.task&&a.status==='PASS'&&a.prior_main===SKIPPED&&a.swap_attempted===true&&a.swap_returned===true&&a.old_tree_preserved===true
    &&typeof a.old_root==='string'&&path.isAbsolute(a.old_root)&&path.resolve(a.old_root)===a.old_root&&path.basename(a.old_root)==='node_modules'
    &&a.package_sha256===PACKAGE&&a.lock_sha256===NEW_LOCK&&EVIDENCE.filter(k=>k!=='adoption').every(k=>a[k]===r.evidence[k]))
  for(const [side,h] of [['old',OLD_INTEGRITY],['new',r.new_integrity_sha256]])need(exact(a[side],['dev','ino','uid','integrity_sha256'])&&['dev','ino','uid'].every(k=>Number.isSafeInteger(a[side][k])&&a[side][k]>=0)&&a[side].ino>0&&a[side].integrity_sha256===h)
  need(a.old.dev===a.new.dev&&a.old.ino!==a.new.ino&&a.old.uid===a.new.uid&&a.new.uid===process.getuid())
}
// Exact, separately reviewed isolated-root alternative (no swap receipt).
const ISO_Q='/Users/juliasavran/PhpstormProjects/.s49-fe-c68-ua-frozen.hVOqGg5P/worktree'
const ISO_P='/Users/juliasavran/PhpstormProjects/metravel2'
const ISO_W='/Users/juliasavran/PhpstormProjects/worktrees/dot-release-macbook-20261224'
const ISO_H='/Users/juliasavran/PhpstormProjects/.s49-fe5519-frozen.amR5E8/worktree/node_modules'
const ISO_DEPLOY=path.join(path.dirname(ISO_Q),'worktrees/deploy-prod')
const ISO_OLD=path.join(ISO_P,'node_modules'),ISO_NEW=path.join(ISO_Q,'node_modules')
const ISO_USER={path:'__tests__/utils/guestQuestClaim.test.ts',dev:16777234,ino:85905539,uid:501,gid:20,mode:0o644,sha256:'92388f0cc563075e3becde006783bf5e20f3127bbdfcf682e94c5bad261add7c'}
const ISO_INSTALLS={old:{dev:16777234,ino:129737897,uid:501,gid:20,mode:0o755,integrity_sha256:OLD_INTEGRITY},new:{dev:16777234,ino:140420857,uid:501,gid:20,mode:0o755,integrity_sha256:V3B_NEW_INTEGRITY},historical:{dev:16777234,ino:88447292,uid:501,gid:0,mode:0o755,integrity_sha256:'49fd2571ef22f51d9c6d2468367c54f588b255a74033d659727ba7f968ca9c4c'}}
const ISO_SCOPE='1ce45f96dc9a11ad2bfa5d21b24c2eaa117b6c67be0129fba902a1ff1273582e'
const ISO_CLOSED_PROOF='63198dc1219b1c213bfb7707f1c388bae2f54e54d997a1cb869d339da28c97a4'
const COMMON_EVIDENCE=EVIDENCE.filter(k=>k!=='adoption')
const ISO_EVIDENCE=[...COMMON_EVIDENCE,'isolated_install','isolated_archive','isolated_owner','isolated_objects','isolated_env']
const ISO_TAR_EVIDENCE=[...ISO_EVIDENCE,'tar_transition','owner_refresh']
const isTarTransition=r=>exact(r?.evidence,ISO_TAR_EVIDENCE)
const isIsolated=r=>exact(r?.evidence,ISO_EVIDENCE)||isTarTransition(r)
const actualInstallRoots=r=>isTarTransition(r)?{...ISO_INSTALLS,new:{dev:16777234,ino:TAR_FINAL_INODE,uid:501,gid:20,mode:0o755,integrity_sha256:TAR_FINAL_INTEGRITY}}:ISO_INSTALLS
// W's actual raw, sole effective fetch and sole effective push all observed
// https://github.com/kelios/metravel2.git; no other transport admitted.
const isoOrigin=v=>v==='https://github.com/kelios/metravel2.git'
const isoMeta=(s,p)=>s.dev===p.dev&&s.ino===p.ino&&s.uid===p.uid&&s.gid===p.gid&&(s.mode&0o7777)===p.mode
function isoDirectory(dir,proof){const s=fs.lstatSync(dir);need(s.isDirectory()&&!s.isSymbolicLink()&&fs.realpathSync(dir)===dir&&isoMeta(s,proof));return s}
function isoReadOwned(file,digest,max=4*1024*1024){const st=fs.lstatSync(file);need(st.uid===501&&st.nlink===1);const b=readExact(file,digest,max);need(same(identity(st),identity(fs.lstatSync(file))));return b}
function validateIsolatedInstall(a,r){
  const tar=isTarTransition(r),roots=actualInstallRoots(r)
  need(isIsolated(r)&&exact(a,['schema','task','status','prior_main','accepted_sha','swap_performed','move_performed','old_tree_preserved','historical_tree_preserved','old_root','new_root','historical_root','canonical_root','deploy_root','old','new','historical','package_sha256','lock_sha256','prior_scope_sha256','actual_continuation_proof_sha256','preserved_user_file','owner_no_dependency_writes_confirmed','preservation_ack_sha256','fresh_full_inventory_readback_sha256',...COMMON_EVIDENCE,'isolated_archive','isolated_owner','isolated_objects','isolated_env',...(tar?['tar_transition','owner_refresh','retained_ua_root','retained_ua_meta']:[])])
    &&a.schema===(tar?'reviewed-c67-ua-tar-isolated-canonical-install-v2':'reviewed-c67-ua-isolated-canonical-install-v1')&&a.task===TASK&&a.status===(tar?'PASS_RETAINED_UA_SNAPSHOT_NEW_FROZEN_INSTALL':'PASS_UNMOVED_OBSERVATION_ONLY')&&a.prior_main===SKIPPED&&a.accepted_sha===ACCEPTED&&a.swap_performed===false&&a.move_performed===tar&&(!tar||a.retained_ua_root===TAR_RETAINED_ROOT&&same(a.retained_ua_meta,ISO_INSTALLS.new))&&a.old_tree_preserved===true&&a.historical_tree_preserved===true
    &&a.old_root===ISO_OLD&&a.new_root===ISO_NEW&&a.historical_root===ISO_H&&a.canonical_root===ISO_Q&&a.deploy_root===ISO_DEPLOY&&same({old:a.old,new:a.new,historical:a.historical},roots)
    &&a.package_sha256===PACKAGE&&a.lock_sha256===finalLock(r)&&a.prior_scope_sha256===ISO_SCOPE&&a.actual_continuation_proof_sha256===ISO_CLOSED_PROOF&&same(a.preserved_user_file,ISO_USER)&&a.owner_no_dependency_writes_confirmed===true&&hex(a.preservation_ack_sha256)&&hex(a.fresh_full_inventory_readback_sha256)
    &&(tar?ISO_TAR_EVIDENCE:ISO_EVIDENCE).filter(k=>k!=='isolated_install').every(k=>a[k]===r.evidence[k]))
}
function validateIsolatedOwner(v,now=Date.now()){
  need(exact(v,['schema','task','observed_at','reviewed_at','expires_at','origin','remote_main','live_sha','marker_sha256','canonical_root','old_owner_worktree','new_owner_worktree','old_owner_token','new_owner_token','ordinary_lease_receipt_sha256','old_owner_ceased','remote_busy_clear','scope_independently_reviewed'])&&v.schema==='reviewed-c67-ua-isolated-owner-v1'&&v.task===TASK&&isoOrigin(v.origin)&&v.remote_main===SKIPPED&&v.live_sha===ACCEPTED&&v.marker_sha256===MARKER&&v.canonical_root===ISO_Q&&v.old_owner_worktree===ISO_W&&v.new_owner_worktree===path.join(path.dirname(ISO_Q),'worktrees/dot-release-c67-ua')&&hex(v.old_owner_token,40)&&hex(v.new_owner_token,40)&&v.old_owner_token!==v.new_owner_token&&hex(v.ordinary_lease_receipt_sha256)&&v.old_owner_ceased===true&&v.remote_busy_clear===true&&v.scope_independently_reviewed===true)
  const t=Date.parse(v.observed_at),review=Date.parse(v.reviewed_at),expires=Date.parse(v.expires_at)
  need([t,review,expires,now].every(Number.isFinite)&&0<=review-t&&review-t<=600000&&0<=now-review&&now<=expires&&expires-review<=3600000)
}
function validateTarOwnerRefresh(v,owner,ownerDigest,now=Date.now()){
  // No owner takeover or expiry edit. The historical ordinary lease remains
  // intact; a separately reviewed current same-token observation authorizes
  // only continuity for this exact canonical root and frozen release base.
  validateIsolatedOwner(owner,Date.parse(owner.reviewed_at))
  need(exact(v,['schema','task','owner_sha256','observed_at','reviewed_at','expires_at','origin','remote_main','canonical_root','owner_worktree','owner_token','remote_busy_clear','local_token_same','same_lease_continuity','independent_review_sha256'])&&v.schema==='reviewed-c67-same-owner-continuity-v1'&&v.task===TASK&&v.owner_sha256===ownerDigest&&v.origin===owner.origin&&v.remote_main===SKIPPED&&v.canonical_root===ISO_Q&&v.owner_worktree===owner.new_owner_worktree&&v.owner_token===owner.new_owner_token&&v.remote_busy_clear===true&&v.local_token_same===true&&v.same_lease_continuity===true&&hex(v.independent_review_sha256))
  const t=Date.parse(v.observed_at),review=Date.parse(v.reviewed_at),expires=Date.parse(v.expires_at)
  need([t,review,expires,now].every(Number.isFinite)&&t>=Date.parse(owner.reviewed_at)&&0<=review-t&&review-t<=600000&&0<=now-review&&now<=expires&&expires-review<=3600000)
}
function validateIsolatedObjects(v,owner){
  need(exact(v,['schema','task','canonical_root','common_git_dir','owner_git_dir','origin','base_sha','shallow','promisor','alternates_absent','no_external_objects','reachable_history_verified','closure_manifest_sha256','independent_review_sha256'])&&v.schema==='reviewed-c67-ua-isolated-object-closure-v1'&&v.task===TASK&&v.canonical_root===ISO_Q&&v.common_git_dir===path.join(ISO_Q,'.git')&&v.owner_git_dir===path.join(ISO_Q,'.git/worktrees/dot-release-c67-ua')&&v.origin===owner.origin&&v.base_sha===SKIPPED&&v.shallow===false&&v.promisor===false&&v.alternates_absent===true&&v.no_external_objects===true&&v.reachable_history_verified===true&&hex(v.closure_manifest_sha256)&&hex(v.independent_review_sha256))
}
function validateIsolatedEnv(v,owner,now=Date.now()){
  need(exact(v,['schema','task','observed_at','source_root','destination_root','owner_sha256','copy_scope_sha256','same_owner_private_copy','source_untouched','no_secret_output','files','independent_review_sha256'])&&v.schema==='reviewed-c67-ua-isolated-env-v2'&&v.task===TASK&&v.source_root===ISO_P&&v.destination_root===ISO_Q&&hex(v.owner_sha256)&&hex(v.copy_scope_sha256)&&v.same_owner_private_copy===true&&v.source_untouched===true&&v.no_secret_output===true&&exact(v.files,['.env.prod','.env.deploy'])&&hex(v.independent_review_sha256))
  const t=Date.parse(v.observed_at);need(Number.isFinite(t)&&t>=Date.parse(owner?.observed_at)&&t<=Date.parse(owner?.expires_at)&&t<=now)
  for(const entry of Object.values(v.files)){
    need(exact(entry,['source_before','source_after','destination'])&&same(entry.source_before,entry.source_after))
    const fields=['dev','ino','uid','gid','mode','size','sha256']
    for(const file of [entry.source_before,entry.source_after,entry.destination])need(exact(file,fields)&&file.dev===16777234&&Number.isSafeInteger(file.ino)&&file.ino>0&&file.uid===501&&file.gid===20&&Number.isSafeInteger(file.mode)&&Number.isSafeInteger(file.size)&&file.size>0&&file.size<=1024*1024&&hex(file.sha256))
    need([0o600,0o640,0o644].includes(entry.source_before.mode)&&entry.destination.mode===0o600&&entry.source_before.ino!==entry.destination.ino&&entry.source_before.size===entry.destination.size&&entry.source_before.sha256===entry.destination.sha256)
  }
  need(new Set(Object.values(v.files).flatMap(f=>[f.source_before.ino,f.destination.ino])).size===4)
}
function validateIsolatedEnvCopyScope(scope,v){
  need(exact(scope,['schema','task','observed_at','source_root','destination_root','approved_paths','source_snapshot_sha256','owner_sha256','authorized_local_private_copy','no_other_files_or_external_destination','authorization_receipt_sha256'])&&scope.schema==='reviewed-c67-ua-isolated-env-copy-scope-v1'&&scope.task===TASK&&scope.observed_at===v.observed_at&&scope.source_root===ISO_P&&scope.destination_root===ISO_Q&&same(scope.approved_paths,['.env.deploy','.env.prod'])&&scope.source_snapshot_sha256===hash(Buffer.from(JSON.stringify(stable(Object.fromEntries(Object.entries(v.files).map(([k,f])=>[k,f.source_before]))))))&&scope.owner_sha256===v.owner_sha256&&scope.authorized_local_private_copy===true&&scope.no_other_files_or_external_destination===true&&hex(scope.authorization_receipt_sha256))
}
function validateIsolatedEnvAuthorization(a,scope){
  need(exact(a,['schema','task','authorized_at','source_root','destination_root','approved_paths','source_snapshot_sha256','authorization_evidence_ref','same_user_local_private_copy_only','no_other_files_or_external_destination','authorized'])&&a.schema==='reviewed-c67-ua-isolated-env-copy-authorization-v1'&&a.task===TASK&&Number.isFinite(Date.parse(a.authorized_at))&&0<=Date.parse(scope.observed_at)-Date.parse(a.authorized_at)&&Date.parse(scope.observed_at)-Date.parse(a.authorized_at)<=600000&&a.source_root===ISO_P&&a.destination_root===ISO_Q&&same(a.approved_paths,scope.approved_paths)&&a.source_snapshot_sha256===scope.source_snapshot_sha256&&typeof a.authorization_evidence_ref==='string'&&a.authorization_evidence_ref.trim()&&a.same_user_local_private_copy_only===true&&a.no_other_files_or_external_destination===true&&a.authorized===true)
}
function verifyIsolatedEnvContinuity(v){
  // Read only exact approved original and private destination. Source drift is
  // not accepted merely because destination still matches the old snapshot.
  for(const [name,entry] of Object.entries(v.files))for(const [root,proof] of [[ISO_P,entry.source_after],[ISO_Q,entry.destination]]){
    const file=path.join(root,name),st=fs.lstatSync(file);need(st.isFile()&&st.nlink===1&&isoMeta(st,proof)&&st.size===proof.size)
    isoReadOwned(file,proof.sha256,1024*1024);need(same(identity(st),identity(fs.lstatSync(file))))
  }
}
// The existing exact b65ae published-loss verifier requires these three
// historical private proof files; never admit arbitrary published-lineage data.
const ISO_PUBLISHED_LOSS={
  'published-lineage/b65ae-actual-observed-public-marker.json':'74a0bc68aaaa4a6ca1ceb10d07afbd69748f29e3d6d537489080cac6389651f0',
  'published-lineage/b65ae-actual-ssr-finalized-receipt.json':'d39169b7551d1d5d9d79ca3810b86f5b89ecd2e8299f595557a4ab236dcd4ee4',
  'published-lineage/b65ae-actual-standalone-server.json':'d0e919b130366efd20f91f1bd5cd778cdb90f32c580c6d68a4605c5e935c5811',
}
// Exact bracketed route assets from the 5 pinned full-client manifests.
// No general bracket path allowance: both bytes and size must match, every row required.
const ISO_BRACKET_CLIENT={
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/[...missing].html":[
    "bc53efbbff8f56abd402b24a887225e7edff7d40347b4a2c0c82ec0ae49dd232",
    114429
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/_expo/static/js/web/[...missing]-409911225ed3f278.js":[
    "400b86a20ce7fec5e4f6b50186538acfa77beeba6e5609f48fef86ba25b15713",
    2803
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/_expo/static/js/web/[id]-5a3d4d01c2f98e5e.js":[
    "cfaf8a6e2e8c658e2d06e202a4fa19fc4261648d4df9ab1afbd04a010a6f6d6c",
    55168
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/_expo/static/js/web/[id]-79e2a76ca7e00fab.js":[
    "1bbc0cfb8672a2129ab1fb061a34e83681bf346ca7be65ab2d17dd17cfad1972",
    259
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/_expo/static/js/web/[id]-a2d3dac516e6498c.js":[
    "77663f64de6b47d46d97327c425e1c2611c3ad334adcfb73e76875f53352441a",
    24149
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/_expo/static/js/web/[id]-ab3800420591e428.js":[
    "8fd96e5efe43fb7b1cfc47b364e66b8822278f9cfb7f66dbd69408ee57b5acb8",
    240
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/_expo/static/js/web/[id]-bcf26d1d8f80c9bd.js":[
    "e6118906dbcd96910a2021d79f6c7ffd55edeae59228f80c57c80687a5a266aa",
    23893
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/_expo/static/js/web/[id]-d616ceec6822c3c8.js":[
    "dbfbdfe9c03767f62b9e08d76aa53a6542a51f873399108e57fa42c5d24c1c18",
    187954
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/_expo/static/js/web/[job_id]-12f8eb4b38725e31.js":[
    "82a4636cd3f65d816bb3ffe63db6e5b88ad8342998c000143476163584f8bacf",
    6866
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/_expo/static/js/web/[param]-5aa3cd2cc9becf04.js":[
    "5148dd517563bb6f8b16455944bef6ef7277aae8792df522b807343e80d52b68",
    139916
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/_expo/static/js/web/[param]-b882d932aa4addc0.js":[
    "01e60fe8d94e9c2614b5cc68d60aebdf1042a6c8810fe5e5da9b2cdcb87580b4",
    300
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/_expo/static/js/web/[questId]-a486b3c0b68f868e.js":[
    "14276f0abb38659a6316d03fae99b03f86edc8832e0a9b8422ec147f5b2cbbc6",
    50548
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/_expo/static/js/web/[slug]-45cab5f014896291.js":[
    "669cb4a4a94183cb527d5be3e67e7e76188d22697842a45208d7da38573d17e4",
    134162
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/_expo/static/js/web/[slug]-b0c009dd4c04c671.js":[
    "2daf12234d7c06388f40385506ea5559a1bfda1b1ac0f5370a4b227531cfbeb9",
    440
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/_expo/static/js/web/[slug]-f0b111324c4b87a7.js":[
    "d5d3cafc16844c2080d314704f1f62957370690cb3e3287bf5e940dbec57c042",
    128315
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/_expo/static/js/web/[theme]-075f5d98618b5e57.js":[
    "fc6605b927c2b41400bc78cd22cf9d7f12eb3763c8f40a000251c5248bc7e444",
    386
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/article/[id].html":[
    "88c1962fd54425711a71549e3a7552f8a694751589b1a16c4e22837d3c945842",
    107139
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/book-exports/[job_id].html":[
    "480fe1e5a5ba46dda7a0ddcf10ba28323fdbc5f6ebb28546e2a04d17fe8fbe16",
    107324
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/books/[slug].html":[
    "0492f9d2ab980a70497f2078943513b736afd4901bd48a3c75e905e50337829d",
    108440
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/games/[slug].html":[
    "bf69fd95d8ed248f70e98f24b56b2634ee5596ee5f300331f2bbd9c87db496a4",
    108747
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/quests/[city]/[questId].html":[
    "1a320a958dc8a0f4a46fb9933ed306f855be288a9bb73112637fcf87171d74cd",
    108725
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/quests/[city]/index.html":[
    "77f6d9488a6cf56305b051662c7c30bae8d0eda68d7a4cfdd72327187478022b",
    108287
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/quests/country/[country]/index.html":[
    "569e3cda5ca03879f7a26088dda4e17f823ed2029ecbc80cfda86c7a94b98b19",
    107710
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/quests/theme/[theme].html":[
    "e46e01f2ad3cb3c17614377852a6078f4f34d0f4df2f3ef04f2cfb9034503a6d",
    105525
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/travel/[id].html":[
    "4ad42368240a8faba82346ac838acbdac2d4584ac98ee02e908fd9bc41449d66",
    89216
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/travels/[param].html":[
    "a2c9520babb55baeb45ede361723507a08572f5f57da1fdc818a9b24200f18c8",
    131999
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/trips/[id].html":[
    "9eaa83817bd6196777317cecf00940a6d6980bce35ec79de74219ea01e277741",
    106896
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/trips/plan/[id].html":[
    "e454cba2251f73380f5505181b4bd46bcf9983209dcbed12a0874444d874f787",
    107991
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T231219479Z-85165/client/user/[id].html":[
    "2691129e4c6a1c4021a687fcb80979e131f879e372042dbb0dd1063cb260d1fd",
    108373
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/[...missing].html":[
    "707e81a9b8ebe4d99b8863e87f84df49682d2ffc0cbab5acd7d60c7b1368ced2",
    114627
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/_expo/static/js/web/[...missing]-8e5053ed7bc94bea.js":[
    "87c203cf63b9d60da7c7e1c543182a1c0d75208eeedef03cd0c09f535eb78095",
    2803
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/_expo/static/js/web/[id]-18ecbda1f821f3bc.js":[
    "481892cd38723353775e51300a3b28882ea5e8dd8c59a134e7c7ab776305dafd",
    23893
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/_expo/static/js/web/[id]-5a166c05a67b2f09.js":[
    "d93b37cd2425bda5553662853943f19ffcc7916d365980378c8fc4ee46725a6a",
    259
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/_expo/static/js/web/[id]-7228509ecf1dcc36.js":[
    "fc5b8f8f6ccfbf1d9d7ee132b5ae35064dfccdbe5c0787e98b4af1949baedab9",
    240
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/_expo/static/js/web/[id]-8c7f34e1bfc6d689.js":[
    "1a7edb9beb488efa6c6c767f7d90cef7f434f27576b3723cc0ff5c6aaec8e774",
    24149
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/_expo/static/js/web/[id]-b83ce4a3b561c13c.js":[
    "0c2d2e8f346a3e834f7d772cf4d9b876d9af87e12a7ee0f5f976f7755437bacf",
    55168
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/_expo/static/js/web/[id]-edc3703d4a3395de.js":[
    "eb67be61ab6ea74490b485870a3c626bd193686a53f3f4d987ba15c782397a7f",
    187954
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/_expo/static/js/web/[job_id]-d175c2c26f839641.js":[
    "8468332e758950e70f3987d5da54587173f3ba3757684cb898e8a72b85f1cca6",
    6866
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/_expo/static/js/web/[param]-12ee8c2c031c5668.js":[
    "0a0707c32debf2869cbbe97ec835d57e6b1a800b2cf082e484d1582f7e930c11",
    300
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/_expo/static/js/web/[param]-7471ae1bba6ef4dd.js":[
    "116d8fd2d926c76a15062a22a8ce9167d9257425009602d52bda4ef0eed69921",
    139917
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/_expo/static/js/web/[questId]-77f46e79377b3b42.js":[
    "9c8776d8f9f51087023a8ba9de3a2048042a1d885ca787f1f2b2d39f870abf86",
    50548
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/_expo/static/js/web/[slug]-331c69824ebb431d.js":[
    "994a7570be9a48f0240560d181ecc294fbb91dcd1673d969bf95297116d8c683",
    440
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/_expo/static/js/web/[slug]-3cc342b8b16a80a0.js":[
    "cc44bb90d469f8d963eb53b4b9dea3fd9d0f29ebfe74742812b5ce9a951339d8",
    128315
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/_expo/static/js/web/[slug]-410edd82d687aefd.js":[
    "6419e7925de81c2a581a5a723a2d55985eeb777d088407254d21c9d2b4cdea1b",
    134162
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/_expo/static/js/web/[theme]-652562de89990398.js":[
    "749ea5e15df0763e60e4b9ee710627d8c954cec9fe15af78137856d7a4ee171f",
    386
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/article/[id].html":[
    "1c07e7a3cfb911c002a0cd736abedbd84262eccdf6bb6fb9aaa9f1e5dcdac469",
    107436
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/book-exports/[job_id].html":[
    "48fdfc8fa433cdecb52249149a3ba794528e09620841310b224d913fd7a41ea5",
    107423
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/books/[slug].html":[
    "0e1a63179e7197b0c4099f046337df78c422e9bedd88a563111f9557787182be",
    108539
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/games/[slug].html":[
    "891d0a99b8e88154a64c80a5ad48c698648abb01ff6d0835a9543bacfe73e451",
    109044
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/quests/[city]/[questId].html":[
    "a4d56fe64c1914d2916aa991c2a296bb63f1305d821de0cd6efd60ca1f1fda29",
    108824
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/quests/[city]/index.html":[
    "3db71ee27cbd45c945e221fb8ef2efc504e3fe803f4108819a6112ffda32d8c5",
    108386
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/quests/country/[country]/index.html":[
    "9c179f18a5c755bc964becca06179de195556bf9ffe98aa25a39ac1addfebb84",
    107908
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/quests/theme/[theme].html":[
    "c34525108106eedf69372db88be4a8c432176fa487a0fdd5420f992194639082",
    105525
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/travel/[id].html":[
    "be21e921579abca736f40654b378768e3ba14d4e111846b3058ff20417cb3b29",
    89216
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/travels/[param].html":[
    "9d0b76e7707dc413b4ec2157073e8eb479685e1aa81fcddf498bfad5caaa7bcb",
    131900
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/trips/[id].html":[
    "b3720f08c2a8c66acba887f4dcd24ab06b114d142d49f098c643180c4baf47ac",
    107193
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/trips/plan/[id].html":[
    "dbfcfa289302cbf3c52c04ab1271c5baa034cc62206e7b871079cb3106bb901e",
    108189
  ],
  "bundle-artifacts/04b3c87ba00e3a0d1d704e71e6a2afbe2e25fae1-20261229T233813732Z-36296/client/user/[id].html":[
    "c1d5e4e4916c49283df41b4e516e093e0de7dcec0773e38ffae9e5ba288dd2b9",
    108571
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/[...missing].html":[
    "dc2a3b94979b53482cf4c3c960ad5a5975683a9b749ba1ce229762892d2ff3d2",
    111136
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/_expo/static/js/web/[...missing]-2bb3c0ae8736abd9.js":[
    "da8258dce46e8a2b37e9802c8fe947f878402bee96834177b1acba12839341ec",
    2803
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/_expo/static/js/web/[id]-18ecbda1f821f3bc.js":[
    "481892cd38723353775e51300a3b28882ea5e8dd8c59a134e7c7ab776305dafd",
    23893
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/_expo/static/js/web/[id]-1dc9b9c4763e1339.js":[
    "4f2308657ac0af647d853bfd055c28e1a6fa9c06f6a72214d2b7558c278c2e6d",
    187471
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/_expo/static/js/web/[id]-2da0f8095fa7b09e.js":[
    "b6ca8de7e44b33c9db50218a627c7e6901dba2195e9d67311871f028842fea3e",
    54789
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/_expo/static/js/web/[id]-3e4055c1e3590195.js":[
    "b722ffc32b6e6811bb42baed2a7f9aa9bb3ad0916293ed39b10f74d8c81d0e5a",
    23049
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/_expo/static/js/web/[id]-5a166c05a67b2f09.js":[
    "d93b37cd2425bda5553662853943f19ffcc7916d365980378c8fc4ee46725a6a",
    259
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/_expo/static/js/web/[id]-5d783dfdbfd158da.js":[
    "a044386b5ceb44b031908ca7a434f61f0553a653f1a7fe30d5635d9b716d96c5",
    9467
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/_expo/static/js/web/[job_id]-d175c2c26f839641.js":[
    "8468332e758950e70f3987d5da54587173f3ba3757684cb898e8a72b85f1cca6",
    6866
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/_expo/static/js/web/[param]-b236ea934fd3cb22.js":[
    "80bed5e81245e2aeee9ea759e30c3cfc1eec741157ef07c388a6b97c94cbd958",
    139745
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/_expo/static/js/web/[param]-d361834db34d54b3.js":[
    "8b58aab237603f833680a7865e4c81831a4dd405defd296737364f41379eb93d",
    300
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/_expo/static/js/web/[questId]-95ddf688704ee293.js":[
    "9241bca65386d45f3ea9747897c5d838796dc601d11ac1cf03c6455d26ef0b84",
    45057
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/_expo/static/js/web/[slug]-331c69824ebb431d.js":[
    "994a7570be9a48f0240560d181ecc294fbb91dcd1673d969bf95297116d8c683",
    440
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/_expo/static/js/web/[slug]-41983b94d86f31b9.js":[
    "4bdb2cf1d55114f57c7014dcea7cc220ec51523acd7c6cb1455e1cfca28cf77d",
    135132
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/_expo/static/js/web/[slug]-62f81217b5725b3a.js":[
    "d414154efa758d2ab9dc7786880bd157e1c835644a705141f4755cd606a28137",
    124445
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/_expo/static/js/web/[theme]-652562de89990398.js":[
    "749ea5e15df0763e60e4b9ee710627d8c954cec9fe15af78137856d7a4ee171f",
    386
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/article/[id].html":[
    "811af9bb0b668388e7a4bb80b78c45cd7007ba2f6943d498663162643d00bfbf",
    106829
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/book-exports/[job_id].html":[
    "79b3a30f41e06b57c9b26bd75344c986000ca8ff56bf3e844c58a7ef731786a1",
    107324
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/books/[slug].html":[
    "527228f0b5fcb10353395f290f613294a5e9f7848852c21cad64108813336302",
    108268
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/games/[slug].html":[
    "af3df6362d4876049bf461a1943d11ae3b4620fb03735c9b92848f9efdd4bef6",
    108846
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/quests/[city]/[questId].html":[
    "008f3defd545e08a78d4f297592dccdc767946567fe9872224cddf35bd9c4898",
    108725
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/quests/[city]/index.html":[
    "a005a50cb8603053c265c93e0d6ec3a7435ed967dbed6e373ca882e2a768744f",
    108287
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/quests/country/[country]/index.html":[
    "e981cfab1b5d431b29a09de26df1a658bd632a1ed13d5af7edbd2577e4a12e56",
    108007
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/quests/theme/[theme].html":[
    "4299471e7c4550df92f5503a6a2dd5ee7130cc233bc2a4cc9076d3f1e2e21665",
    105525
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/travel/[id].html":[
    "df3a78e55929ba134952600939bf2d3e447d503cca0c63003a8d36c1f4aa04a0",
    89216
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/travels/[param].html":[
    "f449d20910c5977febefb6a6efda1bf8cafe6d21b12fe4158455c7cecf5e65d9",
    130574
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/trips/[id].html":[
    "16f02b3cc1d5f348ecccdbaf94513f45a686c9343c5399535101b3f366225059",
    107094
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/trips/plan/[id].html":[
    "1c7e0df468301ac369832dd47f77e2800ce7fca9528c6b30ef22f9b352be6822",
    108189
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220535862Z-91536/client/user/[id].html":[
    "5b10eb8c301c19a7d9e32e6feec3456630560073efb2e64ce0cba24482420189",
    108274
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/[...missing].html":[
    "94e76aa199d625583ecc7e25ac3f9bc69c2a63bf9397df7a09356d7dd3cd9400",
    110938
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/_expo/static/js/web/[...missing]-a0ded30c8a41b31a.js":[
    "fd5768e36f2e598bf300656f006b31c1ec62701d5ef475cd2431187318d09ca8",
    2803
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/_expo/static/js/web/[id]-61507d6e68df83ff.js":[
    "f5dd883a54277b3027923d968a76b5c80e749428bc12dff79482bff0f13feaf5",
    23049
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/_expo/static/js/web/[id]-754f40709b72fa90.js":[
    "29d9186bce76e5d13b23330f037b446b311702925392b6e70b787750a66a16cf",
    187472
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/_expo/static/js/web/[id]-79e2a76ca7e00fab.js":[
    "1bbc0cfb8672a2129ab1fb061a34e83681bf346ca7be65ab2d17dd17cfad1972",
    259
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/_expo/static/js/web/[id]-bcf26d1d8f80c9bd.js":[
    "e6118906dbcd96910a2021d79f6c7ffd55edeae59228f80c57c80687a5a266aa",
    23893
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/_expo/static/js/web/[id]-d095146c248f6920.js":[
    "4dd1fb76d3ca8bf2d2c6b36796df8a4bafc1190722fdc4ce9fabc1bba655762e",
    54789
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/_expo/static/js/web/[id]-dc7c3bde9bc79f50.js":[
    "211333a5cd5e0df553b2d25d6ba4fbc3d8d22a1527f6653d00799647bb57d6f2",
    9467
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/_expo/static/js/web/[job_id]-12f8eb4b38725e31.js":[
    "82a4636cd3f65d816bb3ffe63db6e5b88ad8342998c000143476163584f8bacf",
    6866
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/_expo/static/js/web/[param]-53ae0ed93ae4b9ac.js":[
    "a4aa98cdccdf528062211ce6f515730a2723bcc590f61909c48301abf85f7f9a",
    139745
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/_expo/static/js/web/[param]-5c9ffebb6f11d332.js":[
    "37541bfa1f8b6ec0d9e162bc9c82806c2c288d920a75db1962f46304b2e24ef0",
    300
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/_expo/static/js/web/[questId]-edf90a2acf8cee3b.js":[
    "5cf07469e9635da6c00511d8393f6c10b69e518c18e24ded886026fbdcba482a",
    45057
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/_expo/static/js/web/[slug]-4061f51ef4456c6f.js":[
    "b587215a8858d3130914d6ffa44c58c625972a9279a4f1641e26f2c73d9ae5e3",
    135132
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/_expo/static/js/web/[slug]-b0c009dd4c04c671.js":[
    "2daf12234d7c06388f40385506ea5559a1bfda1b1ac0f5370a4b227531cfbeb9",
    440
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/_expo/static/js/web/[slug]-ca0d6e6af14715bc.js":[
    "86ca3ee644463ac3daec2c975ccd539064217fafc341ee57dbf67622c641d92f",
    124445
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/_expo/static/js/web/[theme]-075f5d98618b5e57.js":[
    "fc6605b927c2b41400bc78cd22cf9d7f12eb3763c8f40a000251c5248bc7e444",
    386
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/article/[id].html":[
    "92bb85eb43f9a53b5f9649f9078f9dbe44585538e78e35d9b0f576a8f9a79a1a",
    106829
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/book-exports/[job_id].html":[
    "9f7ce93e1ed8c2b4e7eb135f2ce2d36b25983439a7a39d9a11f06f34c8d70d68",
    107225
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/books/[slug].html":[
    "d2abe266e592a1c5a18a42db1ef308f232f1fc3e3740f97c0434d5c20568de30",
    108268
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/games/[slug].html":[
    "1d3cc86a5bccca68b5c6e8bf4cab6123f6d7aeef5a7c6e51f718c289c3dbff3b",
    108846
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/quests/[city]/[questId].html":[
    "eaa5c6dcdd160966af7bf807b5564461453c8f62b800bf3731ddde1cbbb692bc",
    108626
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/quests/[city]/index.html":[
    "91e813c2d86857ef31b3873f2239a9a42a3b60e6ea27635200b4dfdc50e76c9a",
    108188
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/quests/country/[country]/index.html":[
    "b8cbe6134b76bd9375f497ae9335c67614786e2a1464b4c1ae5ab5ece4b5bd6c",
    107809
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/quests/theme/[theme].html":[
    "9ff7ca41702f576f5fea5366494a5bb44d17b1f4dcf2b21e49efbfe347de4295",
    105525
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/travel/[id].html":[
    "d870c0b2270ad8cae6db2eedbe5e8671584ce837356a816f25318341ae8027e0",
    89216
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/travels/[param].html":[
    "cee9bab158ef6d70f6ce445e77632a967cfeb8308d4c3a1b0376617123858e87",
    130475
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/trips/[id].html":[
    "c8430fe52e99442d6802da8b781cb0c921f100cb481fee72099739e945332759",
    107094
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/trips/plan/[id].html":[
    "5030403e84c45fa4cfbb3b5fce7d248475d7ddf77074d38b4d986e98ffaa6fa5",
    108288
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T220821992Z-9665/client/user/[id].html":[
    "f758b45ed2460777d509cd884d48090e14b3952c7da54a4b8dc80ba026f6ef93",
    108175
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/[...missing].html":[
    "dc2a3b94979b53482cf4c3c960ad5a5975683a9b749ba1ce229762892d2ff3d2",
    111136
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/_expo/static/js/web/[...missing]-2bb3c0ae8736abd9.js":[
    "da8258dce46e8a2b37e9802c8fe947f878402bee96834177b1acba12839341ec",
    2803
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/_expo/static/js/web/[id]-18ecbda1f821f3bc.js":[
    "481892cd38723353775e51300a3b28882ea5e8dd8c59a134e7c7ab776305dafd",
    23893
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/_expo/static/js/web/[id]-1dc9b9c4763e1339.js":[
    "4f2308657ac0af647d853bfd055c28e1a6fa9c06f6a72214d2b7558c278c2e6d",
    187471
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/_expo/static/js/web/[id]-2da0f8095fa7b09e.js":[
    "b6ca8de7e44b33c9db50218a627c7e6901dba2195e9d67311871f028842fea3e",
    54789
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/_expo/static/js/web/[id]-3e4055c1e3590195.js":[
    "b722ffc32b6e6811bb42baed2a7f9aa9bb3ad0916293ed39b10f74d8c81d0e5a",
    23049
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/_expo/static/js/web/[id]-5a166c05a67b2f09.js":[
    "d93b37cd2425bda5553662853943f19ffcc7916d365980378c8fc4ee46725a6a",
    259
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/_expo/static/js/web/[id]-5d783dfdbfd158da.js":[
    "a044386b5ceb44b031908ca7a434f61f0553a653f1a7fe30d5635d9b716d96c5",
    9467
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/_expo/static/js/web/[job_id]-d175c2c26f839641.js":[
    "8468332e758950e70f3987d5da54587173f3ba3757684cb898e8a72b85f1cca6",
    6866
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/_expo/static/js/web/[param]-b236ea934fd3cb22.js":[
    "80bed5e81245e2aeee9ea759e30c3cfc1eec741157ef07c388a6b97c94cbd958",
    139745
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/_expo/static/js/web/[param]-d361834db34d54b3.js":[
    "8b58aab237603f833680a7865e4c81831a4dd405defd296737364f41379eb93d",
    300
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/_expo/static/js/web/[questId]-95ddf688704ee293.js":[
    "9241bca65386d45f3ea9747897c5d838796dc601d11ac1cf03c6455d26ef0b84",
    45057
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/_expo/static/js/web/[slug]-331c69824ebb431d.js":[
    "994a7570be9a48f0240560d181ecc294fbb91dcd1673d969bf95297116d8c683",
    440
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/_expo/static/js/web/[slug]-41983b94d86f31b9.js":[
    "4bdb2cf1d55114f57c7014dcea7cc220ec51523acd7c6cb1455e1cfca28cf77d",
    135132
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/_expo/static/js/web/[slug]-62f81217b5725b3a.js":[
    "d414154efa758d2ab9dc7786880bd157e1c835644a705141f4755cd606a28137",
    124445
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/_expo/static/js/web/[theme]-652562de89990398.js":[
    "749ea5e15df0763e60e4b9ee710627d8c954cec9fe15af78137856d7a4ee171f",
    386
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/article/[id].html":[
    "811af9bb0b668388e7a4bb80b78c45cd7007ba2f6943d498663162643d00bfbf",
    106829
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/book-exports/[job_id].html":[
    "79b3a30f41e06b57c9b26bd75344c986000ca8ff56bf3e844c58a7ef731786a1",
    107324
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/books/[slug].html":[
    "527228f0b5fcb10353395f290f613294a5e9f7848852c21cad64108813336302",
    108268
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/games/[slug].html":[
    "af3df6362d4876049bf461a1943d11ae3b4620fb03735c9b92848f9efdd4bef6",
    108846
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/quests/[city]/[questId].html":[
    "008f3defd545e08a78d4f297592dccdc767946567fe9872224cddf35bd9c4898",
    108725
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/quests/[city]/index.html":[
    "a005a50cb8603053c265c93e0d6ec3a7435ed967dbed6e373ca882e2a768744f",
    108287
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/quests/country/[country]/index.html":[
    "e981cfab1b5d431b29a09de26df1a658bd632a1ed13d5af7edbd2577e4a12e56",
    108007
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/quests/theme/[theme].html":[
    "4299471e7c4550df92f5503a6a2dd5ee7130cc233bc2a4cc9076d3f1e2e21665",
    105525
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/travel/[id].html":[
    "df3a78e55929ba134952600939bf2d3e447d503cca0c63003a8d36c1f4aa04a0",
    89216
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/travels/[param].html":[
    "f449d20910c5977febefb6a6efda1bf8cafe6d21b12fe4158455c7cecf5e65d9",
    130574
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/trips/[id].html":[
    "16f02b3cc1d5f348ecccdbaf94513f45a686c9343c5399535101b3f366225059",
    107094
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/trips/plan/[id].html":[
    "1c7e0df468301ac369832dd47f77e2800ce7fca9528c6b30ef22f9b352be6822",
    108189
  ],
  "bundle-artifacts/b65ae846c982b3138c9616951dbb6a8d8c7e1ddc-20261224T223210808Z-47375/client/user/[id].html":[
    "5b10eb8c301c19a7d9e32e6feec3456630560073efb2e64ce0cba24482420189",
    108274
  ]
}
const isolatedArchiveBracketPins=()=>Object.entries(ISO_BRACKET_CLIENT).map(([path,[sha256,size]])=>({path,sha256,size}))
function validateIsolatedArchive(v){
  need(exact(v,['schema','task','source_root','destination_root','accepted_sha','skipped_sha','reference_sha256','source_untouched','original_publication_unchanged','transfer_complete','independent_review_sha256','files'])&&v.schema==='reviewed-c67-ua-isolated-portable-archive-v1'&&v.task===TASK&&v.source_root===ISO_P&&v.destination_root===ISO_Q&&v.accepted_sha===ACCEPTED&&v.skipped_sha===SKIPPED&&v.reference_sha256===REF&&v.source_untouched===true&&v.original_publication_unchanged===true&&v.transfer_complete===true&&hex(v.independent_review_sha256)&&Array.isArray(v.files)&&v.files.length>0&&v.files.length<=128*2*1024)
  const required=new Map([...Object.entries(ISO_PUBLISHED_LOSS),...Object.entries(ISO_BRACKET_CLIENT).map(([name,[digest]])=>[name,digest]),[`unpublished-lineage/${REGISTRY}.json`,REGISTRY],[`unpublished-lineage/${CI_RESULT}.json`,CI_RESULT],[`unpublished-lineage/${CI_EXCERPT}.log`,CI_EXCERPT],...Object.values(DRY).flatMap(d=>[[`bundle-artifacts/${d.archive}/manifest.json`,d.manifest_sha256],[`bundle-artifacts/${d.archive}/budget-report.json`,d.report_sha256]])]);const rows=new Map();let total=0,last=''
  for(const f of v.files){need(exact(f,['path','sha256','size'])&&typeof f.path==='string'&&f.path.length<=1024&&f.path>last&&(f.path.split('/').every(p=>p&&p!=='.'&&p!=='..'&&/^[A-Za-z0-9._+@=-]+$/.test(p))||Object.hasOwn(ISO_BRACKET_CLIENT,f.path))&&(/^(?:bundle-artifacts\/[a-f0-9]{40}-[0-9]{8}T[0-9]{9}Z-[0-9]+\/|unpublished-lineage\/|dependency-transitions\/|[^/]+\.log$|[^/]+\.json$)/.test(f.path)||Object.hasOwn(ISO_PUBLISHED_LOSS,f.path))&&hex(f.sha256)&&Number.isSafeInteger(f.size)&&f.size>0&&f.size<=64*1024*1024&&(!Object.hasOwn(ISO_BRACKET_CLIENT,f.path)||same(ISO_BRACKET_CLIENT[f.path],[f.sha256,f.size])));last=f.path;rows.set(f.path,f.sha256);total+=f.size;need(total<=24*1024*1024*1024)}
  for(const [name,digest] of required)need(rows.get(name)===digest)
  need(v.files.some(f=>f.path.startsWith('bundle-artifacts/'+ACCEPTED+'-')&&f.path.endsWith('/published-marker.json')&&f.sha256===MARKER))
  return v.files
}
function isoNoPath(file){try{fs.lstatSync(file);need(false)}catch(e){if(e.code!=='ENOENT')throw e}}
// V6: generated old-cache bytes are separate from immutable installed package
// payload. The original observation remains bound; admit only this independently
// reviewed, exact current generated-cache readback, not arbitrary future drift.
const ISO_OLD_CACHE_ORIGINAL='74af599c8007e70dac556906a575489ba4c9aa69f67c34f1ddb09f67e3c88ac0'
const ISO_OLD_CACHE_ACTUAL='252bda0576c16f2924038f8a2c21f038113f5baa52c29b5e77458db83ba1ba8c'
const ISO_OLD_CACHE_OBSERVATION='bb78b128d1c5e04100e3ff687981c2e4581a307d8a1cf6b2ad458425aff18ad4'
const ISO_OLD_CACHE_INDEPENDENT='1025667727a8b53d877bfccba96c6be02281320ce491f4b925d6ada9e84b58cc'
function validateIsolatedOldGeneratedCache(v){
  need(exact(v,['observed_at','root','exact_helper_sha256','original_cache_sha256','actual','rows','two_readbacks_match','writes_to_source'])&&Number.isFinite(Date.parse(v.observed_at))&&v.root===ISO_OLD&&v.exact_helper_sha256===ISO_INVENTORY_HELPER&&v.original_cache_sha256===ISO_OLD_CACHE_ORIGINAL&&v.two_readbacks_match===true&&v.writes_to_source===false)
  need(exact(v.actual,['present','entries','sha256','excluded_from_dependency_payload_only'])&&v.actual.present===true&&v.actual.entries===7&&v.actual.sha256===ISO_OLD_CACHE_ACTUAL&&v.actual.excluded_from_dependency_payload_only===true&&Array.isArray(v.rows)&&v.rows.length===7&&hash(Buffer.from(JSON.stringify(v.rows)))===ISO_OLD_CACHE_ACTUAL)
}
function validateIsolatedRawReadback(v,owner,admission,preservation,refresh){
  need(exact(v,['schema','task','status','observed_at','owner_sha256','preservation_ack_sha256','actual_scope_sha256','lease_sha256','historical_tree','independent_review_sha256','old_root','new_root','historical_root','old_inventory_sha256','new_inventory_sha256','old_integrity_sha256','new_integrity_sha256','historical_integrity_sha256','old_targets_sha256','new_targets_sha256','old_cache_sha256','new_cache_sha256','exact_same_real_inodes','unchanged_source_files','normalization_used_for_acceptance','old_no_dependency_writes_confirmed','original_continuation_sha256',...(admission.tar_transition?['owner_refresh_sha256']:[])])&&v.schema===(admission.tar_transition?'reviewed-c67-ua-tar-isolated-retained-readback-v3':'reviewed-c67-ua-isolated-retained-readback-v2')&&v.task===TASK&&v.status==='PASS_OBSERVATION_ONLY'&&v.observed_at===(admission.tar_transition?refresh?.observed_at:owner?.observed_at)&&(!admission.tar_transition||v.owner_refresh_sha256===admission.owner_refresh)&&Number.isFinite(Date.parse(v.observed_at))&&v.owner_sha256===admission?.isolated_owner&&v.preservation_ack_sha256===admission?.preservation_ack_sha256&&v.actual_scope_sha256===preservation?.actual_scope_sha256&&v.lease_sha256===owner?.ordinary_lease_receipt_sha256&&hex(v.independent_review_sha256)&&exact(v.historical_tree,['sha256','paths','file_bytes'])&&hex(v.historical_tree.sha256)&&Number.isSafeInteger(v.historical_tree.paths)&&v.historical_tree.paths>0&&v.historical_tree.paths<=250000&&Number.isSafeInteger(v.historical_tree.file_bytes)&&v.historical_tree.file_bytes>0&&v.historical_tree.file_bytes<=24*1024*1024*1024&&v.old_root===ISO_OLD&&v.new_root===ISO_NEW&&v.historical_root===ISO_H&&v.old_inventory_sha256===V3B_PRIMARY_INVENTORY&&v.new_inventory_sha256===(admission.tar_transition?TAR_FINAL_INVENTORY:V3B_CANDIDATE_INVENTORY)&&v.old_integrity_sha256===OLD_INTEGRITY&&v.new_integrity_sha256===(admission.tar_transition?TAR_FINAL_INTEGRITY:V3B_NEW_INTEGRITY)&&v.historical_integrity_sha256===ISO_INSTALLS.historical.integrity_sha256&&v.old_targets_sha256==='fd901a4f448c58f515cdd553df9adcb388f7f0d9581f8e2b7f80f1037478ee32'&&v.new_targets_sha256===(admission.tar_transition?TAR_FINAL_TARGETS:'38ca49a229fb85e6cdb9ef4f5ce2190e34df579dd87e4eba4c5a89509b62c7e3')&&v.old_cache_sha256===ISO_OLD_CACHE_ACTUAL&&v.new_cache_sha256===(admission.tar_transition?TAR_FINAL_CACHE:'4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945')&&v.exact_same_real_inodes===true&&v.unchanged_source_files===true&&v.normalization_used_for_acceptance===false&&v.old_no_dependency_writes_confirmed===true&&v.original_continuation_sha256===ACTUAL_CONTINUATION)
}
function validateIsolatedPreservationAck(v,o){
  need(exact(v,['schema','task','observed_at','scope_sha256','actual_scope_sha256','old_root','historical_root','all_relevant_owners_confirmed','no_dependency_writes_until_new_lineage','owners','independent_review_sha256'])&&v.schema==='reviewed-c67-ua-isolated-old-root-preservation-v1'&&v.task===TASK&&v.observed_at===o.observed_at&&v.scope_sha256===ISO_SCOPE&&hex(v.actual_scope_sha256)&&v.old_root===ISO_OLD&&v.historical_root===ISO_H&&v.all_relevant_owners_confirmed===true&&v.no_dependency_writes_until_new_lineage===true&&Array.isArray(v.owners)&&v.owners.length>0&&hex(v.independent_review_sha256))
  for(const a of v.owners)need(exact(a,['owner','ack_id','scope'])&&typeof a.owner==='string'&&a.owner.trim()&&typeof a.ack_id==='string'&&a.ack_id.trim()&&a.scope==='preserve_exact_old_dependency_trees_no_writes_or_replacement')
  need(new Set(v.owners.map(a=>a.owner)).size===v.owners.length&&new Set(v.owners.map(a=>a.ack_id)).size===v.owners.length)
}
function validateIsolatedPreservationScope(v,ack){
  need(exact(v,['schema','task','observed_at','original_scope_sha256','old_root','historical_root','actual_relevant_owners','no_unaccounted_dependency_writers','evidence_refs'])&&v.schema==='reviewed-c67-ua-isolated-current-old-root-scope-v1'&&v.task===TASK&&v.observed_at===ack.observed_at&&v.original_scope_sha256===ISO_SCOPE&&v.old_root===ISO_OLD&&v.historical_root===ISO_H&&v.no_unaccounted_dependency_writers===true&&Array.isArray(v.actual_relevant_owners)&&v.actual_relevant_owners.length>0&&Array.isArray(v.evidence_refs)&&v.evidence_refs.length>0&&v.evidence_refs.every(x=>typeof x==='string'&&x.trim()))
  for(const a of v.actual_relevant_owners)need(exact(a,['owner','identity_evidence'])&&typeof a.owner==='string'&&a.owner.trim()&&typeof a.identity_evidence==='string'&&a.identity_evidence.trim())
  const names=v.actual_relevant_owners.map(a=>a.owner);need(new Set(names).size===names.length&&new Set(v.actual_relevant_owners.map(a=>a.identity_evidence)).size===names.length&&same([...names].sort(),ack.owners.map(a=>a.owner).sort()))
}
function validateIsolatedLease(v,o){need(exact(v,['schema','task','origin','observed_at','old_owner_worktree','new_owner_worktree','before_owner','after_owner','ordinary_lease_used','old_owner_ceased','busy_before_clear','busy_after_clear'])&&v.schema==='reviewed-c67-ua-isolated-lease-handoff-v1'&&v.task===TASK&&v.origin===o.origin&&v.observed_at===o.observed_at&&v.old_owner_worktree===ISO_W&&v.new_owner_worktree===o.new_owner_worktree&&v.before_owner===o.old_owner_token&&v.after_owner===o.new_owner_token&&v.ordinary_lease_used===true&&v.old_owner_ceased===true&&v.busy_before_clear===true&&v.busy_after_clear===true)}
function validateIsolatedIndependent(v,kind,binding){need(exact(v,['schema','task','kind','status','binding_sha256','canonical_root','source_untouched','reviewed_by','prepared_by'])&&v.schema==='reviewed-c67-ua-isolated-independent-evidence-v1'&&v.task===TASK&&v.kind===kind&&v.status==='PASS_ACTUAL_OBSERVATION_ONLY'&&v.binding_sha256===binding&&v.canonical_root===ISO_Q&&v.source_untouched===true&&typeof v.reviewed_by==='string'&&v.reviewed_by.trim()&&typeof v.prepared_by==='string'&&v.prepared_by.trim()&&v.prepared_by!==v.reviewed_by)}
// Git object data is never accepted merely because its parent is a directory.
// This path is intentionally strict and limited to the exact isolated Q root.
const ISO_SOURCE_HOLD='50616eab33740a4286fa55fc53806637e9c88d44b83b331cbea7039199ca4696'
const ISO_OBJECT_FILE_MAX=8*1024*1024*1024, ISO_OBJECT_TOTAL_MAX=24*1024*1024*1024, ISO_OBJECT_COUNT_MAX=200000
const ISO_INVENTORY_HELPER='2134ffe8b57fd316bf05cb8a351098879f5d57ff77044a8ffb751ec4eb4a4f50'
function isoReadStableDigest(file,limit){
  const st=fs.lstatSync(file);need(st.isFile()&&st.uid===501&&st.nlink===1&&st.size>=0&&st.size<=limit&&fs.realpathSync(file)===file)
  const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK)
  try{need(same(identity(st),identity(fs.fstatSync(fd))));const digest=createHash('sha256'),b=Buffer.alloc(64*1024);let total=0
    for(;;){const count=fs.readSync(fd,b,0,b.length,null);if(!count)break;total+=count;need(total<=st.size);digest.update(b.subarray(0,count))}
    need(total===st.size&&same(identity(st),identity(fs.fstatSync(fd)))&&same(identity(st),identity(fs.lstatSync(file))));return {size:total,sha256:digest.digest('hex'),mode:st.mode&0o7777,uid:st.uid,gid:st.gid,identity:identity(st)}
  }finally{fs.closeSync(fd)}
}
const ISO_SOURCE_HOLD_V2='bfc7776cddee218c593dc3b09c118b78c62d491cb1747ec43ddca91c3cb23562'
const ISO_GIT='/usr/bin/git',ISO_GH='/opt/homebrew/bin/gh',ISO_GH_REAL='/opt/homebrew/Cellar/gh/2.95.0/bin/gh'
const ISO_GIT_EXEC='/Applications/Xcode.app/Contents/Developer/usr/libexec/git-core'
const ISO_GIT_PATH='/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin'
// Native Git pre-push injects GIT_EXEC_PATH. The project hook deliberately
// unsets all repository-local variables, including GIT_DIR and GIT_PREFIX.
// Recognize ONLY the exact remaining system exec path in the ordinary main-push
// context of this physical W2 and actual direct C67 successor; derive placement
// using fixed safe Git and keep the same fixed child environment.
const ISO_HOOK_ENV_KEYS=['GIT_EXEC_PATH']
function validateIsolatedHookContextShape(env,cwd,actualSha){
  const ownerRoot=path.join(path.dirname(ISO_Q),'worktrees/dot-release-c67-ua')
  const keys=Object.keys(env).filter(key=>['GIT_DIR','GIT_EXEC_PATH','GIT_PREFIX'].includes(key.toUpperCase())).sort()
  need(same(keys,ISO_HOOK_ENV_KEYS)&&cwd===ownerRoot&&env.GIT_EXEC_PATH===ISO_GIT_EXEC&&hex(actualSha,40)&&actualSha!==SKIPPED&&env.MT_PRE_PUSH_REQUIRED==='1'&&env.MT_PRE_PUSH_RANGES===`\n${SKIPPED} ${SKIPPED} ${actualSha}`)
}
function verifyActualIsolatedHookContext(env,safe){
  const cwd=process.cwd(),ownerRoot=path.join(path.dirname(ISO_Q),'worktrees/dot-release-c67-ua'),common=path.join(ISO_Q,'.git'),gitdir=path.join(common,'worktrees/dot-release-c67-ua')
  // Before any Git execution, reject residual local overrides: the ordinary
  // project hook already unsets them. Fixed Git derives both exact paths.
  need(cwd===ownerRoot&&env.GIT_EXEC_PATH===ISO_GIT_EXEC&&!Object.keys(env).some(key=>['GIT_DIR','GIT_PREFIX'].includes(key.toUpperCase())))
  for(const p of [ownerRoot,ISO_Q,common,gitdir]){const st=fs.lstatSync(p);need(st.isDirectory()&&!st.isSymbolicLink()&&st.uid===501&&st.gid===20&&fs.realpathSync(p)===p)}
  const owned=(file,limit=1024)=>{const st=fs.lstatSync(file);need(st.isFile()&&st.uid===501&&st.gid===20&&st.nlink===1&&fs.realpathSync(file)===file);const data=readStable(file,limit);need(same(identity(st),identity(fs.lstatSync(file))));return data.toString('utf8')}
  need(owned(path.join(ownerRoot,'.git'))===`gitdir: ${gitdir}\n`&&owned(path.join(gitdir,'commondir'))==='../..\n'&&owned(path.join(gitdir,'gitdir'))===`${ownerRoot}/.git\n`)
  const call=args=>{try{return execFileSync(ISO_GIT,args,{cwd:ownerRoot,env:safe,stdio:['ignore','pipe','pipe'],timeout:20000,maxBuffer:16384}).toString('utf8').trim()}catch{need(false)}}
  need(call(['rev-parse','--path-format=absolute','--git-dir'])===gitdir&&call(['rev-parse','--path-format=absolute','--git-common-dir'])===common&&call(['--exec-path'])===ISO_GIT_EXEC)
  const actualSha=call(['rev-parse','HEAD']);validateIsolatedHookContextShape(env,cwd,actualSha)
  need(call(['rev-parse','HEAD^'])===SKIPPED&&owned(path.join(gitdir,'HEAD'))===actualSha+'\n')
  const token=call(['rev-parse','--verify','refs/worktree/release-owner']);need(hex(token,40)&&owned(path.join(gitdir,'refs/worktree/release-owner'))===token+'\n')
  isoNoPath(path.join(gitdir,'refs/worktree/release-busy'))
  need(call(['rev-parse','HEAD'])===actualSha&&owned(path.join(gitdir,'HEAD'))===actualSha+'\n'&&owned(path.join(gitdir,'refs/worktree/release-owner'))===token+'\n')
  isoNoPath(path.join(gitdir,'refs/worktree/release-busy'))
  // All existing origin, transport binary, remote owner, fresh observation,
  // source and object checks still execute in their callers. This admits only
  // the exact remaining native Git exec-path metadata, never a caller's Git control override.
}

function isoGitSafeEnvironment(env){
  // Deliberately do not spread env. Input is inspected only to reject controls
  // that would also alter ordinary Git commands run by the release wrapper.
  const pager=v=>['','cat','less'].includes(v),hookContext=Object.keys(env).some(key=>ISO_HOOK_ENV_KEYS.includes(key.toUpperCase()))
  for(const key of Object.keys(env)){
    const upper=key.toUpperCase()
    if(upper.startsWith('GIT_'))need((upper==='GIT_PAGER'&&pager(env[key]))||(upper==='GIT_OPTIONAL_LOCKS'&&env[key]==='0')||(hookContext&&ISO_HOOK_ENV_KEYS.includes(key)))
    if(upper.startsWith('GH_'))need((upper==='GH_PAGER'&&pager(env[key]))||(upper==='GH_PROMPT_DISABLED'&&env[key]==='1'))
    need(!/^(?:GITHUB_|CURL_|HTTP_PROXY$|HTTPS_PROXY$|ALL_PROXY$|NO_PROXY$|SSL_CERT_|DYLD_|LD_|XDG_|BASH_ENV$|BASH_FUNC_|BASHOPTS$|SHELLOPTS$|CDPATH$|ENV$|ZDOTDIR$|DEVELOPER_DIR$|SSH_ASKPASS|SUDO_ASKPASS|LESSOPEN$|LESSCLOSE$|PAGER$|NETRC$|ALL_PROXY$)/.test(upper))
  }
  if(Object.hasOwn(env,'MT_RELATED_MAX_WORKERS'))need(typeof env.MT_RELATED_MAX_WORKERS==='string'&&/^[1-4]$/.test(env.MT_RELATED_MAX_WORKERS))
  if(Object.hasOwn(env,'HOME'))need(env.HOME==='/Users/juliasavran')
  if(Object.hasOwn(env,'USER'))need(env.USER==='juliasavran')
  if(Object.hasOwn(env,'LOGNAME'))need(env.LOGNAME==='juliasavran')
  const safe={PATH:ISO_GIT_PATH,HOME:'/Users/juliasavran',USER:'juliasavran',LOGNAME:'juliasavran',SHELL:'/bin/sh',TMPDIR:'/private/tmp',LANG:'C',LC_ALL:'C',GIT_OPTIONAL_LOCKS:'0',GIT_NO_REPLACE_OBJECTS:'1',GIT_TERMINAL_PROMPT:'0',GIT_PAGER:'cat',GH_PAGER:'cat',GH_PROMPT_DISABLED:'1',GH_NO_UPDATE_NOTIFIER:'1',GH_NO_EXTENSION_UPDATE_NOTIFIER:'1'}
  if(hookContext)verifyActualIsolatedHookContext(env,safe)
  return safe
}
// Native Git prepends its actual active Xcode exec directory to the hook
// PATH. Only the exact authenticated system symlink may precede /usr/bin/git
// in the already verified project hook. All isolated calls remain /usr/bin/git
// with the same fixed child environment; no arbitrary first PATH executable.
const ISO_NATIVE_GIT_LINK=path.join(ISO_GIT_EXEC,'git')
const ISO_NATIVE_GIT_REAL='/Applications/Xcode.app/Contents/Developer/usr/bin/git'
const ISO_NATIVE_GIT_SHA256='5a2701e55d3e440d1dea1ede8a5444eebdcd238fc620f205fe2b7b43269ddc65'
function validateIsolatedNativeGitPathShape(v){
  need(exact(v,['verifiedHook','file','real','link','linkUid','linkGid','linkMode','linkCount','targetUid','targetGid','targetMode','targetCount','targetSize','digest'])&&v.verifiedHook===true&&v.file===ISO_NATIVE_GIT_LINK&&v.real===ISO_NATIVE_GIT_REAL&&v.link==='../../bin/git'&&v.linkUid===0&&v.linkGid===0&&v.linkMode===0o755&&v.linkCount===1&&v.targetUid===0&&v.targetGid===0&&v.targetMode===0o755&&v.targetCount===1&&v.targetSize===3838240&&v.digest===ISO_NATIVE_GIT_SHA256)
}
function verifyActualNativeHookGitPath(file,real,st,verifiedHook){
  need(verifiedHook===true&&file===ISO_NATIVE_GIT_LINK&&real===ISO_NATIVE_GIT_REAL&&st.isSymbolicLink())
  const dirs=['/Applications/Xcode.app','/Applications/Xcode.app/Contents','/Applications/Xcode.app/Contents/Developer','/Applications/Xcode.app/Contents/Developer/usr',path.dirname(ISO_NATIVE_GIT_REAL),path.dirname(ISO_GIT_EXEC),ISO_GIT_EXEC]
  const before=dirs.map(p=>{const s=fs.lstatSync(p);need(s.isDirectory()&&!s.isSymbolicLink()&&s.uid===0&&s.gid===0&&(s.mode&0o7777)===0o755&&fs.realpathSync(p)===p);return identity(s)})
  const target=fs.lstatSync(real);need(target.isFile()&&fs.realpathSync(real)===real)
  const link=fs.readlinkSync(file),digest=hash(readStable(real,4*1024*1024))
  validateIsolatedNativeGitPathShape({verifiedHook,file,real,link,linkUid:st.uid,linkGid:st.gid,linkMode:st.mode&0o7777,linkCount:st.nlink,targetUid:target.uid,targetGid:target.gid,targetMode:target.mode&0o7777,targetCount:target.nlink,targetSize:target.size,digest})
  need(same(identity(st),identity(fs.lstatSync(file)))&&fs.readlinkSync(file)===link&&fs.realpathSync(file)===real&&same(identity(target),identity(fs.lstatSync(real)))&&same(before,dirs.map(p=>identity(fs.lstatSync(p)))))
}
function verifyActualGitPath(env,verifiedHook){
  need(typeof env.PATH==='string'&&env.PATH.length<=8192);let found=false
  for(const dir of env.PATH.split(':')){need(dir&&path.isAbsolute(dir));const file=path.join(dir,'git');let st;try{st=fs.lstatSync(file)}catch(e){if(e.code==='ENOENT')continue;throw e}
    if(!st.isFile()&&!st.isSymbolicLink())continue;const real=fs.realpathSync(file),target=fs.lstatSync(real);if(!target.isFile()||!(target.mode&0o111))continue
    if(verifiedHook)verifyActualNativeHookGitPath(file,real,st,verifiedHook);else need(real===ISO_GIT)
    found=true;break}
  need(found)
}
// The native preflight parent has an authenticated Git injection. Its test
// children intentionally do not receive the runner-only MT range controls.
// Derive the ordinary non-hook environment from that exact parent, never
// treat a partial or forged native context as ordinary Git.
function isolatedChildPath(value){
  need(typeof value==='string'&&value.length<=8192)
  const dirs=value.split(':');need(dirs.length>1&&dirs.every(d=>d&&path.isAbsolute(d))&&dirs.filter(d=>d===ISO_GIT_EXEC).length===1)
  // npm adds non-Git bin directories before the native injection; the
  // authenticated parent PATH verifier already proves its first executable.
  return dirs.filter(d=>d!==ISO_GIT_EXEC).join(':')
}
function prepareIsolatedGuardChildEnvironment(env){
  const child={...env},ownerRoot=path.join(path.dirname(ISO_Q),'worktrees/dot-release-c67-ua')
  if(process.cwd()!==ownerRoot||!Object.keys(env).some(key=>ISO_HOOK_ENV_KEYS.includes(key.toUpperCase())))return child
  isoGitSafeEnvironment(env);verifyActualGitPath(env,true)
  child.PATH=isolatedChildPath(env.PATH);delete child.GIT_EXEC_PATH
  verifyActualGitPath(child,false)
  return child
}
function isoGit(root,args,opts={}){
  const env=isoGitSafeEnvironment(process.env);verifyActualGitPath(process.env,process.env.GIT_EXEC_PATH===ISO_GIT_EXEC)
  try{return execFileSync(ISO_GIT,args,{cwd:root,env,stdio:['ignore','pipe','pipe'],timeout:opts.timeout||20000,maxBuffer:opts.maxBuffer||32*1024*1024}).toString('utf8').trim()}catch{need(false)}
}
function validateIsolatedEffectiveConfig(config){
  const rows=config.split('\0').filter(Boolean).map(row=>{const i=row.indexOf('\n');need(i>0);return {key:row.slice(0,i).toLowerCase(),value:row.slice(i+1)}}),by=new Map()
  // Exact allowlist, not a blacklist of known transport settings. No unknown
  // http.* (including curloptResolve), trace.*, URL rewrite, includes, custom
  // shell/filter/fsmonitor, protocol, partial-object or credential commands.
  const fixed={'init.defaultbranch':'main','core.repositoryformatversion':'0','core.filemode':'true','core.bare':'false','core.logallrefupdates':'true','core.ignorecase':'true','core.precomposeunicode':'true','core.hookspath':'githooks','remote.origin.url':'https://github.com/kelios/metravel2.git','remote.origin.fetch':'+refs/heads/main:refs/remotes/origin/main','http.followredirects':'false','http.sslverify':'true','branch.main.remote':'origin','branch.main.merge':'refs/heads/main','maintenance.auto':'false','gc.auto':'0'}
  const scoped=['credential.https://github.com.helper','credential.https://gist.github.com.helper'],knownHelper='!/opt/homebrew/bin/gh auth git-credential'
  for(const {key,value} of rows){
    need(key.length<=256&&value.length<=512&&!Array.from(value,ch=>ch.charCodeAt(0)).some(code=>code<=31||code===127));if(!by.has(key))by.set(key,[]);by.get(key).push(value)
    if(Object.hasOwn(fixed,key))need(value===fixed[key])
    else if(key==='user.name'||key==='user.email')need(value.trim()===value&&value.length>0&&(key!=='user.email'||/^[^\s@]+@[^\s@]+$/.test(value)))
    else if(key==='credential.helper')need(value==='osxkeychain')
    else if(scoped.includes(key))need(value===''||value===knownHelper)
    else need(false)
  }
  for(const [key,values] of by)if(scoped.includes(key))need(same(values,['',knownHelper]));else need(values.length===1)
  for(const key of ['core.repositoryformatversion','core.bare','core.hookspath','remote.origin.url','remote.origin.fetch','http.followredirects','credential.helper',scoped[0]])need(by.has(key))
  // Known system keychain fallback and exact GitHub scoped helper are the
  // observed ordinary local auth route; no token value is read/logged/copied.
  return by.get('remote.origin.url')[0]
}
function verifyIsolatedTransportBinaries(root){
  const binaries=[
    {path:ISO_GIT,uid:0,gid:0,mode:0o755,links:78,size:200560,sha256:'ed6f5284033aa2aae6a58427c25ba3ab119947b40365627b24e5d51a4b70a1cd'},
    {path:ISO_GH_REAL,uid:501,gid:80,mode:0o555,links:1,size:38265282,sha256:'798882434e7f6ae5846194191263ecc59d56bc201f13f016270f44cb4f34499e'},
    {path:path.join(ISO_GIT_EXEC,'git-remote-http'),uid:0,gid:0,mode:0o755,links:1,size:2364208,sha256:'22e120b8e34b73a1eaa5b57472bf48e915743fadc9b1a390b199eda3acf90374'},
    {path:path.join(ISO_GIT_EXEC,'git-credential-osxkeychain'),uid:0,gid:0,mode:0o755,links:1,size:2820144,sha256:'9216fcb05b4f949dfb38b64e51fc8ef1e8b0bf45f3c4627d28a0085edeac6173'},
  ]
  need(fs.realpathSync(ISO_GH)===ISO_GH_REAL&&fs.realpathSync(path.join(ISO_GIT_EXEC,'git-remote-https'))===path.join(ISO_GIT_EXEC,'git-remote-http')&&isoGit(root,['--exec-path'])===ISO_GIT_EXEC)
  for(const b of binaries){const s=fs.lstatSync(b.path);need(s.isFile()&&s.uid===b.uid&&s.gid===b.gid&&s.nlink===b.links&&(s.mode&0o7777)===b.mode&&s.size===b.size&&fs.realpathSync(b.path)===b.path);const fd=fs.openSync(b.path,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK)
    try{need(same(identity(s),identity(fs.fstatSync(fd))));const digest=createHash('sha256'),buf=Buffer.alloc(64*1024);let total=0;for(;;){const n=fs.readSync(fd,buf,0,buf.length,null);if(!n)break;total+=n;need(total<=s.size);digest.update(buf.subarray(0,n))}need(total===s.size&&digest.digest('hex')===b.sha256&&same(identity(s),identity(fs.fstatSync(fd)))&&same(identity(s),identity(fs.lstatSync(b.path))))}finally{fs.closeSync(fd)}
  }
}
function verifyIsolatedOrigin(root,expected){
  isoGitSafeEnvironment(process.env);verifyActualGitPath(process.env,process.env.GIT_EXEC_PATH===ISO_GIT_EXEC);verifyIsolatedTransportBinaries(root)
  need(isoOrigin(expected)&&validateIsolatedEffectiveConfig(isoGit(root,['config','--null','--list','--includes']))===expected)
  const fetch=isoGit(root,['remote','get-url','--all','origin']).split('\n'),push=isoGit(root,['remote','get-url','--push','--all','origin']).split('\n')
  need(same(fetch,[expected])&&same(push,[expected]))
}

function isoObjectPath(p){
  if(typeof p!=='string'||p.length>256||p.includes('\\'))return false
  return /^[a-f0-9]{2}\/[a-f0-9]{38}$/.test(p)||/^pack\/pack-[a-f0-9]{40}\.(?:pack|idx|rev|bitmap|mtimes|keep)$/.test(p)||/^pack\/(?:multi-pack-index|multi-pack-index-[a-f0-9]{40}\.bitmap)$/.test(p)||/^info\/(?:packs|commit-graph)$/.test(p)||/^info\/commit-graphs\/(?:commit-graph-chain|graph-[a-f0-9]{40}\.graph)$/.test(p)
}
function validateIsolatedObjectInventory(v){
  need(exact(v,['schema','task','canonical_root','source_sha','no_external_objects','entries','object_ids'])&&v.schema==='reviewed-c67-ua-isolated-object-files-v2'&&v.task===TASK&&v.canonical_root===ISO_Q&&v.source_sha===SKIPPED&&v.no_external_objects===true&&Array.isArray(v.entries)&&v.entries.length>0&&v.entries.length<=ISO_OBJECT_COUNT_MAX&&Array.isArray(v.object_ids)&&v.object_ids.length>0&&v.object_ids.length<=ISO_OBJECT_COUNT_MAX)
  let last='',total=0;for(const row of v.entries){need(exact(row,['path','size','sha256','mode','uid','gid'])&&isoObjectPath(row.path)&&row.path>last&&Number.isSafeInteger(row.size)&&row.size>=0&&row.size<=ISO_OBJECT_FILE_MAX&&hex(row.sha256)&&Number.isSafeInteger(row.mode)&&row.mode>=0&&row.mode<=0o777&&row.uid===501&&row.gid===20);last=row.path;total+=row.size;need(total<=ISO_OBJECT_TOTAL_MAX)}
  last='';for(const id of v.object_ids){need(hex(id,40)&&id>last);last=id}return v
}
function validateIsolatedObjectMetadata(p,m){need(isoObjectPath(p)&&m.regular===true&&m.symlink===false&&m.links===1&&m.uid===501&&m.gid===20&&Number.isSafeInteger(m.size)&&m.size>=0&&m.size<=ISO_OBJECT_FILE_MAX&&m.realpath_exact===true)}
function isoCollectObjectLayout(objects,withHash){
  const base=path.join(objects.common_git_dir,'objects'),files=[],dirs=[];let total=0,visited=0
  const walk=(dir,rel)=>{
    const st=fs.lstatSync(dir);need(st.isDirectory()&&!st.isSymbolicLink()&&st.uid===501&&st.gid===20&&fs.realpathSync(dir)===dir);dirs.push([rel,identity(st)])
    for(const name of fs.readdirSync(dir).sort()){need(++visited<=ISO_OBJECT_COUNT_MAX+512);const p=path.join(dir,name),r=rel?`${rel}/${name}`:name,s=fs.lstatSync(p)
      if(s.isDirectory()){
        need((!rel&&(/^[a-f0-9]{2}$/.test(name)||['pack','info'].includes(name)))||(rel==='info'&&name==='commit-graphs'));walk(p,r)
      }else{
        validateIsolatedObjectMetadata(r,{regular:s.isFile(),symlink:s.isSymbolicLink(),links:s.nlink,uid:s.uid,gid:s.gid,size:s.size,realpath_exact:fs.realpathSync(p)===p});total+=s.size;need(total<=ISO_OBJECT_TOTAL_MAX)
        const row=withHash?isoReadStableDigest(p,ISO_OBJECT_FILE_MAX):null;if(row)need(same(row.identity,identity(s)))
        files.push({path:r,size:s.size,mode:s.mode&0o7777,uid:s.uid,gid:s.gid,identity:identity(s),...(row?{sha256:row.sha256}:{})})
      }
    }
    need(same(identity(st),identity(fs.lstatSync(dir))))
  }
  walk(base,'');return {files:files.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0),dirs:dirs.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0)}
}
function verifyIsolatedLinkedMetadata(root,objects,owner){
  const common=objects.common_git_dir,deployGit=path.join(common,'worktrees/deploy-prod')
  function owned(file){const st=fs.lstatSync(file);need(st.isFile()&&st.uid===501&&st.gid===20&&st.nlink===1&&fs.realpathSync(file)===file);const b=readStable(file,1024*1024);need(same(identity(st),identity(fs.lstatSync(file))));return b.toString('utf8')}
  for(const dir of [common,path.join(common,'worktrees'),objects.owner_git_dir,deployGit])need(fs.lstatSync(dir).isDirectory()&&fs.realpathSync(dir)===dir)
  owned(path.join(common,'config'));owned(path.join(common,'HEAD'))
  for(const [checkout,gitdir] of [[owner.new_owner_worktree,objects.owner_git_dir],[root,deployGit]]){
    need(owned(path.join(checkout,'.git'))===`gitdir: ${gitdir}\n`&&owned(path.join(gitdir,'commondir'))==='../..\n'&&owned(path.join(gitdir,'gitdir'))===`${checkout}/.git\n`);owned(path.join(gitdir,'HEAD'))
    need(isoGit(checkout,['rev-parse','--path-format=absolute','--git-dir'])===gitdir&&isoGit(checkout,['rev-parse','--path-format=absolute','--git-common-dir'])===common&&isoGit(checkout,['rev-parse','HEAD'])===head(root))
  }
  need(owned(path.join(objects.owner_git_dir,'refs/worktree/release-owner'))===`${owner.new_owner_token}\n`&&isoGit(ISO_Q,['rev-parse','HEAD'])===head(root)&&isoGit(ISO_Q,['status','--porcelain'])==='')
  // Frozen scratch Q had /dev/null hooks; release must use ordinary tracked
  // executable C67 hooks at all three real source roots, never a no-op path.
  for(const checkout of [ISO_Q,owner.new_owner_worktree,root])for(const [name,blob] of [['pre-commit','f6b7fae15d9767dacc1728ede10c4d960aedc65a'],['pre-push','7b9e55e86d2a9bf092354acb37515acb084a417e']]){
    const file=path.join(checkout,'githooks',name),st=fs.lstatSync(file);need(st.isFile()&&st.uid===501&&st.nlink===1&&(st.mode&0o111)!==0&&fs.realpathSync(file)===file&&isoGit(checkout,['hash-object','--no-filters',file])===blob&&same(identity(st),identity(fs.lstatSync(file))))
  }
}
// An actual ordinary deployment creates exactly one live busy token after
// committing the candidate. Keep dry-run absence valid, but admit only the
// owner worktree's exact remote-matching parentless empty-tree marker for this
// candidate. No arbitrary unreachable objects become reachable by this rule.
function verifyIsolatedLiveBusy(root,objects,owner,busy){
  const local=path.join(objects.owner_git_dir,'refs/worktree/release-busy')
  if(busy===undefined){isoNoPath(local);return []}
  need(hex(busy,40)&&busy!==owner.new_owner_token&&busy!==head(root))
  const st=fs.lstatSync(local);need(st.isFile()&&st.uid===501&&st.gid===20&&st.nlink===1&&fs.realpathSync(local)===local)
  need(readStable(local,1024).toString('utf8')===busy+'\n'&&same(identity(st),identity(fs.lstatSync(local))))
  need(isoGit(owner.new_owner_worktree,['rev-parse','--verify','refs/worktree/release-busy'])===busy)
  // These are the exact ordinary C67 production wrapper and queue creator;
  // the existing linked-metadata check additionally verifies the push hook.
  for(const [name,blob] of [['scripts/deploy-prod.sh','c1820a2cbb141ab34eec3ab86a78ac3a9423a68e'],['scripts/release-queue.js','21479b21928ba611955d6ca7c8dfcc270ad970a6']]){
    const f=path.join(owner.new_owner_worktree,name),s=fs.lstatSync(f)
    need(s.isFile()&&s.uid===501&&s.nlink===1&&fs.realpathSync(f)===f&&isoGit(owner.new_owner_worktree,['hash-object','--no-filters',f])===blob&&same(identity(s),identity(fs.lstatSync(f))))
  }
  const lines=isoGit(root,['cat-file','-p',busy]).split('\n')
  // An ordinary commit-tree marker has no parent, no file tree or signature,
  // and a one-line operation followed by a fresh UUID v4 generated by queue.
  need(isoGit(root,['cat-file','-t',busy])==='commit'&&lines.length===7&&lines[0]==='tree 4b825dc642cb6eb9a060e54bf8d69288fbee4904'&&/^author [^<>\n]+ <[^<>\n]+> \d+ [+-]\d{4}$/.test(lines[1])&&/^committer [^<>\n]+ <[^<>\n]+> \d+ [+-]\d{4}$/.test(lines[2])&&lines[3]===''&&lines[4]==='выкат web '+head(root).slice(0,9)&&lines[5]===''&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(lines[6]))
  need(isoGit(root,['rev-list','--parents','-n','1',busy])===busy)
  return [busy]
}
function verifyIsolatedObjectClosure(root,objects,baseline,owner,busy){
  validateIsolatedObjectInventory(baseline)
  const first=isoCollectObjectLayout(objects,true),by=new Map(first.files.map(f=>[f.path,f]))
  for(const row of baseline.entries){const live=by.get(row.path);need(live&&same(row,Object.fromEntries(Object.entries(live).filter(([k])=>k!=='identity'))))}
  // Exact immutable admitted object IDs plus only new objects reachable from
  // the exact current candidate and actual unique release-owner token.
  need(isoGit(ISO_Q,['for-each-ref','--format=%(refname)','refs/replace'])==='');isoNoPath(path.join(objects.common_git_dir,'info/grafts'))
  const ids=text=>text?text.split('\n').map(s=>{need(hex(s,40));return s}):[]
  const actual=ids(isoGit(ISO_Q,['cat-file','--batch-all-objects','--unordered','--batch-check=%(objectname)'],{timeout:120000}));need(actual.length<=ISO_OBJECT_COUNT_MAX&&new Set(actual).size===actual.length)
  const liveBusy=verifyIsolatedLiveBusy(root,objects,owner,busy);const expected=new Set([...baseline.object_ids,...ids(isoGit(root,['rev-list','--objects','--no-object-names',head(root),owner.new_owner_token,...liveBusy],{timeout:120000}))]);need(expected.size===actual.length&&actual.every(x=>expected.has(x)))
  // Git's own cryptographic object integrity and connectivity, no promisor/
  // alternate fallback, no use of replace refs. Status zero is mandatory.
  isoGit(ISO_Q,['fsck','--full','--strict','--no-reflogs'],{timeout:300000})
  const second=isoCollectObjectLayout(objects,false);need(same(first.dirs,second.dirs)&&same(first.files.map(({path,size,mode,uid,gid,identity})=>({path,size,mode,uid,gid,identity})),second.files))
}

const ISO_RAW_DRIVER="import sys,os,re,stat,pathlib,tempfile,hashlib,json\nhelper=sys.stdin.buffer.read(1024*1024)\nif hashlib.sha256(helper).hexdigest()!='2134ffe8b57fd316bf05cb8a351098879f5d57ff77044a8ffb751ec4eb4a4f50':raise RuntimeError('raw helper digest')\nns={'__name__':'reviewed_inventory_observation_only'};exec(compile(helper,'<exact reviewed inventory helper>','exec'),ns)\nP=pathlib.Path('/Users/juliasavran/PhpstormProjects/metravel2/node_modules');H=pathlib.Path('/Users/juliasavran/PhpstormProjects/.s49-fe5519-frozen.amR5E8/worktree/node_modules')\ndef sig(s):return (s.st_dev,s.st_ino,s.st_uid,s.st_gid,s.st_mode,s.st_nlink,s.st_size,s.st_mtime_ns,s.st_ctime_ns)\ndef need(ok):\n if not ok:raise RuntimeError('retained raw tree drift')\ndef digest_file(p,st):\n h=hashlib.sha256();count=0\n fd=os.open(p,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)\n with os.fdopen(fd,'rb') as f:\n  need(sig(os.fstat(f.fileno()))==sig(st))\n  while True:\n   b=f.read(1024*1024)\n   if not b:break\n   count+=len(b);need(count<=st.st_size);h.update(b)\n  need(count==st.st_size and sig(os.fstat(f.fileno()))==sig(st))\n need(sig(p.lstat())==sig(st));return h.hexdigest()\ndef full_historical(root):\n out=hashlib.sha256();count=0;total=0;before=root.lstat();need(stat.S_ISDIR(before.st_mode) and root.resolve()==root and (before.st_dev,before.st_ino,before.st_uid,before.st_gid,stat.S_IMODE(before.st_mode))==(16777234,88447292,501,0,0o755))\n def walk(p):\n  nonlocal count,total\n  st=p.lstat();m=st.st_mode;rel=p.relative_to(root).as_posix();count+=1;need(count<=250000)\n  if stat.S_ISDIR(m):kind='d';data=None;need(p.resolve()==p)\n  elif stat.S_ISREG(m):\n   kind='f';need(p.resolve()==p and 0<=st.st_size<=1024*1024*1024);total+=st.st_size;need(total<=24*1024*1024*1024);data=[st.st_size,digest_file(p,st)]\n  elif stat.S_ISLNK(m):\n   kind='l';target=os.readlink(p);need(not os.path.isabs(target) and (p.parent/target).resolve().is_relative_to(root));data=target\n  else:raise RuntimeError('unsupported retained node')\n  row=[rel,kind,stat.S_IMODE(m),st.st_uid,st.st_gid,st.st_nlink,data];out.update((json.dumps(row,ensure_ascii=True,separators=(',',':'))+'\\n').encode())\n  if kind=='d':\n   for child in sorted(p.iterdir(),key=lambda z:z.name):walk(child)\n  need(sig(p.lstat())==sig(st))\n walk(root);need(sig(root.lstat())==sig(before));return {'sha256':out.hexdigest(),'paths':count,'file_bytes':total}\n# Temporary output exists only within an exclusive private OS temp directory;\n# source dependencies are read-only and no repository file is written.\nwith tempfile.TemporaryDirectory(prefix='s49-iso-old-raw-',dir='/private/tmp') as d:\n t=pathlib.Path(d);a=ns['snapshot'](P,t/'inventory.jsonl',0);b=ns['target_snapshot'](P,t/'ua-targets.json',0);c=ns['cache_snapshot'](P,t/'generated-cache.json')\n need(a['identity']==[16777234,129737897,501,20]);out={'old_inventory_sha256':ns['sha'](t/'inventory.jsonl'),'old_targets_sha256':ns['sha'](t/'ua-targets.json'),'old_cache_sha256':ns['sha'](t/'generated-cache.json'),'historical_tree':full_historical(H)}\n print(json.dumps(out,separators=(',',':')))\n"
function validateFourthOldGeneratedProof(v,historical){
  validateIsolatedOldGeneratedCache(historical)
  need(exact(v,['schema','task','observed_at','root','historical_observation_sha256','historical_cache_sha256','current_cache_sha256','rows','eslint','writer','two_readbacks_match','writes_to_source'])&&v.schema==='reviewed-c67-old-generated-cache-continuation-v1'&&v.task===TASK&&Number.isFinite(Date.parse(v.observed_at))&&v.root===ISO_OLD&&v.historical_observation_sha256===ISO_OLD_CACHE_OBSERVATION&&v.historical_cache_sha256===ISO_OLD_CACHE_ACTUAL&&v.current_cache_sha256===TAR_FOURTH_OLD_CACHE&&v.two_readbacks_match===true&&v.writes_to_source===false)
  const expected=historical.rows.map(row=>row[0]===TAR_FRESH_ESLINT_FILE?[row[0],row[1],TAR_FOURTH_OLD_ESLINT]:row)
  need(same(v.rows,expected)&&hash(Buffer.from(JSON.stringify(v.rows)))===TAR_FOURTH_OLD_CACHE)
  const meta=x=>exact(x,['dev','ino','uid','gid','mode','size','mtime_ns','ctime_ns','sha256'])&&x.uid===501&&x.gid===20&&x.mode===0o644&&Number.isSafeInteger(x.dev)&&Number.isSafeInteger(x.ino)&&x.ino>0&&Number.isSafeInteger(x.size)&&x.size>0&&Number.isFinite(x.mtime_ns)&&Number.isFinite(x.ctime_ns)&&hex(x.sha256)
  need(meta(v.eslint)&&v.eslint.sha256===TAR_FOURTH_OLD_ESLINT&&v.eslint.size===155344)
  const w=v.writer;need(exact(w,['root','source_sha','command','pid','log','script','config','result'])&&w.root===path.join(path.dirname(ISO_P),'worktrees/s49-routefacts-4801-4852')&&w.source_sha===SKIPPED&&w.command==='npm run check:fast'&&w.pid===75375&&meta(w.log)&&meta(w.script)&&meta(w.config)&&w.log.sha256==='d825ec10448e9a27a9bf3ad9b56f93a183b4d3d459629e5714280e7eaffb4556'&&w.script.sha256==='fa7ee259692a33560049c903c55fccc76989f6506e5d5c09ab4383ee6abc6fd1'&&w.config.sha256==='d507f91a2320c8a33a4fa6464a7229e31cdcd1356eab7246b59e73b1c89360ec'&&v.eslint.mtime_ns>=w.log.mtime_ns&&v.eslint.mtime_ns-w.log.mtime_ns<=10000000000)
  need(exact(w.result,['targets','cache_rows','results_zero','cache_used_for_acceptance'])&&w.result.results_zero===true&&w.result.cache_used_for_acceptance===false&&Array.isArray(w.result.targets)&&w.result.targets.length===32&&new Set(w.result.targets).size===32&&same(w.result.targets.slice().sort(),w.result.cache_rows.slice().sort()))
}
function verifyFourthOldGeneratedProof(canonical,load){
  const read=(d,max=1024*1024)=>isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',d),d,max)
  const v=load(TAR_FOURTH_OLD_PROOF);validateFourthOldGeneratedProof(v,load(ISO_OLD_CACHE_OBSERVATION));validateIsolatedIndependent(load(TAR_FOURTH_OLD_REVIEW),'old-generated-cache',TAR_FOURTH_OLD_PROOF)
  for(const meta of [v.eslint,v.writer.log,v.writer.script,v.writer.config])need(read(meta.sha256).length===meta.size)
  const live=isoReadStableDigest(path.join(ISO_OLD,TAR_FRESH_ESLINT_FILE),1024*1024);need(live.sha256===TAR_FOURTH_OLD_ESLINT&&live.size===v.eslint.size)
}
function verifyIsolatedRawRuntime(canonical,raw,tar=false){
  const dir=path.join(canonical,'.codex-temp/deploy/dependency-transitions'),helper=isoReadOwned(path.join(dir,ISO_INVENTORY_HELPER),ISO_INVENTORY_HELPER,1024*1024)
  let observed;try{observed=json(execFileSyncWithStdin('/usr/bin/python3',['-I','-B','-c',ISO_RAW_DRIVER],{input:helper,cwd:'/private/tmp',stdio:['pipe','pipe','pipe'],timeout:300000,maxBuffer:16384}))}catch{need(false)}
  need(exact(observed,['old_inventory_sha256','old_targets_sha256','old_cache_sha256','historical_tree'])&&observed.old_inventory_sha256===raw.old_inventory_sha256&&observed.old_targets_sha256===raw.old_targets_sha256&&observed.old_cache_sha256===(tar?TAR_FOURTH_OLD_CACHE:raw.old_cache_sha256)&&same(observed.historical_tree,raw.historical_tree))
}

// An actual V8 receipt is independently reviewed raw comparison of the
// retained UA-only install and a fresh frozen UA+tar install. The only omitted
// subtree in comparison is exact top-level tar; no normalization/advisory bypass.
function verifyExactTarMembers(deps,rows,version){
  const root=path.join(deps,'tar'),seen=[]
  need(Array.isArray(rows)&&rows.length>0&&rows.length<=4096)
  const expected=new Map();let last=''
  for(const row of rows){
    need(exact(row,['path','sha256','size','mode'])&&typeof row.path==='string'&&row.path>last&&row.path.split('/').every(p=>p&&p!=='.'&&p!=='..'&&/^[A-Za-z0-9._+@=-]+$/.test(p))&&hex(row.sha256)&&Number.isSafeInteger(row.size)&&row.size>=0&&row.size<=32*1024*1024&&Number.isSafeInteger(row.mode)&&row.mode>=0&&row.mode<=0o777);last=row.path;expected.set(row.path,row)
  }
  function walk(dir){
    const s=fs.lstatSync(dir);need(s.isDirectory()&&!s.isSymbolicLink()&&s.uid===501&&fs.realpathSync(dir)===dir)
    for(const entry of fs.readdirSync(dir).sort()){
      const f=path.join(dir,entry),st=fs.lstatSync(f)
      if(st.isDirectory())walk(f)
      else{const name=path.relative(root,f),r=expected.get(name);need(r&&st.isFile()&&!st.isSymbolicLink()&&st.size===r.size&&(st.mode&0o777)===r.mode);isoReadOwned(f,r.sha256,32*1024*1024);seen.push(name)}
    }
    need(same(identity(s),identity(fs.lstatSync(dir))))
  }
  walk(root);need(same(seen.sort(),[...expected.keys()]))
  const pkg=json(isoReadOwned(path.join(root,'package.json'),expected.get('package.json').sha256));need(pkg.name==='tar'&&pkg.version===version)
}
function verifyTarContinuation(canonical,r,receipt,privateRecord){
  need(isTarTransition(r)&&exact(receipt,['schema','task','status','prior_lock','final_lock','prior_integrity','final_integrity','retained_root','retained_meta','final_root','final_meta','prior_inventory_sha256','final_inventory_sha256','non_tar_inventory_sha256','prior_targets_sha256','final_targets_sha256','prior_cache_sha256','final_cache_sha256','only_tar_payload_changed','no_normalization','tarball_integrity','tarball_sha1','retained_tar_members','final_tar_members','install_log','install_exit','audit_log','audit_exit','manifest_lock','independent_review_sha256'])
    &&receipt.schema==='reviewed-c67-ua-tar-frozen-continuation-v1'&&receipt.task===TASK&&receipt.status==='PASS_ACTUAL_FROZEN_INSTALL_ONLY'&&receipt.prior_lock===NEW_LOCK&&receipt.final_lock===TAR_FINAL_LOCK&&receipt.prior_integrity===V3B_NEW_INTEGRITY&&receipt.final_integrity===TAR_FINAL_INTEGRITY&&receipt.retained_root===TAR_RETAINED_ROOT&&receipt.final_root===ISO_NEW&&same(receipt.retained_meta,ISO_INSTALLS.new)&&same(receipt.final_meta,actualInstallRoots(r).new)&&receipt.prior_inventory_sha256===V3B_CANDIDATE_INVENTORY&&receipt.final_inventory_sha256===TAR_FINAL_INVENTORY&&hex(receipt.non_tar_inventory_sha256)&&receipt.prior_targets_sha256==='38ca49a229fb85e6cdb9ef4f5ce2190e34df579dd87e4eba4c5a89509b62c7e3'&&receipt.final_targets_sha256===TAR_FINAL_TARGETS&&receipt.prior_cache_sha256==='4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945'&&receipt.final_cache_sha256===TAR_FINAL_CACHE&&receipt.only_tar_payload_changed===true&&receipt.no_normalization===true&&receipt.tarball_integrity===TAR_PACKAGE_INTEGRITY&&receipt.tarball_sha1==='a1a226d95508c0e7ffa03647639ce99b29280abc')
  const retained=isoDirectory(TAR_RETAINED_ROOT,ISO_INSTALLS.new);isoReadOwned(path.join(TAR_RETAINED_ROOT,'.yarn-integrity'),V3B_NEW_INTEGRITY,16*1024*1024)
  verifyExactTarMembers(TAR_RETAINED_ROOT,receipt.retained_tar_members,'8.1.7');verifyExactTarMembers(ISO_NEW,receipt.final_tar_members,'8.2.2')
  const dir=path.join(canonical,'.codex-temp/deploy/dependency-transitions'),load=k=>isoReadOwned(path.join(dir,receipt[k]),receipt[k]).toString('utf8')
  need(load('install_exit')==='0\n'&&load('audit_exit')==='0\n'&&load('manifest_lock')===PACKAGE+'  package.json\n'+TAR_FINAL_LOCK+'  yarn.lock\n'+AUDIT+'  scripts/yarn-audit-accepted.json\n'+TAR_FINAL_INTEGRITY+'  node_modules/.yarn-integrity\n')
  const il=load('install_log'),al=load('audit_log');need(il.startsWith('yarn install v1.22.22\n')&&il.includes('Applying patches...')&&/Done in [0-9.]+s\.\s*$/.test(il)&&al.startsWith('yarn run v1.22.22\n$ node scripts/yarn-audit-high.js\n')&&al.split('\n').filter(l=>/^yarn audit: OK \(high\/critical: 0, moderate: \d+, low: \d+\)$/.test(l)).length===1&&/Done in [0-9.]+s\.\s*$/.test(al))
  validateIsolatedIndependent(privateRecord(receipt.independent_review_sha256),'tar-continuation',hash(Buffer.from(JSON.stringify(stable(Object.fromEntries(Object.entries(receipt).filter(([k])=>k!=='independent_review_sha256')))))))
  const integrity=json(isoReadOwned(path.join(ISO_NEW,'.yarn-integrity'),TAR_FINAL_INTEGRITY,16*1024*1024));need(integrity.lockfileEntries['tar@^8.1.7']===TAR_PACKAGE_URL)
  need(same(identity(retained),identity(fs.lstatSync(TAR_RETAINED_ROOT))))
}
// A missed independently reviewed observation window cannot be represented by
// same-owner continuity. Keep V13 historical; admit only a NEW, fresh,
// independently reviewed current-state observation of all exact scopes.
// This source template is intentionally HOLD until the actual reviewed digest.
const TAR_FRESH_EPOCH='83fe882f51f536ad62fdd2431fc4c9b157e18deb37d8a0a17d5fad6de7d4f9f2'
const TAR_FRESH_BACKEND_SHA='3a4ffda96a7688fff7e0e24befd0112a6ecdfd5c'
const TAR_FRESH_COLLECTOR='79441dd74785df328c11dfc747217c3adf96010d8c0cf12978809899e42dd4d5'
const TAR_FRESH_OBJECT_COLLECTOR='19967ba7a5b3e42c7306520ec2e6975c8a78457bfd0cc9ac4f59219433a1f22a'
const TAR_FRESH_V13_INVENTORY='8dfe5d93a7bfe1f4604a3b6e981f0ef64f3052033ca53e4664bc64ce8eae7c8f'
const TAR_FRESH_V13_MANIFEST='a5b4f071a3b3fbf2e877827712bf23f21b1a6303a62002697ea7fdb8b53f0e10'
const TAR_FRESH_BASE_SHA='b3eb350ca034072fbc679f24bf5c9d1bd4f331fe'
const TAR_FRESH_BASE_TREE='75e8b1f37f20f2a09204a05773288c7bb4f312443621fca9a8c2a23454305810'
const TAR_FRESH_CHANGED=['__tests__/scripts/reviewedNumericC67UaRecovery.test.ts','config/granular-numeric-policy.json','config/reviewed-numeric-dependency-transition.json','docs/GRANULAR_NUMERIC_RELEASE.md','scripts/lib/reviewedNumericC67UaRecovery.js']
const TAR_FRESH_RAW_KEYS=['old_inventory_sha256','old_targets_sha256','old_cache_sha256','historical_tree','old_integrity_sha256','historical_integrity_sha256','new_inventory_sha256','new_targets_sha256','new_cache_sha256','new_integrity_sha256']
// Generated cache is not installed dependency payload. V13 began with an
// independently observed absent cache. Its ordinary lint and Metro writers
// created exactly the two observed files. Keep the old empty observation and
// admit only this separately reviewed intermediate current observation.
const TAR_FRESH_GENERATED_PROOF='dc9c19f81ef5ce34ec538dc3fcb9c59a0d603b31b79232a6a4eefa7c15daa6eb'
const TAR_FRESH_GENERATED_CACHE='2d08943cd49c9979e70ddbd86ef6242284e9932472599870ecd67d961ded7372'
const TAR_FRESH_ESLINT_FILE='.cache/eslint/check-fast/.eslintcache'
const TAR_FRESH_METRO_FILE='.cache/metravel-metro-cache-inputs/066334dc049486a3.json'
const TAR_FRESH_ESLINT_ORIGINAL='0859ef4d3bd54774e79df2ec97c130b5533d7107e607eb59b2d5abc74548d598'
const TAR_FRESH_METRO_ORIGINAL='52e196166a225a7b661ae29b1c6476da0bbd660e51e4623e8474f233180efd54'
const TAR_FRESH_ESLINT_VALIDATION='c3957e08877a2ded9e071aa9c0834cbe9365675055e46d6883f06534ba965e97'
const TAR_FRESH_METRO_VALIDATION='a2f29a35a64b9598447299b876d57962b1475aa09b4ef8683371b15a24ae6a25'
const TAR_FRESH_CACHE_ROWS=[['.cache/eslint','d',null],['.cache/eslint/check-fast','d',null],[TAR_FRESH_ESLINT_FILE,'f',TAR_FRESH_ESLINT_ORIGINAL],['.cache/metravel-metro-cache-inputs','d',null],[TAR_FRESH_METRO_FILE,'f',TAR_FRESH_METRO_ORIGINAL]]
function validateFreshGeneratedProof(v){
  need(exact(v,['schema','task','source','old_cache_sha256','new_cache_sha256','rows','files','logs','writers','status'])&&v.schema==='reviewed-c67-fresh-generated-cache-observation-v1'&&v.task===TASK&&v.source===TAR_FRESH_BASE_SHA&&v.status==='PRELIMINARY_ACTUAL_ONLY'&&v.old_cache_sha256===TAR_FINAL_CACHE&&v.new_cache_sha256===TAR_FRESH_GENERATED_CACHE&&same(v.rows,TAR_FRESH_CACHE_ROWS)&&hash(Buffer.from(JSON.stringify(v.rows)))===TAR_FRESH_GENERATED_CACHE&&exact(v.files,['eslint','metro'])&&exact(v.logs,['commit','canonical','assistant_on'])&&same(v.writers,{eslint:'fa7ee259692a33560049c903c55fccc76989f6506e5d5c09ab4383ee6abc6fd1',metro:'d2572ce374399f305bd4d156934d45a023bfa37d355dc4b941fa61cd690f71f6'}))
  for(const [kind,file,digest,size,validation,mtime] of [['eslint',TAR_FRESH_ESLINT_FILE,TAR_FRESH_ESLINT_ORIGINAL,3844,TAR_FRESH_ESLINT_VALIDATION,'1798631926470800159'],['metro',TAR_FRESH_METRO_FILE,TAR_FRESH_METRO_ORIGINAL,6531537,TAR_FRESH_METRO_VALIDATION,'1798632454086291104']])need(same(v.files[kind],{path:file,sha256:digest,size,uid:501,gid:20,mode:0o644,mtime_ns:mtime,validation_sha256:validation}))
  need(same(v.logs,{commit:{sha256:'7b9b9458e019b276a8ae17058504cca15869ad8dddaf5d3f1398cb8a37701b0b',mtime_ns:'1798631926501720443'},canonical:{sha256:'f204828e229cbe7a44d615c66b2a3bd853c6fb4c699c291e846a5d974251c4e9',mtime_ns:'1798632849328429272'},assistant_on:{sha256:'9523fb2debe21cf43c9ddb55efa857576753f7b4b7ea0cabf63a3153247c6b11',mtime_ns:'1798632849324227886'}}))
}
const TAR_FRESH_LINT_RUNTIME=`const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');const [root,cache,changedJson,currentSha,sourceHashesJson]=process.argv.slice(1);const sourceHashes=JSON.parse(sourceHashesJson);const h=b=>crypto.createHash('sha256').update(b).digest('hex');const bytes=fs.readFileSync(cache);assert.equal(h(bytes),currentSha);const dir=fs.mkdtempSync('/private/tmp/c67-reviewed-eslint-');try{const copy=path.join(dir,'cache');fs.writeFileSync(copy,bytes,{flag:'wx',mode:0o600});const expected=require(path.join(root,'scripts/run-fast-scope-checks.js')).getLintTargets(JSON.parse(changedJson)).sort();const entries=require(path.join(root,'node_modules/flatted')).parse(bytes.toString('utf8'));assert(Array.isArray(entries));assert.deepEqual(entries.map(row=>path.relative(root,row.key)).sort(),expected);assert(entries.every(row=>path.resolve(root,path.relative(root,row.key))===row.key&&row.key.startsWith(root+'/')));const ESLint=require(path.join(root,'node_modules/eslint')).ESLint;const lint=new ESLint({cwd:root,cache:false,cacheLocation:path.join(dir,'unused-lint-cache')});const Cache=require(path.join(root,'node_modules/eslint/lib/cli-engine/lint-result-cache.js'));const r=new Cache(copy,'metadata');(async()=>{try{const sourceMatches=()=>expected.every(p=>h(fs.readFileSync(path.join(root,p)))===sourceHashes[p]);assert(sourceMatches());const uncached=await lint.lintFiles(expected);assert.deepEqual(uncached.map(row=>path.relative(root,row.filePath)).sort(),expected);assert(uncached.every(row=>row.errorCount===0&&row.warningCount===0&&row.fatalErrorCount===0));for(const row of entries){const st=fs.lstatSync(row.key);assert(st.isFile());assert.equal(row.value.size,st.size);assert.equal(row.value.mtime,st.mtime.getTime());const result=r.getValidCachedLintResults(row.key,await lint.calculateConfigForFile(row.key));assert(result);assert.equal(result.errorCount,0);assert.equal(result.warningCount,0);assert.equal(result.fatalErrorCount,0)}assert(sourceMatches());assert.equal(h(fs.readFileSync(cache)),currentSha);process.stdout.write(JSON.stringify({validated:expected,uncached:uncached.map(row=>({path:path.relative(root,row.filePath),errors:row.errorCount,warnings:row.warningCount,fatal:row.fatalErrorCount})).sort((a,b)=>a.path.localeCompare(b.path))}))}catch(e){process.exitCode=1;console.error(String(e.message))}finally{fs.rmSync(dir,{recursive:true,force:true})}})()}catch(e){fs.rmSync(dir,{recursive:true,force:true});throw e}`
// Fresh admission records the actual V13 cache state BEFORE a new candidate's
// own ordinary precommit. New legitimate ESLint cache metadata changes during
// that mandatory command. Revalidate the exact actual current W2 candidate's
// lint scope, source/config/metadata and zero results via ESLint's own authority
// against a private copy, never trust stale zero. Its ordinary lint/check still
// runs. The exact Metro memo must remain its observed bytes because this narrow
// recovery does not change application locale input or toolchain; any other
// cache path or changed Metro bytes fails closed.
function verifyFreshGeneratedRuntime(root,canonical,owner,v,load){
  validateFreshGeneratedProof(v)
  const read=(d,max=16*1024*1024)=>isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',d),d,max)
  need(json(read(TAR_FINAL_CACHE)).length===0&&same(json(read(TAR_FRESH_GENERATED_CACHE)),v.rows))
  read(v.files.eslint.sha256);const memo=json(read(v.files.metro.sha256));const es=load(v.files.eslint.validation_sha256),mv=load(v.files.metro.validation_sha256)
  need(es.source===TAR_FRESH_BASE_SHA&&es.original_sha256===TAR_FRESH_ESLINT_ORIGINAL&&es.validation==='ordinary-eslint-getValidCachedLintResults-metadata-copy'&&Array.isArray(es.rows)&&es.rows.length===9&&es.rows.every(row=>row.error_count===0&&row.warning_count===0&&hash(tracked(root,TAR_FRESH_BASE_SHA,row.path))===row.source_sha256))
  need(mv.source===TAR_FRESH_BASE_SHA&&mv.original_sha256===TAR_FRESH_METRO_ORIGINAL&&mv.validation==='ordinary-getReactiveLocaleRevision-private-copy-vs-no-memo'&&mv.warm_revision===mv.cold_revision&&mv.warm_revision==='5e8fe32742ed07852d6a8fcf57d62a5154385d16792d3ce4c384eb78825a5e17'&&mv.salt===memo.salt&&mv.original_deploy_key===hash(Buffer.from(ISO_DEPLOY)).slice(0,16)&&mv.imports===Object.keys(memo.imports).length&&mv.facts===Object.keys(memo.facts).length)
  need(hash(tracked(root,TAR_FRESH_BASE_SHA,'scripts/run-fast-scope-checks.js'))===v.writers.eslint&&hash(tracked(root,TAR_FRESH_BASE_SHA,'scripts/lib/metroCacheInputs.js'))===v.writers.metro&&hash(tracked(root,'HEAD','scripts/run-fast-scope-checks.js'))===v.writers.eslint&&hash(tracked(root,'HEAD','scripts/lib/metroCacheInputs.js'))===v.writers.metro)
  const commit=read(v.logs.commit.sha256).toString('utf8'),both=read(v.logs.canonical.sha256).toString('utf8'),on=read(v.logs.assistant_on.sha256).toString('utf8');need(commit.includes('githook(pre-commit): npm run check:fast (staged scope)')&&commit.includes('lint-targets=9')&&commit.includes('[detached HEAD b3eb350ca]')&&both.includes('Both assistant bundle variants passed for '+TAR_FRESH_BASE_SHA)&&on.includes('Собираемый коммит: '+TAR_FRESH_BASE_SHA)&&on.includes('код выхода 0'))
  const dep=ISO_NEW,cacheDir=path.join(dep,'.cache');for(const [dir,children] of [[cacheDir,['eslint','metravel-metro-cache-inputs']],[path.join(cacheDir,'eslint'),['check-fast']],[path.join(cacheDir,'eslint/check-fast'),['.eslintcache']],[path.join(cacheDir,'metravel-metro-cache-inputs'),['066334dc049486a3.json']]]){const st=fs.lstatSync(dir);need(st.isDirectory()&&st.uid===501&&st.gid===20&&fs.realpathSync(dir)===dir&&same(fs.readdirSync(dir).sort(),children.slice().sort()))}
  const eslint=path.join(dep,TAR_FRESH_ESLINT_FILE),metro=path.join(dep,TAR_FRESH_METRO_FILE),l=isoReadStableDigest(eslint,1024*1024),m=isoReadStableDigest(metro,16*1024*1024);need(m.sha256===TAR_FRESH_METRO_ORIGINAL)
  const ownerRoot=owner.new_owner_worktree,localePath='i18n/babel-reactive-locale-plugin.js',plugin=hash(Buffer.from(JSON.stringify([localePath,hash(tracked(root,'HEAD',localePath))]))),tool=require('./metroCacheInputs').getToolchainRevision(ownerRoot),salt=hash(Buffer.from([plugin,tool,'web'].map(x=>JSON.stringify(x)).join('')));need(tool===mv.toolchain&&plugin===mv.plugin_revision&&salt===mv.salt)
  const current=head(root);need(isoGit(ownerRoot,['rev-parse','HEAD'])===current&&isoGit(ISO_Q,['rev-parse','HEAD'])===current&&isoGit(ownerRoot,['status','--porcelain'])===''&&isoGit(ISO_Q,['status','--porcelain'])==='')
  const changed=isoGit(ownerRoot,['diff','--name-only',SKIPPED,'HEAD']).split('\n'),sourceHashes=Object.fromEntries(changed.map(p=>[p,hash(tracked(root,'HEAD',p))]));let result;try{result=json(execFileSync(process.execPath,['-e',TAR_FRESH_LINT_RUNTIME,ownerRoot,eslint,JSON.stringify(changed),l.sha256,JSON.stringify(sourceHashes)],{cwd:ownerRoot,stdio:['ignore','pipe','pipe'],timeout:60000,maxBuffer:16384}))}catch{need(false)}need(exact(result,['validated','uncached'])&&same(changed.slice().sort(),PATHS)&&same(result.validated,[...es.rows.map(row=>row.path),BOUNDED_RELATED_RUNNER,RELATED_LOADER_CONTRACT,...DISABLED_LINT_ADDITIONS,WORKER_CONFIG,...PARTITION_LINT_ADDITIONS].sort())&&same(result.uncached.map(row=>row.path).sort(),result.validated)&&result.uncached.every(row=>exact(row,['path','errors','warnings','fatal'])&&row.errors===0&&row.warnings===0&&row.fatal===0)&&isoGit(ownerRoot,['rev-parse','HEAD'])===current&&isoGit(ownerRoot,['status','--porcelain'])===''&&isoReadStableDigest(eslint,1024*1024).sha256===l.sha256&&isoReadStableDigest(metro,16*1024*1024).sha256===m.sha256)
}

// Independently observed renewal of a still-current or expired fresh admission.
const TAR_RENEWED_EPOCH='2c848c37c0848aee4506bcf414b324a4f9ad339d348c57a9517542a165dacce9'
const TAR_RENEWED_BASE_SHA='64afdd0ea2ca875b9f6492adaab4f610516146e5'
const TAR_RENEWED_BASE_TREE='2ac1495429a15e42f807848d53f42d8604ab1d4c300805c60bb006497ed0eec0'
const TAR_RENEWED_PRIOR_MANIFEST='59f74ec23c34a50dd4efebff697e45652a440cfd1e56f8c10ce2958a2c3773c6'
const TAR_RENEWED_PRIOR_INVENTORY='fa4c287e01f2b4d265d0178de24accc7f5858af748bdce3f426b5944cfb9289a'
const TAR_RENEWED_COLLECTOR='459615e34e914018b11f7f3d378df6a1099efb0ee70f128a2ee68a8f7f6ea6c1'
const TAR_RENEWED_OBJECT_COLLECTOR='5153cd8fde389be78770aeb95494aca240e6f6b712eed191600a7d5d8e701ea8'
const TAR_RENEWED_CACHE='61938ae8c5e36d4c3836ea22254780b4849302d6d0526719a28d19cdd87fe76f'
const TAR_RENEWED_ESLINT='4e91a40a605f0bfc68b502e9be3728761c050cc26ce3c9d736e3a6210fc12ef1'
const TAR_RENEWED_CHANGED=TAR_FRESH_CHANGED.filter(p=>p!=='docs/GRANULAR_NUMERIC_RELEASE.md')
const TAR_RENEWED_COLLECTOR_DIR='/private/tmp/dot-c67-v16-renewal-20261230'
// A second independent observation is not an extension of either prior epoch.
const TAR_NEXT_EPOCH='0207d7e8fd87d71657a7af03b038570d8544dbec2c4aabfd5a21bdd5073329ec'
const TAR_NEXT_BASE_SHA='ea3845f0f7c5483a2e77a76f2dd519b8dcf25ea3'
const TAR_NEXT_BASE_TREE='761145805e568696ebdfada597e241593594ca3479ef23b2e503867488fbfdfb'
const TAR_NEXT_PRIOR_MANIFEST='bd44b8ebfa1940e647e2cbe195cb3cc13444a40724573de088d95197cb7fa947'
const TAR_NEXT_PRIOR_INVENTORY='ac273b84d80db5ef1cb0c768a1735f15121488506e41809b298f5e122bed5d80'
const TAR_NEXT_COLLECTOR='c9851c417721bf11aa8c0c3189ed4113d13ce20d8c9a322ad8fc49c15d91253b'
const TAR_NEXT_OBJECT_COLLECTOR='792283b854823c68a6094f592ee9afd33a876404c80c5e1b2713e089e02e73b1'
const TAR_NEXT_CACHE='8fe1de968399ee3bac0981c72022c7fd018363cffd709f57725bf730090f23ed'
const TAR_NEXT_ESLINT='56088d89ec0858299c0b3b09980543cb6c28abbf4437bfc42d25c3c749e6e33b'
const TAR_NEXT_COLLECTOR_DIR='/private/tmp/dot-c67-v19-second-renewal-20261230'
const TAR_NEXT_CHANGED=[...TAR_RENEWED_CHANGED,BOUNDED_RELATED_RUNNER,RELATED_LOADER_CONTRACT]
// Third independent actual observation: preserve all earlier genuine epochs.
const TAR_THIRD_EPOCH='b355894ba36776e6c5ca9641051ce139f7d4958ee5e3c56cd39b2261784bce82'
const TAR_THIRD_BASE_SHA='cb3d0dad6c604211f2b82bad1b6e905acf96a42e'
const TAR_THIRD_BASE_TREE='bb827b0356b529df9738f8f6cada5a067247ef23913c8ff98c7e93295f233b6d'
const TAR_THIRD_PRIOR_MANIFEST='48b55f16506ab05ecb6b11ebbdb2666f8d9c6c955fb7365d22f3ec19ec3389d6'
const TAR_THIRD_PRIOR_INVENTORY='850a7076ffaf65a53682e18ddc294f8531957bbf9ad2ce6fa3c22ffc955f81af'
const TAR_THIRD_COLLECTOR='876b05d30a2112b05c536a0ddd31a61689d2dd19cb86fa78f4b3786349d037d1'
const TAR_THIRD_OBJECT_COLLECTOR='b96b9475e5be7efe806b6240fbb531136a31beba8e2e1a36f8697fa362329e1a'
const TAR_THIRD_CACHE='241da4ffa7cc3aac1a14345b96a68223675afc85abc3658a316d87e222dafd36'
const TAR_THIRD_ESLINT='2ee997fdeae361ce5504feeb4706f00ab063c2c417f8a729a69b06c09b511ac6'
const TAR_THIRD_COLLECTOR_DIR='/private/tmp/dot-c67-v22-third-renewal-20261230'
const TAR_THIRD_CHANGED=TAR_RENEWED_CHANGED
const DISABLED_CURRENT_CHANGED=[...new Set([...TAR_THIRD_CHANGED,...DISABLED_MIGRATION_INPUTS.map(row=>row[0])])].sort()
// Fourth genuine fresh observation; all preceding reviews retain original clocks.
const TAR_FOURTH_EPOCH='947dcaf2cce7242a7640870852ff49e7bc5ed71f649a17a4a8de660130e21851'
const TAR_FOURTH_BASE_SHA='12654a28299101098c28bf290212dfd0fad0ff6a'
const TAR_FOURTH_BASE_TREE='717ee1e691d00abec2d5c62b67dd088249daaa70a171b40b8bd1731a184a6ac8'
const TAR_FOURTH_PRIOR_MANIFEST='34b99cb41c6d9763cf951b454ed21142cb86db77cabf1fcb6a32d0edeb6758ae'
const TAR_FOURTH_PRIOR_INVENTORY='16b418fdad68af6165ab7c334b635449b1fd52cd018d8e13ce2ee00a42f18db7'
const TAR_FOURTH_COLLECTOR='983e22ba50aacda65b56e618aa7d8baba04654391ea83b7da0555ac578032d4b'
const TAR_FOURTH_OBJECT_COLLECTOR='2548f889193f06726e12acecb9eded40bac29d8807b40f62c2e63bebab19682e'
const TAR_FOURTH_CACHE='7cf310b50e66f58cf1889ed2352a55719a0933c9a00037cdbd366278634eafb7'
const TAR_FOURTH_ESLINT='f3ac5c5f95a35648cb912f7f116f81e327da772a9b75d7de8c476414e7283138'
const TAR_FOURTH_COLLECTOR_DIR='/private/tmp/dot-c67-v24-fourth-renewal-r3-20261230'
// The old primary shared ESLint writer is separately observed; historical V6 remains immutable.
const TAR_FOURTH_OLD_CACHE='af3a6d5fd0c6997c46c8de46566ad80d57ff20c37d2d94342392f389e16104e8'
const TAR_FOURTH_OLD_ESLINT='9dea4097f71e8d9c6932919d324298b38234982465599b4bb384f0d3ad288729'
const TAR_FOURTH_OLD_PROOF='e05659d84889345b9086b9bfa0e95e4a32f162eed22b87dff155a009a5ab3012'
const TAR_FOURTH_OLD_REVIEW='cd80d689a5f8efcbd57418b943ddc5481c80f123e81b24223bdf4001aa84c990'
// Fifth actual admission after expiry of the fourth; V25 is diagnostic only,
// its genuine OFF archive is retained and its actual full push stopped red.
const TAR_FIFTH_EPOCH='8a625a4be793a221366f7d74194992e1c64e589f4dee39f0693f7d2332eb1d36'
const TAR_FIFTH_BASE_SHA='34d55659627e297f350c546f3e1c8221d4456e6c'
const TAR_FIFTH_BASE_TREE='df7b0e805b3150342d368440e22b15f13c3e26e80ef3b95fdf00c4c2f792c762'
const TAR_FIFTH_PRIOR_MANIFEST='38369d14eba9274123e36e9d9977d08c7573a9ea661e7e8f997ef9e685dc50fa'
const TAR_FIFTH_PRIOR_INVENTORY='f6513635fee205fbfc6286d14e0976af31befa997374f047258d67337c355023'
const TAR_FIFTH_COLLECTOR='6e72f46644bafcff2a7400be0cc2a7e2aa5750b14b365437343280d616d1f6a3'
const TAR_FIFTH_OBJECT_COLLECTOR='c3fb658b979cfd3330cf0e27ece56131bc80458a1ba0e390a0ac4cecc332415f'
const TAR_FIFTH_CACHE='3c105b2f4d37eac70e1c9c29f65afc169e45edb5cd5bf7937f2eec879e550a53'
const TAR_FIFTH_ESLINT='8b321b48cf381deafef81147e732e0c2d0763ab48109788de0aaee253692d9e0'
const TAR_FIFTH_COLLECTOR_DIR='/private/tmp/dot-c67-v25-fifth-renewal-20261230'
const TAR_FIFTH_CHANGED=[...new Set([...TAR_THIRD_CHANGED,...WORKER_MIGRATION_INPUTS.map(row=>row[0])])].sort()
const WORKER_CURRENT_CHANGED=[...new Set([...DISABLED_CURRENT_CHANGED,...WORKER_MIGRATION_INPUTS.map(row=>row[0])])].sort()
// Sixth actual independent admission after expiry of the fifth, retaining all prior diagnostics.
const TAR_SIXTH_EPOCH='630ac9de082ea5f922e494570259f2df562577c2e309b3ec3f5116af6bb43683'
const TAR_SIXTH_BASE_SHA='ab021cbcab9f7bc87665f919932457de2326abbe'
const TAR_SIXTH_BASE_TREE='c5bc4fc8f4ec1cc5bf4bf137c424862edbe4e5be787f560130af99811eac80ba'
const TAR_SIXTH_PRIOR_MANIFEST='316242bc7eee596291a0d76f9bf2c0257106c6e6273b6b083961d0b82dab8b64'
const TAR_SIXTH_PRIOR_INVENTORY='7b85f5c0e9393fef67c2c3679028060a3bc24690c795fd3102d0f6a57527e653'
const TAR_SIXTH_COLLECTOR='69769ec81c7a0ab2b3277b8102b03a50289264b26bdb0275f3c3cf98bb78b274'
const TAR_SIXTH_OBJECT_COLLECTOR='a109b4b2a539acdf5f096cf463a29001ac22f34073ff2ff1645d1afb937e383d'
const TAR_SIXTH_CACHE='fe875a037c914ec150b259e0871032bf6cc7f66426dd73ddefcc26bef1478020'
const TAR_SIXTH_ESLINT='c891c19c12a5fd0ce5fc850c073bc55b9577114c699e6af601278365dc2bad6b'
const TAR_SIXTH_COLLECTOR_DIR='/private/tmp/dot-c67-v26-sixth-renewal-20261230'
const TAR_SIXTH_CHANGED=[...new Set([...TAR_THIRD_CHANGED,...PARTITION_MIGRATION_INPUTS.map(row=>row[0])])].sort()
const PARTITION_CURRENT_CHANGED=[...new Set([...WORKER_CURRENT_CHANGED,...PARTITION_MIGRATION_INPUTS.map(row=>row[0])])].sort()
// Seventh actual admission after expiry of the sixth. V27's completed OFF dry build
// had a disconnected enclosing process; the separate actual readback is not its original terminal.
const TAR_SEVENTH_EPOCH='6986be4ec819b211804c189ba6c54b27942b0c012d4363ba77fa961c2293dad4'
const TAR_SEVENTH_BASE_SHA='f6b58568d037d39c6a270e58e091fca26107a3b6'
const TAR_SEVENTH_BASE_TREE='53459524f409aea89b99edecc4c0b988ba0e80ee9381172c9e1f9cff499dde2b'
const TAR_SEVENTH_PRIOR_MANIFEST='a152ad6996504fc322232b1d17e60be97c6c53e1eda2bd5058259a2a8f0ab463'
const TAR_SEVENTH_PRIOR_INVENTORY='ea2ca535a5d87355a4d429daecfe5f3f2aa80a8d32b6685aa488350b02af1567'
const TAR_SEVENTH_COLLECTOR='fc138b29dbae3f2fa9508285d1a647f97961efac1eb9945a586f929e6ac6da90'
const TAR_SEVENTH_OBJECT_COLLECTOR='febb2714e565f4028255176722e094a172064f3f5f21196374eb85d501fff573'
const TAR_SEVENTH_CACHE='5d811bd47f85503f83d00032f008bb1a41b23f160f766189c55b3ed69c937c79'
const TAR_SEVENTH_ESLINT='75e480bb66c19cf6aa1fd57791cdcac1ed9a011e117bbd058fa093e46d251ee9'
const TAR_SEVENTH_COLLECTOR_DIR='/private/tmp/dot-c67-v27-seventh-renewal-20261230'
const TAR_SEVENTH_CHANGED=TAR_THIRD_CHANGED
// Eighth one-shot owner-approved current recovery admission after seventh expiry.
const TAR_EIGHTH_EPOCH='5415b654bde741fffda2e1a398a500ae4c3592c52eef05eb3a2fc1819fbb5c93'
const TAR_EIGHTH_BASE_SHA='a746abfaf7176321fcaf8b3bcba659a8d5c0964a'
const TAR_EIGHTH_BASE_TREE='3ba0deaa48985f90f0f57addfb87b254eba803ac005742c8c4dcc3f6e51822e0'
const TAR_EIGHTH_PRIOR_MANIFEST='71e635c1bc41a6128792c4f076f491fad139449173a6c2d5b40717c703f119e1'
const TAR_EIGHTH_PRIOR_INVENTORY='1bbb5232a429c76e1359bf84ba5b6e3b4807599cc84f48510752d91b1d4e270d'
const TAR_EIGHTH_COLLECTOR='961f8ae4d6254a1d6324cc5a74aec4ce4c5ac1ac81587d735b8ad4732d1ab5f8'
const TAR_EIGHTH_OBJECT_COLLECTOR='82bfd80f58a66f6ff1f17617b0c3c2363224eceb5f186cb3d2f0a60e0fe7da11'
const TAR_EIGHTH_CACHE='2a20420c51573c70ccdaffdd8e230f7e95a5da12a2861be06b3b52ae193a3b67'
const TAR_EIGHTH_ESLINT='a42c6486c06bd60a08588592766effa2a092494a22b45c18f9e457c551543a85'
const TAR_EIGHTH_COLLECTOR_DIR='/private/tmp/dot-c67-v28-eighth-renewal-20261230'
const TAR_EIGHTH_CHANGED=TAR_THIRD_CHANGED
function validateFreshEpoch(v,prior,owner,ownerDigest,now=Date.now()){
  need(exact(v,['schema','task','prior_expired_receipt_sha256','source_sha','source_tree_sha256','owner_sha256','observed_start_at','observed_end_at','reviewed_at','expires_at','registry_before_sha256','registry_after_sha256','registry_backend_sha','registry_helper_sha256','backend_tracking_receipt_sha256','generated_cache_sha256','observation_sha256','independent_review_sha256','no_continuity_claim'])&&v.schema==='reviewed-c67-fresh-isolated-admission-v1'&&v.task===TASK&&v.prior_expired_receipt_sha256===TAR_RUNTIME_OWNER_REFRESH&&v.source_sha===TAR_FRESH_BASE_SHA&&v.source_tree_sha256===TAR_FRESH_BASE_TREE&&v.owner_sha256===ownerDigest&&prior.owner_sha256===ownerDigest&&prior.owner_token===owner.new_owner_token&&v.no_continuity_claim===true&&hex(v.registry_backend_sha,40)&&v.registry_helper_sha256===HELPER&&v.generated_cache_sha256===TAR_FRESH_GENERATED_PROOF&&[v.registry_before_sha256,v.registry_after_sha256,v.backend_tracking_receipt_sha256,v.observation_sha256,v.independent_review_sha256].every(x=>hex(x)))
  const first=Date.parse(v.observed_start_at),last=Date.parse(v.observed_end_at),review=Date.parse(v.reviewed_at),expires=Date.parse(v.expires_at),priorExpiry=Date.parse(prior.expires_at)
  need([first,last,review,expires,priorExpiry,now].every(Number.isFinite)&&first>priorExpiry&&last>=first&&last-first<=1800000&&review>=last&&review-last<=600000&&now>=review&&now<=expires&&expires-review<=3600000)
}
function validateRenewedFreshEpoch(v,previous,prior,owner,ownerDigest,now=Date.now()){
  validateFreshEpoch(previous,prior,owner,ownerDigest,Date.parse(previous.reviewed_at))
  const extra=['previous_fresh_epoch_sha256','observation_mode','current_cache_sha256','current_eslint_before_sha256','current_eslint_after_sha256']
  need(exact(v,[...Object.keys(previous),...extra])&&v.schema==='reviewed-c67-renewed-isolated-admission-v1'&&v.task===TASK&&v.previous_fresh_epoch_sha256===TAR_FRESH_EPOCH&&v.prior_expired_receipt_sha256===TAR_RUNTIME_OWNER_REFRESH&&v.source_sha===TAR_RENEWED_BASE_SHA&&v.source_tree_sha256===TAR_RENEWED_BASE_TREE&&v.owner_sha256===ownerDigest&&v.no_continuity_claim===true&&v.registry_backend_sha===TAR_FRESH_BACKEND_SHA&&v.registry_helper_sha256===HELPER&&v.generated_cache_sha256===TAR_FRESH_GENERATED_PROOF&&v.current_cache_sha256===TAR_RENEWED_CACHE&&[v.registry_before_sha256,v.registry_after_sha256,v.backend_tracking_receipt_sha256,v.observation_sha256,v.independent_review_sha256,v.current_eslint_before_sha256,v.current_eslint_after_sha256].every(x=>hex(x)))
  const first=Date.parse(v.observed_start_at),last=Date.parse(v.observed_end_at),review=Date.parse(v.reviewed_at),expires=Date.parse(v.expires_at),prevReview=Date.parse(previous.reviewed_at),prevExpiry=Date.parse(previous.expires_at)
  need([first,last,review,expires,prevReview,prevExpiry,now].every(Number.isFinite)&&first>prevReview&&last>=first&&last-first<=1800000&&review>=last&&review-last<=600000&&now>=review&&now<=expires&&expires-review<=3600000&&v.observation_mode===(first<=prevExpiry?'renewed_while_current':'after_expiry_gap')&&v.observation_sha256!==previous.observation_sha256&&v.independent_review_sha256!==previous.independent_review_sha256&&v.current_eslint_before_sha256!==v.current_eslint_after_sha256)
}
function validateSecondRenewedFreshEpoch(v,previous,original,prior,owner,ownerDigest,now=Date.now()){
  validateRenewedFreshEpoch(previous,original,prior,owner,ownerDigest,Date.parse(previous.reviewed_at))
  need(exact(v,Object.keys(previous))&&v.schema==='reviewed-c67-renewed-isolated-admission-v2'&&v.task===TASK&&v.previous_fresh_epoch_sha256===TAR_RENEWED_EPOCH&&v.prior_expired_receipt_sha256===TAR_RUNTIME_OWNER_REFRESH&&v.source_sha===TAR_NEXT_BASE_SHA&&v.source_tree_sha256===TAR_NEXT_BASE_TREE&&v.owner_sha256===ownerDigest&&v.no_continuity_claim===true&&v.registry_backend_sha===TAR_FRESH_BACKEND_SHA&&v.registry_helper_sha256===HELPER&&v.generated_cache_sha256===TAR_FRESH_GENERATED_PROOF&&v.current_cache_sha256===TAR_NEXT_CACHE&&[v.registry_before_sha256,v.registry_after_sha256,v.backend_tracking_receipt_sha256,v.observation_sha256,v.independent_review_sha256,v.current_eslint_before_sha256,v.current_eslint_after_sha256].every(x=>hex(x)))
  const first=Date.parse(v.observed_start_at),last=Date.parse(v.observed_end_at),review=Date.parse(v.reviewed_at),expires=Date.parse(v.expires_at),prevReview=Date.parse(previous.reviewed_at),prevExpiry=Date.parse(previous.expires_at)
  need([first,last,review,expires,prevReview,prevExpiry,now].every(Number.isFinite)&&first>prevReview&&last>=first&&last-first<=1800000&&review>=last&&review-last<=600000&&now>=review&&now<=expires&&expires-review<=3600000&&v.observation_mode===(first<=prevExpiry?'renewed_while_current':'after_expiry_gap')&&![original.observation_sha256,previous.observation_sha256].includes(v.observation_sha256)&&![original.independent_review_sha256,previous.independent_review_sha256].includes(v.independent_review_sha256)&&v.current_eslint_before_sha256!==v.current_eslint_after_sha256&&![previous.current_eslint_before_sha256,previous.current_eslint_after_sha256].includes(v.current_eslint_before_sha256)&&![previous.current_eslint_before_sha256,previous.current_eslint_after_sha256].includes(v.current_eslint_after_sha256))
}
function validateThirdRenewedFreshEpoch(v,second,previous,original,prior,owner,ownerDigest,now=Date.now()){
  validateSecondRenewedFreshEpoch(second,previous,original,prior,owner,ownerDigest,Date.parse(second.reviewed_at))
  need(exact(v,Object.keys(second))&&v.schema==='reviewed-c67-renewed-isolated-admission-v3'&&v.task===TASK&&v.previous_fresh_epoch_sha256===TAR_NEXT_EPOCH&&v.prior_expired_receipt_sha256===TAR_RUNTIME_OWNER_REFRESH&&v.source_sha===TAR_THIRD_BASE_SHA&&v.source_tree_sha256===TAR_THIRD_BASE_TREE&&v.owner_sha256===ownerDigest&&v.no_continuity_claim===true&&v.registry_backend_sha===TAR_FRESH_BACKEND_SHA&&v.registry_helper_sha256===HELPER&&v.generated_cache_sha256===TAR_FRESH_GENERATED_PROOF&&v.current_cache_sha256===TAR_THIRD_CACHE&&[v.registry_before_sha256,v.registry_after_sha256,v.backend_tracking_receipt_sha256,v.observation_sha256,v.independent_review_sha256,v.current_eslint_before_sha256,v.current_eslint_after_sha256].every(x=>hex(x)))
  const first=Date.parse(v.observed_start_at),last=Date.parse(v.observed_end_at),review=Date.parse(v.reviewed_at),expires=Date.parse(v.expires_at),prevReview=Date.parse(second.reviewed_at),prevExpiry=Date.parse(second.expires_at)
  const old=[original,previous,second]
  need([first,last,review,expires,prevReview,prevExpiry,now].every(Number.isFinite)&&first>prevReview&&last>=first&&last-first<=1800000&&review>=last&&review-last<=600000&&now>=review&&now<=expires&&expires-review<=3600000&&v.observation_mode===(first<=prevExpiry?'renewed_while_current':'after_expiry_gap')&&!old.some(x=>x.observation_sha256===v.observation_sha256||x.independent_review_sha256===v.independent_review_sha256||x.current_eslint_before_sha256===v.current_eslint_before_sha256||x.current_eslint_after_sha256===v.current_eslint_before_sha256||x.current_eslint_before_sha256===v.current_eslint_after_sha256||x.current_eslint_after_sha256===v.current_eslint_after_sha256)&&v.current_eslint_before_sha256!==v.current_eslint_after_sha256)
}
function validateFourthRenewedFreshEpoch(v,third,second,previous,original,prior,owner,ownerDigest,now=Date.now()){
  validateThirdRenewedFreshEpoch(third,second,previous,original,prior,owner,ownerDigest,Date.parse(third.reviewed_at))
  need(exact(v,Object.keys(third))&&v.schema==='reviewed-c67-renewed-isolated-admission-v4'&&v.task===TASK&&v.previous_fresh_epoch_sha256===TAR_THIRD_EPOCH&&v.prior_expired_receipt_sha256===TAR_RUNTIME_OWNER_REFRESH&&v.source_sha===TAR_FOURTH_BASE_SHA&&v.source_tree_sha256===TAR_FOURTH_BASE_TREE&&v.owner_sha256===ownerDigest&&v.no_continuity_claim===true&&v.registry_backend_sha===TAR_FRESH_BACKEND_SHA&&v.registry_helper_sha256===HELPER&&v.generated_cache_sha256===TAR_FRESH_GENERATED_PROOF&&v.current_cache_sha256===TAR_FOURTH_CACHE&&[v.registry_before_sha256,v.registry_after_sha256,v.backend_tracking_receipt_sha256,v.observation_sha256,v.independent_review_sha256,v.current_eslint_before_sha256,v.current_eslint_after_sha256].every(x=>hex(x)))
  const first=Date.parse(v.observed_start_at),last=Date.parse(v.observed_end_at),review=Date.parse(v.reviewed_at),expires=Date.parse(v.expires_at),prevReview=Date.parse(third.reviewed_at),prevExpiry=Date.parse(third.expires_at)
  const old=[original,previous,second,third]
  need([first,last,review,expires,prevReview,prevExpiry,now].every(Number.isFinite)&&first>prevReview&&last>=first&&last-first<=1800000&&review>=last&&review-last<=600000&&now>=review&&now<=expires&&expires-review<=3600000&&v.observation_mode===(first<=prevExpiry?'renewed_while_current':'after_expiry_gap')&&!old.some(x=>x.observation_sha256===v.observation_sha256||x.independent_review_sha256===v.independent_review_sha256||x.current_eslint_before_sha256===v.current_eslint_before_sha256||x.current_eslint_after_sha256===v.current_eslint_before_sha256||x.current_eslint_before_sha256===v.current_eslint_after_sha256||x.current_eslint_after_sha256===v.current_eslint_after_sha256)&&v.current_eslint_before_sha256!==v.current_eslint_after_sha256)
}
function validateFifthRenewedFreshEpoch(v,fourth,third,second,previous,original,prior,owner,ownerDigest,now=Date.now()){
  validateFourthRenewedFreshEpoch(fourth,third,second,previous,original,prior,owner,ownerDigest,Date.parse(fourth.reviewed_at))
  need(exact(v,Object.keys(fourth))&&v.schema==='reviewed-c67-renewed-isolated-admission-v5'&&v.task===TASK&&v.previous_fresh_epoch_sha256===TAR_FOURTH_EPOCH&&v.prior_expired_receipt_sha256===TAR_RUNTIME_OWNER_REFRESH&&v.source_sha===TAR_FIFTH_BASE_SHA&&v.source_tree_sha256===TAR_FIFTH_BASE_TREE&&v.owner_sha256===ownerDigest&&v.no_continuity_claim===true&&v.registry_backend_sha===TAR_FRESH_BACKEND_SHA&&v.registry_helper_sha256===HELPER&&v.generated_cache_sha256===TAR_FRESH_GENERATED_PROOF&&v.current_cache_sha256===TAR_FIFTH_CACHE&&[v.registry_before_sha256,v.registry_after_sha256,v.backend_tracking_receipt_sha256,v.observation_sha256,v.independent_review_sha256,v.current_eslint_before_sha256,v.current_eslint_after_sha256].every(x=>hex(x)))
  const first=Date.parse(v.observed_start_at),last=Date.parse(v.observed_end_at),review=Date.parse(v.reviewed_at),expires=Date.parse(v.expires_at),prevReview=Date.parse(fourth.reviewed_at),prevExpiry=Date.parse(fourth.expires_at)
  const old=[original,previous,second,third,fourth]
  need([first,last,review,expires,prevReview,prevExpiry,now].every(Number.isFinite)&&first>prevReview&&last>=first&&last-first<=1800000&&review>=last&&review-last<=600000&&now>=review&&now<=expires&&expires-review<=3600000&&first>prevExpiry&&v.observation_mode==='after_expiry_gap'&&!old.some(x=>x.observation_sha256===v.observation_sha256||x.independent_review_sha256===v.independent_review_sha256||x.current_eslint_before_sha256===v.current_eslint_before_sha256||x.current_eslint_after_sha256===v.current_eslint_before_sha256||x.current_eslint_before_sha256===v.current_eslint_after_sha256||x.current_eslint_after_sha256===v.current_eslint_after_sha256)&&v.current_eslint_before_sha256!==v.current_eslint_after_sha256)
}
function validateSixthRenewedFreshEpoch(v,fifth,fourth,third,second,previous,original,prior,owner,ownerDigest,now=Date.now()){
  validateFifthRenewedFreshEpoch(fifth,fourth,third,second,previous,original,prior,owner,ownerDigest,Date.parse(fifth.reviewed_at))
  need(exact(v,Object.keys(fifth))&&v.schema==='reviewed-c67-renewed-isolated-admission-v6'&&v.task===TASK&&v.previous_fresh_epoch_sha256===TAR_FIFTH_EPOCH&&v.prior_expired_receipt_sha256===TAR_RUNTIME_OWNER_REFRESH&&v.source_sha===TAR_SIXTH_BASE_SHA&&v.source_tree_sha256===TAR_SIXTH_BASE_TREE&&v.owner_sha256===ownerDigest&&v.no_continuity_claim===true&&v.registry_backend_sha===TAR_FRESH_BACKEND_SHA&&v.registry_helper_sha256===HELPER&&v.generated_cache_sha256===TAR_FRESH_GENERATED_PROOF&&v.current_cache_sha256===TAR_SIXTH_CACHE&&[v.registry_before_sha256,v.registry_after_sha256,v.backend_tracking_receipt_sha256,v.observation_sha256,v.independent_review_sha256,v.current_eslint_before_sha256,v.current_eslint_after_sha256].every(x=>hex(x)))
  const first=Date.parse(v.observed_start_at),last=Date.parse(v.observed_end_at),review=Date.parse(v.reviewed_at),expires=Date.parse(v.expires_at),prevReview=Date.parse(fifth.reviewed_at),prevExpiry=Date.parse(fifth.expires_at)
  const old=[original,previous,second,third,fourth,fifth]
  need([first,last,review,expires,prevReview,prevExpiry,now].every(Number.isFinite)&&first>prevReview&&last>=first&&last-first<=1800000&&review>=last&&review-last<=600000&&now>=review&&now<=expires&&expires-review<=3600000&&first>prevExpiry&&v.observation_mode==='after_expiry_gap'&&!old.some(x=>x.observation_sha256===v.observation_sha256||x.independent_review_sha256===v.independent_review_sha256||x.current_eslint_before_sha256===v.current_eslint_before_sha256||x.current_eslint_after_sha256===v.current_eslint_before_sha256||x.current_eslint_before_sha256===v.current_eslint_after_sha256||x.current_eslint_after_sha256===v.current_eslint_after_sha256)&&v.current_eslint_before_sha256!==v.current_eslint_after_sha256)
}
function validateSeventhRenewedFreshEpoch(v,sixth,fifth,fourth,third,second,previous,original,prior,owner,ownerDigest,now=Date.now()){
  validateSixthRenewedFreshEpoch(sixth,fifth,fourth,third,second,previous,original,prior,owner,ownerDigest,Date.parse(sixth.reviewed_at))
  need(exact(v,Object.keys(sixth))&&v.schema==='reviewed-c67-renewed-isolated-admission-v7'&&v.task===TASK&&v.previous_fresh_epoch_sha256===TAR_SIXTH_EPOCH&&v.prior_expired_receipt_sha256===TAR_RUNTIME_OWNER_REFRESH&&v.source_sha===TAR_SEVENTH_BASE_SHA&&v.source_tree_sha256===TAR_SEVENTH_BASE_TREE&&v.owner_sha256===ownerDigest&&v.no_continuity_claim===true&&v.registry_backend_sha===TAR_FRESH_BACKEND_SHA&&v.registry_helper_sha256===HELPER&&v.generated_cache_sha256===TAR_FRESH_GENERATED_PROOF&&v.current_cache_sha256===TAR_SEVENTH_CACHE&&[v.registry_before_sha256,v.registry_after_sha256,v.backend_tracking_receipt_sha256,v.observation_sha256,v.independent_review_sha256,v.current_eslint_before_sha256,v.current_eslint_after_sha256].every(x=>hex(x)))
  const first=Date.parse(v.observed_start_at),last=Date.parse(v.observed_end_at),review=Date.parse(v.reviewed_at),expires=Date.parse(v.expires_at),prevReview=Date.parse(sixth.reviewed_at),prevExpiry=Date.parse(sixth.expires_at)
  const old=[original,previous,second,third,fourth,fifth,sixth]
  need([first,last,review,expires,prevReview,prevExpiry,now].every(Number.isFinite)&&first>prevReview&&last>=first&&last-first<=1800000&&review>=last&&review-last<=600000&&now>=review&&now<=expires&&expires-review<=3600000&&first>prevExpiry&&v.observation_mode==='after_expiry_gap'&&!old.some(x=>x.observation_sha256===v.observation_sha256||x.independent_review_sha256===v.independent_review_sha256||x.current_eslint_before_sha256===v.current_eslint_before_sha256||x.current_eslint_after_sha256===v.current_eslint_before_sha256||x.current_eslint_before_sha256===v.current_eslint_after_sha256||x.current_eslint_after_sha256===v.current_eslint_after_sha256)&&v.current_eslint_before_sha256!==v.current_eslint_after_sha256)
}
function validateEighthRenewedFreshEpoch(v,seventh,sixth,fifth,fourth,third,second,previous,original,prior,owner,ownerDigest,now=Date.now()){
  validateSeventhRenewedFreshEpoch(seventh,sixth,fifth,fourth,third,second,previous,original,prior,owner,ownerDigest,Date.parse(seventh.reviewed_at))
  need(exact(v,Object.keys(seventh))&&v.schema==='reviewed-c67-renewed-isolated-admission-v8'&&v.task===TASK&&v.previous_fresh_epoch_sha256===TAR_SEVENTH_EPOCH&&v.prior_expired_receipt_sha256===TAR_RUNTIME_OWNER_REFRESH&&v.source_sha===TAR_EIGHTH_BASE_SHA&&v.source_tree_sha256===TAR_EIGHTH_BASE_TREE&&v.owner_sha256===ownerDigest&&v.no_continuity_claim===true&&v.registry_backend_sha===TAR_FRESH_BACKEND_SHA&&v.registry_helper_sha256===HELPER&&v.generated_cache_sha256===TAR_FRESH_GENERATED_PROOF&&v.current_cache_sha256===TAR_EIGHTH_CACHE&&[v.registry_before_sha256,v.registry_after_sha256,v.backend_tracking_receipt_sha256,v.observation_sha256,v.independent_review_sha256,v.current_eslint_before_sha256,v.current_eslint_after_sha256].every(x=>hex(x)))
  const first=Date.parse(v.observed_start_at),last=Date.parse(v.observed_end_at),review=Date.parse(v.reviewed_at),expires=Date.parse(v.expires_at),prevReview=Date.parse(seventh.reviewed_at),prevExpiry=Date.parse(seventh.expires_at)
  const old=[original,previous,second,third,fourth,fifth,sixth,seventh]
  need([first,last,review,expires,prevReview,prevExpiry,now].every(Number.isFinite)&&first>prevReview&&last>=first&&last-first<=1800000&&review>=last&&review-last<=600000&&now>=review&&now<=expires&&expires-review<=7200000&&first>prevExpiry&&v.observation_mode==='after_expiry_gap'&&!old.some(x=>x.observation_sha256===v.observation_sha256||x.independent_review_sha256===v.independent_review_sha256||x.current_eslint_before_sha256===v.current_eslint_before_sha256||x.current_eslint_after_sha256===v.current_eslint_before_sha256||x.current_eslint_before_sha256===v.current_eslint_after_sha256||x.current_eslint_after_sha256===v.current_eslint_after_sha256)&&v.current_eslint_before_sha256!==v.current_eslint_after_sha256)
}
function freshObservationProfile(epoch){
  if(epoch.source_sha===TAR_FRESH_BASE_SHA)return {cache:TAR_FRESH_GENERATED_CACHE,collector:TAR_FRESH_COLLECTOR,dir:'/private/tmp/dot-c67-fresh-epoch-20261230'}
  if(epoch.source_sha===TAR_RENEWED_BASE_SHA)return {cache:TAR_RENEWED_CACHE,collector:TAR_RENEWED_COLLECTOR,dir:TAR_RENEWED_COLLECTOR_DIR,eslint:TAR_RENEWED_ESLINT}
  if(epoch.source_sha===TAR_NEXT_BASE_SHA)return {cache:TAR_NEXT_CACHE,collector:TAR_NEXT_COLLECTOR,dir:TAR_NEXT_COLLECTOR_DIR,eslint:TAR_NEXT_ESLINT}
  if(epoch.source_sha===TAR_THIRD_BASE_SHA)return {cache:TAR_THIRD_CACHE,collector:TAR_THIRD_COLLECTOR,dir:TAR_THIRD_COLLECTOR_DIR,eslint:TAR_THIRD_ESLINT}
  if(epoch.source_sha===TAR_FOURTH_BASE_SHA)return {cache:TAR_FOURTH_CACHE,collector:TAR_FOURTH_COLLECTOR,dir:TAR_FOURTH_COLLECTOR_DIR,eslint:TAR_FOURTH_ESLINT}
  if(epoch.source_sha===TAR_FIFTH_BASE_SHA)return {cache:TAR_FIFTH_CACHE,collector:TAR_FIFTH_COLLECTOR,dir:TAR_FIFTH_COLLECTOR_DIR,eslint:TAR_FIFTH_ESLINT}
  if(epoch.source_sha===TAR_SIXTH_BASE_SHA)return {cache:TAR_SIXTH_CACHE,collector:TAR_SIXTH_COLLECTOR,dir:TAR_SIXTH_COLLECTOR_DIR,eslint:TAR_SIXTH_ESLINT}
  if(epoch.source_sha===TAR_SEVENTH_BASE_SHA)return {cache:TAR_SEVENTH_CACHE,collector:TAR_SEVENTH_COLLECTOR,dir:TAR_SEVENTH_COLLECTOR_DIR,eslint:TAR_SEVENTH_ESLINT}
  need(epoch.source_sha===TAR_EIGHTH_BASE_SHA)
  return {cache:TAR_EIGHTH_CACHE,collector:TAR_EIGHTH_COLLECTOR,dir:TAR_EIGHTH_COLLECTOR_DIR,eslint:TAR_EIGHTH_ESLINT}
}
function validateRenewedLintScope(changed,historicalChanged,currentChanged,rows,historicalAuthority,renewedAuthority,currentAuthority,expanded=false){
  need([false,true,'child-context','disabled-current','worker-recycle-current','partition-current'].includes(expanded)&&Array.isArray(changed)&&Array.isArray(historicalChanged)&&changed.length===14&&new Set(changed).size===14&&same(changed.slice().sort(),historicalChanged.slice().sort())&&Array.isArray(currentChanged)&&same((expanded==='partition-current'?[...changed,BOUNDED_RELATED_RUNNER,RELATED_LOADER_CONTRACT,...DISABLED_SCOPE_ADDITIONS,WORKER_CONFIG,...PARTITION_SCOPE_ADDITIONS]:expanded==='worker-recycle-current'?[...changed,BOUNDED_RELATED_RUNNER,RELATED_LOADER_CONTRACT,...DISABLED_SCOPE_ADDITIONS,WORKER_CONFIG]:expanded==='disabled-current'?[...changed,BOUNDED_RELATED_RUNNER,RELATED_LOADER_CONTRACT,...DISABLED_SCOPE_ADDITIONS]:expanded==='child-context'?[...changed,BOUNDED_RELATED_RUNNER,RELATED_LOADER_CONTRACT]:expanded===true?[...changed,BOUNDED_RELATED_RUNNER]:changed).slice().sort(),currentChanged.slice().sort())&&exact(historicalAuthority,['selector','config'])&&Object.values(historicalAuthority).every(v=>hex(v))&&same(historicalAuthority,renewedAuthority)&&same(historicalAuthority,currentAuthority)&&Array.isArray(rows)&&rows.length===9)
  const expected=rows.map(row=>row.path).sort()
  need(new Set(expected).size===9&&expected.every(p=>changed.includes(p)))
  return expected
}
function verifyRenewedCacheObservation(root,canonical,epoch,phase,receipt,load){
  const read=(d,max=16*1024*1024)=>isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',d),d,max)
  const profile=freshObservationProfile(epoch);need(hex(profile.eslint)&&epoch.current_cache_sha256===profile.cache)
  const rows=json(read(epoch.current_cache_sha256));need(same(rows,TAR_FRESH_CACHE_ROWS.map(r=>r[0]===TAR_FRESH_ESLINT_FILE?[r[0],r[1],profile.eslint]:r)))
  read(profile.eslint,1024*1024)
  const actual=load(epoch['current_eslint_'+phase+'_sha256']),t=Date.parse(actual.observed_at)
  need(exact(actual,['source_sha','cache_sha256','result','source_hashes','observed_at'])&&actual.source_sha===epoch.source_sha&&actual.cache_sha256===profile.eslint&&Number.isFinite(t)&&Date.parse(receipt.started_at)<=t&&t<=Date.parse(receipt.finished_at))
  const changed=isoGit(root,['diff','--name-only',SKIPPED,epoch.source_sha]).split('\n'),sourceHashes=Object.fromEntries(changed.map(p=>[p,hash(tracked(root,epoch.source_sha,p))]))
  // The actual V16 collector and current uncached child independently run
  // the ordinary CLI selector. This Metro-reachable policy module compares
  // against the independently admitted V13 exact target receipt, rather
  // than importing the authoring CLI into the application module graph.
  const priorLint=load(TAR_FRESH_ESLINT_VALIDATION),historicalChanged=isoGit(root,['diff','--name-only',SKIPPED,TAR_FRESH_BASE_SHA]).split('\n')
  const currentChanged=isoGit(root,['diff','--name-only',SKIPPED,'HEAD']).split('\n'),authority=rev=>({selector:hash(tracked(root,rev,'scripts/run-fast-scope-checks.js')),config:hash(tracked(root,rev,'eslint.config.js'))})
  need(priorLint.source===TAR_FRESH_BASE_SHA&&priorLint.original_sha256===TAR_FRESH_ESLINT_ORIGINAL&&priorLint.validation==='ordinary-eslint-getValidCachedLintResults-metadata-copy'&&priorLint.rows.every(row=>row.error_count===0&&row.warning_count===0&&hash(tracked(root,TAR_FRESH_BASE_SHA,row.path))===row.source_sha256))
  const currentSource=epoch.source_sha===TAR_THIRD_BASE_SHA||epoch.source_sha===TAR_FOURTH_BASE_SHA||epoch.source_sha===TAR_FIFTH_BASE_SHA||epoch.source_sha===TAR_SIXTH_BASE_SHA||epoch.source_sha===TAR_SEVENTH_BASE_SHA||epoch.source_sha===TAR_EIGHTH_BASE_SHA
  const expected=validateRenewedLintScope(currentSource?historicalChanged:changed,historicalChanged,currentChanged,priorLint.rows,authority(TAR_FRESH_BASE_SHA),authority(epoch.source_sha),authority('HEAD'),'partition-current')
  if(epoch.source_sha===TAR_THIRD_BASE_SHA){need(same(changed.slice().sort(),V23_PATHS));expected.push(BOUNDED_RELATED_RUNNER,RELATED_LOADER_CONTRACT);expected.sort()}
  if(epoch.source_sha===TAR_FOURTH_BASE_SHA||epoch.source_sha===TAR_FIFTH_BASE_SHA){need(same(changed.slice().sort(),V25_PATHS));expected.push(BOUNDED_RELATED_RUNNER,RELATED_LOADER_CONTRACT,...DISABLED_LINT_ADDITIONS);expected.sort()}
  if(epoch.source_sha===TAR_SIXTH_BASE_SHA){need(same(changed.slice().sort(),V26_PATHS));expected.push(BOUNDED_RELATED_RUNNER,RELATED_LOADER_CONTRACT,...DISABLED_LINT_ADDITIONS,WORKER_CONFIG);expected.sort()}
  if(epoch.source_sha===TAR_SEVENTH_BASE_SHA||epoch.source_sha===TAR_EIGHTH_BASE_SHA){need(same(changed.slice().sort(),PATHS));expected.push(BOUNDED_RELATED_RUNNER,RELATED_LOADER_CONTRACT,...DISABLED_LINT_ADDITIONS,WORKER_CONFIG,...PARTITION_LINT_ADDITIONS);expected.sort()}
  need(same(actual.source_hashes,sourceHashes)&&exact(actual.result,['validated','uncached'])&&same(actual.result.validated,expected)&&same(actual.result.uncached.map(row=>row.path).sort(),expected)&&actual.result.uncached.every(row=>exact(row,['path','errors','warnings','fatal'])&&row.errors===0&&row.warnings===0&&row.fatal===0))
}
function validateFreshRegistry(v,historical,epoch){
  // Compare each immutable registry field to the historic authenticated
  // observation; the actual current backend SHA and time are separate fresh
  // facts, never overwritten or normalized into an old observation receipt.
  need(exact(v,Object.keys(historical))&&v.schema===historical.schema&&v.server_backend_sha===epoch.registry_backend_sha&&v.publication_helper_sha256===epoch.registry_helper_sha256&&v.publication_helper_sha256===HELPER)
  for(const name of Object.keys(historical))if(!['observed_at','server_backend_sha'].includes(name))need(same(v[name],historical[name]))
  const t=Date.parse(v.observed_at);need(Number.isFinite(t)&&Date.parse(epoch.observed_start_at)<=t&&t<=Date.parse(epoch.observed_end_at))
}
function validateFreshObservation(v,owner,epoch,known){
  const {raw,tar,env,archives,performance}=known
  need(exact(v,['schema','task','owner_before','owner_after','raw_before','raw_after','retained_before','retained_after','env_before','env_after','archives_before','archives_after','performance_before','performance_after','protected_user_before','protected_user_after','object_inventory_sha256','object_terminal_sha256','object_command_receipt_sha256','before_receipt_sha256','after_receipt_sha256','fsck_exit','no_dependency_writes_during_observation','source_untouched'])&&v.schema==='reviewed-c67-current-state-observation-v1'&&v.task===TASK&&v.fsck_exit===0&&v.no_dependency_writes_during_observation===true&&v.source_untouched===true&&[v.object_inventory_sha256,v.object_terminal_sha256,v.object_command_receipt_sha256,v.before_receipt_sha256,v.after_receipt_sha256].every(x=>hex(x))&&v.before_receipt_sha256!==v.after_receipt_sha256)
  const expectedOwner={origin:owner.origin,canonical_root:ISO_Q,owner_worktree:owner.new_owner_worktree,owner_token:owner.new_owner_token,remote_main:SKIPPED,remote_busy:null,local_busy:null,canonical_head:epoch.source_sha,owner_head:epoch.source_sha,source_tree_sha256:epoch.source_tree_sha256,canonical_clean:true,owner_clean:true}
  const expectedRaw=Object.fromEntries(TAR_FRESH_RAW_KEYS.map(k=>[k,k==='new_cache_sha256'?freshObservationProfile(epoch).cache:k==='old_cache_sha256'&&(epoch.source_sha===TAR_FOURTH_BASE_SHA||epoch.source_sha===TAR_FIFTH_BASE_SHA||epoch.source_sha===TAR_SIXTH_BASE_SHA||epoch.source_sha===TAR_SEVENTH_BASE_SHA||epoch.source_sha===TAR_EIGHTH_BASE_SHA)?TAR_FOURTH_OLD_CACHE:raw[k]]))
  const expectedRetained={root:tar.retained_root,meta:tar.retained_meta,inventory_sha256:tar.prior_inventory_sha256,targets_sha256:tar.prior_targets_sha256,cache_sha256:tar.prior_cache_sha256,non_tar_inventory_sha256:tar.non_tar_inventory_sha256,retained_tar_members_sha256:hash(Buffer.from(JSON.stringify(stable(tar.retained_tar_members)))),final_tar_members_sha256:hash(Buffer.from(JSON.stringify(stable(tar.final_tar_members))))}
  const expectedArchives=hash(Buffer.from(JSON.stringify(stable(archives.files))))
  const expectedPerformance=hash(Buffer.from(JSON.stringify(stable(performance.files))))
  for(const suffix of ['before','after']){
    need(same(v['owner_'+suffix],expectedOwner)&&same(v['raw_'+suffix],expectedRaw)&&same(v['retained_'+suffix],expectedRetained)&&same(v['env_'+suffix],env.files)&&v['archives_'+suffix]===expectedArchives&&v['performance_'+suffix]===expectedPerformance&&same(v['protected_user_'+suffix],ISO_USER))
  }
}
// Stage receipts bind actual independently inspected command output files.
// A valid-looking repeated historical value is not a current observation.
function validateFreshPhaseReceipt(v,phase,epoch,collector){
  need(exact(v,['schema','task','phase','source_sha','collector_sha256','collector_argv','started_at','finished_at','exit_code','stdout_sha256','owner_sha256','raw_sha256','private_sha256','archive_sha256','performance_sha256'])&&v.schema==='reviewed-c67-fresh-phase-command-v1'&&v.task===TASK&&v.phase===phase&&v.source_sha===epoch.source_sha&&v.collector_sha256===collector&&hex(collector)&&same(v.collector_argv,['/usr/bin/python3','-I','-B',freshObservationProfile(epoch).dir+'/collect-final.py',phase])&&v.exit_code===0&&[v.stdout_sha256,v.owner_sha256,v.raw_sha256,v.private_sha256,v.archive_sha256,v.performance_sha256].every(x=>hex(x)))
  const a=Date.parse(v.started_at),b=Date.parse(v.finished_at);need(Number.isFinite(a)&&Number.isFinite(b)&&Date.parse(epoch.observed_start_at)<=a&&a<=b&&b<=Date.parse(epoch.observed_end_at))
}
function verifyFreshPhase(canonical,receipt,phase,epoch,observation,load){
  const profile=freshObservationProfile(epoch);validateFreshPhaseReceipt(receipt,phase,epoch,profile.collector)
  const read=(digest,limit=32*1024*1024)=>isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',digest),digest,limit)
  const stdout=json(read(receipt.stdout_sha256,4*1024*1024));read(profile.collector,1024*1024)
  need(same(stdout,{status:'PASS_ACTUAL_FRESH_PHASE',phase,owner_sha256:receipt.owner_sha256,raw_sha256:receipt.raw_sha256,private_sha256:receipt.private_sha256,archive_sha256:receipt.archive_sha256,performance_sha256:receipt.performance_sha256}))
  const owner=load(receipt.owner_sha256),raw=load(receipt.raw_sha256),priv=load(receipt.private_sha256),arch=load(receipt.archive_sha256),perf=load(receipt.performance_sha256)
  const within=t=>Number.isFinite(Date.parse(t))&&Date.parse(receipt.started_at)<=Date.parse(t)&&Date.parse(t)<=Date.parse(receipt.finished_at)
  need(exact(owner,['time','value'])&&within(owner.time)&&same(owner.value,observation['owner_'+phase]))
  need(exact(priv,['time','value'])&&within(priv.time)&&exact(priv.value,['env','protected_user'])&&same(priv.value.env,observation['env_'+phase])&&same(priv.value.protected_user,observation['protected_user_'+phase]))
  need(exact(raw,['started_at','finished_at','raw','retained','retained_full','new_full','retained_tar_members','final_tar_members','artifact_sha256'])&&within(raw.started_at)&&within(raw.finished_at)&&Date.parse(raw.started_at)<=Date.parse(raw.finished_at)&&same(raw.raw,observation['raw_'+phase])&&same(raw.retained,observation['retained_'+phase]))
  const r=raw.retained,n=raw.raw,tar=load(readReviewBytes(tracked(ISO_Q,'HEAD',FILE)).dependency.evidence.tar_transition)
  for(const [full,root,meta,inv,targets,cache,members] of [[raw.retained_full,r.root,r.meta,r.inventory_sha256,r.targets_sha256,r.cache_sha256,raw.retained_tar_members],[raw.new_full,ISO_NEW,tar.final_meta,n.new_inventory_sha256,n.new_targets_sha256,n.new_cache_sha256,raw.final_tar_members]]){
    need(exact(full,['inventory','targets','cache','filtered','root','meta'])&&full.root===root&&full.inventory===inv&&full.targets===targets&&full.cache===cache&&Array.isArray(full.filtered)&&full.filtered.length===2&&full.filtered[0]===r.non_tar_inventory_sha256&&Number.isSafeInteger(full.filtered[1])&&full.filtered[1]>0&&Array.isArray(members))
    need(same(full.meta,meta))
  }
  need(same(raw.retained_full.filtered,raw.new_full.filtered)&&hash(Buffer.from(JSON.stringify(stable(raw.retained_tar_members))))===r.retained_tar_members_sha256&&hash(Buffer.from(JSON.stringify(stable(raw.final_tar_members))))===r.final_tar_members_sha256)
  const fourth=epoch.source_sha===TAR_FOURTH_BASE_SHA||epoch.source_sha===TAR_FIFTH_BASE_SHA||epoch.source_sha===TAR_SIXTH_BASE_SHA||epoch.source_sha===TAR_SEVENTH_BASE_SHA||epoch.source_sha===TAR_EIGHTH_BASE_SHA,extras=fourth?['old_cache_rows','old_cache_eslint']:[]
  need(exact(raw.artifact_sha256,['retained_inventory','retained_targets','retained_cache','new_inventory','new_targets','new_cache','old_historical_driver_stdout',...extras])&&same(Object.fromEntries(Object.entries(raw.artifact_sha256).filter(([k])=>k!=='old_historical_driver_stdout')),{retained_inventory:r.inventory_sha256,retained_targets:r.targets_sha256,retained_cache:r.cache_sha256,new_inventory:n.new_inventory_sha256,new_targets:n.new_targets_sha256,new_cache:n.new_cache_sha256,...(fourth?{old_cache_rows:TAR_FOURTH_OLD_CACHE,old_cache_eslint:TAR_FOURTH_OLD_ESLINT}:{})}))
  if(fourth){const proof=load(TAR_FOURTH_OLD_PROOF);need(same(json(read(raw.artifact_sha256.old_cache_rows)),proof.rows)&&read(raw.artifact_sha256.old_cache_eslint,1024*1024).length===proof.eslint.size)}
  for(const [name,digest] of Object.entries(raw.artifact_sha256)){const bytes=read(digest);if(name==='old_historical_driver_stdout')need(same(json(bytes),Object.fromEntries(['old_inventory_sha256','old_targets_sha256','old_cache_sha256','historical_tree'].map(k=>[k,n[k]]))))}
  for(const [actual,expectedDigest,scope] of [[arch,observation['archives_'+phase],load(readReviewBytes(tracked(ISO_Q,'HEAD',FILE)).dependency.evidence.isolated_archive).files],[perf,observation['performance_'+phase],load(PERF_PORTABLE_SCOPE).files]]){
    need(exact(actual,['observed_at','observed','scope_digest'])&&within(actual.observed_at)&&actual.scope_digest===expectedDigest&&Array.isArray(actual.observed)&&actual.observed.length===scope.length)
    actual.observed.forEach((row,i)=>{const wanted=scope[i];need(exact(row,['path','source','destination'])&&row.path===wanted.path);for(const obj of [row.source,row.destination]){need(exact(obj,['dev','ino','uid','gid','mode','size','sha256'])&&obj.sha256===wanted.sha256&&obj.size===wanted.size&&obj.uid===501&&Number.isSafeInteger(obj.ino)&&obj.ino>0);if(Object.hasOwn(wanted,'mode'))need(obj.mode===wanted.mode)}})
  }
}
function validateFreshInventory(inventory,prior,reachable,current){
  validateIsolatedObjectInventory(inventory);validateIsolatedObjectInventory(prior);validateIsolatedObjectInventory(current)
  const expected=new Set([...prior.object_ids,...reachable]),ids=new Set(inventory.object_ids),rows=new Map(inventory.entries.map(x=>[x.path,x])),priorRows=new Map(prior.entries.map(x=>[x.path,x])),priorIds=new Set(prior.object_ids)
  need(expected.size===ids.size&&inventory.object_ids.every(oid=>expected.has(oid))&&prior.entries.every(row=>same(row,rows.get(row.path))))
  const addedIds=inventory.object_ids.filter(oid=>!priorIds.has(oid)),addedRows=inventory.entries.filter(row=>!priorRows.has(row.path)).map(row=>row.path.replace('/','')).sort();need(same(addedRows,addedIds.slice().sort()))
  const currentIds=new Set(current.object_ids),currentRows=new Map(current.entries.map(x=>[x.path,x]));need(inventory.object_ids.every(oid=>currentIds.has(oid))&&inventory.entries.every(row=>same(row,currentRows.get(row.path))))
}
function validateFreshCandidateScope(root,canonical,ownerRoot,baseParent,baseFingerprint,candidateParent,changed,renewed=false,next=false,third=false,disabled=false,fourth=false,fifth=false,sixth=false,seventh=false,eighth=false){
  need((!disabled||(renewed&&next&&third))&&(!fourth||(renewed&&next&&third&&disabled))&&(!fifth||(renewed&&next&&third&&disabled&&fourth))&&(!sixth||(renewed&&next&&third&&disabled&&fourth&&fifth))&&(!seventh||(renewed&&next&&third&&disabled&&fourth&&fifth&&sixth))&&(!eighth||(renewed&&next&&third&&disabled&&fourth&&fifth&&sixth&&seventh))&&canonical===ISO_Q&&ownerRoot===path.join(path.dirname(ISO_Q),'worktrees/dot-release-c67-ua')&&[ISO_DEPLOY,ownerRoot].includes(root)&&baseParent===SKIPPED&&baseFingerprint===(eighth?TAR_EIGHTH_BASE_TREE:seventh?TAR_SEVENTH_BASE_TREE:sixth?TAR_SIXTH_BASE_TREE:fifth?TAR_FIFTH_BASE_TREE:fourth?TAR_FOURTH_BASE_TREE:third?TAR_THIRD_BASE_TREE:next?TAR_NEXT_BASE_TREE:renewed?TAR_RENEWED_BASE_TREE:TAR_FRESH_BASE_TREE)&&candidateParent===SKIPPED&&same(changed.slice().sort(),(eighth?TAR_EIGHTH_CHANGED:seventh?TAR_SEVENTH_CHANGED:sixth?TAR_SIXTH_CHANGED:fifth?TAR_FIFTH_CHANGED:fourth?TAR_THIRD_CHANGED:disabled?DISABLED_CURRENT_CHANGED:third?TAR_THIRD_CHANGED:next?TAR_NEXT_CHANGED:renewed?TAR_RENEWED_CHANGED:TAR_FRESH_CHANGED).slice().sort()))
}
function verifyDisabledHistoricalOff(root,canonical){
  // The actual user-stopped V23 had a successful canonical OFF dry report.
  // This is an immutable diagnostic source proof, never a published link.
  need(isoGit(root,['cat-file','-t',DISABLED_MIGRATION_SOURCE_SHA])==='commit'&&isoGit(root,['rev-parse',DISABLED_MIGRATION_SOURCE_SHA+'^'])===SKIPPED&&policy.fingerprintReleaseTree(root,DISABLED_MIGRATION_SOURCE_SHA)===DISABLED_MIGRATION_TREE&&same(isoGit(root,['diff','--name-only',SKIPPED,DISABLED_MIGRATION_SOURCE_SHA]).split('\n').sort(),V23_PATHS))
  const dir=path.join(canonical,'.codex-temp/deploy/bundle-artifacts',DISABLED_OFF_ARCHIVE),m=json(readExact(path.join(dir,'manifest.json'),DISABLED_OFF_MANIFEST,4*1024*1024)),r=json(readExact(path.join(dir,'budget-report.json'),DISABLED_OFF_REPORT,4*1024*1024)),log=readExact(path.join(canonical,'.codex-temp/deploy/prod-e2d4fbc64-20261230T165439Z.log'),DISABLED_OFF_LOG,16*1024*1024)
  const context=m.context,screen=r.measurements?.eager?.route_variants?.['assistant.html']
  need(m.source_sha===DISABLED_MIGRATION_SOURCE_SHA&&m.reference_eligible===true&&m.original_exit_code===0&&same(m.reasons,[])&&m.report_sha256===DISABLED_OFF_REPORT&&context.source_sha===DISABLED_MIGRATION_SOURCE_SHA&&context.source_dirty===false&&context.layout.canonical===true&&context.layout.canonical_root===ISO_Q&&context.layout.project_root===ISO_DEPLOY&&context.layout.dependency_root===ISO_NEW&&context.flags.EXPO_PUBLIC_AI_ASSISTANT==='<unset>'&&context.run_id===r.build_run_id)
  need(r.sha===DISABLED_MIGRATION_SOURCE_SHA&&r.dirty===false&&r.verdict==='pass'&&r.measurement_status==='complete'&&same(r.errors,[])&&same(r.breaches,[])&&r.growth.pass===true&&r.growth.variant==='assistant-off'&&screen?.chunk==='AssistantScreen'&&screen.emitted===false&&screen.documents.length>0&&screen.documents.every(doc=>doc.rendered===false&&doc.initial_script===false))
  need(same(m.log_prefix,{bytes:43459,sha256:'fcff730dae4e16737bf0c8e0fd33b121114514648759ceeadad993bd99b4b12b'})&&hash(log.subarray(0,m.log_prefix.bytes))===m.log_prefix.sha256&&log.length===43521&&log.toString('utf8').includes('(DEPLOY=0)')&&log.toString('utf8').trimEnd().endsWith('Выкат целиком: 496 с, код выхода 0'))
  const sidecars={'prepublication':['stable-numeric-prepublication.json',750,'b7a9298b80731e474f367b499e0d1c6a55229ea6749a112376669503992d0f3e'],'budget':['granular-numeric-budget.json',60085,'54c64ebe00cf9ddfc2ea320c28a823f655a7b10136c4bfdf3bc1ee0b613d8770'],'emission':['granular-numeric-emission.json',614,'fae15fb184d31065a44708ee2c02112021edd260062db9089bc1306fb387c45c']}
  for(const [key,[file,bytes,digest]] of Object.entries(sidecars)){need(same(m.stable_numeric_release_evidence[key],{file,bytes,sha256:digest})&&readExact(path.join(dir,file),digest,4*1024*1024).length===bytes)}
}
function verifyWorkerHistoricalHold(root,canonical,owner,load){
  const dir=path.join(canonical,'.codex-temp/deploy/bundle-artifacts','34d55659627e297f350c546f3e1c8221d4456e6c-20261230T181036499Z-78488'),m=json(readExact(path.join(dir,'manifest.json'),'be64624a36cba937cc287b6b11246ed9493561bd127abb3d5cd9aa277fb71ec7',4*1024*1024)),r=json(readExact(path.join(dir,'budget-report.json'),'8235a7de41d4f5009c090d4133c9bf417fff6f2eeb0f6b40298a08aa84f6cd91',4*1024*1024)),log=readExact(path.join(canonical,'.codex-temp/deploy/prod-34d556596-20261230T180155Z.log'),'6bed720d1d76f6c3819661818584fd52b6dcf9e3711b7af19abe80eeda4c2d95',16*1024*1024)
  const context=m.context,screen=r.measurements?.eager?.route_variants?.['assistant.html']
  need(m.source_sha===TAR_FIFTH_BASE_SHA&&m.reference_eligible===true&&m.original_exit_code===0&&same(m.reasons,[])&&m.report_sha256==='8235a7de41d4f5009c090d4133c9bf417fff6f2eeb0f6b40298a08aa84f6cd91'&&context.source_sha===TAR_FIFTH_BASE_SHA&&context.source_dirty===false&&context.layout.canonical===true&&context.layout.canonical_root===ISO_Q&&context.layout.project_root===ISO_DEPLOY&&context.layout.dependency_root===ISO_NEW&&context.flags.EXPO_PUBLIC_AI_ASSISTANT==='<unset>'&&context.run_id===r.build_run_id)
  need(r.sha===TAR_FIFTH_BASE_SHA&&r.dirty===false&&r.verdict==='pass'&&r.measurement_status==='complete'&&same(r.errors,[])&&same(r.breaches,[])&&r.growth.pass===true&&r.growth.variant==='assistant-off'&&screen?.chunk==='AssistantScreen'&&screen.emitted===false&&screen.documents.length>0&&screen.documents.every(doc=>doc.rendered===false&&doc.initial_script===false))
  need(same(m.log_prefix,{bytes:43454,sha256:'b54556a1610cd2673e8d5740bcbee8ad5a0c75ed306249db1644044b8cae8d7d'})&&hash(log.subarray(0,m.log_prefix.bytes))===m.log_prefix.sha256&&log.length===43516&&log.toString('utf8').includes('(DEPLOY=0)')&&log.toString('utf8').trimEnd().endsWith('Выкат целиком: 523 с, код выхода 0'))
  const sidecars={'prepublication':['stable-numeric-prepublication.json',750,'24321d109c73832fcf33acc3bd6f60d9725e5ae83c02122f01545a8eca356051'],'budget':['granular-numeric-budget.json',60085,'c2215fa3dee7987406601e0994bfa5d71efef8b8ab7bce0f1de5a80fb5000387'],'emission':['granular-numeric-emission.json',614,'c656bd1753e40e4be86c5e7f10aee8e182e70fbfac9a8910525a922b56269121']}
  for(const [key,[file,bytes,digest]] of Object.entries(sidecars)){need(same(m.stable_numeric_release_evidence[key],{file,bytes,sha256:digest})&&readExact(path.join(dir,file),digest,4*1024*1024).length===bytes)}
  const canonicalTerminal=load('6e6b8e7187a0e269c207c06620fee282f3d595806068bd052d3d4ee4c16bee0b'),pushTerminal=load('c01ef45a9f29f11f24dfe788bca1fd7a750d93018c43deca1224890ee665553b')
  need(canonicalTerminal.status==='PASS_ACTUAL_CANONICAL_DISABLED_OFF'&&canonicalTerminal.candidate===TAR_FIFTH_BASE_SHA&&canonicalTerminal.error===null&&canonicalTerminal.reports.length===1&&canonicalTerminal.reports[0].sha256===m.report_sha256)
  need(pushTerminal.status==='HOLD_NO_DEPLOY_AUTHORIZED'&&pushTerminal.candidate===TAR_FIFTH_BASE_SHA&&pushTerminal.canonical_terminal_sha256==='6e6b8e7187a0e269c207c06620fee282f3d595806068bd052d3d4ee4c16bee0b'&&pushTerminal.error==='HOLD host resource guard memory=54% disk=168326238208'&&pushTerminal.receipt===null&&same(pushTerminal.remote_after,{'refs/heads/main':SKIPPED,'refs/release/owner':owner.new_owner_token}))
}
function verifyPartitionHistoricalHold(root,canonical,owner,load){
  const dir=path.join(canonical,'.codex-temp/deploy/bundle-artifacts','ab021cbcab9f7bc87665f919932457de2326abbe-20261230T191516305Z-24409'),m=json(readExact(path.join(dir,'manifest.json'),'d8bd597d73176d4abe0c9439914362bf020a6ff53c14eabaf9f9f856b730e780',4*1024*1024)),r=json(readExact(path.join(dir,'budget-report.json'),'2dcbff5ff0ad314fcd19e738e43444e196d1d3bf6fe8730253c06b5864eafb76',4*1024*1024)),log=readExact(path.join(canonical,'.codex-temp/deploy/prod-ab021cbca-20261230T190547Z.log'),'7d50bb966c66b051976b04236eaeff19189572bdb4c5799caabc587398ab8a9b',16*1024*1024)
  const context=m.context,screen=r.measurements?.eager?.route_variants?.['assistant.html']
  need(m.source_sha===TAR_SIXTH_BASE_SHA&&m.reference_eligible===true&&m.original_exit_code===0&&same(m.reasons,[])&&m.report_sha256==='2dcbff5ff0ad314fcd19e738e43444e196d1d3bf6fe8730253c06b5864eafb76'&&context.source_sha===TAR_SIXTH_BASE_SHA&&context.source_dirty===false&&context.layout.canonical===true&&context.layout.canonical_root===ISO_Q&&context.layout.project_root===ISO_DEPLOY&&context.layout.dependency_root===ISO_NEW&&context.flags.EXPO_PUBLIC_AI_ASSISTANT==='<unset>'&&context.run_id===r.build_run_id)
  need(r.sha===TAR_SIXTH_BASE_SHA&&r.dirty===false&&r.verdict==='pass'&&r.measurement_status==='complete'&&same(r.errors,[])&&same(r.breaches,[])&&r.growth.pass===true&&r.growth.variant==='assistant-off'&&screen?.chunk==='AssistantScreen'&&screen.emitted===false&&screen.documents.length>0&&screen.documents.every(doc=>doc.rendered===false&&doc.initial_script===false))
  need(same(m.log_prefix,{bytes:43451,sha256:'641e528e5393976cd2d0c46e42967e77f430b91af65e15766e6a11babdc8c965'})&&hash(log.subarray(0,m.log_prefix.bytes))===m.log_prefix.sha256&&log.length===43513&&log.toString('utf8').includes('(DEPLOY=0)')&&log.toString('utf8').trimEnd().endsWith('Выкат целиком: 571 с, код выхода 0'))
  const sidecars={'prepublication':['stable-numeric-prepublication.json',750,'7e44189eee8b52cc630ebdf4275a1fd53e69d1e4a2d8b62b149562c81a554432'],'budget':['granular-numeric-budget.json',60085,'73bf984e95ca14804ad63d746c73ca2178048c21c8a0d277dca9bc61d1d8cfe6'],'emission':['granular-numeric-emission.json',614,'85f21908ad62f592bc50644a16fafc8de4df990bb78c098aceaa4009769e7190']}
  for(const [key,[file,bytes,digest]] of Object.entries(sidecars)){need(same(m.stable_numeric_release_evidence[key],{file,bytes,sha256:digest})&&readExact(path.join(dir,file),digest,4*1024*1024).length===bytes)}
  const canonicalTerminal=load('24f0c234de6a7f47607a1c1a400efb5d8ce8109b54baf4ad1898b696f6a5e02d'),pushTerminal=load('d66b1c46f0d3d82031404dbfe2c3d0eabdfcbdab70b406102bd2d9ed9fa793a4')
  need(canonicalTerminal.status==='PASS_ACTUAL_CANONICAL_DISABLED_OFF'&&canonicalTerminal.candidate===TAR_SIXTH_BASE_SHA&&canonicalTerminal.error===null&&canonicalTerminal.reports.length===1&&canonicalTerminal.reports[0].sha256===m.report_sha256)
  need(pushTerminal.status==='HOLD_NO_DEPLOY_AUTHORIZED'&&pushTerminal.candidate===TAR_SIXTH_BASE_SHA&&pushTerminal.canonical_terminal_sha256==='24f0c234de6a7f47607a1c1a400efb5d8ce8109b54baf4ad1898b696f6a5e02d'&&pushTerminal.error==='HOLD host resource guard memory=53% disk=166546862080'&&pushTerminal.receipt===null&&same(pushTerminal.remote_after,{'refs/heads/main':SKIPPED,'refs/release/owner':owner.new_owner_token}))
}
function verifyAndroidHistoricalHold(root,canonical,owner,load){
  const dir=path.join(canonical,'.codex-temp/deploy/bundle-artifacts','a746abfaf7176321fcaf8b3bcba659a8d5c0964a-20261230T214839661Z-29469'),m=json(readExact(path.join(dir,'manifest.json'),'443c61562a3489fe55081b7031d951697af5a4880752ac0b1b081efa9fb4d573',4*1024*1024)),r=json(readExact(path.join(dir,'budget-report.json'),'af46ee14dedc19a757bf824748a7e08693e8e2dc4c0f714414b35c5a6e1380f6',4*1024*1024)),log=readExact(path.join(canonical,'.codex-temp/deploy/prod-a746abfaf-20261230T213900Z.log'),'61ac4b2c260f9ecb8cac0996516409012ab26e5a288b4e24f5ebbaf5d1da336a',16*1024*1024)
  const context=m.context,screen=r.measurements?.eager?.route_variants?.['assistant.html']
  need(m.source_sha===TAR_EIGHTH_BASE_SHA&&m.reference_eligible===true&&m.original_exit_code===0&&same(m.reasons,[])&&m.report_sha256==='af46ee14dedc19a757bf824748a7e08693e8e2dc4c0f714414b35c5a6e1380f6'&&context.source_sha===TAR_EIGHTH_BASE_SHA&&context.source_dirty===false&&context.layout.canonical===true&&context.layout.canonical_root===ISO_Q&&context.layout.project_root===ISO_DEPLOY&&context.layout.dependency_root===ISO_NEW&&context.flags.EXPO_PUBLIC_AI_ASSISTANT==='<unset>'&&context.run_id===r.build_run_id)
  need(r.sha===TAR_EIGHTH_BASE_SHA&&r.dirty===false&&r.verdict==='pass'&&r.measurement_status==='complete'&&same(r.errors,[])&&same(r.breaches,[])&&r.growth.pass===true&&r.growth.variant==='assistant-off'&&screen?.chunk==='AssistantScreen'&&screen.emitted===false&&screen.documents.length>0&&screen.documents.every(doc=>doc.rendered===false&&doc.initial_script===false))
  need(same(m.log_prefix,{bytes:43451,sha256:'682fcdc2fbc3ea5d15f2932c2c534a1570b1c4c7593523d4ab1208fff2d84045'})&&hash(log.subarray(0,m.log_prefix.bytes))===m.log_prefix.sha256&&log.length===43513&&log.toString('utf8').includes('(DEPLOY=0)')&&log.toString('utf8').trimEnd().endsWith('Выкат целиком: 581 с, код выхода 0'))
  const sidecars={'prepublication':['stable-numeric-prepublication.json',750,'4680e3f8237bf7d5547dbad80bf2fa5555771bde4d6c149543ef3ab6ff65a192'],'budget':['granular-numeric-budget.json',60085,'e0513ebaacac2e787b0d2c11e54e1cefa5bf7183e9a06ba93728cbfdc0d51b20'],'emission':['granular-numeric-emission.json',614,'86adc06c10205ef4f50716bb570f120e63853ef50f29bedacc46a0b91ed4f128']}
  for(const [key,[file,bytes,digest]] of Object.entries(sidecars)){need(same(m.stable_numeric_release_evidence[key],{file,bytes,sha256:digest})&&readExact(path.join(dir,file),digest,4*1024*1024).length===bytes)}
  const canonicalTerminal=load('808ba61d472f2d3a4504e7c888f33cd135ff7eaf0630dfdd614fb31277f665c3'),pushTerminal=load('e4c53d8a8c9115373f39c8fd5d506b7a53544cceb47854b7ff1c71924d25b4e7')
  need(canonicalTerminal.status==='PASS_ACTUAL_CANONICAL_DISABLED_OFF'&&canonicalTerminal.candidate===TAR_EIGHTH_BASE_SHA&&canonicalTerminal.error===null&&canonicalTerminal.reports.length===1&&canonicalTerminal.reports[0].sha256===m.report_sha256)
  need(pushTerminal.status==='HOLD_NO_DEPLOY_AUTHORIZED'&&pushTerminal.candidate===TAR_EIGHTH_BASE_SHA&&pushTerminal.canonical_terminal_sha256==='808ba61d472f2d3a4504e7c888f33cd135ff7eaf0630dfdd614fb31277f665c3'&&pushTerminal.error==='HOLD ordinary native push rejected'&&pushTerminal.results.push.exit_code===1&&pushTerminal.receipt===null&&same(pushTerminal.remote_after,{'refs/heads/main':SKIPPED,'refs/release/owner':owner.new_owner_token}))
}
function verifyInterruptedPartitionHistoricalOff(root,canonical,load){
  const dir=path.join(canonical,'.codex-temp/deploy/bundle-artifacts','f6b58568d037d39c6a270e58e091fca26107a3b6-20261230T210231802Z-43205'),m=json(readExact(path.join(dir,'manifest.json'),'ffed6cabeddf0e306cdfdaf72ca8a00b0dc925363dd8be6f40da4f59847be4ff',4*1024*1024)),r=json(readExact(path.join(dir,'budget-report.json'),'b47cd2b1218954c6c172fd5beec0cd8d18f49f17ae7bb18c6b7e1abc77d26864',4*1024*1024)),log=readExact(path.join(canonical,'.codex-temp/deploy/prod-f6b58568d-20261230T203754Z.log'),'e50bf64196b98a08c98e2e8f244a6dbbd79ee58da51ff72890bcedd212aa8d57',16*1024*1024)
  const context=m.context,screen=r.measurements?.eager?.route_variants?.['assistant.html']
  need(m.source_sha===TAR_SEVENTH_BASE_SHA&&m.reference_eligible===true&&m.original_exit_code===0&&same(m.reasons,[])&&m.report_sha256==='b47cd2b1218954c6c172fd5beec0cd8d18f49f17ae7bb18c6b7e1abc77d26864'&&context.source_sha===TAR_SEVENTH_BASE_SHA&&context.source_dirty===false&&context.layout.canonical===true&&context.layout.canonical_root===ISO_Q&&context.layout.project_root===ISO_DEPLOY&&context.layout.dependency_root===ISO_NEW&&context.flags.EXPO_PUBLIC_AI_ASSISTANT==='<unset>'&&context.run_id===r.build_run_id)
  need(r.sha===TAR_SEVENTH_BASE_SHA&&r.dirty===false&&r.verdict==='pass'&&r.measurement_status==='complete'&&same(r.errors,[])&&same(r.breaches,[])&&r.growth.pass===true&&r.growth.variant==='assistant-off'&&screen?.chunk==='AssistantScreen'&&screen.emitted===false&&screen.documents.length>0&&screen.documents.every(doc=>doc.rendered===false&&doc.initial_script===false))
  need(same(m.log_prefix,{bytes:43455,sha256:'6c422b5f87d98e484d221448305ce556c0c28ee1ba9dac49d1ddc8112a44e0b3'})&&hash(log.subarray(0,m.log_prefix.bytes))===m.log_prefix.sha256&&log.length===43518&&log.toString('utf8').includes('(DEPLOY=0)')&&log.toString('utf8').trimEnd().endsWith('Выкат целиком: 1479 с, код выхода 0'))
  const sidecars={'prepublication':['stable-numeric-prepublication.json',750,'f69e7bc4ef50267d8a491341bb81498f25a9e0f80d1e8e295c25dcb5b1bed716'],'budget':['granular-numeric-budget.json',60085,'9eb68d4a8b019dbdf63765128ec53ae2fa683b7cd3f6715e0186739621b7ec1c'],'emission':['granular-numeric-emission.json',614,'59e35fd19bb20c080e105707aa510caac9a6dab870fcb99709a8dc7a255cf599']}
  for(const [key,[file,bytes,digest]] of Object.entries(sidecars)){need(same(m.stable_numeric_release_evidence[key],{file,bytes,sha256:digest})&&readExact(path.join(dir,file),digest,4*1024*1024).length===bytes)}
  const preserved=load('20930def91bcfa46d59fa938abf55fe046428cfdd89160a32468699c98111bfb'),recovered=load('2dc43290e2a9055f9ac939e3223045ca858b3d658be8dc19d38dee095cff8825')
  need(exact(preserved,['inode','observed_at','original_off_log_sha256','original_pid','original_terminal_present','preserved_path','status'])&&preserved.status==='PRESERVED_OWN_INACTIVE_LOCK_ONLY'&&preserved.inode===145749494&&preserved.original_pid===6300&&preserved.original_terminal_present===false&&preserved.original_off_log_sha256==='4dfe249d80bad0103e403dcd5c1fbe12af30351906ff09c9e874679c4d7fcbc6')
  need(exact(recovered,['actual_report_sha256','candidate','exit_code','finished_at','original_log_sha256','original_terminal_present','publication_authorized','recovered_log_sha256','samples','started_at','status'])&&recovered.status==='PASS_ACTUAL_RECOVERED_OFF_REPORT_READBACK_ONLY_NOT_ORIGINAL_TERMINAL'&&recovered.actual_report_sha256===m.report_sha256&&recovered.candidate===TAR_SEVENTH_BASE_SHA&&recovered.exit_code===0&&recovered.original_terminal_present===false&&recovered.publication_authorized===false&&recovered.original_log_sha256===preserved.original_off_log_sha256&&recovered.recovered_log_sha256==='a69997d5ab9864d454f2b2216b9fcadad0a11f914ba4b24f111d7d95a39f0c0e'&&Date.parse(preserved.observed_at)<Date.parse(recovered.started_at)&&Date.parse(recovered.started_at)<=Date.parse(recovered.finished_at))
  const original=isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',recovered.original_log_sha256),recovered.original_log_sha256,16384),readback=isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',recovered.recovered_log_sha256),recovered.recovered_log_sha256,16384)
  need(original.toString('utf8').trimEnd().endsWith('Assistant-disabled OFF bundle passed for '+TAR_SEVENTH_BASE_SHA+'; ON not built or qualified')&&readback.toString('utf8').trimEnd().endsWith('Assistant-disabled OFF bundle passed for '+TAR_SEVENTH_BASE_SHA+'; ON not built or qualified'))
}
// This is an ignored, generated source-only Android tree used by the mandatory
// Jest contracts. It is not a mobile build, signing artifact or publication.
const TAR_EIGHTH_ANDROID_INVENTORY='75591d8233623de99436b43e2a417adb3f8f22d19beab92d4710cbadb163cb10'
const TAR_EIGHTH_ANDROID_PREBUILD='9fc2107d5ee5fdd14e8c34d8b8838b70e039e91effa7e380921f3e673d748573'
const TAR_EIGHTH_ANDROID_DIAGNOSTIC='b51bddca20554f7674395fa218747585ce75fca63c89b8879c46e7200fd99afc'
const TAR_EIGHTH_ANDROID_DIAG_TERMINAL='e48843c7c74cf88989e4859b4c41ab6e9dd3f5973ddf9a8934a7f4c3d52b5e3e'
const TAR_EIGHTH_ANDROID_DIAG_REPORT='681cff2286a3148ff7cc98b0205be07217789a72092811b181b5022a0e6805f8'
const TAR_EIGHTH_ANDROID_DIAG_LOG='d88703f42532cd771876683685717838f3dfc124147a38b1f4167ac2f0b3e5b8'
const TAR_EIGHTH_ANDROID_SKIPPED_REPORT='21be9a92fb1cf873b2ce48531541d4b4558a3f458e149262462e646e3ab5955a'
const TAR_EIGHTH_ANDROID_SKIPPED_TERMINAL='3d365583282434a802202038af65abd91c6e025a40b6409da90840fc5b310953'
function validateGeneratedAndroidInventory(rows){
  need(Array.isArray(rows)&&rows.length===100)
  const names=new Set()
  for(const row of rows){
    need(Array.isArray(row)&&row.length===4)
    const [name,kind,mode,digest]=row
    need(typeof name==='string'&&name.length>0&&name===path.posix.normalize(name)&&!path.posix.isAbsolute(name)&&!name.split('/').some(part=>part==='.'||part==='..'||part==='')&&!name.includes(String.fromCharCode(92))&&!names.has(name)&&['d','f'].includes(kind)&&Number.isSafeInteger(mode)&&mode>=0&&mode<=0o777&&(kind==='d'?digest===null:hex(digest)))
    // The only key-like path allowed is the actual public SDK debug template.
    need(name==='app/debug.keystore'||!/(^|\/)(?:google-services\.json|[^/]*\.jks|[^/]*\.keystore|local\.properties|gradle\.properties\.secret|\.env[^/]*)$/i.test(name))
    names.add(name)
  }
  for(const required of ['app/build.gradle','app/src/main/AndroidManifest.xml','settings.gradle','gradle.properties','app/src/main/res/values/styles.xml'])need(rows.some(row=>row[0]===required&&row[1]==='f'))
  return rows
}
function verifyCurrentGeneratedAndroid(root,canonical,ownerRoot,load){
  const absent=file=>{try{fs.lstatSync(file);return false}catch(e){return e.code==='ENOENT'}}
  need(canonical===ISO_Q&&ownerRoot===path.join(path.dirname(ISO_Q),'worktrees/dot-release-c67-ua')&&[ISO_DEPLOY,ownerRoot].includes(root)&&absent(path.join(canonical,'android')))
  const prebuild=load(TAR_EIGHTH_ANDROID_PREBUILD),review=load(TAR_EIGHTH_ANDROID_DIAGNOSTIC),diag=load(TAR_EIGHTH_ANDROID_DIAG_TERMINAL),report=load(TAR_EIGHTH_ANDROID_DIAG_REPORT),prior=load(TAR_EIGHTH_ANDROID_SKIPPED_REPORT),priorTerminal=load(TAR_EIGHTH_ANDROID_SKIPPED_TERMINAL)
  const rows=validateGeneratedAndroidInventory(load(TAR_EIGHTH_ANDROID_INVENTORY))
  need(prebuild.status==='PASS_ACTUAL_GENERATED_ANDROID_SOURCE_ONLY'&&prebuild.candidate===TAR_EIGHTH_BASE_SHA&&prebuild.expo_exit===0&&prebuild.generated_android_rows===rows.length&&prebuild.generated_android_inventory_sha256===TAR_EIGHTH_ANDROID_INVENTORY&&same(prebuild.before,prebuild.after)&&same(prebuild.actual_changed_tracked_paths,[])&&same(prebuild.raw_before,prebuild.raw_after)&&prebuild.raw_after.cache===TAR_EIGHTH_CACHE)
  need(review.schema==='reviewed-c67-android-generated-two-suite-independent-diagnostic-v1'&&review.task===TASK&&review.candidate===TAR_EIGHTH_BASE_SHA&&review.status==='PASS_ACTUAL_INDEPENDENT_DIAGNOSTIC_ONLY'&&review.prepared_by!==review.reviewed_by&&review.full_mandatory_acceptance===false&&review.publication_authorized===false&&review.source_untouched===true&&review.generated_inventory_entries===100&&review.generated_inventory_sha256===TAR_EIGHTH_ANDROID_INVENTORY&&review.prebuild_terminal_sha256===TAR_EIGHTH_ANDROID_PREBUILD&&review.prior_skipped_report_sha256===TAR_EIGHTH_ANDROID_SKIPPED_REPORT&&review.diagnostic_terminal_sha256===TAR_EIGHTH_ANDROID_DIAG_TERMINAL&&review.diagnostic_report_sha256===TAR_EIGHTH_ANDROID_DIAG_REPORT&&review.diagnostic_log_sha256===TAR_EIGHTH_ANDROID_DIAG_LOG&&review.passed_suites===2&&review.passed_tests===33&&review.pending_tests===0&&same(review.raw_before,prebuild.raw_after)&&same(review.raw_after,prebuild.raw_after))
  const selected=['__tests__/config/android-config.test.ts','__tests__/config/android-native-compat-governance.test.ts']
  need(same(review.selected_suites,selected)&&diag.status==='ACTUAL_DIAGNOSTIC_ONLY'&&diag.candidate===TAR_EIGHTH_BASE_SHA&&diag.selected===2&&diag.selected_digest===hash(Buffer.from(selected.join('\0')))&&diag.exit_code===0&&diag.report_sha256===TAR_EIGHTH_ANDROID_DIAG_REPORT&&diag.log_sha256===TAR_EIGHTH_ANDROID_DIAG_LOG&&diag.source_clean===true&&diag.error===null&&same(diag.raw_before,prebuild.raw_after)&&same(diag.raw_after,prebuild.raw_after))
  need(priorTerminal.status==='ACTUAL_DIAGNOSTIC_ONLY'&&priorTerminal.candidate===TAR_EIGHTH_BASE_SHA&&priorTerminal.selected===128&&priorTerminal.report_sha256===TAR_EIGHTH_ANDROID_SKIPPED_REPORT&&priorTerminal.source_clean===true&&prior.numTotalTestSuites===128&&prior.numPassedTestSuites===127&&prior.numPendingTestSuites===1&&prior.numPendingTests===5&&prior.numPassedTests===1446)
  const suitePath=x=>path.relative(ownerRoot,x.name).split(path.sep).join('/')
  const skipped=prior.testResults.flatMap(x=>x.assertionResults.filter(a=>a.status==='pending').map(a=>({suite:suitePath(x),full_name:a.fullName.replace(/ \[пропуск: android\/ не сгенерирован \(expo prebuild, \.gitignore\)\]$/u,'')})))
  const passed=report.testResults.flatMap(x=>x.assertionResults.map(a=>({suite:suitePath(x),full_name:a.fullName,status:a.status})))
  need(skipped.length===5&&review.previous_pending_now_passed.length===5&&same(skipped.sort((a,b)=>a.full_name.localeCompare(b.full_name)),review.previous_pending_now_passed.slice().sort((a,b)=>a.full_name.localeCompare(b.full_name)))&&skipped.every(x=>passed.some(a=>a.suite===x.suite&&a.full_name===x.full_name&&a.status==='passed')))
  need(report.success===true&&report.wasInterrupted===false&&report.numTotalTestSuites===2&&report.numPassedTestSuites===2&&report.numPassedTests===33&&report.numTotalTests===33&&report.numPendingTests===0&&report.numPendingTestSuites===0&&report.numTodoTests===0&&report.numFailedTests===0&&report.testResults.every(x=>x.status==='passed'&&x.assertionResults.every(a=>a.status==='passed'))&&same(report.testResults.map(suitePath).sort(),selected))
  const android=path.join(ownerRoot,'android'),actual=new Map(),top=fs.lstatSync(android)
  need(top.isDirectory()&&!top.isSymbolicLink()&&fs.realpathSync(android)===android)
  // Establish exact path set before any generated file read. Unknown paths fail
  // closed, and no secret-bearing/native signing file can be introduced.
  const walk=(dir,base='')=>{for(const entry of fs.readdirSync(dir)){const name=base?base+'/'+entry:entry,file=path.join(dir,entry),st=fs.lstatSync(file);need(!st.isSymbolicLink()&&(st.isDirectory()||st.isFile())&&fs.realpathSync(file)===file);need(actual.size<rows.length);actual.set(name,{file,st});if(st.isDirectory())walk(file,name)}}
  walk(android);need(actual.size===rows.length&&rows.every(row=>actual.has(row[0])))
  for(const [name,kind,mode,digest] of rows){const {file,st}=actual.get(name);need((st.mode&0o7777)===mode&&(kind==='d'?st.isDirectory():st.isFile()&&isoReadStableDigest(file,16*1024*1024).sha256===digest))}
  need(absent(path.join(canonical,'android')))
}
function verifyFreshEpoch(root,canonical,owner,ownerDigest,prior,runtimeObjects,load){
  need(hex(TAR_FRESH_EPOCH)&&hex(TAR_FRESH_BACKEND_SHA,40)&&hex(TAR_FRESH_COLLECTOR)&&canonical===ISO_Q&&[ISO_DEPLOY,owner.new_owner_worktree].includes(root))
  const previous=load(TAR_FRESH_EPOCH),previousRenewed=load(TAR_RENEWED_EPOCH),previousSecond=load(TAR_NEXT_EPOCH),previousThird=load(TAR_THIRD_EPOCH),previousFourth=load(TAR_FOURTH_EPOCH),previousFifth=load(TAR_FIFTH_EPOCH),previousSixth=load(TAR_SIXTH_EPOCH),previousSeventh=load(TAR_SEVENTH_EPOCH),epoch=load(TAR_EIGHTH_EPOCH);validateEighthRenewedFreshEpoch(epoch,previousSeventh,previousSixth,previousFifth,previousFourth,previousThird,previousSecond,previousRenewed,previous,prior,owner,ownerDigest)
  for(const old of [previous,previousRenewed,previousSecond,previousThird,previousFourth,previousFifth,previousSixth,previousSeventh])validateIsolatedIndependent(load(old.independent_review_sha256),'fresh-admission',hash(Buffer.from(JSON.stringify(stable(Object.fromEntries(Object.entries(old).filter(([k])=>k!=='independent_review_sha256')))))))
  // Retain and verify the original independently observed object collector
  // artifact, even though its separate fresh observation has been superseded.
  const historicalObservation=load(previous.observation_sha256),historicalObjectCommand=load(historicalObservation.object_command_receipt_sha256)
  need(historicalObjectCommand.schema==='reviewed-c67-fresh-object-command-v1'&&historicalObjectCommand.task===TASK&&historicalObjectCommand.source_sha===TAR_FRESH_BASE_SHA&&historicalObjectCommand.collector_sha256===TAR_FRESH_OBJECT_COLLECTOR&&historicalObjectCommand.exit_code===0&&historicalObjectCommand.inventory_sha256===historicalObservation.object_inventory_sha256&&historicalObjectCommand.terminal_sha256===historicalObservation.object_terminal_sha256)
  isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',TAR_FRESH_OBJECT_COLLECTOR),TAR_FRESH_OBJECT_COLLECTOR,1024*1024)
  const previousRenewedObservation=load(previousRenewed.observation_sha256),previousRenewedObject=load(previousRenewedObservation.object_command_receipt_sha256)
  need(previousRenewedObject.schema==='reviewed-c67-fresh-object-command-v1'&&previousRenewedObject.task===TASK&&previousRenewedObject.source_sha===TAR_RENEWED_BASE_SHA&&previousRenewedObject.collector_sha256===TAR_RENEWED_OBJECT_COLLECTOR&&previousRenewedObject.exit_code===0&&previousRenewedObject.inventory_sha256===previousRenewedObservation.object_inventory_sha256&&previousRenewedObject.terminal_sha256===previousRenewedObservation.object_terminal_sha256)
  isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',TAR_RENEWED_OBJECT_COLLECTOR),TAR_RENEWED_OBJECT_COLLECTOR,1024*1024)
  const previousSecondObservation=load(previousSecond.observation_sha256),previousThirdObservation=load(previousThird.observation_sha256),previousFourthObservation=load(previousFourth.observation_sha256),previousFifthObservation=load(previousFifth.observation_sha256),previousSixthObservation=load(previousSixth.observation_sha256),previousSeventhObservation=load(previousSeventh.observation_sha256)
  const previousSecondBackend=load(previousSecond.backend_tracking_receipt_sha256)
  need(exact(previousSecondBackend,['schema','task','backend_sha','actual_server_head','tracked_artifact','tracked_helper_sha256','server_helper_sha256','observed_at'])&&previousSecondBackend.schema==='reviewed-c67-fresh-backend-helper-v1'&&previousSecondBackend.task===TASK&&previousSecondBackend.backend_sha===TAR_FRESH_BACKEND_SHA&&previousSecondBackend.actual_server_head===TAR_FRESH_BACKEND_SHA&&previousSecondBackend.tracked_artifact==='deploy/prod/web_ssr_release.py'&&previousSecondBackend.tracked_helper_sha256===HELPER&&previousSecondBackend.server_helper_sha256===HELPER&&Number.isFinite(Date.parse(previousSecondBackend.observed_at))&&Date.parse(previousSecondBackend.observed_at)>=Date.parse(previousSecond.observed_start_at)&&Date.parse(previousSecondBackend.observed_at)<=Date.parse(previousSecond.observed_end_at))
  const previousThirdBackend=load(previousThird.backend_tracking_receipt_sha256)
  need(exact(previousThirdBackend,['schema','task','backend_sha','actual_server_head','tracked_artifact','tracked_helper_sha256','server_helper_sha256','observed_at'])&&previousThirdBackend.schema==='reviewed-c67-fresh-backend-helper-v1'&&previousThirdBackend.task===TASK&&previousThirdBackend.backend_sha===TAR_FRESH_BACKEND_SHA&&previousThirdBackend.actual_server_head===TAR_FRESH_BACKEND_SHA&&previousThirdBackend.tracked_artifact==='deploy/prod/web_ssr_release.py'&&previousThirdBackend.tracked_helper_sha256===HELPER&&previousThirdBackend.server_helper_sha256===HELPER&&Number.isFinite(Date.parse(previousThirdBackend.observed_at))&&Date.parse(previousThirdBackend.observed_at)>=Date.parse(previousThird.observed_start_at)&&Date.parse(previousThirdBackend.observed_at)<=Date.parse(previousThird.observed_end_at))
  const previousFourthBackend=load(previousFourth.backend_tracking_receipt_sha256)
  need(exact(previousFourthBackend,['schema','task','backend_sha','actual_server_head','tracked_artifact','tracked_helper_sha256','server_helper_sha256','observed_at'])&&previousFourthBackend.schema==='reviewed-c67-fresh-backend-helper-v1'&&previousFourthBackend.task===TASK&&previousFourthBackend.backend_sha===TAR_FRESH_BACKEND_SHA&&previousFourthBackend.actual_server_head===TAR_FRESH_BACKEND_SHA&&previousFourthBackend.tracked_artifact==='deploy/prod/web_ssr_release.py'&&previousFourthBackend.tracked_helper_sha256===HELPER&&previousFourthBackend.server_helper_sha256===HELPER&&Number.isFinite(Date.parse(previousFourthBackend.observed_at))&&Date.parse(previousFourthBackend.observed_at)>=Date.parse(previousFourth.observed_start_at)&&Date.parse(previousFourthBackend.observed_at)<=Date.parse(previousFourth.observed_end_at))
  const previousFifthBackend=load(previousFifth.backend_tracking_receipt_sha256)
  need(exact(previousFifthBackend,['schema','task','backend_sha','actual_server_head','tracked_artifact','tracked_helper_sha256','server_helper_sha256','observed_at'])&&previousFifthBackend.schema==='reviewed-c67-fresh-backend-helper-v1'&&previousFifthBackend.task===TASK&&previousFifthBackend.backend_sha===TAR_FRESH_BACKEND_SHA&&previousFifthBackend.actual_server_head===TAR_FRESH_BACKEND_SHA&&previousFifthBackend.tracked_artifact==='deploy/prod/web_ssr_release.py'&&previousFifthBackend.tracked_helper_sha256===HELPER&&previousFifthBackend.server_helper_sha256===HELPER&&Number.isFinite(Date.parse(previousFifthBackend.observed_at))&&Date.parse(previousFifthBackend.observed_at)>=Date.parse(previousFifth.observed_start_at)&&Date.parse(previousFifthBackend.observed_at)<=Date.parse(previousFifth.observed_end_at))
  const previousSixthBackend=load(previousSixth.backend_tracking_receipt_sha256)
  need(exact(previousSixthBackend,['schema','task','backend_sha','actual_server_head','tracked_artifact','tracked_helper_sha256','server_helper_sha256','observed_at'])&&previousSixthBackend.schema==='reviewed-c67-fresh-backend-helper-v1'&&previousSixthBackend.task===TASK&&previousSixthBackend.backend_sha===TAR_FRESH_BACKEND_SHA&&previousSixthBackend.actual_server_head===TAR_FRESH_BACKEND_SHA&&previousSixthBackend.tracked_artifact==='deploy/prod/web_ssr_release.py'&&previousSixthBackend.tracked_helper_sha256===HELPER&&previousSixthBackend.server_helper_sha256===HELPER&&Number.isFinite(Date.parse(previousSixthBackend.observed_at))&&Date.parse(previousSixthBackend.observed_at)>=Date.parse(previousSixth.observed_start_at)&&Date.parse(previousSixthBackend.observed_at)<=Date.parse(previousSixth.observed_end_at))
  const previousSeventhBackend=load(previousSeventh.backend_tracking_receipt_sha256)
  need(exact(previousSeventhBackend,['schema','task','backend_sha','actual_server_head','tracked_artifact','tracked_helper_sha256','server_helper_sha256','observed_at'])&&previousSeventhBackend.schema==='reviewed-c67-fresh-backend-helper-v1'&&previousSeventhBackend.task===TASK&&previousSeventhBackend.backend_sha===TAR_FRESH_BACKEND_SHA&&previousSeventhBackend.actual_server_head===TAR_FRESH_BACKEND_SHA&&previousSeventhBackend.tracked_artifact==='deploy/prod/web_ssr_release.py'&&previousSeventhBackend.tracked_helper_sha256===HELPER&&previousSeventhBackend.server_helper_sha256===HELPER&&Number.isFinite(Date.parse(previousSeventhBackend.observed_at))&&Date.parse(previousSeventhBackend.observed_at)>=Date.parse(previousSeventh.observed_start_at)&&Date.parse(previousSeventhBackend.observed_at)<=Date.parse(previousSeventh.observed_end_at))
  const trackedBackend=load(epoch.backend_tracking_receipt_sha256)
  need(exact(trackedBackend,['schema','task','backend_sha','actual_server_head','tracked_artifact','tracked_helper_sha256','server_helper_sha256','observed_at'])&&trackedBackend.schema==='reviewed-c67-fresh-backend-helper-v1'&&trackedBackend.task===TASK&&trackedBackend.backend_sha===TAR_FRESH_BACKEND_SHA&&trackedBackend.actual_server_head===TAR_FRESH_BACKEND_SHA&&trackedBackend.tracked_artifact==='deploy/prod/web_ssr_release.py'&&trackedBackend.tracked_helper_sha256===HELPER&&trackedBackend.server_helper_sha256===HELPER&&Number.isFinite(Date.parse(trackedBackend.observed_at))&&Date.parse(trackedBackend.observed_at)>=Date.parse(epoch.observed_start_at)&&Date.parse(trackedBackend.observed_at)<=Date.parse(epoch.observed_end_at))
  const historical=json(readExact(path.join(canonical,'.codex-temp/deploy/unpublished-lineage',REGISTRY+'.json'),REGISTRY,8192))
  verifyFourthOldGeneratedProof(canonical,load)
  verifyFreshGeneratedRuntime(root,canonical,owner,load(epoch.generated_cache_sha256),load)
  const beforeRegistry=load(epoch.registry_before_sha256),afterRegistry=load(epoch.registry_after_sha256);validateFreshRegistry(beforeRegistry,historical,epoch);validateFreshRegistry(afterRegistry,historical,epoch);need(epoch.registry_before_sha256!==epoch.registry_after_sha256&&Date.parse(beforeRegistry.observed_at)<Date.parse(afterRegistry.observed_at))
  const observed=load(epoch.observation_sha256),record=readReviewBytes(tracked(root,'HEAD',FILE)),e=record.dependency.evidence,install=load(e.isolated_install)
  validateFreshObservation(observed,owner,epoch,{raw:load(install.fresh_full_inventory_readback_sha256),tar:load(e.tar_transition),env:load(e.isolated_env),archives:load(e.isolated_archive),performance:load(PERF_PORTABLE_SCOPE)})
  validateFreshObservation(previousRenewedObservation,owner,previousRenewed,{raw:load(install.fresh_full_inventory_readback_sha256),tar:load(e.tar_transition),env:load(e.isolated_env),archives:load(e.isolated_archive),performance:load(PERF_PORTABLE_SCOPE)})
  for(const phase of ['before','after']){
    const receipt=load(previousRenewedObservation[phase+'_receipt_sha256'])
    verifyFreshPhase(canonical,receipt,phase,previousRenewed,previousRenewedObservation,load);verifyRenewedCacheObservation(root,canonical,previousRenewed,phase,receipt,load)
    validateFreshRegistry(load(previousRenewed['registry_'+phase+'_sha256']),historical,previousRenewed)
  }
  validateFreshObservation(previousSecondObservation,owner,previousSecond,{raw:load(install.fresh_full_inventory_readback_sha256),tar:load(e.tar_transition),env:load(e.isolated_env),archives:load(e.isolated_archive),performance:load(PERF_PORTABLE_SCOPE)})
  for(const phase of ['before','after']){
    const receipt=load(previousSecondObservation[phase+'_receipt_sha256'])
    verifyFreshPhase(canonical,receipt,phase,previousSecond,previousSecondObservation,load);verifyRenewedCacheObservation(root,canonical,previousSecond,phase,receipt,load)
    validateFreshRegistry(load(previousSecond['registry_'+phase+'_sha256']),historical,previousSecond)
  }
  const oldBeforeRegistry=load(previousSecond.registry_before_sha256),oldAfterRegistry=load(previousSecond.registry_after_sha256),oldBeforePhase=load(previousSecondObservation.before_receipt_sha256),oldAfterPhase=load(previousSecondObservation.after_receipt_sha256)
  need(previousSecond.registry_before_sha256!==previousSecond.registry_after_sha256&&Date.parse(oldBeforeRegistry.observed_at)<Date.parse(oldAfterRegistry.observed_at)&&Date.parse(oldBeforeRegistry.observed_at)<=Date.parse(oldBeforePhase.started_at)&&Date.parse(oldBeforePhase.finished_at)<=Date.parse(oldAfterPhase.started_at)&&Date.parse(oldAfterPhase.finished_at)<=Date.parse(oldAfterRegistry.observed_at))
  validateFreshObservation(previousThirdObservation,owner,previousThird,{raw:load(install.fresh_full_inventory_readback_sha256),tar:load(e.tar_transition),env:load(e.isolated_env),archives:load(e.isolated_archive),performance:load(PERF_PORTABLE_SCOPE)})
  for(const phase of ['before','after']){
    const receipt=load(previousThirdObservation[phase+'_receipt_sha256'])
    verifyFreshPhase(canonical,receipt,phase,previousThird,previousThirdObservation,load);verifyRenewedCacheObservation(root,canonical,previousThird,phase,receipt,load)
    validateFreshRegistry(load(previousThird['registry_'+phase+'_sha256']),historical,previousThird)
  }
  const thirdBeforeRegistry=load(previousThird.registry_before_sha256),thirdAfterRegistry=load(previousThird.registry_after_sha256),thirdBeforePhase=load(previousThirdObservation.before_receipt_sha256),thirdAfterPhase=load(previousThirdObservation.after_receipt_sha256)
  need(previousThird.registry_before_sha256!==previousThird.registry_after_sha256&&Date.parse(thirdBeforeRegistry.observed_at)<Date.parse(thirdAfterRegistry.observed_at)&&Date.parse(thirdBeforeRegistry.observed_at)<=Date.parse(thirdBeforePhase.started_at)&&Date.parse(thirdBeforePhase.finished_at)<=Date.parse(thirdAfterPhase.started_at)&&Date.parse(thirdAfterPhase.finished_at)<=Date.parse(thirdAfterRegistry.observed_at))
  validateFreshObservation(previousFourthObservation,owner,previousFourth,{raw:load(install.fresh_full_inventory_readback_sha256),tar:load(e.tar_transition),env:load(e.isolated_env),archives:load(e.isolated_archive),performance:load(PERF_PORTABLE_SCOPE)})
  for(const phase of ['before','after']){
    const receipt=load(previousFourthObservation[phase+'_receipt_sha256'])
    verifyFreshPhase(canonical,receipt,phase,previousFourth,previousFourthObservation,load);verifyRenewedCacheObservation(root,canonical,previousFourth,phase,receipt,load)
    validateFreshRegistry(load(previousFourth['registry_'+phase+'_sha256']),historical,previousFourth)
  }
  const fourthBeforeRegistry=load(previousFourth.registry_before_sha256),fourthAfterRegistry=load(previousFourth.registry_after_sha256),fourthBeforePhase=load(previousFourthObservation.before_receipt_sha256),fourthAfterPhase=load(previousFourthObservation.after_receipt_sha256)
  need(previousFourth.registry_before_sha256!==previousFourth.registry_after_sha256&&Date.parse(fourthBeforeRegistry.observed_at)<Date.parse(fourthAfterRegistry.observed_at)&&Date.parse(fourthBeforeRegistry.observed_at)<=Date.parse(fourthBeforePhase.started_at)&&Date.parse(fourthBeforePhase.finished_at)<=Date.parse(fourthAfterPhase.started_at)&&Date.parse(fourthAfterPhase.finished_at)<=Date.parse(fourthAfterRegistry.observed_at))
  validateFreshObservation(previousFifthObservation,owner,previousFifth,{raw:load(install.fresh_full_inventory_readback_sha256),tar:load(e.tar_transition),env:load(e.isolated_env),archives:load(e.isolated_archive),performance:load(PERF_PORTABLE_SCOPE)})
  for(const phase of ['before','after']){
    const receipt=load(previousFifthObservation[phase+'_receipt_sha256'])
    verifyFreshPhase(canonical,receipt,phase,previousFifth,previousFifthObservation,load);verifyRenewedCacheObservation(root,canonical,previousFifth,phase,receipt,load)
    validateFreshRegistry(load(previousFifth['registry_'+phase+'_sha256']),historical,previousFifth)
  }
  const fifthBeforeRegistry=load(previousFifth.registry_before_sha256),fifthAfterRegistry=load(previousFifth.registry_after_sha256),fifthBeforePhase=load(previousFifthObservation.before_receipt_sha256),fifthAfterPhase=load(previousFifthObservation.after_receipt_sha256)
  need(previousFifth.registry_before_sha256!==previousFifth.registry_after_sha256&&Date.parse(fifthBeforeRegistry.observed_at)<Date.parse(fifthAfterRegistry.observed_at)&&Date.parse(fifthBeforeRegistry.observed_at)<=Date.parse(fifthBeforePhase.started_at)&&Date.parse(fifthBeforePhase.finished_at)<=Date.parse(fifthAfterPhase.started_at)&&Date.parse(fifthAfterPhase.finished_at)<=Date.parse(fifthAfterRegistry.observed_at))
  validateFreshObservation(previousSixthObservation,owner,previousSixth,{raw:load(install.fresh_full_inventory_readback_sha256),tar:load(e.tar_transition),env:load(e.isolated_env),archives:load(e.isolated_archive),performance:load(PERF_PORTABLE_SCOPE)})
  for(const phase of ['before','after']){
    const receipt=load(previousSixthObservation[phase+'_receipt_sha256'])
    verifyFreshPhase(canonical,receipt,phase,previousSixth,previousSixthObservation,load);verifyRenewedCacheObservation(root,canonical,previousSixth,phase,receipt,load)
    validateFreshRegistry(load(previousSixth['registry_'+phase+'_sha256']),historical,previousSixth)
  }
  const sixthBeforeRegistry=load(previousSixth.registry_before_sha256),sixthAfterRegistry=load(previousSixth.registry_after_sha256),sixthBeforePhase=load(previousSixthObservation.before_receipt_sha256),sixthAfterPhase=load(previousSixthObservation.after_receipt_sha256)
  need(previousSixth.registry_before_sha256!==previousSixth.registry_after_sha256&&Date.parse(sixthBeforeRegistry.observed_at)<Date.parse(sixthAfterRegistry.observed_at)&&Date.parse(sixthBeforeRegistry.observed_at)<=Date.parse(sixthBeforePhase.started_at)&&Date.parse(sixthBeforePhase.finished_at)<=Date.parse(sixthAfterPhase.started_at)&&Date.parse(sixthAfterPhase.finished_at)<=Date.parse(sixthAfterRegistry.observed_at))
  validateFreshObservation(previousSeventhObservation,owner,previousSeventh,{raw:load(install.fresh_full_inventory_readback_sha256),tar:load(e.tar_transition),env:load(e.isolated_env),archives:load(e.isolated_archive),performance:load(PERF_PORTABLE_SCOPE)})
  for(const phase of ['before','after']){
    const receipt=load(previousSeventhObservation[phase+'_receipt_sha256'])
    verifyFreshPhase(canonical,receipt,phase,previousSeventh,previousSeventhObservation,load);verifyRenewedCacheObservation(root,canonical,previousSeventh,phase,receipt,load)
    validateFreshRegistry(load(previousSeventh['registry_'+phase+'_sha256']),historical,previousSeventh)
  }
  const seventhBeforeRegistry=load(previousSeventh.registry_before_sha256),seventhAfterRegistry=load(previousSeventh.registry_after_sha256),seventhBeforePhase=load(previousSeventhObservation.before_receipt_sha256),seventhAfterPhase=load(previousSeventhObservation.after_receipt_sha256)
  need(previousSeventh.registry_before_sha256!==previousSeventh.registry_after_sha256&&Date.parse(seventhBeforeRegistry.observed_at)<Date.parse(seventhAfterRegistry.observed_at)&&Date.parse(seventhBeforeRegistry.observed_at)<=Date.parse(seventhBeforePhase.started_at)&&Date.parse(seventhBeforePhase.finished_at)<=Date.parse(seventhAfterPhase.started_at)&&Date.parse(seventhAfterPhase.finished_at)<=Date.parse(seventhAfterRegistry.observed_at))
  const before=load(observed.before_receipt_sha256),after=load(observed.after_receipt_sha256);verifyFreshPhase(canonical,before,'before',epoch,observed,load);verifyFreshPhase(canonical,after,'after',epoch,observed,load);verifyRenewedCacheObservation(root,canonical,epoch,'before',before,load);verifyRenewedCacheObservation(root,canonical,epoch,'after',after,load);need(Date.parse(beforeRegistry.observed_at)<=Date.parse(before.started_at)&&Date.parse(before.finished_at)<=Date.parse(after.started_at)&&Date.parse(after.finished_at)<=Date.parse(afterRegistry.observed_at))
  validateIsolatedIndependent(load(epoch.independent_review_sha256),'fresh-admission',hash(Buffer.from(JSON.stringify(stable(Object.fromEntries(Object.entries(epoch).filter(([k])=>k!=='independent_review_sha256')))))))
  const inventory=json(isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',observed.object_inventory_sha256),observed.object_inventory_sha256,32*1024*1024));validateIsolatedObjectInventory(inventory)
  const currentManifest=load(runtimeObjects.closure_manifest_sha256),current=json(isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',currentManifest.object_inventory_sha256),currentManifest.object_inventory_sha256,32*1024*1024));validateIsolatedObjectInventory(current)
  const historicalManifest=load(TAR_FRESH_V13_MANIFEST);need(historicalManifest.object_inventory_sha256===TAR_FRESH_V13_INVENTORY&&historicalManifest.full_reachable_object_closure_verified===true)
  const previousManifest=load(TAR_RENEWED_PRIOR_MANIFEST);need(previousManifest.object_inventory_sha256===TAR_RENEWED_PRIOR_INVENTORY&&previousManifest.full_reachable_object_closure_verified===true)
  const nextManifest=load(TAR_NEXT_PRIOR_MANIFEST);need(nextManifest.object_inventory_sha256===TAR_NEXT_PRIOR_INVENTORY&&nextManifest.full_reachable_object_closure_verified===true)
  {
  const secondInventory=json(isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',previousSecondObservation.object_inventory_sha256),previousSecondObservation.object_inventory_sha256,32*1024*1024));validateIsolatedObjectInventory(secondInventory)
  const secondBefore=load(previousSecondObservation.before_receipt_sha256),secondAfter=load(previousSecondObservation.after_receipt_sha256)
  const priorInventory=json(isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',TAR_NEXT_PRIOR_INVENTORY),TAR_NEXT_PRIOR_INVENTORY,32*1024*1024)),reachable=isoGit(root,['rev-list','--objects','--no-object-names',TAR_NEXT_BASE_SHA,owner.new_owner_token],{timeout:120000}).split('\n');need(reachable.every(x=>hex(x,40)));validateFreshInventory(secondInventory,priorInventory,reachable,current)
  const objectCommand=load(previousSecondObservation.object_command_receipt_sha256);need(exact(objectCommand,['schema','task','source_sha','collector_sha256','collector_argv','started_at','finished_at','exit_code','stdout_sha256','inventory_sha256','terminal_sha256'])&&objectCommand.schema==='reviewed-c67-fresh-object-command-v1'&&objectCommand.task===TASK&&objectCommand.source_sha===TAR_NEXT_BASE_SHA&&objectCommand.collector_sha256===TAR_NEXT_OBJECT_COLLECTOR&&same(objectCommand.collector_argv,['/usr/bin/python3','-I','-B',TAR_NEXT_COLLECTOR_DIR+'/collect-final-objects.py'])&&objectCommand.exit_code===0&&objectCommand.inventory_sha256===previousSecondObservation.object_inventory_sha256&&objectCommand.terminal_sha256===previousSecondObservation.object_terminal_sha256&&Date.parse(secondBefore.finished_at)<=Date.parse(objectCommand.started_at)&&Date.parse(objectCommand.started_at)<=Date.parse(objectCommand.finished_at)&&Date.parse(objectCommand.finished_at)<=Date.parse(secondAfter.started_at));isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',TAR_NEXT_OBJECT_COLLECTOR),TAR_NEXT_OBJECT_COLLECTOR,1024*1024);need(same(json(isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',objectCommand.stdout_sha256),objectCommand.stdout_sha256,16384)),{status:'PASS_ACTUAL_FRESH_OBJECTS',inventory_sha256:previousSecondObservation.object_inventory_sha256,terminal_sha256:previousSecondObservation.object_terminal_sha256}))
  const priorIdSet=new Set(priorInventory.object_ids),objectTerminal=load(previousSecondObservation.object_terminal_sha256);need(exact(objectTerminal,['observed_at','fsck_exit','fsck_sha256','prior_inventory_sha256','ids','entries','added_ids','source'])&&objectTerminal.fsck_exit===0&&objectTerminal.prior_inventory_sha256===TAR_NEXT_PRIOR_INVENTORY&&objectTerminal.source===TAR_NEXT_BASE_SHA&&objectTerminal.ids===secondInventory.object_ids.length&&objectTerminal.entries===secondInventory.entries.length&&same(objectTerminal.added_ids,secondInventory.object_ids.filter(x=>!priorIdSet.has(x)))&&Date.parse(objectCommand.started_at)<=Date.parse(objectTerminal.observed_at)&&Date.parse(objectTerminal.observed_at)<=Date.parse(objectCommand.finished_at));isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',objectTerminal.fsck_sha256),objectTerminal.fsck_sha256,16*1024*1024)
  }
  const thirdManifest=load(TAR_THIRD_PRIOR_MANIFEST);need(thirdManifest.object_inventory_sha256===TAR_THIRD_PRIOR_INVENTORY&&thirdManifest.full_reachable_object_closure_verified===true)
  {
  const thirdInventory=json(isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',previousThirdObservation.object_inventory_sha256),previousThirdObservation.object_inventory_sha256,32*1024*1024));validateIsolatedObjectInventory(thirdInventory)
  const thirdBefore=load(previousThirdObservation.before_receipt_sha256),thirdAfter=load(previousThirdObservation.after_receipt_sha256)
  const priorInventory=json(isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',TAR_THIRD_PRIOR_INVENTORY),TAR_THIRD_PRIOR_INVENTORY,32*1024*1024)),reachable=isoGit(root,['rev-list','--objects','--no-object-names',TAR_THIRD_BASE_SHA,owner.new_owner_token],{timeout:120000}).split('\n');need(reachable.every(x=>hex(x,40)));validateFreshInventory(thirdInventory,priorInventory,reachable,current)
  const objectCommand=load(previousThirdObservation.object_command_receipt_sha256);need(exact(objectCommand,['schema','task','source_sha','collector_sha256','collector_argv','started_at','finished_at','exit_code','stdout_sha256','inventory_sha256','terminal_sha256'])&&objectCommand.schema==='reviewed-c67-fresh-object-command-v1'&&objectCommand.task===TASK&&objectCommand.source_sha===TAR_THIRD_BASE_SHA&&objectCommand.collector_sha256===TAR_THIRD_OBJECT_COLLECTOR&&same(objectCommand.collector_argv,['/usr/bin/python3','-I','-B',TAR_THIRD_COLLECTOR_DIR+'/collect-final-objects.py'])&&objectCommand.exit_code===0&&objectCommand.inventory_sha256===previousThirdObservation.object_inventory_sha256&&objectCommand.terminal_sha256===previousThirdObservation.object_terminal_sha256&&Date.parse(thirdBefore.finished_at)<=Date.parse(objectCommand.started_at)&&Date.parse(objectCommand.started_at)<=Date.parse(objectCommand.finished_at)&&Date.parse(objectCommand.finished_at)<=Date.parse(thirdAfter.started_at));isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',TAR_THIRD_OBJECT_COLLECTOR),TAR_THIRD_OBJECT_COLLECTOR,1024*1024);need(same(json(isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',objectCommand.stdout_sha256),objectCommand.stdout_sha256,16384)),{status:'PASS_ACTUAL_FRESH_OBJECTS',inventory_sha256:previousThirdObservation.object_inventory_sha256,terminal_sha256:previousThirdObservation.object_terminal_sha256}))
  const priorIdSet=new Set(priorInventory.object_ids),objectTerminal=load(previousThirdObservation.object_terminal_sha256);need(exact(objectTerminal,['observed_at','fsck_exit','fsck_sha256','prior_inventory_sha256','ids','entries','added_ids','source'])&&objectTerminal.fsck_exit===0&&objectTerminal.prior_inventory_sha256===TAR_THIRD_PRIOR_INVENTORY&&objectTerminal.source===TAR_THIRD_BASE_SHA&&objectTerminal.ids===thirdInventory.object_ids.length&&objectTerminal.entries===thirdInventory.entries.length&&same(objectTerminal.added_ids,thirdInventory.object_ids.filter(x=>!priorIdSet.has(x)))&&Date.parse(objectCommand.started_at)<=Date.parse(objectTerminal.observed_at)&&Date.parse(objectTerminal.observed_at)<=Date.parse(objectCommand.finished_at));isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',objectTerminal.fsck_sha256),objectTerminal.fsck_sha256,16*1024*1024)
  }
  const fourthManifest=load(TAR_FOURTH_PRIOR_MANIFEST);need(fourthManifest.object_inventory_sha256===TAR_FOURTH_PRIOR_INVENTORY&&fourthManifest.full_reachable_object_closure_verified===true)
  {
  const fourthInventory=json(isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',previousFourthObservation.object_inventory_sha256),previousFourthObservation.object_inventory_sha256,32*1024*1024));validateIsolatedObjectInventory(fourthInventory)
  const fourthBefore=load(previousFourthObservation.before_receipt_sha256),fourthAfter=load(previousFourthObservation.after_receipt_sha256)
  const priorInventory=json(isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',TAR_FOURTH_PRIOR_INVENTORY),TAR_FOURTH_PRIOR_INVENTORY,32*1024*1024)),reachable=isoGit(root,['rev-list','--objects','--no-object-names',TAR_FOURTH_BASE_SHA,owner.new_owner_token],{timeout:120000}).split('\n');need(reachable.every(x=>hex(x,40)));validateFreshInventory(fourthInventory,priorInventory,reachable,current)
  const objectCommand=load(previousFourthObservation.object_command_receipt_sha256);need(exact(objectCommand,['schema','task','source_sha','collector_sha256','collector_argv','started_at','finished_at','exit_code','stdout_sha256','inventory_sha256','terminal_sha256'])&&objectCommand.schema==='reviewed-c67-fresh-object-command-v1'&&objectCommand.task===TASK&&objectCommand.source_sha===TAR_FOURTH_BASE_SHA&&objectCommand.collector_sha256===TAR_FOURTH_OBJECT_COLLECTOR&&same(objectCommand.collector_argv,['/usr/bin/python3','-I','-B',TAR_FOURTH_COLLECTOR_DIR+'/collect-final-objects.py'])&&objectCommand.exit_code===0&&objectCommand.inventory_sha256===previousFourthObservation.object_inventory_sha256&&objectCommand.terminal_sha256===previousFourthObservation.object_terminal_sha256&&Date.parse(fourthBefore.finished_at)<=Date.parse(objectCommand.started_at)&&Date.parse(objectCommand.started_at)<=Date.parse(objectCommand.finished_at)&&Date.parse(objectCommand.finished_at)<=Date.parse(fourthAfter.started_at));isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',TAR_FOURTH_OBJECT_COLLECTOR),TAR_FOURTH_OBJECT_COLLECTOR,1024*1024);need(same(json(isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',objectCommand.stdout_sha256),objectCommand.stdout_sha256,16384)),{status:'PASS_ACTUAL_FRESH_OBJECTS',inventory_sha256:previousFourthObservation.object_inventory_sha256,terminal_sha256:previousFourthObservation.object_terminal_sha256}))
  const priorIdSet=new Set(priorInventory.object_ids),objectTerminal=load(previousFourthObservation.object_terminal_sha256);need(exact(objectTerminal,['observed_at','fsck_exit','fsck_sha256','prior_inventory_sha256','ids','entries','added_ids','source'])&&objectTerminal.fsck_exit===0&&objectTerminal.prior_inventory_sha256===TAR_FOURTH_PRIOR_INVENTORY&&objectTerminal.source===TAR_FOURTH_BASE_SHA&&objectTerminal.ids===fourthInventory.object_ids.length&&objectTerminal.entries===fourthInventory.entries.length&&same(objectTerminal.added_ids,fourthInventory.object_ids.filter(x=>!priorIdSet.has(x)))&&Date.parse(objectCommand.started_at)<=Date.parse(objectTerminal.observed_at)&&Date.parse(objectTerminal.observed_at)<=Date.parse(objectCommand.finished_at));isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',objectTerminal.fsck_sha256),objectTerminal.fsck_sha256,16*1024*1024)
  }
  const fifthManifest=load(TAR_FIFTH_PRIOR_MANIFEST);need(fifthManifest.object_inventory_sha256===TAR_FIFTH_PRIOR_INVENTORY&&fifthManifest.full_reachable_object_closure_verified===true)
  {
  const fifthInventory=json(isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',previousFifthObservation.object_inventory_sha256),previousFifthObservation.object_inventory_sha256,32*1024*1024));validateIsolatedObjectInventory(fifthInventory)
  const fifthBefore=load(previousFifthObservation.before_receipt_sha256),fifthAfter=load(previousFifthObservation.after_receipt_sha256)
  const priorInventory=json(isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',TAR_FIFTH_PRIOR_INVENTORY),TAR_FIFTH_PRIOR_INVENTORY,32*1024*1024)),reachable=isoGit(root,['rev-list','--objects','--no-object-names',TAR_FIFTH_BASE_SHA,owner.new_owner_token],{timeout:120000}).split('\n');need(reachable.every(x=>hex(x,40)));validateFreshInventory(fifthInventory,priorInventory,reachable,current)
  const objectCommand=load(previousFifthObservation.object_command_receipt_sha256);need(exact(objectCommand,['schema','task','source_sha','collector_sha256','collector_argv','started_at','finished_at','exit_code','stdout_sha256','inventory_sha256','terminal_sha256'])&&objectCommand.schema==='reviewed-c67-fresh-object-command-v1'&&objectCommand.task===TASK&&objectCommand.source_sha===TAR_FIFTH_BASE_SHA&&objectCommand.collector_sha256===TAR_FIFTH_OBJECT_COLLECTOR&&same(objectCommand.collector_argv,['/usr/bin/python3','-I','-B',TAR_FIFTH_COLLECTOR_DIR+'/collect-final-objects.py'])&&objectCommand.exit_code===0&&objectCommand.inventory_sha256===previousFifthObservation.object_inventory_sha256&&objectCommand.terminal_sha256===previousFifthObservation.object_terminal_sha256&&Date.parse(fifthBefore.finished_at)<=Date.parse(objectCommand.started_at)&&Date.parse(objectCommand.started_at)<=Date.parse(objectCommand.finished_at)&&Date.parse(objectCommand.finished_at)<=Date.parse(fifthAfter.started_at));isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',TAR_FIFTH_OBJECT_COLLECTOR),TAR_FIFTH_OBJECT_COLLECTOR,1024*1024);need(same(json(isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',objectCommand.stdout_sha256),objectCommand.stdout_sha256,16384)),{status:'PASS_ACTUAL_FRESH_OBJECTS',inventory_sha256:previousFifthObservation.object_inventory_sha256,terminal_sha256:previousFifthObservation.object_terminal_sha256}))
  const priorIdSet=new Set(priorInventory.object_ids),objectTerminal=load(previousFifthObservation.object_terminal_sha256);need(exact(objectTerminal,['observed_at','fsck_exit','fsck_sha256','prior_inventory_sha256','ids','entries','added_ids','source'])&&objectTerminal.fsck_exit===0&&objectTerminal.prior_inventory_sha256===TAR_FIFTH_PRIOR_INVENTORY&&objectTerminal.source===TAR_FIFTH_BASE_SHA&&objectTerminal.ids===fifthInventory.object_ids.length&&objectTerminal.entries===fifthInventory.entries.length&&same(objectTerminal.added_ids,fifthInventory.object_ids.filter(x=>!priorIdSet.has(x)))&&Date.parse(objectCommand.started_at)<=Date.parse(objectTerminal.observed_at)&&Date.parse(objectTerminal.observed_at)<=Date.parse(objectCommand.finished_at));isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',objectTerminal.fsck_sha256),objectTerminal.fsck_sha256,16*1024*1024)
  }
  const sixthManifest=load(TAR_SIXTH_PRIOR_MANIFEST);need(sixthManifest.object_inventory_sha256===TAR_SIXTH_PRIOR_INVENTORY&&sixthManifest.full_reachable_object_closure_verified===true)
  {
  const sixthInventory=json(isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',previousSixthObservation.object_inventory_sha256),previousSixthObservation.object_inventory_sha256,32*1024*1024));validateIsolatedObjectInventory(sixthInventory)
  const sixthBefore=load(previousSixthObservation.before_receipt_sha256),sixthAfter=load(previousSixthObservation.after_receipt_sha256)
  const priorInventory=json(isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',TAR_SIXTH_PRIOR_INVENTORY),TAR_SIXTH_PRIOR_INVENTORY,32*1024*1024)),reachable=isoGit(root,['rev-list','--objects','--no-object-names',TAR_SIXTH_BASE_SHA,owner.new_owner_token],{timeout:120000}).split('\n');need(reachable.every(x=>hex(x,40)));validateFreshInventory(sixthInventory,priorInventory,reachable,current)
  const objectCommand=load(previousSixthObservation.object_command_receipt_sha256);need(exact(objectCommand,['schema','task','source_sha','collector_sha256','collector_argv','started_at','finished_at','exit_code','stdout_sha256','inventory_sha256','terminal_sha256'])&&objectCommand.schema==='reviewed-c67-fresh-object-command-v1'&&objectCommand.task===TASK&&objectCommand.source_sha===TAR_SIXTH_BASE_SHA&&objectCommand.collector_sha256===TAR_SIXTH_OBJECT_COLLECTOR&&same(objectCommand.collector_argv,['/usr/bin/python3','-I','-B',TAR_SIXTH_COLLECTOR_DIR+'/collect-final-objects.py'])&&objectCommand.exit_code===0&&objectCommand.inventory_sha256===previousSixthObservation.object_inventory_sha256&&objectCommand.terminal_sha256===previousSixthObservation.object_terminal_sha256&&Date.parse(sixthBefore.finished_at)<=Date.parse(objectCommand.started_at)&&Date.parse(objectCommand.started_at)<=Date.parse(objectCommand.finished_at)&&Date.parse(objectCommand.finished_at)<=Date.parse(sixthAfter.started_at));isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',TAR_SIXTH_OBJECT_COLLECTOR),TAR_SIXTH_OBJECT_COLLECTOR,1024*1024);need(same(json(isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',objectCommand.stdout_sha256),objectCommand.stdout_sha256,16384)),{status:'PASS_ACTUAL_FRESH_OBJECTS',inventory_sha256:previousSixthObservation.object_inventory_sha256,terminal_sha256:previousSixthObservation.object_terminal_sha256}))
  const priorIdSet=new Set(priorInventory.object_ids),objectTerminal=load(previousSixthObservation.object_terminal_sha256);need(exact(objectTerminal,['observed_at','fsck_exit','fsck_sha256','prior_inventory_sha256','ids','entries','added_ids','source'])&&objectTerminal.fsck_exit===0&&objectTerminal.prior_inventory_sha256===TAR_SIXTH_PRIOR_INVENTORY&&objectTerminal.source===TAR_SIXTH_BASE_SHA&&objectTerminal.ids===sixthInventory.object_ids.length&&objectTerminal.entries===sixthInventory.entries.length&&same(objectTerminal.added_ids,sixthInventory.object_ids.filter(x=>!priorIdSet.has(x)))&&Date.parse(objectCommand.started_at)<=Date.parse(objectTerminal.observed_at)&&Date.parse(objectTerminal.observed_at)<=Date.parse(objectCommand.finished_at));isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',objectTerminal.fsck_sha256),objectTerminal.fsck_sha256,16*1024*1024)
  }
  const seventhManifest=load(TAR_SEVENTH_PRIOR_MANIFEST);need(seventhManifest.object_inventory_sha256===TAR_SEVENTH_PRIOR_INVENTORY&&seventhManifest.full_reachable_object_closure_verified===true)
  {
  const seventhInventory=json(isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',previousSeventhObservation.object_inventory_sha256),previousSeventhObservation.object_inventory_sha256,32*1024*1024));validateIsolatedObjectInventory(seventhInventory)
  const seventhBefore=load(previousSeventhObservation.before_receipt_sha256),seventhAfter=load(previousSeventhObservation.after_receipt_sha256)
  const priorInventory=json(isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',TAR_SEVENTH_PRIOR_INVENTORY),TAR_SEVENTH_PRIOR_INVENTORY,32*1024*1024)),reachable=isoGit(root,['rev-list','--objects','--no-object-names',TAR_SEVENTH_BASE_SHA,owner.new_owner_token],{timeout:120000}).split('\n');need(reachable.every(x=>hex(x,40)));validateFreshInventory(seventhInventory,priorInventory,reachable,current)
  const objectCommand=load(previousSeventhObservation.object_command_receipt_sha256);need(exact(objectCommand,['schema','task','source_sha','collector_sha256','collector_argv','started_at','finished_at','exit_code','stdout_sha256','inventory_sha256','terminal_sha256'])&&objectCommand.schema==='reviewed-c67-fresh-object-command-v1'&&objectCommand.task===TASK&&objectCommand.source_sha===TAR_SEVENTH_BASE_SHA&&objectCommand.collector_sha256===TAR_SEVENTH_OBJECT_COLLECTOR&&same(objectCommand.collector_argv,['/usr/bin/python3','-I','-B',TAR_SEVENTH_COLLECTOR_DIR+'/collect-final-objects.py'])&&objectCommand.exit_code===0&&objectCommand.inventory_sha256===previousSeventhObservation.object_inventory_sha256&&objectCommand.terminal_sha256===previousSeventhObservation.object_terminal_sha256&&Date.parse(seventhBefore.finished_at)<=Date.parse(objectCommand.started_at)&&Date.parse(objectCommand.started_at)<=Date.parse(objectCommand.finished_at)&&Date.parse(objectCommand.finished_at)<=Date.parse(seventhAfter.started_at));isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',TAR_SEVENTH_OBJECT_COLLECTOR),TAR_SEVENTH_OBJECT_COLLECTOR,1024*1024);need(same(json(isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',objectCommand.stdout_sha256),objectCommand.stdout_sha256,16384)),{status:'PASS_ACTUAL_FRESH_OBJECTS',inventory_sha256:previousSeventhObservation.object_inventory_sha256,terminal_sha256:previousSeventhObservation.object_terminal_sha256}))
  const priorIdSet=new Set(priorInventory.object_ids),objectTerminal=load(previousSeventhObservation.object_terminal_sha256);need(exact(objectTerminal,['observed_at','fsck_exit','fsck_sha256','prior_inventory_sha256','ids','entries','added_ids','source'])&&objectTerminal.fsck_exit===0&&objectTerminal.prior_inventory_sha256===TAR_SEVENTH_PRIOR_INVENTORY&&objectTerminal.source===TAR_SEVENTH_BASE_SHA&&objectTerminal.ids===seventhInventory.object_ids.length&&objectTerminal.entries===seventhInventory.entries.length&&same(objectTerminal.added_ids,seventhInventory.object_ids.filter(x=>!priorIdSet.has(x)))&&Date.parse(objectCommand.started_at)<=Date.parse(objectTerminal.observed_at)&&Date.parse(objectTerminal.observed_at)<=Date.parse(objectCommand.finished_at));isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',objectTerminal.fsck_sha256),objectTerminal.fsck_sha256,16*1024*1024)
  }
  const eighthManifest=load(TAR_EIGHTH_PRIOR_MANIFEST);need(eighthManifest.object_inventory_sha256===TAR_EIGHTH_PRIOR_INVENTORY&&eighthManifest.full_reachable_object_closure_verified===true)
  const priorInventory=json(isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',TAR_EIGHTH_PRIOR_INVENTORY),TAR_EIGHTH_PRIOR_INVENTORY,32*1024*1024)),reachable=isoGit(root,['rev-list','--objects','--no-object-names',TAR_EIGHTH_BASE_SHA,owner.new_owner_token],{timeout:120000}).split('\n');need(reachable.every(x=>hex(x,40)));validateFreshInventory(inventory,priorInventory,reachable,current)
  const objectCommand=load(observed.object_command_receipt_sha256);need(exact(objectCommand,['schema','task','source_sha','collector_sha256','collector_argv','started_at','finished_at','exit_code','stdout_sha256','inventory_sha256','terminal_sha256'])&&objectCommand.schema==='reviewed-c67-fresh-object-command-v1'&&objectCommand.task===TASK&&objectCommand.source_sha===TAR_EIGHTH_BASE_SHA&&objectCommand.collector_sha256===TAR_EIGHTH_OBJECT_COLLECTOR&&same(objectCommand.collector_argv,['/usr/bin/python3','-I','-B',TAR_EIGHTH_COLLECTOR_DIR+'/collect-final-objects.py'])&&objectCommand.exit_code===0&&objectCommand.inventory_sha256===observed.object_inventory_sha256&&objectCommand.terminal_sha256===observed.object_terminal_sha256&&Date.parse(before.finished_at)<=Date.parse(objectCommand.started_at)&&Date.parse(objectCommand.started_at)<=Date.parse(objectCommand.finished_at)&&Date.parse(objectCommand.finished_at)<=Date.parse(after.started_at));isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',TAR_EIGHTH_OBJECT_COLLECTOR),TAR_EIGHTH_OBJECT_COLLECTOR,1024*1024);need(same(json(isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',objectCommand.stdout_sha256),objectCommand.stdout_sha256,16384)),{status:'PASS_ACTUAL_FRESH_OBJECTS',inventory_sha256:observed.object_inventory_sha256,terminal_sha256:observed.object_terminal_sha256}))
  const priorIdSet=new Set(priorInventory.object_ids),objectTerminal=load(observed.object_terminal_sha256);need(exact(objectTerminal,['observed_at','fsck_exit','fsck_sha256','prior_inventory_sha256','ids','entries','added_ids','source'])&&objectTerminal.fsck_exit===0&&objectTerminal.prior_inventory_sha256===TAR_EIGHTH_PRIOR_INVENTORY&&objectTerminal.source===TAR_EIGHTH_BASE_SHA&&objectTerminal.ids===inventory.object_ids.length&&objectTerminal.entries===inventory.entries.length&&same(objectTerminal.added_ids,inventory.object_ids.filter(x=>!priorIdSet.has(x)))&&Date.parse(objectCommand.started_at)<=Date.parse(objectTerminal.observed_at)&&Date.parse(objectTerminal.observed_at)<=Date.parse(objectCommand.finished_at));isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',objectTerminal.fsck_sha256),objectTerminal.fsck_sha256,16*1024*1024)
  // V22 remains a real local source commit; the independently reviewed new
  // candidate may change only the exact recovery binding and its tests/docs.
  need(isoGit(root,['cat-file','-t',TAR_NEXT_BASE_SHA])==='commit')
  validateFreshCandidateScope(root,canonical,owner.new_owner_worktree,isoGit(root,['rev-parse',TAR_NEXT_BASE_SHA+'^']),policy.fingerprintReleaseTree(root,TAR_NEXT_BASE_SHA),isoGit(root,['rev-parse',TAR_THIRD_BASE_SHA+'^']),isoGit(root,['diff','--name-only',TAR_NEXT_BASE_SHA,TAR_THIRD_BASE_SHA]).split('\n'),true,true)
  need(isoGit(root,['cat-file','-t',TAR_THIRD_BASE_SHA])==='commit')
  verifyDisabledHistoricalOff(root,canonical)
  validateFreshCandidateScope(root,canonical,owner.new_owner_worktree,isoGit(root,['rev-parse',TAR_THIRD_BASE_SHA+'^']),policy.fingerprintReleaseTree(root,TAR_THIRD_BASE_SHA),isoGit(root,['rev-parse',DISABLED_MIGRATION_SOURCE_SHA+'^']),isoGit(root,['diff','--name-only',TAR_THIRD_BASE_SHA,DISABLED_MIGRATION_SOURCE_SHA]).split('\n'),true,true,true)
  validateFreshCandidateScope(root,canonical,owner.new_owner_worktree,isoGit(root,['rev-parse',TAR_THIRD_BASE_SHA+'^']),policy.fingerprintReleaseTree(root,TAR_THIRD_BASE_SHA),isoGit(root,['rev-parse',TAR_FOURTH_BASE_SHA+'^']),isoGit(root,['diff','--name-only',TAR_THIRD_BASE_SHA,TAR_FOURTH_BASE_SHA]).split('\n'),true,true,true,true)
  need(isoGit(root,['cat-file','-t',TAR_FOURTH_BASE_SHA])==='commit'&&same(isoGit(root,['diff','--name-only',SKIPPED,TAR_FOURTH_BASE_SHA]).split('\n').sort(),V25_PATHS)&&same(isoGit(root,['diff','--name-only',DISABLED_MIGRATION_SOURCE_SHA,TAR_FOURTH_BASE_SHA]).split('\n').sort(),DISABLED_CURRENT_CHANGED))
  validateFreshCandidateScope(root,canonical,owner.new_owner_worktree,isoGit(root,['rev-parse',TAR_FOURTH_BASE_SHA+'^']),policy.fingerprintReleaseTree(root,TAR_FOURTH_BASE_SHA),isoGit(root,['rev-parse',TAR_FIFTH_BASE_SHA+'^']),isoGit(root,['diff','--name-only',TAR_FOURTH_BASE_SHA,TAR_FIFTH_BASE_SHA]).split('\n'),true,true,true,true,true)
  need(isoGit(root,['cat-file','-t',TAR_FIFTH_BASE_SHA])==='commit'&&same(isoGit(root,['diff','--name-only',SKIPPED,TAR_FIFTH_BASE_SHA]).split('\n').sort(),V25_PATHS)&&same(isoGit(root,['diff','--name-only',DISABLED_MIGRATION_SOURCE_SHA,TAR_FIFTH_BASE_SHA]).split('\n').sort(),DISABLED_CURRENT_CHANGED))
  verifyWorkerHistoricalHold(root,canonical,owner,load)
  validateFreshCandidateScope(root,canonical,owner.new_owner_worktree,isoGit(root,['rev-parse',TAR_FIFTH_BASE_SHA+'^']),policy.fingerprintReleaseTree(root,TAR_FIFTH_BASE_SHA),isoGit(root,['rev-parse',TAR_SIXTH_BASE_SHA+'^']),isoGit(root,['diff','--name-only',TAR_FIFTH_BASE_SHA,TAR_SIXTH_BASE_SHA]).split('\n'),true,true,true,true,true,true)
  need(isoGit(root,['cat-file','-t',TAR_SIXTH_BASE_SHA])==='commit'&&same(isoGit(root,['diff','--name-only',SKIPPED,TAR_SIXTH_BASE_SHA]).split('\n').sort(),V26_PATHS)&&same(isoGit(root,['diff','--name-only',DISABLED_MIGRATION_SOURCE_SHA,TAR_SIXTH_BASE_SHA]).split('\n').sort(),WORKER_CURRENT_CHANGED))
  verifyPartitionHistoricalHold(root,canonical,owner,load)
  validateFreshCandidateScope(root,canonical,owner.new_owner_worktree,isoGit(root,['rev-parse',TAR_SIXTH_BASE_SHA+'^']),policy.fingerprintReleaseTree(root,TAR_SIXTH_BASE_SHA),isoGit(root,['rev-parse',TAR_SEVENTH_BASE_SHA+'^']),isoGit(root,['diff','--name-only',TAR_SIXTH_BASE_SHA,TAR_SEVENTH_BASE_SHA]).split('\n'),true,true,true,true,true,true,true)
  need(isoGit(root,['cat-file','-t',TAR_SEVENTH_BASE_SHA])==='commit'&&same(isoGit(root,['diff','--name-only',SKIPPED,TAR_SEVENTH_BASE_SHA]).split('\n').sort(),PATHS)&&same(isoGit(root,['diff','--name-only',DISABLED_MIGRATION_SOURCE_SHA,TAR_SEVENTH_BASE_SHA]).split('\n').sort(),PARTITION_CURRENT_CHANGED))
  verifyInterruptedPartitionHistoricalOff(root,canonical,load)
  validateFreshCandidateScope(root,canonical,owner.new_owner_worktree,isoGit(root,['rev-parse',TAR_SEVENTH_BASE_SHA+'^']),policy.fingerprintReleaseTree(root,TAR_SEVENTH_BASE_SHA),isoGit(root,['rev-parse',TAR_EIGHTH_BASE_SHA+'^']),isoGit(root,['diff','--name-only',TAR_SEVENTH_BASE_SHA,TAR_EIGHTH_BASE_SHA]).split('\n'),true,true,true,true,true,true,true,true)
  need(isoGit(root,['cat-file','-t',TAR_EIGHTH_BASE_SHA])==='commit'&&same(isoGit(root,['diff','--name-only',SKIPPED,TAR_EIGHTH_BASE_SHA]).split('\n').sort(),PATHS)&&same(isoGit(root,['diff','--name-only',DISABLED_MIGRATION_SOURCE_SHA,TAR_EIGHTH_BASE_SHA]).split('\n').sort(),PARTITION_CURRENT_CHANGED))
  verifyAndroidHistoricalHold(root,canonical,owner,load)
  verifyCurrentGeneratedAndroid(root,canonical,owner.new_owner_worktree,load)
  validateFreshCandidateScope(root,canonical,owner.new_owner_worktree,isoGit(root,['rev-parse',TAR_EIGHTH_BASE_SHA+'^']),policy.fingerprintReleaseTree(root,TAR_EIGHTH_BASE_SHA),isoGit(root,['rev-parse','HEAD^']),isoGit(root,['diff','--name-only',TAR_EIGHTH_BASE_SHA,'HEAD']).split('\n'),true,true,true,true,true,true,true,true,true)
  need(same(isoGit(root,['diff','--name-only',DISABLED_MIGRATION_SOURCE_SHA,'HEAD']).split('\n').sort(),PARTITION_CURRENT_CHANGED))
  return epoch
}

function verifyIsolatedRuntime(root,canonical,r,a,evidence){
  validateIsolatedInstall(a,r);const roots=actualInstallRoots(r);need(canonical===ISO_Q&&fs.realpathSync(canonical)===canonical&&root===ISO_DEPLOY&&fs.realpathSync(root)===ISO_DEPLOY&&process.getuid()===501)
  const owner=json(evidence.isolated_owner),objects=json(evidence.isolated_objects),env=json(evidence.isolated_env),archive=json(evidence.isolated_archive)
  const tar=isTarTransition(r),refresh=tar?json(evidence.owner_refresh):null
  const priorRuntimeRefresh=tar?json(isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',TAR_PRIOR_RUNTIME_OWNER_REFRESH),TAR_PRIOR_RUNTIME_OWNER_REFRESH,8192)):null
  const previousRuntimeRefresh=tar?json(isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',TAR_PREVIOUS_RUNTIME_OWNER_REFRESH),TAR_PREVIOUS_RUNTIME_OWNER_REFRESH,8192)):null
  const lastRuntimeRefresh=tar?json(isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',TAR_LAST_RUNTIME_OWNER_REFRESH),TAR_LAST_RUNTIME_OWNER_REFRESH,8192)):null
  const runtimeRefresh=tar?json(isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',TAR_RUNTIME_OWNER_REFRESH),TAR_RUNTIME_OWNER_REFRESH,8192)):null
  const checkOwner=()=>{if(tar){validateTarOwnerRefresh(refresh,owner,a.isolated_owner,Date.parse(refresh.reviewed_at));validateTarOwnerRefresh(priorRuntimeRefresh,owner,a.isolated_owner,Date.parse(priorRuntimeRefresh.reviewed_at));validateTarOwnerRefresh(previousRuntimeRefresh,owner,a.isolated_owner,Date.parse(previousRuntimeRefresh.reviewed_at));validateTarOwnerRefresh(lastRuntimeRefresh,owner,a.isolated_owner,Date.parse(lastRuntimeRefresh.reviewed_at));validateTarOwnerRefresh(runtimeRefresh,owner,a.isolated_owner,Date.parse(runtimeRefresh.reviewed_at));const load=k=>json(isoReadOwned(path.join(canonical,'.codex-temp/deploy/dependency-transitions',k),k,16*1024*1024));verifyFreshEpoch(root,canonical,owner,a.isolated_owner,runtimeRefresh,objects,load);need(Date.parse(priorRuntimeRefresh.observed_at)>Date.parse(refresh.reviewed_at)&&Date.parse(priorRuntimeRefresh.observed_at)<=Date.parse(refresh.expires_at)&&Date.parse(previousRuntimeRefresh.observed_at)>Date.parse(priorRuntimeRefresh.reviewed_at)&&Date.parse(previousRuntimeRefresh.observed_at)<=Date.parse(priorRuntimeRefresh.expires_at)&&Date.parse(lastRuntimeRefresh.observed_at)>Date.parse(previousRuntimeRefresh.reviewed_at)&&Date.parse(lastRuntimeRefresh.observed_at)<=Date.parse(previousRuntimeRefresh.expires_at)&&Date.parse(runtimeRefresh.observed_at)>Date.parse(lastRuntimeRefresh.reviewed_at)&&Date.parse(runtimeRefresh.observed_at)<=Date.parse(lastRuntimeRefresh.expires_at))}else validateIsolatedOwner(owner)};checkOwner();validateIsolatedObjects(objects,owner);validateIsolatedEnv(env,owner);need(env.owner_sha256===a.isolated_owner);const rows=validateIsolatedArchive(archive)
  for(const dir of [ISO_Q,objects.common_git_dir,objects.owner_git_dir,owner.new_owner_worktree])need(fs.lstatSync(dir).isDirectory()&&fs.realpathSync(dir)===dir)
  verifyIsolatedOrigin(ISO_Q,owner.origin);verifyIsolatedOrigin(owner.new_owner_worktree,owner.origin);verifyIsolatedOrigin(root,owner.origin)
  need(isoGit(root,['rev-parse','--path-format=absolute','--git-common-dir'])===objects.common_git_dir&&isoGit(owner.new_owner_worktree,['rev-parse','--path-format=absolute','--git-common-dir'])===objects.common_git_dir&&isoGit(owner.new_owner_worktree,['rev-parse','--path-format=absolute','--git-dir'])===objects.owner_git_dir&&objects.owner_git_dir!==objects.common_git_dir)
  verifyIsolatedLinkedMetadata(root,objects,owner)
  need(isoGit(ISO_Q,['rev-parse','--is-shallow-repository'])==='false'&&isoGit(owner.new_owner_worktree,['rev-parse','--verify','refs/worktree/release-owner'])===owner.new_owner_token)
  const remote=isoGit(owner.new_owner_worktree,['-c','http.followRedirects=false','ls-remote','origin','refs/release/owner','refs/release/busy','refs/heads/main']).split('\n').map(line=>line.split('\t'));need([2,3].includes(remote.length)&&new Set(remote.map(x=>x[1])).size===remote.length&&remote.every(x=>x.length===2&&hex(x[0],40)&&['refs/release/owner','refs/release/busy','refs/heads/main'].includes(x[1])))
  const refs=Object.fromEntries(remote.map(([sha,ref])=>[ref,sha]));need(refs['refs/release/owner']===owner.new_owner_token&&[SKIPPED,head(root)].includes(refs['refs/heads/main'])&&(refs['refs/release/busy']===undefined||refs['refs/heads/main']===head(root)))
  const depdir=path.join(root,'node_modules'),target=fs.lstatSync(depdir);need(target.isSymbolicLink()&&fs.realpathSync(depdir)===ISO_NEW)
  const old=isoDirectory(ISO_OLD,roots.old),fresh=isoDirectory(ISO_NEW,roots.new),historical=isoDirectory(ISO_H,roots.historical)
  for(const [dir,proof] of [[ISO_OLD,roots.old],[ISO_NEW,roots.new],[ISO_H,roots.historical]])isoReadOwned(path.join(dir,'.yarn-integrity'),proof.integrity_sha256,16*1024*1024)
  const user=path.join(ISO_P,ISO_USER.path),s=fs.lstatSync(user);need(s.isFile()&&isoMeta(s,ISO_USER));isoReadOwned(user,ISO_USER.sha256)
  verifyIsolatedEnvContinuity(env)
  // Every exact transferred archive byte is checked at original and isolated
  // destination, with actual independently reviewed manifest; normal historical
  // lineage still independently verifies the consumed publication evidence.
  for(const f of rows){const source=path.join(ISO_P,'.codex-temp/deploy',f.path),destination=path.join(ISO_Q,'.codex-temp/deploy',f.path)
    const a=isoReadStableDigest(source,64*1024*1024),b=isoReadStableDigest(destination,64*1024*1024);need(a.size===f.size&&b.size===f.size&&a.sha256===f.sha256&&b.sha256===f.sha256)}
  const dir=path.join(canonical,'.codex-temp/deploy/dependency-transitions')
  const priorHold=json(isoReadOwned(path.join(dir,ISO_SOURCE_HOLD),ISO_SOURCE_HOLD,8192)),priorHoldV2=json(isoReadOwned(path.join(dir,ISO_SOURCE_HOLD_V2),ISO_SOURCE_HOLD_V2,8192));need(priorHold.verdict==='HOLD_ISOLATED_OBJECT_ORIGIN_AND_PRESERVATION_FRESHNESS'&&priorHoldV2.verdict==='HOLD_ISOLATED_TRANSPORT_ENV_AND_EFFECTIVE_CONFIG_COMPLETENESS')
  // The actual independent full raw re-observation, owner handoff and object proof
  // bytes must exist under their reviewed content hashes. No assertion-only proof.
  const privateRecord=digest=>json(isoReadOwned(path.join(dir,digest),digest,16*1024*1024))
  if(tar){verifyTarContinuation(canonical,r,json(evidence.tar_transition),privateRecord);validateIsolatedIndependent(privateRecord(refresh.independent_review_sha256),'owner-continuity',hash(Buffer.from(JSON.stringify(stable(Object.fromEntries(Object.entries(refresh).filter(([k])=>k!=='independent_review_sha256')))))));validateIsolatedIndependent(privateRecord(priorRuntimeRefresh.independent_review_sha256),'owner-continuity',hash(Buffer.from(JSON.stringify(stable(Object.fromEntries(Object.entries(priorRuntimeRefresh).filter(([k])=>k!=='independent_review_sha256')))))));validateIsolatedIndependent(privateRecord(previousRuntimeRefresh.independent_review_sha256),'owner-continuity',hash(Buffer.from(JSON.stringify(stable(Object.fromEntries(Object.entries(previousRuntimeRefresh).filter(([k])=>k!=='independent_review_sha256')))))));validateIsolatedIndependent(privateRecord(lastRuntimeRefresh.independent_review_sha256),'owner-continuity',hash(Buffer.from(JSON.stringify(stable(Object.fromEntries(Object.entries(lastRuntimeRefresh).filter(([k])=>k!=='independent_review_sha256')))))));validateIsolatedIndependent(privateRecord(runtimeRefresh.independent_review_sha256),'owner-continuity',hash(Buffer.from(JSON.stringify(stable(Object.fromEntries(Object.entries(runtimeRefresh).filter(([k])=>k!=='independent_review_sha256')))))))}
  const preservation=privateRecord(a.preservation_ack_sha256);validateIsolatedPreservationAck(preservation,owner);validateIsolatedPreservationScope(privateRecord(preservation.actual_scope_sha256),preservation);validateIsolatedIndependent(privateRecord(preservation.independent_review_sha256),'preservation',hash(Buffer.from(JSON.stringify(stable({owners:preservation.owners,actual_scope_sha256:preservation.actual_scope_sha256})))))
  validateIsolatedOldGeneratedCache(privateRecord(ISO_OLD_CACHE_OBSERVATION));validateIsolatedIndependent(privateRecord(ISO_OLD_CACHE_INDEPENDENT),'old-generated-cache',ISO_OLD_CACHE_OBSERVATION)
  const raw=privateRecord(a.fresh_full_inventory_readback_sha256);validateIsolatedRawReadback(raw,owner,a,preservation,refresh);const rawBinding=Object.fromEntries(Object.entries(raw).filter(([k])=>k!=='independent_review_sha256'));validateIsolatedIndependent(privateRecord(raw.independent_review_sha256),'raw-readback',hash(Buffer.from(JSON.stringify(stable(rawBinding)))));validateIsolatedLease(privateRecord(owner.ordinary_lease_receipt_sha256),owner)
  const objectManifest=privateRecord(objects.closure_manifest_sha256);need(exact(objectManifest,['schema','task','canonical_root','source_sha','no_alternates','no_promisor','full_reachable_object_closure_verified','object_inventory_sha256'])&&objectManifest.schema==='reviewed-c67-ua-isolated-object-inventory-v1'&&objectManifest.task===TASK&&objectManifest.canonical_root===ISO_Q&&objectManifest.source_sha===SKIPPED&&objectManifest.no_alternates===true&&objectManifest.no_promisor===true&&objectManifest.full_reachable_object_closure_verified===true&&hex(objectManifest.object_inventory_sha256));const objectInventory=json(isoReadOwned(path.join(dir,objectManifest.object_inventory_sha256),objectManifest.object_inventory_sha256,32*1024*1024));verifyIsolatedObjectClosure(root,objects,objectInventory,owner,refs['refs/release/busy'])
  validateIsolatedIndependent(privateRecord(objects.independent_review_sha256),'objects',objects.closure_manifest_sha256)
  const copyScope=privateRecord(env.copy_scope_sha256);validateIsolatedEnvCopyScope(copyScope,env);validateIsolatedEnvAuthorization(privateRecord(copyScope.authorization_receipt_sha256),copyScope);const envBinding=Object.fromEntries(Object.entries(env).filter(([k])=>k!=='independent_review_sha256'));validateIsolatedIndependent(privateRecord(env.independent_review_sha256),'env',hash(Buffer.from(JSON.stringify(stable(envBinding)))))
  validateIsolatedIndependent(privateRecord(archive.independent_review_sha256),'archives',hash(Buffer.from(JSON.stringify(stable(archive.files)))))
  verifyIsolatedRawRuntime(canonical,raw,tar);verifyIsolatedEnvContinuity(env);checkOwner();verifyIsolatedOrigin(ISO_Q,owner.origin);verifyIsolatedOrigin(owner.new_owner_worktree,owner.origin);verifyIsolatedOrigin(root,owner.origin);verifyIsolatedLinkedMetadata(root,objects,owner)
  const finalRemote=isoGit(owner.new_owner_worktree,['-c','http.followRedirects=false','ls-remote','origin','refs/release/owner','refs/release/busy','refs/heads/main']);need(finalRemote===remote.map(row=>row.join('\t')).join('\n'));verifyIsolatedLiveBusy(root,objects,owner,refs['refs/release/busy'])
  need(same(identity(old),identity(fs.lstatSync(ISO_OLD)))&&same(identity(fresh),identity(fs.lstatSync(ISO_NEW)))&&same(identity(historical),identity(fs.lstatSync(ISO_H)))&&same(identity(s),identity(fs.lstatSync(user))))
}
// Exact active C67 portable historical proof only. The original signed-by-hash
// manifest/log coordinates remain at P; archive bytes are consumed at Q and
// checked by the unchanged ordinary performance verifier. No general path
// exception, no old receipt normalization, no acceptance of other probes.
const PERF_PORTABLE_SCOPE='045bbcdeb0c45d2ecb31a1492ed49a9b22fa590554ecbcc6f28fa90e2e528a38'
const PERF_PORTABLE_TRANSFER='85e74cb0ca1ada9b898d76fefcff883705d1cc5afd36aded0e118ea9300438f5'
const PERF_PORTABLE_RECEIPTS=Object.freeze({
  '52b08a57ab764c177b81976a0af3ad07c7ef5cb5b964697add7b95040023baf2':{sourceSha:'19ce0cb9e7075f89c1313bb70cec3856d89fbccf',continuationSha:'b65ae846c982b3138c9616951dbb6a8d8c7e1ddc',probeSha:'6d665d4e3f52a8d2d71c1a1ba6167da59ff1e202'},
  'a696163b2bfc27937e38077210a85eaa27e566ed5ccc4ae943e60cf510de47c1':{sourceSha:'82e9a2f0dc9b0a23ae5fc86391d3903467ce0bd5',probeSha:'23ec61d75bb0786ac5310b9da145547f516ed795'},
})
function isolatedHistoricalPerformanceOrigin(root,canonical,rev,receiptBytes,variant,row){
  const digest=hash(receiptBytes),expected=PERF_PORTABLE_RECEIPTS[digest]
  const ownerRoot=path.join(path.dirname(ISO_Q),'worktrees/dot-release-c67-ua')
  if(canonical!==ISO_Q||(root!==ISO_DEPLOY&&root!==ownerRoot)||!expected)return canonical
  need(hex(PERF_PORTABLE_TRANSFER)&&fs.realpathSync(root)===root&&fs.realpathSync(canonical)===ISO_Q&&[expected.sourceSha,expected.continuationSha].includes(rev)&&VARIANTS.includes(variant))
  const active=readReviewBytes(tracked(root,'HEAD',FILE));need(isTarTransition(active.dependency)&&head(root)!==SKIPPED)
  const dir=path.join(canonical,'.codex-temp/deploy/dependency-transitions'),load=d=>json(isoReadOwned(path.join(dir,d),d,4*1024*1024))
  // Ordinary pre-push reads the same historical proofs from the actual
  // release-owner checkout, before deploy-prod exists. Admit only that exact
  // clean same-source checkout and its still-current reviewed owner; no other
  // worktree acquires the historical-origin exception.
  if(root===ownerRoot){
    const oDigest=active.dependency.evidence.isolated_owner,owner=load(oDigest),gitdir=path.join(ISO_Q,'.git/worktrees/dot-release-c67-ua')
    const chain=[TAR_OWNER_REFRESH,TAR_PRIOR_RUNTIME_OWNER_REFRESH,TAR_PREVIOUS_RUNTIME_OWNER_REFRESH,TAR_LAST_RUNTIME_OWNER_REFRESH,TAR_RUNTIME_OWNER_REFRESH].map(load)
    for(let i=0;i<chain.length;i++){
      const v=chain[i];validateTarOwnerRefresh(v,owner,oDigest,Date.parse(v.reviewed_at))
      if(i)need(Date.parse(chain[i-1].reviewed_at)<Date.parse(v.observed_at)&&Date.parse(v.observed_at)<=Date.parse(chain[i-1].expires_at))
      validateIsolatedIndependent(load(v.independent_review_sha256),'owner-continuity',hash(Buffer.from(JSON.stringify(stable(Object.fromEntries(Object.entries(v).filter(([k])=>k!=='independent_review_sha256')))))))
    }
    verifyFreshEpoch(root,canonical,owner,oDigest,chain[chain.length-1],load(active.dependency.evidence.isolated_objects),load)
    need(owner.new_owner_worktree===ownerRoot&&fs.realpathSync(gitdir)===gitdir&&isoGit(root,['rev-parse','--path-format=absolute','--git-dir'])===gitdir&&isoGit(root,['rev-parse','--path-format=absolute','--git-common-dir'])===path.join(ISO_Q,'.git')&&isoGit(ISO_Q,['rev-parse','--path-format=absolute','--git-common-dir'])===path.join(ISO_Q,'.git'))
    need(isoGit(root,['rev-parse','HEAD'])===isoGit(ISO_Q,['rev-parse','HEAD'])&&isoGit(root,['status','--porcelain'])===''&&isoGit(ISO_Q,['status','--porcelain'])==='')
    verifyIsolatedOrigin(root,owner.origin);verifyIsolatedOrigin(ISO_Q,owner.origin)
    const local=path.join(gitdir,'refs/worktree/release-owner'),st=fs.lstatSync(local)
    need(st.isFile()&&st.uid===501&&st.gid===20&&st.nlink===1&&fs.realpathSync(local)===local&&readStable(local,1024).toString('utf8')===owner.new_owner_token+'\n'&&isoGit(root,['rev-parse','--verify','refs/worktree/release-owner'])===owner.new_owner_token)
    isoNoPath(path.join(gitdir,'refs/worktree/release-busy'))
    const remote=isoGit(root,['-c','http.followRedirects=false','ls-remote','origin','refs/release/owner','refs/release/busy','refs/heads/main']).split('\n').map(l=>l.split('\t'))
    need(remote.length===2&&new Set(remote.map(x=>x[1])).size===2&&remote.every(x=>x.length===2&&hex(x[0],40)&&['refs/release/owner','refs/heads/main'].includes(x[1])))
    const refs=Object.fromEntries(remote.map(([sha,ref])=>[ref,sha]));need(refs['refs/release/owner']===owner.new_owner_token&&refs['refs/heads/main']===SKIPPED&&same(identity(st),identity(fs.lstatSync(local))));isoNoPath(path.join(gitdir,'refs/worktree/release-busy'))
  }
  const scope=load(PERF_PORTABLE_SCOPE),transfer=load(PERF_PORTABLE_TRANSFER)
  need(scope.schema==='reviewed-c67-active-performance-archive-transfer-scope-v1'&&scope.task===TASK&&scope.source_root===ISO_P&&scope.destination_root===ISO_Q&&scope.source_untouched===true&&scope.files.length===1929&&scope.files.reduce((n,f)=>n+f.size,0)===136261817&&scope.objects.length===8&&scope.probe_sets.length===4)
  need(transfer.status==='PASS_ACTUAL_EXACT_PERFORMANCE_TRANSFER'&&transfer.scope_sha256===PERF_PORTABLE_SCOPE&&transfer.pack_sha256===scope.pack_sha256&&transfer.source_untouched===true&&transfer.files_copied===1929&&transfer.bytes_copied===136261817&&transfer.fsck_exit===0&&same(transfer.exact_added_object_ids,scope.objects.map(o=>o.oid).sort()))
  validateIsolatedIndependent(load(transfer.independent_review_sha256),'performance-transfer',hash(Buffer.from(JSON.stringify(stable(Object.fromEntries(Object.entries(transfer).filter(([k])=>k!=='independent_review_sha256')))))))
  const match=scope.probe_sets.filter(p=>p.source_sha===expected.sourceSha&&p.probe_sha===expected.probeSha&&p.receipt_sha256===digest&&p.variant===variant);need(match.length===1)
  for(const key of ['archive','manifest_sha256','report_sha256','log_name','report_name'])need(match[0][key]===row[key])
  // The actual transfer authenticated every client member against the exact
  // original manifest. Ordinary verifier independently checks all Q members,
  // reports, log prefix and full measurements again below this source mapping.
  return ISO_P
}
function verifyIsolatedHistoricalRoots(root,canonical,retained,old){
  // Used ONLY after the full active recovery/install verifier returned retained.
  // Re-read the exact independently reviewed active source mode and exact roots.
  if(canonical!==ISO_Q||retained!==ISO_OLD||old!==ISO_H)return false
  const r=readReviewBytes(tracked(root,'HEAD',FILE));return isIsolated(r.dependency)&&head(root)!==SKIPPED&&fs.realpathSync(old)===ISO_H&&fs.realpathSync(retained)===ISO_OLD
}

function validateInventory(inventory,r){
  need(exact(inventory,['schema','source_lock_sha256','package_sha256','integrity_sha256','ua_parser_packages','all_packages_checked'])&&inventory.schema==='reviewed-c67-ua-complete-install-inventory-v1'&&inventory.source_lock_sha256===NEW_LOCK&&inventory.package_sha256===PACKAGE&&inventory.integrity_sha256===r.new_integrity_sha256&&Number.isSafeInteger(inventory.all_packages_checked)&&inventory.all_packages_checked>0&&inventory.all_packages_checked<=30000&&Array.isArray(inventory.ua_parser_packages)&&inventory.ua_parser_packages.length>=2&&inventory.ua_parser_packages.length<=128)
  const seen=new Set(),versions=new Set()
  for(const item of inventory.ua_parser_packages){
    need(exact(item,['path','version','package_sha256'])&&typeof item.path==='string'&&/^(?:[A-Za-z0-9@._+-]+\/)*ua-parser-js\/package\.json$/.test(item.path)&&!item.path.split('/').some(v=>v==='.'||v==='..')&&!seen.has(item.path)&&['0.7.42','1.0.42'].includes(item.version)&&hex(item.package_sha256))
    seen.add(item.path);versions.add(item.version)
  }
  need(versions.size===2);return inventory.ua_parser_packages
}
// One count per ordinary, directly installed package root with an own regular
// manifest; scoped directory itself is not a package. Enumerate only root and
// nested node_modules, never metadata subtrees or linked roots. This exact
// traversal/count definition is also the inventory producer contract.
function actualPackageGraph(deps){
  const found=[];let visits=0,count=0
  const bounded=()=>need(++visits<=30000)
  const ordinaryDir=full=>{
    const info=fs.lstatSync(full)
    need(info.isDirectory()&&!info.isSymbolicLink()&&fs.realpathSync(full)===full)
    return info
  }
  const unchanged=(full,info)=>need(same(identity(info),identity(fs.lstatSync(full))))
  const optionalNested=full=>{
    let info
    try{info=fs.lstatSync(full)}catch(error){if(error.code==='ENOENT')return;throw error}
    // lstat sees a dangling link; existsSync would silently miss it.
    need(info.isDirectory()&&!info.isSymbolicLink()&&fs.realpathSync(full)===full)
    walk(full);unchanged(full,info)
  }
  const packageDir=full=>{
    bounded();const info=ordinaryDir(full),manifest=path.join(full,'package.json'),m=fs.lstatSync(manifest)
    need(m.isFile()&&!m.isSymbolicLink()&&m.size>0&&m.size<=1024*1024&&fs.realpathSync(manifest)===manifest)
    count++;if(path.basename(full)==='ua-parser-js')found.push(path.relative(deps,manifest))
    optionalNested(path.join(full,'node_modules'));unchanged(manifest,m);unchanged(full,info)
  }
  const scopeDir=full=>{
    bounded();const info=ordinaryDir(full)
    for(const entry of fs.readdirSync(full)){need(!entry.startsWith('.')&&!entry.startsWith('@'));packageDir(path.join(full,entry))}
    unchanged(full,info)
  }
  const metadata=full=>{
    // Yarn 1 metadata is not an installed package root. Exclude only the
    // exact known regular kind, not all hidden names or a linked subtree.
    const name=path.basename(full),info=fs.lstatSync(full)
    need(!info.isSymbolicLink()&&fs.realpathSync(full)===full&&((['.bin','.cache'].includes(name)&&info.isDirectory())||(name==='.yarn-integrity'&&info.isFile())))
  }
  const walk=dir=>{
    const info=ordinaryDir(dir)
    for(const entry of fs.readdirSync(dir)){
      bounded();const full=path.join(dir,entry)
      if(entry.startsWith('.'))metadata(full)
      else if(entry.startsWith('@')){need(entry.length>1);scopeDir(full)}
      else packageDir(full)
    }
    unchanged(dir,info)
  }
  need(path.isAbsolute(deps)&&path.resolve(deps)===deps);walk(deps);return {paths:found.sort(),count}
}
function verifyActualInventory(deps,inventory,r){
  const packages=validateInventory(inventory,r),actual=actualPackageGraph(deps)
  need(actual.count===inventory.all_packages_checked&&same(packages.map(item=>item.path).sort(),actual.paths))
  for(const item of packages){const pkg=json(readExact(path.join(deps,item.path),item.package_sha256,1024*1024));need(pkg.name==='ua-parser-js'&&pkg.version===item.version)}
  return actual
}
// A red wrapper result is retained as red. The sole independently diagnosed
// generated file difference is checked as raw bytes; no normalization, no
// copy of the old payload, no exception for any other path.
function validateOriginalV3bRed(v){
  need(v?.schema==='reviewed-actual-ua-v3b-red-diagnostic-v1'&&v.source_sha===SKIPPED&&v.verdict==='HOLD_ORIGINAL_RED_ONE_EXACT_ACCUMULATED_POSTINSTALL_FILE'&&v.original_run_exit===1&&v.install_exit===0&&v.audit_exit===0&&v.adoption_authorized===false&&v.publication_acceptance===false&&v.final_original_wrapper_receipt_present===false&&v.old_before_after_equal===true
    &&same(v.non_target_path_counts,[83967,83967])&&v.other_path_changes===0&&v.path_additions===0&&v.path_deletions===0
    &&v.integrity?.entry_count===1683&&v.integrity?.old_sha256===OLD_INTEGRITY&&v.integrity?.new_sha256===V3B_NEW_INTEGRITY&&v.integrity?.other_metadata_equal===true
    &&v.evidence_sha256?.['primary-before-inventory.jsonl']===V3B_PRIMARY_INVENTORY&&v.evidence_sha256?.['primary-after-inventory.jsonl']===V3B_PRIMARY_INVENTORY&&v.evidence_sha256?.['new-inventory.jsonl']===V3B_CANDIDATE_INVENTORY)
  need(v.evidence_sha256?.['install.log']==='aeb1dc08de2a0a67984738aeb1011df4267541ab8aa96efc6a4227f84684c169'&&v.evidence_sha256?.['audit.log']==='32068be03542613a73cf0779f8768e46edb759ad690f019458ba31e7fb69c471'&&v.evidence_sha256?.['install.exit']==='9a271f2a916b0b6ee6cecb2426f0b3206ef074578be55d9bc94f6f3fe3ab86aa'&&v.evidence_sha256?.['audit.exit']===v.evidence_sha256?.['install.exit'])
  const seam=v.exact_changed_file
  need(seam?.path===SEAM.path&&seam.old_sha256===SEAM.old_sha256&&seam.new_sha256===SEAM.new_sha256&&seam.old_bytes===59173&&seam.new_bytes===2124&&seam.exact_in_memory_repetitions_candidate_to_old===89&&seam.reconstructed_old_sha256===SEAM.old_sha256&&seam.normalization_used_for_acceptance===false&&seam.package_version==='1.31.1'&&seam.package_json_sha256===SEAM_PACKAGE&&seam.source_postinstall_script_sha256==='75d40622117e175b4e2e6aba58e4ed3e8a3b021a6e753ac9256c0db86435e32e')
}
function validateInventoryContinuation(v,r){
  need(exact(v,['schema','source_sha','original_red_sha256','status','original_run_exit','install_exit','audit_exit','normalization_used_for_acceptance','old_before_after_equal','candidate_before_after_equal','non_target_path_counts','other_path_changes','path_additions','path_deletions','generated_file','primary_inventory_sha256','candidate_inventory_sha256','inventory_sha256','new_integrity_sha256','new_context_toolchain','new_report_toolchain'])
    &&v.schema==='reviewed-c67-ua-v3b-continuation-v1'&&v.source_sha===SKIPPED&&v.original_red_sha256===V3B_RED&&v.status==='PASS'&&v.original_run_exit===1&&v.install_exit===0&&v.audit_exit===0&&v.normalization_used_for_acceptance===false&&v.old_before_after_equal===true&&v.candidate_before_after_equal===true
    &&same(v.non_target_path_counts,[83967,83967])&&v.other_path_changes===0&&v.path_additions===0&&v.path_deletions===0&&same(v.generated_file,SEAM)&&v.primary_inventory_sha256===V3B_PRIMARY_INVENTORY&&v.candidate_inventory_sha256===V3B_CANDIDATE_INVENTORY&&v.inventory_sha256===r.evidence.inventory&&v.new_integrity_sha256===r.new_integrity_sha256&&v.new_context_toolchain===r.new_context_toolchain&&v.new_report_toolchain===r.new_report_toolchain)
}
function verifyActualUaTarContents(deps,red){
  const targets=red.candidate_target_tar_content_verified
  need(exact(targets,['ua-parser-js','fbjs/node_modules/ua-parser-js']))
  for(const [rel,version] of [['ua-parser-js','0.7.42'],['fbjs/node_modules/ua-parser-js','1.0.42']]){
    const expected=targets[rel];need(expected?.version===version&&record(expected.member_sha256)&&Object.keys(expected.member_sha256).length===8)
    const root=path.join(deps,rel),seen=[];let visits=0
    const walk=dir=>{
      const st=fs.lstatSync(dir);need(st.isDirectory()&&!st.isSymbolicLink()&&fs.realpathSync(dir)===dir)
      for(const entry of fs.readdirSync(dir)){need(++visits<=64);const full=path.join(dir,entry),info=fs.lstatSync(full);need(!info.isSymbolicLink())
        if(info.isDirectory())walk(full)
        else{const name=path.relative(root,full);need(info.isFile()&&Object.hasOwn(expected.member_sha256,name));readExact(full,expected.member_sha256[name],1024*1024);seen.push(name)}
      }
      need(same(identity(st),identity(fs.lstatSync(dir))))
    }
    walk(root);need(same(seen.sort(),Object.keys(expected.member_sha256).sort()))
  }
}
function verifyActualGeneratedSeam(oldRoot,newRoot){
  const packagePath=path.join(path.dirname(SEAM.path),'..','package.json')
  for(const [root,digest,size] of [[oldRoot,SEAM.old_sha256,59173],[newRoot,SEAM.new_sha256,2124]]){
    const raw=readExact(path.join(root,SEAM.path),digest,1024*1024);need(raw.length===size)
    const pkg=json(readExact(path.join(root,packagePath),SEAM_PACKAGE,1024*1024));need(pkg.name==='lightningcss'&&pkg.version==='1.31.1')
  }
}
function verifyInstallEvidence(root,canonical,r){
  const dir=path.join(canonical,'.codex-temp/deploy/dependency-transitions')
  const isolated=isIsolated(r),keys=isTarTransition(r)?ISO_TAR_EVIDENCE:isolated?ISO_EVIDENCE:EVIDENCE;need(isolated||exact(r.evidence,EVIDENCE));const evidence=Object.fromEntries(keys.map(k=>[k,readExact(path.join(dir,r.evidence[k]),r.evidence[k],['inventory','isolated_archive'].includes(k)?16*1024*1024:4*1024*1024)]))
  const text=k=>evidence[k].toString('utf8');need(text('install_exit')==='0\n'&&text('audit_exit')==='0\n'&&text('manifest_lock')===`${PACKAGE}  package.json\n${NEW_LOCK}  yarn.lock\n${AUDIT}  scripts/yarn-audit-accepted.json\n${V3B_NEW_INTEGRITY}  node_modules/.yarn-integrity\n`
    &&text('install_log').startsWith('yarn install v1.22.22\n')&&text('install_log').includes('Applying patches...')&&/Done in [0-9.]+s\.\s*$/.test(text('install_log'))
    &&text('audit_log').startsWith('yarn run v1.22.22\n$ node scripts/yarn-audit-high.js\n')&&text('audit_log').split('\n').filter(l=>/^yarn audit: OK \(high\/critical: 0, moderate: \d+, low: \d+\)$/.test(l)).length===1&&/Done in [0-9.]+s\.\s*$/.test(text('audit_log')))
  const a=json(isolated?evidence.isolated_install:evidence.adoption);if(isolated)verifyIsolatedRuntime(root,canonical,r,a,evidence);else validateAdoption(a,r)
  const deps=fs.realpathSync(path.join(root,'node_modules'));need(deps===fs.realpathSync(path.join(canonical,'node_modules'))&&a.old_root!==deps&&(isolated?a.old_root===ISO_OLD&&deps===ISO_NEW&&canonical===ISO_Q:a.old_root.startsWith(path.dirname(canonical)+path.sep))&&fs.realpathSync(a.old_root)===a.old_root)
  const old=fs.lstatSync(a.old_root),now=fs.lstatSync(deps)
  for(const [info,proof,name] of [[old,a.old,a.old_root],[now,a.new,deps]])need(info.isDirectory()&&!info.isSymbolicLink()&&info.dev===proof.dev&&info.ino===proof.ino&&info.uid===proof.uid&&hash(readStable(path.join(name,'.yarn-integrity'),16*1024*1024))===proof.integrity_sha256)
  need(require('./metroCacheInputs').getToolchainRevision(root)===r.new_context_toolchain)
  for(const name of ['expo','metro'])need(json(readStable(path.join(deps,name,'package.json'),1024*1024)).version===VERSIONS[name])
  const integrity=json(readStable(path.join(deps,'.yarn-integrity'),16*1024*1024));const entries=Object.fromEntries(Object.entries(integrity.lockfileEntries||{}).filter(([k])=>k.startsWith('ua-parser-js@')));need(same(entries,LOCK_RESOLUTIONS))
  const originalRed=json(evidence.v3b_red);validateOriginalV3bRed(originalRed);validateInventoryContinuation(json(evidence.inventory_diff),isTarTransition(r)?{...r,new_integrity_sha256:V3B_NEW_INTEGRITY,new_context_toolchain:NEW_CONTEXT,new_report_toolchain:NEW_REPORT}:r)
  verifyActualGeneratedSeam(a.old_root,deps);verifyActualUaTarContents(deps,originalRed)
  const newGraph=verifyActualInventory(deps,json(evidence.inventory),isTarTransition(r)?{...r,new_integrity_sha256:V3B_NEW_INTEGRITY}:r);need(same(newGraph,actualPackageGraph(a.old_root)))
  need(same(identity(old),identity(fs.lstatSync(a.old_root)))&&same(identity(now),identity(fs.lstatSync(deps))))
  return a.old_root
}
function readActiveDependencyTransition(root,rev,binding){
  need(head(root)===rev)
  const canonical=fs.realpathSync(path.dirname(path.resolve(root,git(root,['rev-parse','--git-common-dir']).toString('utf8').trim())))
  const r=verifyReviewedUnpublishedC67({root,canonicalRoot:canonical,history:[SKIPPED],currentBinding:binding||policy.validateCommittedPolicyAt(root,rev),previousSha:ACCEPTED,currentSha:rev})
  verifyInstallEvidence(root,canonical,r.dependency);return r.dependency
}
function verifyActiveRetained5519(root,canonical,rev){
  need(head(root)===rev&&isActive(root))
  const r=verifyReviewedUnpublishedC67({root,canonicalRoot:canonical,history:[SKIPPED],currentBinding:policy.validateCommittedPolicyAt(root,rev),previousSha:ACCEPTED,currentSha:rev})
  return verifyInstallEvidence(root,canonical,r.dependency)
}
module.exports={FILE,SCHEMA,ACCEPTED,SKIPPED,PATHS,isActive,isRecoverySegment,readReviewBytes,verifyTransitionShape,validateRegistrySnapshot,verifyRegistryBytes,verifyCi,verifyGrowthTransition,verifyPolicySegment,validateAdoption,validateInventory,actualPackageGraph,verifyActualInventory,validateOriginalV3bRed,validateInventoryContinuation,verifyReviewedUnpublishedC67,readActiveDependencyTransition,verifyActiveRetained5519,isIsolated,validateIsolatedInstall,validateIsolatedOwner,validateIsolatedObjects,validateIsolatedEnv,validateIsolatedEnvCopyScope,validateIsolatedEnvAuthorization,validateIsolatedArchive,isolatedArchiveBracketPins,validateIsolatedRawReadback,validateIsolatedPreservationAck,validateIsolatedPreservationScope,validateIsolatedLease,validateIsolatedIndependent,validateIsolatedObjectInventory,validateIsolatedObjectMetadata,validateIsolatedEffectiveConfig,isoGitSafeEnvironment,verifyIsolatedHistoricalRoots,isolatedHistoricalPerformanceOrigin,validateFreshEpoch,validateFreshRegistry,validateFreshObservation,validateFreshPhaseReceipt,validateFreshInventory,validateFreshCandidateScope,validateFreshGeneratedProof,validateIsolatedHookContextShape,validateRenewedFreshEpoch,validateRenewedLintScope,validateIsolatedNativeGitPathShape,validateSecondRenewedFreshEpoch,validateThirdRenewedFreshEpoch,validateFourthRenewedFreshEpoch,validateFifthRenewedFreshEpoch,validateSixthRenewedFreshEpoch,validateSeventhRenewedFreshEpoch,validateEighthRenewedFreshEpoch,validateGeneratedAndroidInventory,validateFourthOldGeneratedProof,isolatedChildPath,prepareIsolatedGuardChildEnvironment,verifyIsolatedOrigin,verifyActualGitPath}
