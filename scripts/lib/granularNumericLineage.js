'use strict'

// Explicit reviewed advancement, never a build-time enrollment/update.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const childProcess = require('node:child_process')
const packing = require('./granularPackingReference')
const numeric = require('./granularNumericIdEvidence')
const releasePolicy = require('./granularNumericReleasePolicy')
const SEED_SCHEMA = 'reviewed-dry-granular-numeric-reference-v1'
const SCHEMA = 'reviewed-stable-numeric-lineage-v2'
const OFF_ONLY_SCHEMA = 'reviewed-stable-numeric-lineage-off-only-v3'
const THIRD_OFF_ONLY_REFERENCE_SHA256 = 'e35b6cfffae3f680df461fedf8d77a2b05eb2314a0d49dd2ce02ab81a3353a42'
const SECOND_OFF_ONLY_REFERENCE_SHA256 = '95315798919a6e6f1edab231759a2913d100d2efb44605076598dccbcc86157d'
const FIRST_OFF_ONLY_REFERENCE_SHA256 = 'c99a9ed8594b6ca7dbc7dd0b36149b1cd3d8bace4649910397c44b4ca8592b3f'
// One reviewed migration of the actual first accepted deployment. The older
// policy was prepared and passed dry checks, then a concurrent merge inherited
// its stale binding. Neither is an accepted release. Do not generalize this
// historically audited exception to a missing/unverified future marker.
const FIRST_ACCEPTED_SHA = 'bad917cc298ceb1019b3a5be75e549b8497bbc2a'
const FIRST_UNBOUND_SHA = '1b5f07b57367d865fcb3b288ed09fb9f2155a091'
const FIRST_PREPUBLICATION_SHA = '5d355a3d9739b0041ef04665e03727d4d7aca451'
const FIRST_SEED_SHA256 = '9d6f0f71df60ef1c4a2c69139987f4cbbee94a0c75b11f3130f735941afedc81'
const FIRST_PREPUBLICATION_POLICY_SHA256 = '598b1d0746f779dec4bb0ebda0e29745d5ccffd97d3936c4abc687215ccfbb2e'
const FIRST_ACCEPTED_POLICY_SHA256 = '12db38d8cf6cfd76b4e8699dbe87a3c0e10e8a02911e3ece9b4e6d657bb44561'
const VARIANTS = ['assistant-off','assistant-on']
const MAX_CLIENT_BYTES = 64 * 1024 * 1024
const MAX_SIDECAR = 8 * 1024 * 1024
const JS_PREFIX = '_expo/static/js/web/'
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const hex = (value,n) => typeof value === 'string' && value.length === n && /^[a-f0-9]+$/.test(value)
const assert = ok => { if (!ok) throw new Error('Unverified stable numeric lineage') }
const exact = (obj,keys) => obj && typeof obj === 'object' && !Array.isArray(obj)
  && Object.keys(obj).sort().join(',') === [...keys].sort().join(',')
const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b)
const safeName = name => typeof name === 'string' && name.length <= 512 && !name.includes('\\')
  && name.split('/').every(part => part && part !== '.' && part !== '..' && ![...part].some(char => char.charCodeAt(0) <= 31))
const read = (file,max) => {
  const stat = fs.lstatSync(file)
  assert(stat.isFile() && stat.size <= max && fs.realpathSync(file) === path.resolve(file))
  const bytes = fs.readFileSync(file)
  assert(bytes.length === stat.size)
  return bytes
}
const json = bytes => JSON.parse(bytes.toString('utf8'))
const ancestor = (root,older,newer) => childProcess.execFileSync('git',['merge-base','--is-ancestor',older,newer],{
  cwd:root,stdio:['ignore','pipe','pipe'],maxBuffer:1024,
})
const contextMatches = (a,b) => ['contract','node','flags','compiled_env_fingerprint','compiler_env_contract',
  'prod_env_fingerprint','expo_public_config_fingerprint']
  .every(key => equal(a[key],b[key]))
const immutablePrefix = (previous,next) => {
  assert(Array.isArray(previous) && Array.isArray(next) && next.length >= previous.length
    && equal(previous,next.slice(0,previous.length)))
  // validateReplayNumericLedger separately proves the unique contiguous ID
  // space, live/tombstone partition and maximum append; prevent reordering
  // appended identities too.
  const appended = next.slice(previous.length).map(row => row.identity)
  assert(equal(appended,[...appended].sort()))
}
function descriptorShape(receipt,replay) {
  const top = replay ? ['schema','task','release_sha','previous_reference_sha256','published_marker_sha256','published_log_name','variants']
    : ['schema','task','variants']
  assert(exact(receipt,top) && receipt.task === 5353
    && receipt.schema === (replay ? SCHEMA : SEED_SCHEMA) && exact(receipt.variants,VARIANTS))
  if (replay) assert(hex(receipt.release_sha,40) && hex(receipt.previous_reference_sha256,64)
    && hex(receipt.published_marker_sha256,64)
    && require('./granularNumericPublicationProof').logNameValid(receipt.published_log_name,receipt.release_sha))
  const rows = VARIANTS.map(variant => receipt.variants[variant])
  const baseKeys = ['source_sha','build_run_id','manifest_sha256','report_sha256','graph_sha256','graph_bytes','archive','numeric_id_sha256','numeric_id_bytes']
  for (const row of rows) {
    assert(exact(row,replay ? [...baseKeys,'prepublication_sha256','budget_sha256','emission_sha256'] : baseKeys)
      && hex(row.source_sha,40) && hex(row.build_run_id,32)
      && ['manifest_sha256','report_sha256','graph_sha256','numeric_id_sha256',
        ...(replay ? ['prepublication_sha256','budget_sha256','emission_sha256'] : [])].every(key => hex(row[key],64))
      && Number.isSafeInteger(row.graph_bytes) && row.graph_bytes > 0 && row.graph_bytes <= packing.LIMIT.bytes + 4096
      && Number.isSafeInteger(row.numeric_id_bytes) && row.numeric_id_bytes > 0 && row.numeric_id_bytes <= MAX_SIDECAR
      && new RegExp(`^${row.source_sha}-[0-9]{8}T[0-9]{9}Z-[0-9]+$`).test(row.archive))
  }
  assert(rows[0].source_sha === rows[1].source_sha && rows[0].build_run_id !== rows[1].build_run_id
    && rows[0].archive !== rows[1].archive && (!replay || rows[0].source_sha === receipt.release_sha))
}
function verifyAcceptedFactories(actual, jsNames, ledger, emission, graph, descriptorExperiment) {
  let jsFiles
  let factories
  if (descriptorExperiment) {
    jsFiles = []
    factories = numeric.inspectFinalFactories(actual,ledger.liveRows, ids => {
      const index = jsFiles.length
      jsFiles.push({name:jsNames[index],bytes:actual[index],ids})
    })
    assert(jsFiles.length === actual.length && jsNames.length === actual.length)
  } else {
    factories = numeric.inspectFinalFactories(actual,ledger.liveRows)
  }
  assert(factories.factorySha256 === emission.factorySha256 && factories.emittedFactoryCount === emission.emittedFactoryCount
    && factories.uniqueFactoryCount === emission.uniqueFactoryCount)
  if (descriptorExperiment) return require('./webChunkMetadataReplay').acceptedReference(jsFiles,graph,ledger.liveRows)
  return undefined
}

// First reviewed v3 descriptor only. Further advancement requires its own
// exact accepted OFF publication evidence protocol; unknown v3 is HOLD.
function offOnlyDescriptorShape(receipt) {
  assert(receipt && receipt.schema === OFF_ONLY_SCHEMA
    && typeof receipt.release_sha==='string')
  const digest=hash(Buffer.from(JSON.stringify(receipt,null,2)+'\n'))
  assert([FIRST_OFF_ONLY_REFERENCE_SHA256,SECOND_OFF_ONLY_REFERENCE_SHA256,THIRD_OFF_ONLY_REFERENCE_SHA256].includes(digest)
    || require('./reviewedNumericOffHistory').hasReference(digest))
  return true
}
function artifact(root,canonicalRoot,row,variant,prior,replay,fullClient,descriptor,descriptorExperiment = false, reviewedDryLoss = false, acceptedOffAnchor = undefined) {
  const publishedLoss = require('./reviewedNumericPublishedLoss')
  if (reviewedDryLoss) assert(replay && fullClient && !descriptor && equal(row,publishedLoss.DRY[variant]))
  const evidence = require('./productionBundleEvidence')
  const proof = require('./granularNumericReleaseEvidence')
  const dir = path.join(canonicalRoot,'.codex-temp/deploy/bundle-artifacts',row.archive)
  const archive = (name,digest,max) => {
    const bytes = read(path.join(dir,name),max)
    assert(hash(bytes) === digest)
    return bytes
  }
  const manifest = json(archive('manifest.json',row.manifest_sha256,4*1024*1024))
  const context = evidence.shapeContext(manifest.context)
  const on = variant === 'assistant-on'
  assert(manifest.reference_eligible === true && manifest.original_exit_code === 0 && equal(manifest.reasons,[])
    && manifest.source_sha === row.source_sha && context.source_sha === row.source_sha
    && context.run_id === row.build_run_id && context.layout.canonical && context.source_dirty === false
    && (context.flags.EXPO_PUBLIC_AI_ASSISTANT === '1') === on
    && evidence.browserInputFingerprint(root,row.source_sha) === context.browser_input_fingerprint)
  const report = json(archive('budget-report.json',row.report_sha256,4*1024*1024))
  require('./bundleBudgetReport').validateReport(report)
  proof.assertReport(report,context)
  require('./reviewedPerformanceBudgetMigration').verifyRecordedMigration(root,row.source_sha,report.growth)
  assert(manifest.report_sha256 === row.report_sha256)
  const graphBytes = archive('granular-packing-reference.json',row.graph_sha256,packing.LIMIT.bytes+4096)
  assert(graphBytes.length === row.graph_bytes && equal(manifest.granular_packing_reference,{
    file:'granular-packing-reference.json',bytes:row.graph_bytes,sha256:row.graph_sha256,
  }))
  const graph = json(graphBytes), identity = packing.contextIdentity(context)
  assert(exact(graph,[...Object.keys(identity),'graph']) && Object.entries(identity).every(([key,value]) => graph[key] === value)
    && packing.isPackingGraphValid(graph.graph))
  const kind = replay ? 'granular_numeric_replay_evidence' : 'granular_numeric_id_evidence'
  const filename = replay ? 'granular-numeric-id-replay-evidence.json' : 'granular-numeric-id-evidence.json'
  assert(!manifest[replay ? 'granular_numeric_id_evidence' : 'granular_numeric_replay_evidence']
    && equal(manifest[kind],{ file:filename,bytes:row.numeric_id_bytes,sha256:row.numeric_id_sha256 }))
  const ledgerBytes = archive(filename,row.numeric_id_sha256,MAX_SIDECAR)
  const ledger = json(ledgerBytes)
  assert(ledgerBytes.length === row.numeric_id_bytes && (replay
    ? numeric.validateReplayNumericLedger(ledger,identity,graph.graph,row.graph_sha256)
    : numeric.validateBaselineNumericLedger(ledger,identity,graph.graph,row.graph_sha256)))
  let budget, descriptorReference, factories
  if (replay) {
    assert(prior && ledger.referenceSource === prior.row.source_sha && ledger.referenceSha256 === prior.row.numeric_id_sha256
      && ledger.baselineSize === prior.ledger.rows.length)
    immutablePrefix(prior.ledger.rows,ledger.rows)
    const historicalPolicy = releasePolicy.validateCommittedPolicyAt(root,row.source_sha)
    const policyHash = hash(historicalPolicy.policyBytes)
    const parts = {
      prepublication: ['stable-numeric-prepublication.json',row.prepublication_sha256,16*1024],
      emission: ['granular-numeric-emission.json',row.emission_sha256,16*1024],
      budget: ['granular-numeric-budget.json',row.budget_sha256,4*1024*1024],
    }
    const proofBytes = Object.fromEntries(Object.entries(parts).map(([name,[file,digest,max]]) => [
      name,archive(file,digest,max),
    ]))
    // First deployed version predated automatic sidecar retention. It may
    // use independently captured exact actual bytes bound by the reviewed
    // new descriptor; after the retention code exists, its manifest must
    // additionally bind all parts (never retrofit a missing proof).
    const retentionSource = childProcess.execFileSync('git',['show',
      `${row.source_sha}:scripts/lib/productionBundleEvidence.js`],{
      cwd:root,stdio:['ignore','pipe','pipe'],maxBuffer:1024*1024,
    }).toString('utf8')
    if (retentionSource.includes('archiveStableNumericReleaseEvidence(') || manifest.stable_numeric_release_evidence) {
      const retained = manifest.stable_numeric_release_evidence
      assert(exact(retained,Object.keys(parts)))
      for (const [name,[file,digest]] of Object.entries(parts)) assert(equal(retained[name],{
        file,bytes:proofBytes[name].length,sha256:digest,
      }))
    }
    const prepublication = json(proofBytes.prepublication)
    const emission = json(proofBytes.emission)
    budget = json(proofBytes.budget)
    assert(equal(prepublication,{
      schema:'stable-numeric-prepublication-v1',source_sha:row.source_sha,run_id:row.build_run_id,
      variant,policySha256:policyHash,referenceSha256:ledger.referenceSha256,
      ledgerSha256:row.numeric_id_sha256,graphSha256:row.graph_sha256,emissionSha256:row.emission_sha256,
      budgetSha256:row.budget_sha256,reportSha256:row.report_sha256,
    }))
    assert(exact(emission,['schema',...Object.keys(identity),'graphSha256','ledgerSha256','policySha256',
      'factorySha256','emittedFactoryCount','uniqueFactoryCount']) && emission.schema === 'stable-numeric-emission-v1'
      && Object.entries(identity).every(([key,value]) => emission[key] === value) && emission.graphSha256 === row.graph_sha256
      && emission.ledgerSha256 === row.numeric_id_sha256 && emission.policySha256 === policyHash && hex(emission.factorySha256,64)
      && emission.emittedFactoryCount === ledger.emittedFactoryCount && emission.uniqueFactoryCount === ledger.uniqueFactoryCount)
    factories = {factorySha256:emission.factorySha256,uniqueFactoryCount:emission.uniqueFactoryCount,emittedFactoryCount:emission.emittedFactoryCount}
    assert(exact(budget,['schema','source_sha','run_id','variant','policySha256','reportSha256','files'])
      && budget.schema === 'stable-numeric-budget-v1' && budget.source_sha === row.source_sha && budget.run_id === row.build_run_id
      && budget.variant === variant && budget.policySha256 === policyHash && budget.reportSha256 === row.report_sha256)
    proof.validateFileRows(budget.files,report)
    if (fullClient) {
      const actual = [], jsNames = []
      for (const [name,meta] of Object.entries(budget.files)) {
        const bytes = read(path.join(dir,'client',name),meta.raw)
        assert(bytes.length === meta.raw && hash(bytes) === meta.sha256)
        if (name.startsWith(JS_PREFIX)) { actual.push(bytes); if (descriptorExperiment) jsNames.push(name) }
      }
      descriptorReference = verifyAcceptedFactories(actual,jsNames,ledger,emission,graph.graph,descriptorExperiment)
    }
  }
  // Old links retain exact ledger/graph/report/proof chain. Rehash every raw
  // client artifact at the elected tip; earlier archived byte proof is bound
  // by its immutable descriptor and prior prepublication receipt.
  const files = Object.entries(manifest.files || {})
  let total = 0
  assert(files.length > 0 && files.length <= 1024)
  for (const [name,meta] of files) {
    assert(safeName(name) && exact(meta,['raw','sha256']) && hex(meta.sha256,64)
      && Number.isSafeInteger(meta.raw) && meta.raw >= 0)
    total += meta.raw
    assert(total <= MAX_CLIENT_BYTES)
    if (fullClient) {
      const actual = read(path.join(dir,'client',name),meta.raw)
      assert(actual.length === meta.raw && hash(actual) === meta.sha256)
    }
    if (replay && (name === '.build-source.json' || name.endsWith('.html') || name.startsWith(JS_PREFIX)
      || name === proof.STANDALONE_SCRIPT)) assert(equal(budget.files[name],meta))
  }
  const marker = json(read(path.join(dir,'client/.build-source.json'),4096))
  assert(manifest.files['.build-source.json'] && marker.sha === row.source_sha && marker.dirty === false)
  if (replay && variant === 'assistant-off' && !reviewedDryLoss) {
    const observedMarker = acceptedOffAnchor === undefined ? read(path.join(dir,'published-marker.json'),4096)
      : (require('./reviewedNumericOffHistory').roster.some(x=>x.sourceSha===row.source_sha)?require('./reviewedNumericOffHistory'):row.source_sha===require('./reviewedNumericAcceptedOffAnchor693161').ANCHOR_SHA?require('./reviewedNumericAcceptedOffAnchor693161'):row.source_sha===require('./reviewedNumericAcceptedOffAnchor193e').ANCHOR_SHA?require('./reviewedNumericAcceptedOffAnchor193e'):require('./reviewedNumericAcceptedOffAnchor4830')).observedMarkerForAcceptedAnchor(acceptedOffAnchor)
    const archivedMarker = read(path.join(dir,'client/.build-source.json'),4096)
    const historicalSource = childProcess.execFileSync('git',['show',
      `${row.source_sha}:scripts/lib/productionBundleEvidence.js`],{
      cwd:root,stdio:['ignore','pipe','pipe'],maxBuffer:1024*1024,
    }).toString('utf8')
    require('./granularNumericPublicationProof').verifyAcceptedPublication({
      canonicalRoot,manifest,context,descriptor,row,report,archivedMarker,observedMarker,
      requiresMachineProof: historicalSource.includes('buildPublicationProof('),
    })
  }
  const measured = Object.entries(report.measurements.files || {})
  assert(measured.length > 0 && measured.every(([name,sizes]) => safeName(name) && !name.includes('/')
    && manifest.files[JS_PREFIX+name]?.raw === sizes.raw)
    && files.filter(([name]) => name.startsWith(JS_PREFIX)).length === measured.length)
  return { row,ledger,context,graph:graph.graph,descriptorReference,factories }
}
// A policy commit is only a candidate, not an accepted production release.
// Bind the exact reviewed first accepted tip and the two known predecessor
// commits. All later accepted tips are explicit immutable descriptor links.
// A genuinely unbound intermediate merge can never pass the stable gate;
// a valid bound candidate may not be skipped on absence of a local archive.
function verifyFirstAccepted(root,history,seed,anchorPolicy) {
  assert(equal(history,[FIRST_ACCEPTED_SHA,FIRST_UNBOUND_SHA,FIRST_PREPUBLICATION_SHA]))
  assert(hash(anchorPolicy.policyBytes) === FIRST_ACCEPTED_POLICY_SHA256
    && hash(anchorPolicy.referenceBytes) === FIRST_SEED_SHA256
    && equal(json(anchorPolicy.referenceBytes),seed))
  ancestor(root,FIRST_PREPUBLICATION_SHA,FIRST_UNBOUND_SHA)
  ancestor(root,FIRST_UNBOUND_SHA,FIRST_ACCEPTED_SHA)
  const prepublication = releasePolicy.validateCommittedPolicyAt(root,FIRST_PREPUBLICATION_SHA)
  const unbound = releasePolicy.readCommittedPolicyAt(root,FIRST_UNBOUND_SHA)
  assert(!unbound.bound && hash(prepublication.policyBytes) === FIRST_PREPUBLICATION_POLICY_SHA256
    && unbound.policyBytes.equals(prepublication.policyBytes)
    && unbound.referenceBytes.equals(prepublication.referenceBytes)
    && prepublication.referenceBytes.equals(anchorPolicy.referenceBytes))
  ancestor(root,seed.variants['assistant-off'].source_sha,FIRST_PREPUBLICATION_SHA)
}
function verifySkippedUnbound(root,history,referenceBytes,previousSha,currentSha) {
  for (const sha of history) {
    ancestor(root,previousSha,sha)
    ancestor(root,sha,currentSha)
    const candidate = releasePolicy.readCommittedPolicyAt(root,sha)
    assert(!candidate.bound && candidate.referenceBytes.equals(referenceBytes))
  }
}
function verifyNumericLineage({root,canonicalRoot,current,receipt,roots}) {
  let history = releasePolicy.policyHistory(root,current.source_sha)
  assert(history[0] === current.source_sha && history.length >= 4
    && history.length <= releasePolicy.MAX_LINEAGE_RELEASES + 1)
  let currentDescriptor = receipt
  const chain = []
  const publishedLoss = require('./reviewedNumericPublishedLoss')
  const recovered = new Map()
  let currentIndex = 0
  let currentBinding = releasePolicy.validateCommittedPolicyAt(root,current.source_sha)
  assert(equal(json(currentBinding.referenceBytes),receipt))
  releasePolicy.assertAssistantBuildMode(root,current,currentBinding)
  const descriptorExperiment = releasePolicy.readCommittedAsyncDescriptorExperiment(root,current.source_sha,currentBinding)
  const offOnly = receipt.schema === OFF_ONLY_SCHEMA
  const anchor = offOnly ? require('./reviewedNumericAcceptedOffAnchor4830') : null
  let acceptedOffAnchor, secondAcceptedOffAnchor, thirdAcceptedOffAnchor, historicalPairTip, verifiedSecondCurrent, firstOffDescriptor=receipt, secondOffDescriptor=receipt
  let thirdOffDescriptor=receipt
  let publishedLinks=[]
  let directReplay
  const dependency = require('./reviewedNumericDependencyTransition')
  const extended=offOnly&&require('./reviewedNumericOffHistory').hasReference(hash(currentBinding.referenceBytes))
  const thirdAnchor=offOnly&&(extended||receipt.release_sha===require('./reviewedNumericAcceptedOffAnchor693161').ANCHOR_SHA)?require('./reviewedNumericAcceptedOffAnchor693161'):null
  const secondAnchor=offOnly&&(thirdAnchor||receipt.release_sha===require('./reviewedNumericAcceptedOffAnchor193e').ANCHOR_SHA)?require('./reviewedNumericAcceptedOffAnchor193e'):null
  if (offOnly) {
    offOnlyDescriptorShape(receipt)
    assert(current.flags.EXPO_PUBLIC_AI_ASSISTANT === '<unset>'
      && releasePolicy.readCommittedAssistantReleaseMode(root,current.source_sha,currentBinding)==='disabled')
    if(thirdAnchor){
      ancestor(root,thirdAnchor.ANCHOR_SHA,current.source_sha)
      const route=require('./reviewedNumericOffOnlyCurrentTransition693161')
      const verifier=extended?require('./reviewedNumericOffHistory').currentVerifier(root,current.source_sha):route
      // Direct releases replay only archived evidence here. The single live
      // admission is mandatory after replay, including a new history readback.
      if(extended && verifier===route.chain){
        directReplay=dependency.beginDirectReplay(root,canonicalRoot,current.source_sha,currentBinding)
      }
      const verified=directReplay?null:verifier.verifyCurrentOffOnlyDependencyContext({root,canonicalRoot,currentSha:current.source_sha,currentBinding})
      if(extended){
        const proof=directReplay?directReplay.archives:require('./reviewedNumericOffHistory').steps(root,current.source_sha,currentBinding,verified)
        publishedLinks=proof.links
        for(const sha of proof.gitPath)assert(history[++currentIndex]===sha)
        currentBinding=proof.binding
        thirdOffDescriptor=json(currentBinding.referenceBytes)
        thirdAcceptedOffAnchor=proof.third
      }else{
        releasePolicy.assertVerifiedThirdOffDirectParent(root,current.source_sha,currentBinding,verified,[])
        thirdAcceptedOffAnchor=verifier.assertVerifiedCurrentOffOnlyDependencyContext(verified).acceptedAnchor
      }
      const thirdIndex=currentIndex+1
      assert(history[thirdIndex]===thirdAnchor.ANCHOR_SHA&&thirdAcceptedOffAnchor.sourceSha===thirdAnchor.ANCHOR_SHA&&hash(thirdAnchor.observedMarkerForAcceptedAnchor(thirdAcceptedOffAnchor))===thirdOffDescriptor.published_marker_sha256)
      currentBinding=releasePolicy.validateCommittedPolicyAt(root,thirdAnchor.ANCHOR_SHA)
      assert(hash(currentBinding.referenceBytes)===thirdOffDescriptor.previous_reference_sha256)
      secondOffDescriptor=json(currentBinding.referenceBytes);offOnlyDescriptorShape(secondOffDescriptor);currentIndex=thirdIndex
    }
    if(secondAnchor){
      const secondIndex=history.indexOf(secondAnchor.ANCHOR_SHA,currentIndex+1)
      assert(secondIndex>currentIndex&&secondOffDescriptor.release_sha===secondAnchor.ANCHOR_SHA)
      ancestor(root,secondAnchor.ANCHOR_SHA,current.source_sha)
      if(thirdAnchor){
        assert(equal(history.slice(currentIndex+1,secondIndex),thirdAnchor.TRANSPORT_CHAIN))
        secondAcceptedOffAnchor=thirdAcceptedOffAnchor.historicalAnchor
      }else{
        const verifier=require('./reviewedNumericOffOnlyCurrentTransition193e')
        verifiedSecondCurrent=verifier.verifyCurrentOffOnlyDependencyContext({root,canonicalRoot,currentSha:current.source_sha,currentBinding})
        releasePolicy.assertVerifiedSecondOffTransportParent(root,current.source_sha,currentBinding,verifiedSecondCurrent,history.slice(1,secondIndex))
        secondAcceptedOffAnchor=verifier.assertVerifiedCurrentOffOnlyDependencyContext(verifiedSecondCurrent).acceptedAnchor
      }
      currentBinding=releasePolicy.validateCommittedPolicyAt(root,secondAnchor.ANCHOR_SHA)
      assert(hash(currentBinding.referenceBytes)===secondOffDescriptor.previous_reference_sha256)
      firstOffDescriptor=json(currentBinding.referenceBytes);offOnlyDescriptorShape(firstOffDescriptor);currentIndex=secondIndex
      const firstIndex=history.indexOf(anchor.ANCHOR_SHA,currentIndex+1);assert(firstIndex===currentIndex+1)
      assert(secondAcceptedOffAnchor.sourceSha===secondAnchor.ANCHOR_SHA
        &&hash(secondAnchor.observedMarkerForAcceptedAnchor(secondAcceptedOffAnchor))===secondOffDescriptor.published_marker_sha256)
    }
    const anchorIndex=history.indexOf(anchor.ANCHOR_SHA,currentIndex+1)
    assert(anchorIndex>currentIndex && firstOffDescriptor.release_sha===anchor.ANCHOR_SHA)
    ancestor(root,anchor.ANCHOR_SHA,history[currentIndex])
    verifySkippedUnbound(root,history.slice(currentIndex+1,anchorIndex),currentBinding.referenceBytes,anchor.ANCHOR_SHA,history[currentIndex])
    currentBinding=releasePolicy.validateCommittedPolicyAt(root,anchor.ANCHOR_SHA)
    assert(hash(currentBinding.referenceBytes)===firstOffDescriptor.previous_reference_sha256)
    currentDescriptor=json(currentBinding.referenceBytes); historicalPairTip=currentDescriptor; currentIndex=anchorIndex
    assert(currentDescriptor.schema===SCHEMA && currentDescriptor.release_sha===anchor.BASE_SHA)
  }
  while (currentDescriptor.schema === SCHEMA) {
    descriptorShape(currentDescriptor,true)
    const previousSha = currentDescriptor.release_sha
    const previousIndex = history.indexOf(previousSha,currentIndex+1)
    assert(previousIndex > currentIndex)
    ancestor(root,previousSha,history[currentIndex])
    let skipped = history.slice(currentIndex+1,previousIndex)
    if (skipped[0] === publishedLoss.SOURCE_SHA) {
      const currentSha = history[currentIndex]
      recovered.set(currentSha,publishedLoss.readReviewedPublishedLoss({root,canonicalRoot,history:skipped,
        currentBinding,previousSha,currentSha}))
      skipped = skipped.slice(1)
    }
    const recovery = require('./reviewedNumericUnpublishedAssignments')
    const recovery795d = require('./reviewedNumericUnpublished795d')
    const recovery809d = require('./reviewedNumericUnpublished809d')
    const recovery1c1e = require('./reviewedNumericUnpublished1c1e')
    const recovery7808 = require('./reviewedNumericUnpublished7808')
    const recoveryC67 = require('./reviewedNumericC67UaRecovery')
    const recoveryV29 = require('./reviewedNumericUnpublishedV29Successor')
    if (recoveryV29.isRecoverySegment(skipped)) {
      if (offOnly && history[currentIndex]===anchor.ANCHOR_SHA) {
        assert(acceptedOffAnchor===undefined && previousSha===anchor.BASE_SHA)
        acceptedOffAnchor=secondAcceptedOffAnchor ? secondAcceptedOffAnchor.historicalAnchor : anchor.verifyAcceptedOffAnchor4830({root,canonicalRoot,history:skipped,previousSha,currentSha:history[currentIndex],currentBinding,descriptor:firstOffDescriptor})
        assert(hash(anchor.observedMarkerForAcceptedAnchor(acceptedOffAnchor))===firstOffDescriptor.published_marker_sha256)
      } else recoveryV29.verifyReviewedUnpublishedV29Successor({root,canonicalRoot,history:skipped,
        currentBinding:currentBinding,previousSha,currentSha:history[currentIndex]})
    } else if (recoveryC67.isRecoverySegment(skipped)) {
      recoveryC67.verifyReviewedUnpublishedC67({root,canonicalRoot,history:skipped,
        currentBinding:currentBinding,previousSha,currentSha:history[currentIndex]})
    } else if (recovery7808.isRecoverySegment(skipped)) {
      recovery7808.verifyReviewedUnpublished7808({root,canonicalRoot,history:skipped,currentBinding,
        previousSha,currentSha:history[currentIndex]})
    } else if (recovery1c1e.isRecoverySegment(skipped)) {
      recovery1c1e.verifyReviewedUnpublished1c1e({root,canonicalRoot,history:skipped,currentBinding,
        previousSha,currentSha:history[currentIndex]})
    } else if (recovery809d.isRecoverySegment(skipped)) {
      recovery809d.verifyReviewedUnpublished809d({root,canonicalRoot,history:skipped,currentBinding,
        previousSha,currentSha:history[currentIndex]})
    } else if (recovery795d.isRecoverySegment(skipped)) {
      recovery795d.verifyReviewedUnpublished795d({root,canonicalRoot,history:skipped,currentBinding,
        previousSha,currentSha:history[currentIndex]})
    } else if (recovery.isRecoverySegment(skipped,previousSha)) {
      recovery.verifyReviewedUnpublishedAssignments({root,canonicalRoot,history:skipped,currentBinding,
        previousSha,currentSha:history[currentIndex]})
      history = recovery.reconcileReviewedSideHistory(root,canonicalRoot,history)
    } else {
      verifySkippedUnbound(root,skipped,currentBinding.referenceBytes,previousSha,history[currentIndex])
    }
    const previousPolicy = releasePolicy.validateCommittedPolicyAt(root,previousSha)
    assert(hash(previousPolicy.referenceBytes) === currentDescriptor.previous_reference_sha256)
    const off = currentDescriptor.variants['assistant-off']
    const marker = read(path.join(canonicalRoot,'.codex-temp/deploy/bundle-artifacts',off.archive,'published-marker.json'),4096)
    assert(hash(marker) === currentDescriptor.published_marker_sha256)
    const live = json(marker)
    assert(live.sha === previousSha && live.dirty === false)
    chain.push(currentDescriptor)
    currentDescriptor = json(previousPolicy.referenceBytes)
    currentBinding = previousPolicy
    currentIndex = previousIndex
  }
  descriptorShape(currentDescriptor,false)
  verifyFirstAccepted(root,history.slice(currentIndex),currentDescriptor,currentBinding)
  let previous = Object.fromEntries(VARIANTS.map(variant => [
    variant,artifact(root,canonicalRoot,currentDescriptor.variants[variant],variant,null,false,false),
  ]))
  function recoveryAssignments(rows,prior) {
    return Object.fromEntries(VARIANTS.map(variant => [
      variant,artifact(root,canonicalRoot,rows[variant],variant,prior[variant],true,true,undefined,true,true),
    ]))
  }
  for (const link of chain.reverse()) {
    const dryRows = recovered.get(link.release_sha)
    const expected = dryRows ? recoveryAssignments(dryRows,previous) : null
    previous = Object.fromEntries(VARIANTS.map(variant => [
      variant,artifact(root,canonicalRoot,link.variants[variant],variant,previous[variant],true,link === (offOnly ? historicalPairTip : receipt),link,descriptorExperiment && link === (offOnly ? historicalPairTip : receipt)),
    ]))
    if (expected) for (const variant of VARIANTS) {
      const actual = previous[variant]
      publishedLoss.assertRecoveredAssignments(expected[variant],actual.ledger,actual.factories,actual.graph)
    }
  }
  if (offOnly) {
    assert(acceptedOffAnchor && previous['assistant-off'].row.source_sha===anchor.BASE_SHA
      && previous['assistant-on'].row.source_sha===anchor.BASE_SHA)
    // The historical ON branch is proved only at its prior paired tip; never
    // treated as present in current build or used for current context.
    previous={'assistant-off':artifact(root,canonicalRoot,firstOffDescriptor.assistant_off,'assistant-off',previous['assistant-off'],true,true,firstOffDescriptor,descriptorExperiment,false,acceptedOffAnchor)}
    if(secondAcceptedOffAnchor)previous={'assistant-off':artifact(root,canonicalRoot,secondOffDescriptor.assistant_off,'assistant-off',previous['assistant-off'],true,true,secondOffDescriptor,descriptorExperiment,false,secondAcceptedOffAnchor)}
    if(thirdAcceptedOffAnchor)previous={'assistant-off':artifact(root,canonicalRoot,thirdOffDescriptor.assistant_off,'assistant-off',previous['assistant-off'],true,true,thirdOffDescriptor,descriptorExperiment,false,thirdAcceptedOffAnchor)}
    for(const {descriptor,accepted} of [...publishedLinks].reverse()){
      previous={'assistant-off':artifact(root,canonicalRoot,descriptor.assistant_off,'assistant-off',previous['assistant-off'],true,true,descriptor,descriptorExperiment,false,accepted)}
    }
  }
  const recoveredCurrent = recovered.get(current.source_sha)
  const expectedCurrent = recoveredCurrent ? recoveryAssignments(recoveredCurrent,previous) : null
  const variant = current.flags.EXPO_PUBLIC_AI_ASSISTANT === '1' ? 'assistant-on' : 'assistant-off'
  if (offOnly) assert(variant==='assistant-off' && current.flags.EXPO_PUBLIC_AI_ASSISTANT==='<unset>')
  const selected = previous[variant]
  const budgetMigration = require('./reviewedPerformanceBudgetMigration')
  const binding = releasePolicy.validateCommittedPolicyAt(root,current.source_sha)
  const dependencyTransition = directReplay ? directReplay.verify(current.source_sha,binding)
    : dependency.readReviewedDependencyTransition(root,current.source_sha,binding)
  const migration = budgetMigration.readReviewedMigration(root,current.source_sha,binding)
  assert(contextMatches(selected.context,current) && (!descriptorExperiment || selected.descriptorReference)
    && dependency.contextToolchainMatches(selected.context.toolchain_fingerprint,current.toolchain_fingerprint,dependencyTransition)
    && budgetMigration.budgetContextMatches(selected.context.budget_fingerprint,current.budget_fingerprint,migration))
  // The other variant is fully proved too, under the same dependency/approved
  // dotenv/budget contract, but its assistant flag and effective env differ.
  for (const item of Object.values(previous)) {
    for (const key of ['node','prod_env_fingerprint']) assert(item.context[key] === current[key])
    assert(dependency.contextToolchainMatches(item.context.toolchain_fingerprint,current.toolchain_fingerprint,dependencyTransition))
    assert(budgetMigration.budgetContextMatches(item.context.budget_fingerprint,current.budget_fingerprint,migration))
  }
  return { roots,rows:selected.ledger.rows,referenceSha256:selected.row.numeric_id_sha256,referenceSource:selected.row.source_sha,
    // These sources are members of the fully verified published archive chain,
    // not merely Git ancestors. Producer-only preferences may cite them.
    acceptedReleaseShas: [...chain.map(link => link.release_sha),...(extended ? [thirdOffDescriptor.release_sha,...publishedLinks.map(x=>x.descriptor.release_sha).reverse()] : offOnly ? [receipt.release_sha] : [])],
    ...(expectedCurrent ? {reviewedPublishedLossAssignments:expectedCurrent[variant]} : {}),
    ...(migration ? { verifiedPerformanceMigrationSha256:migration.sha256 } : {}),
    ...(migration?.renewal ? { verifiedGrowthOnlyMigrationSha256:migration.sha256 } : {}),
    // The chosen variant's graph was already bound to the accepted immutable
    // ledger, actual client bytes, report and publication proof above.
    packingReference: { roots,graph:selected.graph,referenceSource:selected.row.source_sha,graphSha256:selected.row.graph_sha256,
      ...(descriptorExperiment ? { descriptorReference:selected.descriptorReference } : {}) } }
}
module.exports = { verifyAcceptedFactories, SCHEMA, OFF_ONLY_SCHEMA, FIRST_OFF_ONLY_REFERENCE_SHA256, SECOND_OFF_ONLY_REFERENCE_SHA256, THIRD_OFF_ONLY_REFERENCE_SHA256, offOnlyDescriptorShape, FIRST_ACCEPTED_SHA, FIRST_UNBOUND_SHA, FIRST_PREPUBLICATION_SHA, immutablePrefix, descriptorShape, verifyFirstAccepted, verifySkippedUnbound, verifyNumericLineage }
