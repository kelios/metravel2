import fs from 'node:fs'
import path from 'node:path'
import { makeTempDir, removeDir, runNodeCli, runIsolatedGit } from './cli-test-utils'

const {
  MAINTENANCE, GRANT_CAP, MAX_AGE_MS, hash, measurementFingerprint, extractMetrics,
  evaluateGrowth, loadPolicy, loadReference, validateMeasurement, validateLegacyAggregateBridge, LEGACY_BRIDGE_KIND, POLICY_PATH, assertPolicyBoundary,
} = require('../../scripts/lib/bundleGrowthPolicy')
const now = Date.parse('2026-12-22T11:00:00Z')
const h = (n: string) => n.repeat(64)
const sha = (n: string) => n.repeat(40)
const variant = 'assistant-off'
const budget = { total: { maxRawKB: 2, maxGzipKB: 1 }, all: { maxRawKB: 3, maxFiles: 2 },
  eager: { maxRequests: 10 }, chunks: { entry: { maxBrotliBytes: 123 } }, deferredChunks: ['locale-en'] }
const config = measurementFingerprint(budget)
const makeReport = (id = 'a', on = false, change = 0) => {
  const total = { raw: 1000000 + change, gzip: 300000 + change, brotli: 200000 }
  const deferred = { raw: 100000, gzip: 30000, brotli: 20000 }
  const all = { raw: total.raw + deferred.raw, gzip: total.gzip + deferred.gzip, brotli: total.brotli + deferred.brotli, files: 2 }
  return {
    sha: sha(id), build_run_id: id.repeat(32), dirty: false, generated_at: '2026-12-22T10:00:00.000Z',
    schema_version: 1, verdict: 'pass', measurement_status: 'complete', errors: [], breaches: [],
    config: { fingerprint: h('c') }, toolchain: { fingerprint: h('d') },
    measurements: { total, all, deferred, files: { 'entry-a.js': total, 'locale-en-a.js': deferred },
      eager: { status: 'complete', route_variants: { 'assistant.html': { chunk: 'AssistantScreen', emitted: on, documents: [{ rendered: on, initial_script: on }] } } } }
  }
}
function fixture() {
  const reference = makeReport()
  const anchor = {
    epoch: '2026-12-22', source_sha: reference.sha, variant, run_id: reference.build_run_id, generated_at: reference.generated_at,
    kind: 'verified-production', reviewed_by: 'reviewer', report_sha256: h('1'), manifest_sha256: h('2'),
    config_sha256: reference.config.fingerprint, report_toolchain: reference.toolchain.fingerprint,
    measurement_fingerprint: config, compiled_env_fingerprint: h('3'), context_toolchain: h('4'),
    expo_config_fingerprint: h('5'), source_marker_sha256: h('6'), live_marker_sha256: h('7'), published_report_sha256:h('8'), published_context_sha256:h('9'), published_run_id:'b'.repeat(32),
  }
  const identity = { measurement_fingerprint: config, report_toolchain: h('d'), context_toolchain: h('4'), compiled_env_fingerprint: h('3'), expo_config_fingerprint: h('5') }
  const policy = { schema_version: 1, epoch: '2026-12-22', maintenance: MAINTENANCE, grant_cap: GRANT_CAP,
    anchors: { [variant]: anchor } as Record<string, any>, grants: [] as any[] }
  const current = extractMetrics(reference.measurements)
  return { policy, reference, anchor, current, identity, variant, isAncestor: (value: string) => /^[ab]{40}$/.test(value), now }
}
describe('bounded cumulative bundle growth (#5279)', () => {
  it('keeps the enrolled baseline, expiry and ordinary grants while adding the exact approved separate migration delta', () => {
    const f=fixture(), ordinary=evaluateGrowth(f)
    const newBudget={...budget,eager:{...budget.eager,maxRequests:12}}
    const current={...f.current,'all.files':ordinary.metrics['all.files'].limit+2}
    const oldMetrics=ordinary.metrics
    const migration={oldBudget:budget,newBudget,sha256:h('a'),delta:{'assistant-off':{'total.raw':0,'total.gzip':0,'all.raw':0,'all.gzip':0,'all.files':2}},reports:{'assistant-off':{growth:{metrics:oldMetrics}}}}
    const args={...f,current,identity:{...f.identity,measurement_fingerprint:measurementFingerprint(newBudget)},budgetMigration:migration}
    const next=evaluateGrowth(args)
    expect(next.pass).toBe(true)
    expect(next.migration_sha256).toBe(h('a'))
    expect(next.expiry_days).toBe(ordinary.expiry_days)
    expect(next.metrics['all.files']).toMatchObject({baseline:oldMetrics['all.files'].baseline,reserve:oldMetrics['all.files'].reserve,granted:oldMetrics['all.files'].granted,migration:2,limit:current['all.files']})
    expect(evaluateGrowth({...args,current:{...current,'all.files':current['all.files']+1}}).pass).toBe(false)
    expect(()=>evaluateGrowth({...args,budgetMigration:null})).toThrow('reference provenance mismatch')
    expect(()=>evaluateGrowth({...args,identity:f.identity})).toThrow('migration candidate measurement fingerprint mismatch')
    const forged={...migration,reports:{'assistant-off':{growth:{metrics:{...oldMetrics,'all.files':{...oldMetrics['all.files'],limit:oldMetrics['all.files'].limit+1}}}}}}
    expect(()=>evaluateGrowth({...args,budgetMigration:forged})).toThrow('migration previous envelope mismatch')
  })
  it('retains the authenticated standing absolute cap without resetting it on successive releases', () => {
    const f=fixture()
    const absolute=Object.fromEntries(Object.entries(f.current).map(([key,value])=>[key,(value as number)+MAINTENANCE[key]+1]))
    f.policy.anchors[variant]={...f.anchor,previous_envelope:absolute,standing_receipt_sha256:h('a')}
    expect(()=>evaluateGrowth(f)).toThrow('unverified carried standing envelope')
    const trusted={...f,standingProof:()=>true}
    const result=evaluateGrowth(trusted)
    expect(result.metrics['all.raw'].limit).toBe(absolute['all.raw'])
    expect(evaluateGrowth({...trusted,current:{...f.current,'all.raw':absolute['all.raw']}}).pass).toBe(true)
    expect(evaluateGrowth({...trusted,current:{...f.current,'all.raw':absolute['all.raw']+1}}).pass).toBe(false)
    expect(evaluateGrowth({...trusted,current:{...f.current,'all.raw':f.current['all.raw']-1}}).metrics['all.raw'].limit).toBe(absolute['all.raw'])
    const zero=Object.fromEntries(Object.keys(MAINTENANCE).map(key=>[key,0]))
    const carry={oldBudget:budget,newBudget:budget,sha256:h('b'),oldFingerprint:h('c'),newFingerprint:h('c'),delta:{[variant]:zero},reports:{[variant]:{growth:{metrics:result.metrics}}}}
    expect(evaluateGrowth({...trusted,budgetMigration:carry}).pass).toBe(true)
    expect(()=>evaluateGrowth({...trusted,budgetMigration:{...carry,delta:{[variant]:{...zero,'all.raw':1}}}})).toThrow('new migration would modify fixed standing envelope')
    expect(()=>evaluateGrowth({...trusted,budgetMigration:{...carry,newFingerprint:h('d')}})).toThrow('new migration would modify fixed standing envelope')
  })
  it('uses exact independent cumulative envelopes, not legacy ceilings', () => {
    const f = fixture()
    expect(evaluateGrowth(f).pass).toBe(true)
    const actual = { ...f.current, 'total.gzip': f.current['total.gzip'] + 742, 'all.gzip': f.current['all.gzip'] + 742,
      'total.raw': f.current['total.raw'] + 100000, 'all.raw': f.current['all.raw'] + 100000, 'all.files': 6 }
    const accepted = evaluateGrowth({ ...f, current: actual })
    expect(accepted.pass).toBe(true)
    expect(accepted.metrics['all.files'].warning).toBe('90%')
    expect(evaluateGrowth({ ...f, current: { ...actual, 'all.files': 7 } }).pass).toBe(false)
    expect(evaluateGrowth({ ...f, current: { ...actual, 'all.raw': f.current['all.raw'] + 131073 } }).pass).toBe(false)
    expect(evaluateGrowth({ ...f, current: { ...actual, 'total.gzip': f.current['total.gzip'] + 32769 } }).pass).toBe(false)
    // Moving payload to deferred cannot hide aggregate growth.
    expect(evaluateGrowth({ ...f, current: { ...f.current, 'all.gzip': f.current['all.gzip'] + 32769 } }).pass).toBe(false)
    // Small sequential changes cannot replenish the epoch allowance.
    for (const n of [10000, 20000, 30000]) expect(evaluateGrowth({ ...f, current: { ...f.current, 'total.gzip': f.current['total.gzip'] + n } }).pass).toBe(true)
    expect(evaluateGrowth({ ...f, current: { ...f.current, 'total.gzip': f.current['total.gzip'] + 40000 } }).pass).toBe(false)
  })
  it('allows only a truthful initial assistant-on legacy aggregate-only bridge', () => {
    const f=fixture(), reference=makeReport('a',true)
    const {roundedByteLimit}=require('../../scripts/lib/bundleBudgetReport')
    const breach={label:'TOTAL (gzip)',actual:reference.measurements.total.gzip,limit:roundedByteLimit(1),unit:'bytes'}
    const failed={...reference,build_run_id:'b'.repeat(32),verdict:'fail',breaches:[breach]}
    expect(validateLegacyAggregateBridge(failed,'assistant-on',budget)).toEqual([breach])
    const anchor={...f.anchor,variant:'assistant-on',kind:LEGACY_BRIDGE_KIND,run_id:failed.build_run_id,
      compiled_env_fingerprint:h('8'),reference_original_exit_code:1,bridge_reason:'reviewed initial migration',legacy_aggregate_breaches:[breach]}
    const policy={...f.policy,anchors:{...f.policy.anchors,'assistant-on':anchor}}
    const args={...f,policy,variant:'assistant-on',reference:failed,current:extractMetrics(failed.measurements),
      identity:{...f.identity,compiled_env_fingerprint:h('8')}}
    expect(evaluateGrowth(args).pass).toBe(true)
    for (const label of ['EAGER (requests, assistant.html)','entry (brotli bytes)','AssistantScreen (gzip)','FORBIDDEN payload','TOTAL (brotli)','ALL (gzip)']) {
      expect(()=>validateLegacyAggregateBridge({...failed,breaches:[breach,{...breach,label}]},'assistant-on')).toThrow('hard budget breach')
    }
    for (const malformed of [
      {...failed,verdict:'pass'}, {...failed,breaches:[]}, {...failed,errors:['missing']}, {...failed,measurement_status:'incomplete'},
      {...failed,dirty:true}, {...failed,growth:{pass:false}}, {...failed,breaches:[breach,breach]},
      {...failed,breaches:[{...breach,actual:1}]}, {...failed,breaches:[{...breach,unit:'count'}]},
    ]) expect(()=>validateLegacyAggregateBridge(malformed,'assistant-on')).toThrow()
    expect(()=>validateLegacyAggregateBridge(failed,'assistant-off')).toThrow()
    expect(()=>validateLegacyAggregateBridge(failed,'assistant-on',{...budget,growthPolicy:POLICY_PATH})).toThrow('old aggregate policy')
    expect(()=>validateLegacyAggregateBridge(failed,'assistant-on',{...budget,growthPolicy:null})).toThrow('old aggregate policy')
    expect(()=>validateLegacyAggregateBridge(failed,'assistant-on',{...budget,total:{maxGzipKB:2}})).toThrow('historical configuration')
    expect(()=>evaluateGrowth({...args,policy:{...policy,anchors:{...policy.anchors,'assistant-on':{...anchor,legacy_aggregate_breaches:[]}}}})).toThrow('bridge receipt')
    expect(()=>evaluateGrowth({...args,policy:{...policy,anchors:{...policy.anchors,'assistant-on':{...anchor,source_sha:sha('b')}}}})).toThrow('same enrolled off')
    expect(()=>evaluateGrowth({...f,policy:{...f.policy,anchors:{'assistant-off':{...f.anchor,kind:LEGACY_BRIDGE_KIND}}}})).toThrow('provenance')
  })
  it('uses the declared source policy for identity while enforcing the active assistant variant rows', () => {
    const root=path.resolve(__dirname,'../..')
    // This is the enrolled anchor's own identity test, not a candidate
    // migration test. Once a reviewed release migration changes the declared
    // candidate budget, reading the working-tree config here would compare
    // two different eras and correctly fail provenance. Read the actual
    // anchor's immutable declared policy, not its resolved variant rows.
    const policy={...loadPolicy(root),context_transitions:[],grants:[]}, variant='assistant-on', anchor=policy.anchors[variant]
    const recorded=runIsolatedGit(['show',`${anchor.source_sha}:config/bundle-budget.json`],root)
    expect(recorded.status).toBe(0)
    const declared=JSON.parse(recorded.stdout)
    expect(measurementFingerprint(declared)).toBe(anchor.measurement_fingerprint)
    const {resolveEagerRoutePolicy}=require('../../scripts/lib/eagerRouteVariants')
    const selected=resolveEagerRoutePolicy(declared.eager,()=>true)
    const effective={...declared,eager:selected.policy}
    const route='(tabs)/assistant.html'
    expect(selected.active).toHaveLength(1)
    expect(effective.eager.maxRequestsByRoute[route]).toBe(declared.eager.routeVariants[route].maxRequests)
    expect(effective.eager.maxBrotliKBByRoute[route]).toBe(declared.eager.routeVariants[route].maxBrotliKB)
    expect(declared.eager.maxRequestsByRoute[route]).not.toBe(effective.eager.maxRequestsByRoute[route])
    expect(measurementFingerprint(effective)).not.toBe(measurementFingerprint(declared))
    // The identity under test is the anchor's own: reviewed context transitions (#5300) have their own suite.
    // This anchor-local identity exercise intentionally excludes later grants
    // and transitions: their real ancestry/proof is covered by grant tests.
    const reference=loadReference(root,anchor,variant)
    const identity={...anchor,measurement_fingerprint:measurementFingerprint(declared)}
    // The test isolates declared-vs-resolved measurement identity. Carried
    // anchors now have a separate authenticated proof dependency, exercised by
    // the production migration/renewal suites and canonical release gate.
    // Inject only the exact anchor/reference/variant in this unit exercise.
    const standingProof=jest.fn((candidate:unknown,report:unknown,selectedVariant:string)=>
      candidate===anchor&&report===reference&&selectedVariant===variant)
    const args={policy,reference,variant,current:extractMetrics(reference.measurements),identity,standingProof,
      isAncestor:(source:string)=>source===anchor.source_sha,now:Date.parse(anchor.generated_at)+1000}
    if(anchor.standing_receipt_sha256)
      expect(()=>evaluateGrowth({...args,standingProof:()=>false})).toThrow('unverified carried standing envelope')
    expect(evaluateGrowth(args).pass).toBe(true)
    if(anchor.standing_receipt_sha256) expect(standingProof).toHaveBeenCalledWith(anchor,reference,variant)
    // The failed canonical 253ad64 run passed the resolved rows to provenance.
    // Rejecting that altered fingerprint is correct; choose the original config.
    expect(()=>evaluateGrowth({...args,identity:{...identity,measurement_fingerprint:measurementFingerprint(effective)}}))
      .toThrow('reference provenance mismatch')
  })
  it('passes the declared rows to the real guard provenance boundary, not the resolved on rows', () => {
    const dir=makeTempDir('bundle-growth-variant-wiring-')
    try {
      const root=path.resolve(__dirname,'../..')
      const js=path.join(dir,'js'), html=path.join(dir,'html'), file=path.join(dir,'budget.json')
      const preload=path.join(dir,'observe.cjs'), observed=path.join(dir,'observed.json')
      fs.mkdirSync(js);fs.mkdirSync(html)
      fs.writeFileSync(path.join(js,'entry-abcdef.js'),'globalThis.boot=true;')
      fs.writeFileSync(path.join(js,'AssistantScreen-abcdef.js'),'globalThis.screen=true;')
      fs.writeFileSync(path.join(html,'assistant.html'),'<div data-testid="assistant-screen"></div><script src="/_expo/static/js/web/entry-abcdef.js"></script><script src="/_expo/static/js/web/AssistantScreen-abcdef.js"></script>')
      const route='(tabs)/assistant.html'
      const declared={
        growthPolicy:POLICY_PATH,tolerancePct:0,chunks:{},
        eager:{htmlRoutes:true,chunks:['entry'],maxRequests:2,maxBrotliKB:10,maxRequestsByRoute:{[route]:1},
          maxBrotliKBByRoute:{[route]:1},routeVariants:{[route]:{whenEntry:'components/screens/assistant/AssistantScreen.tsx',
            whenHtml:'data-testid="assistant-screen"',maxRequests:2,maxBrotliKB:2,maxExtraFiles:0}}}
      }
      fs.writeFileSync(file,JSON.stringify(declared))
      // Observe the actual subprocess boundary. A deliberately failing sentinel
      // ensures the fixture cannot be mistaken for canonical release approval.
      fs.writeFileSync(preload,`
        const fs=require('node:fs');
        const growth=require(${JSON.stringify(path.join(root,'scripts/lib/bundleGrowthPolicy.js'))});
        growth.evaluateCanonicalGrowth=({budget,variant,current})=>{
          fs.writeFileSync(${JSON.stringify(observed)},JSON.stringify({budget,variant,current}));
          throw new Error('Bundle growth policy: fixture provenance observation only');
        };
      `)
      const result=runNodeCli(['scripts/guard-bundle-budget.js','--fail','--json'],{
        BUNDLE_BUDGET_CONFIG:file,BUNDLE_BUDGET_JS_DIR:js,BUNDLE_BUDGET_HTML_DIR:html,NODE_OPTIONS:`--require=${preload}`
      })
      expect(result.status).toBe(1)
      const output=JSON.parse(result.stdout)
      expect(output.breaches).toHaveLength(1)
      expect(output.breaches[0].label).toContain('fixture provenance observation only')
      expect(output.eagerRouteVariantChoices).toEqual([expect.objectContaining({choice:'with-screen',maxRequests:2,maxBrotliKB:2})])
      const captured=JSON.parse(fs.readFileSync(observed,'utf8'))
      expect(captured.variant).toBe('assistant-on')
      expect(captured.current['all.files']).toBe(2)
      expect(captured.budget).toEqual(declared)
      expect(captured.budget.eager.maxRequestsByRoute[route]).toBe(1)
    } finally {removeDir(dir)}
  })
  it('keeps hard measurement identity while ignoring only old aggregate ceilings', () => {
    expect(measurementFingerprint({ ...budget, total: { maxRawKB: 4, maxGzipKB: 7 }, all: { maxRawKB: 8, maxFiles: 9 }, description: 'new', growthPolicy: POLICY_PATH })).toBe(config)
    for (const changed of [{ ...budget, eager: { maxRequests: 11 } }, { ...budget, chunks: { entry: { maxBrotliBytes: 124 } } }, { ...budget, deferredChunks: [] }]) {
      expect(measurementFingerprint(changed)).not.toBe(config)
    }
  })
  it('fails closed on missing, stale, future, malformed or wrong variant/reference/current inputs', () => {
    const f = fixture()
    expect(() => evaluateGrowth({ ...f, reference: null })).toThrow()
    expect(() => evaluateGrowth({ ...f, variant: 'assistant-on' })).toThrow('missing enrolled')
    expect(() => evaluateGrowth({ ...f, now: now + MAX_AGE_MS })).toThrow('expired')
    expect(() => evaluateGrowth({ ...f, now: now - 2*60*60*1000 })).toThrow('future-dated')
    expect(() => evaluateGrowth({ ...f, reference: { ...f.reference, dirty: true } })).toThrow()
    expect(() => evaluateGrowth({ ...f, reference: { ...f.reference, verdict: 'fail' } })).toThrow()
    expect(() => evaluateGrowth({ ...f, isAncestor: () => false })).toThrow('ancestry')
    for (const key of Object.keys(f.identity)) expect(() => evaluateGrowth({ ...f, identity: { ...f.identity, [key]: h('9') } })).toThrow()
    for (const metric of Object.keys(f.current)) for (const value of [-1, 0.1, Number.MAX_SAFE_INTEGER+1]) {
      expect(() => evaluateGrowth({ ...f, current: { ...f.current, [metric]: value } })).toThrow('candidate metrics')
    }
    const broken = makeReport()
    broken.measurements.all.files++
    expect(() => validateMeasurement(broken)).toThrow('file count')
    expect(() => evaluateGrowth({ ...f, policy: { ...f.policy, maintenance: { ...MAINTENANCE, 'all.files': 500 } } })).toThrow('reserve change')
  })
  it('requires independently measured feature evidence, exact allocation and finite cumulative cap', () => {
    const f = fixture(), before = makeReport(), after = makeReport('b', false, 5000)
    const runtime = { passed: true, variant, profile:'chromium-mobile cold', before_sha:before.sha, after_sha:after.sha, hard_checks: [{label:'route eager bytes',actual:100,limit:123}], routes: ['/books'], scenario: 'cold route and generate cover',
      before: { initial_bytes: 100, interaction_bytes: 200, asset_bytes: 50, requests: 2 },
      after: { initial_bytes: 100, interaction_bytes: 300, asset_bytes: 50, requests: 3 } }
    const grant = { task: 5279, owner: 'owner', reviewed_by: 'reviewer', reviewed_at:'2026-12-22T10:30:00Z', reason: 'tested feature', variant,
      source_sha: after.sha, measurement_fingerprint: config, context_toolchain: h('4'), compiled_env_fingerprint: h('3'),
      before_manifest_sha256: h('1'), after_manifest_sha256: h('2'), before_report_sha256: h('a'), after_report_sha256: h('b'),
      runtime_evidence_sha256: h('c'), runtime, before: extractMetrics(before.measurements), after: extractMetrics(after.measurements),
      allocation: { 'total.raw': 5000, 'total.gzip': 5000, 'all.raw': 5000, 'all.gzip': 5000, 'all.files': 0 } }
    const proof = { before, after, runtime, beforeMeasurement:config, afterMeasurement:config, beforeDigest: h('a'), afterDigest: h('b'), runtimeDigest: h('c') }
    const policy = { ...f.policy, grants: [grant] }
    const actual = { ...f.current, 'total.gzip': f.current['total.gzip'] + 35000 }
    expect(() => evaluateGrowth({ ...f, policy, current: actual })).toThrow('evidence mismatch')
    expect(evaluateGrowth({ ...f, policy, current: actual, grantProof: () => proof }).pass).toBe(true)
    expect(() => evaluateGrowth({ ...f, policy: { ...policy, grants: [grant, grant] }, grantProof: () => proof })).toThrow('duplicate grant')
    expect(() => evaluateGrowth({ ...f, policy: { ...policy, grants: [{ ...grant, allocation: { ...grant.allocation, 'total.gzip': 5001 } }] }, grantProof: () => proof })).toThrow('measured')
    expect(() => evaluateGrowth({ ...f, policy: { ...policy, grants: Array.from({length: 14}, (_, task) => ({...grant,task: task+1})) }, grantProof: () => proof })).toThrow('epoch grant cap')
    expect(() => evaluateGrowth({ ...f, policy, grantProof: () => ({ ...proof, runtimeDigest: h('8') }) })).toThrow('evidence mismatch')
  })
  it('requires portable report digest, not a local private manifest path', () => {
    const dir = makeTempDir('bundle-growth-receipt-')
    try {
      const file = path.join(dir,'config/bundle-growth/assistant-off.json')
      fs.mkdirSync(path.dirname(file),{recursive:true})
      fs.writeFileSync(file, '{}')
      expect(() => loadReference(dir, { report_sha256: h('1') }, variant)).toThrow('digest mismatch')
      expect(() => loadReference(dir, { report_sha256: hash('{}') }, variant)).toThrow('unsupported schema')
    } finally { removeDir(dir) }
  })
  it('fails closed even when a canonical build removes both policy files or selects an alternate config', () => {
    const standardPath = '/repo/config/bundle-budget.json'
    const canonical = { standardPath, budgetPath:standardPath, runId:'a'.repeat(32),
      canonicalLayout:true, contextPresent:true, policyPresent:false, localHardCheck:false, budget:{} }
    expect(()=>assertPolicyBoundary(canonical)).toThrow('reference is missing')
    expect(()=>assertPolicyBoundary({...canonical,budget:{growthPolicy:POLICY_PATH},budgetPath:'/tmp/fixture.json'})).toThrow('alternate budget')
    expect(()=>assertPolicyBoundary({...canonical,budget:{growthPolicy:POLICY_PATH},localHardCheck:true})).toThrow('local hard-only')
    expect(()=>assertPolicyBoundary({...canonical,runId:undefined,budget:{growthPolicy:POLICY_PATH},localHardCheck:true})).toThrow('local hard-only')
    expect(()=>assertPolicyBoundary({...canonical,budgetPath:'/tmp/fixture.json',canonicalLayout:false,contextPresent:false})).not.toThrow()
  })
  it('enrollment CLI rejects unknown/missing evidence flags and never adopts an artifact as a side effect', () => {
    const cli='scripts/prepare-bundle-growth-reference.js'
    const common=['--archive','/private/fixture','--variant','assistant-off','--reviewer','reviewer']
    expect(runNodeCli([cli,...common]).status).toBe(2)
    expect(runNodeCli([cli,...common,'--unknown']).status).toBe(2)
    expect(runNodeCli([cli,...common,'--legacy-aggregate-bridge']).status).toBe(2)
    const absent=runNodeCli([cli,...common,'--published-marker','missing','--published-report','missing','--published-context','missing'])
    expect(absent.status).toBe(1)
    expect(absent.stdout).toBe('')
    expect(absent.stderr).not.toContain('/private/fixture')
  })
  it('cannot auto-update a growth-controlled config or treat missing canonical evidence as success', () => {
    const dir = makeTempDir('bundle-growth-guard-')
    try {
      const js = path.join(dir,'js'), html = path.join(dir,'html'), file = path.join(dir,'budget.json')
      fs.mkdirSync(js); fs.mkdirSync(html)
      fs.writeFileSync(path.join(js,'entry-abcd.js'),'console.log(1)')
      fs.writeFileSync(path.join(html,'index.html'),'<script src="/_expo/static/js/web/entry-abcd.js"></script>')
      const body = JSON.stringify({ growthPolicy: POLICY_PATH, tolerancePct:0, chunks:{}, eager:{chunks:['entry'],htmlRoutes:true,maxRequests:1,maxRequestsByRoute:{'index.html':1}} })
      fs.writeFileSync(file,body)
      const env = { BUNDLE_BUDGET_CONFIG:file, BUNDLE_BUDGET_JS_DIR:js, BUNDLE_BUDGET_HTML_DIR: html }
      const update = runNodeCli(['scripts/guard-bundle-budget.js','--update'], env)
      expect(update.status).not.toBe(0)
      expect(update.stderr).toContain('Cannot update reviewed bundle growth policy')
      expect(fs.readFileSync(file,'utf8')).toBe(body)
      const run = runNodeCli(['scripts/guard-bundle-budget.js','--fail','--json'],env)
      expect(run.status).toBe(1)
      expect(JSON.parse(run.stdout).growth.status).toBe('unavailable')
      expect(JSON.parse(run.stdout).breaches.some((row:any)=>row.label.includes('GROWTH reference unavailable'))).toBe(true)
    } finally { removeDir(dir) }
  })
})
