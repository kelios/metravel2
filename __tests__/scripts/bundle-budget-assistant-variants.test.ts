import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { copyScriptWithLocalRequires, makeTempDir, removeDir, runIsolatedCli, runIsolatedGit } from './cli-test-utils'

const runner = path.resolve('scripts/guard-assistant-bundle-variants.js')
const { checkPair, checkDisabled } = require(runner)
const guardPath = 'scripts/guard-bundle-budget.js'
const route = '(tabs)/assistant.html'
const screen = 'AssistantScreen-abcdef.js'
const budgets = require('../../config/bundle-budget.json')

// The real guard is now enrolled in the stable production policy. Measure
// synthetic exports in their own clean Git repository, not by weakening the
// guard or presenting fixture measurements as the current checkout's release.
function createGuardFixture(root: string) {
  const repo = makeTempDir('guard-repo-', { root })
  const copied = copyScriptWithLocalRequires(repo, guardPath)
  expect(copied).toEqual(expect.arrayContaining([
    guardPath, 'scripts/lib/bundleBudgetReport.js', 'scripts/lib/bundleBudgetWarnings.js', 'scripts/lib/bundleGrowthPolicy.js',
    'scripts/lib/granularNumericReleasePolicy.js',
  ]))
  const runnerRelative = path.relative(process.cwd(), runner)
  const runnerCopied = copyScriptWithLocalRequires(repo, runnerRelative)
  expect(runnerCopied).toEqual(expect.arrayContaining([
    runnerRelative, 'scripts/lib/bundleBudgetReport.js', 'scripts/lib/bundleBudgetWarnings.js',
  ]))
  fs.copyFileSync(path.resolve('yarn.lock'), path.join(repo, 'yarn.lock'))
  fs.symlinkSync(path.resolve('node_modules'), path.join(repo, 'node_modules'), 'dir')
  fs.writeFileSync(path.join(repo, '.gitignore'), 'node_modules\n')
  const git = (...args: string[]) => runIsolatedGit(args, repo)
  expect(git('init', '-q').status).toBe(0)
  expect(git('add', '--', '.gitignore', 'yarn.lock', ...new Set([...copied, ...runnerCopied])).status).toBe(0)
  expect(git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'isolated guard fixture').status).toBe(0)
  expect(git('status', '--porcelain').stdout).toBe('')
  const policy = require(path.join(repo, 'scripts/lib/granularNumericReleasePolicy.js'))
  const inspectPolicy = (method: 'readStableNumericPolicy' | 'fingerprintReleaseTree') => {
    const result = runIsolatedCli(process.execPath, ['-e',
      'const p=require("./scripts/lib/granularNumericReleasePolicy.js"); console.log(JSON.stringify(p[process.argv[1]](process.cwd())))', method], repo)
    expect(result.status).toBe(0)
    return JSON.parse(result.stdout)
  }
  expect(inspectPolicy('readStableNumericPolicy')).toBeNull()
  return { repo, git, policy, inspectPolicy, guard: path.join(repo, guardPath), runner: path.join(repo, runnerRelative) }
}

// The fixture export has one file without the screen and two with it: the variant may add one.
function makeExport(root: string, enabled: boolean, initial: boolean, maxFiles = 1, maxExtraFiles = 1) {
  const dir = makeTempDir('export-', { root })
  const js = path.join(dir, 'js')
  fs.mkdirSync(js)
  const entry = 'entry-abcdef.js'
  fs.writeFileSync(path.join(js, entry), 'globalThis.boot = true;')
  if (enabled) fs.writeFileSync(path.join(js, screen), 'globalThis.screen = true;')
  const scripts = [entry, ...(initial ? [screen] : [])].map((name) => `<script src="/_expo/static/js/web/${name}" defer></script>`)
  const body = enabled ? '<div data-testid="assistant-screen"></div>' : '<div>Not found</div>'
  fs.writeFileSync(path.join(dir, 'assistant.html'), body + scripts.join(''))
  const config = path.join(dir, 'budget.json')
  fs.writeFileSync(config, JSON.stringify({
    chunks: {}, all: { maxFiles },
    eager: {
      htmlRoutes: true, chunks: [], maxRequests: 29, maxBrotliKB: 600,
      maxRequestsByRoute: { [route]: 10 }, maxBrotliKBByRoute: { [route]: 394.3 },
      routeVariants: { [route]: { ...budgets.eager.routeVariants[route], maxExtraFiles } },
    },
  }))
  return {
    BUNDLE_BUDGET_CONFIG: config, BUNDLE_BUDGET_HTML_DIR: dir, BUNDLE_BUDGET_JS_DIR: js,
    BUNDLE_BUDGET_RUN_ID: (enabled ? 'a' : 'b').repeat(32),
  }
}

function measure(fixture: ReturnType<typeof createGuardFixture>, root: string, enabled: boolean, initial: boolean, maxFiles = 1, maxExtraFiles = 1) {
  const result = runIsolatedCli(process.execPath, [fixture.guard, '--fail', '--json'], fixture.repo,
    makeExport(root, enabled, initial, maxFiles, maxExtraFiles))
  if (!result.stdout.trim()) throw new Error('Synthetic budget guard produced no JSON: ' + result.stderr)
  const report = JSON.parse(result.stdout).diagnostic_report
  expect(report.dirty).toBe(false)
  expect(report.sha).toBe(fixture.git('rev-parse', 'HEAD').stdout.trim())
  return { status: result.status, report }
}

describe('assistant release bundle variants', () => {
  const root = makeTempDir('assistant-variants-')
  let fixture: ReturnType<typeof createGuardFixture>
  beforeAll(() => { fixture = createGuardFixture(root) })
  afterAll(() => removeDir(root))

  it('accepts both measured exports and rejects an ignored flag or an unrelated revision', () => {
    const off = measure(fixture, root, false, false)
    const on = measure(fixture, root, true, true)
    expect([off.status, on.status]).toEqual([0, 0])
    const sha = off.report.sha
    expect(() => checkPair(sha, off.report, on.report)).not.toThrow()
    expect(() => checkPair(sha, off.report, on.report, true)).toThrow('valid enrolled growth-policy verdict required')
    expect(() => checkPair(sha, off.report, off.report)).toThrow('assistant on')
    expect(() => checkPair(sha, on.report, on.report)).toThrow('assistant off')
    expect(() => checkPair(sha, off.report, { ...on.report, sha: '0'.repeat(40) })).toThrow('expected a clean production build')
    const offPath = path.join(root, 'off.json')
    const onPath = path.join(root, 'on.json')
    const missingPath = path.join(root, 'missing.json')
    fs.writeFileSync(offPath, JSON.stringify(off.report))
    fs.writeFileSync(onPath, JSON.stringify(on.report))
    expect(fixture.git('rev-parse', '--verify', sha + '^{commit}').stdout.trim()).toBe(sha)
    expect(runIsolatedCli(process.execPath, [fixture.runner, '--reports', sha, offPath, onPath], fixture.repo))
      .toMatchObject({ status: 0, stdout: expect.stringContaining(`Both assistant bundle variants passed for ${sha}`) })
    expect(fs.existsSync(missingPath)).toBe(false)
    expect(runIsolatedCli(process.execPath, [fixture.runner, '--reports', sha, offPath, missingPath], fixture.repo))
      .toMatchObject({ status: 1, stderr: expect.stringContaining(`ENOENT: no such file or directory, stat '${missingPath}'`) })
  })

  it('requires current OFF growth and never counts a disabled assistant screen', () => {
    const off=measure(fixture,root,false,false).report
    const on=measure(fixture,root,true,true).report
    const offGrowth={...off,growth:{pass:true,variant:'assistant-off'}}
    expect(() => checkDisabled(off.sha,offGrowth)).not.toThrow()
    expect(() => checkDisabled(off.sha,off)).toThrow('valid enrolled growth-policy verdict')
    expect(() => checkDisabled(off.sha,{...on,growth:{pass:true,variant:'assistant-off'}})).toThrow('initial scripts')
    expect(() => checkDisabled('0'.repeat(40),offGrowth)).toThrow('clean production build')
    expect(() => checkDisabled(off.sha,{...offGrowth,verdict:'fail',breaches:[{label:'hard cap'}]})).toThrow('bundle budget fail')
  })

  it('committed first disabled policy invokes only actual OFF and never accepts a supplied ON report', () => {
    const f=createGuardFixture(root)
    const {repo,git,policy,inspectPolicy}=f
    fs.mkdirSync(path.join(repo,'config'),{recursive:true})
    const historicalReferenceSourceSha='4830e7e240e4f717c4659c3f2fe68bfff6221867'
    const historical=runIsolatedGit(['show',`${historicalReferenceSourceSha}:config/granular-numeric-reference.json`],process.cwd())
    expect(historical.status).toBe(0)
    const ref=Buffer.from(historical.stdout,'utf8')
    expect(createHash('sha256').update(ref).digest('hex')).toBe(policy.FIRST_DISABLED_HISTORICAL_REFERENCE)
    const refSha=createHash('sha256').update(ref).digest('hex')
    fs.writeFileSync(path.join(repo,policy.REFERENCE),ref)
    fs.writeFileSync(path.join(repo,policy.ASSISTANT_RELEASE_MODE),JSON.stringify({schema:'reviewed-assistant-release-mode-v1',task:5353,mode:'disabled',reference_sha256:refSha}))
    fs.writeFileSync(path.join(repo,'scripts','deploy-prod.sh'),'echo "$1 $DEPLOY ${EXPO_PUBLIC_AI_ASSISTANT:-off}" >> calls\nexit 42\n')
    expect(git('add','config','scripts').status).toBe(0)
    expect(git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','synthetic disabled declaration').status).toBe(0)
    fs.writeFileSync(path.join(repo,policy.POLICY),JSON.stringify({schema:policy.SCHEMA,task:5353,mode:'stable',release_tree_sha256:inspectPolicy('fingerprintReleaseTree'),reference_sha256:refSha}))
    expect(git('add',policy.POLICY).status).toBe(0)
    expect(git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','synthetic source bind').status).toBe(0)
    const sha=git('rev-parse','HEAD').stdout.trim()
    expect(runIsolatedCli(process.execPath,[f.runner,'--reports',sha,'missing-off','missing-on'],repo)).toMatchObject({status:1,stderr:expect.stringContaining('Report arguments disagree')})
    expect(fs.existsSync(path.join(repo,'calls'))).toBe(false)
    expect(runIsolatedCli(process.execPath,[f.runner,sha],repo,{EXPO_PUBLIC_AI_ASSISTANT:'1'})).toMatchObject({status:1,stderr:expect.stringContaining('Build failed (exit 42)')})
    expect(fs.readFileSync(path.join(repo,'calls'),'utf8').trim()).toBe(`${sha} 0 off`)
  })

  it('never counts a historical aggregate-only bridge reference as a current variant release PASS', () => {
    const off=measure(fixture, root,false,false).report
    const on=measure(fixture, root,true,true).report
    const failed={...on,verdict:'fail',breaches:[{label:'TOTAL (gzip)',actual:100,limit:99,unit:'bytes'}]}
    expect(()=>checkPair(off.sha,{...off,growth:{pass:true,variant:'assistant-off'}},failed,true)).toThrow('assistant on: bundle budget fail')
    expect(()=>checkPair(off.sha,{...off,growth:{pass:true,variant:'assistant-off'}},on,true)).toThrow('valid enrolled growth-policy verdict')
  })

  it('rejects a screen rendered in HTML whose chunk is available only through a later import', () => {
    const off = measure(fixture, root, false, false)
    const orphan = measure(fixture, root, true, false)
    expect(orphan.status).toBe(0)
    expect(() => checkPair(off.report.sha, off.report, orphan.report)).toThrow('initial scripts')
  })

  it.each([false, true])('warns without rejecting the pair when the export with enabled=%s exceeds its file budget', (enabled) => {
    const maxFiles = enabled ? 1 : 0
    const extra = enabled ? 0 : 2
    const off = measure(fixture, root, false, false, maxFiles, extra)
    const on = measure(fixture, root, true, true, maxFiles, extra)
    expect([off.status, on.status]).toEqual([0, 0])
    expect((enabled ? on : off).report.warnings).toEqual([
      { label: 'ALL (files)', actual: maxFiles + 1, limit: maxFiles, unit: 'count' },
    ])
    expect((enabled ? off : on).report.warnings ?? []).toEqual([])
    expect(() => checkPair(off.report.sha, off.report, on.report)).not.toThrow()
  })

  // #3680: all.maxFiles holds the build without the screen; only the build that renders it gets the allowance.
  it('gives the file allowance of the variant to the build with the screen alone', () => {
    const warning = ({ report }: ReturnType<typeof measure>) => report.warnings?.find((item: { label: string }) => item.label === 'ALL (files)')
    // Without the screen the allowance is not spent: one file over all.maxFiles stays a warning.
    expect(warning(measure(fixture, root, false, false, 0, 5))).toMatchObject({ actual: 1, limit: 0 })
    expect(warning(measure(fixture, root, true, true, 1, 1))).toBeUndefined()
    expect(warning(measure(fixture, root, true, true, 1, 0))).toMatchObject({ actual: 2, limit: 1 })
    // The allowance follows the variant choice - chunk emitted and screen in the route HTML - not the script set.
    expect(warning(measure(fixture, root, true, false, 0, 1))).toMatchObject({ actual: 2, limit: 1 })
  })

  it('passes one resolved SHA and DEPLOY=0 to both builds and requires the receipt from each invocation', () => {
    const wrapperFixture = createGuardFixture(root)
    const { repo, git } = wrapperFixture
    const script = wrapperFixture.runner
    fs.writeFileSync(path.join(repo, 'scripts', 'deploy-prod.sh'), [
      'set -eu',
      'echo "$1 $DEPLOY ${EXPO_PUBLIC_AI_ASSISTANT:-off}" >> calls',
      'if [[ ! -e omit || -z "${EXPO_PUBLIC_AI_ASSISTANT:-}" ]]; then',
      '  echo "📊 Bundle budget report: $PWD/${EXPO_PUBLIC_AI_ASSISTANT:-off}.json"',
      'fi',
    ].join('\n'))
    expect(git('add', 'scripts').status).toBe(0)
    expect(git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'wrapper fixture').status).toBe(0)
    const sha = git('rev-parse', 'HEAD').stdout.trim()
    const off = measure(wrapperFixture, root, false, false).report
    const on = measure(wrapperFixture, root, true, true).report
    expect(off.sha).toBe(sha)
    expect(on.sha).toBe(sha)
    fs.writeFileSync(path.join(repo, 'off.json'), JSON.stringify(off))
    fs.writeFileSync(path.join(repo, '1.json'), JSON.stringify(on))
    const run = () => runIsolatedCli(process.execPath, [script, 'HEAD'], repo, { DEPLOY: '1', EXPO_PUBLIC_AI_ASSISTANT: '1' })
    expect(run().status).toBe(0)
    expect(fs.readFileSync(path.join(repo, 'calls'), 'utf8').trim().split('\n')).toEqual([`${sha} 0 off`, `${sha} 0 1`])
    fs.writeFileSync(path.join(repo, 'omit'), '')
    expect(run()).toMatchObject({ status: 1, stderr: expect.stringContaining('Expected one persisted budget report') })
  })

  it('refuses a diagnostic-only run once the actual guard has an enrolled stable policy', () => {
    const enrolled = createGuardFixture(root)
    const { repo, git, policy, inspectPolicy } = enrolled
    const reference = Buffer.from('{"synthetic_fixture":true}\n')
    fs.mkdirSync(path.join(repo, 'config'), { recursive: true })
    fs.writeFileSync(path.join(repo, policy.REFERENCE), reference)
    expect(git('add', policy.REFERENCE).status).toBe(0)
    expect(git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'synthetic reference bytes').status).toBe(0)
    // Only the policy itself is excluded by canonical tree fingerprinting.
    // These are synthetic bytes, not a publication receipt or a replay input.
    fs.writeFileSync(path.join(repo, policy.POLICY), JSON.stringify({
      schema: policy.SCHEMA, task: 5353, mode: 'stable',
      release_tree_sha256: inspectPolicy('fingerprintReleaseTree'),
      reference_sha256: createHash('sha256').update(reference).digest('hex'),
    }))
    expect(git('add', policy.POLICY).status).toBe(0)
    expect(git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'enroll synthetic stable policy').status).toBe(0)
    expect(inspectPolicy('readStableNumericPolicy')).toMatchObject({ mode: 'stable' })
    const result = runIsolatedCli(process.execPath, [enrolled.guard, '--fail', '--json'], repo, makeExport(root, false, false))
    expect(result.status).toBe(1)
    expect(result.stdout.trim()).toBe('')
    expect(result.stderr).toContain('Required stable numeric budget policy unavailable')
    expect(fs.existsSync(path.join(repo, '.codex-temp', 'deploy'))).toBe(false)
  })

  it('runs the paired gate in the full release check', () => {
    const { scripts } = require('../../package.json')
    expect(scripts['release:check']).toContain('&& yarn run guard:bundle-budget:variants')
    expect(scripts['guard:bundle-budget:variants']).toBe('node scripts/guard-assistant-bundle-variants.js')
  })
})
