/**
 * #2013: prod rollout in one command. `scripts/deploy-prod.sh` replaces the
 * isolated-worktree recipe an agent used to walk step by step (~6 minutes of
 * turns before the build even started), and `scripts/build-lock.js` now puts
 * the build lock where every worktree of the repository sees it.
 *
 * The wrapper runs for real against a throwaway repository with a bare origin;
 * The expensive export and remote capability are stubs. Fetch, worktree
 * handling, locking, symlinks, logging and cleanup use the shipped code.
 */
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'

import { copyScriptWithLocalRequires, makeTempDir, removeDir, runIsolatedCli } from './cli-test-utils'
import { liveOriginEnv } from './remote-deploy-test-utils'

const { resolveLockRoot } = require('@/scripts/build-lock')

const DEPLOY_SCRIPT = path.resolve(process.cwd(), 'scripts/deploy-prod.sh')
const LEGACY_BUDGET_GUARD_SHA = '91ff3385390eae77d0c42ebf8bd4e084d3d42d43'
const SSR_CAPABILITY = '{"schema_version":2,"available":true,"enabled":true,"quest_web":{"schema_version":2,"builder_schema":2,"refresh_max_age_seconds":10}}'

const GIT_ENV = {
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_AUTHOR_NAME: 'deploy prod test',
  GIT_AUTHOR_EMAIL: 'deploy-prod@test.local',
  GIT_COMMITTER_NAME: 'deploy prod test',
  GIT_COMMITTER_EMAIL: 'deploy-prod@test.local',
}

const BUILD_STUB = [
  '#!/bin/bash',
  'set -euo pipefail',
  '{',
  '  echo "cwd=$(pwd -P)"',
  '  echo "deploy=${DEPLOY:-unset}"',
  '  echo "lock_owned=${MT_BUILD_LOCK_OWNED:-0}"',
  '  [[ -L node_modules ]] && echo "node_modules=symlink"',
  '  [[ -L .env.prod ]] && echo "env_prod=symlink"',
  '  echo "head=$(git rev-parse HEAD)"',
  '  echo "web_output=${METRAVEL_WEB_OUTPUT:-unset}"',
  '  echo "web_runtime_ssr=${EXPO_PUBLIC_WEB_RUNTIME_SSR:-unset}"',
  '  echo "quest_runtime_ssr=${EXPO_PUBLIC_QUEST_WEB_RUNTIME_SSR:-unset}"',
  '  echo "metro_cache=${METRAVEL_METRO_CACHE_DIR:-unset}"',
  '  [[ -n "${STUB_RECORD_RSYNC:-}" ]] && echo "rsync=$(command -v rsync || true)"',
  '  [[ -n "${STUB_RECORD_NODE:-}" ]] && echo "node=$(node -v)"',
  '} > "$STUB_OUT"',
  'if [[ -n "${STUB_COMPETING_SCRIPT:-}" ]]; then',
  '  mkdir -p "$METRAVEL_METRO_CACHE_DIR"',
  '  echo "cache owner" > "$METRAVEL_METRO_CACHE_DIR/marker"',
  '  echo "worktree owner" > worktree-marker',
  '  competitor_status=0',
  '  MT_BUILD_LOCK_OWNED= MT_DEPLOY_WORKTREE_LOCK= STUB_COMPETING_SCRIPT= STUB_OUT="$STUB_OUT.competitor" "$STUB_COMPETING_SCRIPT" || competitor_status=$?',
  '  echo "competitor status: $competitor_status"',
  '  [[ "$(cat worktree-marker)" == "worktree owner" ]]',
  '  [[ "$(cat "$METRAVEL_METRO_CACHE_DIR/marker")" == "cache owner" ]]',
  'fi',
  'echo "▶ stub stage"',
  'echo "noise line"',
  'echo "🧊 Metro: холодный экспорт (-c)"',
  'echo "🧹 Metro: lockfile сменился — чищу кэш выката"',
  'echo "♨️  Metro: тёплый кэш выката (32 МБ)"',
  'echo "📊 Диск прода после выката: занято 84 %, свободно 2300 МБ; static/dist — 655 МБ"',
  'echo "⚠️ На диске прода свободно 1400 МБ — меньше 1536 МБ"',
  'echo "⏱  stub stage: 0 с"',
  'echo "⏱  Время этапов:"',
  'echo "      0 с  stub stage"',
  'if [[ "${STUB_PUBLIC_EVIDENCE:-0}" == "1" ]]; then',
  '  mkdir -p dist/prod/_expo/static/js/web',
  '  printf "module.exports={parseQuestUrlLocale:function(){}};" > dist/prod/_expo/static/js/web/entry-abcdef.js',
  '  printf \'<script src="/_expo/static/js/web/entry-abcdef.js"></script>\' > dist/prod/index.html',
  '  printf \'{"sha":"%s","dirty":false}\' "$(git rev-parse HEAD)" > dist/prod/.build-source.json',
  '  cp .env.prod .env',
  '  export CI=1 NODE_ENV=production EXPO_ENV=prod EXPO_PUBLIC_RNW_SLIM=1 EXPO_WEB_BUILD_MINIFY=true EXPO_WEB_BUILD_GENERATE_SOURCE_MAP=false',
  '  export EXPO_PUBLIC_AI_SIMILAR_SOURCE=static EXPO_PUBLIC_QUEST_LOCALE_HUBS=true',
  '  BUNDLE_BUDGET_RUN_ID="$(node scripts/lib/productionBundleEvidence.js context prod)"',
  '  export BUNDLE_BUDGET_RUN_ID',
  '  BUNDLE_BUDGET_JS_DIR="$PWD/dist/prod/_expo/static/js/web" BUNDLE_BUDGET_HTML_DIR="$PWD/dist/prod" node scripts/guard-bundle-budget.js --fail --report',
  'fi',
  'if [[ "${STUB_BUNDLE_GUARD:-0}" == "1" ]]; then',
  '  mkdir -p .codex-temp/bundle-fixture/js',
  '  printf "a%.0s" {1..200} > .codex-temp/bundle-fixture/js/entry-abcdef.js',
  '  printf \'{"tolerancePct":0,"chunks":{"entry":{"maxRawKB":%s}}}\' "${STUB_BUNDLE_MAX:-1}" > .codex-temp/bundle-fixture/budget.json',
  '  BUNDLE_BUDGET_JS_DIR="$PWD/.codex-temp/bundle-fixture/js" BUNDLE_BUDGET_CONFIG="$PWD/.codex-temp/bundle-fixture/budget.json" node scripts/guard-bundle-budget.js --fail --report',
  'fi',
  'exit "${STUB_EXIT:-0}"',
].join('\n')

const CAPABILITY_STUB = [
  '#!/bin/bash',
  '[[ "${1:-}" == "capability" ]] || exit 99',
  '[[ "${STUB_CAPABILITY_EXIT:-0}" == "0" ]] || exit "$STUB_CAPABILITY_EXIT"',
  'printf \'%s\\n\' "$STUB_CAPABILITY"',
].join('\n')

type Fixture = { root: string; repo: string; worktree: string; stubOut: string }

function runFixtureCli(cwd: string, command: string, args: string[], env: Record<string, string> = {}) {
  // Git hooks may pass a repository-local index and Git directory; HOME stays (#2928).
  return runIsolatedCli(command, args, cwd, { ...GIT_ENV, ...env })
}

function git(cwd: string, args: string[]): string {
  const result = runFixtureCli(cwd, 'git', args)
  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${result.stderr || result.stdout}`)
  }
  return result.stdout.trim()
}

function writeFile(filePath: string, content: string, mode?: number): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, `${content}\n`)
  if (mode) fs.chmodSync(filePath, mode)
}

function makeFixture({ historicalBudgetGuard = false } = {}): Fixture {
  const root = fs.realpathSync(makeTempDir('metravel-deploy-prod-'))
  const origin = path.join(root, 'origin.git')
  const repo = path.join(root, 'repo')

  git(root, ['init', '--bare', '-q', origin])
  git(root, ['init', '-q', repo])
  git(repo, ['checkout', '-q', '-b', 'main'])
  fs.mkdirSync(path.join(repo, 'scripts'), { recursive: true })
  fs.copyFileSync(DEPLOY_SCRIPT, path.join(repo, 'scripts/deploy-prod.sh'))
  // assert-deployable-source.js is the shipped live-revision gate (#3207).
  for (const script of ['assert-deployable-source.js', 'lib/buildStamp.js', 'lib/live-build-source.js', 'guard-bundle-budget.js', 'ensure-node-version.js', 'build-lock.js', 'run-with-build-lock.js', 'run-with-deploy-worktree-lock.py', 'lib/bundleBudgetReport.js', 'lib/bundleGrowthPolicy.js', 'lib/compressedSizes.js', 'lib/eagerRouteVariants.js',
    'lib/webChunkMetadataArtifact.js', 'lib/webChunkMetadataCodec.js', 'lib/webChunkMetadataReplay.js', 'lib/webChunkMetadataRuntime.js', 'lib/webRuntimeBrotli.js', 'lib/productionBundleEvidence.js', 'lib/webCompilerEnvironment.js', 'lib/installedPatches.js', 'lib/metroCacheInputs.js', 'lib/webOutput.js', 'lib/mkpath-rsync.sh', 'lib/select-node.sh', 'lib/release-owner.sh',
    'lib/granularPackingReference.js', 'lib/granularNumericIdEvidence.js', 'lib/granularStableNumericPlan.js',
    'lib/granularNumericReleasePolicy.js', 'lib/reviewedNumericUnpublishedAssignments.js', 'lib/granularNumericReleaseEvidence.js', 'lib/granularPackingReplayReceipt.js']) {
    const target = path.join(repo, 'scripts', script)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.copyFileSync(path.join(process.cwd(), 'scripts', script), target)
  }
  // Preserve the actual current guard and its full local dependency closure;
  // copying a fixed list can accidentally test MODULE_NOT_FOUND instead of the
  // canonical budget policy refusal. The historical guard is restored below.
  copyScriptWithLocalRequires(repo, 'scripts/guard-bundle-budget.js')
  copyScriptWithLocalRequires(repo, 'scripts/lib/productionBundleEvidence.js')
  copyScriptWithLocalRequires(repo, 'scripts/release-queue.js')
  if (historicalBudgetGuard) {
    // These archive-retention scenarios replay the real pre-#5279 legacy
    // guard, not a bypass of today's canonical growth-policy requirement. The
    // fixed 91ff reference must not follow later policy renewals.
    const source = runFixtureCli(process.cwd(),'git',['show',`${LEGACY_BUDGET_GUARD_SHA}:scripts/guard-bundle-budget.js`])
    if (source.status !== 0 || !source.stdout) throw new Error('Legacy budget guard source unavailable')
    fs.writeFileSync(path.join(repo,'scripts/guard-bundle-budget.js'),source.stdout)
  }
  fs.chmodSync(path.join(repo, 'scripts/deploy-prod.sh'), 0o755)
  writeFile(path.join(repo, 'scripts/web-ssr-publication.sh'), CAPABILITY_STUB)
  writeFile(path.join(repo, 'build-prod.sh'), BUILD_STUB, 0o755)
  writeFile(path.join(repo, '.gitignore'), 'node_modules\n.env\n.env.*\n.codex-temp/\ndist/')
  writeFile(path.join(repo, 'package.json'), '{"name":"evidence-fixture","version":"1.0.0","scripts":{}}')
  writeFile(path.join(repo, 'config/bundle-budget.json'), '{"tolerancePct":0,"chunks":{"entry":{"maxRawKB":10}},"eager":{"chunks":["entry"],"htmlRoutes":true}}')
  fs.symlinkSync(path.join(process.cwd(), 'node_modules'), path.join(repo, 'node_modules'), 'dir')
  writeFile(path.join(repo, '.env.prod'), 'APP_ENV=production')
  writeFile(path.join(repo, '.env.deploy'), 'PROD_SSH_USER=stub')
  git(repo, ['add', '-A'])
  git(repo, ['commit', '-q', '-m', 'initial'])
  git(repo, ['remote', 'add', 'origin', origin])
  git(repo, ['push', '-q', 'origin', 'main'])

  return {
    root,
    repo,
    worktree: path.join(root, 'worktrees', 'deploy-prod'),
    stubOut: path.join(root, 'stub-out.txt'),
  }
}

function runDeploy(fixture: Fixture, args: string[], env: Record<string, string> = {}) {
  return runFixtureCli(fixture.repo, 'bash', [path.join(fixture.repo, 'scripts/deploy-prod.sh'), ...args], {
    DEPLOY: '0',
    STUB_OUT: fixture.stubOut,
    STUB_CAPABILITY: SSR_CAPABILITY,
    ...env,
  })
}

// What a real rollout touches besides the build: the production checkout over
// ssh, the backend SSR capability and the final live check. Committed and
// pushed, so the deployed commit is a descendant of the fixture's first one.
function addDeployStubs(fixture: Fixture): Record<string, string> {
  const bin = path.join(fixture.root, 'bin')
  writeFile(path.join(bin, 'ssh'), '#!/bin/bash\nprintf \'%s\' "$STUB_SSH_STATUS"', 0o755)
  // #3416: the rollout needs GNU rsync (`--mkpath`); the stub answers `--help` like it unless told otherwise,
  // so the suite does not depend on which rsync the machine has first in PATH (macOS ships openrsync).
  writeFile(path.join(bin, 'rsync'), '#!/bin/bash\nprintf \'%s\\n\' "${STUB_RSYNC_HELP-rsync  version 3.5.2 --mkpath}"', 0o755)
  writeFile(path.join(fixture.repo, 'scripts/deploy-target.sh'),
    'PROD_SSH_TARGET=stub@host\nPROD_REMOTE_DIR=/srv/stub\nrequire_deploy_target() { :; }')
  writeFile(path.join(fixture.repo, 'scripts/web-ssr-publication.sh'), CAPABILITY_STUB)
  writeFile(path.join(fixture.repo, 'scripts/verify-live-release.sh'), 'echo "✅ stub live check $1"')
  fs.copyFileSync(path.join(process.cwd(), 'scripts/lib/webOutput.js'), path.join(fixture.repo, 'scripts/lib/webOutput.js'))
  git(fixture.repo, ['add', 'scripts'])
  git(fixture.repo, ['commit', '-q', '-m', 'deploy guards'])
  git(fixture.repo, ['push', '-q', 'origin', 'main'])
  return { DEPLOY: '1', PATH: `${bin}:${process.env.PATH}`, STUB_SSH_STATUS: '', STUB_CAPABILITY: SSR_CAPABILITY }
}

function readStubOut(fixture: Fixture): Record<string, string> {
  return Object.fromEntries(
    fs
      .readFileSync(fixture.stubOut, 'utf8')
      .trim()
      .split('\n')
      .map((line) => line.split('=') as [string, string]),
  )
}

function worktreeCount(fixture: Fixture): number {
  return git(fixture.repo, ['worktree', 'list', '--porcelain'])
    .split('\n')
    .filter((line) => line.startsWith('worktree ')).length
}

function siblingClone(fixture: Fixture): Fixture {
  const repo = path.join(fixture.root, 'sibling')
  git(fixture.root, ['clone', '-q', '-b', 'main', path.join(fixture.root, 'origin.git'), repo])
  return { ...fixture, repo, stubOut: path.join(fixture.root, 'sibling-out.txt') }
}

describe('build lock root', () => {
  it('resolves to the main checkout from any of its worktrees', () => {
    const fixture = makeFixture()
    try {
      const worktree = path.join(fixture.root, 'side')
      git(fixture.repo, ['worktree', 'add', '--detach', '-q', worktree, 'HEAD'])

      expect(fs.realpathSync(resolveLockRoot(worktree))).toBe(fixture.repo)
      expect(fs.realpathSync(resolveLockRoot(fixture.repo))).toBe(fixture.repo)
      expect(resolveLockRoot(fixture.root)).toBe(fixture.root)
    } finally {
      removeDir(fixture.root)
    }
  })
})

describe('scripts/deploy-prod.sh', () => {
  const retainedManifest = (fixture: Fixture, sha: string) => {
    const root = path.join(fixture.repo, '.codex-temp/deploy/bundle-artifacts')
    const directory = fs.readdirSync(root).find((name) => name.startsWith(`${sha}-`))!
    const file = path.join(root, directory, 'manifest.json')
    return { file, value: JSON.parse(fs.readFileSync(file, 'utf8')) }
  }

  it('keeps historical measurement and publishing on one fixed owned root/shared dependencies across different SHAs', () => {
    const fixture = makeFixture({ historicalBudgetGuard: true })
    try {
      const live = git(fixture.repo, ['rev-parse', 'HEAD'])
      const deployEnv = addDeployStubs(fixture)
      const measured = git(fixture.repo, ['rev-parse', 'HEAD'])
      const ssr = { METRAVEL_WEB_OUTPUT: 'server', EXPO_PUBLIC_WEB_RUNTIME_SSR: 'true', EXPO_PUBLIC_QUEST_WEB_RUNTIME_SSR: 'true', STUB_PUBLIC_EVIDENCE: '1', RETAIN_BUNDLE_EVIDENCE: '1' }
      const measure = runDeploy(fixture, [measured], { ...ssr, STUB_SSH_STATUS: ' M forbidden' })
      expect(measure.status).toBe(0)
      expect(measure.stdout).toContain('Backend SSR')
      expect(measure.stdout).not.toContain('stub live check')
      expect(readStubOut(fixture)).toMatchObject({ cwd: fixture.worktree, deploy: '0', lock_owned: '1' })
      const before = retainedManifest(fixture, measured).value
      expect(before).toMatchObject({ reference_eligible: true, original_exit_code: 0, source_sha: measured })
      const logDirectory = path.join(fixture.repo, '.codex-temp/deploy')
      const logName = fs.readdirSync(logDirectory).find((name) => name.startsWith(`prod-${measured.slice(0, 9)}-`) && name.endsWith('.log'))!
      const finalLog = fs.readFileSync(path.join(logDirectory, logName))
      expect(finalLog.length).toBeGreaterThan(before.log_prefix.bytes)
      expect(crypto.createHash('sha256').update(finalLog.subarray(0, before.log_prefix.bytes)).digest('hex')).toBe(before.log_prefix.sha256)
      expect(fs.existsSync(fixture.worktree)).toBe(false)
      writeFile(path.join(fixture.repo, 'later.txt'), 'next revision')
      git(fixture.repo, ['add', 'later.txt'])
      git(fixture.repo, ['commit', '-qm', 'next revision'])
      git(fixture.repo, ['push', '-q', 'origin', 'main'])
      const published = git(fixture.repo, ['rev-parse', 'HEAD'])
      const publish = runDeploy(fixture, [published], { ...deployEnv, ...ssr, ...liveOriginEnv(fixture.root, live) })
      expect(publish.status).toBe(0)
      expect(publish.stdout).toContain('stub live check')
      expect(readStubOut(fixture)).toMatchObject({ cwd: fixture.worktree, deploy: '1', lock_owned: '1' })
      const after = retainedManifest(fixture, published).value
      expect(after.reference_eligible).toBe(true)
      expect(after.context.layout).toEqual(before.context.layout)
      expect(after.context.layout).toMatchObject({ project_root: fixture.worktree,
        canonical_root: fixture.repo, dependency_root: fs.realpathSync(path.join(fixture.repo, 'node_modules')), canonical: true })
      expect(fs.existsSync(fixture.worktree)).toBe(false)
      expect(worktreeCount(fixture)).toBe(1)
    } finally { removeDir(fixture.root) }
  })

  it('rejects a current canonical export without an enrolled growth policy and cannot retain it as an eligible reference', () => {
    const fixture = makeFixture()
    try {
      const sha=git(fixture.repo,['rev-parse','HEAD'])
      const result=runDeploy(fixture,[sha],{
        METRAVEL_WEB_OUTPUT:'server',EXPO_PUBLIC_WEB_RUNTIME_SSR:'true',EXPO_PUBLIC_QUEST_WEB_RUNTIME_SSR:'true',
        STUB_PUBLIC_EVIDENCE:'1',RETAIN_BUNDLE_EVIDENCE:'1'
      })
      expect(result.status).toBe(1)
      expect(result.stdout+result.stderr).toContain('reviewed growth policy reference is missing')
      const {value,file}=retainedManifest(fixture,sha)
      expect(value.original_exit_code).toBe(1)
      expect(value.reference_eligible).toBe(false)
      expect(value.reasons).toContain('Complete matching budget report unavailable')
      expect(value.metrics.home_full).toBeNull()
      expect(JSON.parse(fs.readFileSync(path.join(path.dirname(file),'budget-report.json'),'utf8'))).toMatchObject({
        verdict:'error',measurement_status:'unavailable',measurements:null
      })
      expect(fs.existsSync(fixture.worktree)).toBe(false)
    } finally {removeDir(fixture.root)}
  })

  it('checks exact legacy, bound, unbound and deleted numeric policy revisions before worktree or build (#5375)', () => {
    const fixture = makeFixture()
    try {
      const legacy = git(fixture.repo, ['rev-parse', 'HEAD'])
      const legacyResult = runDeploy(fixture, [legacy], { STUB_EXIT: '73' })
      expect(legacyResult.status).toBe(73)
      expect(readStubOut(fixture)).toMatchObject({ head: legacy })
      fs.unlinkSync(fixture.stubOut)

      // Synthetic enrollment only in this throwaway repository; the real
      // canonical allocator and its proof gates are not simulated as a pass.
      const descriptor = path.join(fixture.repo, 'config/granular-numeric-reference.json')
      const policy = 'config/granular-numeric-policy.json'
      writeFile(descriptor, '{"fixture":true}')
      git(fixture.repo, ['add', 'config/granular-numeric-reference.json'])
      git(fixture.repo, ['commit', '-qm', 'fixture descriptor'])
      const fingerprint = runFixtureCli(fixture.repo, process.execPath, ['-e',
        'console.log(require("./scripts/lib/granularNumericReleasePolicy").fingerprintReleaseTree(process.cwd()))'])
      expect(fingerprint.status).toBe(0)
      writeFile(path.join(fixture.repo, policy), JSON.stringify({
        schema: 'reviewed-stable-numeric-release-v1', task: 5353, mode: 'stable',
        release_tree_sha256: fingerprint.stdout.trim(),
        reference_sha256: crypto.createHash('sha256').update(fs.readFileSync(descriptor)).digest('hex'),
      }))
      git(fixture.repo, ['add', policy])
      git(fixture.repo, ['commit', '-qm', 'fixture active policy'])
      git(fixture.repo, ['push', '-q', 'origin', 'main'])
      const bound = git(fixture.repo, ['rev-parse', 'HEAD'])
      const boundResult = runDeploy(fixture, [bound], { STUB_EXIT: '73' })
      expect(boundResult.status).toBe(73)
      expect(readStubOut(fixture)).toMatchObject({ head: bound })
      fs.unlinkSync(fixture.stubOut)

      // A stale foreign directory proves even worktree cleanup/setup has not
      // run; the capability/build stubs would not be allowed to touch it.
      const sentinel = path.join(fixture.worktree, 'foreign-owner')
      writeFile(sentinel, 'not ours')
      const expectEarlyRefusal = (sha: string) => {
        const result = runDeploy(fixture, [sha], { STUB_CAPABILITY_EXIT: '99' })
        expect(result.status).toBe(1)
        expect(result.stdout + result.stderr).toContain('Unverified stable numeric release policy')
        expect(result.stdout + result.stderr).toContain('отказ до сборки')
        expect(result.stdout + result.stderr).toContain('docs/GRANULAR_NUMERIC_RELEASE.md')
        expect(result.stdout + result.stderr).not.toContain('stub stage')
        expect(fs.readFileSync(sentinel, 'utf8')).toBe('not ours\n')
        expect(fs.existsSync(fixture.stubOut)).toBe(false)
        expect(worktreeCount(fixture)).toBe(1)
      }
      writeFile(path.join(fixture.repo, 'unrelated.md'), 'new source')
      git(fixture.repo, ['add', 'unrelated.md'])
      git(fixture.repo, ['commit', '-qm', 'unbound even for documentation'])
      git(fixture.repo, ['push', '-q', 'origin', 'main'])
      expectEarlyRefusal(git(fixture.repo, ['rev-parse', 'HEAD']))

      git(fixture.repo, ['rm', '-q', policy])
      git(fixture.repo, ['commit', '-qm', 'deleted enrollment cannot restore legacy'])
      git(fixture.repo, ['push', '-q', 'origin', 'main'])
      expectEarlyRefusal(git(fixture.repo, ['rev-parse', 'HEAD']))
    } finally { removeDir(fixture.root) }
  })

  it('reports missing v2 archive and skipped bound release before worktree or build (#5375)', () => {
    const fixture = makeFixture()
    try {
      const descriptor = "config/granular-numeric-reference.json"
      const policy = "config/granular-numeric-policy.json"
      const bind = () => {
        const fingerprint = runFixtureCli(fixture.repo, process.execPath, ["-e",
          'console.log(require("./scripts/lib/granularNumericReleasePolicy").fingerprintReleaseTree(process.cwd()))'])
        expect(fingerprint.status).toBe(0)
        writeFile(path.join(fixture.repo, policy), JSON.stringify({
          schema: "reviewed-stable-numeric-release-v1", task: 5353, mode: "stable",
          release_tree_sha256: fingerprint.stdout.trim(),
          reference_sha256: crypto.createHash("sha256").update(fs.readFileSync(path.join(fixture.repo, descriptor))).digest("hex"),
        }))
        git(fixture.repo, ["add", policy])
        git(fixture.repo, ["commit", "-qm", "bind fixture only"])
        return git(fixture.repo, ["rev-parse", "HEAD"])
      }
      writeFile(path.join(fixture.repo, descriptor), JSON.stringify({fixture: true}))
      git(fixture.repo, ["add", descriptor])
      git(fixture.repo, ["commit", "-qm", "fixture descriptor"])
      const prior = bind()
      const previous_reference_sha256 = crypto.createHash("sha256").update(fs.readFileSync(path.join(fixture.repo, descriptor))).digest("hex")
      // Synthetic metadata tests necessary prerequisites, never archive acceptance.
      writeFile(path.join(fixture.repo, descriptor), JSON.stringify({
        schema: "reviewed-stable-numeric-lineage-v2", release_sha: prior, previous_reference_sha256,
        published_log_name: `prod-${prior.slice(0,9)}-20260101T000000Z.log`,
        variants: Object.fromEntries(["assistant-off", "assistant-on"].map((variant,i) => [variant, {
          source_sha: prior, archive: `${prior}-20260101T000000000Z-${i+1}`,
        }])),
      }))
      git(fixture.repo, ["add", descriptor])
      git(fixture.repo, ["commit", "-qm", "fixture lineage"])
      const candidate = bind()
      git(fixture.repo, ["push", "-q", "origin", "main"])
      const sentinel = path.join(fixture.worktree, "unrelated-owner")
      writeFile(sentinel, "preserve")
      const refuse = (sha: string, expected: string) => {
        const result = runDeploy(fixture, [sha], { STUB_CAPABILITY_EXIT: "99" })
        expect(result.status).toBe(1)
        expect(result.stdout + result.stderr).toContain(expected)
        expect(result.stdout + result.stderr).not.toContain("stub stage")
        expect(fs.readFileSync(sentinel, "utf8")).toBe("preserve\n")
        expect(fs.existsSync(fixture.stubOut)).toBe(false)
        expect(worktreeCount(fixture)).toBe(1)
      }
      refuse(candidate, `[MISSING_ARCHIVE ${prior.slice(0,9)} assistant-off]`)
      writeFile(path.join(fixture.repo, "new-source.txt"), "new tree")
      git(fixture.repo, ["add", "new-source.txt"])
      git(fixture.repo, ["commit", "-qm", "same descriptor source change"])
      const skipped = bind()
      git(fixture.repo, ["push", "-q", "origin", "main"])
      refuse(skipped, `[SKIPPED_BOUND ${candidate.slice(0,9)}]`)
    } finally { removeDir(fixture.root) }
  })

  it('refuses an actual enrolled stable numeric policy without canonical prepublication context', () => {
    const fixture = makeFixture()
    try {
      // Only the isolated fixture repository has this synthetic enrollment.
      const descriptor = path.join(fixture.repo, 'config/granular-numeric-reference.json')
      writeFile(descriptor, '{"fixture":true}')
      git(fixture.repo, ['add', 'config/granular-numeric-reference.json'])
      git(fixture.repo, ['commit', '-qm', 'fixture descriptor'])
      const fingerprint = runFixtureCli(fixture.repo, process.execPath, ['-e',
        'console.log(require("./scripts/lib/granularNumericReleasePolicy").fingerprintReleaseTree(process.cwd()))'])
      expect(fingerprint.status).toBe(0)
      const releaseTree = fingerprint.stdout.trim()
      expect(releaseTree).toMatch(/^[a-f0-9]{64}$/)
      writeFile(path.join(fixture.repo, 'config/granular-numeric-policy.json'), JSON.stringify({
        schema: 'reviewed-stable-numeric-release-v1', task: 5353, mode: 'stable',
        release_tree_sha256: releaseTree,
        reference_sha256: crypto.createHash('sha256').update(fs.readFileSync(descriptor)).digest('hex'),
      }))
      git(fixture.repo, ['add', 'config/granular-numeric-policy.json'])
      git(fixture.repo, ['commit', '-qm', 'fixture active policy'])
      const result = runFixtureCli(fixture.repo, process.execPath, [
        'scripts/lib/granularNumericReleaseEvidence.js',
        path.join(fixture.repo, 'dist/prod'),
        path.join(fixture.repo, '.codex-temp/deploy/ssr-release/client'),
      ])
      expect(result.status).toBe(1)
      expect(result.stderr).toContain('Required stable numeric prepublication evidence unavailable or mismatched: CONTEXT')
      expect(fs.existsSync(path.join(fixture.repo, '.codex-temp/deploy'))).toBe(false)
    } finally { removeDir(fixture.root) }
  })

  it('rejects a current canonical wrapper selecting a fixture budget instead of the committed policy', () => {
    const fixture=makeFixture()
    try {
      const result=runDeploy(fixture,[],{STUB_BUNDLE_GUARD:'1',STUB_BUNDLE_MAX:'1'})
      expect(result.status).toBe(1)
      expect(result.stdout+result.stderr).toContain('canonical build selected alternate budget config')
      expect(fs.existsSync(fixture.worktree)).toBe(false)
    } finally {removeDir(fixture.root)}
  })

  it('checks the requested revision using the current operator before capability or build', () => {
    const fixture = makeFixture()
    try {
      const initial = git(fixture.repo, ['rev-parse', 'HEAD'])
      const checker = 'scripts/lib/installedPatches.js'
      git(fixture.repo, ['rm', checker])
      writeFile(path.join(fixture.repo, 'patches/missing-pkg+1.0.0.patch'), '')
      writeFile(path.join(fixture.repo, 'yarn.lock'), 'missing-pkg@1.0.0:\n  version "1.0.0"')
      git(fixture.repo, ['add', 'patches', 'yarn.lock'])
      git(fixture.repo, ['commit', '-qm', 'target with a stale dependency and no checker'])
      const stale = git(fixture.repo, ['rev-parse', 'HEAD'])
      git(fixture.repo, ['restore', '--source', initial, '--staged', '--worktree', checker])
      git(fixture.repo, ['rm', 'patches/missing-pkg+1.0.0.patch'])
      git(fixture.repo, ['commit', '-qm', 'current operator and dependencies'])

      const result = runDeploy(fixture, [stale])
      expect(result.status).toBe(1)
      expect(result.stdout).toContain('missing-pkg (patches/missing-pkg+1.0.0.patch)')
      expect(result.stdout).toContain('yarn install --frozen-lockfile')
      expect(result.stdout).not.toContain('✅ Backend SSR')
      expect(fs.existsSync(fixture.stubOut)).toBe(false)

      const recovery = result.stdout.split('\n').find((line) => line.startsWith('cd ') && line.includes('yarn install --frozen-lockfile'))
      expect(recovery).toBeDefined()
      const bin = path.join(fixture.root, 'bin')
      writeFile(path.join(bin, 'yarn'), '#!/bin/sh\ntest "$*" = "install --frozen-lockfile" && git rev-parse HEAD > node_modules/installed-from', 0o755)
      const recovered = runFixtureCli(fixture.root, 'sh', ['-c', recovery!], { PATH: `${bin}:${process.env.PATH}` })
      expect(recovered.status).toBe(0)
      expect(fs.readFileSync(path.join(fixture.repo, 'node_modules/installed-from'), 'utf8').trim()).toBe(stale)
      expect(git(fixture.repo, ['rev-parse', 'HEAD'])).not.toBe(stale)
    } finally { removeDir(fixture.root) }
  })

  it('retains a complete real historical budget failure by default before cleanup and preserves exit 1', () => {
    const fixture = makeFixture({ historicalBudgetGuard: true })
    try {
      writeFile(path.join(fixture.repo, 'config/bundle-budget.json'), '{"tolerancePct":0,"chunks":{"entry":{"maxRawKB":10,"maxBrotliBytes":0}},"eager":{"chunks":["entry"],"htmlRoutes":true}}')
      git(fixture.repo, ['add', 'config/bundle-budget.json'])
      git(fixture.repo, ['commit', '-qm', 'strict fixture cap'])
      git(fixture.repo, ['push', '-q', 'origin', 'main'])
      const sha = git(fixture.repo, ['rev-parse', 'HEAD'])
      const result = runDeploy(fixture, [sha], { STUB_PUBLIC_EVIDENCE: '1', METRAVEL_WEB_OUTPUT: 'server', EXPO_PUBLIC_WEB_RUNTIME_SSR: 'true', EXPO_PUBLIC_QUEST_WEB_RUNTIME_SSR: 'true' })
      expect(result.status).toBe(1)
      const { file, value } = retainedManifest(fixture, sha)
      expect(value).toMatchObject({ reference_eligible: true, original_exit_code: 1, reasons: [] })
      const report = JSON.parse(fs.readFileSync(path.join(path.dirname(file), 'budget-report.json'), 'utf8'))
      expect(report).toMatchObject({ verdict: 'fail', measurement_status: 'complete', errors: [] })
      expect(report.breaches.length).toBeGreaterThan(0)
      expect(result.stdout).not.toContain('stub live check')
      expect(fs.existsSync(fixture.worktree)).toBe(false)
    } finally { removeDir(fixture.root) }
  })

  it('keeps unavailable evidence ineligible and preserves the original build failure', () => {
    const fixture = makeFixture()
    try {
      const sha = git(fixture.repo, ['rev-parse', 'HEAD'])
      const result = runDeploy(fixture, [sha], { STUB_EXIT: '7' })
      expect(result.status).toBe(7)
      expect(retainedManifest(fixture, sha).value).toMatchObject({ reference_eligible: false, original_exit_code: 7 })
      expect(fs.existsSync(fixture.worktree)).toBe(false)
    } finally { removeDir(fixture.root) }
  })

  it('keeps both canonical launchers executable', () => {
    for (const file of ['build-prod.sh', 'scripts/deploy-prod.sh']) {
      expect(fs.statSync(path.resolve(file)).mode & 0o111).toBe(0o111)
    }
  })

  it('builds the named commit in the fixed isolated worktree and removes it afterwards', () => {
    const fixture = makeFixture()
    try {
      const first = git(fixture.repo, ['rev-parse', 'HEAD'])
      writeFile(path.join(fixture.repo, 'later.txt'), 'later')
      git(fixture.repo, ['add', 'later.txt'])
      git(fixture.repo, ['commit', '-q', '-m', 'later'])
      git(fixture.repo, ['push', '-q', 'origin', 'main'])

      const result = runDeploy(fixture, [first])

      expect(result.status).toBe(0)
      expect(readStubOut(fixture)).toEqual({
        cwd: fixture.worktree,
        deploy: '0',
        lock_owned: '1',
        node_modules: 'symlink',
        env_prod: 'symlink',
        head: first,
        // Both production wrapper modes use the same capability-backed inputs.
        web_output: 'server',
        web_runtime_ssr: 'true',
        quest_runtime_ssr: 'true',
        // The Metro transform cache outlives the removed worktree (#2982).
        metro_cache: path.join(fixture.root, 'worktrees', 'deploy-prod-metro-cache'),
      })
      expect(result.stdout).toContain(`🚀 Прод-выкат ${first.slice(0, 9)}`)
      expect(result.stdout).toContain('noise line')
      expect(result.stdout).toMatch(/⏱ {2}Выкат целиком: \d+ с, код выхода 0 \(полный лог: \.codex-temp\/deploy\/prod-/)
      expect(fs.existsSync(fixture.worktree)).toBe(false)
      expect(worktreeCount(fixture)).toBe(1)

      const logs = fs.readdirSync(path.join(fixture.repo, '.codex-temp/deploy'))
      expect(logs).toHaveLength(1)
      const log = fs.readFileSync(path.join(fixture.repo, '.codex-temp/deploy', logs[0]), 'utf8')
      expect(log).toContain('noise line')
      // The log holds the whole rollout, not only build-prod.sh (#2942).
      expect(log.startsWith(`🚀 Прод-выкат ${first.slice(0, 9)}`)).toBe(true)
      expect(log.trimEnd().split('\n').at(-1)).toMatch(/^⏱ {2}Выкат целиком: \d+ с, код выхода 0$/)
    } finally {
      removeDir(fixture.root)
    }
  })

  it.each(['0', '1'])('uses capability-backed SSR inputs for DEPLOY=%s despite conflicting caller inputs (#3433)', (deploy) => {
    const fixture = makeFixture()
    try {
      const live = git(fixture.repo, ['rev-parse', 'HEAD'])
      const deployEnv = addDeployStubs(fixture)
      const sha = git(fixture.repo, ['rev-parse', 'HEAD'])
      const result = runDeploy(fixture, [sha], {
        ...deployEnv, ...liveOriginEnv(fixture.root, live), DEPLOY: deploy,
        METRAVEL_WEB_OUTPUT: 'static', EXPO_PUBLIC_WEB_RUNTIME_SSR: 'false', EXPO_PUBLIC_QUEST_WEB_RUNTIME_SSR: 'false',
        STUB_SSH_STATUS: deploy === '0' ? ' M must-not-be-read' : '',
      })
      expect(result.status).toBe(0)
      expect(readStubOut(fixture)).toMatchObject({ head: sha, deploy, web_output: 'server', web_runtime_ssr: 'true', quest_runtime_ssr: 'true' })
      expect(result.stdout.includes('stub live check')).toBe(deploy === '1')
      expect(result.stdout.includes('Прод-чекаут бэкенда чистый')).toBe(deploy === '1')
      expect(fs.existsSync(fixture.worktree)).toBe(false)
    } finally { removeDir(fixture.root) }
  })

  it('runs the post-deploy site watch after the live check as a report only (#3249)', () => {
    const fixture = makeFixture()
    try {
      const live = git(fixture.repo, ['rev-parse', 'HEAD'])
      writeFile(path.join(fixture.repo, 'scripts/site-watch.js'), [
        "console.log('🛰  stub watch ' + process.argv.slice(2).join(' ') + ' cwd=' + process.cwd())",
        "console.log('   ❌ /stub: HTTP 500')",
        "console.log('noise from watch')",
        'process.exit(1)',
      ].join('\n'))
      const deployEnv = addDeployStubs(fixture)
      const sha = git(fixture.repo, ['rev-parse', 'HEAD'])
      const result = runDeploy(fixture, [sha], { ...deployEnv, ...liveOriginEnv(fixture.root, live) })
      // A confirmed finding is reported, never turned into a failed rollout.
      expect(result.status).toBe(0)
      expect(result.stdout).toContain(`🛰  stub watch --post-deploy --sha ${sha} cwd=${fixture.repo}`)
      expect(result.stdout).toContain('❌ /stub: HTTP 500')
      expect(result.stdout).not.toContain('noise from watch')
      expect(result.stdout.indexOf('stub live check')).toBeLessThan(result.stdout.indexOf('🛰  stub watch'))
      const logs = fs.readdirSync(path.join(fixture.repo, '.codex-temp/deploy')).filter((name) => name.endsWith('.log'))
      expect(fs.readFileSync(path.join(fixture.repo, '.codex-temp/deploy', logs[0]), 'utf8')).toContain('noise from watch')
    } finally { removeDir(fixture.root) }
  })

  it.each(['0', '1'].flatMap(deploy => [
    { deploy, label: 'malformed', capability: 'not-json', exit: '0' },
    { deploy, label: 'disabled', capability: '{"schema_version":1,"available":false,"enabled":false}', exit: '0' },
    { deploy, label: 'unreachable', capability: SSR_CAPABILITY, exit: '23' },
  ]))('refuses $label capability before building DEPLOY=$deploy (#3433)', ({ deploy, capability, exit }) => {
    const fixture = makeFixture()
    try {
      const live = git(fixture.repo, ['rev-parse', 'HEAD'])
      const result = runDeploy(fixture, [], {
        ...addDeployStubs(fixture), ...liveOriginEnv(fixture.root, live), DEPLOY: deploy,
        STUB_CAPABILITY: capability, STUB_CAPABILITY_EXIT: exit,
      })
      expect(result.status).toBe(1)
      expect(fs.existsSync(fixture.stubOut)).toBe(false)
      expect(result.stdout).not.toContain('stub live check')
      expect(result.stdout).toContain('Backend SSR')
      expect(fs.existsSync(fixture.worktree)).toBe(false)
    } finally { removeDir(fixture.root) }
  })

  it('publishes only from the worktree that owns the release while an owner exists', () => {
    const fixture = makeFixture()
    try {
      const live = git(fixture.repo, ['rev-parse', 'HEAD'])
      const deployEnv = { ...addDeployStubs(fixture), ...liveOriginEnv(fixture.root, live) }
      const owner = git(fixture.repo, ['rev-parse', 'HEAD'])
      git(fixture.repo, ['push', '-q', 'origin', 'HEAD:refs/release/owner'])

      const refused = runDeploy(fixture, [], deployEnv)
      expect(refused.status).toBe(1)
      expect(refused.stdout).toContain('выкат на прод делает только релизная сессия')
      expect(fs.existsSync(fixture.stubOut)).toBe(false)

      git(fixture.repo, ['update-ref', 'refs/worktree/release-owner', owner])
      const published = runDeploy(fixture, [], deployEnv)
      expect(published.stdout).not.toContain('делает только релизная сессия')
      expect(readStubOut(fixture)).toMatchObject({ head: owner, deploy: '1' })
      // На время выката прод отмечен занятым для обеих машин, после — свободен.
      expect(published.stdout).toContain('прод занят: выкат web')
      expect(git(fixture.repo, ['ls-remote', 'origin', 'refs/release/busy'])).toBe('')
    } finally { removeDir(fixture.root) }
  })

  it('refuses a rollout before the build when rsync has no --mkpath, and leaves build-only alone (#3416)', () => {
    const fixture = makeFixture()
    try {
      const live = git(fixture.repo, ['rev-parse', 'HEAD'])
      const deployEnv = { ...addDeployStubs(fixture), ...liveOriginEnv(fixture.root, live) }
      const sha = git(fixture.repo, ['rev-parse', 'HEAD'])
      const openrsync = 'usage: rsync [-0468BCDEFHIKLOPRSTWVabcdghiklnopqrtuvxyz] [-e program]'

      // No usable rsync anywhere: the machine's own Homebrew rsync must not answer for the fixture.
      const missing = path.join(fixture.root, 'no-brew', 'rsync')
      const refused = runDeploy(fixture, [sha], { ...deployEnv, STUB_RSYNC_HELP: openrsync, DEPLOY_RSYNC_CANDIDATES: missing })
      expect(refused.status).toBe(1)
      expect(refused.stdout).toContain('rsync без ключа --mkpath')
      expect(refused.stdout).toContain(missing)
      expect(refused.stdout).toContain('brew install rsync')
      // Nothing was built and nothing reached the production host.
      expect(fs.existsSync(fixture.stubOut)).toBe(false)
      expect(refused.stdout).not.toContain('Прод-чекаут бэкенда чистый')
      expect(fs.existsSync(fixture.worktree)).toBe(false)
      const logs = fs.readdirSync(path.join(fixture.repo, '.codex-temp/deploy')).filter((name) => name.endsWith('.log'))
      expect(fs.readFileSync(path.join(fixture.repo, '.codex-temp/deploy', logs[0]), 'utf8')).toContain('rsync без ключа --mkpath')

      // DEPLOY=0 publishes nothing, so the transfer tool is not its concern.
      const buildOnly = runDeploy(fixture, [sha], { ...deployEnv, DEPLOY: '0', STUB_RSYNC_HELP: openrsync, DEPLOY_RSYNC_CANDIDATES: missing })
      expect(buildOnly.status).toBe(0)
      expect(buildOnly.stdout).not.toContain('rsync без ключа')
      expect(readStubOut(fixture)).toMatchObject({ head: sha, deploy: '0' })
    } finally { removeDir(fixture.root) }
  })

  it('takes a Homebrew rsync itself when openrsync stands first in PATH, and hands it to the build (#4378)', () => {
    const fixture = makeFixture()
    try {
      const live = git(fixture.repo, ['rev-parse', 'HEAD'])
      const deployEnv = { ...addDeployStubs(fixture), ...liveOriginEnv(fixture.root, live) }
      const sha = git(fixture.repo, ['rev-parse', 'HEAD'])
      const openrsync = 'usage: rsync [-0468BCDEFHIKLOPRSTWVabcdghiklnopqrtuvxyz] [-e program]'
      const brewRsync = path.join(fixture.root, 'brew', 'bin', 'rsync')
      writeFile(brewRsync, '#!/bin/bash\necho "rsync  version 3.4.4 --mkpath"', 0o755)
      writeFile(path.join(path.dirname(brewRsync), 'node'), '#!/bin/bash\necho "wrong Homebrew Node selected" >&2\nexit 97', 0o755)

      const result = runDeploy(fixture, [sha], {
        ...deployEnv,
        STUB_RSYNC_HELP: openrsync,
        STUB_RECORD_RSYNC: '1',
        STUB_RECORD_NODE: '1',
        DEPLOY_RSYNC_CANDIDATES: `${path.join(fixture.root, 'absent', 'rsync')} ${brewRsync}`,
      })

      expect(result.status).toBe(0)
      expect(result.stdout).not.toContain('rsync без ключа')
      expect(result.stdout).toContain(`rsync: ${brewRsync}`)
      // The build and its `stage` inherit the chosen rsync first in PATH.
      expect(readStubOut(fixture).rsync).toBe(brewRsync)
      expect(readStubOut(fixture).node).toBe(process.version)
      expect(result.stdout + result.stderr).not.toContain('wrong Homebrew Node selected')
      const logs = fs.readdirSync(path.join(fixture.repo, '.codex-temp/deploy')).filter((name) => name.endsWith('.log'))
      expect(fs.readFileSync(path.join(fixture.repo, '.codex-temp/deploy', logs[0]), 'utf8')).toContain(`rsync: ${brewRsync}`)
    } finally { removeDir(fixture.root) }
  })

  it('reminds about a stale similar-articles snapshot without stopping the rollout (#3292)', () => {
    const fixture = makeFixture()
    try {
      fs.copyFileSync(path.join(process.cwd(), 'scripts/ai-similar-age-warning.js'), path.join(fixture.repo, 'scripts/ai-similar-age-warning.js'))
      writeFile(path.join(fixture.repo, 'public/assets/data/ai-similar.json'), JSON.stringify({ version: 1, index_built_at: '2020-01-01T00:00:00.000Z' }))
      git(fixture.repo, ['add', 'scripts', 'public'])
      git(fixture.repo, ['commit', '-q', '-m', 'similar snapshot'])
      git(fixture.repo, ['push', '-q', 'origin', 'main'])

      const result = runDeploy(fixture, [], { DEPLOY_QUIET: '1' })

      expect(result.status).toBe(0)
      // The reminder survives quiet mode and lands in the rollout log.
      expect(result.stdout).toMatch(/⚠️ {2}Слепок «похожих» собран \d+ дн\. назад \(порог 14\)/)
      const logs = fs.readdirSync(path.join(fixture.repo, '.codex-temp/deploy'))
      expect(fs.readFileSync(path.join(fixture.repo, '.codex-temp/deploy', logs[0]), 'utf8')).toContain('Слепок «похожих» собран')
      expect(readStubOut(fixture).head).toBe(git(fixture.repo, ['rev-parse', 'origin/main']))
    } finally {
      removeDir(fixture.root)
    }
  })

  it('defaults to origin/main and replaces a worktree left by an interrupted rollout', () => {
    const fixture = makeFixture()
    try {
      git(fixture.repo, ['worktree', 'add', '--detach', '-q', fixture.worktree, 'HEAD'])
      writeFile(path.join(fixture.worktree, 'stale-marker.txt'), 'left behind')

      const result = runDeploy(fixture, [])

      expect(result.status).toBe(0)
      expect(readStubOut(fixture).head).toBe(git(fixture.repo, ['rev-parse', 'origin/main']))
      expect(fs.existsSync(fixture.worktree)).toBe(false)
      expect(worktreeCount(fixture)).toBe(1)
    } finally {
      removeDir(fixture.root)
    }
  })

  it('cleans up a registered worktree when its post-checkout hook fails', () => {
    const fixture = makeFixture()
    try {
      const hooks = path.join(fixture.repo, '.git', 'hooks')
      git(fixture.repo, ['config', 'core.hooksPath', hooks])
      writeFile(path.join(hooks, 'post-checkout'), '#!/bin/bash\nexit 42', 0o755)

      const result = runDeploy(fixture, [])

      expect(result.status).toBe(42)
      expect(fs.existsSync(fixture.worktree)).toBe(false)
      expect(worktreeCount(fixture)).toBe(1)
      expect(fs.existsSync(fixture.stubOut)).toBe(false)
    } finally { removeDir(fixture.root) }
  })

  it('holds the worktree and cache lock across an export from a sibling clone', () => {
    const fixture = makeFixture()
    try {
      const sibling = siblingClone(fixture)
      const result = runDeploy(fixture, [], {
        STUB_COMPETING_SCRIPT: path.join(sibling.repo, 'scripts/deploy-prod.sh'),
      })

      expect(result.status).toBe(0)
      expect(result.stdout).toContain('competitor status: 1')
      expect(result.stdout + result.stderr).toContain(`Deploy workspace is busy (pid=`)
      expect(result.stdout + result.stderr).toContain(`lock=${fixture.worktree}.lock`)
      expect(fs.existsSync(`${fixture.stubOut}.competitor`)).toBe(false)
      expect(fs.existsSync(fixture.worktree)).toBe(false)

      const next = runDeploy(sibling, [])
      expect(next.status).toBe(0)
      expect(readStubOut(sibling).cwd).toBe(fixture.worktree)
      expect(readStubOut(sibling).metro_cache).toBe(readStubOut(fixture).metro_cache)
    } finally { removeDir(fixture.root) }
  })

  it("leaves another clone's registered worktree and links intact", () => {
    const fixture = makeFixture()
    try {
      const sibling = siblingClone(fixture)
      git(fixture.repo, ['worktree', 'add', '--detach', '-q', fixture.worktree, 'HEAD'])
      const envLink = path.join(fixture.worktree, '.env.prod')
      fs.symlinkSync(path.join(fixture.repo, '.env.prod'), envLink)

      const result = runDeploy(sibling, [])

      expect(result.status).toBe(1)
      expect(result.stdout).toContain(`Не могу подтвердить владельца worktree ${fixture.worktree} для ${sibling.repo}`)
      expect(result.stdout).toContain(`Git: ${fixture.repo}/.git`)
      expect(fs.readlinkSync(envLink)).toBe(path.join(fixture.repo, '.env.prod'))
      expect(worktreeCount(fixture)).toBe(2)
      expect(fs.existsSync(sibling.stubOut)).toBe(false)
    } finally { removeDir(fixture.root) }
  })

  it('leaves an unregistered occupied path intact', () => {
    const fixture = makeFixture()
    try {
      const marker = path.join(fixture.worktree, 'unmanaged')
      writeFile(marker, 'keep')

      const result = runDeploy(fixture, [])

      expect(result.status).toBe(1)
      expect(result.stdout).toContain('Git: не определён')
      expect(fs.readFileSync(marker, 'utf8')).toBe('keep\n')
      expect(fs.existsSync(fixture.stubOut)).toBe(false)
    } finally { removeDir(fixture.root) }
  })

  it('passes the build failure through, shows only the log tail in quiet mode and still cleans up', () => {
    const fixture = makeFixture()
    try {
      const result = runDeploy(fixture, [], { DEPLOY_QUIET: '1', STUB_EXIT: '3' })
      const tailStart = result.stdout.indexOf('❌ build-prod.sh завершился с кодом 3')

      expect(result.status).toBe(3)
      expect(tailStart).toBeGreaterThan(-1)
      expect(result.stdout.slice(0, tailStart)).toContain('▶ stub stage')
      // The stage table rows start with spaces and must survive the filter.
      expect(result.stdout.slice(0, tailStart)).toContain('      0 с  stub stage')
      // The disk lines of the deploy report are what the owner reads in quiet
      // mode (#2186): the filter must let both the line and the warning through.
      expect(result.stdout.slice(0, tailStart)).toContain('📊 Диск прода после выката')
      expect(result.stdout.slice(0, tailStart)).toContain('⚠️ На диске прода свободно')
      expect(result.stdout.slice(0, tailStart)).toContain('🧊 Metro: холодный экспорт')
      expect(result.stdout.slice(0, tailStart)).toContain('🧹 Metro: lockfile сменился')
      expect(result.stdout.slice(0, tailStart)).toContain('♨️  Metro: тёплый кэш выката (32 МБ)')
      expect(result.stdout.slice(0, tailStart)).not.toContain('noise line')
      expect(result.stdout.slice(tailStart)).toContain('noise line')
      const [log] = fs.readdirSync(path.join(fixture.repo, '.codex-temp/deploy')).filter((name) => name.endsWith('.log'))
      expect(fs.readFileSync(path.join(fixture.repo, '.codex-temp/deploy', log), 'utf8').trimEnd().split('\n').at(-1))
        .toMatch(/^⏱ {2}Выкат целиком: \d+ с, код выхода 3$/)
      expect(fs.existsSync(fixture.worktree)).toBe(false)
      expect(worktreeCount(fixture)).toBe(1)
    } finally {
      removeDir(fixture.root)
    }
  })

  // The pre-build guards now run inside `| tee -a "$LOG"` pipelines (#2942):
  // pipefail, not the guard's own exit, is what still stops the rollout.
  it.each([
    { guard: 'dirty prod checkout', sshStatus: ' M app/models.py', capability: SSR_CAPABILITY, reason: '❌ Прод-чекаут бэкенда грязный' },
    { guard: 'capability without quest SSR', sshStatus: '', capability: '{"schema_version":1,"available":true,"enabled":true}', reason: 'Production deploy publishes only SSR' },
  ])('refuses a $guard before the build and keeps the refusal in the log', ({ sshStatus, capability, reason }) => {
    const fixture = makeFixture()
    try {
      const live = git(fixture.repo, ['rev-parse', 'HEAD'])
      const result = runDeploy(fixture, [], {
        ...addDeployStubs(fixture),
        ...liveOriginEnv(fixture.root, live),
        STUB_SSH_STATUS: sshStatus,
        STUB_CAPABILITY: capability,
      })

      expect(result.status).toBe(1)
      expect(fs.existsSync(fixture.stubOut)).toBe(false)
      const [log] = fs.readdirSync(path.join(fixture.repo, '.codex-temp/deploy'))
      const content = fs.readFileSync(path.join(fixture.repo, '.codex-temp/deploy', log), 'utf8')
      expect(content).toContain(reason)
      expect(content).not.toContain('✅ Backend SSR готов')
      expect(content.trimEnd().split('\n').at(-1)).toMatch(/^⏱ {2}Выкат целиком: \d+ с, код выхода 1$/)
      expect(fs.existsSync(fixture.worktree)).toBe(false)
    } finally {
      removeDir(fixture.root)
    }
  })

  // #3207: a session that waited on the lock while another one published a
  // descendant used to put production back on its own older commit.
  describe('live revision', () => {
    const lastLogLine = (fixture: Fixture): string => {
      const [log] = fs.readdirSync(path.join(fixture.repo, '.codex-temp/deploy')).filter((name) => name.endsWith('.log'))
      return fs.readFileSync(path.join(fixture.repo, '.codex-temp/deploy', log), 'utf8').trimEnd().split('\n').at(-1)!
    }

    it('refuses a commit older than the live one before the worktree, ssh and the build', () => {
      const fixture = makeFixture()
      try {
        const older = git(fixture.repo, ['rev-parse', 'HEAD'])
        const env = addDeployStubs(fixture)
        const live = git(fixture.repo, ['rev-parse', 'HEAD'])

        const result = runDeploy(fixture, [older], { ...env, ...liveOriginEnv(fixture.root, live), STUB_SSH_STATUS: ' M never-read' })

        expect(result.status).toBe(1)
        expect(result.stdout).toContain(`Ревизия ${older.slice(0, 9)} старше живой ${live.slice(0, 9)}`)
        expect(result.stdout).toContain(`❌ Выкат ${older.slice(0, 9)} отклонён до сборки — прод не менялся`)
        expect(result.stdout).not.toContain('Прод-чекаут бэкенда')
        expect(fs.existsSync(fixture.stubOut)).toBe(false)
        expect(fs.existsSync(fixture.worktree)).toBe(false)
        expect(lastLogLine(fixture)).toMatch(/^⏱ {2}Выкат целиком: \d+ с, код выхода 1$/)
      } finally {
        removeDir(fixture.root)
      }
    })

    it('reports the live commit as already deployed and builds nothing', () => {
      const fixture = makeFixture()
      try {
        const env = addDeployStubs(fixture)
        const live = git(fixture.repo, ['rev-parse', 'HEAD'])

        const result = runDeploy(fixture, [], { ...env, ...liveOriginEnv(fixture.root, live) })

        expect(result.status).toBe(0)
        expect(result.stdout).toContain(`Ревизия ${live.slice(0, 9)} уже выкачена`)
        expect(fs.existsSync(fixture.stubOut)).toBe(false)
        expect(lastLogLine(fixture)).toMatch(/^⏱ {2}Выкат целиком: \d+ с, код выхода 0$/)
      } finally {
        removeDir(fixture.root)
      }
    })

    // #3307: build-prod.sh leaves with 75 when production moved on between the
    // check above and the publication. The wrapper passes the code out as it is
    // and does not run the final check against a release it did not publish.
    it('passes "overtaken at publication" out with its own exit code', () => {
      const fixture = makeFixture()
      try {
        const env = addDeployStubs(fixture)
        const base = git(fixture.repo, ['rev-parse', 'HEAD~1'])

        const result = runDeploy(fixture, [], { ...env, ...liveOriginEnv(fixture.root, base), STUB_EXIT: '75', DEPLOY_QUIET: '1' })

        expect(result.status).toBe(75)
        expect(readStubOut(fixture).deploy).toBe('1')
        expect(result.stdout).not.toContain('stub live check')
        expect(result.stdout).toContain('❌ build-prod.sh завершился с кодом 75')
        expect(lastLogLine(fixture)).toMatch(/^⏱ {2}Выкат целиком: \d+ с, код выхода 75$/)
        expect(fs.existsSync(fixture.worktree)).toBe(false)
      } finally {
        removeDir(fixture.root)
      }
    })

    it('rolls out a newer commit as before, and an older one only with ALLOW_DOWNGRADE=1', () => {
      const fixture = makeFixture()
      try {
        const env = addDeployStubs(fixture)
        const base = git(fixture.repo, ['rev-parse', 'HEAD'])
        writeFile(path.join(fixture.repo, 'later.txt'), 'later')
        git(fixture.repo, ['add', 'later.txt'])
        git(fixture.repo, ['commit', '-q', '-m', 'later'])
        git(fixture.repo, ['push', '-q', 'origin', 'main'])
        const later = git(fixture.repo, ['rev-parse', 'HEAD'])

        const forward = runDeploy(fixture, [], { ...env, ...liveOriginEnv(fixture.root, base) })
        expect(forward.status).toBe(0)
        expect(forward.stdout).toContain(`Живая ревизия прода ${base.slice(0, 9)} — предок выкатываемой ${later.slice(0, 9)}`)
        expect(readStubOut(fixture)).toMatchObject({ head: later, deploy: '1', web_output: 'server' })

        fs.rmSync(fixture.stubOut)
        const rollback = runDeploy(fixture, [base], { ...env, ...liveOriginEnv(fixture.root, later), ALLOW_DOWNGRADE: '1', DEPLOY_QUIET: '1' })
        expect(rollback.status).toBe(0)
        // The explicit rollback is named in the report even in quiet mode.
        expect(rollback.stdout).toContain('⚠️  ALLOW_DOWNGRADE=1')
        expect(readStubOut(fixture).head).toBe(base)
      } finally {
        removeDir(fixture.root)
      }
    })
  })

  it.each([{ max: '1', status: 0, verdict: 'pass' }, { max: '0.1', status: 1, verdict: 'fail' }])(
    'retains the real historical $verdict guard report outside its cleaned worktree',
    ({ max, status, verdict }) => {
      const fixture = makeFixture({ historicalBudgetGuard: true })
      try {
        const sha = git(fixture.repo, ['rev-parse', 'HEAD'])
        const result = runDeploy(fixture, [], { STUB_BUNDLE_GUARD: '1', STUB_BUNDLE_MAX: max, DEPLOY_QUIET: '1' })
        expect(result.status).toBe(status)
        expect(fs.existsSync(fixture.worktree)).toBe(false)
        const archive = path.join(fixture.repo, '.codex-temp/deploy')
        const files = fs.readdirSync(archive)
        const reportName = files.find((name) => name.endsWith('.json'))
        expect(reportName).toBeDefined()
        const reportPath = path.join(archive, reportName!)
        const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'))
        expect(report).toMatchObject({ sha, dirty: false, verdict, measurements: { total: { raw: 200 } } })
        expect(result.stdout).toContain(reportPath)
        const log = files.find((name) => name.endsWith('.log'))!
        expect(fs.readFileSync(path.join(archive, log), 'utf8')).toContain(reportPath)
      } finally { removeDir(fixture.root) }
    },
  )
})
