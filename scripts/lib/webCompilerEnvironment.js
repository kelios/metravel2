'use strict'

const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const hash = (value) => crypto.createHash('sha256').update(value).digest('hex')

const EXTRA_COMPILER_ENV = new Set(['NODE_ENV', 'BABEL_ENV', 'APP_ENV', 'API_TIMEOUT', 'IS_LOCAL_API', 'PROD_API_URL',
  'META_FACEBOOK_CLIENT_TOKEN', 'CI', 'DISABLE_GH_STUB', 'DISABLE_REANIMATED_STUB', 'ANALYZE_BUNDLE', 'APP_MANIFEST', 'NODE_OPTIONS'])
// The four deployment/cache inputs were already reviewed in #5315. They
// remain in the process environment for the operational mechanisms that use
// them, but do not describe the browser compiler. The Android setup marker is
// shell-local only (no repository consumer); strip it from the web child too.
const NON_COMPILER_ENV = new Set(['METRAVEL_METRO_CACHE_DIR', 'EXPO_METRO_CACHE_OUTPUT_DIR', 'METRAVEL_PROD_LANE',
  'METRAVEL_SOURCE_GATE_JS', 'METRAVEL_ANDROID_TOOLCHAIN_CONFIGURED'])
const COMPILER_ENV_CONTRACT = 'reviewed-web-compiler-env-v1'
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
    && (i === 0 || names[i - 1].localeCompare(name) < 0))
const stripAndroidMarker = (env) => {
  const clean = { ...env }
  delete clean.METRAVEL_ANDROID_TOOLCHAIN_CONFIGURED
  return clean
}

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

function resolveCompilerEnvironment(cwd, env = process.env) {
  assertFreshExpoEnvironment(env)
  const expoEnv = require('@expo/env')
  const effective = stripAndroidMarker(env)
  expoEnv.setNodeEnv('production', { systemEnv: effective })
  const parsed = expoEnv.parseProjectEnv(cwd, { mode: 'production', systemEnv: effective, silent: true })
  Object.assign(effective, { ...parsed.env, ...effective })
  delete effective.METRAVEL_ANDROID_TOOLCHAIN_CONFIGURED
  assertFreshExpoEnvironment(effective)
  const unknown = Object.keys(effective).filter(name => (name.startsWith('EXPO_') || name.startsWith('METRAVEL_'))
    && !NON_COMPILER_ENV.has(name) && !isCompilerKey(name))
  if (unknown.length) {
    // Variable names only, never values or arbitrary malformed environment names.
    const names = unknown.filter(name => KEY_NAME.test(name)).sort()
    throw new Error(`Unclassified production web compiler environment variable(s): ${names.join(', ') || '<invalid name>'}; review the compiler environment contract`)
  }
  const compiled = Object.entries(effective).filter(([name]) => isCompilerKey(name))
    .sort(([a], [b]) => a.localeCompare(b))
  const keys = compiled.map(([key]) => key)
  if (!isSortedUnique(keys)) throw new Error('Invalid production web compiler key set')
  return {
    effective, keys, fingerprint: hash(JSON.stringify(compiled)),
    dotenv: parsed.files.map(file => ({ name: path.basename(file), sha256: hash(fs.readFileSync(file)) })),
  }
}


module.exports = { COMPILER_ENV_CONTRACT, isSortedUnique, stripAndroidMarker, resolveCompilerEnvironment }
