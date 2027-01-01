const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')
const { resolveChangedFilesInput } = require('./run-local-selective-checks')
const { PREFLIGHT_SELECTIVE_TESTS_ENV } = require('./pre-push-guards')
const { PUSH_REQUIRED_ENV, PUSH_RANGES_ENV, PREFLIGHT_IDENTITY_ENV, exactPushScope, exactIdentity } = require('./lib/mandatoryRelatedGate')

const { verifyInstalledPatches } = require('./lib/installedPatches')
const { prepareReviewedGuardChildEnvironment } = require('./lib/reviewedNumericOffOnlyCurrentTransition693161').recovery

const CHECKS = [
  {
    name: 'fast-scope-checks',
    scriptPath: 'scripts/run-fast-scope-checks.js',
  },
  {
    name: 'guard-file-complexity-changed',
    scriptPath: 'scripts/guard-file-complexity-changed.js',
  },
  // Остаток единого списка стражей до push (`scripts/pre-push-guards.js`, #3371):
  // весь `npm run lint` и `governance:verify` сверх того, что уже прогнал
  // `fast-scope-checks`, и Jest-тесты, связанные с diff'ом (#3468). Стоит до e2e
  // и не зависит от `PREFLIGHT_SKIP_E2E`.
  {
    name: 'pre-push-guards',
    scriptPath: 'scripts/run-pre-push-guards.js',
  },
  {
    name: 'e2e-changed',
    scriptPath: 'scripts/run-e2e-changed.js',
  },
]

const parseArgs = (argv) => {
  const out = {
    baseRef: '',
    changedFilesFile: '',
    dryRun: false,
    output: 'text',
  }

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (token === '--base-ref' && argv[i + 1]) {
      out.baseRef = String(argv[i + 1]).trim()
      i += 1
      continue
    }
    if (token === '--changed-files-file' && argv[i + 1]) {
      out.changedFilesFile = String(argv[i + 1]).trim()
      i += 1
      continue
    }
    if (token === '--dry-run') {
      out.dryRun = true
      continue
    }
    if (token === '--json') {
      out.output = 'json'
    }
  }

  return out
}

const createChangedFilesTempInput = (changedFiles) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'preflight-checks-'))
  const filePath = path.join(dir, 'changed-files.txt')
  fs.writeFileSync(filePath, [...(changedFiles || []), ''].join('\n'), 'utf8')

  return {
    dir,
    filePath,
  }
}

const removeTempInput = (tempInput) => {
  if (!tempInput?.dir) return
  fs.rmSync(tempInput.dir, { recursive: true, force: true })
}

const buildRunnerArgs = ({ scriptPath, changedFilesFile, dryRun, output }) => {
  const args = [scriptPath, '--changed-files-file', changedFilesFile]
  if (dryRun) args.push('--dry-run')
  if (output === 'json') args.push('--json')
  return args
}

// Pure role selection, not an authentication seam: main derives ordinaryEnv
// through the protected native owner check before invoking any actual child.
const buildDownstreamEnv = ({ scriptPath, parentEnv, ordinaryEnv, selectiveTestsPassed = false, initialIdentity = '' }) => {
  const downstreamEnv = { ...(scriptPath === 'scripts/run-pre-push-guards.js' ? parentEnv : ordinaryEnv), [PREFLIGHT_SELECTIVE_TESTS_ENV]: selectiveTestsPassed ? '1' : '0', [PREFLIGHT_IDENTITY_ENV]: initialIdentity }
  // The actual push identity is runner-only context, not a fixture environment
  // for unrelated fast-scope/E2E checks or their child subprocesses.
  if (scriptPath !== 'scripts/run-pre-push-guards.js') {
    for (const name of [PUSH_REQUIRED_ENV, PUSH_RANGES_ENV, PREFLIGHT_IDENTITY_ENV]) delete downstreamEnv[name]
  }
  return downstreamEnv
}

const runCheck = ({ scriptPath, changedFilesFile, dryRun, output, selectiveTestsPassed, initialIdentity, ordinaryEnv }) => {
  const downstreamEnv = buildDownstreamEnv({ scriptPath, parentEnv: process.env, ordinaryEnv, selectiveTestsPassed, initialIdentity })
  const result = spawnSync(process.execPath, buildRunnerArgs({ scriptPath, changedFilesFile, dryRun, output }), {
    encoding: 'utf8',
    stdio: output === 'json' ? 'pipe' : 'inherit',
    // Шаг `pre-push-guards` не повторяет тесты, которые выполнил `fast-scope-checks` (#3468).
    env: downstreamEnv,
  })

  return {
    status: result.status ?? 1,
    stdout: String(result.stdout || ''),
    stderr: String(result.stderr || ''),
  }
}

const emitJsonSummary = ({ source, changedFiles, checks }) => {
  const payload = {
    contractVersion: 1,
    check: 'preflight-checks',
    source,
    changedFilesScanned: changedFiles.length,
    changedFiles,
    checks: checks.map((check) => ({
      name: check.name,
      payload: JSON.parse(check.result.stdout),
    })),
  }

  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`)
}

const main = () => {
  let tempInput = null

  try {
    const args = parseArgs(process.argv.slice(2))
    if (args.output === 'json' && !args.dryRun) {
      console.error('preflight-checks: --json is supported only with --dry-run.')
      process.exit(2)
    }

    if (!args.dryRun && !verifyInstalledPatches()) {
      process.exitCode = 1
      return
    }

    if (!args.dryRun) {
      const root = path.resolve(__dirname, '..')
      const budget = JSON.parse(fs.readFileSync(path.join(root,'config/bundle-budget.json'),'utf8'))
      if (budget.growthPolicy) {
        const { inspectPortablePolicy } = require('./lib/bundleGrowthPolicy')
        const summaries = inspectPortablePolicy(root,budget)
        for (const row of summaries) {
          console.log(`preflight: growth reference ${row.variant}, ${row.anchor}, expiry in ${row.expiry_days} days (${row.expires_at})`)
          if (row.expiry_days <= 14) console.warn(`preflight: review growth epoch renewal before ${row.expires_at} with node scripts/prepare-bundle-growth-renewal.js --help; reserve does not reset.`)
        }
        // No fresh bundle in this inexpensive preflight; latest canonical report
        // supplies advisory reserve warnings only, never a current pass.
        const archive = path.join(require('./build-lock').resolveLockRoot(root),'.codex-temp','deploy')
        if (fs.existsSync(archive)) {
          const { readReport } = require('./lib/bundleBudgetReport')
          const reports = fs.readdirSync(archive).filter(name=>name.startsWith('bundle-budget-v1-') && name.endsWith('.json'))
            .flatMap(file => {
              try { return [readReport(path.join(archive,file))] } catch { return [] }
            }).filter(report => report.growth?.metrics && Date.now() - Date.parse(report.generated_at) <= 30*86400000
              && Date.parse(report.generated_at) <= Date.now() && summaries.some(row => row.variant === report.growth.variant
                && row.anchor === report.growth.anchor_sha && row.epoch === report.growth.epoch && row.toolchain === report.toolchain.fingerprint))
            .sort((a,b) => Date.parse(b.generated_at)-Date.parse(a.generated_at))
          for (const summary of summaries) {
            const report = reports.find(item => item.growth.variant === summary.variant)
            for (const [metric,row] of Object.entries(report?.growth.metrics ?? {})) {
              if (row.warning) console.warn(`preflight: last canonical measurement ${report.sha.slice(0,9)} ${metric}: ${row.remaining} left; fresh build required.`)
            }
          }
        }
      }
    }

    const input = resolveChangedFilesInput(args)
    tempInput = createChangedFilesTempInput(input.files)
    let initialIdentity = ''
    if (process.env[PUSH_REQUIRED_ENV] === '1' && !args.dryRun) {
      // The exact release snapshot must also precede fast-scope tests that
      // the full related selection later excludes. Dirty local scopes cannot
      // issue a mandatory full receipt even if they become clean mid-run.
      const scope = exactPushScope({ changedFiles: input.files, rangesText: process.env[PUSH_RANGES_ENV] })
      initialIdentity = JSON.stringify(exactIdentity(scope))
    }


    if (args.output !== 'json') {
      console.log(`preflight-checks: source=${input.source}, changed-files=${input.files.length}`)
      if (input.files.length > 0) {
        console.log(`preflight-checks: files=${input.files.join(', ')}`)
      }
    }

    // Headless/CI environments without a browser+ports hang the Playwright
    // e2e step. Allow opting out of just the e2e check (env-gated) so the
    // pre-push hook stays usable headless; default behavior is unchanged.
    const skipE2e = process.env.PREFLIGHT_SKIP_E2E === '1'
    const activeChecks = CHECKS.filter((check) => !(skipE2e && check.name === 'e2e-changed'))
    if (skipE2e && args.output !== 'json') {
      console.log('preflight-checks: PREFLIGHT_SKIP_E2E=1 — skipping e2e-changed (headless)')
    }

    // The true native coordinator retains its original hook context. Other
    // children run with independently authenticated ordinary Git, not a
    // half-native environment after the runner-only range controls are scrubbed.
    const ordinaryEnv = args.dryRun ? process.env : prepareReviewedGuardChildEnvironment(process.env)
    const checks = []
    for (const check of activeChecks) {
      // Only a successful earlier fast step can account for tests excluded
      // from the mandatory full-related invocation.
      const selectiveTestsPassed = checks.some(item => item.name === 'fast-scope-checks' && item.result.status === 0)
      checks.push({
        ...check,
        result: runCheck({
          scriptPath: check.scriptPath,
          changedFilesFile: tempInput.filePath,
          dryRun: args.dryRun,
          output: args.output,
          selectiveTestsPassed,
          initialIdentity,
          ordinaryEnv,
        }),
      })
    }

    const failed = checks.find((check) => check.result.status !== 0)
    if (failed) {
      if (args.output === 'json') {
        if (failed.result.stdout.trim()) process.stdout.write(failed.result.stdout)
        if (failed.result.stderr.trim()) process.stderr.write(failed.result.stderr)
      }
      // Шаги идут все, даже после красного, и вывод упавшего уезжает вверх на
      // сотни строк: без итоговой строки красный preflight выглядит зелёным.
      for (const check of checks.filter((item) => item.result.status !== 0)) {
        console.error(`preflight-checks: FAILED ${check.name} (exit ${check.result.status})`)
      }
      process.exit(failed.result.status)
    }

    if (initialIdentity) {
      const scope = exactPushScope({ changedFiles: input.files, rangesText: process.env[PUSH_RANGES_ENV] })
      if (JSON.stringify(exactIdentity(scope)) !== initialIdentity) {
        throw new Error('mandatory related: source identity changed before pre-push preflight completed')
      }
    }

    if (args.output === 'json') {
      emitJsonSummary({
        source: input.source,
        changedFiles: input.files,
        checks,
      })
    }
  } catch (error) {
    console.error(`preflight-checks: failed: ${String(error.message || error)}`)
    process.exit(1)
  } finally {
    removeTempInput(tempInput)
  }
}

if (require.main === module) {
  main()
}

module.exports = {
  CHECKS,
  parseArgs,
  createChangedFilesTempInput,
  removeTempInput,
  buildRunnerArgs,
  buildDownstreamEnv,
}

