/** @jest-environment node */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { makeTempDir, removeDir, runIsolatedCli, writeJsonFile, writeTextFile } from './cli-test-utils'

const archiveProof=require('../../scripts/lib/reviewedPerformanceBudgetArchive')
const migration=require('../../scripts/lib/reviewedPerformanceBudgetMigration')
const policy=require('../../scripts/lib/granularNumericReleasePolicy')
const evidence=require('../../scripts/lib/productionBundleEvidence')
const stable=require('../../scripts/lib/granularNumericReleaseEvidence')
const hash=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex')
const variants=['assistant-off','assistant-on'] as const
type Variant=typeof variants[number]
const keys=['total.raw','total.gzip','all.raw','all.gzip','all.files'] as const
const oldBudget={growthPolicy:'config/bundle-growth-policy.json',tolerancePct:0, chunks:{}, deferredChunks:[], eager:{chunks:['entry','__expo-metro-runtime'],payloadRoutes:{},htmlRoutes:true,maxRequests:3,maxRequestsByRoute:{'search.html':1,'assistant.html':1},maxBrotliKB:100,maxBrotliKBByRoute:{'assistant.html':100},routeVariants:{'assistant.html':{whenEntry:'AssistantScreen.tsx',whenHtml:'show-assistant',maxRequests:2,maxBrotliKB:100,maxExtraFiles:1}}}}
const newBudget={...oldBudget,eager:{...oldBudget.eager,maxRequestsByRoute:{...oldBudget.eager.maxRequestsByRoute,'search.html':2}}}
const sha=(c:string)=>c.repeat(64)
const reportToolchain=()=>{const versions={node:process.versions.node,expo:'fixture',metro:'fixture',zlib:process.versions.zlib,brotli:process.versions.brotli},lockfile={fingerprint:sha('1')};return{versions,lockfile,fingerprint:hash(JSON.stringify({versions,lockfile}))}}
const write=(root:string,file:string,value:unknown)=>writeJsonFile(path.join(root,file),value)
const gitEnv={GIT_CONFIG_GLOBAL:'/dev/null',GIT_CONFIG_SYSTEM:'/dev/null',GIT_AUTHOR_NAME:'migration fixture',GIT_AUTHOR_EMAIL:'fixture@example.invalid',GIT_COMMITTER_NAME:'migration fixture',GIT_COMMITTER_EMAIL:'fixture@example.invalid'}
function git(root:string,...args:string[]){const result=runIsolatedCli('git',args,root,gitEnv);if(result.status!==0)throw new Error(result.stderr);return result.stdout.trim()}
function commit(root:string,message:string){git(root,'add','.');git(root,'commit','-qm',message);return git(root,'rev-parse','HEAD')}
function bind(root:string,reference:Buffer){write(root,'config/granular-numeric-policy.json',{schema:'reviewed-stable-numeric-release-v1',task:5353,mode:'stable',release_tree_sha256:policy.fingerprintReleaseTree(root),reference_sha256:hash(reference)});return commit(root,'bind exact tree')}
function artifact(root:string,source:string,variant:Variant,failed:boolean,serial:number,fault?:'native'|'missing'){
  const on=variant==='assistant-on',run=(on?'a':'b').repeat(30)+String(serial).padStart(2,'0'),archive=`${source}-20261223T012345678Z-${serial}`,dir=path.join(root,'.codex-temp/deploy/bundle-artifacts',archive)
  const script=(file:string)=>`<script src="/_expo/static/js/web/${file}"></script>`
  const documents:Record<string,string>={'.build-source.json':JSON.stringify({sha:source,dirty:false}),'index.html':script('entry-abcdef.js'),'search.html':script('entry-abcdef.js')+(failed?script('extra-abcdef.js'):''),'assistant.html':on?`<div>show-assistant</div>${script('entry-abcdef.js')}${script('AssistantScreen-abcdef.js')}`:script('entry-abcdef.js'),'_expo/static/js/web/entry-abcdef.js':'globalThis.fixture=1;'}
  if(fault!=='missing')documents['_expo/static/js/web/__expo-metro-runtime-abcdef.js']='globalThis.runtime=1;'
  if(fault==='native')documents['_expo/static/js/web/manifest-abcdef.js']=`const x={get manifest(){return '{"version":"x"}'}};`
  if(failed)documents['_expo/static/js/web/extra-abcdef.js']='globalThis.extra=2;'
  if(on)documents['_expo/static/js/web/AssistantScreen-abcdef.js']='globalThis.assistant=3;'
  const buffers=new Map(Object.entries(documents).map(([name,value])=>[name,Buffer.from(value)]));const files=Object.fromEntries([...buffers].map(([n,b])=>[n,stable.meta(b)]))
  for(const [name,bytes] of buffers){const file=path.join(dir,'client',name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,bytes)}
  const js=archiveProof.measureJs(buffers,oldBudget),html=archiveProof.measureHtml(buffers,oldBudget,js)
  type Measure={raw:number;gzip:number;brotli:number;requests:number;missing_files:string[]}
  const allDocs=Object.entries(html.documents) as [string,Measure][]
  const worstBytes=allDocs.reduce((a,b)=>a[1].brotli>=b[1].brotli?a:b),worstRequests=allDocs.reduce((a,b)=>a[1].requests>=b[1].requests?a:b)
  const measurements={files:js.files,named:js.named,total:js.total,all:js.all,deferred:js.deferred,eager:{raw:worstBytes[1].raw,gzip:worstBytes[1].gzip,brotli:worstBytes[1].brotli,status:'complete',source:'html_routes',route:worstBytes[0],requests:worstRequests[1].requests,requests_route:worstRequests[0],requests_by_route:html.routeRows,bytes_by_document:html.documents,route_variants:html.delivery,payload_routes:{}}}
  const actual:Record<string,number>={'total.raw':js.total.raw,'total.gzip':js.total.gzip,'all.raw':js.all.raw,'all.gzip':js.all.gzip,'all.files':js.all.files}
  const growthMetrics=Object.fromEntries(keys.map(k=>[k,{baseline:actual[k],actual:actual[k],delta:0,reserve:0,granted:0,limit:actual[k],remaining:0,warning:'90%'}]))
  const stamp='2026-12-23T01:23:40.000Z',budgetFingerprint=hash(fs.readFileSync(path.join(root,'config/bundle-budget.json')))
  const report={schema_version:1,sha:source,build_run_id:run,dirty:false,generated_at:stamp,config:{fingerprint:budgetFingerprint},toolchain:reportToolchain(),measurement_status:'complete',verdict:failed?'fail':'pass',errors:[],breaches:failed?[{label:'EAGER (requests, search.html)',actual:2,limit:1,unit:'count'}]:[],measurements,growth:{schema_version:1,variant,epoch:'2026-01-01',anchor_sha:source,expiry_days:89,metrics:growthMetrics,pass:true}}
  const expectedRoot=path.join(path.dirname(root),'worktrees','deploy-prod'),expectedDeps=path.join(root,'node_modules')
  const context={schema_version:1,contract:'canonical-isolated-ssr-v1',run_id:run,captured_at:'2026-12-23T01:23:30.000Z',env:'prod',source_sha:source,source_dirty:false,browser_input_fingerprint:evidence.browserInputFingerprint(root,source),layout:{project_root:expectedRoot,canonical_root:root,dependency_root:expectedDeps,expected_project_root:expectedRoot,expected_dependency_root:expectedDeps,canonical:true},flags:{NODE_ENV:'production',METRAVEL_WEB_OUTPUT:'server',EXPO_PUBLIC_WEB_RUNTIME_SSR:'true',EXPO_PUBLIC_QUEST_WEB_RUNTIME_SSR:'true',EXPO_WEB_BUILD_MINIFY:'true',EXPO_WEB_BUILD_GENERATE_SOURCE_MAP:'false',EXPO_PUBLIC_AI_ASSISTANT:on?'1':'<unset>'},compiled_env_fingerprint:sha('2'),compiler_env_contract:'reviewed-web-compiler-env-v2',compiler_env_keys:[],public_env_keys:[],dotenv_fingerprints:[],prod_env_fingerprint:sha('3'),budget_fingerprint:budgetFingerprint,expo_public_config_fingerprint:sha('4'),expo_public_config_source:'computed-expo-config',toolchain_fingerprint:sha('5'),node:process.version}
  const reportBytes=Buffer.from(JSON.stringify(report)),report_name=`bundle-budget-v1-${source}-20261223T012345678Z-${String(serial).padStart(16,'0')}.json`,log_name=`prod-${source.slice(0,9)}-20261223T0123${String(serial).padStart(2,'0')}Z.log`
  const logBytes=Buffer.from(`🚀 Прод-выкат ${source.slice(0,9)} из ${expectedRoot} (DEPLOY=0)\n📊 Bundle budget report: ${path.join(root,'.codex-temp/deploy',report_name)}\n`)
  fs.writeFileSync(path.join(root,'.codex-temp/deploy',report_name),reportBytes);fs.writeFileSync(path.join(root,'.codex-temp/deploy',log_name),logBytes)
  const manifest={schema_version:1,contract:'canonical-isolated-ssr-v1',source_sha:source,original_exit_code:failed?1:0,reference_eligible:!failed,reasons:[],context,files,report_sha256:hash(reportBytes),log_prefix:{bytes:logBytes.length,sha256:hash(logBytes)}}
  fs.writeFileSync(path.join(dir,'budget-report.json'),reportBytes);write(dir,'manifest.json',manifest)
  const row={archive,manifest_sha256:hash(fs.readFileSync(path.join(dir,'manifest.json'))),report_sha256:hash(reportBytes),build_run_id:run,log_name,report_name}
  return {dir,manifest,report,row,context}
}
function fixture(){
  const root=fs.realpathSync(makeTempDir('reviewed-budget-migration-'))
  git(root,'init','-q');writeTextFile(path.join(root,'.gitignore'),'.codex-temp/\ndist/\n');writeTextFile(path.join(root,'public',stable.STANDALONE_SCRIPT),'/* synthetic public preload */')
  write(root,'config/bundle-budget.json',oldBudget);write(root,'config/bundle-growth-policy.json',{fixture:'unchanged'})
  const base=commit(root,'accepted fixture'),old=fs.readFileSync(path.join(root,'config/bundle-budget.json')),growth=fs.readFileSync(path.join(root,'config/bundle-growth-policy.json'))
  const prior=Object.fromEntries(variants.map((v,i)=>[v,artifact(root,base,v,false,1+i).row]))
  const reference=Buffer.from(JSON.stringify({release_sha:base,variants:prior}));fs.writeFileSync(path.join(root,'config/granular-numeric-reference.json'),reference)
  writeTextFile(path.join(root,'app/index.tsx'),'export default 1');const source=commit(root,'same reviewed source'),probe=bind(root,reference)
  const probes=Object.fromEntries(variants.map((v,i)=>[v,artifact(root,probe,v,true,3+i)]))
  git(root,'checkout','--detach',source);write(root,'config/bundle-budget.json',newBudget)
  const receipt={schema:'reviewed-performance-budget-migration-v1',task:5381,base_sha:base,reference_sha256:hash(reference),probe_sha:probe,old_budget_sha256:hash(old),new_budget_sha256:hash(fs.readFileSync(path.join(root,'config/bundle-budget.json'))),growth_policy_sha256:hash(growth),variants:Object.fromEntries(variants.map(v=>[v,{archive:probes[v].row.archive,manifest_sha256:probes[v].row.manifest_sha256,report_sha256:probes[v].row.report_sha256,log_name:probes[v].row.log_name,report_name:probes[v].row.report_name}])),growth_delta:Object.fromEntries(variants.map(v=>[v,Object.fromEntries(keys.map(k=>[k,0]))]))}
  write(root,migration.FILE,receipt);commit(root,'exact migration receipt');const candidate=bind(root,reference)
  return{root,base,source,probe,probes,receipt,candidate,reference}
}
function archiveSidecars(root:string,revision:string,withMigration:boolean,serial:number){
  git(root,'checkout','--detach',revision)
  const run=String(serial).padStart(32,'0'),archive=path.join(root,'.codex-temp','sidecars-'+serial),observed=path.join(root,'.codex-temp/deploy')
  fs.mkdirSync(path.join(archive,'client'),{recursive:true});fs.mkdirSync(observed,{recursive:true})
  const standalone=fs.readFileSync(path.join(root,'public',stable.STANDALONE_SCRIPT)),distFile=path.join(root,'dist/prod',stable.STANDALONE_SCRIPT);fs.mkdirSync(path.dirname(distFile),{recursive:true});fs.writeFileSync(distFile,standalone)
  const fingerprint=hash(fs.readFileSync(path.join(root,'config/bundle-budget.json'))),context={source_sha:revision,run_id:run,captured_at:'2026-01-01T09:00:00.000Z',budget_fingerprint:fingerprint,flags:{EXPO_PUBLIC_AI_ASSISTANT:'<unset>'},layout:{canonical_root:root}}
  const growth={pass:true,variant:'assistant-off',...(withMigration?{migration_sha256:hash(fs.readFileSync(path.join(root,migration.FILE))),metrics:Object.fromEntries(keys.map(k=>[k,{migration:0}]))}:{})}
  const report={sha:revision,build_run_id:run,dirty:false,generated_at:'2026-01-01T10:00:00.000Z',config:{fingerprint},measurement_status:'complete',verdict:'pass',errors:[],breaches:[],growth,measurements:{files:{'entry.js':{raw:4}},eager:{status:'complete',route_variants:{'assistant.html':{emitted:false,documents:[{rendered:false,initial_script:false}]}},bytes_by_document:{'index.html':{}}}}}
  const reportBytes=Buffer.from(JSON.stringify(report));fs.writeFileSync(path.join(archive,'budget-report.json'),reportBytes)
  const files={'.build-source.json':stable.meta(Buffer.from('{}')),'index.html':stable.meta(Buffer.from('html')),'_expo/static/js/web/entry.js':stable.meta(Buffer.from('four'))}
  const budgetBytes=Buffer.from(JSON.stringify({files:{...files,[stable.STANDALONE_SCRIPT]:stable.meta(standalone)},reportSha256:hash(reportBytes)})),emissionBytes=Buffer.from('{}'),graph=sha('a'),ledger=sha('b')
  fs.writeFileSync(path.join(observed,`granular-numeric-budget-${run}.json`),budgetBytes);fs.writeFileSync(path.join(observed,`granular-numeric-emission-${run}.json`),emissionBytes)
  const pre={schema:'stable-numeric-prepublication-v1',source_sha:revision,run_id:run,variant:'assistant-off',policySha256:policy.readStableNumericPolicy(root).sha256,referenceSha256:sha('c'),ledgerSha256:ledger,graphSha256:graph,emissionSha256:hash(emissionBytes),budgetSha256:hash(budgetBytes),reportSha256:hash(reportBytes)}
  write(observed,`stable-numeric-prepublication-${run}.json`,pre)
  return stable.archiveStableNumericReleaseEvidence(root,archive,context,report,{sha256:graph},{replay:true,sha256:ledger},0,files)
}

describe('reviewed performance budget retained raw archive proof',()=>{
  it('requires exact tracked sibling receipt and actual raw archive measurements, and keeps stable sidecar retention working without/with the receipt',()=>{
    const f=fixture()
    try {
      expect(migration.readReviewedMigration(f.root,f.probe)).toBeNull()
      expect(migration.readReviewedMigration(f.root,f.candidate)).toMatchObject({oldBudget,newBudget,delta:f.receipt.growth_delta})
      expect(archiveSidecars(f.root,f.probe,false,11)).not.toBeNull()
      expect(archiveSidecars(f.root,f.candidate,true,12)).not.toBeNull()
      const p=f.probes['assistant-off'];expect(p.report.measurements.eager.requests_by_route['search.html'].requests).toBe(2)
      const forged={...p.report,breaches:[{...p.report.breaches[0],actual:100}]}
      expect(()=>archiveProof.verifyArchiveMeasurements(p.dir,p.manifest,forged,oldBudget)).toThrow()
      const rawFile=path.join(p.dir,'client/search.html'),original=fs.readFileSync(rawFile)
      fs.writeFileSync(rawFile,'<p>forged</p>');expect(()=>migration.readReviewedMigration(f.root,f.candidate)).toThrow();fs.writeFileSync(rawFile,original)
      const badManifest={...p.manifest,files:{...p.manifest.files,'search.html':{raw:original.length,sha256:sha('f')}}}
      expect(()=>archiveProof.verifyArchiveMeasurements(p.dir,badManifest,p.report,oldBudget)).toThrow()
      const log=path.join(f.root,'.codex-temp/deploy',p.row.log_name),originalLog=fs.readFileSync(log)
      fs.writeFileSync(log,'forged');expect(()=>migration.readReviewedMigration(f.root,f.candidate)).toThrow();fs.writeFileSync(log,originalLog)
      // Fully recompute apparently consistent measurements for invalid native
      // manifest and missing configured eager carrier, not just malformed reports.
      git(f.root,'checkout','--detach',f.probe)
      for(const [fault,serial] of [['native',21],['missing',22]] as const){
        const bad=artifact(f.root,f.probe,'assistant-off',true,serial,fault)
        expect(()=>archiveProof.verifyArchiveMeasurements(bad.dir,bad.manifest,bad.report,oldBudget)).toThrow()
      }
      const changed={...p.report,measurements:{...p.report.measurements,all:{...p.report.measurements.all,gzip:p.report.measurements.all.gzip+100}}}
      expect(()=>archiveProof.verifyArchiveMeasurements(p.dir,p.manifest,changed,oldBudget)).toThrow()
    } finally {removeDir(f.root)}
  })
})
