'use strict'

const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { parseEnv } = require('node:util')
const hash = (value) => crypto.createHash('sha256').update(value).digest('hex')

const EXTRA_COMPILER_ENV = new Set(['NODE_ENV', 'BABEL_ENV', 'APP_ENV', 'API_TIMEOUT', 'IS_LOCAL_API', 'PROD_API_URL',
  'META_FACEBOOK_CLIENT_TOKEN', 'AI_PICKS_DEV_PROXY_TARGET', 'SSR_API_ORIGIN', 'CI', 'DISABLE_GH_STUB', 'DISABLE_REANIMATED_STUB', 'ANALYZE_BUNDLE', 'APP_MANIFEST', 'NODE_OPTIONS'])
// The four deployment/cache inputs were already reviewed in #5315. They
// remain in the process environment for the operational mechanisms that use
// them, but do not describe the browser compiler. The Android setup marker is
// shell-local only (no repository consumer); strip it from the web child too.
const NON_COMPILER_ENV = new Set(['METRAVEL_METRO_CACHE_DIR', 'EXPO_METRO_CACHE_OUTPUT_DIR', 'METRAVEL_PROD_LANE',
  'METRAVEL_SOURCE_GATE_JS', 'METRAVEL_ANDROID_TOOLCHAIN_CONFIGURED'])
const LEGACY_COMPILER_ENV_CONTRACT = 'reviewed-web-compiler-env-v1'
const COMPILER_ENV_CONTRACT = 'reviewed-web-compiler-env-v2'
const KEY_NAME = /^[A-Z][A-Z0-9_]{0,127}$/
const PUBLIC_ENV_NAME = /^EXPO_PUBLIC_[A-Z0-9_]+$/
// Production wrapper + actual Expo 58 CLI/Metro configuration controls.
// Treat supported flags conservatively as inputs: even an optimization or
// config override that produces the same current bytes must be reviewed.
// Public Expo variables are deliberately *all* inputs (including new named
// features); Expo can inline them in browser code.
const KNOWN_PREFIXED_COMPILER_ENV = new Set([
  'METRAVEL_WEB_OUTPUT', 'METRAVEL_API_URL', 'METRAVEL_ACTOR_ID', 'METRAVEL_QUIET_METRO',
  'EXPO_ENV', 'EXPO_SERVER', 'EXPO_NO_INTERACTIVE', 'EXPO_NO_METRO_LAZY',
  'EXPO_WEB_BUILD_MINIFY', 'EXPO_WEB_BUILD_GENERATE_SOURCE_MAP', 'EXPO_NO_DOTENV',
  'EXPO_NO_CLIENT_ENV_VARS', 'EXPO_NO_BUNDLE_SPLITTING', 'EXPO_NO_CACHE_VARY',
  'EXPO_NO_CACHE', 'EXPO_METRO_CACHE_RESTORE_DIR', 'EXPO_METRO_NO_MAIN_FIELD_OVERRIDE',
  'EXPO_METRO_UNSTABLE_ERRORS', 'EXPO_OVERRIDE_METRO_CONFIG',
  'EXPO_UNSTABLE_METRO_OPTIMIZE_GRAPH', 'EXPO_UNSTABLE_TREE_SHAKING',
  'EXPO_UNSTABLE_LIVE_BINDINGS', 'EXPO_UNSTABLE_SERVER_FUNCTIONS', 'EXPO_USE_METRO_REQUIRE',
  'EXPO_WEB_DEV_HYDRATE', 'EXPO_PUBLIC_FOLDER', 'EXPO_DEBUG', 'EXPO_PROFILE',
  'EXPO_ATLAS', 'EXPO_UNSTABLE_ATLAS', 'EXPO_IMAGE_UTILS_NO_SHARP',
  'EXPO_FORCE_WEBCONTAINER_ENV', 'EXPO_NO_DEPENDENCY_VALIDATION',
  'EXPO_NO_TELEMETRY', 'EXPO_NO_TELEMETRY_DETACH', 'EXPO_OFFLINE',
])
const isCompilerKey = (name) => KEY_NAME.test(name) && !NON_COMPILER_ENV.has(name)
  && (PUBLIC_ENV_NAME.test(name) || EXTRA_COMPILER_ENV.has(name) || KNOWN_PREFIXED_COMPILER_ENV.has(name))
const isSortedUnique = (names) => Array.isArray(names) && names.length <= 512
  && names.every((name, i) => typeof name === 'string' && isCompilerKey(name)
    && (i === 0 || names[i - 1].localeCompare(name, 'en-US') < 0))
// Expo 58's loadEnvFiles returns "skipped" on an inherited nonempty loaded
// marker; parseProjectEnv still parses. Its internal config mode is likewise
// not an independently reviewed compiler input. Require a fresh canonical
// process rather than silently deleting inherited state with unknown meaning.
function assertFreshExpoEnvironment(env) {
  for (const name of ['__EXPO_ENV_LOADED', '__EXPO_CONFIG_MODE']) {
    if (Object.hasOwn(env, name)) {
      throw new Error(`Inherited Expo environment state is not allowed for canonical web export: ${name}`)
    }
  }
}

// These are the exact supported production wrapper inputs. The canonical
// deployment wrapper chooses the SSR shape from the backend capability and
// build-prod supplies the same command-local options to evidence and Expo.
const FIXED = Object.freeze({
  NODE_ENV: 'production', CI: '1', EXPO_NO_INTERACTIVE: '1', EXPO_ENV: 'prod',
  EXPO_NO_METRO_LAZY: 'true', EXPO_PUBLIC_RNW_SLIM: '1', EXPO_WEB_BUILD_MINIFY: 'true',
  EXPO_WEB_BUILD_GENERATE_SOURCE_MAP: 'false', METRAVEL_WEB_OUTPUT: 'server',
  EXPO_PUBLIC_WEB_RUNTIME_SSR: 'true', EXPO_PUBLIC_QUEST_WEB_RUNTIME_SSR: 'true',
})
const REQUIRED_SSR = ['METRAVEL_WEB_OUTPUT', 'EXPO_PUBLIC_WEB_RUNTIME_SSR', 'EXPO_PUBLIC_QUEST_WEB_RUNTIME_SSR']
const DEFAULTS = Object.freeze({ EXPO_PUBLIC_AI_SIMILAR_SOURCE: 'static', EXPO_PUBLIC_QUEST_LOCALE_HUBS: 'true' })
// The finite documented override surface, not arbitrary ambient EXPO_PUBLIC_*.
// Values outside this surface must be declared in the approved prod dotenv.
const OVERRIDES = new Map([
  ['EXPO_PUBLIC_AI_ASSISTANT', new Set(['', '1'])],
  ['EXPO_PUBLIC_AI_SIMILAR_SOURCE', new Set(['', 'static', 'service'])],
  ['EXPO_PUBLIC_QUEST_LOCALE_HUBS', new Set(['true', 'false'])],
  ['ANALYZE_BUNDLE', new Set(['0', '1'])],
  ['DISABLE_GH_STUB', new Set(['0', '1'])],
  ['DISABLE_REANIMATED_STUB', new Set(['0', '1'])],
  ['APP_MANIFEST', null], // Opaque explicit Expo config; still fingerprinted.
])
// Child gets only operational OS/process plumbing plus the approved compiler
// projection. User-specific shell flags outside this inventory do not reach
// Expo, while relevant unexpected values are rejected below, not ignored.
const OPERATIONAL_KEYS = new Set([
  'PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'TMPDIR', 'TMP', 'TEMP',
  'SYSTEMROOT', 'SystemRoot', 'WINDIR',
  'BUNDLE_BUDGET_RUN_ID', 'BUNDLE_PACKING_REPLAY_DRY', 'BUNDLE_NUMERIC_ID_REPLAY_DRY', 'MT_BUILD_LOCK_OWNED',
  'METRAVEL_METRO_CACHE_DIR', 'EXPO_METRO_CACHE_OUTPUT_DIR', 'METRAVEL_PROD_LANE',
  'METRAVEL_SOURCE_GATE_JS', 'METRO_DUMP_DIR',
])
function namedFailure(label, names) {
  const valid = [...new Set(names)].filter(name => KEY_NAME.test(name)).sort()
  throw new Error(`${label}: ${valid.join(', ') || '<invalid name>'}; review the canonical web compiler environment`)
}

// Accept only unambiguous simple declared uppercase references. Expo 58's
// grammar additionally supports adjacent references, dotted names and nested
// defaults. Those are unnecessary in the approved file and deliberately
// rejected instead of approximating their resolution or skipping a reference.
function unsafeDotenvReference(value, raw, explicit) {
  for (let i = 0; i < value.length; i++) {
    if (value[i] !== '$' || value[i - 1] === '\\') continue
    const next = value[i + 1] || ''
    if (!/[\w.{(]/.test(next)) continue // literal dollar, not Expo substitution
    const rest = value.slice(i)
    const braced = next === '{'
    const match = braced ? /^\$\{([A-Z][A-Z0-9_]*)\}/.exec(rest) : /^\$([A-Z][A-Z0-9_]*)/.exec(rest)
    if (!match) return true
    const suffix = value[i + match[0].length] || ''
    if (suffix === '$' || (!braced && /[-.:}a-z]/.test(suffix))) return true
    if (!Object.hasOwn(raw, match[1]) && !Object.hasOwn(explicit, match[1])) return true
    i += match[0].length - 1
  }
  return false
}

function resolveCompilerEnvironment(cwd, env = process.env) {
  assertFreshExpoEnvironment(env)
  const missingOrDifferentSsr = REQUIRED_SSR.filter(key => env[key] !== FIXED[key])
  if (missingOrDifferentSsr.length) namedFailure('Canonical SSR launcher settings missing or differ', missingOrDifferentSsr)
  if (Object.hasOwn(env, 'EXPO_NO_DOTENV')) namedFailure('Dotenv loading override is not allowed', ['EXPO_NO_DOTENV'])
  const expoEnv = require('@expo/env')
  const workingDotenv = path.join(cwd, '.env')
  const approvedDotenv = path.join(cwd, '.env.prod')
  const overlays = ['.env.local', '.env.production', '.env.production.local'].filter(file => fs.existsSync(path.join(cwd, file)))
  if (overlays.length) throw new Error(`Canonical web export forbids dotenv overlay file(s): ${overlays.join(', ')}`)
  let bytes, approved
  try { bytes = fs.readFileSync(workingDotenv); approved = fs.readFileSync(approvedDotenv) }
  catch { throw new Error('Canonical web export requires the approved production dotenv snapshot') }
  if (!bytes.equals(approved)) throw new Error('Canonical .env differs from approved .env.prod')
  let raw
  try { raw = parseEnv(approved.toString('utf8')) }
  catch { throw new Error('Approved production dotenv could not be parsed') }
  assertFreshExpoEnvironment(raw)
  if (Object.hasOwn(raw, 'EXPO_NO_DOTENV')) namedFailure('Dotenv loading override is not allowed', ['EXPO_NO_DOTENV'])
  // Node/module bootstrap state would act before the canonical compiler could
  // inspect it; do not activate such additions through dotenv or the shell.
  const unsafeBootstrap = ['NODE_OPTIONS', 'NODE_PATH', 'JEST_WORKER_ID'].filter(key => Object.hasOwn(env, key) || Object.hasOwn(raw, key))
  if (unsafeBootstrap.length) namedFailure('Unapproved Node/test bootstrap variable(s)', unsafeBootstrap)
  // No expansion from an unrelated shell. Detect references to an undeclared
  // variable without retaining or logging the value of the referring key.
  const explicit = { ...FIXED }
  for (const [key, values] of OVERRIDES) {
    if (!Object.hasOwn(env, key)) continue
    const value = env[key]
    if (typeof value !== 'string' || (values && !values.has(value))) namedFailure('Invalid documented compiler override', [key])
    explicit[key] = value
  }
  const differingFixed = Object.keys(FIXED).filter(key => Object.hasOwn(env, key) && env[key] !== FIXED[key])
  if (differingFixed.length) namedFailure('Canonical launcher setting differs', differingFixed)
  const unsafeReferences = Object.entries(raw).filter(([, value]) => unsafeDotenvReference(value, raw, explicit)).map(([key]) => key)
  if (unsafeReferences.length) namedFailure('Dotenv expansion uses an undeclared or ambiguous input', unsafeReferences)
  let parsed
  try {
    // Parse the approved source directly. Both files were proved byte-equal;
    // Expo treats both as non-.local dotenv inputs. The shared .env never
    // leaves our explicit read-only checks, and neither file is modified here.
    parsed = expoEnv.parseEnvFiles([approvedDotenv], { systemEnv: explicit })
    if (!bytes.equals(fs.readFileSync(workingDotenv)) || !approved.equals(fs.readFileSync(approvedDotenv))) {
      throw new Error('Dotenv moved while parsing')
    }
  } catch { throw new Error('Approved production dotenv could not be parsed consistently') }
  if (parsed.files.length !== 1 || path.basename(parsed.files[0]) !== '.env.prod') throw new Error('Approved dotenv was not parsed')
  assertFreshExpoEnvironment(parsed.env)
  const unknownDotenv = Object.keys(parsed.env).filter(key => !isCompilerKey(key))
  if (unknownDotenv.length) namedFailure('Unclassified production dotenv compiler variable(s)', unknownDotenv)
  const compiler = { ...DEFAULTS, ...parsed.env, ...explicit }
  if (Object.hasOwn(compiler, 'EXPO_PUBLIC_AI_ASSISTANT')) {
    if (compiler.EXPO_PUBLIC_AI_ASSISTANT === '') delete compiler.EXPO_PUBLIC_AI_ASSISTANT
    else if (compiler.EXPO_PUBLIC_AI_ASSISTANT !== '1') namedFailure('Invalid assistant export variant', ['EXPO_PUBLIC_AI_ASSISTANT'])
  }
  const unknown = Object.keys(env).filter(key => (key.startsWith('EXPO_') || key.startsWith('METRAVEL_'))
    && !NON_COMPILER_ENV.has(key) && !isCompilerKey(key))
  if (unknown.length) namedFailure('Unclassified production web compiler environment variable(s)', unknown)
  const differences = Object.keys(env).filter(key => isCompilerKey(key) && !Object.hasOwn(FIXED, key)
    && !OVERRIDES.has(key) && (!Object.hasOwn(compiler, key) || compiler[key] !== env[key]))
  if (differences.length) namedFailure('Unapproved ambient compiler override(s)', differences)
  const compiled = Object.entries(compiler).filter(([key]) => isCompilerKey(key)).sort(([a], [b]) => a.localeCompare(b, 'en-US'))
  const keys = compiled.map(([key]) => key)
  if (!isSortedUnique(keys)) throw new Error('Invalid production web compiler key set')
  const operational = Object.fromEntries(Object.entries(env).filter(([key]) => OPERATIONAL_KEYS.has(key)))
  const effective = { ...operational, ...compiler }
  // Expo 58 skips its loadEnvFiles when the loaded marker is present. We have
  // already loaded the approved dotenv into the exact child env, deliberately
  // treating these as input variables rather than letting Expo re-resolve them
  // from a clone or overwrite an explicit assistant-off selection. This marker
  // is created HERE only; inherited markers are always rejected.
  const childEnv = { ...effective, __EXPO_ENV_LOADED: '[]' }
  return {
    effective, childEnv, keys, fingerprint: hash(JSON.stringify(compiled)),
    dotenv: [{ name: '.env', sha256: hash(approved) }],
  }
}

module.exports = { COMPILER_ENV_CONTRACT, LEGACY_COMPILER_ENV_CONTRACT, isSortedUnique, resolveCompilerEnvironment }
