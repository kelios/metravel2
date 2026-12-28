/**
 * Regression tests for the build-prod.sh source gate and .env lifecycle (#1881).
 *
 * `build-prod.sh` builds the physical content of the working directory. In this
 * checkout up to eight sessions work in parallel, so something is almost always
 * uncommitted: on 2026-09-08 a run from the shared tree pulled 29 product files
 * of somebody else's in_progress task into a production build, and it only
 * stopped because a human noticed before the rsync.
 *
 * The same run left the shared `.env` as a copy of `.env.prod`: the script
 * swapped the file in and never put it back, so every neighbouring session
 * silently inherited a production config.
 *
 * Both contracts are executed here against the real shell functions extracted
 * from `build-prod.sh` — a text assertion alone would not prove that the gate
 * stops, nor that the EXIT trap actually fires on SIGTERM.
 */

import fs from 'fs'
import path from 'path'

import { makeTempDir, removeDir, runCli } from './cli-test-utils'
import { liveOriginEnv, readCanonicalDeploy } from './remote-deploy-test-utils'

// The globals, the restore/exit traps, the source gate and apply_env form one
// contiguous region between the deploy-target source and install_deps. Taking
// the region verbatim keeps the harness honest: the test runs the shipped code,
// not a paraphrase of it.
function extractGatePrelude(source = readCanonicalDeploy()): string {
  const start = source.indexOf("EXPORT_LOG=''")
  const end = source.indexOf('install_deps() {')

  if (start === -1 || end === -1 || end < start) {
    throw new Error('build-prod.sh source-gate prelude was not found')
  }

  return source.slice(start, end)
}

// Argument parsing plus the gate call itself. Without this region the suite
// would prove that `assert_deployable_source` works while saying nothing about
// whether the script still calls it, or whether `--allow-dirty` and `DEPLOY`
// still reach the parameters they are read from.
function extractEntryPoint(source = readCanonicalDeploy()): string {
  const start = source.indexOf("ENV=''\nALLOW_DIRTY=0")
  const end = source.indexOf('echo "🔁 Старт сборки..."')

  if (start === -1 || end === -1 || end < start) {
    throw new Error('build-prod.sh entry point was not found')
  }

  return source.slice(start, end)
}

const SSR_DEPLOY_ENV = {
  METRAVEL_WEB_OUTPUT: 'server',
  EXPO_PUBLIC_WEB_RUNTIME_SSR: 'true',
  EXPO_PUBLIC_QUEST_WEB_RUNTIME_SSR: 'true',
}
const STATIC_BUILD_ENV = {
  METRAVEL_WEB_OUTPUT: '',
  EXPO_PUBLIC_WEB_RUNTIME_SSR: '',
  EXPO_PUBLIC_QUEST_WEB_RUNTIME_SSR: '',
}

const PRELUDE = extractGatePrelude()
const ENTRY_POINT = extractEntryPoint()

describe('canonical export environment provenance', () => {
  it('captures the same effective defaults and command-local overrides as Expo in measure and publish modes', () => {
    const root = makeTempDir('build-prod-export-env-')
    try {
      const source = readCanonicalDeploy()
      const functions = ['apply_env', 'default_build_public_flag', 'apply_build_public_defaults', 'create_export_log', 'prepare_metro_cache', 'build_env']
        .map((name) => {
          const match = source.match(new RegExp(`^${name}\\(\\) \\{[\\s\\S]*?^\\}`, 'm'))
          if (!match) throw new Error(`Missing shipped function ${name}`)
          return match[0]
        }).join('\n')
      const bin = path.join(root, 'bin')
      fs.mkdirSync(bin)
      // Intercept every Node child, including `env ... node`: no Expo or render
      // runs. Keep only fingerprints and known synthetic flags in the fixture.
      fs.writeFileSync(path.join(bin, 'node'), `#!${process.execPath}
const fs=require('node:fs'),crypto=require('node:crypto'),{parseEnv}=require('node:util');
const args=process.argv.slice(2), command=args[0];
if(command==='scripts/lib/productionBundleEvidence.js'||command==='scripts/build-web-safe.js') {
 const env={...parseEnv(fs.readFileSync('.env','utf8')),...process.env};
 const ignore=new Set(['DEPLOY','BUNDLE_BUDGET_RUN_ID']);
 const entries=Object.entries(env).filter(([key])=>!ignore.has(key)).sort(([a],[b])=>a.localeCompare(b));
 const keys=['NODE_ENV','EXPO_ENV','EXPO_WEB_BUILD_MINIFY','EXPO_WEB_BUILD_GENERATE_SOURCE_MAP','EXPO_PUBLIC_RNW_SLIM','EXPO_PUBLIC_AI_SIMILAR_SOURCE','EXPO_PUBLIC_QUEST_LOCALE_HUBS','METRAVEL_WEB_OUTPUT','EXPO_PUBLIC_WEB_RUNTIME_SSR','EXPO_PUBLIC_QUEST_WEB_RUNTIME_SSR','EXPO_PUBLIC_E2E_SCREENSHOT_MODE','EXPO_PUBLIC_SHOW_DEVTOOLS','EXPO_PUBLIC_IS_LOCAL_API'];
 fs.writeFileSync(command.includes('productionBundleEvidence')?'capture.json':'export.json',JSON.stringify({fingerprint:crypto.createHash('sha256').update(JSON.stringify(entries)).digest('hex'),flags:Object.fromEntries(keys.map(key=>[key,env[key]??'<unset>']))}));
 if(command.includes('productionBundleEvidence')) process.stdout.write('a'.repeat(32));
}
`, { mode: 0o755 })
      fs.writeFileSync(path.join(root, '.env.prod'), 'EXPO_PUBLIC_API_URL=https://fixture.invalid\nEXPO_PUBLIC_IS_LOCAL_API=false\nEXPO_PUBLIC_E2E_SCREENSHOT_MODE=false\nEXPO_PUBLIC_SHOW_DEVTOOLS=false\n')
      const results: unknown[] = []
      for (const deploy of ['0', '1']) {
        const body = [functions, "ENV_BACKUP=''", 'ENV_BACKUP_PRESENT=0', 'METRO_CACHE_ARGS=(-c)',
          'SSR_EXPORT_DIR="$PWD/ssr-export"', 'SSR_RELEASE_DIR="$PWD/ssr-release"',
          'mktemp() { echo "$PWD/env-backup"; }', 'unset EXPO_PUBLIC_AI_SIMILAR_SOURCE EXPO_PUBLIC_QUEST_LOCALE_HUBS', 'build_env prod'].join('\n')
        const result = runCli('bash', ['-c', body], { cwd: root, env: { PATH: `${bin}:${process.env.PATH}`,
          ...SSR_DEPLOY_ENV, DEPLOY: deploy, METRAVEL_METRO_CACHE_DIR: '',
          EXPO_WEB_BUILD_MINIFY: 'false', EXPO_WEB_BUILD_GENERATE_SOURCE_MAP: 'true',
          EXPO_PUBLIC_RNW_SLIM: '0' } })
        expect(result.status).toBe(0)
        const captured = JSON.parse(fs.readFileSync(path.join(root, 'capture.json'), 'utf8'))
        const exported = JSON.parse(fs.readFileSync(path.join(root, 'export.json'), 'utf8'))
        expect(captured).toEqual(exported)
        expect(captured.flags).toMatchObject({ NODE_ENV: 'production', EXPO_ENV: 'prod', EXPO_WEB_BUILD_MINIFY: 'true',
          EXPO_WEB_BUILD_GENERATE_SOURCE_MAP: 'false', EXPO_PUBLIC_RNW_SLIM: '1', EXPO_PUBLIC_AI_SIMILAR_SOURCE: 'static', EXPO_PUBLIC_QUEST_LOCALE_HUBS: 'true' })
        results.push(captured)
      }
      expect(results[0]).toEqual(results[1])
    } finally { removeDir(root) }
  })
})

const GIT_ENV = {
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_AUTHOR_NAME: 'source gate test',
  GIT_AUTHOR_EMAIL: 'source-gate@test.local',
  GIT_COMMITTER_NAME: 'source gate test',
  GIT_COMMITTER_EMAIL: 'source-gate@test.local',
  METRAVEL_SOURCE_GATE_JS: path.resolve(process.cwd(), 'scripts/assert-deployable-source.js'),
}

// #3207: a deploy run of the gate also compares HEAD with the live revision.
// Every fixture repository starts with an empty `live` commit that production
// "serves", so each later commit is an ordinary rollout ahead of it.
let liveEnv: Record<string, string> = {}

function useLiveFixture(root: string, work: string): void {
  const first = runCli('git', ['rev-list', '--max-parents=0', 'HEAD'], { cwd: work, env: GIT_ENV })
  expect(first.status).toBe(0)
  liveEnv = liveOriginEnv(root, first.stdout.trim())
}

function runHarness(cwd: string, body: string, env: Record<string, string> = {}) {
  const script = ['set -Eeuo pipefail', "IFS=$'\\n\\t'", PRELUDE, body].join('\n')
  return runCli('bash', ['-c', script], { cwd, env: { ...GIT_ENV, ...liveEnv, ...env } })
}

// `bash -c script name args…` puts args into "$@" exactly as the shipped script
// receives them, so the real `for arg in "$@"` loop is what runs here.
function runEntryPoint(cwd: string, args: string[], env: Record<string, string> = {}) {
  const script = [
    'set -Eeuo pipefail',
    "IFS=$'\\n\\t'",
    PRELUDE,
    ENTRY_POINT,
    'echo "GATE-PASSED env=$ENV deploy=$DEPLOY"',
  ].join('\n')
  // A deploy (DEPLOY=1) publishes only the SSR release (#2766); the default
  // harness env is what scripts/deploy-prod.sh exports for it.
  return runCli('bash', ['-c', script, 'build-prod.sh', ...args], {
    cwd,
    env: { DEPLOY: '1', ...SSR_DEPLOY_ENV, ...GIT_ENV, ...liveEnv,
      PATH: `${path.join(cwd, '../bin')}:${process.env.PATH ?? ''}`, ...env },
  })
}

describe('build-prod.sh source gate', () => {
  let root: string
  let work: string

  beforeEach(() => {
    root = makeTempDir('build-prod-source-gate-')
    work = path.join(root, 'work')
    const setup = runCli(
      'bash',
      [
        '-c',
        [
          'set -euo pipefail',
          'git init -q --bare origin',
          'git init -q work',
          'cd work',
          'git symbolic-ref HEAD refs/heads/main',
          'git commit -q --allow-empty -m live',
          'echo one > file.txt',
          'git add file.txt',
          'git commit -qm one',
          'git remote add origin ../origin',
          'git push -q origin main',
        ].join('\n'),
      ],
      { cwd: root, env: GIT_ENV },
    )
    expect(setup.status).toBe(0)
    useLiveFixture(root, work)
  })

  afterEach(() => {
    removeDir(root)
  })

  it('passes a clean tree whose HEAD is reachable from origin/main and prints the built sha', () => {
    const head = runCli('git', ['rev-parse', 'HEAD'], { cwd: work, env: GIT_ENV })
    const result = runHarness(work, 'assert_deployable_source prod 0 1')

    expect(result.status).toBe(0)
    expect(result.stdout).toContain(head.stdout.trim())
    expect(result.stdout).toContain('достижим из origin/main')
  })

  it('stops a dirty tree and names the uncommitted files', () => {
    fs.writeFileSync(path.join(work, 'file.txt'), 'local edit\n', 'utf8')
    fs.writeFileSync(path.join(work, 'stray.ts'), 'export {}\n', 'utf8')

    const result = runHarness(work, 'assert_deployable_source prod 0 1')

    expect(result.status).not.toBe(0)
    expect(result.stdout).toContain('Рабочее дерево грязное')
    expect(result.stdout).toContain('file.txt')
    expect(result.stdout).toContain('stray.ts')
    expect(result.stdout).toContain('--allow-dirty')
  })

  it('builds a dirty tree only under --allow-dirty and says so loudly', () => {
    fs.writeFileSync(path.join(work, 'file.txt'), 'local edit\n', 'utf8')

    const result = runHarness(work, 'assert_deployable_source prod 1 1')

    expect(result.status).toBe(0)
    expect(result.stdout).toContain('ГРЯЗНОЕ дерево')
    expect(result.stdout).toContain('file.txt')
  })

  it('stops a clean tree whose HEAD is not reachable from origin/main', () => {
    const commit = runCli(
      'bash',
      ['-c', 'set -euo pipefail\necho two > file.txt\ngit commit -qam two'],
      { cwd: work, env: GIT_ENV },
    )
    expect(commit.status).toBe(0)

    const result = runHarness(work, 'assert_deployable_source prod 0 1')

    expect(result.status).not.toBe(0)
    expect(result.stdout).toContain('не достижим из origin/main')
  })

  it('still stops an unreachable HEAD when --allow-dirty is passed', () => {
    const commit = runCli(
      'bash',
      ['-c', 'set -euo pipefail\necho two > file.txt\ngit commit -qam two'],
      { cwd: work, env: GIT_ENV },
    )
    expect(commit.status).toBe(0)
    fs.writeFileSync(path.join(work, 'file.txt'), 'and dirty\n', 'utf8')

    const result = runHarness(work, 'assert_deployable_source prod 1 1')

    expect(result.status).not.toBe(0)
    expect(result.stdout).toContain('не достижим из origin/main')
  })

  // `DEPLOY=0 ./build-prod.sh prod` is the documented build-only preview
  // (docs/PRODUCTION_CHECKLIST.md, docs/RELEASE.md, docs/ARCHITECTURE.md). Its
  // whole point is inspecting an artifact built from work that is not committed
  // or pushed yet, and the origin/main check has no bypass flag — stopping that
  // run would delete the path instead of guarding it.
  it('warns instead of stopping a build-only run on a dirty, unpushed tree', () => {
    const commit = runCli(
      'bash',
      ['-c', 'set -euo pipefail\necho two > file.txt\ngit commit -qam two'],
      { cwd: work, env: GIT_ENV },
    )
    expect(commit.status).toBe(0)
    fs.writeFileSync(path.join(work, 'file.txt'), 'and dirty\n', 'utf8')

    const result = runHarness(work, 'assert_deployable_source prod 0 0')

    expect(result.status).toBe(0)
    expect(result.stdout).toContain('build-only')
    expect(result.stdout).toContain('file.txt')
    expect(result.stdout).toContain('сверка с origin/main пропущена')
  })
})

describe('build-prod.sh entry point', () => {
  let root: string
  let work: string

  beforeEach(() => {
    root = makeTempDir('build-prod-entry-point-')
    work = path.join(root, 'work')
    fs.mkdirSync(path.join(work, 'scripts/lib'), { recursive: true })
    // Exercise the shipped source admission against the fixture Git tree.
    // Only the guard child commands and remote planned-load helper are replaced
    // by isolated fixtures: no network or production command is executed here.
    for (const script of ['lib/webOutput.js', 'early-release-admission.js', 'pre-push-guards.js']) {
      fs.copyFileSync(path.resolve(process.cwd(), 'scripts', script), path.join(work, 'scripts', script))
    }
    fs.mkdirSync(path.join(root, 'bin'))
    fs.writeFileSync(path.join(root, 'bin/npm'), [
      '#!/bin/bash',
      '[[ "$#" == 2 && "$1" == run ]] || exit 99',
      'case "$2" in guard:env-secrets|guard:root-scratch-artifacts|guard:public-files|guard:cli-contract) ;; *) exit 99 ;; esac',
      'echo "ADMISSION-FIXTURE $2"',
      '[[ "$2" != "${FIXTURE_FAIL_GUARD:-}" ]]',
    ].join('\n'), { mode: 0o755 })
    fs.writeFileSync(path.join(work, 'scripts/prod-planned-load.sh'), [
      '#!/bin/bash',
      'case "$1" in open|close) echo "PLANNED-LOAD-FIXTURE $1" ;; *) exit 99 ;; esac',
    ].join('\n'))
    // The real source gate writes its local marker here. Like the production
    // checkout, ignore that evidence directory before exact admission.
    fs.writeFileSync(path.join(work, '.gitignore'), '.codex-temp/\n')
    const setup = runCli(
      'bash',
      [
        '-c',
        [
          'set -euo pipefail',
          'git init -q --bare origin',
          'git init -q work',
          'cd work',
          'git symbolic-ref HEAD refs/heads/main',
          'git commit -q --allow-empty -m live',
          'echo one > file.txt',
          'git add file.txt .gitignore scripts',
          'git commit -qm one',
          'git remote add origin ../origin',
          'git push -q origin main',
        ].join('\n'),
      ],
      { cwd: root, env: GIT_ENV },
    )
    expect(setup.status).toBe(0)
    useLiveFixture(root, work)
  })

  afterEach(() => {
    removeDir(root)
  })

  it('runs the gate before anything else and defaults to prod + deploy', () => {
    const result = runEntryPoint(work, [])

    expect(result.status).toBe(0)
    expect(result.stdout).toContain('достижим из origin/main')
    expect(result.stdout).toContain('GATE-PASSED env=prod deploy=1')
    const admission = result.stdout.indexOf('early-release-admission: PASS phase=source')
    expect(admission).toBeGreaterThan(result.stdout.indexOf('достижим из origin/main'))
    expect(result.stdout.indexOf('PLANNED-LOAD-FIXTURE open')).toBeGreaterThan(admission)
  })

  it('stops a failed source admission before opening planned load', () => {
    const result = runEntryPoint(work, [], { FIXTURE_FAIL_GUARD: 'guard:env-secrets' })
    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain('FAILED guard:env-secrets')
    expect(result.stdout).toContain('ADMISSION-FIXTURE guard:env-secrets')
    expect(result.stdout).not.toContain('ADMISSION-FIXTURE guard:public-files')
    expect(result.stdout).not.toContain('PLANNED-LOAD-FIXTURE')
    expect(result.stdout).not.toContain('GATE-PASSED')
  })

  it('stops a dirty tree before the build starts', () => {
    fs.writeFileSync(path.join(work, 'file.txt'), 'local edit\n', 'utf8')

    const result = runEntryPoint(work, ['prod'])

    expect(result.status).not.toBe(0)
    expect(result.stdout).toContain('Рабочее дерево грязное')
    expect(result.stdout).not.toContain('GATE-PASSED')
  })

  it('wires --allow-dirty in any position, but exact admission still refuses dirty deploys', () => {
    fs.writeFileSync(path.join(work, 'file.txt'), 'local edit\n', 'utf8')

    for (const args of [['prod', '--allow-dirty'], ['--allow-dirty', 'prod'], ['--allow-dirty']]) {
      const result = runEntryPoint(work, args)

      expect(result.status).not.toBe(0)
      expect(result.stdout).toContain('ГРЯЗНОЕ дерево')
      expect(result.stderr).toContain('exact release source is not clean')
      expect(result.stdout).not.toContain('PLANNED-LOAD-FIXTURE')
      expect(result.stdout).not.toContain('GATE-PASSED')
      const preview = runEntryPoint(work, args, { DEPLOY: '0' })
      expect(preview.status).toBe(0)
      expect(preview.stdout).toContain('working-tree diagnostic (not exact release receipt)')
      expect(preview.stdout).toContain('GATE-PASSED env=prod deploy=0')
      expect(preview.stdout).not.toContain('PLANNED-LOAD-FIXTURE')
    }
  })

  it('wires DEPLOY through to the gate', () => {
    fs.writeFileSync(path.join(work, 'file.txt'), 'local edit\n', 'utf8')

    const refused = runEntryPoint(work, ['prod'], { DEPLOY: '0' })
    expect(refused.status).not.toBe(0)
    expect(refused.stdout).toContain('build-only')
    expect(refused.stderr).toContain('exact release source is not clean')
    const result = runEntryPoint(work, ['prod', '--allow-dirty'], { DEPLOY: '0' })

    expect(result.status).toBe(0)
    expect(result.stdout).toContain('build-only')
    expect(result.stdout).toContain('working-tree diagnostic (not exact release receipt)')
    expect(result.stdout).toContain('GATE-PASSED env=prod deploy=0')
    expect(result.stdout).not.toContain('PLANNED-LOAD-FIXTURE')
  })

  it('refuses a deploy without the SSR release before the source gate (#2766)', () => {
    for (const args of [['prod'], ['dev']]) {
      const result = runEntryPoint(work, args, STATIC_BUILD_ENV)

      expect(result.status).not.toBe(0)
      expect(result.stdout).toContain('Выкат публикует только SSR-релиз prod')
      expect(result.stdout).not.toContain('достижим из origin/main')
      expect(result.stdout).not.toContain('GATE-PASSED')
    }
  })

  it('still builds a build-only preview of prod and of non-prod environments without SSR', () => {
    for (const env of ['prod', 'dev', 'preprod']) {
      const result = runEntryPoint(work, [env], { DEPLOY: '0', ...STATIC_BUILD_ENV })

      expect(result.status).toBe(0)
      expect(result.stdout).toContain(`GATE-PASSED env=${env} deploy=0`)
    }
  })

  // #3207: the direct `./build-prod.sh prod` run gets the same live-revision
  // check as scripts/deploy-prod.sh — the gate is shared, not copied.
  it('skips the build for the live revision and refuses one that is older than it', () => {
    // Several gate runs in one tree: its marker directory is ignored, as in the real checkout.
    fs.appendFileSync(path.join(work, '.git/info/exclude'), '.codex-temp/\n')
    const head = runCli('git', ['rev-parse', 'HEAD'], { cwd: work, env: GIT_ENV }).stdout.trim()
    liveEnv = liveOriginEnv(root, head)

    const same = runEntryPoint(work, ['prod'])
    expect(same.status).toBe(0)
    expect(same.stdout).toContain('уже выкачена')
    expect(same.stdout).toContain('сборка и публикация пропущены')
    expect(same.stdout).not.toContain('GATE-PASSED')

    const newer = runCli(
      'bash',
      ['-c', 'set -euo pipefail\necho two > file.txt\ngit commit -qam two\ngit push -q origin main\ngit rev-parse HEAD\ngit checkout -q --detach HEAD~1'],
      { cwd: work, env: GIT_ENV },
    )
    expect(newer.status).toBe(0)
    liveEnv = liveOriginEnv(root, newer.stdout.trim())

    const behind = runEntryPoint(work, ['prod'])
    expect(behind.status).not.toBe(0)
    expect(behind.stdout).toContain('старше живой')
    expect(behind.stdout).not.toContain('GATE-PASSED')

    const rollback = runEntryPoint(work, ['prod'], { ALLOW_DOWNGRADE: '1' })
    expect(rollback.status).toBe(0)
    expect(rollback.stdout).toContain('ALLOW_DOWNGRADE=1')
    expect(rollback.stdout).toContain('GATE-PASSED env=prod deploy=1')

    // A build-only preview never asks production what it serves.
    const preview = runEntryPoint(work, ['prod'], { DEPLOY: '0', ...STATIC_BUILD_ENV, VERIFY_LIVE_ORIGIN: 'file:///nonexistent' })
    expect(preview.status).toBe(0)
    expect(preview.stdout).toContain('GATE-PASSED env=prod deploy=0')
  })

  it('rejects an unknown flag and a second environment name', () => {
    expect(runEntryPoint(work, ['--nope']).status).not.toBe(0)
    expect(runEntryPoint(work, ['prod', 'dev']).status).not.toBe(0)
  })

  it('runs the prod config guard before the canonical deploy starts', () => {
    const source = readCanonicalDeploy()
    const cacheBust = source.indexOf('node scripts/add-cache-bust-meta.js "dist/$ENV"')
    const prodGuard = source.indexOf('node scripts/verify-prod-config.js --dist "dist/$ENV"')
    const deployBranch = source.indexOf('if [[ "$DEPLOY" == "1" ]]; then\n  stage "выкат')
    const deployCall = source.indexOf('deploy_prod "$ENV"', deployBranch)

    expect(cacheBust).toBeGreaterThanOrEqual(0)
    expect(prodGuard).toBeGreaterThan(cacheBust)
    expect(deployBranch).toBeGreaterThan(prodGuard)
    expect(deployCall).toBeGreaterThan(deployBranch)
  })
})

describe('build-prod.sh tracked public build flags (#3292)', () => {
  let work: string

  // The harness inherits the jest environment: the variable is unset or set
  // inside the script itself, so an operator's export cannot leak in.
  const sourceAfter = (envProd: string, setup: string) => {
    fs.writeFileSync(path.join(work, '.env.prod'), envProd, 'utf8')
    const result = runHarness(
      work,
      [setup, 'apply_env prod', 'apply_build_public_defaults prod', 'echo "SOURCE=[${EXPO_PUBLIC_AI_SIMILAR_SOURCE-unset}]"'].join('\n'),
    )
    expect(result.status).toBe(0)
    return /SOURCE=\[(.*)\]/.exec(result.stdout)?.[1]
  }

  beforeEach(() => {
    work = makeTempDir('build-prod-public-flags-')
  })

  afterEach(() => {
    removeDir(work)
  })

  it('turns the similar-articles blocks on when neither the machine env nor .env.prod mentions the flag', () => {
    expect(sourceAfter('EXPO_PUBLIC_API_URL=https://metravel.by\n', 'unset EXPO_PUBLIC_AI_SIMILAR_SOURCE')).toBe('static')
    // A commented-out line is not a value: dotenv skips it, so the default applies.
    expect(sourceAfter('# EXPO_PUBLIC_AI_SIMILAR_SOURCE=\n', 'unset EXPO_PUBLIC_AI_SIMILAR_SOURCE')).toBe('static')
  })

  it('keeps a value from .env.prod, an empty one included: the file decides, not the default', () => {
    expect(sourceAfter('EXPO_PUBLIC_AI_SIMILAR_SOURCE=service\n', 'unset EXPO_PUBLIC_AI_SIMILAR_SOURCE')).toBe('unset')
    expect(sourceAfter('EXPO_PUBLIC_API_URL=x\n  EXPO_PUBLIC_AI_SIMILAR_SOURCE=\n', 'unset EXPO_PUBLIC_AI_SIMILAR_SOURCE')).toBe('unset')
  })

  it('keeps a value exported by the operator, an empty one included', () => {
    expect(sourceAfter('EXPO_PUBLIC_API_URL=x\n', 'export EXPO_PUBLIC_AI_SIMILAR_SOURCE=service')).toBe('service')
    expect(sourceAfter('EXPO_PUBLIC_API_URL=x\n', 'export EXPO_PUBLIC_AI_SIMILAR_SOURCE=')).toBe('')
  })

  // #3217: the locale quest hubs are served by prod only (#3261, #3349).
  it('publishes the locale quest hubs on prod builds only, unless the env decides', () => {
    const hubsAfter = (env: string, envFile: string, setup: string) => {
      fs.writeFileSync(path.join(work, `.env.${env}`), envFile, 'utf8')
      const result = runHarness(
        work,
        [setup, `apply_env ${env}`, `apply_build_public_defaults ${env}`, 'echo "HUBS=[${EXPO_PUBLIC_QUEST_LOCALE_HUBS-unset}]"'].join('\n'),
      )
      expect(result.status).toBe(0)
      return /HUBS=\[(.*)\]/.exec(result.stdout)?.[1]
    }
    const unset = 'unset EXPO_PUBLIC_QUEST_LOCALE_HUBS'
    expect(hubsAfter('prod', 'EXPO_PUBLIC_API_URL=https://metravel.by\n', unset)).toBe('true')
    expect(hubsAfter('dev', 'EXPO_PUBLIC_API_URL=https://dev.metravel.by\n', unset)).toBe('unset')
    expect(hubsAfter('prod', 'EXPO_PUBLIC_QUEST_LOCALE_HUBS=false\n', unset)).toBe('unset')
    expect(hubsAfter('prod', 'EXPO_PUBLIC_API_URL=x\n', 'export EXPO_PUBLIC_QUEST_LOCALE_HUBS=false')).toBe('false')
  })

  it('is applied by build_env right after the env file, before the export starts', () => {
    const source = readCanonicalDeploy()
    const buildEnv = source.slice(source.indexOf('build_env() {'))
    const applied = buildEnv.indexOf('apply_build_public_defaults "$ENV"')
    expect(applied).toBeGreaterThan(buildEnv.indexOf('apply_env "$ENV"'))
    expect(applied).toBeLessThan(buildEnv.indexOf('scripts/build-web-safe.js'))
  })
})

describe('build-prod.sh .env lifecycle', () => {
  let work: string

  const ORIGINAL = 'APP_ENV=dev\nEXPO_PUBLIC_API_URL=http://localhost:8000\n'
  const PROD = 'APP_ENV=production\nEXPO_PUBLIC_API_URL=https://metravel.by\n'

  const seed = (withEnv: boolean) => {
    if (withEnv) fs.writeFileSync(path.join(work, '.env'), ORIGINAL, 'utf8')
    fs.writeFileSync(path.join(work, '.env.prod'), PROD, 'utf8')
  }

  const applyThen = (tail: string) =>
    runHarness(work, ['apply_env prod', 'cp .env applied.txt', tail].join('\n'))

  const applied = () => fs.readFileSync(path.join(work, 'applied.txt'), 'utf8')
  const envFile = () => path.join(work, '.env')

  beforeEach(() => {
    work = makeTempDir('build-prod-env-lifecycle-')
  })

  afterEach(() => {
    removeDir(work)
  })

  it('restores the original .env after a successful run', () => {
    seed(true)

    const result = applyThen('exit 0')

    expect(result.status).toBe(0)
    expect(applied()).toBe(PROD)
    expect(fs.readFileSync(envFile(), 'utf8')).toBe(ORIGINAL)
  })

  it('restores the original .env when the build fails', () => {
    seed(true)

    const result = applyThen('exit 7')

    expect(result.status).toBe(7)
    expect(applied()).toBe(PROD)
    expect(fs.readFileSync(envFile(), 'utf8')).toBe(ORIGINAL)
  })

  it('restores the original .env when the run is killed with SIGTERM', () => {
    seed(true)

    const result = applyThen('kill -TERM $$\nsleep 10')

    expect(result.status).toBe(143)
    expect(applied()).toBe(PROD)
    expect(fs.readFileSync(envFile(), 'utf8')).toBe(ORIGINAL)
  })

  it('restores the original .env when the run is interrupted with SIGINT', () => {
    seed(true)

    const result = applyThen('kill -INT $$\nsleep 10')

    expect(result.status).toBe(130)
    expect(applied()).toBe(PROD)
    expect(fs.readFileSync(envFile(), 'utf8')).toBe(ORIGINAL)
  })

  it('removes .env again when the tree had none before the build', () => {
    seed(false)

    const result = applyThen('exit 0')

    expect(result.status).toBe(0)
    expect(applied()).toBe(PROD)
    expect(fs.existsSync(envFile())).toBe(false)
  })

  // The restore decision is made from two globals, and `ENV_BACKUP_PRESENT`
  // defaults to 0. If the backup path is published before the snapshot is
  // taken, a signal caught in between makes the EXIT handler take the
  // "there was no .env" branch and DELETE the shared file it was written to
  // protect. A slow mktemp stub puts the signal exactly in that window.
  it('never deletes an existing .env when the run dies while taking the snapshot', () => {
    seed(true)

    const stubDir = path.join(work, 'stub-bin')
    fs.mkdirSync(stubDir, { recursive: true })
    const stub = path.join(stubDir, 'mktemp')
    fs.writeFileSync(
      stub,
      [
        '#!/bin/bash',
        'sleep 0.5',
        'for real in /usr/bin/mktemp /bin/mktemp; do',
        '  [ -x "$real" ] && exec "$real" "$@"',
        'done',
        'exit 1',
        '',
      ].join('\n'),
      'utf8',
    )
    fs.chmodSync(stub, 0o755)

    const result = runHarness(
      work,
      ['( sleep 0.2; kill -TERM $$ ) &', 'apply_env prod', 'echo NOT-REACHED'].join('\n'),
      { PATH: `${stubDir}:${process.env.PATH ?? ''}` },
    )

    expect(result.status).toBe(143)
    expect(result.stdout).not.toContain('NOT-REACHED')
    expect(fs.readFileSync(envFile(), 'utf8')).toBe(ORIGINAL)
  })

  // The original bug class: build_env and deploy_prod each installed their own
  // EXIT trap, and every later `trap ... EXIT` silently replaced the previous
  // one. A second installed handler would drop the .env restore again.
  it('keeps a single installed EXIT trap so no later handler can drop the .env restore', () => {
    const source = readCanonicalDeploy()
    const installed = (source.match(/^\s*trap\s+.*\bEXIT\b.*$/gm) ?? [])
      .map((line) => line.trim())
      .filter((line) => !/^trap\s+-\s+EXIT$/.test(line))

    expect(installed).toEqual(['trap on_exit EXIT'])
  })
})
