#!/usr/bin/env node

const { spawn } = require('node:child_process');
const { execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { StringDecoder } = require('node:string_decoder');
const { acquireBuildLock, releaseBuildLock } = require('./build-lock');
const { applyE2EEnvFiles } = require('./e2e-env-files');

const rootDir = path.join(__dirname, '..');
// Тот же набор env-файлов, что читает `playwright.config.ts`. Без этого прямой
// запуск сервера собирает бандл по `.env`, игнорируя `.env.e2e`, и фича-флаги
// бандла расходятся с ожиданиями тестов.
applyE2EEnvFiles(rootDir);
if (Object.prototype.hasOwnProperty.call(process.env, 'NO_COLOR')) {
  delete process.env.NO_COLOR;
}
if (Object.prototype.hasOwnProperty.call(process.env, 'FORCE_COLOR')) {
  delete process.env.FORCE_COLOR;
}
const distIndex = path.join(rootDir, 'dist', 'index.html');
const distJsDir = path.join(rootDir, 'dist', '_expo', 'static', 'js', 'web');
const distMetaPath = path.join(rootDir, 'dist', '.e2e-build-meta.json');
const requiredStaticRoutePaths = [
  path.join(rootDir, 'dist', 'search.html'),
  path.join(rootDir, 'dist', 'travelsby.html'),
  path.join(rootDir, 'dist', 'travels', '[param].html'),
];
const envPath = path.join(rootDir, '.env');
const BENIGN_EXPO_EXPORT_SHUTDOWN_WARNING =
  'Something prevented Expo from exiting, forcefully exiting now.';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createSignalInterruption(targetProcess = process) {
  let interruptedSignal = null;
  let rejectInterruption;
  const promise = new Promise((_, reject) => {
    rejectInterruption = reject;
  });
  const handlers = new Map();

  for (const signal of ['SIGINT', 'SIGTERM']) {
    const handler = () => {
      if (interruptedSignal) return;
      interruptedSignal = signal;
      rejectInterruption(new Error(`[e2e-webserver] Interrupted by ${signal}`));
    };
    handlers.set(signal, handler);
    targetProcess.on(signal, handler);
  }

  return {
    promise,
    get signal() {
      return interruptedSignal;
    },
    dispose() {
      for (const [signal, handler] of handlers) {
        targetProcess.off(signal, handler);
      }
    },
  };
}

function signalExitCode(signal) {
  return signal === 'SIGINT' ? 130 : 143;
}

function readJsonIfExists(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function buildEnvFileContent(originalContent, overrides) {
  const newline = originalContent.includes('\r\n') ? '\r\n' : '\n';
  const overrideKeys = new Set(Object.keys(overrides));
  const preservedLines = originalContent.split(/\r?\n/).filter((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return true;
    const separatorIndex = trimmed.indexOf('=');
    if (separatorIndex === -1) return true;
    return !overrideKeys.has(trimmed.slice(0, separatorIndex).trim());
  });

  while (preservedLines.at(-1) === '') preservedLines.pop();

  const overrideLines = Object.entries(overrides).map(([key, value]) => `${key}=${value}`);
  return `${[...preservedLines, ...overrideLines].join(newline)}${newline}`;
}

async function withTemporaryEnvOverrides(filePath, overrides, action) {
  const existed = fs.existsSync(filePath);
  const originalContents = existed ? fs.readFileSync(filePath) : null;
  const originalText = originalContents ? originalContents.toString('utf8') : '';

  try {
    fs.writeFileSync(filePath, buildEnvFileContent(originalText, overrides), 'utf8');
    return await action();
  } finally {
    if (existed) {
      fs.writeFileSync(filePath, originalContents);
    } else {
      fs.rmSync(filePath, { force: true });
    }
  }
}

function listJavaScriptFiles(directoryPath) {
  if (!fs.existsSync(directoryPath)) return [];
  return fs.readdirSync(directoryPath, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directoryPath, entry.name);
    if (entry.isDirectory()) return listJavaScriptFiles(entryPath);
    return entry.isFile() && entry.name.endsWith('.js') ? [entryPath] : [];
  });
}

function assertE2EArtifactConfig({
  expectedApiBase,
  jsDirectory = distJsDir,
  metaPath = distMetaPath,
}) {
  const meta = readJsonIfExists(metaPath);
  const expectedConfig = {
    EXPO_PUBLIC_E2E: 'true',
    EXPO_PUBLIC_IS_LOCAL_API: 'false',
    EXPO_PUBLIC_API_URL: expectedApiBase,
  };

  for (const [key, expectedValue] of Object.entries(expectedConfig)) {
    if (meta?.expoPublic?.[key] !== expectedValue) {
      throw new Error(
        `[e2e-webserver] E2E artifact metadata mismatch for ${key}: expected ${expectedValue}`
      );
    }
  }

  const jsFiles = listJavaScriptFiles(jsDirectory);
  if (jsFiles.length === 0) {
    throw new Error('[e2e-webserver] E2E artifact contains no JavaScript bundles');
  }

  const bundleContents = jsFiles.map((filePath) => fs.readFileSync(filePath, 'utf8'));
  const authBundleContents = bundleContents
    .filter((contents) => contents.includes('/user/google-login/'));
  if (authBundleContents.length === 0) {
    throw new Error('[e2e-webserver] E2E artifact contains no Google auth API bundle');
  }

  const inlinedE2EFlag = /([A-Za-z_$][\w$]*)\s*=\s*['"]true['"]\s*===\s*String\(\s*['"]true['"]\s*\)\.toLowerCase\(\)[\s\S]{0,1000}?isE2E\s*:\s*\1\b/;
  const hasExpectedApiBase = bundleContents.some((contents) =>
    contents.includes(expectedApiBase)
  );
  const hasInlinedE2EFlag = bundleContents.some((contents) => inlinedE2EFlag.test(contents));
  const trimmedExpectedApiBase = String(expectedApiBase).trim().replace(/\/+$/, '');
  const normalizedExpectedApiBase = /\/api$/i.test(trimmedExpectedApiBase)
    ? trimmedExpectedApiBase
    : `${trimmedExpectedApiBase}/api`;
  const expectedAbsoluteAuthUrl = new URL(
    `${normalizedExpectedApiBase}/user/google-login/`
  );
  const hasConflictingAbsoluteAuthUrl = authBundleContents.some((contents) =>
    (contents.match(/(?:https?:)?\/\/[^'"`\s]+\/user\/google-login\//g) || []).some((url) => {
      try {
        const candidate = new URL(url, expectedAbsoluteAuthUrl);
        return (
          candidate.origin !== expectedAbsoluteAuthUrl.origin ||
          candidate.pathname !== expectedAbsoluteAuthUrl.pathname
        );
      } catch {
        return true;
      }
    })
  );
  if (!hasExpectedApiBase || !hasInlinedE2EFlag || hasConflictingAbsoluteAuthUrl) {
    throw new Error(
      `[e2e-webserver] E2E auth bundle does not contain the configured API base and E2E mode ${expectedApiBase}`
    );
  }
}

function describeBuildExit(child) {
  if (child.signalCode != null) return `signal ${child.signalCode}`;
  if (child.exitCode != null) return `code ${child.exitCode}`;
  return null;
}

async function waitForBuildArtifact(child, isReady, artifactName, { startedAt, timeoutMs }) {
  while (true) {
    const exit = describeBuildExit(child);
    // A nonzero exit is still a failure if the exporter left behind a file.
    if (exit && (child.signalCode != null || child.exitCode !== 0)) {
      throw new Error(`[e2e-webserver] Web export exited with ${exit} while waiting for ${artifactName}`);
    }

    let ready = false;
    try {
      ready = isReady();
    } catch {
      // A file can disappear between stat and readdir; retry while the child is alive.
    }
    if (ready) return;
    if (exit) {
      throw new Error(`[e2e-webserver] Web export exited with ${exit} before writing ${artifactName}`);
    }

    const remaining = timeoutMs - (Date.now() - startedAt);
    if (remaining <= 0) throw new Error(`Timed out waiting for ${artifactName} (${timeoutMs}ms); web export still running`);
    await sleep(Math.min(500, remaining));
  }
}

function hasEntryBundleSync() {
  try {
    if (!fs.existsSync(distJsDir)) return false;
    const files = fs.readdirSync(distJsDir);
    return !!files.find((f) => f.startsWith('entry-') && f.endsWith('.js'));
  } catch {
    return false;
  }
}

function hasRequiredStaticRoutesSync() {
  return requiredStaticRoutePaths.every((filePath) => fs.existsSync(filePath));
}

function waitForProcessExit(child, timeoutMs) {
  if (!child || child.exitCode != null || child.signalCode != null) {
    return Promise.resolve(true);
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (exited) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.off('exit', onExit);
      resolve(exited);
    };
    const onExit = () => finish(true);
    const timer = setTimeout(() => finish(false), timeoutMs);

    child.once('exit', onExit);
    if (child.exitCode != null || child.signalCode != null) {
      finish(true);
    }
  });
}

function assertStableE2EBuild() {
  const missing = [
    ...(fs.existsSync(distIndex) ? [] : [distIndex]),
    ...(hasEntryBundleSync() ? [] : [distJsDir]),
    ...requiredStaticRoutePaths.filter((filePath) => !fs.existsSync(filePath)),
  ];

  if (missing.length > 0) {
    throw new Error(
      `[e2e-webserver] Web export is incomplete after build shutdown. Missing: ${missing
        .map((filePath) => path.relative(rootDir, filePath))
        .join(', ')}`
    );
  }
}

function killProcessTree(child) {
  if (!child || child.exitCode != null || child.signalCode != null) return;
  try {
    child.kill('SIGTERM');
  } catch {
    // ignore
  }
  setTimeout(() => {
    try {
      if (child.exitCode == null && child.signalCode == null) child.kill('SIGKILL');
    } catch {
      // ignore
    }
  }, 5000).unref?.();
}

function listListeningPids(port) {
  try {
    const raw = String(
      execSync(`lsof -nP -tiTCP:${port} -sTCP:LISTEN`, {
        cwd: rootDir,
        stdio: ['ignore', 'pipe', 'ignore'],
      }) || ''
    )
      .trim()
      .split(/\r?\n/)
      .map((value) => Number(value.trim()))
      .filter((value) => Number.isFinite(value) && value > 0);
    return raw;
  } catch {
    return [];
  }
}

function readProcessCommand(pid) {
  try {
    return String(
      execSync(`ps -p ${pid} -o command=`, {
        cwd: rootDir,
        stdio: ['ignore', 'pipe', 'ignore'],
      }) || ''
    ).trim();
  } catch {
    return '';
  }
}

function killStaleLocalWebServers(port) {
  const listeningPids = listListeningPids(port);
  const stalePids = [];
  for (const pid of listeningPids) {
    if (pid === process.pid) continue;
    const command = readProcessCommand(pid);
    const isManagedE2EServer =
      command.includes(path.join('scripts', 'serve-web-build.js')) &&
      command.includes(rootDir);

    if (!isManagedE2EServer) continue;

    console.warn(
      `[e2e-webserver] Port ${port} is occupied by stale local server (pid=${pid}). Stopping it before restart.`
    );

    try {
      process.kill(pid, 'SIGTERM');
      stalePids.push(pid);
    } catch {
      // ignore
    }
  }
  return stalePids;
}

async function waitForPortRelease(port, stalePids, timeoutMs = 5000) {
  if (!Array.isArray(stalePids) || stalePids.length === 0) return;

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const remaining = listListeningPids(port).filter((pid) => stalePids.includes(pid));
    if (remaining.length === 0) return;
    await sleep(150);
  }

  const remaining = listListeningPids(port).filter((pid) => stalePids.includes(pid));
  if (remaining.length === 0) return;

  for (const pid of remaining) {
    console.warn(
      `[e2e-webserver] Port ${port} is still occupied after SIGTERM (pid=${pid}). Sending SIGKILL.`
    );
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // ignore
    }
  }

  const killDeadline = Date.now() + 2000;
  while (Date.now() < killDeadline) {
    const active = listListeningPids(port).filter((pid) => remaining.includes(pid));
    if (active.length === 0) return;
    await sleep(100);
  }

  const active = listListeningPids(port).filter((pid) => remaining.includes(pid));
  if (active.length > 0) {
    throw new Error(
      `[e2e-webserver] Failed to free port ${port}; lingering server pid(s): ${active.join(', ')}`
    );
  }
}

function sanitizedEnv(baseEnv) {
  const nextEnv = { ...baseEnv };
  if (Object.prototype.hasOwnProperty.call(nextEnv, 'NO_COLOR')) {
    delete nextEnv.NO_COLOR;
  }
  if (Object.prototype.hasOwnProperty.call(nextEnv, 'FORCE_COLOR')) {
    delete nextEnv.FORCE_COLOR;
  }
  return nextEnv;
}

function pipeBuildOutput(stream, target) {
  let pending = '';
  // #1649: `String(chunk)` decoded every pipe chunk on its own, so a Cyrillic
  // build message split across a chunk boundary printed U+FFFD. StringDecoder
  // carries the incomplete tail over to the next chunk.
  const decoder = new StringDecoder('utf8');

  stream.on('data', (chunk) => {
    pending += decoder.write(chunk);
    const parts = pending.split(/(\r?\n)/);
    pending = '';

    for (let index = 0; index < parts.length; index += 2) {
      const text = parts[index] || '';
      const newline = parts[index + 1] || '';
      if (!newline && index === parts.length - 1) {
        pending = text;
        break;
      }

      const line = `${text}${newline}`;
      if (line.includes(BENIGN_EXPO_EXPORT_SHUTDOWN_WARNING)) continue;
      target.write(line);
    }
  });

  stream.on('end', () => {
    // decoder.end() flushes a trailing incomplete sequence; without it a build
    // whose last bytes are half a character would drop them silently.
    pending += decoder.end();
    if (!pending) return;
    if (!pending.includes(BENIGN_EXPO_EXPORT_SHUTDOWN_WARNING)) {
      target.write(pending);
    }
    pending = '';
  });
}

function getGitBuildStamp(cwd) {
  const result = {
    head: null,
    statusHash: null,
  };

  try {
    const head = String(execSync('git rev-parse HEAD', { cwd, stdio: ['ignore', 'pipe', 'ignore'] }) || '')
      .trim();
    result.head = head || null;
  } catch {
    // ignore (no git)
  }

  try {
    const status = String(execSync('git status --porcelain', { cwd, stdio: ['ignore', 'pipe', 'ignore'] }) || '');
    const stagedDiff = String(
      execSync('git diff --cached --no-ext-diff --binary', {
        cwd,
        maxBuffer: 50 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'ignore'],
      }) || ''
    );
    const worktreeDiff = String(
      execSync('git diff --no-ext-diff --binary', {
        cwd,
        maxBuffer: 50 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'ignore'],
      }) || ''
    );
    const hash = crypto
      .createHash('sha1')
      .update(status)
      .update('\n--staged--\n')
      .update(stagedDiff)
      .update('\n--worktree--\n')
      .update(worktreeDiff)
      .digest('hex');
    result.statusHash = hash;
  } catch {
    // ignore (no git)
  }

  return result;
}

const { resolveE2EStartupBudget } = require('./e2e-startup-budget');

async function main() {
  const { exportTimeoutMs: buildTimeoutMs, exitGraceMs: buildExitGraceMs } = resolveE2EStartupBudget();
  const e2eWebPort = Number(process.env.E2E_WEB_PORT || '8085');
  const e2eApiBase = `http://127.0.0.1:${e2eWebPort}`;
  const forceRebuild = String(process.env.E2E_FORCE_REBUILD || '') === '1';

  const staleServerPids = killStaleLocalWebServers(e2eWebPort);
  await waitForPortRelease(e2eWebPort, staleServerPids);

  process.env.EXPO_PUBLIC_E2E = 'true';
  process.env.EXPO_PUBLIC_IS_LOCAL_API = 'false';
  process.env.EXPO_PUBLIC_API_URL = e2eApiBase;

  const buildMeta = {
    expoPublic: {
      EXPO_PUBLIC_E2E: 'true',
      EXPO_PUBLIC_IS_LOCAL_API: 'false',
      EXPO_PUBLIC_API_URL: e2eApiBase,
    },
    git: getGitBuildStamp(rootDir),
    node: process.version,
    createdAt: new Date().toISOString(),
  };

  const existingMeta = readJsonIfExists(distMetaPath);
  const canReuseBuild =
    !forceRebuild &&
    fs.existsSync(distIndex) &&
    hasEntryBundleSync() &&
    hasRequiredStaticRoutesSync() &&
    existingMeta &&
    existingMeta.expoPublic &&
    existingMeta.expoPublic.EXPO_PUBLIC_E2E === buildMeta.expoPublic.EXPO_PUBLIC_E2E &&
    existingMeta.expoPublic.EXPO_PUBLIC_IS_LOCAL_API === buildMeta.expoPublic.EXPO_PUBLIC_IS_LOCAL_API &&
    existingMeta.expoPublic.EXPO_PUBLIC_API_URL === buildMeta.expoPublic.EXPO_PUBLIC_API_URL &&
    // Prevent stale dist reuse when local source changes.
    // Without a source stamp, an env-only match cannot prove that dist is current.
    buildMeta.git?.head &&
    buildMeta.git?.statusHash &&
    existingMeta.git &&
    existingMeta.git.head === buildMeta.git.head &&
    existingMeta.git.statusHash === buildMeta.git.statusHash;

  if (canReuseBuild) {
    console.log('[e2e-webserver] Reusing existing dist build');
  } else {
    console.log(`[e2e-webserver] Building web export (force=${forceRebuild ? '1' : '0'})`);
  }

  if (!canReuseBuild) {
    // The child build normally acquires this mutex itself, but that would be
    // too late: .env is patched before it starts. Hold the shared build lock
    // across both the temporary override and its exact restoration.
    const interruption = createSignalInterruption();
    let preparationFailure = null;
    acquireBuildLock();
    try {
      await withTemporaryEnvOverrides(
        envPath,
        {
          EXPO_PUBLIC_E2E: 'true',
          EXPO_PUBLIC_IS_LOCAL_API: 'false',
          EXPO_PUBLIC_API_URL: e2eApiBase,
        },
        async () => {
          // Force a rebuild even if a previous `dist/index.html` exists.
          // Otherwise the readiness check can pass before the new env reaches the bundle.
          if (fs.existsSync(distIndex)) {
            fs.unlinkSync(distIndex);
          }

          // `--clear` is mandatory because Metro does not invalidate transformed
          // modules when only Expo public env values change.
          const buildCommand =
            process.platform === 'win32' ? process.env.ComSpec || 'cmd.exe' : 'npm';
          const buildArgs =
            process.platform === 'win32'
              ? ['/d', '/s', '/c', 'npm run build:web -- --no-bytecode --clear']
              : ['run', 'build:web', '--', '--no-bytecode', '--clear'];
          const exportBudget = { startedAt: Date.now(), timeoutMs: buildTimeoutMs };
          const build = spawn(buildCommand, buildArgs, {
            cwd: rootDir,
            stdio: ['ignore', 'pipe', 'pipe'],
            env: sanitizedEnv(process.env),
          });
          const buildStartFailure = new Promise((_, reject) => {
            build.once('error', (error) => {
              reject(new Error(`[e2e-webserver] Failed to start web export: ${error.message}`));
            });
          });
          pipeBuildOutput(build.stdout, process.stdout);
          pipeBuildOutput(build.stderr, process.stderr);

          let buildFailure = null;
          let stopFailure = null;
          const buildLifecycle = async () => {
            await waitForBuildArtifact(build, () => fs.existsSync(distIndex), distIndex, exportBudget);
            await waitForBuildArtifact(build, hasEntryBundleSync, `entry bundle in ${distJsDir}`, exportBudget);
            for (const requiredRoutePath of requiredStaticRoutePaths) {
              await waitForBuildArtifact(build, () => fs.existsSync(requiredRoutePath), requiredRoutePath, exportBudget);
            }

            const exitedWithoutInterruption = await waitForProcessExit(build, buildExitGraceMs);
            if (exitedWithoutInterruption && (build.exitCode !== 0 || build.signalCode != null)) {
              throw new Error(`[e2e-webserver] Web export exited with ${describeBuildExit(build)} after writing artifacts`);
            }
            if (!exitedWithoutInterruption) {
              killProcessTree(build);
              const stopped = await waitForProcessExit(build, 7000);
              if (!stopped) {
                throw new Error(
                  '[e2e-webserver] Web export did not stop before artifact verification'
                );
              }
            }
            await sleep(500);
            assertStableE2EBuild();
            writeJson(distMetaPath, buildMeta);
          };
          try {
            await Promise.race([buildStartFailure, interruption.promise, buildLifecycle()]);
          } catch (error) {
            buildFailure = error;
          } finally {
            if (build.exitCode == null && build.signalCode == null) {
              killProcessTree(build);
              const stopped = await waitForProcessExit(build, 7000);
              if (!stopped) {
                stopFailure = new Error(
                  '[e2e-webserver] Web export did not stop before .env restoration'
                );
              }
            }
          }
          if (buildFailure) throw buildFailure;
          if (stopFailure) throw stopFailure;
        }
      );
    } catch (error) {
      preparationFailure = error;
    } finally {
      releaseBuildLock();
      interruption.dispose();
    }

    if (interruption.signal) {
      process.exit(signalExitCode(interruption.signal));
    }
    if (preparationFailure) throw preparationFailure;
  }

  assertE2EArtifactConfig({ expectedApiBase: e2eApiBase });

  // Serve the built export.
  const server = spawn(process.execPath, [path.join(__dirname, 'serve-web-build.js')], {
    cwd: rootDir,
    stdio: 'inherit',
    env: sanitizedEnv(process.env),
  });

  const shutdown = () => {
    killProcessTree(server);
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  server.on('exit', (code) => process.exit(typeof code === 'number' ? code : 0));
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = {
  assertE2EArtifactConfig,
  assertStableE2EBuild,
  buildEnvFileContent,
  createSignalInterruption,
  hasRequiredStaticRoutesSync,
  killProcessTree,
  signalExitCode,
  withTemporaryEnvOverrides,
  waitForBuildArtifact,
  waitForProcessExit,
};
