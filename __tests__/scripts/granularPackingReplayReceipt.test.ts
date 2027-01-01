/** @jest-environment node */
const fs = require('node:fs')
const path = require('node:path')
const childProcess = require('node:child_process')
const crypto = require('node:crypto')
const packing = require('../../scripts/lib/granularPackingReference')
require('../../scripts/lib/granularNumericIdEvidence')
const releasePolicy = require('../../scripts/lib/granularNumericReleasePolicy')
const lineage = require('../../scripts/lib/granularNumericLineage')
const evidence = require('../../scripts/lib/productionBundleEvidence')
const toolchain = require('../../scripts/lib/metroCacheInputs')
const planner = require('../../scripts/lib/granularChunkMerge')

describe('reviewed dry stable packing replay receipt', () => {
  const root = '/fixture/canon/worktrees/deploy-prod'
  const canonical = '/fixture/canon/project'
  const sha = 'a'.repeat(40), currentSha = 'b'.repeat(40)
  const run = 'c'.repeat(32), currentRun = 'd'.repeat(32)
  const archive = sha + '-20261222T123456789Z-3'
  const dir = path.join(canonical, '.codex-temp/deploy/bundle-artifacts', archive)
  const descriptor = path.join(root, 'config/granular-packing-reference.json')
  const manifestPath = path.join(dir, 'manifest.json')
  const contextPath = path.join(root, evidence.CONTEXT_FILE)
  const reportPath = path.join(dir, 'budget-report.json')
  const graphPath = path.join(dir, 'granular-packing-reference.json')
  const hash = (bytes: Buffer) => crypto.createHash('sha256').update(bytes).digest('hex')
  const bytes = (value: unknown) => Buffer.from(JSON.stringify(value) + '\n')
  const saved = { dry: process.env.BUNDLE_PACKING_REPLAY_DRY, numeric: process.env.BUNDLE_NUMERIC_ID_REPLAY_DRY, run: process.env.BUNDLE_BUDGET_RUN_ID }
  let files: Map<string, Buffer>
  let committed: Buffer
  let before: any, current: any, report: any
  let manifest: any, receipt: any
  const reseal = () => {
    files.set(manifestPath, bytes(manifest))
    receipt.variants['assistant-off'].manifest_sha256 = hash(files.get(manifestPath)!)
    files.set(descriptor, bytes(receipt))
    committed = files.get(descriptor)!
  }
  beforeEach(() => {
    process.env.BUNDLE_PACKING_REPLAY_DRY = '1'
    delete process.env.BUNDLE_NUMERIC_ID_REPLAY_DRY
    process.env.BUNDLE_BUDGET_RUN_ID = currentRun
    files = new Map()
    const flags = { NODE_ENV: 'production', METRAVEL_WEB_OUTPUT: 'server', EXPO_WEB_BUILD_MINIFY: 'true', EXPO_PUBLIC_AI_ASSISTANT: '<unset>' }
    // Real context validation has its own fixtures. Here the boundary consumes
    // an already shaped context; all archive bytes and their digests are real.
    before = { contract: evidence.CONTRACT, source_sha: sha, run_id: run, source_dirty: false,
      layout: { canonical: true }, node: process.version, flags,
      browser_input_fingerprint: '1'.repeat(64), compiled_env_fingerprint: '2'.repeat(64),
      prod_env_fingerprint: '3'.repeat(64), compiler_env_contract: 'test',
      budget_fingerprint: '4'.repeat(64), toolchain_fingerprint: '5'.repeat(64), expo_public_config_fingerprint: '6'.repeat(64) }
    current = { ...before, source_sha: currentSha, run_id: currentRun,
      layout: { canonical: true, project_root: root, canonical_root: canonical, dependency_root: path.join(canonical,'node_modules'),
        expected_project_root: root, expected_dependency_root: path.join(canonical,'node_modules') } }
    jest.spyOn(evidence, 'shapeContext').mockImplementation((value: unknown) => value)
    jest.spyOn(evidence, 'browserInputFingerprint').mockReturnValue(before.browser_input_fingerprint)
    jest.spyOn(toolchain, 'getToolchainRevision').mockReturnValue(before.toolchain_fingerprint)
    const mod = { path: root + '/index.js', dependencies: new Map(), output: [{ type: 'js/module', data: { code: 'factory' } }] }
    const group = { ownerEntries: 1n, modules: new Set([mod]) }
    const graph = packing.capturePackingGraph({ entryPoints: [{ module: mod, kind: 'initial' }],
      rawAtoms: [group], chunks: [group], dependentEntriesByModule: new Map([[mod, 1n]]),
      requiredChunksByEntryPath: new Map([[mod.path, [group]]]) }, { projectRoot: root, dependencyRoot: current.layout.dependency_root },
      [{ type: 'js', filename: 'entry.js', source: 'factory', metadata: { modulePaths: [mod.path], entryChunks: { [mod.path]: [] } } }])
    const graphBytes = bytes({ ...packing.contextIdentity(before), graph })
    files.set(graphPath, graphBytes)
    const marker = bytes({ sha, dirty: false })
    const script = Buffer.from('script')
    files.set(path.join(dir, 'client/.build-source.json'), marker)
    files.set(path.join(dir, 'client/_expo/static/js/web/entry.js'), script)
    report = { sha, build_run_id: run, dirty: false, measurement_status: 'complete', verdict: 'pass',
      errors: [], breaches: [], growth: { pass: true, variant: 'assistant-off' }, config: { fingerprint: before.budget_fingerprint },
      measurements: { files: { 'entry.js': { raw: script.length } },
        eager: { route_variants: { 'assistant.html': { emitted: false, documents: [{ rendered: false, initial_script: false }] } } } } }
    files.set(reportPath, bytes(report))
    manifest = { reference_eligible: true, original_exit_code: 0, reasons: [], source_sha: sha, context: before,
      report_sha256: hash(files.get(reportPath)!), granular_packing_reference: { file: 'granular-packing-reference.json', bytes: graphBytes.length, sha256: hash(graphBytes) },
      files: { '.build-source.json': { raw: marker.length, sha256: hash(marker) },
        '_expo/static/js/web/entry.js': { raw: script.length, sha256: hash(script) } } }
    receipt = { schema: 'reviewed-dry-granular-packing-reference-v1', task: 5344, variants: { 'assistant-off': {
      source_sha: sha, build_run_id: run, manifest_sha256: '', report_sha256: manifest.report_sha256,
      graph_sha256: hash(graphBytes), graph_bytes: graphBytes.length, archive }, 'assistant-on': {} } }
    files.set(contextPath, bytes(current))
    reseal()
    jest.spyOn(fs, 'realpathSync').mockImplementation((file: string) => file === path.join(root,'node_modules') ? path.join(canonical,'node_modules') : file)
    jest.spyOn(fs, 'lstatSync').mockImplementation((file: string) => {
      if (!files.has(file)) throw Object.assign(new Error('fixture absent'), { code: 'ENOENT' })
      return { isFile: () => true, size: files.get(file)!.length }
    })
    jest.spyOn(fs, 'readFileSync').mockImplementation((file: string) => {
      if (!files.has(file)) throw new Error('fixture absent')
      return files.get(file)
    })
    jest.spyOn(childProcess, 'execFileSync').mockImplementation((_git: string, args: string[]) => {
      if (args[0] === 'rev-parse') return Buffer.from((args[1] === '--git-common-dir' ? path.join(canonical,'.git') : currentSha) + '\n')
      if (args[0] === 'status') return Buffer.alloc(0)
      if (args[0] === 'show') return committed
      if (args[0] === 'merge-base' || args[0] === 'ls-tree' || args[0] === 'log') return Buffer.alloc(0)
      throw new Error('unexpected fixture command')
    })
  })
  afterEach(() => {
    jest.restoreAllMocks()
    if (saved.dry === undefined) delete process.env.BUNDLE_PACKING_REPLAY_DRY
    else process.env.BUNDLE_PACKING_REPLAY_DRY = saved.dry
    if (saved.numeric === undefined) delete process.env.BUNDLE_NUMERIC_ID_REPLAY_DRY
    else process.env.BUNDLE_NUMERIC_ID_REPLAY_DRY = saved.numeric
    if (saved.run === undefined) delete process.env.BUNDLE_BUDGET_RUN_ID
    else process.env.BUNDLE_BUDGET_RUN_ID = saved.run
  })
  // Require before installing fs spies: Jest's module loader itself uses fs.
  const { loadStablePackingReplay, loadStableNumericReplay, preflightStableNumericReplay } = require('../../scripts/lib/granularPackingReplayReceipt')
  function numericReceipt() {
    delete process.env.BUNDLE_PACKING_REPLAY_DRY
    process.env.BUNDLE_NUMERIC_ID_REPLAY_DRY = '1'
    const numericDescriptor = path.join(root,'config/granular-numeric-reference.json')
    const numericPath = path.join(dir,'granular-numeric-id-evidence.json')
    const graph = JSON.parse(files.get(graphPath)!.toString()).graph
    const ledger = { schema:'granular-numeric-id-evidence-v1', ...packing.contextIdentity(before),
      graphSha256:receipt.variants['assistant-off'].graph_sha256,
      rows:graph.modules.map((row: { id:string },id:number) => ({ identity:row.id,id })),
      emittedFactoryCount:1,uniqueFactoryCount:1 }
    files.set(numericPath,bytes(ledger))
    manifest.granular_numeric_id_evidence = { file:'granular-numeric-id-evidence.json',
      bytes:files.get(numericPath)!.length,sha256:hash(files.get(numericPath)!) }
    files.set(manifestPath,bytes(manifest))
    const row = { ...receipt.variants['assistant-off'], manifest_sha256:hash(files.get(manifestPath)!),
      numeric_id_sha256:manifest.granular_numeric_id_evidence.sha256, numeric_id_bytes:manifest.granular_numeric_id_evidence.bytes }
    const pair = { schema:'reviewed-dry-granular-numeric-reference-v1',task:5353,variants:{
      'assistant-off':row,
      'assistant-on':{ ...row, build_run_id:'e'.repeat(32),archive:archive.replace(/-3$/,'-4') },
    } }
    files.set(numericDescriptor,bytes(pair))
    committed=files.get(numericDescriptor)!
    return { numericPath, numericDescriptor, ledger, pair }
  }
  it('numeric replay requires its own paired immutable receipt and exact numeric bytes', () => {
    const { numericPath,ledger }=numericReceipt()
    expect(loadStableNumericReplay(root)?.rows).toEqual(ledger.rows)
    expect(loadStablePackingReplay(root)).toBeUndefined()
    files.set(numericPath,Buffer.concat([files.get(numericPath)!,Buffer.from(' ')]))
    expect(loadStableNumericReplay(root)).toBeUndefined()
  })
  it('does not use a previous-toolchain ledger or an incomplete other-variant pairing', () => {
    const { numericDescriptor,pair }=numericReceipt()
    files.set(contextPath,bytes({ ...current,toolchain_fingerprint:'f'.repeat(64) }))
    ;(toolchain.getToolchainRevision as jest.Mock).mockReturnValue('f'.repeat(64))
    expect(loadStableNumericReplay(root)).toBeUndefined()
    files.set(contextPath,bytes(current))
    ;(toolchain.getToolchainRevision as jest.Mock).mockReturnValue(before.toolchain_fingerprint)
    pair.variants['assistant-on'].build_run_id=pair.variants['assistant-off'].build_run_id
    files.set(numericDescriptor,bytes(pair));committed=files.get(numericDescriptor)!
    expect(loadStableNumericReplay(root)).toBeUndefined()
  })
  it('uses the required selected numeric-lineage graph without either dry flag', () => {
    const { numericDescriptor,pair,ledger }=numericReceipt()
    delete process.env.BUNDLE_NUMERIC_ID_REPLAY_DRY
    const receipt = { ...pair, schema:lineage.SCHEMA }
    files.set(numericDescriptor,bytes(receipt));committed=files.get(numericDescriptor)!
    const graph = JSON.parse(files.get(graphPath)!.toString()).graph
    const packingReference = { roots: { projectRoot:root,dependencyRoot:current.layout.dependency_root },
      graph,referenceSource:sha,graphSha256:pair.variants['assistant-off'].graph_sha256 }
    jest.spyOn(releasePolicy,'resolveNumericReplayMode').mockReturnValue({mode:'stable'})
    const verify = jest.spyOn(lineage,'verifyNumericLineage').mockReturnValue({
      roots:packingReference.roots,rows:ledger.rows,referenceSource:sha,packingReference,
    })
    expect(loadStablePackingReplay(root)).toEqual(packingReference)
    expect(verify).toHaveBeenCalledWith({root,canonicalRoot:canonical,current,receipt,roots:packingReference.roots})
    const checkPlanner=jest.spyOn(planner,'readPlannerBundleBudget').mockReturnValue({})
    expect(preflightStableNumericReplay(root)).toBe(true)
    expect(verify).toHaveBeenCalledTimes(2)
    expect(checkPlanner).toHaveBeenCalledWith(root)
    checkPlanner.mockImplementationOnce(()=>{throw new Error('private planner evidence detail')})
    expect(()=>preflightStableNumericReplay(root)).toThrow('Unverified reviewed planner budget (phase=planner-budget;')
    checkPlanner.mockRestore()
    expect(process.env.BUNDLE_PACKING_REPLAY_DRY).toBeUndefined()
    expect(process.env.BUNDLE_NUMERIC_ID_REPLAY_DRY).toBeUndefined()
    verify.mockImplementationOnce(() => { throw new Error('invalid accepted variant proof') })
    expect(() => loadStablePackingReplay(root)).toThrow('Required stable numeric reference unavailable')
    const err = new Error('private diagnostic sample')
    err.stack = `Error: private diagnostic sample\n    at internal (${root}/scripts/lib/reviewedNumericV29RuntimeBinding.js:417:9)\n    at caller (/private/other/value.js:1:2)`
    const log = jest.spyOn(console,'error').mockImplementation(() => undefined)
    verify.mockImplementationOnce(() => { throw err })
    expect(() => preflightStableNumericReplay(root)).toThrow('phase=full-numeric-lineage; source=reviewedNumericV29RuntimeBinding.js:417')
    expect(log).toHaveBeenCalledWith('[granular-chunks] required stable numeric reference failed: phase=full-numeric-lineage; source=reviewedNumericV29RuntimeBinding.js:417')
    expect(JSON.stringify(log.mock.calls)).not.toContain('private diagnostic sample')
    expect(JSON.stringify(log.mock.calls)).not.toContain('/private/')
    const successorError = new Error('private third anchor detail')
    successorError.stack = `Error: private third anchor detail\n    at current (${root}/scripts/lib/reviewedNumericOffOnlyCurrentTransition693161.js:161:9)\n    at accepted (${root}/scripts/lib/reviewedNumericAcceptedOffAnchor693161.js:11:2)`
    verify.mockImplementationOnce(() => { throw successorError })
    expect(()=>preflightStableNumericReplay(root)).toThrow('phase=full-numeric-lineage; source=reviewedNumericOffOnlyCurrentTransition693161.js:161')
    expect(JSON.stringify(log.mock.calls)).not.toContain('private third anchor detail')
    expect(JSON.stringify(log.mock.calls)).not.toContain(root)
    log.mockRestore()
    verify.mockReturnValueOnce({referenceSource:sha,packingReference:{ ...packingReference,graph:null }})
    expect(() => loadStablePackingReplay(root)).toThrow('Unverified packing reference (phase=selected-graph;')
    verify.mockReturnValueOnce({referenceSource:sha,packingReference:{ ...packingReference,referenceSource:'f'.repeat(40) }})
    expect(() => loadStablePackingReplay(root)).toThrow('Unverified packing reference (phase=selected-graph;')
  })

  it('dispatches the OFF-only descriptor only in required stable numeric OFF mode', () => {
    const { numericDescriptor,pair,ledger }=numericReceipt()
    delete process.env.BUNDLE_NUMERIC_ID_REPLAY_DRY
    const receipt = { schema:lineage.OFF_ONLY_SCHEMA, task:5353,
      release_sha:sha, assistant_off:pair.variants['assistant-off'] }
    files.set(numericDescriptor,bytes(receipt));committed=files.get(numericDescriptor)!
    const graph = JSON.parse(files.get(graphPath)!.toString()).graph
    const packingReference = { roots: { projectRoot:root,dependencyRoot:current.layout.dependency_root },
      graph,referenceSource:sha,graphSha256:receipt.assistant_off.graph_sha256 }
    const mode = jest.spyOn(releasePolicy,'resolveNumericReplayMode').mockReturnValue({mode:'stable'})
    // This test checks dispatch only. The independent lineage suite is the
    // authority on exact schema, ancestry, actual archives, and publication.
    const verify = jest.spyOn(lineage,'verifyNumericLineage').mockReturnValue({
      roots:packingReference.roots,rows:ledger.rows,referenceSource:sha,packingReference,
    })
    expect(loadStableNumericReplay(root)?.rows).toEqual(ledger.rows)
    expect(verify).toHaveBeenCalledWith({root,canonicalRoot:canonical,current,receipt,roots:packingReference.roots})
    verify.mockClear()
    for (const flag of ['1','0','false']) {
      files.set(contextPath,bytes({...current,flags:{...current.flags,EXPO_PUBLIC_AI_ASSISTANT:flag}}))
      expect(()=>loadStableNumericReplay(root)).toThrow('Required stable numeric reference unavailable')
    }
    expect(verify).not.toHaveBeenCalled()
    files.set(contextPath,bytes(current))
    mode.mockReturnValue({mode:'dry'})
    expect(loadStableNumericReplay(root)).toBeUndefined()
    expect(verify).not.toHaveBeenCalled()
  })

  it('keeps canonical mode-resolution failures fatal and reports only a fixed diagnostic stage', () => {
    jest.spyOn(releasePolicy,'resolveNumericReplayMode').mockImplementation(() => { throw new Error('private policy detail') })
    const log = jest.spyOn(console,'error').mockImplementation(() => undefined)
    try {
      expect(() => loadStablePackingReplay(root)).toThrow('Unverified stable numeric release policy (phase=replay-mode;')
      expect(() => loadStableNumericReplay(root)).toThrow('Unverified stable numeric release policy (phase=replay-mode;')
      expect(JSON.stringify(log.mock.calls)).not.toContain('private policy detail')
    } finally { log.mockRestore() }
  })

  it('does not preflight dry or legacy mode or read a reference without the canonical run id', () => {
    jest.spyOn(releasePolicy,'resolveNumericReplayMode').mockReturnValue({mode:'dry'})
    expect(preflightStableNumericReplay(root)).toBe(false)
    ;(releasePolicy.resolveNumericReplayMode as jest.Mock).mockReturnValue({mode:'legacy'})
    expect(preflightStableNumericReplay(root)).toBe(false)
    delete process.env.BUNDLE_BUDGET_RUN_ID
    expect(preflightStableNumericReplay(root)).toBe(false)
    expect(fs.readFileSync).not.toHaveBeenCalled()
  })

  it('is absent by default without reading any archive', () => {
    delete process.env.BUNDLE_PACKING_REPLAY_DRY
    expect(loadStablePackingReplay(root)).toBeUndefined()
    expect(fs.readFileSync).not.toHaveBeenCalled()
  })
  it('loads only the exact committed, complete canonical matching archive', () => {
    expect(loadStablePackingReplay(root)?.graph.schema).toBe(packing.SCHEMA)
  })
  it.each(['descriptor', 'graph', 'report', 'client'])('rejects tampered %s bytes', (part: string) => {
    const candidates: Record<string, string> = { descriptor, graph: graphPath, report: reportPath, client: path.join(dir, 'client/_expo/static/js/web/entry.js') }
    const file = candidates[part]
    files.set(file, Buffer.concat([files.get(file)!, Buffer.from(' ')]))
    expect(loadStablePackingReplay(root)).toBeUndefined()
  })
  it('rejects unrelated source even with intact receipt', () => {
    const original = (childProcess.execFileSync as jest.Mock).getMockImplementation()!
    ;(childProcess.execFileSync as jest.Mock).mockImplementation((...args: [string, string[]]) => {
      if (args[1][0] === 'merge-base') throw new Error('not ancestor')
      return original(...args)
    })
    expect(loadStablePackingReplay(root)).toBeUndefined()
  })
  it('rejects a forged canonical root, stale source fingerprint or toolchain', () => {
    files.set(contextPath, bytes({ ...current, layout: { ...current.layout, canonical_root: '/external' } }))
    expect(loadStablePackingReplay(root)).toBeUndefined()
    files.set(contextPath, bytes({ ...current, browser_input_fingerprint: '0'.repeat(64) }))
    expect(loadStablePackingReplay(root)).toBeUndefined()
    files.set(contextPath, bytes(current))
    ;(toolchain.getToolchainRevision as jest.Mock).mockReturnValue('0'.repeat(64))
    expect(loadStablePackingReplay(root)).toBeUndefined()
  })
  it('rejects live dirty checkout despite clean private context', () => {
    const original = (childProcess.execFileSync as jest.Mock).getMockImplementation()!
    ;(childProcess.execFileSync as jest.Mock).mockImplementation((...args: [string, string[]]) => {
      if (args[1][0] === 'status') return Buffer.from(' M metro.config.js\n')
      return original(...args)
    })
    expect(loadStablePackingReplay(root)).toBeUndefined()
  })
  it('rejects current variant/environment drift and failed historical report', () => {
    files.set(contextPath, bytes({ ...current, compiled_env_fingerprint: '0'.repeat(64) }))
    expect(loadStablePackingReplay(root)).toBeUndefined()
    files.set(contextPath, bytes(current))
    report.verdict = 'fail'
    files.set(reportPath, bytes(report))
    manifest.report_sha256 = hash(files.get(reportPath)!)
    receipt.variants['assistant-off'].report_sha256 = manifest.report_sha256
    reseal()
    expect(loadStablePackingReplay(root)).toBeUndefined()
  })
})
