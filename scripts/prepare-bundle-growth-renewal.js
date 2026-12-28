#!/usr/bin/env node
'use strict'

// Read-only. Only a separate, reviewed change may install the proposed pair.
const fs = require('node:fs')
const path = require('node:path')
const { isDeepStrictEqual: equal } = require('node:util')
const { parseCliArgs, runCli, ExpectedFailureError } = require('./lib/cli-contract')
const { resolveLockRoot } = require('./build-lock')
const { shapeContext, browserInputFingerprint } = require('./lib/productionBundleEvidence')
const { validateReport } = require('./lib/bundleBudgetReport')
const { hash, POLICY_PATH, measurementFingerprint } = require('./lib/bundleGrowthPolicy')
const { renewalReceipt, verifyHistory } = require('./lib/bundleGrowthRenewal')
const { verifyAcceptedPublication } = require('./lib/granularNumericPublicationProof')
const { verifyArchiveMeasurements } = require('./lib/reviewedPerformanceBudgetArchive')
const { assertReport } = require('./lib/granularNumericReleaseEvidence')
const CLI_SPEC = {
  name: 'prepare-bundle-growth-renewal',
  usage: 'node scripts/prepare-bundle-growth-renewal.js --off-dry <archive-name> --off-published <archive-name> --on <archive-name> --owner <id> --reviewer <id>',
  flags: Object.fromEntries(['off-dry','off-published','on','owner','reviewer'].map(key => [key, { type: 'string', required: true }])),
}
const check = ok => { if (!ok) throw new ExpectedFailureError('Invalid or unavailable canonical renewal evidence') }
function read(dir, file, max = 4 * 1024 * 1024) {
  const name = path.join(dir, file)
  const stat = fs.lstatSync(name)
  check(stat.isFile() && stat.size > 0 && stat.size <= max && fs.realpathSync(name) === name)
  const bytes = fs.readFileSync(name)
  check(bytes.length === stat.size)
  return bytes
}

function prepareRenewal(root, { offDry, offPublished, on, owner, reviewer }) {
  const canonicalRoot = resolveLockRoot(root)
  const previousBytes = read(root, POLICY_PATH)
  const previous = JSON.parse(previousBytes)
  const budgetBytes = read(root, 'config/bundle-budget.json')
  const budget = JSON.parse(budgetBytes)
  const now = Date.now()
  function load(name, variant, deployed) {
    check(/^[0-9a-f]{40}-[0-9]{8}T[0-9]{9}Z-[0-9]+$/.test(name))
    const dir = path.join(canonicalRoot, '.codex-temp/deploy/bundle-artifacts', name)
    const raw = read(dir, 'manifest.json'), manifest = JSON.parse(raw)
    const bytes = read(dir, 'budget-report.json'), report = validateReport(JSON.parse(bytes))
    const context = shapeContext(manifest.context)
    const source = name.slice(0, 40)
    check(manifest.schema_version === 1 && manifest.contract === context.contract &&
      manifest.reference_eligible === true && manifest.original_exit_code === 0 && equal(manifest.reasons, []) &&
      manifest.source_sha === source && context.source_sha === source && manifest.report_sha256 === hash(bytes) &&
      context.layout.canonical && !context.source_dirty && context.budget_fingerprint === hash(budgetBytes) &&
      context.layout.project_root === context.layout.expected_project_root &&
      context.layout.dependency_root === context.layout.expected_dependency_root && context.node === process.version &&
      context.flags.NODE_ENV === 'production' && context.flags.METRAVEL_WEB_OUTPUT === 'server' &&
      context.flags.EXPO_WEB_BUILD_MINIFY === 'true' && context.flags.EXPO_WEB_BUILD_GENERATE_SOURCE_MAP === 'false' &&
      context.flags.EXPO_PUBLIC_WEB_RUNTIME_SSR === 'true' && context.flags.EXPO_PUBLIC_QUEST_WEB_RUNTIME_SSR === 'true' &&
      context.browser_input_fingerprint === browserInputFingerprint(root, source) && assertReport(report, context) === variant &&
      ['node','zlib','brotli'].every(key => report.toolchain.versions[key] === process.versions[key]))
    const marker = read(dir, 'client/.build-source.json', 4096)
    const { sha, deploy, ok, dirty } = JSON.parse(marker)
    check(sha === source && deploy === deployed && ok === true && dirty === false &&
      manifest.files['.build-source.json'].sha256 === hash(marker))
    const anchor = {
      kind: variant === 'assistant-off' ? 'verified-production' : 'canonical-assistant-probe', variant,
      source_sha: source, run_id: report.build_run_id, generated_at: report.generated_at, reviewed_by: reviewer,
      report_sha256: hash(bytes), manifest_sha256: hash(raw), config_sha256: report.config.fingerprint,
      report_toolchain: report.toolchain.fingerprint, measurement_fingerprint: measurementFingerprint(budget),
      context_toolchain: context.toolchain_fingerprint, compiled_env_fingerprint: context.compiled_env_fingerprint,
      expo_config_fingerprint: context.expo_public_config_fingerprint, source_marker_sha256: hash(marker),
      previous_envelope: previous.anchors[variant].previous_envelope,
    }
    return { dir, manifest, marker, context, report, anchor }
  }
  const dry = load(offDry, 'assistant-off', false)
  const live = load(offPublished, 'assistant-off', true)
  const enabled = load(on, 'assistant-on', false)
  check(['flags','browser_input_fingerprint','toolchain_fingerprint','compiled_env_fingerprint',
    'prod_env_fingerprint','expo_public_config_fingerprint'].every(key => equal(dry.context[key], live.context[key])))
  const observedMarker = read(live.dir, 'published-marker.json', 4096)
  const row = { source_sha: live.report.sha, report_sha256: live.anchor.report_sha256, build_run_id: live.report.build_run_id,
    prepublication_sha256: hash(read(live.dir, 'stable-numeric-prepublication.json')),
    numeric_id_sha256: hash(read(live.dir, 'granular-numeric-id-replay-evidence.json', 8 * 1024 * 1024)),
    graph_sha256: hash(read(live.dir, 'granular-packing-reference.json', 8 * 1024 * 1024)),
    budget_sha256: hash(read(live.dir, 'granular-numeric-budget.json')) }
  const descriptor = { published_log_name: live.manifest.stable_numeric_publication.log_name,
    release_sha: live.report.sha, published_marker_sha256: hash(observedMarker) }
  verifyAcceptedPublication({ canonicalRoot, manifest: live.manifest, context: live.context, report: live.report,
    descriptor, row, archivedMarker: live.marker, observedMarker, requiresMachineProof: true })
  const epoch = [dry, enabled].map(item => item.report.generated_at.slice(0, 10)).sort()[0]
  const anchors = {
    'assistant-off': { ...dry.anchor, epoch, published_report_sha256: row.report_sha256, published_run_id: row.build_run_id,
      live_marker_sha256: hash(observedMarker), published_context_sha256: hash(JSON.stringify(live.manifest.context, null, 2) + '\n') },
    'assistant-on': { ...enabled.anchor, epoch },
  }
  const policy = { schema_version: 1, epoch, maintenance: previous.maintenance, grant_cap: previous.grant_cap, anchors,
    grants: [], renewal: renewalReceipt(previousBytes, anchors, owner, reviewer) }
  verifyHistory(root, policy, { 'assistant-off': dry.report, 'assistant-on': enabled.report }, live.report, now)
  for (const { dir, manifest, report } of [dry, live, enabled]) verifyArchiveMeasurements(dir, manifest, report, budget)
  return policy
}

function main() {
  const args = parseCliArgs(process.argv, CLI_SPEC)
  try {
    console.log(JSON.stringify(prepareRenewal(path.resolve(__dirname, '..'), args), null, 2))
  } catch (error) {
    throw new ExpectedFailureError(error.message.startsWith('Bundle growth renewal:') ? error.message : 'Invalid or unavailable canonical renewal evidence')
  }
}
if (require.main === module) runCli(main, CLI_SPEC)
module.exports = { prepareRenewal }
