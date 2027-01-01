#!/usr/bin/env node

require('./ensure-node-version').assertSupportedNode();

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { assertHtmlChunkReloadGuards } = require('./lib/htmlChunkReloadGuard');
const { resolveWebOutput } = require('./lib/webOutput');
const { getJsBundleSignature, containedFile, assertServerExport, orderServerRoutes } = require('./lib/webServerArtifact');

const rootDir = path.resolve(__dirname, '..');

function getArgValue(flag, fallback = '') {
  const index = process.argv.indexOf(flag);
  if (index >= 0 && index + 1 < process.argv.length) {
    return String(process.argv[index + 1] || '').trim();
  }
  return fallback;
}

const outputDirArg = getArgValue('--output-dir', 'dist');
const outputDir = path.resolve(rootDir, outputDirArg);
const outputIndex = path.join(outputDir, 'index.html');
function getPassthroughArgs(argv = process.argv.slice(2)) {
  return argv.filter((arg, index, args) => {
    if (arg === '--output-dir') return false;
    if (index > 0 && args[index - 1] === '--output-dir') return false;
    return true;
  });
}

function hasPlatformFlag(args = []) {
  return args.some((arg, index) => {
    if (arg === '-p' || arg === '--platform') return true
    if (typeof arg === 'string' && arg.startsWith('--platform=')) return true
    if (typeof arg === 'string' && arg.startsWith('-p=')) return true
    return index > 0 && (args[index - 1] === '-p' || args[index - 1] === '--platform')
  })
}

function getExpoExportArgs(argv = process.argv.slice(2), resolvedOutputDir = outputDir, canonicalProduction = false) {
  if (canonicalProduction) assertCanonicalExportArgs(argv)
  const passthroughArgs = getPassthroughArgs(argv)
  const platformArgs = hasPlatformFlag(passthroughArgs) ? [] : ['-p', 'web']
  // Expo 58 delegates this exact option to Metro. One worker uses the
  // in-process transformer, avoiding a separate transform pool on the
  // canonical release host. This is a fixed scheduling bound, not a caller
  // override; development and noncanonical exports retain their defaults.
  const workerArgs = canonicalProduction ? ['--max-workers', '1'] : []
  return [...platformArgs, ...passthroughArgs, ...workerArgs, '--output-dir', resolvedOutputDir]
}

function hasClearFlag(args) {
  return args.includes('-c') || args.includes('--clear');
}

function createIsolatedExpoTempDir(projectRoot, now = Date.now(), pid = process.pid) {
  const tempRoot = path.join(projectRoot, '.tmp', 'expo-export');
  const dirName = `run-${now}-${pid}`;
  const tempDir = path.join(tempRoot, dirName);
  fs.mkdirSync(tempDir, { recursive: true });
  return tempDir;
}


function fileExists(filePath) {
  try {
    return fs.existsSync(filePath);
  } catch {
    return false;
  }
}


// The canonical production wrapper only passes platform, output path and
// optional cache clear. Expo's permissive argv also accepts --dev, source
// maps, --no-minify, positional project roots and more; those are not measured
// by the production context and must never enter an enrolled launch.
function assertCanonicalExportArgs(args) {
  const seen = new Set();
  const fail = () => { throw new Error('Canonical production web export permits only -p web, --clear and --output-dir'); };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    let kind;
    if (arg === '-c' || arg === '--clear') kind = 'clear';
    else if (arg === '-p' || arg === '--platform') {
      kind = 'platform';
      if (args[++i] !== 'web') fail();
    } else if (arg === '--output-dir') {
      kind = 'output';
      const target = args[++i];
      if (typeof target !== 'string' || !target || target.startsWith('-')) fail();
    } else fail();
    if (seen.has(kind)) fail();
    seen.add(kind);
  }
}

function getCompilerLaunchEnv(projectRoot, env = process.env, argv = []) {
  const launchEnv = {
    ...env,
    CI: '1',
    EXPO_NO_INTERACTIVE: env.EXPO_NO_INTERACTIVE || '1',
  };
  // Only the canonical production wrapper captures a run id. Verify the
  // exact compiler input identity before touching output or starting Metro;
  // standalone development/nonprod exports keep their existing behavior.
  if (!launchEnv.BUNDLE_BUDGET_RUN_ID) return launchEnv;
  assertCanonicalExportArgs(argv);
  return require('./lib/productionBundleEvidence').verifyCompilerEnvironment(projectRoot, launchEnv);
}

// Explicit, one-run diagnostic only: check stable lineage before Metro, using
// exactly the same projected environment/cwd as the forthcoming Expo child.
// This is an early failure diagnostic, not a cached admission or a substitute
// for the required serializer/publisher checks. Never expose a child exception
// or command output via a thrown error (the loader emits safe phase labels).
function preflightStableNumericReference(projectRoot, compilerEnv, requested) {
  if (requested === undefined || requested === '') return;
  if (requested !== '1') throw new Error('Invalid stable numeric diagnostic request');
  if (!compilerEnv.BUNDLE_BUDGET_RUN_ID) throw new Error('Stable numeric diagnostic requires canonical compiler context');
  if (Object.hasOwn(compilerEnv, 'MT_DIAGNOSTIC_STABLE_REFERENCE')) throw new Error('Stable numeric diagnostic is wrapper-only');
  const result = require('child_process').spawnSync(process.execPath, ['-e', `
    try {
      if (require('./scripts/lib/granularPackingReplayReceipt').preflightStableNumericReplay(process.cwd()))
        console.info('[build-web-safe] required stable numeric lineage preflight verified');
    } catch {
      console.error('[build-web-safe] required stable numeric lineage preflight failed');
      process.exitCode = 1;
    }
  `], { cwd: projectRoot, env: compilerEnv, stdio: 'inherit', timeout: 300000, killSignal: 'SIGKILL' });
  if (result.error || result.signal || result.status !== 0) {
    throw new Error('Required stable numeric lineage preflight failed before Metro');
  }
}

function main() {
  const outputMode = resolveWebOutput();
  const childEnv = getCompilerLaunchEnv(rootDir, process.env, process.argv.slice(2));
  // Share the cross-session build mutex with build-web-prod.js. When this
  // wrapper is spawned BY the prod build (which already holds the lock),
  // MT_BUILD_LOCK_OWNED=1 is inherited and acquireBuildLock() is a no-op.
  const { acquireBuildLock, releaseBuildLock } = require('./build-lock');
  process.once('exit', releaseBuildLock);
  acquireBuildLock();

  const passthroughArgs = getPassthroughArgs();
  const expoExportArgs = getExpoExportArgs(process.argv.slice(2), outputDir, Boolean(childEnv.BUNDLE_BUDGET_RUN_ID));

  // Prevent stale dist artifacts from making the readiness check pass immediately.
  try {
    fs.rmSync(outputIndex, { force: true });
  } catch {
    // no-op
  }

  const isolatedExpoTempDir = hasClearFlag(passthroughArgs)
    ? createIsolatedExpoTempDir(rootDir)
    : null;

  const cleanupIsolatedExpoTempDir = () => {
    if (!isolatedExpoTempDir) return;
    try {
      fs.rmSync(isolatedExpoTempDir, { recursive: true, force: true });
    } catch {
      // no-op
    }
  };

  const compilerEnv = {
    ...childEnv,
    ...(isolatedExpoTempDir
      ? { TMPDIR: isolatedExpoTempDir, TMP: isolatedExpoTempDir, TEMP: isolatedExpoTempDir }
      : null),
  };
  try {
    preflightStableNumericReference(rootDir, compilerEnv, process.env.MT_DIAGNOSTIC_STABLE_REFERENCE);
  } catch (error) {
    cleanupIsolatedExpoTempDir();
    throw error;
  }
  const child = spawn(
    process.execPath,
    ['./node_modules/expo/bin/cli', 'export', ...expoExportArgs],
    { cwd: rootDir, stdio: 'inherit', env: compilerEnv }
  );

  let interrupted = false;
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      interrupted = true;
      child.kill(signal);
      setTimeout(() => {
        if (child.exitCode == null && child.signalCode == null) child.kill('SIGKILL');
      }, 5000).unref();
    });
  }

  let exportReady = false;
  let terminatedByUs = false;
  let lastSignature = null;
  let stableTicks = 0;
  // 4 consecutive identical signatures (~1s of stability at 250ms poll) before
  // we trust that Metro has actually stopped writing. A single stable poll is
  // not enough: Metro writes split chunks in parallel, and a new chunk file
  // can appear *after* the first ready-detected tick. Without this debounce,
  // the SIGTERM grace period (500ms) races chunk creation and ships a 0-byte
  // file → "ReferenceError: __d is not defined" → white screen on prod.
  const REQUIRED_STABLE_TICKS = 4;

  // Server exports include a renderer and loader bundles written after client
  // chunks. Only a successful exporter exit proves those artifacts are final.
  const readinessTimer = outputMode === 'server' ? null : setInterval(() => {
    if (exportReady) return;

    const candidateIndex = path.join(outputDir, 'index.html');
    const signature = fileExists(candidateIndex)
      ? getJsBundleSignature(outputDir)
      : null;

    if (!signature) {
      lastSignature = null;
      stableTicks = 0;
      return;
    }

    if (signature === lastSignature) {
      stableTicks += 1;
    } else {
      lastSignature = signature;
      stableTicks = 1;
    }

    if (stableTicks < REQUIRED_STABLE_TICKS) return;

    // Re-verify right before committing — a chunk could have appeared on this
    // very tick after the readdir snapshot was taken.
    const finalSignature = getJsBundleSignature(outputDir);
    if (finalSignature !== lastSignature) {
      lastSignature = finalSignature;
      stableTicks = finalSignature ? 1 : 0;
      return;
    }

    exportReady = true;

    // Expo export can hang after writing artifacts; stop it once export is ready.
    setTimeout(() => {
      if (child.exitCode == null) {
        terminatedByUs = true;
        child.kill('SIGTERM');

        setTimeout(() => {
          if (child.exitCode == null) {
            child.kill('SIGKILL');
          }
        }, 2000);
      }
    }, 500);
  }, 250);

  child.on('error', (error) => {
    clearInterval(readinessTimer);
    cleanupIsolatedExpoTempDir();
    console.error('[build-web-safe] Failed to start expo export:', error);
    process.exit(1);
  });

  child.on('exit', (code) => {
    clearInterval(readinessTimer);
    cleanupIsolatedExpoTempDir();

    if (interrupted) {
      process.exit(typeof code === 'number' && code !== 0 ? code : 1);
      return;
    }

    if (code === 0 || (terminatedByUs && exportReady)) {
      try {
        if (outputMode === 'server') {
          orderServerRoutes(outputDir);
          const result = assertServerExport(outputDir);
          console.log(`[build-web-safe] SSR export verified: ${result.modules} modules, ${result.assets} client assets`);
          process.exit(0);
          return;
        }
        const { checked } = assertHtmlChunkReloadGuards(outputDir);
        console.log(`[build-web-safe] Chunk reload guard verified in ${checked} HTML files`);
        process.exit(0);
      } catch (error) {
        console.error('[build-web-safe] Invalid HTML chunk reload guard:', error.message);
        process.exit(1);
      }
      return;
    }

    process.exit(typeof code === 'number' ? code : 1);
  });
}

module.exports = {
  createIsolatedExpoTempDir,
  getCompilerLaunchEnv,
  preflightStableNumericReference,
  getExpoExportArgs,
  getPassthroughArgs,
  hasPlatformFlag,
  hasClearFlag,
  containedFile,
  assertServerExport,
  main,
};

if (require.main === module) {
  main();
}
