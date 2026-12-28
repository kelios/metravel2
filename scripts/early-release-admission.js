'use strict'

const { spawnSync } = require('node:child_process')
const { PRE_PUSH_GUARDS } = require('./pre-push-guards')

// A deliberately small subset of existing mandatory deterministic guards.
// Source phase uses only builtins and repository files; dependency phase
// uses the installed TypeScript parser but no typecheck, Jest, ESLint,
// Metro, network or production data. Final pre-push remains unchanged.
const PHASES = Object.freeze({
  source: Object.freeze([
    'guard:env-secrets', 'guard:root-scratch-artifacts', 'guard:public-files', 'guard:cli-contract',
  ]),
  dependencies: Object.freeze([
    'guard:metravel-token', 'guard:unimported-modules', 'guard:type-debt',
  ]),
})

const phasesFor = (phase) => {
  if (phase === 'all') return [...PHASES.source, ...PHASES.dependencies]
  if (!Object.hasOwn(PHASES, phase)) throw new Error('early-release-admission: unknown phase ' + phase)
  return [...PHASES[phase]]
}

function inspectAdmissionSource({ cwd, run = spawnSync }) {
  const git = (...args) => {
    const result = run('git', args, { cwd, encoding: 'utf8' })
    if (result.status !== 0) throw new Error('early-release-admission: cannot inspect source (' + args.join(' ') + ')')
    return String(result.stdout || '').trim()
  }
  const sha = git('rev-parse', 'HEAD')
  const tree = git('rev-parse', 'HEAD^{tree}')
  const clean = !git('status', '--porcelain=v1', '--untracked-files=all')
  if (!/^[0-9a-f]{40,64}$/.test(sha) || !/^[0-9a-f]{40,64}$/.test(tree)) {
    throw new Error('early-release-admission: invalid source identity')
  }
  return { sha, tree, clean }
}

function runEarlyReleaseAdmission({
  phase = 'all', requireExact = false, cwd = process.cwd(), run = spawnSync,
  inspect = inspectAdmissionSource, log = console.log, guards = PRE_PUSH_GUARDS,
} = {}) {
  const ids = phasesFor(phase)
  const before = inspect({ cwd, run })
  if (requireExact && !before.clean) throw new Error('early-release-admission: exact release source is not clean')
  for (const id of ids) {
    // Resolve each real script from the existing central pre-push policy.
    // No alternative filter, no allowlist, no output rewriting or bypass.
    const guard = guards.find(item => item.id === id && item.script === id)
    if (!guard) throw new Error('early-release-admission: mandatory guard not found in policy: ' + id)
    const result = run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', guard.script], {
      cwd, stdio: 'inherit', shell: process.platform === 'win32',
    })
    if (result.status !== 0) throw new Error('early-release-admission: FAILED ' + id + ' (exit ' + (result.status ?? 1) + ')')
  }
  const after = inspect({ cwd, run })
  if (before.sha !== after.sha || before.tree !== after.tree || (before.clean && !after.clean)) {
    throw new Error('early-release-admission: source changed during guards')
  }
  if (requireExact && !after.clean) throw new Error('early-release-admission: exact release source is not clean')
  const exact = before.clean && after.clean
  log('early-release-admission: PASS phase=' + phase + ' guards=' + ids.join(',') + ' '
    + (exact ? 'exact sha=' + after.sha + ' tree=' + after.tree : 'working-tree diagnostic (not exact release receipt)'))
  return { exact, phase, guards: ids, sha: after.sha, tree: after.tree }
}

if (require.main === module) {
  try {
    const args = process.argv.slice(2)
    let phase = 'all'
    let requireExact = false
    for (let i = 0; i < args.length; i++) {
      if (args[i] === '--phase' && args[i + 1]) phase = args[++i]
      else if (args[i] === '--require-exact') requireExact = true
      else throw new Error('usage: node scripts/early-release-admission.js [--phase source|dependencies|all] [--require-exact]')
    }
    runEarlyReleaseAdmission({ phase, requireExact })
  } catch (error) {
    console.error(String(error.message || error))
    process.exitCode = 1
  }
}

module.exports = { PHASES, phasesFor, inspectAdmissionSource, runEarlyReleaseAdmission }
