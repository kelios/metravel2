'use strict'

// A separate, exact reviewed proof of a real published release whose archive
// lost context/sidecars. Never classify it as unpublished or as a normal
// eligible archive. The actual published client and independent canonical dry
// pair are different runs; only exact client/allocator equivalence is proved.
const fs=require('node:fs')
const path=require('node:path')
const cp=require('node:child_process')
const {createHash}=require('node:crypto')
const SOURCE_SHA='b65ae846c982b3138c9616951dbb6a8d8c7e1ddc'
const PREVIOUS_SHA='4cbe7c1191e2df8f98c76ea65887ea36803acd1c'
const STANDING='52b08a57ab764c177b81976a0af3ad07c7ef5cb5b964697add7b95040023baf2'
const REFERENCE='fbc3d42b2d47f7a1fa1e21541d1c523c0902e0cf0d1bbb2671efc5c692d482e8'
const POLICY='d351bc7c068731f29045aa1138663cbdcdec6c4cd6a57f917f5618917db5dd6f'
const RECEIPT='config/reviewed-performance-budget-migration.json'
const ACTUAL=Object.freeze({
  archive:SOURCE_SHA+'-20261224T223210808Z-47375',
  manifest:'dafb4f624bd5517642adc88af529f2018e1568201ae85ee3602503f1c0a23c57',
  run:'958a5f5fb82d0f2d9d13b6e5608d19e4',
  report:'bundle-budget-v1-'+SOURCE_SHA+'-20261224T222839576Z-c819894ec580a62f.json',
  reportHash:'9458357786080cd16325f94ae1d6ca694a4d9d8ae92dd5013e7850830ee60d94',
  log:'prod-b65ae846c-20261224T222643Z.log',
  logHash:'638576f0e2deba21148312240b0323a41299a0a79047454c88cc136e228aea08',
  prepublication:'0980d5dfb158b99cd7425d4390cd3788d7d0683b9f4ae4d85283a9d90176d86c',
  marker:'74a0bc68aaaa4a6ca1ceb10d07afbd69748f29e3d6d537489080cac6389651f0',
  registry:'d39169b7551d1d5d9d79ca3810b86f5b89ecd2e8299f595557a4ab236dcd4ee4',
  standalone:'d0e919b130366efd20f91f1bd5cd778cdb90f32c580c6d68a4605c5e935c5811',
  publication:'e14c4f351da483180d43947138d56eea',
})
const DRY=Object.freeze({
  'assistant-off':Object.freeze({source_sha:SOURCE_SHA,archive:SOURCE_SHA+'-20261224T220535862Z-91536',build_run_id:'975bc79a7dbd61e07990aebda45fc643',manifest_sha256:'8033a26d6c7273a3e348e97a85f5cbce291e8dc41f2b7237d13257e1eacc5c70',report_sha256:'08285176222e5765510179f2e4633685764559fa71ca0a4318e4f5e8fdb32a2b',graph_sha256:'302e39014c0565010a8d72f5ceaf7e39a4e4b4835cca5cd5b286502d147b691a',graph_bytes:3613275,numeric_id_sha256:'317933aa09b5bf815e483d904095e9a6d273f57016cefc77bab68d8ff4bf56c5',numeric_id_bytes:773191,prepublication_sha256:'6e514d5c29254b8c427d711ef5501c671d34ccaacf1170e3166ece9022828c00',budget_sha256:'97d877acca1968330963252464c81d448de1d2c788dbe551b0aa701c455f2d08',emission_sha256:'6b0e1b9d39dfb286653d1a06fd495b5bcdb185fa85d2b4b6e8a88664559b2e13'}),
  'assistant-on':Object.freeze({source_sha:SOURCE_SHA,archive:SOURCE_SHA+'-20261224T220821992Z-9665',build_run_id:'1c70478431f3e9765ec13f02fa213930',manifest_sha256:'712f3718cd153de53ceac12de8e8ab28828af99cc03af30d1588e5ce2590fbf9',report_sha256:'055424328838647d612caf7dbf62bf90727f14c790374b613a8a22cb7fe3a194',graph_sha256:'f96a9e3299a1fbdda94d5d719d24b26f58ab9d0ac2f009eeb8ec5da37f843026',graph_bytes:3649627,numeric_id_sha256:'45b17faff5df3b8d64dbc2cd19cf922a11b3d3aedb64b4f1e5be2c3292e82741',numeric_id_bytes:780210,prepublication_sha256:'100e0aec7fc7515ca89417a3d51cd59e6d53b508f06dff1bac1796143df4d99a',budget_sha256:'df11cdbb8a2b81e88843c2e28195c6ec8266bf3adf380c8d8d67850c5cbb8e84',emission_sha256:'0a18f7b0d8626f1bf4d4b5c327281f99227a5306a1160de8f288389bbe91eb34'}),
})
const hash=b=>createHash('sha256').update(b).digest('hex')
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
const check=x=>{if(!x)throw Error('Unverified reviewed published archive loss')}
const hex=(s,n)=>typeof s==='string'&&s.length===n&&/^[a-f0-9]+$/.test(s)
const git=(root,args)=>cp.execFileSync('git',args,{cwd:root,stdio:['ignore','pipe','pipe'],maxBuffer:32*1024*1024})
const tracked=(root,rev,file)=>git(root,['show',rev+':'+file])
const json=b=>JSON.parse(b.toString('utf8'))
function read(file,max,digest){
  const stat=fs.lstatSync(file)
  check(stat.isFile()&&stat.size>0&&stat.size<=max&&fs.realpathSync(file)===path.resolve(file))
  const bytes=fs.readFileSync(file)
  check(bytes.length===stat.size&&(!digest||hash(bytes)===digest))
  return bytes
}
const safeName=n=>typeof n==='string'&&n.length<=512&&!n.includes('\\')&&n.split('/').every(p=>p&&p!=='.'&&p!=='..'&&![...p].some(c=>c.charCodeAt(0)<=31))
const STANDALONE='travel-hero-preload-v2.js'
const ALLOWED_PATHS=new Set([
  'config/granular-numeric-policy.json',
  'scripts/lib/reviewedNumericPublishedLoss.js',
  'scripts/lib/granularNumericReleasePolicy.js',
  'scripts/lib/granularNumericLineage.js',
  'scripts/lib/granularNumericReleaseEvidence.js',
  'scripts/lib/reviewedPerformanceBudgetMigration.js',
  '__tests__/scripts/reviewedNumericPublishedLoss.test.ts',
  'scripts/deploy-prod.sh',
  '__tests__/scripts/deploy-prod.test.ts',
  'docs/WORKFLOW_OPERATIONS.md',
])
function checkContinuationPaths(changes){
  check(Array.isArray(changes)&&changes.length===ALLOWED_PATHS.size&&new Set(changes).size===changes.length
    && changes.every(f=>ALLOWED_PATHS.has(f)))
}
function isContinuation(root,revision,binding){
  if(revision===SOURCE_SHA)return false
  try { git(root,['merge-base','--is-ancestor',SOURCE_SHA,revision]) } catch { return false }
  // Existing later references use their own migration schema/ordinary path.
  if(!binding||hash(binding.referenceBytes)!==REFERENCE)return false
  const rel=require('./granularNumericReleasePolicy')
  const history=rel.policyHistory(root,revision)
  check(history[0]===revision&&history[1]===SOURCE_SHA)
  check(binding.bound&&hash(tracked(root,SOURCE_SHA,rel.POLICY))===POLICY)
  for(const name of [RECEIPT,'config/bundle-budget.json','config/bundle-growth-policy.json',rel.REFERENCE])
    check(tracked(root,revision,name).equals(tracked(root,SOURCE_SHA,name)))
  check(hash(tracked(root,revision,RECEIPT))===STANDING)
  const changes=git(root,['diff','--name-only','-z',SOURCE_SHA,revision]).toString().split('\0').filter(Boolean)
  checkContinuationPaths(changes)
  const parents=git(root,['log','--format=%P',SOURCE_SHA+'..'+revision]).toString().trim().split('\n')
  check(parents.length>0&&parents.every(line=>hex(line,40)))
  return true
}
function validateRegistry(receipt,marker,standalone){
  check(equal(receipt,{receipt_sha256:'3f7dd4dcd9d8765dca2c7552c87787997a72f6717d9fbda7ac4da42e60cbdede',
    receipt:{mode:'code',previous:PREVIOUS_SHA,publication:ACTUAL.publication,schema_version:2,sha:SOURCE_SHA,state:'finalized'}}))
  check(marker.sha===SOURCE_SHA&&marker.dirty===false&&marker.deploy===true&&marker.ok===true)
  check(equal(standalone,{bytes:27248,sha256:'7e299c20b96c570a0e74818836d33b30ea3e628e3f566e87d750e7937189b345'}))
}
function comparePublicRows(actual,dry,standalone){
  const a=Object.keys(actual),b=Object.keys(dry)
  check(a.length===473&&b.length===474&&!Object.hasOwn(actual,STANDALONE)&&equal(dry[STANDALONE],{raw:standalone.bytes,sha256:standalone.sha256}))
  check(a.every(n=>safeName(n)&&Object.hasOwn(dry,n)&&(n==='.build-source.json'||equal(actual[n],dry[n]))))
  check(b.every(n=>Object.hasOwn(actual,n)||n===STANDALONE))
}
function readReviewedPublishedLoss({root,canonicalRoot,currentBinding,currentSha,previousSha,history}){
  check(previousSha===PREVIOUS_SHA&&history[0]===SOURCE_SHA&&isContinuation(root,currentSha,currentBinding))
  check(hash(tracked(root,SOURCE_SHA,RECEIPT))===STANDING)
  return verifyActualProof(root,canonicalRoot)
}
function verifyActualProof(root,canonicalRoot){
  const deploy=path.join(canonicalRoot,'.codex-temp/deploy'),proof=path.join(deploy,'published-lineage')
  const observed=read(path.join(proof,'b65ae-actual-observed-public-marker.json'),4096,ACTUAL.marker)
  const registry=json(read(path.join(proof,'b65ae-actual-ssr-finalized-receipt.json'),8192,ACTUAL.registry))
  const standalone=json(read(path.join(proof,'b65ae-actual-standalone-server.json'),4096,ACTUAL.standalone))
  validateRegistry(registry,json(observed),standalone)
  const actualDir=path.join(deploy,'bundle-artifacts',ACTUAL.archive)
  const manifest=json(read(path.join(actualDir,'manifest.json'),4*1024*1024,ACTUAL.manifest))
  check(manifest.source_sha===SOURCE_SHA&&manifest.original_exit_code===0&&manifest.reference_eligible===false&&manifest.context===null&&manifest.report_sha256===null
    && manifest.reasons[0]==='Toolchain inputs no longer match the captured context'&&!manifest.stable_numeric_publication&&!manifest.stable_numeric_release_evidence)
  const reportBytes=read(path.join(deploy,ACTUAL.report),4*1024*1024,ACTUAL.reportHash)
  const report=require('./bundleBudgetReport').validateReport(json(reportBytes))
  check(report.sha===SOURCE_SHA&&report.build_run_id===ACTUAL.run&&report.dirty===false&&report.verdict==='pass'&&report.measurement_status==='complete'
    && report.errors.length===0&&report.breaches.length===0&&report.config.fingerprint===hash(tracked(root,SOURCE_SHA,'config/bundle-budget.json')))
  require('./reviewedPerformanceBudgetMigration').verifyRecordedMigration(root,SOURCE_SHA,report.growth)
  const log=read(path.join(deploy,ACTUAL.log),16*1024*1024,ACTUAL.logHash),prefix=log.subarray(0,manifest.log_prefix.bytes)
  check(hash(prefix)===manifest.log_prefix.sha256&&manifest.log_prefix.bytes<log.length
    && /(?:^|\n)⏱ {2}Выкат целиком: [0-9]+ с, код выхода 0\n?$/.test(log.toString('utf8')))
  check(require('./granularNumericPublicationProof').inspectPublicationPrefix(prefix,SOURCE_SHA,ACTUAL.report)===ACTUAL.publication)
  const retained=json(read(path.join(deploy,'stable-numeric-prepublication-'+ACTUAL.run+'.json'),16*1024,ACTUAL.prepublication))
  check(retained.schema==='stable-numeric-prepublication-v1'&&retained.source_sha===SOURCE_SHA&&retained.run_id===ACTUAL.run&&retained.variant==='assistant-off'
    && retained.policySha256===POLICY&&retained.reportSha256===ACTUAL.reportHash
    && ['referenceSha256','ledgerSha256','graphSha256','emissionSha256','budgetSha256'].every(k=>hex(retained[k],64)))
  const dryDir=path.join(deploy,'bundle-artifacts',DRY['assistant-off'].archive)
  const dry=json(read(path.join(dryDir,'manifest.json'),4*1024*1024,DRY['assistant-off'].manifest_sha256))
  const dryReport=json(read(path.join(dryDir,'budget-report.json'),4*1024*1024,DRY['assistant-off'].report_sha256))
  const dryLedger=json(read(path.join(dryDir,'granular-numeric-id-replay-evidence.json'),8*1024*1024,DRY['assistant-off'].numeric_id_sha256))
  check(retained.referenceSha256===dryLedger.referenceSha256)
  check(dry.reference_eligible===true&&dry.original_exit_code===0&&!dry.stable_numeric_publication&&equal(report.measurements,dryReport.measurements)
    && equal(report.growth,dryReport.growth)&&equal(report.toolchain,dryReport.toolchain))
  comparePublicRows(manifest.files,dry.files,standalone)
  const archive=require('./reviewedPerformanceBudgetArchive')
  archive.verifyArchiveMeasurements(actualDir,manifest,report,json(tracked(root,SOURCE_SHA,'config/bundle-budget.json')))
  archive.readClient(dryDir,dry)
  let total=0
  for(const [name,row] of Object.entries(manifest.files)){
    check(Number.isSafeInteger(row.raw)&&row.raw>0&&hex(row.sha256,64)&&(total+=row.raw)<=64*1024*1024)
    const actual=read(path.join(actualDir,'client',name),row.raw,row.sha256)
    check(actual.length===row.raw)
    const expected=name==='.build-source.json'?observed:read(path.join(dryDir,'client',name),row.raw,row.sha256)
    check(actual.equals(expected))
  }
  check(read(path.join(dryDir,'client',STANDALONE),standalone.bytes,standalone.sha256).length===standalone.bytes)
  return DRY
}
function assertRecoveredAssignments(expected,ledger,factories,graph){
  check(expected?.ledger&&Array.isArray(expected.ledger.rows)&&expected.factories&&expected.graph&&ledger&&factories&&graph&&['rows','liveRows','tombstones','appendedCount','baselineSize','uniqueFactoryCount','emittedFactoryCount'].every(k=>equal(expected.ledger[k],ledger[k]))
    && ['factorySha256','uniqueFactoryCount','emittedFactoryCount'].every(k=>equal(expected.factories[k],factories[k]))
    && equal(expected.graph,graph))
}
module.exports={SOURCE_SHA,PREVIOUS_SHA,DRY,STANDING,ACTUAL,isContinuation,checkContinuationPaths,validateRegistry,comparePublicRows,readReviewedPublishedLoss,verifyActualProof,assertRecoveredAssignments}
