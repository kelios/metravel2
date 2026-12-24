import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { createHash } from 'node:crypto'
import { makeTempDir, removeDir, runCli } from './cli-test-utils'

const { captureContext, archiveEvidence, CONTEXT_FILE, browserInputFingerprint, validateCalibrationReference, shapeContext, resolveCompilerEnvironment, verifyCompilerEnvironment } = require('../../scripts/lib/productionBundleEvidence')
const { createReportContext, persistReport } = require('../../scripts/lib/bundleBudgetReport')
const GIT_ENV = { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', GIT_AUTHOR_NAME: 'evidence test', GIT_AUTHOR_EMAIL: 'evidence@test.invalid', GIT_COMMITTER_NAME: 'evidence test', GIT_COMMITTER_EMAIL: 'evidence@test.invalid' }
const SECRET = 'SYNTHETIC_PRIVATE_VALUE_NEVER_ARCHIVED'
const SSR_ENV = { NODE_ENV: 'production', EXPO_ENV: 'prod', METRAVEL_WEB_OUTPUT: 'server', EXPO_PUBLIC_WEB_RUNTIME_SSR: 'true', EXPO_PUBLIC_QUEST_WEB_RUNTIME_SSR: 'true', EXPO_PUBLIC_RNW_SLIM: '1', EXPO_WEB_BUILD_MINIFY: 'true', EXPO_WEB_BUILD_GENERATE_SOURCE_MAP: 'false', EXPO_PUBLIC_AI_SIMILAR_SOURCE: 'static', EXPO_PUBLIC_QUEST_LOCALE_HUBS: 'true' }

function calibration(kind = 'retained-canonical-artifact-report') {
  const budget = { chunks: { entry: { maxBrotliBytes: 100 } }, eager: { maxBrotliBytesByRoute: { 'index.html': 200 } } }
  const reference: any = { schema_version: 1, contract: 'canonical-isolated-ssr-v1', kind,
    source_sha: 'a'.repeat(40), report_sha256: 'b'.repeat(64), browser_input_fingerprint: 'c'.repeat(64),
    entry_full_brotli_bytes: 100, home_full_brotli_bytes: 200 }
  if (kind === 'retained-canonical-artifact-report') Object.assign(reference, { raw_artifacts_retained: true, manifest_sha256: 'd'.repeat(64) })
  else Object.assign(reference, { raw_artifacts_retained: false, build_log_sha256: 'd'.repeat(64),
    env_parity_proof_sha256: 'e'.repeat(64), layout_proof_sha256: 'f'.repeat(64), home_log_line: 1 })
  return { reference, budget }
}

function fixture() {
  const root = fs.realpathSync(makeTempDir('production-bundle-evidence-'))
  const canonicalRoot = path.join(root, 'repo')
  const worktree = path.join(root, 'worktrees/deploy-prod')
  fs.mkdirSync(canonicalRoot)
  const git = (cwd: string, args: string[]) => {
    const result = runCli('git', args, { cwd, env: GIT_ENV })
    if (result.status !== 0) throw new Error(result.stderr)
    return result.stdout.trim()
  }
  git(canonicalRoot, ['init', '-q'])
  fs.mkdirSync(path.join(canonicalRoot, 'config'))
  fs.mkdirSync(path.join(canonicalRoot, 'app'))
  fs.writeFileSync(path.join(canonicalRoot, 'package.json'), '{"scripts":{}}')
  fs.writeFileSync(path.join(canonicalRoot, 'yarn.lock'), 'fixture')
  fs.writeFileSync(path.join(canonicalRoot, 'app/index.tsx'), 'export default 1')
  fs.writeFileSync(path.join(canonicalRoot, 'config/bundle-budget.json'), '{"chunks":{"entry":{"maxRawKB":1}}}')
  fs.writeFileSync(path.join(canonicalRoot, '.gitignore'), '.codex-temp/\n.env*\nnode_modules\ndist/\n')
  git(canonicalRoot, ['add', 'package.json', 'yarn.lock', 'app/index.tsx', 'config/bundle-budget.json', '.gitignore'])
  git(canonicalRoot, ['commit', '-qm', 'fixture'])
  const sourceSha = git(canonicalRoot, ['rev-parse', 'HEAD'])
  fs.symlinkSync(path.resolve('node_modules'), path.join(canonicalRoot, 'node_modules'), 'dir')
  fs.writeFileSync(path.join(canonicalRoot, '.env.prod'), `EXPO_PUBLIC_GOOGLE_API_SECRET=${SECRET}\nMETA_FACEBOOK_CLIENT_TOKEN=${SECRET}\nEXPO_PUBLIC_E2E_SCREENSHOT_MODE=false\n`)
  git(canonicalRoot, ['worktree', 'add', '-q', '--detach', worktree, sourceSha])
  fs.symlinkSync(path.join(canonicalRoot, 'node_modules'), path.join(worktree, 'node_modules'), 'dir')
  fs.symlinkSync(path.join(canonicalRoot, '.env.prod'), path.join(worktree, '.env.prod'))
  fs.copyFileSync(path.join(worktree, '.env.prod'), path.join(worktree, '.env'))
  const context = captureContext(worktree, 'prod', SSR_ENV)
  const publicRoot = path.join(worktree, 'dist/prod')
  const js = path.join(publicRoot, '_expo/static/js/web')
  fs.mkdirSync(js, { recursive: true })
  const body = 'module.exports={parseQuestUrlLocale:function(){}};'
  fs.writeFileSync(path.join(js, 'entry-abcdef.js'), body)
  fs.writeFileSync(path.join(publicRoot, 'index.html'), '<script src="/_expo/static/js/web/entry-abcdef.js"></script>')
  fs.writeFileSync(path.join(publicRoot, '.build-source.json'), JSON.stringify({ sha: sourceSha, dirty: false }))
  const size = { raw: Buffer.byteLength(body), gzip: zlib.gzipSync(body).length, brotli: zlib.brotliCompressSync(body).length }
  const report = createReportContext({ root: worktree, budgetPath: path.join(worktree, 'config/bundle-budget.json'), persist: false })
  Object.assign(report, { build_run_id: context.run_id, measurement_status: 'complete', verdict: 'pass', measurements: {
    named: { entry: { ...size, files: { 'entry-abcdef.js': size } } }, files: { 'entry-abcdef.js': size }, total: size, all: { ...size, files: 1 }, deferred: { raw: 0, gzip: 0, brotli: 0 },
    eager: { ...size, status: 'complete', source: 'html_routes', route: 'index.html', requests: 1, requests_route: 'index.html', requests_by_route: {}, payload_routes: {} },
  } })
  const reportDir = path.join(canonicalRoot, '.codex-temp/deploy')
  const saveReport = () => {
    fs.mkdirSync(reportDir, { recursive: true })
    for (const file of fs.readdirSync(reportDir).filter((file) => file.startsWith('bundle-budget-v1-'))) fs.rmSync(path.join(reportDir, file))
    return persistReport(report, reportDir)
  }
  saveReport()
  const archive = (exitCode = 0) => {
    const manifest = archiveEvidence({ worktree, canonicalRoot, sourceSha, exitCode, startedAt: Math.floor(Date.now() / 1000) - 10 })
    return { file: manifest, value: JSON.parse(fs.readFileSync(manifest, 'utf8')) }
  }
  return { root, worktree, canonicalRoot, sourceSha, publicRoot, js, context, report, saveReport, archive }
}

describe('reviewed bundle growth enrollment', () => {
  it('recomputes canonical archive and binds distinct deploy receipt without exposing private context', () => {
    const f=fixture()
    try {
      const {prepareReference}=require('../../scripts/lib/bundleGrowthEnrollment')
      fs.writeFileSync(path.join(f.publicRoot,'assistant.html'),'<script src="/_expo/static/js/web/entry-abcdef.js"></script>')
      f.report.measurements.eager.route_variants={'assistant.html':{chunk:'AssistantScreen',emitted:false,documents:[{rendered:false,initial_script:false}]}}
      f.saveReport()
      const archive=path.dirname(f.archive(0).file)
      const liveMarkerFile=path.join(f.root,'live-marker.json')
      fs.writeFileSync(liveMarkerFile,JSON.stringify({sha:f.sourceSha,dirty:false,deploy:true,ok:true}))
      const publishedReportFile=path.join(f.root,'published.json')
      const publishedContextFile=path.join(f.root,'context.json')
      const run_id='a'.repeat(32)
      fs.writeFileSync(publishedReportFile,JSON.stringify({...f.report,build_run_id:run_id}))
      fs.writeFileSync(publishedContextFile,JSON.stringify({...f.context,run_id,private_dump:SECRET}))
      const args={root:f.canonicalRoot,archive,variant:'assistant-off',reviewedBy:'reviewer',liveMarkerFile,publishedReportFile,publishedContextFile}
      const receipt=prepareReference(args)
      expect(receipt).toMatchObject({source_sha:f.sourceSha,published_run_id:run_id,kind:'verified-production',reviewed_by:'reviewer'})
      expect(receipt.run_id).not.toBe(run_id)
      expect(JSON.stringify(receipt)).not.toContain(SECRET)
      expect(JSON.stringify(receipt)).not.toContain(f.root)
      expect(()=>prepareReference({...args,liveMarkerFile:undefined})).toThrow('published marker required')
      fs.writeFileSync(publishedReportFile,JSON.stringify({...f.report,build_run_id:'b'.repeat(32)}))
      expect(()=>prepareReference(args)).toThrow('published build differs')
      fs.writeFileSync(publishedReportFile,JSON.stringify({...f.report,build_run_id:run_id}))
      fs.writeFileSync(path.join(archive,'client/_expo/static/js/web/entry-abcdef.js'),'tampered')
      expect(()=>prepareReference(args)).toThrow('archive bytes or hash mismatch')
      const dir=path.join(f.canonicalRoot,'config/bundle-growth')
      fs.mkdirSync(dir)
      fs.copyFileSync(path.join(archive,'budget-report.json'),path.join(dir,'assistant-off.json'))
      fs.copyFileSync(publishedReportFile,path.join(dir,'assistant-off-published.json'))
      fs.copyFileSync(liveMarkerFile,path.join(dir,'assistant-off-marker.json'))
      const {MAINTENANCE,GRANT_CAP,inspectPortablePolicy,POLICY_PATH}=require('../../scripts/lib/bundleGrowthPolicy')
      fs.writeFileSync(path.join(f.canonicalRoot,POLICY_PATH),JSON.stringify({schema_version:1,epoch:receipt.epoch,maintenance:MAINTENANCE,grant_cap:GRANT_CAP,anchors:{'assistant-off':receipt},grants:[]}))
      const budget=JSON.parse(fs.readFileSync(path.join(f.canonicalRoot,'config/bundle-budget.json'),'utf8'))
      expect(inspectPortablePolicy(f.canonicalRoot,{...budget,growthPolicy:POLICY_PATH})).toEqual([
        expect.objectContaining({variant:'assistant-off',anchor:f.sourceSha})
      ])
      expect(()=>prepareReference(args)).toThrow('already enrolled')
      fs.rmSync(archive,{recursive:true})
      expect(inspectPortablePolicy(f.canonicalRoot,{...budget,growthPolicy:POLICY_PATH})).toHaveLength(1)
      const marker=path.join(dir,'assistant-off-marker.json')
      const tampered=JSON.stringify({sha:'b'.repeat(40),dirty:false,deploy:true,ok:true})
      fs.writeFileSync(marker,tampered)
      expect(()=>inspectPortablePolicy(f.canonicalRoot,{...budget,growthPolicy:POLICY_PATH})).toThrow('published source marker digest mismatch')
      const {hash}=require('../../scripts/lib/bundleGrowthPolicy')
      const policyFile=path.join(f.canonicalRoot,POLICY_PATH)
      const policy=JSON.parse(fs.readFileSync(policyFile,'utf8'))
      policy.anchors['assistant-off'].live_marker_sha256=hash(tampered)
      fs.writeFileSync(policyFile,JSON.stringify(policy))
      expect(()=>inspectPortablePolicy(f.canonicalRoot,{...budget,growthPolicy:POLICY_PATH})).toThrow('published source marker does not match')

    } finally {removeDir(f.root)}
  })
})

describe('canonical public bundle evidence', () => {
  it.each(['retained-canonical-artifact-report', 'historical-canonical-report-with-parity-proof'])('validates the portable %s descriptor without private baseline files', (kind) => {
    const { reference, budget } = calibration(kind)
    expect(() => validateCalibrationReference(reference, budget)).not.toThrow()
  })

  it.each(['source_sha', 'report_sha256', 'browser_input_fingerprint', 'manifest_sha256'])('rejects malformed retained %s', (field) => {
    const { reference, budget } = calibration()
    reference[field] = 'invalid'
    expect(() => validateCalibrationReference(reference, budget)).toThrow('Invalid canonical bundle calibration reference')
  })

  it.each(['kind', 'raw_artifacts_retained', 'entry_full_brotli_bytes', 'home_full_brotli_bytes'])('rejects retained identity or pin mismatch in %s', (field) => {
    const { reference, budget } = calibration()
    reference[field] = field === 'kind' ? 'historical-canonical-report-with-parity-proof'
      : field === 'raw_artifacts_retained' ? false : reference[field] + 1
    expect(() => validateCalibrationReference(reference, budget)).toThrow('Invalid canonical bundle calibration reference')
  })

  it.each(['build_log_sha256', 'env_parity_proof_sha256', 'layout_proof_sha256', 'home_log_line', 'raw_artifacts_retained'])('keeps historical %s validation', (field) => {
    const { reference, budget } = calibration('historical-canonical-report-with-parity-proof')
    reference[field] = field === 'raw_artifacts_retained' ? true : null
    expect(() => validateCalibrationReference(reference, budget)).toThrow('Invalid canonical bundle calibration reference')
  })

  it('fingerprints only the legacy browser rows even with a Git tree beyond the default buffer', () => {
    const cwd = makeTempDir('browser-tree-fingerprint-')
    try {
      const git = (args: string[], input?: string) => {
        const result = runCli('git', args, { cwd, env: GIT_ENV, input, maxBufferBytes: 4 * 1024 * 1024 })
        if (result.status !== 0) throw new Error(result.stderr)
        return result.stdout
      }
      git(['init', '-q'])
      // Pin the historical quoted-filename fixture format locally; both Git
      // readers must agree even if the host system config disables quotePath.
      git(['config', 'core.quotePath', 'true'])
      const blob = git(['hash-object', '-w', '--stdin'], 'synthetic browser input').trim()
      const tree = (entries: string) => git(['mktree'], entries).trim()
      const entry = (name: string) => `100644 blob ${blob}\t${name}\n`
      const subtree = (name: string, id: string) => `040000 tree ${id}\t${name}\n`
      const app = tree(entry('index.tsx') + entry('quoted-ü.tsx'))
      const growth = tree(entry('assistant-off.json'))
      const config = tree(entry('bundle-budget.json') + entry('bundle-growth-policy.json') + subtree('bundle-growth', growth) + entry('actual.json'))
      const scripts = tree(subtree('lib', tree(entry('webCompilerEnvironment.js') + entry('webCompilerEnvironment.js.bak'))) + entry('build-web-safe.js'))
      const browser = subtree('app', app) + subtree('config', config) + subtree('scripts', scripts)
        + entry('package.json') + entry('package.json.bak') + entry('apps') + entry('assets')
      const small = tree(browser)
      // Same exact original filter as the historical implementation, including
      // Git's quoted filenames, order, and release-only config exclusions.
      const legacy = (revision: string) => createHash('sha256').update(git(['ls-tree', '-r', revision]).trim().split('\n').filter(row => {
        const file = row.split('\t')[1]
        return file && (/^(?:app|components|hooks|context|constants|utils|i18n|api|services|stores|types|screens|data|assets|metro-stubs|patches)\//.test(file)
          || ['entry.js', 'app.json', 'app.config.js', 'metro.config.js', 'babel.config.js', 'package.json', 'yarn.lock', 'tsconfig.json',
            'scripts/lib/granularChunkMerge.js', 'scripts/lib/scopedModuleIdFactory.js', 'scripts/lib/webChunkMetadataCodec.js', 'scripts/lib/webChunkMetadataRuntime.js',
            'scripts/lib/webMinifierConfig.js', 'scripts/lib/webOutput.js', 'scripts/lib/webRuntimeBrotli.js',
            'scripts/lib/webExpoManifestTransformer.js', 'scripts/lib/webCompilerEnvironment.js', 'scripts/build-web-safe.js'].includes(file)
          || file.startsWith('config/') && file !== 'config/bundle-budget.json' && file !== 'config/bundle-growth-policy.json' && !file.startsWith('config/bundle-growth/'))
      }).join('\n')).digest('hex')
      const expected = legacy(small)
      expect(browserInputFingerprint(cwd, small)).toBe(expected)
      // New serializer input is exact-path tracked, not a prefix or missing
      // placeholder. Historical revisions without this file retain precisely
      // their old digest; editing its bytes changes the current digest.
      const replay = 'webChunkMetadataReplay.js'
      const scriptsWith = (libEntries: string) => subtree('scripts',
        tree(subtree('lib', tree(entry('webCompilerEnvironment.js') + entry('webCompilerEnvironment.js.bak') + libEntries))
          + entry('build-web-safe.js')))
      const browserWithoutScripts = subtree('app', app) + subtree('config', config)
        + entry('package.json') + entry('package.json.bak') + entry('apps') + entry('assets')
      const withReplay = tree(browserWithoutScripts + scriptsWith(entry(replay)))
      const withUnknown = tree(browserWithoutScripts + scriptsWith(entry(replay + '.bak') + entry('unreviewed.js')))
      const replayBlob = git(['hash-object', '-w', '--stdin'], 'different exact serializer input').trim()
      const changedReplay = tree(browserWithoutScripts + scriptsWith(`100644 blob ${replayBlob}\t${replay}\n`))
      const withReplayAndUnknown = tree(browserWithoutScripts + scriptsWith(entry(replay) + entry(replay + '.bak') + entry('unreviewed.js')))
      expect(browserInputFingerprint(cwd, withUnknown)).toBe(expected)
      expect(browserInputFingerprint(cwd, withReplay)).not.toBe(expected)
      expect(browserInputFingerprint(cwd, changedReplay)).not.toBe(browserInputFingerprint(cwd, withReplay))
      expect(browserInputFingerprint(cwd, withReplayAndUnknown)).toBe(browserInputFingerprint(cwd, withReplay))
      // Capture-only planner receipt also binds its exact new source file.
      // No historical placeholder, prefix matching or unrelated sidecar input.
      for (const eager of ['granularEagerProvenance.js', 'granularClosurePreservation.js', 'granularClosurePrior.js', 'granularClosureDecisionEvidence.js']) {
        const withEager = tree(browserWithoutScripts + scriptsWith(entry(eager)))
        const withEagerUnknown = tree(browserWithoutScripts + scriptsWith(entry(eager + '.bak') + entry('unreviewed.js')))
        const changedEager = tree(browserWithoutScripts + scriptsWith(`100644 blob ${replayBlob}\t${eager}\n`))
        const withEagerAndUnknown = tree(browserWithoutScripts + scriptsWith(entry(eager) + entry(eager + '.bak') + entry('unreviewed.js')))
        expect(browserInputFingerprint(cwd, withEagerUnknown)).toBe(expected)
        expect(browserInputFingerprint(cwd, withEager)).not.toBe(expected)
        expect(browserInputFingerprint(cwd, changedEager)).not.toBe(browserInputFingerprint(cwd, withEager))
        expect(browserInputFingerprint(cwd, withEagerAndUnknown)).toBe(browserInputFingerprint(cwd, withEager))
      }
      expect(browserInputFingerprint(cwd, small)).toBe(expected)
      const docs = tree(Array.from({ length: 18000 }, (_, i) => entry(`document-${String(i).padStart(5, '0')}.md`)).join(''))
      const large = tree(browser + subtree('docs', docs))
      expect(Buffer.byteLength(git(['ls-tree', '-r', large]))).toBeGreaterThan(1024 * 1024)
      expect(browserInputFingerprint(cwd, large)).toBe(expected)
      expect(browserInputFingerprint(cwd, large)).toBe(legacy(large))
      // A trailing-space filename was trimmed only if it was the last row of
      // the entire tree. Adding unrelated later paths must retain that behavior.
      const tail = subtree('utils', tree(entry('tail.ts ')))
      for (const revision of [tree(browser + tail), tree(browser + tail + entry('zzz.txt'))]) {
        expect(browserInputFingerprint(cwd, revision)).toBe(legacy(revision))
      }
      // Exact-file pathspec must not make a globally last literal trailing
      // space invisible: old trim() turned it into a whitelisted exact name.
      // When an unrelated path follows it, old trim() excluded it instead.
      const exactTail = entry('yarn.lock ')
      const nestedExactTail = subtree('scripts', tree(subtree('lib', tree(entry('webCompilerEnvironment.js ')))))
      for (const ending of [exactTail, nestedExactTail]) {
        const last = tree(ending)
        const notLast = tree(ending + entry('zzz.txt'))
        expect(legacy(last)).not.toBe(legacy(notLast))
        expect(browserInputFingerprint(cwd, last)).toBe(legacy(last))
        expect(browserInputFingerprint(cwd, notLast)).toBe(legacy(notLast))
      }
      expect(() => browserInputFingerprint(cwd, 'unavailable-revision')).toThrow('Unable to read complete Git browser input tree')
    } finally { removeDir(cwd) }
  })

  it('excludes release policy files from browser inputs while still tracking application changes', () => {
    const f = fixture()
    try {
      const commit = (files: string[]) => {
        for (const args of [['add', ...files], ['commit', '-qm', 'fixture policy or app change']]) {
          const result = runCli('git', args, { cwd: f.canonicalRoot, env: GIT_ENV })
          expect(result.status).toBe(0)
        }
      }
      fs.writeFileSync(path.join(f.canonicalRoot, 'config/bundle-budget.json'), '{"changed":"release policy"}')
      fs.writeFileSync(path.join(f.canonicalRoot, 'config/bundle-growth-policy.json'), '{"changed":"growth policy"}')
      fs.mkdirSync(path.join(f.canonicalRoot, 'config/bundle-growth'))
      fs.writeFileSync(path.join(f.canonicalRoot, 'config/bundle-growth/assistant-off.json'), '{"changed":"release reference"}')
      fs.mkdirSync(path.join(f.canonicalRoot, 'scripts/lib'), { recursive: true })
      fs.writeFileSync(path.join(f.canonicalRoot, 'scripts/guard-bundle-budget.js'), '// release-only guard')
      fs.writeFileSync(path.join(f.canonicalRoot, 'scripts/lib/productionBundleEvidence.js'), '// release-only evidence')
      commit(['config/bundle-budget.json','config/bundle-growth-policy.json','config/bundle-growth/assistant-off.json', 'scripts/guard-bundle-budget.js', 'scripts/lib/productionBundleEvidence.js'])
      expect(browserInputFingerprint(f.canonicalRoot)).toBe(f.context.browser_input_fingerprint)
      const transformer = 'scripts/lib/webExpoManifestTransformer.js'
      fs.writeFileSync(path.join(f.canonicalRoot, transformer), '// web build input')
      commit([transformer])
      const transformed = browserInputFingerprint(f.canonicalRoot)
      expect(transformed).not.toBe(f.context.browser_input_fingerprint)
      fs.writeFileSync(path.join(f.canonicalRoot, 'scripts/lib/webCompilerEnvironment.js'), '// shared compiler input contract')
      commit(['scripts/lib/webCompilerEnvironment.js'])
      const environmentChanged = browserInputFingerprint(f.canonicalRoot)
      expect(environmentChanged).not.toBe(transformed)
      fs.writeFileSync(path.join(f.canonicalRoot, 'scripts/build-web-safe.js'), '// actual Expo launcher')
      commit(['scripts/build-web-safe.js'])
      expect(browserInputFingerprint(f.canonicalRoot)).not.toBe(environmentChanged)
      fs.writeFileSync(path.join(f.canonicalRoot, 'app/index.tsx'), 'export default 2')
      commit(['app/index.tsx'])
      expect(browserInputFingerprint(f.canonicalRoot)).not.toBe(transformed)
    } finally { removeDir(f.root) }
  })

  it('fingerprints a tree whose file listing is larger than the 1 MiB default process buffer', () => {
    const f = fixture()
    try {
      const run = (args: string[], input?: string) => {
        const result = runCli('git', args, { cwd: f.canonicalRoot, env: GIT_ENV, input })
        if (result.status !== 0) throw new Error(result.stderr)
        return result.stdout.trim()
      }
      const blob = run(['hash-object', '-w', '--stdin'], 'not a browser input')
      const dir = `docs/${'d'.repeat(180)}`
      const rows = Array.from({ length: 5000 }, (_, i) => `100644 ${blob}\t${dir}/note-${String(i).padStart(5, '0')}.md`)
      // An `ls-tree -r` row is longer than its index-info row, so the listing is larger still.
      expect(Buffer.byteLength(rows.join('\n'))).toBeGreaterThan(1024 * 1024)
      run(['update-index', '--index-info'], `${rows.join('\n')}\n`)
      run(['commit', '-qm', 'fixture: thousands of files outside browser roots'])
      expect(browserInputFingerprint(f.canonicalRoot)).toBe(f.context.browser_input_fingerprint)
    } finally { removeDir(f.root) }
  })

  it('keeps complete public bytes/full-vs-normalized metrics and shaped private provenance, without env/server/arbitrary files', () => {
    const f = fixture()
    try {
      fs.writeFileSync(path.join(f.publicRoot, '.env'), SECRET)
      fs.mkdirSync(path.join(f.publicRoot, 'server'))
      fs.writeFileSync(path.join(f.publicRoot, 'server/private.js'), SECRET)
      fs.writeFileSync(path.join(f.publicRoot, 'server/private.html'), SECRET)
      fs.writeFileSync(path.join(f.js, 'entry-abcdef.js.map'), SECRET)
      const privateContext = path.join(f.worktree, CONTEXT_FILE)
      fs.writeFileSync(privateContext, JSON.stringify({ ...f.context, arbitrary_private_dump: SECRET }))
      const { file, value } = f.archive(1)
      expect(value).toMatchObject({ reference_eligible: true, source_sha: f.sourceSha, original_exit_code: 1, reasons: [] })
      expect(value.context.flags).toMatchObject({ NODE_ENV: 'production', EXPO_WEB_BUILD_MINIFY: 'true', EXPO_PUBLIC_QUEST_LOCALE_HUBS: 'true' })
      expect(value.files['_expo/static/js/web/entry-abcdef.js']).toMatchObject({ raw: f.report.measurements.files['entry-abcdef.js'].raw, sha256: expect.stringMatching(/^[a-f0-9]{64}$/) })
      expect(Object.keys(value.files).sort()).toEqual(['.build-source.json', '_expo/static/js/web/entry-abcdef.js', 'index.html'])
      expect(value.metrics.home_full.brotli).toBe(value.metrics.entry_full.brotli)
      expect(value.startup_ownership['index.html'].ownership_markers).toEqual({ parser: true, shell: false, serving_projection: false })
      expect(fs.readFileSync(file, 'utf8')).not.toContain(SECRET)
      expect(fs.existsSync(path.join(path.dirname(file), 'client/.env'))).toBe(false)
      expect(fs.existsSync(path.join(path.dirname(file), 'client/server/private.js'))).toBe(false)
      expect(fs.existsSync(path.join(path.dirname(file), 'client/server/private.html'))).toBe(false)
      expect(fs.existsSync(path.join(path.dirname(file), 'client/_expo/static/js/web/entry-abcdef.js.map'))).toBe(false)
    } finally { removeDir(f.root) }
  })

  it('retains only the elected sanitized packing graph from a complete passing canonical run', () => {
    const f = fixture()
    const previous = process.env.BUNDLE_BUDGET_RUN_ID
    try {
      process.env.BUNDLE_BUDGET_RUN_ID = f.context.run_id
      const { captureSelectedPacking } = require('../../scripts/lib/granularPackingReference')
      const module = { path: path.join(f.worktree, 'app/index.tsx'), dependencies: new Map(),
        output: [{ type: 'js/module', data: { code: 'SYNTHETIC_FACTORY_BODY_NEVER_ARCHIVED' } }] }
      const atom = { ownerEntries: 1n, modules: new Set([module]) }
      const plan = { entryPoints: [{ module, kind: 'initial' }], rawAtoms: [atom], chunks: [atom],
        dependentEntriesByModule: new Map([[module, 1n]]), requiredChunksByEntryPath: new Map([[module.path, [atom]]]) }
      const assets = [{ type: 'js', filename: 'entry-abcdef.js', source: 'SYNTHETIC_FACTORY_BODY_NEVER_ARCHIVED',
        metadata: { modulePaths: [module.path], entryChunks: { [module.path]: [] } } }]
      const context = { options: { projectRoot: f.worktree } }
      captureSelectedPacking(plan, context, assets, true)
      const archived = f.archive(0)
      const proof = archived.value.granular_packing_reference
      expect(proof).toEqual(expect.objectContaining({ file: 'granular-packing-reference.json', sha256: expect.stringMatching(/^[a-f0-9]{64}$/) }))
      const raw = fs.readFileSync(path.join(path.dirname(archived.file), proof.file), 'utf8')
      expect(raw).not.toContain(f.root)
      expect(raw).not.toContain(SECRET)
      expect(raw).not.toContain('SYNTHETIC_FACTORY_BODY')
      expect(JSON.parse(raw).graph.modules).toHaveLength(1)
      expect(f.archive(1).value).not.toHaveProperty('granular_packing_reference')
      // A repeated but conflicting serialization in the same run is not an
      // eligible reference, even though its actual public budget still passes.
      module.output[0].data.code = 'changed'
      captureSelectedPacking(plan, context, assets, true)
      const conflicting = f.archive(0).value
      expect(conflicting.reference_eligible).toBe(true)
      expect(conflicting).not.toHaveProperty('granular_packing_reference')
    } finally {
      if (previous === undefined) delete process.env.BUNDLE_BUDGET_RUN_ID
      else process.env.BUNDLE_BUDGET_RUN_ID = previous
      removeDir(f.root)
    }
  })

  it('reports a fixed capture reason without leaking arbitrary exception messages', () => {
    const f = fixture()
    const previous = process.env.BUNDLE_BUDGET_RUN_ID
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      process.env.BUNDLE_BUDGET_RUN_ID = f.context.run_id
      const { captureSelectedPacking } = require('../../scripts/lib/granularPackingReference')
      const context = { options: { projectRoot: f.worktree } }
      captureSelectedPacking(null, context, [], 'allocator recording inconsistent')
      expect(warn).toHaveBeenLastCalledWith('[granular-chunks] selected packing reference unavailable: ALLOCATOR_RECORDING_INCONSISTENT')
      // Even if a caller accidentally supplies a free-form reason later, only
      // the allowlisted code is observable. A valid capture remains unavailable.
      captureSelectedPacking(null, context, [], SECRET)
      expect(warn).toHaveBeenLastCalledWith('[granular-chunks] selected packing reference unavailable: UNEXPECTED_CAPTURE_FAILURE')
      expect(JSON.stringify(warn.mock.calls)).not.toContain(SECRET)
      expect(f.archive(0).value).not.toHaveProperty('granular_packing_reference')
    } finally {
      warn.mockRestore()
      if (previous === undefined) delete process.env.BUNDLE_BUDGET_RUN_ID
      else process.env.BUNDLE_BUDGET_RUN_ID = previous
      removeDir(f.root)
    }
  })

  it('retains a complete exact-byte budget breach as eligible evidence without changing its failed exit', () => {
    const f = fixture()
    try {
      f.report.verdict = 'fail'
      f.report.breaches = [{ label: 'entry Brotli', unit: 'bytes', basis: 'full_chunk_with_loader_metadata',
        actual: f.report.measurements.files['entry-abcdef.js'].brotli,
        limit: f.report.measurements.files['entry-abcdef.js'].brotli - 1 }]
      f.saveReport()
      const { file, value } = f.archive(1)
      expect(value).toMatchObject({ reference_eligible: true, original_exit_code: 1, reasons: [] })
      const report = JSON.parse(fs.readFileSync(path.join(path.dirname(file), 'budget-report.json'), 'utf8'))
      expect(report).toMatchObject({ verdict: 'fail', measurement_status: 'complete', errors: [],
        breaches: [expect.objectContaining({ actual: report.breaches[0].limit + 1 })] })
    } finally { removeDir(f.root) }
  })

  it('archives an early canonical guard refusal with null measurements as ineligible, preserving the original report/exit', () => {
    const f=fixture()
    try {
      Object.assign(f.report,{verdict:'error',measurement_status:'unavailable',measurements:null,errors:['reviewed growth policy reference is missing']})
      f.saveReport()
      const {file,value}=f.archive(1)
      expect(value).toMatchObject({reference_eligible:false,original_exit_code:1,
        reasons:expect.arrayContaining(['Complete matching budget report unavailable','Home script measurement incomplete']),
        metrics:{entry_full:null,entry_normalized:null,home_full:null}})
      expect(value.files['_expo/static/js/web/entry-abcdef.js']).toBeDefined()
      expect(JSON.parse(fs.readFileSync(path.join(path.dirname(file),'budget-report.json'),'utf8'))).toMatchObject({
        verdict:'error',measurement_status:'unavailable',measurements:null,errors:['reviewed growth policy reference is missing']
      })
    } finally {removeDir(f.root)}
  })

  it.each(['run', 'time', 'config'])('rejects a same-SHA stale/mismatched %s report', (kind) => {
    const f = fixture()
    try {
      if (kind === 'run') f.report.build_run_id = 'f'.repeat(32)
      if (kind === 'time') f.report.generated_at = new Date(Date.parse(f.context.captured_at) - 1000).toISOString()
      if (kind === 'config') f.report.config.fingerprint = 'f'.repeat(64)
      f.saveReport()
      expect(f.archive().value).toMatchObject({ reference_eligible: false, reasons: expect.arrayContaining(['Complete matching budget report unavailable']) })
    } finally { removeDir(f.root) }
  })

  it('rejects a public root symlink and never follows public child symlinks', () => {
    const f = fixture()
    try {
      fs.writeFileSync(path.join(f.root, 'private.txt'), SECRET)
      fs.symlinkSync(path.join(f.root, 'private.txt'), path.join(f.js, 'leak.js'))
      const child = f.archive()
      expect(child.value.reference_eligible).toBe(false)
      expect(child.value.files).not.toHaveProperty('_expo/static/js/web/leak.js')
      fs.rmSync(path.join(f.js, 'leak.js'))
      fs.renameSync(f.publicRoot, path.join(f.worktree, 'dist/original'))
      fs.symlinkSync(path.join(f.worktree, 'dist/original'), f.publicRoot, 'dir')
      const root = f.archive()
      expect(root.value.reference_eligible).toBe(false)
      expect(root.value.files).toEqual({})
    } finally { removeDir(f.root) }
  })

  it.each(['missing-report', 'incomplete-report', 'error-report', 'marker', 'context', 'source', 'toolchain'])('marks %s evidence ineligible', (kind) => {
    const f = fixture()
    try {
      if (kind === 'missing-report') {
        const dir = path.join(f.canonicalRoot, '.codex-temp/deploy')
        for (const name of fs.readdirSync(dir)) fs.rmSync(path.join(dir, name), { recursive: true, force: true })
      }
      if (kind === 'incomplete-report') { f.report.measurement_status = 'incomplete'; f.report.verdict = 'fail'; f.saveReport() }
      if (kind === 'error-report') { f.report.verdict = 'error'; f.saveReport() }
      if (kind === 'marker') fs.writeFileSync(path.join(f.publicRoot, '.build-source.json'), JSON.stringify({ sha: 'f'.repeat(40), dirty: false }))
      if (kind === 'context') fs.writeFileSync(path.join(f.worktree, CONTEXT_FILE), JSON.stringify({ schema_version: 999, private_value: SECRET }))
      if (kind === 'toolchain') fs.writeFileSync(path.join(f.worktree, CONTEXT_FILE), JSON.stringify({ ...f.context, toolchain_fingerprint: 'f'.repeat(64) }))
      if (kind === 'source') fs.writeFileSync(path.join(f.worktree, 'app/index.tsx'), 'export default 2')
      const { value, file } = f.archive()
      expect(value.reference_eligible).toBe(false)
      expect(value.reasons.length).toBeGreaterThan(0)
      expect(fs.readFileSync(file, 'utf8')).not.toContain(SECRET)
    } finally { removeDir(f.root) }
  })

  it.each(['METRAVEL_METRO_CACHE_DIR', 'EXPO_METRO_CACHE_OUTPUT_DIR', 'METRAVEL_PROD_LANE', 'METRAVEL_SOURCE_GATE_JS', 'METRAVEL_ANDROID_TOOLCHAIN_CONFIGURED'])('keeps %s out of the compiled environment fingerprint', (name) => {
    const f = fixture()
    try {
      for (const value of ['/clone-a/worktrees/value', '/clone-b/worktrees/value']) {
        const changed = captureContext(f.worktree, 'prod', { ...SSR_ENV, [name]: value })
        expect(changed.compiled_env_fingerprint).toBe(f.context.compiled_env_fingerprint)
      }
    } finally { removeDir(f.root) }
  })

  it.each(['DISABLE_GH_STUB', 'DISABLE_REANIMATED_STUB', 'ANALYZE_BUNDLE', 'APP_MANIFEST'])('fingerprints the actual %s compiler input', (name) => {
    const f = fixture()
    try {
      const changed = captureContext(f.worktree, 'prod', { ...SSR_ENV, [name]: name === 'APP_MANIFEST' ? 'different' : '1' })
      expect(changed.compiled_env_fingerprint).not.toBe(f.context.compiled_env_fingerprint)
      if (name === 'APP_MANIFEST') {
        expect(changed.expo_public_config_source).toBe('APP_MANIFEST')
        expect(changed.expo_public_config_fingerprint).not.toBe(f.context.expo_public_config_fingerprint)
      }
      expect(browserInputFingerprint(f.worktree)).toBe(f.context.browser_input_fingerprint)
      expect(JSON.stringify(changed)).not.toContain(SECRET)
    } finally { removeDir(f.root) }
  })

  it('uses the approved exact compiler projection at actual Expo launch, preserving legitimate variants', () => {
    const f = fixture()
    try {
      const { getCompilerLaunchEnv } = require('../../scripts/build-web-safe')
      const expoEnv = require('@expo/env')
      fs.appendFileSync(path.join(f.worktree, '.env.prod'), '\nEXPO_PUBLIC_NEW_FEATURE=controlled\n')
      fs.copyFileSync(path.join(f.worktree, '.env.prod'), path.join(f.worktree, '.env'))
      const flags = { ...SSR_ENV, CI: '1', EXPO_NO_INTERACTIVE: '1', EXPO_PUBLIC_AI_ASSISTANT: '',
        METRAVEL_ANDROID_TOOLCHAIN_CONFIGURED: 'shell-a', UNRELATED_SHELL_VARIABLE: 'a' }
      const captured = captureContext(f.worktree, 'prod', flags)
      const launch = { ...flags, BUNDLE_BUDGET_RUN_ID: captured.run_id, METRAVEL_ANDROID_TOOLCHAIN_CONFIGURED: 'shell-b', UNRELATED_SHELL_VARIABLE: 'b' }
      const child = getCompilerLaunchEnv(f.worktree, launch, ['-p', 'web', '-c', '--output-dir', 'isolated-web'])
      for (const args of [
        ['-p', 'web', '--dev'], ['--dev=false'], ['--no-minify'], ['--source-maps', 'inline'], ['--api-only'],
        ['--no-ssg'], ['-p', 'ios'], ['--platform', 'all'], ['another-project'], ['--output-dir', '--dev'],
        ['-p', 'web', '--platform', 'web'], ['--output-dir', 'one', '--output-dir', 'two'],
      ]) expect(() => getCompilerLaunchEnv(f.worktree, launch, args)).toThrow('permits only -p web, --clear and --output-dir')
      expect(child).toMatchObject({ EXPO_PUBLIC_NEW_FEATURE: 'controlled', CI: '1', __EXPO_ENV_LOADED: '[]' })
      expect(child).not.toHaveProperty('METRAVEL_ANDROID_TOOLCHAIN_CONFIGURED')
      expect(child).not.toHaveProperty('UNRELATED_SHELL_VARIABLE')
      expect(child).not.toHaveProperty('EXPO_PUBLIC_AI_ASSISTANT')
      expect(Object.hasOwn(child, 'META_FACEBOOK_CLIENT_TOKEN')).toBe(true)
      // Actual Expo loads exactly these already resolved inputs; marker is
      // internally generated only and cannot be supplied by an outside shell.
      const actual = { ...child }
      const expo = expoEnv.loadEnvFiles([path.join(f.worktree, '.env')], { systemEnv: actual, silent: true })
      expect(expo.result).toBe('skipped')
      const projection = captured.compiler_env_keys.map((key: string) => [key, actual[key]])
      expect(createHash('sha256').update(JSON.stringify(projection)).digest('hex')).toBe(captured.compiled_env_fingerprint)
      expect(resolveCompilerEnvironment(f.worktree, launch).fingerprint).toBe(captured.compiled_env_fingerprint)
      expect(captured.flags.EXPO_PUBLIC_AI_ASSISTANT).toBe('<unset>')
      expect(captured.compiler_env_keys).toContain('META_FACEBOOK_CLIENT_TOKEN')
      expect(captured.compiler_env_keys).toContain('EXPO_PUBLIC_NEW_FEATURE')
      expect(captured.compiler_env_keys).not.toContain('METRAVEL_ANDROID_TOOLCHAIN_CONFIGURED')
      expect(JSON.stringify(shapeContext(captured))).not.toContain(SECRET)
      expect(() => getCompilerLaunchEnv(f.worktree, { ...launch, EXPO_PUBLIC_AI_ASSISTANT: '1' })).toThrow('compiler context mismatch')
      expect(() => getCompilerLaunchEnv(f.worktree, { ...launch, EXPO_PUBLIC_AI_ASSISTANT: '0' })).toThrow('Invalid documented compiler override')
      expect(() => getCompilerLaunchEnv(f.worktree, { ...launch, EXPO_PUBLIC_ADDED_FEATURE: '1' })).toThrow('Unapproved ambient compiler override(s): EXPO_PUBLIC_ADDED_FEATURE')
      expect(() => getCompilerLaunchEnv(f.worktree, { ...launch, EXPO_PUBLIC_NEW_FEATURE: 'different' })).toThrow('Unapproved ambient compiler override(s): EXPO_PUBLIC_NEW_FEATURE')
      expect(() => getCompilerLaunchEnv(f.worktree, { ...launch, EXPO_UNKNOWN_COMPILER_SWITCH: SECRET }))
        .toThrow('Unclassified production web compiler environment variable(s): EXPO_UNKNOWN_COMPILER_SWITCH')
      expect(() => getCompilerLaunchEnv(f.worktree, { ...launch, METRAVEL_UNKNOWN_SWITCH: SECRET })).toThrow('METRAVEL_UNKNOWN_SWITCH')
      const assistantOn = captureContext(f.worktree, 'prod', { ...flags, EXPO_PUBLIC_AI_ASSISTANT: '1' })
      expect(assistantOn.compiled_env_fingerprint).not.toBe(captured.compiled_env_fingerprint)
      const onChild = getCompilerLaunchEnv(f.worktree, { ...launch, EXPO_PUBLIC_AI_ASSISTANT: '1', BUNDLE_BUDGET_RUN_ID: assistantOn.run_id })
      expect(onChild.EXPO_PUBLIC_AI_ASSISTANT).toBe('1')
      expect(() => getCompilerLaunchEnv(f.worktree, launch)).toThrow('compiler context mismatch')
      // Nonproduction exports are neither enrolled nor subjected to a stale canonical receipt.
      expect(getCompilerLaunchEnv(f.worktree, { EXPO_UNKNOWN_DEV_SWITCH: 'local' }, ['--dev']))
        .toHaveProperty('EXPO_UNKNOWN_DEV_SWITCH', 'local')
    } finally { removeDir(f.root) }
  })

  it('rejects unknown inputs safely, verifies dotenv digests, and only permits old contexts for historical reads', () => {
    const f = fixture()
    try {
      const contextPath = path.join(f.worktree, CONTEXT_FILE)
      const env = { ...SSR_ENV, BUNDLE_BUDGET_RUN_ID: f.context.run_id }
      expect(verifyCompilerEnvironment(f.worktree, env)).toMatchObject(env)
      const captureError = () => resolveCompilerEnvironment(f.worktree, { ...SSR_ENV, METRAVEL_UNKNOWN_SWITCH: SECRET })
      try { captureError(); throw new Error('Expected unknown compiler switch rejection') }
      catch (error) { expect(String(error)).toContain('METRAVEL_UNKNOWN_SWITCH'); expect(String(error)).not.toContain(SECRET) }
      fs.appendFileSync(path.join(f.worktree, '.env'), '\n# dotenv proof changes even when compiler values remain identical\n')
      expect(() => verifyCompilerEnvironment(f.worktree, env)).toThrow('Canonical .env differs from approved')
      fs.copyFileSync(path.join(f.worktree, '.env.prod'), path.join(f.worktree, '.env'))
      const { compiler_env_contract: _contract, compiler_env_keys: _keys, ...legacy } = f.context
      expect(shapeContext(legacy)).not.toHaveProperty('compiler_env_keys')
      expect(shapeContext(legacy).flags).not.toHaveProperty('EXPO_PUBLIC_AI_ASSISTANT')
      const phaseOne = { ...f.context, compiler_env_contract: 'reviewed-web-compiler-env-v1' }
      expect(shapeContext(phaseOne).compiler_env_contract).toBe('reviewed-web-compiler-env-v1')
      fs.writeFileSync(contextPath, JSON.stringify(phaseOne))
      expect(() => verifyCompilerEnvironment(f.worktree, env)).toThrow('compiler context mismatch')
      fs.writeFileSync(contextPath, JSON.stringify(legacy))
      expect(() => verifyCompilerEnvironment(f.worktree, env)).toThrow('compiler context mismatch')
      for (const change of [
        { compiler_env_contract: undefined }, { compiler_env_keys: ['META_FACEBOOK_CLIENT_TOKEN', 'META_FACEBOOK_CLIENT_TOKEN'] },
        { compiler_env_keys: ['METRAVEL_ANDROID_TOOLCHAIN_CONFIGURED'] }, { compiler_env_keys: ['EXPO_PUBLIC_A'], public_env_keys: [] },
        { compiler_env_keys: ['EXPO_UNKNOWN_PRIVATE_KEY'] },
      ]) expect(() => shapeContext({ ...f.context, ...change })).toThrow('Invalid compiler environment diagnostics')
      fs.rmSync(contextPath)
      expect(() => verifyCompilerEnvironment(f.worktree, env)).toThrow('context unavailable or invalid')
    } finally { removeDir(f.root) }
  })


  it('refuses inherited Expo loaded/config state that would decouple parsed evidence from actual loading', () => {
    const f = fixture()
    try {
      const expoEnv = require('@expo/env')
      const file = path.join(f.worktree, '.env')
      const skipped: Record<string, string> = { __EXPO_ENV_LOADED: '[]' }
      const skippedResult = expoEnv.loadEnvFiles([file], { systemEnv: skipped, silent: true })
      expect(skippedResult.result).toBe('skipped')
      expect(skipped).not.toHaveProperty('META_FACEBOOK_CLIENT_TOKEN')
      const fresh: Record<string, string> = {}
      const freshResult = expoEnv.loadEnvFiles([file], { systemEnv: fresh, silent: true })
      expect(freshResult.result).toBe('loaded')
      expect(fresh).toHaveProperty('META_FACEBOOK_CLIENT_TOKEN')
      // The exact preloaded marker, even with no loaded keys, bypasses dotenv.
      // Both capture and pre-spawn must reject rather than fabricate equivalence.
      for (const [name, value] of [['__EXPO_ENV_LOADED', '[]'], ['__EXPO_CONFIG_MODE', 'development'], ['__EXPO_ENV_LOADED', '']]) {
        const env = { ...SSR_ENV, [name]: value }
        expect(() => captureContext(f.worktree, 'prod', env)).toThrow(`state is not allowed for canonical web export: ${name}`)
        expect(() => verifyCompilerEnvironment(f.worktree, { ...env, BUNDLE_BUDGET_RUN_ID: f.context.run_id }))
          .toThrow(`state is not allowed for canonical web export: ${name}`)
      }
    } finally { removeDir(f.root) }
  })


  it('normalizes two launch shells to the same approved compiler values and rejects divergent clone configuration', () => {
    const f = fixture()
    try {
      const a = resolveCompilerEnvironment(f.worktree, { ...SSR_ENV, SHELL_RAND: 'one', LANG: 'pl_PL.UTF-8', TZ: 'Europe/Warsaw',
        METRAVEL_ANDROID_TOOLCHAIN_CONFIGURED: 'on', METRAVEL_METRO_CACHE_DIR: '/a/cache' })
      const b = resolveCompilerEnvironment(f.worktree, { ...SSR_ENV, SHELL_RAND: 'two', LANG: 'en_US.UTF-8', TZ: 'UTC',
        METRAVEL_METRO_CACHE_DIR: '/b/cache', EXPO_PUBLIC_AI_ASSISTANT: '', EXPO_PUBLIC_E2E_SCREENSHOT_MODE: 'false' })
      expect(a.fingerprint).toBe(b.fingerprint)
      expect(a.keys).toEqual(b.keys)
      expect(a.keys.map((key: string) => a.childEnv[key])).toEqual(b.keys.map((key: string) => b.childEnv[key]))
      expect(a.childEnv).not.toHaveProperty('SHELL_RAND')
      expect(b.childEnv).not.toHaveProperty('SHELL_RAND')
      expect(a.childEnv).not.toHaveProperty('LANG')
      expect(b.childEnv).not.toHaveProperty('TZ')
      expect(a.childEnv.METRAVEL_METRO_CACHE_DIR).toBe('/a/cache')
      expect(b.childEnv.METRAVEL_METRO_CACHE_DIR).toBe('/b/cache')
      expect(resolveCompilerEnvironment(f.worktree, { ...SSR_ENV, EXPO_PUBLIC_AI_SIMILAR_SOURCE: '' }).fingerprint).not.toBe(a.fingerprint)
      expect(() => resolveCompilerEnvironment(f.worktree, { ...SSR_ENV, EXPO_PUBLIC_E2E_SCREENSHOT_MODE: 'true' }))
        .toThrow('Unapproved ambient compiler override(s): EXPO_PUBLIC_E2E_SCREENSHOT_MODE')
      expect(() => resolveCompilerEnvironment(f.worktree, { ...SSR_ENV, NODE_OPTIONS: SECRET })).toThrow('Unapproved Node/test bootstrap variable(s): NODE_OPTIONS')
      expect(() => resolveCompilerEnvironment(f.worktree, { ...SSR_ENV, EXPO_WEB_BUILD_MINIFY: 'false' })).toThrow('Canonical launcher setting differs')
      for (const key of ['METRAVEL_WEB_OUTPUT', 'EXPO_PUBLIC_WEB_RUNTIME_SSR', 'EXPO_PUBLIC_QUEST_WEB_RUNTIME_SSR']) {
        const env: Record<string, string> = { ...SSR_ENV }
        delete env[key]
        expect(() => resolveCompilerEnvironment(f.worktree, env)).toThrow(`Canonical SSR launcher settings missing or differ: ${key}`)
        expect(() => resolveCompilerEnvironment(f.worktree, { ...env, [key]: 'false' })).toThrow(`Canonical SSR launcher settings missing or differ: ${key}`)
      }
      fs.writeFileSync(path.join(f.worktree, '.env.local'), 'EXPO_PUBLIC_E2E_SCREENSHOT_MODE=true')
      expect(() => resolveCompilerEnvironment(f.worktree, SSR_ENV)).toThrow('forbids dotenv overlay file(s): .env.local')
      fs.rmSync(path.join(f.worktree, '.env.local'))
      const source = fs.readFileSync(path.join(f.worktree, '.env.prod'), 'utf8')
      for (const expression of ['${UNDECLARED_SHELL_VALUE}', '$EXPO_PUBLIC_FIRST$UNDECLARED_SHELL_VALUE',
        '$EXPO_PUBLIC_FIRST$EXPO_PUBLIC_FIRST', '${EXPO_PUBLIC_FIRST:-${UNDECLARED_SHELL_VALUE}}',
        '$EXPO_PUBLIC_FIRST.dotted', '$EXPO_PUBLIC_FIRST-UNDECLARED_SHELL_VALUE', '${EXPO_PUBLIC_FIRST.dotted}']) {
        fs.writeFileSync(path.join(f.worktree, '.env.prod'), source + '\nEXPO_PUBLIC_FIRST=known\nEXPO_PUBLIC_NEW_FEATURE=' + expression + '\n')
        fs.copyFileSync(path.join(f.worktree, '.env.prod'), path.join(f.worktree, '.env'))
        expect(() => resolveCompilerEnvironment(f.worktree, { ...SSR_ENV, UNDECLARED_SHELL_VALUE: SECRET }))
          .toThrow('Dotenv expansion uses an undeclared or ambiguous input: EXPO_PUBLIC_NEW_FEATURE')
      }
      fs.writeFileSync(path.join(f.worktree, '.env.prod'), source + '\nEXPO_PUBLIC_FIRST=known\nEXPO_PUBLIC_NEW_FEATURE=${EXPO_PUBLIC_FIRST}\n')
      fs.copyFileSync(path.join(f.worktree, '.env.prod'), path.join(f.worktree, '.env'))
      expect(resolveCompilerEnvironment(f.worktree, SSR_ENV).childEnv.EXPO_PUBLIC_NEW_FEATURE).toBe('known')
      // Actual installed Expo parser gives identical values and expansion for
      // these two byte-identical non-.local filenames. Production parses only
      // .env.prod, retaining the .env byte identity as a read-only proof.
      const expoEnv = require('@expo/env')
      const working = path.join(f.worktree, '.env')
      const approved = path.join(f.worktree, '.env.prod')
      const before = fs.readFileSync(working)
      const approvedParsed = expoEnv.parseEnvFiles([approved], { systemEnv: { ...SSR_ENV } })
      const workingParsed = expoEnv.parseEnvFiles([working], { systemEnv: { ...SSR_ENV } })
      expect(approvedParsed.files).toEqual([approved])
      expect(workingParsed.files).toEqual([working])
      expect(approvedParsed.env).toEqual(workingParsed.env)
      expect(approvedParsed.sensitiveLoadedKeys).toEqual(workingParsed.sensitiveLoadedKeys)
      expect(approvedParsed.env.EXPO_PUBLIC_NEW_FEATURE).toBe('known')
      expect(fs.readFileSync(working)).toEqual(before)
      expect(fs.readFileSync(approved)).toEqual(before)
      expect(resolveCompilerEnvironment(f.worktree, SSR_ENV).dotenv).toEqual([{ name: '.env', sha256: createHash('sha256').update(before).digest('hex') }])
    } finally { removeDir(f.root) }
  })

})
