'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { readReport } = require('./bundleBudgetReport')
const { shapeContext } = require('./productionBundleEvidence')
const { hash, measurementFingerprint, validateReceipt, reportVariant, POLICY_PATH, LEGACY_BRIDGE_KIND, validateLegacyAggregateBridge } = require('./bundleGrowthPolicy')

const fail = message => { throw new Error(`Bundle growth enrollment: ${message}`) }
function prepareReference({ root, archive, variant, liveMarkerFile, publishedReportFile, publishedContextFile, reviewedBy, legacyAggregateBridge = false, now = Date.now() }) {
  // Read only: enrollment produces a proposed public-safe receipt. The reviewer
  // separately commits the exact report and receipt; never auto-adopt a build.
  const currentPolicyPath = path.join(root, POLICY_PATH)
  const currentPolicy = fs.existsSync(currentPolicyPath) ? JSON.parse(fs.readFileSync(currentPolicyPath,'utf8')) : null
  if (currentPolicy?.anchors?.[variant]) fail('variant already enrolled; reviewed renewal must carry its previous envelope, never replace automatically')
  const reportPath = path.join(archive, 'budget-report.json')
  const manifestBytes = fs.readFileSync(path.join(archive, 'manifest.json'))
  const manifest = JSON.parse(manifestBytes)
  const report = readReport(reportPath)
  if (['node','zlib','brotli'].some(key => (process.versions[key] || null) !== report.toolchain.versions[key])) fail('use the recorded canonical Node/zlib/Brotli runtime, not merely the same Node version')
  const legacyBreaches = legacyAggregateBridge ? validateLegacyAggregateBridge(report,variant) : null
  const reportDigest = hash(fs.readFileSync(reportPath))
  const context = shapeContext(manifest.context)
  if (manifest.schema_version !== 1 || manifest.contract !== context.contract
      || manifest.reference_eligible !== true || manifest.original_exit_code !== (legacyAggregateBridge ? 1 : 0) || manifest.reasons.length
      || manifest.report_sha256 !== reportDigest || manifest.source_sha !== report.sha
      || context.run_id !== report.build_run_id || context.source_sha !== report.sha || context.source_dirty
      || context.budget_fingerprint !== report.config.fingerprint || !context.layout.canonical
      || context.flags.NODE_ENV !== 'production' || context.flags.METRAVEL_WEB_OUTPUT !== 'server'
      || context.flags.EXPO_WEB_BUILD_MINIFY !== 'true' || context.flags.EXPO_WEB_BUILD_GENERATE_SOURCE_MAP !== 'false'
      || context.flags.EXPO_PUBLIC_WEB_RUNTIME_SSR !== 'true' || context.flags.EXPO_PUBLIC_QUEST_WEB_RUNTIME_SSR !== 'true'
      || reportVariant(report) !== variant) fail('artifact provenance is not an eligible reviewed canonical reference')
  if (Date.parse(report.generated_at) < Date.parse(context.captured_at)) fail('report predates build context')
  const files = Object.entries(manifest.files)
  if (!files.length || files.length > 1024) fail('invalid archive file count')
  let bytes = 0
  for (const [relative, expected] of files) {
    if (path.isAbsolute(relative) || relative.includes('\\') || relative.split('/').some(part => !part || part === '..' || part === '.')) fail('unsafe archive path')
    const file = path.join(archive, 'client', relative)
    const stat = fs.lstatSync(file)
    if (!stat.isFile() || stat.isSymbolicLink() || fs.realpathSync(file) !== path.join(fs.realpathSync(archive), 'client', relative)) fail('non-regular archive file')
    bytes += stat.size
    if (bytes > 64 * 1024 * 1024 || stat.size !== expected.raw || hash(fs.readFileSync(file)) !== expected.sha256) fail('archive bytes or hash mismatch')
  }
  for (const [name, size] of Object.entries(report.measurements.files)) {
    if (manifest.files[`_expo/static/js/web/${name}`]?.raw !== size.raw) fail('measured JS does not match archive')
  }
  const JS = files.filter(([name]) => /^_expo\/static\/js\/web\/[^/]+\.js$/.test(name))
  if (JS.length !== Object.keys(report.measurements.files).length) fail('unmeasured archive JS')
  // Reproduce the release guard's actual compressed measurements, not merely
  // trust self-consistent numbers supplied in the report.
  const compressed = require('./compressedSizes').compressedSizesSync(JS.map(([name]) => fs.readFileSync(path.join(archive,'client',name))))
  for (const [index,[name]] of JS.entries()) {
    const expected = report.measurements.files[path.basename(name)]
    if (!expected || expected.gzip !== compressed[index].gzip || expected.brotli !== compressed[index].brotli) fail('archive compression measurement mismatch')
  }
  const assistantDocs = files.filter(([name]) => /(?:^|\/)assistant(?:\/index)?\.html$/.test(name))
  const enabled = variant === 'assistant-on'
  const screenEmitted = JS.some(([name]) => /^AssistantScreen-.*\.js$/.test(path.basename(name)))
  if (!assistantDocs.length || screenEmitted !== enabled || assistantDocs.some(([name]) => {
    const html = fs.readFileSync(path.join(archive,'client',name),'utf8')
    return html.includes('data-testid="assistant-screen"') !== enabled
      || /<script\b[^>]*\bsrc=["'][^"']*\/AssistantScreen-[^"']+\.js(?:\?[^"']*)?["']/i.test(html) !== enabled
  })) fail('public assistant HTML/chunk variant mismatch')
  if (!manifest.files['.build-source.json'] || !manifest.files['index.html']) fail('missing home or public source marker')
  const markerBytes = fs.readFileSync(path.join(archive, 'client/.build-source.json'))
  const marker = JSON.parse(markerBytes)
  if (marker.sha !== report.sha || marker.dirty !== false) fail('public source marker mismatch')
  let publication = {}
  if (variant === 'assistant-off') {
    if (!liveMarkerFile) fail('verified published marker required for ordinary reference')
    const liveBytes = fs.readFileSync(liveMarkerFile)
    const live = JSON.parse(liveBytes)
    if (live.sha !== report.sha || live.dirty !== false || live.deploy !== true || live.ok !== true) fail('published source marker differs from reference')
    if (!publishedReportFile || !publishedContextFile) fail('actual deploy report and context required')
    const published = readReport(publishedReportFile)
    const publishedContextBytes = fs.readFileSync(publishedContextFile)
    const publishedContext = shapeContext(JSON.parse(publishedContextBytes))
    if (published.verdict !== 'pass' || published.measurement_status !== 'complete' || published.dirty !== false
        || published.errors.length || published.breaches.length || published.sha !== report.sha
        || published.build_run_id !== publishedContext.run_id || publishedContext.source_dirty
        || publishedContext.source_sha !== report.sha || !publishedContext.layout.canonical
        || published.config.fingerprint !== report.config.fingerprint || published.toolchain.fingerprint !== report.toolchain.fingerprint
        || JSON.stringify(published.measurements) !== JSON.stringify(report.measurements)
        || ['compiled_env_fingerprint','toolchain_fingerprint','expo_public_config_fingerprint','budget_fingerprint','browser_input_fingerprint','prod_env_fingerprint'].some(key => publishedContext[key] !== context[key])
        || JSON.stringify(publishedContext.flags) !== JSON.stringify(context.flags)) fail('actual published build differs from retained canonical archive')
    publication = { live_marker_sha256: hash(liveBytes), published_report_sha256: hash(fs.readFileSync(publishedReportFile)),
      published_context_sha256: hash(publishedContextBytes), published_run_id: published.build_run_id }
  }
  if (!reviewedBy?.trim()) fail('reviewer required')
  const oldConfig = execFileSync('git', ['show', `${report.sha}:config/bundle-budget.json`], { cwd: root })
  if (hash(oldConfig) !== report.config.fingerprint) fail('source configuration digest mismatch')
  if (legacyAggregateBridge) {
    validateLegacyAggregateBridge(report,variant,JSON.parse(oldConfig))
    const off = currentPolicy?.anchors?.['assistant-off']
    if (Object.hasOwn(JSON.parse(oldConfig),'growthPolicy') || !off || off.source_sha !== report.sha
        || off.config_sha256 !== report.config.fingerprint || off.report_toolchain !== report.toolchain.fingerprint
        || off.context_toolchain !== context.toolchain_fingerprint
        || off.measurement_fingerprint !== measurementFingerprint(JSON.parse(oldConfig))) fail('legacy bridge must match the enrolled ordinary source/config/toolchain')
  }
  const receipt = {
    epoch: currentPolicy?.epoch ?? report.generated_at.slice(0,10),
    kind: legacyAggregateBridge ? LEGACY_BRIDGE_KIND : variant === 'assistant-off' ? 'verified-production' : 'canonical-assistant-probe', variant,
    source_sha: report.sha, run_id: report.build_run_id, generated_at: report.generated_at, reviewed_by: reviewedBy,
    report_sha256: reportDigest, manifest_sha256: hash(manifestBytes), config_sha256: report.config.fingerprint,
    report_toolchain: report.toolchain.fingerprint, measurement_fingerprint: measurementFingerprint(JSON.parse(oldConfig)),
    context_toolchain: context.toolchain_fingerprint, compiled_env_fingerprint: context.compiled_env_fingerprint,
    expo_config_fingerprint: context.expo_public_config_fingerprint, source_marker_sha256: hash(markerBytes),
    ...(legacyAggregateBridge ? { reference_original_exit_code: 1, legacy_aggregate_breaches: legacyBreaches,
      bridge_reason: 'Initial reviewed #5279 migration of superseded aggregate-only failure; all actual hard rows passed' } : {}),
    ...publication,
  }
  validateReceipt(receipt, report, variant, receipt.measurement_fingerprint, now)
  return receipt
}
module.exports = { prepareReference }
