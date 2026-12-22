import fs from 'node:fs'
import path from 'node:path'
import { makeTempDir, removeDir, runCli, runNodeCli } from './cli-test-utils'

const runner = path.resolve('scripts/guard-assistant-bundle-variants.js')
const { checkPair } = require(runner)
const guard = path.resolve('scripts/guard-bundle-budget.js')
const route = '(tabs)/assistant.html'
const screen = 'AssistantScreen-abcdef.js'
const budgets = require('../../config/bundle-budget.json')

// The fixture export has one file without the screen and two with it: the variant may add one.
function measure(root: string, enabled: boolean, initial: boolean, maxFiles = 1, maxExtraFiles = 1) {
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
  const result = runNodeCli([guard, '--fail', '--json'], {
    BUNDLE_BUDGET_CONFIG: config, BUNDLE_BUDGET_HTML_DIR: dir, BUNDLE_BUDGET_JS_DIR: js,
    BUNDLE_BUDGET_RUN_ID: (enabled ? 'a' : 'b').repeat(32),
  })
  const report = JSON.parse(result.stdout).diagnostic_report
  // The subprocess is measuring a fixture while the reviewed checkout can be dirty.
  return { status: result.status, report: { ...report, dirty: false } }
}

describe('assistant release bundle variants', () => {
  const root = makeTempDir('assistant-variants-')
  afterAll(() => removeDir(root))

  it('accepts both measured exports and rejects an ignored flag or an unrelated revision', () => {
    const off = measure(root, false, false)
    const on = measure(root, true, true)
    expect([off.status, on.status]).toEqual([0, 0])
    const sha = off.report.sha
    expect(() => checkPair(sha, off.report, on.report)).not.toThrow()
    expect(() => checkPair(sha, off.report, on.report, true)).toThrow('valid enrolled growth-policy verdict required')
    expect(() => checkPair(sha, off.report, off.report)).toThrow('assistant on')
    expect(() => checkPair(sha, on.report, on.report)).toThrow('assistant off')
    expect(() => checkPair(sha, off.report, { ...on.report, sha: '0'.repeat(40) })).toThrow('expected a clean production build')
    const offPath = path.join(root, 'off.json')
    fs.writeFileSync(offPath, JSON.stringify(off.report))
    expect(runNodeCli([runner, '--reports', sha, offPath, path.join(root, 'missing.json')]).status).toBe(1)
  })

  it('never counts a historical aggregate-only bridge reference as a current variant release PASS', () => {
    const off=measure(root,false,false).report
    const on=measure(root,true,true).report
    const failed={...on,verdict:'fail',breaches:[{label:'TOTAL (gzip)',actual:100,limit:99,unit:'bytes'}]}
    expect(()=>checkPair(off.sha,{...off,growth:{pass:true,variant:'assistant-off'}},failed,true)).toThrow('assistant on: bundle budget fail')
    expect(()=>checkPair(off.sha,{...off,growth:{pass:true,variant:'assistant-off'}},on,true)).toThrow('valid enrolled growth-policy verdict')
  })

  it('rejects a screen rendered in HTML whose chunk is available only through a later import', () => {
    const off = measure(root, false, false)
    const orphan = measure(root, true, false)
    expect(orphan.status).toBe(0)
    expect(() => checkPair(off.report.sha, off.report, orphan.report)).toThrow('initial scripts')
  })

  it.each([false, true])('fails when the export with enabled=%s exceeds its file budget', (enabled) => {
    const off = measure(root, false, false, enabled ? 1 : 0, 2)
    const on = measure(root, true, true, 1, enabled ? 0 : 1)
    expect([off.status, on.status]).toEqual(enabled ? [0, 1] : [1, 0])
    expect(() => checkPair(off.report.sha, off.report, on.report)).toThrow(/ALL \(files\)/)
  })

  // #3680: all.maxFiles holds the build without the screen; only the build that renders it gets the allowance.
  it('gives the file allowance of the variant to the build with the screen alone', () => {
    const breach = ({ report }: ReturnType<typeof measure>) => report.breaches.find((item: { label: string }) => item.label === 'ALL (files)')
    // Without the screen the allowance is not spent: one file over all.maxFiles stays a breach.
    expect(breach(measure(root, false, false, 0, 5))).toMatchObject({ actual: 1, limit: 0 })
    expect(breach(measure(root, true, true, 1, 1))).toBeUndefined()
    expect(breach(measure(root, true, true, 1, 0))).toMatchObject({ actual: 2, limit: 1 })
    // The allowance follows the variant choice - chunk emitted and screen in the route HTML - not the script set.
    expect(breach(measure(root, true, false, 0, 1))).toMatchObject({ actual: 2, limit: 1 })
  })

  it('passes one resolved SHA and DEPLOY=0 to both builds and requires the receipt from each invocation', () => {
    const repo = makeTempDir('wrapper-', { root })
    const scripts = path.join(repo, 'scripts')
    fs.mkdirSync(scripts)
    const script = path.join(scripts, path.basename(runner))
    fs.copyFileSync(runner, script)
    fs.symlinkSync(path.resolve('scripts/lib'), path.join(scripts, 'lib'), 'dir')
    fs.writeFileSync(path.join(scripts, 'deploy-prod.sh'), [
      'set -eu',
      'echo "$1 $DEPLOY ${EXPO_PUBLIC_AI_ASSISTANT:-off}" >> calls',
      'if [[ ! -e omit || -z "${EXPO_PUBLIC_AI_ASSISTANT:-}" ]]; then',
      '  echo "📊 Bundle budget report: $PWD/${EXPO_PUBLIC_AI_ASSISTANT:-off}.json"',
      'fi',
    ].join('\n'))
    const git = (...args: string[]) => runCli('git', args, { cwd: repo })
    expect(git('init', '-q').status).toBe(0)
    expect(git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture', '--allow-empty').status).toBe(0)
    const sha = git('rev-parse', 'HEAD').stdout.trim()
    for (const enabled of [false, true]) {
      const { report } = measure(root, enabled, enabled)
      fs.writeFileSync(path.join(repo, enabled ? '1.json' : 'off.json'), JSON.stringify({ ...report, sha }))
    }
    const run = () => runNodeCli([script, 'HEAD'], { DEPLOY: '1', EXPO_PUBLIC_AI_ASSISTANT: '1' }, { cwd: repo })
    expect(run().status).toBe(0)
    expect(fs.readFileSync(path.join(repo, 'calls'), 'utf8').trim().split('\n')).toEqual([`${sha} 0 off`, `${sha} 0 1`])
    fs.writeFileSync(path.join(repo, 'omit'), '')
    expect(run()).toMatchObject({ status: 1, stderr: expect.stringContaining('Expected one persisted budget report') })
  })

  it('runs the paired gate in the full release check', () => {
    const { scripts } = require('../../package.json')
    expect(scripts['release:check']).toContain('&& yarn run guard:bundle-budget:variants')
    expect(scripts['guard:bundle-budget:variants']).toBe('node scripts/guard-assistant-bundle-variants.js')
  })
})
