'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { brotliDecompressSync } = require('node:zlib')
const childProcess = require('node:child_process')
const { readStableNumericPolicy, assertAssistantBuildMode } = require('./granularNumericReleasePolicy')
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const hex = (value,n) => typeof value === 'string' && value.length === n && /^[a-f0-9]+$/.test(value)
const assert = ok => { if (!ok) throw new Error('Unverified stable numeric release evidence') }
const exact = (obj,keys) => obj && typeof obj === 'object' && !Array.isArray(obj)
  && Object.keys(obj).sort().join(',') === [...keys].sort().join(',')
const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b)
const MAX_BYTES = 64 * 1024 * 1024
const MAX_FILES = 1024
const JS_PREFIX = '_expo/static/js/web/'
// Existing, independently allowlisted public script; deliberately outside the
// Metro chunk/AST metrics. No generic exception for executable public files.
const STANDALONE_SCRIPT = 'travel-hero-preload-v2.js'
const MAX_STANDALONE_BYTES = 64 * 1024
const PHASES = new Set(['POLICY','CONTEXT','REFERENCE','GRAPH','LEDGER','EMISSION','BUDGET',
  'REPORT','SOURCE_MARKER','STANDALONE','CLIENT_TREE','CLIENT_EXECUTABLE','CLIENT_COMPRESSED',
  'CLIENT_BYTES','FINAL_FACTORIES','RECEIPT','ENTRYPOINT'])
class StableEvidenceUnavailable extends Error {
  constructor(phase) {
    super('Required stable numeric prepublication evidence unavailable or mismatched')
    this.phase = PHASES.has(phase) ? phase : 'ENTRYPOINT'
  }
}
function atPhase(phase, fn) {
  try { return fn() } catch (error) {
    throw error instanceof StableEvidenceUnavailable ? error : new StableEvidenceUnavailable(phase)
  }
}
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
const meta = bytes => ({ raw: bytes.length, sha256: hash(bytes) })
function assertMeasuredSourceBytes(source, bytes) {
  assert(typeof source === 'string' && Buffer.from(source, 'utf8').equals(bytes))
}
const proofFile = (root,run) => {
  assert(hex(run,32))
  return path.join(root,'.codex-temp/deploy',`granular-numeric-budget-${run}.json`)
}
const contextOf = root => {
  const evidence = require('./productionBundleEvidence')
  const context = evidence.shapeContext(json(read(path.join(root,evidence.CONTEXT_FILE),128*1024)))
  assert(context.source_dirty === false && context.layout.canonical && context.layout.project_root === root
    && context.run_id === process.env.BUNDLE_BUDGET_RUN_ID)
  return context
}
function assertReport(report,context) {
  const variant = context.flags.EXPO_PUBLIC_AI_ASSISTANT === '1' ? 'assistant-on' : 'assistant-off'
  const on = variant === 'assistant-on'
  const assistant = report.measurements?.eager?.route_variants?.['assistant.html']
  assert(report.sha === context.source_sha && report.build_run_id === context.run_id && report.dirty === false
    && report.config?.fingerprint === context.budget_fingerprint
    && Date.parse(report.generated_at) >= Date.parse(context.captured_at)
    && report.measurement_status === 'complete' && report.verdict === 'pass'
    && equal(report.errors,[]) && equal(report.breaches,[]) && require('./bundleBudgetReport').acceptsGrowth(report)
    && report.growth.variant === variant && report.measurements?.eager?.status === 'complete'
    && assistant?.emitted === on && assistant.documents?.length > 0
    && assistant.documents.every(doc => doc.rendered === on && doc.initial_script === on))
  return variant
}
// Only the live canonical guard and prepublication readback have this worktree.
// Historical reports may come from a different, independently pinned budget.
function assertMeasuredReport(report,context) {
  const variant = assertReport(report,context)
  const budget = read(path.join(context.layout.project_root,'config/bundle-budget.json'),MAX_BYTES)
  assert(hash(budget) === context.budget_fingerprint)
  require('./reviewedPerformanceBudgetArchive').verifyMeasuredThresholds(report,json(budget))
  return variant
}
function assertStandaloneBytes(source, actual) {
  assert(Buffer.isBuffer(source) && source.length > 0 && source.length <= MAX_STANDALONE_BYTES
    && source.equals(actual))
}
function committedStandaloneBytes(root, sourceSha) {
  assert(hex(sourceSha,40))
  const git = args => childProcess.execFileSync('git',args, {
    cwd: root, stdio: ['ignore','pipe','pipe'], maxBuffer: MAX_STANDALONE_BYTES,
  })
  assert(git(['rev-parse','HEAD']).toString('utf8').trim() === sourceSha)
  const byteLimit = MAX_STANDALONE_BYTES
  const tracked = git(['show',`${sourceSha}:public/${STANDALONE_SCRIPT}`])
  assertStandaloneBytes(tracked,read(path.join(root,'public',STANDALONE_SCRIPT),byteLimit))
  return tracked
}
function validateFileRows(files,report) {
  let total = 0
  assert(files && typeof files === 'object' && Object.keys(files).length <= MAX_FILES && files['.build-source.json'] && files[STANDALONE_SCRIPT])
  for (const [name,row] of Object.entries(files)) {
    assert(safeName(name) && exact(row,['raw','sha256']) && hex(row.sha256,64)
      && Number.isSafeInteger(row.raw) && row.raw >= 0)
    total += row.raw
    assert(total <= MAX_BYTES && (name === '.build-source.json' || name.endsWith('.html') || name.startsWith(JS_PREFIX) || name === STANDALONE_SCRIPT))
  }
  const measured = Object.entries(report.measurements.files || {})
  const js = Object.keys(files).filter(name => name.startsWith(JS_PREFIX))
  assert(measured.length > 0 && js.length === measured.length
    && measured.every(([name,sizes]) => safeName(name) && !name.includes('/') && name.endsWith('.js') && files[JS_PREFIX+name]?.raw === sizes.raw))
  assert(Object.keys(report.measurements.eager.bytes_by_document || {}).every(name => files[name] && name.endsWith('.html')))
}

// Called only in the actual final hard/growth budget guard after measurements
// are complete. Bind the raw buffers already compressed by the guard and each
// HTML document read by its eager-route checks to the exact persisted report.
function captureMeasuredBudget(root,policy,report,measured,htmlRows,htmlDir,jsDir) {
  root = fs.realpathSync(root)
  const context = contextOf(root)
  assertAssistantBuildMode(root,context)
  const variant = assertMeasuredReport(report,context)
  require('./reviewedPerformanceBudgetMigration').verifyRecordedMigration(root,context.source_sha,report.growth)
  assert(htmlDir === path.join(root,'dist/prod') && jsDir === path.join(htmlDir,JS_PREFIX.slice(0,-1)))
  const files = Object.fromEntries(htmlRows)
  for (const {file,buf} of measured) {
    assert(safeName(file) && !file.includes('/') && !Object.hasOwn(files,JS_PREFIX+file))
    files[JS_PREFIX+file] = meta(buf)
  }
  files['.build-source.json'] = meta(read(path.join(htmlDir,'.build-source.json'),4096))
  const standalone = read(path.join(htmlDir,STANDALONE_SCRIPT),MAX_STANDALONE_BYTES)
  assertStandaloneBytes(committedStandaloneBytes(root,context.source_sha),standalone)
  files[STANDALONE_SCRIPT] = meta(standalone)
  validateFileRows(files,report)
  const receipt = { schema:'stable-numeric-budget-v1', source_sha: context.source_sha,
    run_id:context.run_id, variant, policySha256:policy.sha256,
    reportSha256:hash(Buffer.from(JSON.stringify(report,null,2)+'\n')), files }
  fs.writeFileSync(proofFile(root,context.run_id),JSON.stringify(receipt)+'\n',{ mode:0o600,flag:'wx' })
}

function readBoundReport(context,expected) {
  const reportDir = path.join(context.layout.canonical_root,'.codex-temp/deploy')
  const { validateReport, MAX_REPORT_BYTES } = require('./bundleBudgetReport')
  const candidates = fs.readdirSync(reportDir).filter(name => name.startsWith(`bundle-budget-v1-${context.source_sha}-`) && name.endsWith('.json'))
  assert(candidates.length <= 100)
  const matches = []
  for (const name of candidates) {
    const file = path.join(reportDir,name)
    const bytes = read(file,MAX_REPORT_BYTES)
    if (hash(bytes) !== expected) continue
    const report = validateReport(json(bytes))
    assertMeasuredReport(report,context)
    matches.push(report)
  }
  assert(matches.length === 1)
  return matches[0]
}

function assertReplayLineage(ledger,reference) {
  assert(ledger.referenceSha256 === reference.referenceSha256
    && ledger.referenceSource === reference.referenceSource
    && ledger.baselineSize === reference.rows.length
    && equal(ledger.rows.slice(0,ledger.baselineSize),reference.rows))
  const additions = ledger.rows.slice(ledger.baselineSize).map(row => row.identity)
  assert(equal(additions,[...additions].sort()) && additions.length === ledger.appendedCount)
}

// Compare exact guarded files against both final source directory and staged
// client; no extra unmeasured JS/HTML may escape the size/request proof.
function verifyMeasuredFiles(files,dist,stage,measuredJs) {
  return atPhase('CLIENT_TREE', () => {
    const js = []
    const compressedCopies = new Map()
    for (const directory of [dist,stage]) {
      assert(fs.realpathSync(directory) === path.resolve(directory))
      const names = new Set()
      let visited = 0, compressedBytes = 0
      const walk = relative => {
        for (const entry of fs.readdirSync(path.join(directory,relative),{ withFileTypes:true })) {
          assert(++visited <= 50000)
          const name = relative ? `${relative}/${entry.name}` : entry.name
          assert(safeName(name))
          assert(entry.isDirectory() || entry.isFile())
          if (entry.isDirectory()) walk(name)
          else if (/\.(?:js|mjs|cjs|wasm|html|htm|shtml|xhtml)(?:\.(?:br|gz))?$/i.test(name)) {
            if (name.endsWith('.js.br')) atPhase('CLIENT_COMPRESSED', () => {
              const original = name.slice(0,-3)
              assert(Object.hasOwn(files,original) && original.startsWith(JS_PREFIX))
              const raw = read(path.join(directory,original),files[original].raw)
              const bound = measuredJs[original.slice(JS_PREFIX.length)]?.brotli
              assert(Number.isSafeInteger(bound) && bound >= 0)
              const compressed = read(path.join(directory,name),Math.min(MAX_BYTES,bound))
              compressedBytes += compressed.length
              assert(compressedBytes <= MAX_BYTES && hash(raw) === files[original].sha256
                && brotliDecompressSync(compressed,{ maxOutputLength: Math.max(1,raw.length) }).equals(raw))
              if (directory === dist) compressedCopies.set(name,hash(compressed))
              else {
                assert(compressedCopies.get(name) === hash(compressed))
                compressedCopies.delete(name)
              }
            })
            else atPhase('CLIENT_EXECUTABLE', () => {
              assert(Object.hasOwn(files,name))
              names.add(name)
              assert(names.size <= MAX_FILES)
            })
          }
        }
      }
      walk('')
      assert(names.size === Object.keys(files).length-1 && [...names].every(name => name !== '.build-source.json'))
      for (const [name,row] of Object.entries(files)) atPhase('CLIENT_BYTES', () => {
        const bytes = read(path.join(directory,name),row.raw)
        assert(bytes.length === row.raw && hash(bytes) === row.sha256)
        if (directory === stage && name.startsWith(JS_PREFIX)) js.push(bytes)
      })
    }
    assert(compressedCopies.size === 0)
    return js
  })
}

// This gate is strictly before any remote stage/publish. No policy means the
// existing default release stays untouched. This is a prepublication proof,
// never a claim that a build actually reached production.
function verifyStableRelease(root,dist,stage) {
  let phase = 'POLICY'
  try {
    root = fs.realpathSync(root)
    const policy = readStableNumericPolicy(root)
    if (!policy) return false
    phase = 'CONTEXT'
    const context = contextOf(root)
    assertAssistantBuildMode(root,context)
    assert(dist === path.join(root,'dist/prod') && stage === path.join(root,'.codex-temp/deploy/ssr-release/client'))
    phase = 'REFERENCE'
    const reference = require('./granularPackingReplayReceipt').loadStableNumericReplay(root)
    assert(reference)
    const packing = require('./granularPackingReference')
    const numeric = require('./granularNumericIdEvidence')
    const identity = packing.contextIdentity(context)
    const sidecarDir = path.join(root,'.codex-temp/deploy')
    const graphPath = path.join(sidecarDir,`granular-packing-${context.run_id}.json`)
    const ledgerPath = path.join(sidecarDir,`granular-numeric-ids-${context.run_id}.json`)
    assert(!fs.existsSync(graphPath+'.invalid') && !fs.existsSync(ledgerPath+'.invalid'))
    phase = 'GRAPH'
    const graphBytes = read(graphPath,packing.LIMIT.bytes+4096)
    const graphRecord = json(graphBytes)
    assert(exact(graphRecord,[...Object.keys(identity),'graph']) && Object.entries(identity).every(([key,value]) => graphRecord[key] === value)
      && packing.isPackingGraphValid(graphRecord.graph))
    phase = 'LEDGER'
    const ledgerBytes = read(ledgerPath,8*1024*1024)
    const ledger = json(ledgerBytes)
    assert(numeric.validateReplayNumericLedger(ledger,identity,graphRecord.graph,hash(graphBytes)))
    assertReplayLineage(ledger,reference)
    phase = 'EMISSION'
    const emissionBytes = read(numeric.emissionFile(root,context.run_id),16*1024)
    const emission = json(emissionBytes)
    assert(exact(emission,['schema',...Object.keys(identity),'graphSha256','ledgerSha256','policySha256',
      'factorySha256','emittedFactoryCount','uniqueFactoryCount'])
      && emission.schema === 'stable-numeric-emission-v1' && Object.entries(identity).every(([key,value]) => emission[key] === value)
      && emission.graphSha256 === hash(graphBytes) && emission.ledgerSha256 === hash(ledgerBytes)
      && emission.policySha256 === policy.sha256 && hex(emission.factorySha256,64)
      && emission.uniqueFactoryCount === ledger.uniqueFactoryCount && emission.emittedFactoryCount === ledger.emittedFactoryCount)
    phase = 'BUDGET'
    const budgetBytes = read(proofFile(root,context.run_id),4*1024*1024)
    const budget = json(budgetBytes)
    assert(exact(budget,['schema','source_sha','run_id','variant','policySha256','reportSha256','files'])
      && budget.schema === 'stable-numeric-budget-v1' && budget.source_sha === context.source_sha && budget.run_id === context.run_id
      && budget.policySha256 === policy.sha256 && hex(budget.reportSha256,64))
    phase = 'REPORT'
    const report = readBoundReport(context,budget.reportSha256)
    assert(budget.variant === assertReport(report,context))
    require('./reviewedPerformanceBudgetMigration').verifyRecordedMigration(root,context.source_sha,report.growth)
    validateFileRows(budget.files,report)
    phase = 'SOURCE_MARKER'
    const marker = json(read(path.join(stage,'.build-source.json'),4096))
    assert(marker.sha === context.source_sha && marker.dirty === false)
    phase = 'STANDALONE'
    const standalone = committedStandaloneBytes(root,context.source_sha)
    assert(equal(meta(standalone),budget.files[STANDALONE_SCRIPT]))
    phase = 'CLIENT_TREE'
    const js = verifyMeasuredFiles(budget.files,dist,stage,report.measurements.files)
    phase = 'FINAL_FACTORIES'
    const factories = numeric.inspectFinalFactories(js,ledger.liveRows)
    assert(factories.factorySha256 === emission.factorySha256 && factories.uniqueFactoryCount === emission.uniqueFactoryCount
      && factories.emittedFactoryCount === emission.emittedFactoryCount)
    if (reference.reviewedPublishedLossAssignments) {
      require('./reviewedNumericPublishedLoss').assertRecoveredAssignments(
        reference.reviewedPublishedLossAssignments,ledger,factories,graphRecord.graph)
    }
    // Seal a portable prepublication-only proof. The actual normal deploy still
    // has to succeed; no future ledger is automatically enrolled or ratcheted.
    phase = 'RECEIPT'
    const receipt = { schema:'stable-numeric-prepublication-v1',source_sha:context.source_sha,run_id:context.run_id,
      variant:budget.variant,policySha256:policy.sha256,referenceSha256:reference.referenceSha256,
      ledgerSha256:hash(ledgerBytes),graphSha256:hash(graphBytes),emissionSha256:hash(emissionBytes),
      budgetSha256:hash(budgetBytes),reportSha256:budget.reportSha256 }
    const retained = path.join(context.layout.canonical_root,'.codex-temp/deploy',`stable-numeric-prepublication-${context.run_id}.json`)
    fs.writeFileSync(retained,JSON.stringify(receipt)+'\n',{ mode:0o600,flag:'wx' })
    return true
  } catch (error) {
    throw error instanceof StableEvidenceUnavailable ? error : new StableEvidenceUnavailable(phase)
  }
}

// Only retain actual successful stable-run proof bytes. This is diagnostic
// archival, not automatic reference enrollment or a live-publication claim.
function archiveStableNumericReleaseEvidence(worktree,archive,context,report,graphReference,numericEvidence,exitCode,files) {
  if (Number(exitCode) !== 0 || !context || !numericEvidence?.replay) return null
  try {
    const policy = readStableNumericPolicy(worktree)
    if (!policy) return null // Explicit dry experiments are not published lineage.
    assertAssistantBuildMode(worktree,context)
    const variant = assertReport(report,context)
  require('./reviewedPerformanceBudgetMigration').verifyRecordedMigration(worktree,context.source_sha,report.growth)
    const numeric = require('./granularNumericIdEvidence')
    const receiptBytes = read(path.join(context.layout.canonical_root,'.codex-temp/deploy',
      `stable-numeric-prepublication-${context.run_id}.json`),16*1024)
    const budgetBytes = read(proofFile(worktree,context.run_id),4*1024*1024)
    const emissionBytes = read(numeric.emissionFile(worktree,context.run_id),16*1024)
    const receipt = json(receiptBytes), budget = json(budgetBytes)
    const reportBytes = read(path.join(archive,'budget-report.json'),8*1024*1024)
    assert(exact(receipt,['schema','source_sha','run_id','variant','policySha256','referenceSha256',
      'ledgerSha256','graphSha256','emissionSha256','budgetSha256','reportSha256'])
      && receipt.schema === 'stable-numeric-prepublication-v1' && receipt.source_sha === context.source_sha
      && receipt.run_id === context.run_id && receipt.variant === variant && receipt.policySha256 === policy.sha256
      && receipt.ledgerSha256 === numericEvidence.sha256 && receipt.graphSha256 === graphReference.sha256
      && receipt.emissionSha256 === hash(emissionBytes) && receipt.budgetSha256 === hash(budgetBytes)
      && receipt.reportSha256 === hash(reportBytes) && budget.reportSha256 === receipt.reportSha256)
    validateFileRows(budget.files,report)
    const raw = read(path.join(worktree,'dist/prod',STANDALONE_SCRIPT),MAX_STANDALONE_BYTES)
    assertStandaloneBytes(committedStandaloneBytes(worktree,context.source_sha),raw)
    assert(equal(meta(raw),budget.files[STANDALONE_SCRIPT])
      && Object.keys(files).length < MAX_FILES
      && Object.values(files).reduce((sum,row) => sum + row.raw,raw.length) <= MAX_BYTES)
    const parts = {
      prepublication: ['stable-numeric-prepublication.json',receiptBytes],
      budget: ['granular-numeric-budget.json',budgetBytes],
      emission: ['granular-numeric-emission.json',emissionBytes],
    }
    for (const [file,bytes] of Object.values(parts)) fs.writeFileSync(path.join(archive,file),bytes,{ mode:0o600,flag:'wx' })
    fs.writeFileSync(path.join(archive,'client',STANDALONE_SCRIPT),raw,{ mode:0o600,flag:'wx' })
    files[STANDALONE_SCRIPT] = meta(raw)
    return Object.fromEntries(Object.entries(parts).map(([name,[file,bytes]]) => [
      name, { file,bytes:bytes.length,sha256:hash(bytes) },
    ]))
  } catch {
    // Report/ordinary release result stays untouched. Incomplete proof is
    // unusable for any subsequent explicit lineage advancement.
    console.warn('[granular-chunks] stable numeric lineage archive unavailable')
    return null
  }
}

module.exports = { assertReport, validateFileRows, archiveStableNumericReleaseEvidence, meta, STANDALONE_SCRIPT, assertStandaloneBytes, committedStandaloneBytes, assertMeasuredSourceBytes, captureMeasuredBudget, verifyStableRelease, verifyMeasuredFiles, assertReplayLineage }
if (require.main === module) {
  try {
    if (process.argv.length !== 4) throw new Error()
    if (verifyStableRelease(process.cwd(),process.argv[2],process.argv[3])) console.info('✅ Stable numeric prepublication evidence verified')
  } catch (error) {
    // Refuse the release before remote mutation without exposing internal files.
    console.error(`❌ Required stable numeric prepublication evidence unavailable or mismatched: ${error instanceof StableEvidenceUnavailable ? error.phase : 'ENTRYPOINT'}`)
    process.exitCode = 1
  }
}
