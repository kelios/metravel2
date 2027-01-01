'use strict'

const path = require('node:path')
const fs = require('node:fs')
const { execFileSync, spawnSync } = require('node:child_process')
const { readCommittedAssistantReleaseMode, validateCommittedReleasePolicy, validateCommittedPolicyAt } = require('./lib/granularNumericReleasePolicy')
const { readReport } = require('./lib/bundleBudgetReport')

const root = path.resolve(__dirname, '..')

function checkVariant(report, sha, enabled, requireGrowth = false) {
  const label = enabled ? 'assistant on' : 'assistant off'
  if (report.sha !== sha || report.dirty !== false || !report.build_run_id) {
    throw new Error(`${label}: expected a clean production build of ${sha}`)
  }
  if (report.verdict !== 'pass' || report.measurement_status !== 'complete' || report.errors.length || report.breaches.length) {
    throw new Error(`${label}: bundle budget ${report.verdict} (${report.breaches.map((item) => item.label).join(', ')})`)
  }
  if (requireGrowth && (!require('./lib/bundleBudgetReport').acceptsGrowth(report) || report.growth.variant !== (enabled ? 'assistant-on' : 'assistant-off'))) {
    throw new Error(`${label}: valid enrolled growth-policy verdict required`)
  }
  const eager = report.measurements?.eager
  const screen = eager?.route_variants?.['assistant.html']
  if (eager?.source !== 'html_routes' || eager.status !== 'complete' || !eager.requests_by_route['assistant.html']?.requests ||
      screen?.chunk !== 'AssistantScreen' || screen.emitted !== enabled ||
      !Array.isArray(screen.documents) || !screen.documents.length ||
      !screen.documents.every((html) => html.rendered === enabled && html.initial_script === enabled)) {
    throw new Error(`${label}: /assistant HTML, initial scripts and emitted AssistantScreen chunk do not match the requested variant`)
  }
}

function checkPair(sha, off, on, requireGrowth = false) {
  checkVariant(off, sha, false, requireGrowth)
  checkVariant(on, sha, true, requireGrowth)
  if (off.build_run_id === on.build_run_id || !off.config.fingerprint || !off.toolchain.fingerprint ||
      off.config.fingerprint !== on.config.fingerprint || off.toolchain.fingerprint !== on.toolchain.fingerprint) {
    throw new Error('Expected two distinct production builds with the same budget configuration and toolchain')
  }
}

function checkDisabled(sha, off) {
  // No ON verdict for this source. Still require real current OFF growth and
  // hard-budget evidence, and no emitted/initial/rendered assistant screen.
  checkVariant(off,sha,false,true)
  if (!off.config.fingerprint || !off.toolchain.fingerprint) throw new Error('Expected canonical OFF production context')
}

function buildVariant(sha, enabled) {
  console.log(`Checking ${sha} with assistant ${enabled ? 'on' : 'off'}`)
  // Production-off baseline uses the absent flag, not an injected empty
  // environment key. An .env that actually enables the assistant must fail the
  // off variant assertion rather than compare two unlike compiler contexts.
  const env = { ...process.env, DEPLOY: '0', DEPLOY_QUIET: '1' }
  if (enabled) env.EXPO_PUBLIC_AI_ASSISTANT = '1'
  else delete env.EXPO_PUBLIC_AI_ASSISTANT
  const result = spawnSync('bash', ['scripts/deploy-prod.sh', sha], {
    cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 8 * 1024 * 1024,
    env,
  })
  if (result.stdout) process.stdout.write(result.stdout)
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`Build failed (exit ${result.status ?? result.signal})`)
  // Use only the receipt printed by this invocation. Another process can already
  // have written a newer report for the same SHA after deploy released its lock.
  const receipts = [...result.stdout.matchAll(/^📊 Bundle budget report: (.+)$/gm)]
  if (receipts.length !== 1) throw new Error('Expected one persisted budget report from this build')
  return readReport(receipts[0][1].trim())
}

if (require.main === module) {
  try {
    const args = process.argv.slice(2)
    const reports = args[0] === '--reports'
    if ((reports && ![3,4].includes(args.length)) || (!reports && args.length > 1)) {
      throw new Error('Usage: guard-assistant-bundle-variants.js [revision] | --reports <revision> <off.json> [on.json, required for legacy paired mode]')
    }
    const revision = (reports ? args[1] : args[0]) ?? 'HEAD'
    const sha = execFileSync('git', ['rev-parse', '--verify', '--end-of-options', revision + '^{commit}'], { cwd: root, encoding: 'utf8' }).trim()
    const policy = validateCommittedReleasePolicy(root,sha)
    const mode = readCommittedAssistantReleaseMode(root,sha,policy ? validateCommittedPolicyAt(root,sha) : undefined)
    if (reports && args.length !== (mode === 'disabled' ? 3 : 4)) throw new Error('Report arguments disagree with committed assistant release mode')
    const off = reports ? readReport(args[2]) : buildVariant(sha, false)
    if (mode === 'disabled') {
      checkDisabled(sha,off)
      console.log(`Assistant-disabled OFF bundle passed for ${sha}; ON not built or qualified`)
    } else {
      const on = reports ? readReport(args[3]) : buildVariant(sha, true)
      const budget = path.join(root, 'config/bundle-budget.json')
      const requireGrowth = fs.existsSync(budget) && Boolean(JSON.parse(fs.readFileSync(budget,'utf8')).growthPolicy)
      checkPair(sha, off, on, requireGrowth)
      console.log(`Both assistant bundle variants passed for ${sha}`)
    }
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}

module.exports = { checkPair, checkDisabled }
