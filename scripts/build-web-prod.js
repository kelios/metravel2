#!/usr/bin/env node

require('./ensure-node-version').assertSupportedNode()

const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

const repoRoot = path.resolve(__dirname, '..')
const envProdPath = path.join(repoRoot, '.env.prod')
if (!fs.existsSync(envProdPath)) {
  console.error('Missing .env.prod. Run npm run worktree:bootstrap in an owned worktree; initialize the primary checkout environment if it is missing there too.')
  process.exit(1)
}
const distProdPath = path.join(repoRoot, 'dist', 'prod')
// Build into a staging dir and swap into dist/prod only after every step
// succeeds. This keeps the previous good build intact on failure — a crashed
// SEO/verify/cache-bust step must never leave dist/prod half-written.
const stagingPath = path.join(repoRoot, 'dist', '.prod-staging')
const exportPath = path.join(repoRoot, '.tmp', 'prod-web-export')

function parseEnvFile(filePath) {
  const vars = {}
  if (!fs.existsSync(filePath)) return vars
  const content = fs.readFileSync(filePath, 'utf8')
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq === -1) continue
    const key = line.slice(0, eq).trim()
    let value = line.slice(eq + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    if (key) vars[key] = value
  }
  return vars
}

// Cross-session build mutex shared with build-web-safe.js (see scripts/build-lock.js).
const { acquireBuildLock, registerBuildLockCleanup } = require('./build-lock')
registerBuildLockCleanup()

function runStep(command, args, extraEnv = {}) {
  const result = spawnSync(command, args, {
    cwd: repoRoot,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: {
      ...process.env,
      ...extraEnv,
    },
  })

  if (result.status !== 0) {
    process.exit(result.status || 1)
  }
}

function swapIntoPlace(from, to) {
  fs.rmSync(to, { recursive: true, force: true })
  fs.mkdirSync(path.dirname(to), { recursive: true })
  try {
    fs.renameSync(from, to)
  } catch (error) {
    // Windows can reject cross-handle renames (EPERM/EBUSY/ENOTEMPTY); fall
    // back to copy + remove so the swap still completes atomically enough.
    const recoverable = new Set(['EPERM', 'EBUSY', 'EXDEV', 'ENOTEMPTY', 'EACCES'])
    if (process.platform !== 'win32' && !recoverable.has(error && error.code)) {
      throw error
    }
    fs.cpSync(from, to, { recursive: true, force: true })
    fs.rmSync(from, { recursive: true, force: true })
  }
}

// Serialize prod builds: a concurrent build would corrupt the shared staging
// dir. The lock is released on any process exit.
acquireBuildLock()

const allowDirty =
  process.env.ALLOW_DIRTY === '1' || process.argv.includes('--allow-dirty')
// `--deploy 1` остаётся (#3272), хотя `dist/prod` с #3209 никто не публикует:
// это прод-образ для приёмки и перф-замеров, и его маркер источника должен
// называть чистый запушенный коммит. Сверку с живой ревизией (`--live-check`)
// этот путь не просит — её делает издатель, `scripts/deploy-prod.sh`.
runStep('node', [
  'scripts/assert-deployable-source.js',
  '--deploy',
  '1',
  '--allow-dirty',
  allowDirty ? '1' : '0',
])

// Do NOT touch dist/prod here — the last good build stays in place until the
// new build is fully assembled in staging.
fs.rmSync(stagingPath, { recursive: true, force: true })
fs.rmSync(exportPath, { recursive: true, force: true })

// Make .env.prod authoritative for the prod bundle. Expo loads `.env.local`
// (a gitignored dev override) with HIGHER priority than `.env`, so a developer's
// local API URL (e.g. a LAN IP like http://192.168.50.36) would otherwise be
// baked into the prod build and break login/API for all users. Values present
// in process.env win over every dotenv file, so injecting the parsed .env.prod
// vars into the build env closes that hole, and EXPO_NO_DOTENV keeps keys that
// exist only in a local dotenv file out of the bundle.
// #3849: the shared `.env` is no longer overwritten with `.env.prod`. The copy
// was never restored, so every local prod build left the checkout's `.env`
// pointing at production for all parallel sessions.
const prodEnvVars = parseEnvFile(envProdPath)

const buildEnv = {
  ...prodEnvVars,
  EXPO_NO_DOTENV: '1',
  NODE_ENV: 'production',
  EXPO_ENV: 'prod',
  EXPO_PUBLIC_RNW_SLIM: '1',
  EXPO_WEB_BUILD_MINIFY: 'true',
  EXPO_WEB_BUILD_GENERATE_SOURCE_MAP: 'false',
}

runStep('node', ['scripts/build-web-safe.js', '-p', 'web', '-c', '--output-dir', exportPath], buildEnv)
runStep('node', ['scripts/prepare-dist-prod.js', '--src', exportPath, '--dest', stagingPath])
runStep('node', ['scripts/postprocess-route-shells.js', '--dist', stagingPath])
runStep('node', ['scripts/guard-site-owner-name.js', '--dist', stagingPath])
runStep('node', ['scripts/copy-public-files.js', stagingPath])
runStep('node', ['scripts/books/copy-publication.cjs', stagingPath])
runStep('node', ['scripts/add-cache-bust-meta.js', stagingPath])
// #2088: add-cache-bust-meta.js is where the charset-position fix runs
// (scripts/lib/htmlCharset.js); guard it right after, before anything else
// treats staging as deployable.
runStep('node', ['scripts/guard-html-charset.js', '--dist', stagingPath])
runStep('node', ['scripts/guard-html-meta-description.js', '--dist', stagingPath])

// Fail-closed config gate: never swap a build that lost the prod config
// (missing Metrika / leaked LAN-dev API). Aborts before the artifact goes live.
runStep('node', ['scripts/verify-prod-config.js', '--dist', stagingPath])
runStep('node', [
  'scripts/assert-deployable-source.js',
  '--copy-marker',
  path.join(stagingPath, '.build-source.json'),
])

// All steps succeeded — atomically replace the previous build.
swapIntoPlace(stagingPath, distProdPath)
fs.rmSync(exportPath, { recursive: true, force: true })
