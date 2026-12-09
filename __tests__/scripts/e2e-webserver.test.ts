const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const { makeTempDir, removeDir } = require('./cli-test-utils');

const {
  assertE2EArtifactConfig,
  buildEnvFileContent,
  createSignalInterruption,
  killProcessTree,
  signalExitCode,
  waitForBuildArtifact,
  waitForProcessExit,
  withTemporaryEnvOverrides,
} = require('../../scripts/e2e-webserver');

const { resolveE2EStartupBudget } = require('../../scripts/e2e-startup-budget');

describe('e2e startup budgets', () => {
  it.each([
    [{}, 540_000, 600_000],
    [{ CI: 'true' }, 900_000, 960_000],
    [{ CI: 'true', E2E_BUILD_TIMEOUT_MS: '720000' }, 720_000, 780_000],
    [{ E2E_BUILD_TIMEOUT_MS: '1000' }, 1000, 600_000],
    [{ CI: 'true', E2E_BUILD_TIMEOUT_MS: 'Infinity' }, 900_000, 960_000],
    [{ E2E_BUILD_TIMEOUT_MS: '-1' }, 540_000, 600_000],
  ])('keeps the web-server deadline outside the build deadline (%j)', (env, exportTimeoutMs, serverTimeoutMs) => {
    expect(resolveE2EStartupBudget(env)).toEqual({ exportTimeoutMs, exitGraceMs: 15_000, serverTimeoutMs });
  });

  it('reserves an explicitly longer exit grace in the outer deadline', () => {
    expect(resolveE2EStartupBudget({ CI: 'true', E2E_BUILD_EXIT_GRACE_MS: '75000' }))
      .toEqual({ exportTimeoutMs: 900_000, exitGraceMs: 75_000, serverTimeoutMs: 1_020_000 });
  });
});

describe('e2e webserver build lifecycle', () => {
  it.each([
    { exitCode: 23, signalCode: null, message: 'exited with code 23 while waiting for dist/index.html' },
    { exitCode: null, signalCode: 'SIGKILL', message: 'exited with signal SIGKILL while waiting for dist/index.html' },
    { exitCode: 0, signalCode: null, message: 'exited with code 0 before writing dist/index.html' },
  ])('reports a premature build exit ($message) on the first poll', async ({ exitCode, signalCode, message }) => {
    jest.useFakeTimers();
    const child: { exitCode: number | null; signalCode: string | null } = { exitCode: null, signalCode: null };
    try {
      const completed = expect(waitForBuildArtifact(child, () => false, 'dist/index.html', { startedAt: Date.now(), timeoutMs: 540_000 }))
        .rejects.toThrow(message);
      child.exitCode = exitCode;
      child.signalCode = signalCode;
      await jest.advanceTimersByTimeAsync(500);
      await completed;
    } finally {
      jest.useRealTimers();
    }
  });

  it('does not accept an artifact left by a failed exporter', async () => {
    await expect(waitForBuildArtifact({ exitCode: 1, signalCode: null }, () => true, 'dist/index.html', { startedAt: Date.now(), timeoutMs: 540_000 }))
      .rejects.toThrow('exited with code 1 while waiting for dist/index.html');
  });

  it('accepts a complete artifact after a successful exit', async () => {
    await expect(waitForBuildArtifact({ exitCode: 0, signalCode: null }, () => true, 'dist/index.html', { startedAt: Date.now(), timeoutMs: 540_000 }))
      .resolves.toBeUndefined();
  });

  it('shares one export deadline across a late first artifact and missing later artifacts', async () => {
    jest.useFakeTimers();
    const child = { exitCode: null, signalCode: null };
    const budget = { startedAt: Date.now(), timeoutMs: 1000 };
    let indexReady = false;
    try {
      const completed = expect((async () => {
        await waitForBuildArtifact(child, () => indexReady, 'dist/index.html', budget);
        await waitForBuildArtifact(child, () => false, 'entry.js', budget);
      })()).rejects.toThrow('Timed out waiting for entry.js (1000ms); web export still running');
      indexReady = true;
      await jest.advanceTimersByTimeAsync(500);
      await jest.advanceTimersByTimeAsync(500);
      await completed;
    } finally {
      jest.useRealTimers();
    }
  });

  it('distinguishes a live timeout from an already exited exporter', async () => {
    await expect(waitForBuildArtifact({ exitCode: null, signalCode: null }, () => false, 'dist/index.html', { startedAt: Date.now(), timeoutMs: 1 }))
      .rejects.toThrow('Timed out waiting for dist/index.html (1ms); web export still running');
  });

  it('waits for the export process to exit before serving the build', async () => {
    const child = new EventEmitter() as EventEmitter & {
      exitCode: number | null;
      signalCode: NodeJS.Signals | null;
    };
    child.exitCode = null;
    child.signalCode = null;

    const exitPromise = waitForProcessExit(child, 1000);
    child.exitCode = 0;
    child.emit('exit', 0, null);

    await expect(exitPromise).resolves.toBe(true);
  });

  it('returns false when the export process exceeds the grace period', async () => {
    const child = new EventEmitter() as EventEmitter & {
      exitCode: number | null;
      signalCode: NodeJS.Signals | null;
    };
    child.exitCode = null;
    child.signalCode = null;

    await expect(waitForProcessExit(child, 1)).resolves.toBe(false);
  });

  it('accepts a process that already exited', async () => {
    await expect(
      waitForProcessExit({ exitCode: 0, signalCode: null }, 1000),
    ).resolves.toBe(true);
  });

  it('escalates to SIGKILL when a process stays alive after SIGTERM', () => {
    jest.useFakeTimers();
    const child = {
      exitCode: null,
      signalCode: null,
      killed: false,
      kill: jest.fn(function (this: { killed: boolean }) {
        this.killed = true;
      }),
    };

    try {
      killProcessTree(child);
      expect(child.kill).toHaveBeenCalledWith('SIGTERM');
      jest.advanceTimersByTime(5000);
      expect(child.kill).toHaveBeenCalledWith('SIGKILL');
    } finally {
      jest.useRealTimers();
    }
  });

  it('turns SIGTERM into a catchable interruption so env restoration can finish', async () => {
    const targetProcess = new EventEmitter();
    const interruption = createSignalInterruption(targetProcess);
    const tempDir = makeTempDir('metravel-e2e-env-');
    const envPath = path.join(tempDir, '.env');
    const original = Buffer.from('ORIGINAL=value\r\nEXPO_PUBLIC_E2E=false\r\n', 'utf8');
    fs.writeFileSync(envPath, original);

    try {
      const action = withTemporaryEnvOverrides(
        envPath,
        { EXPO_PUBLIC_E2E: 'true' },
        async () => interruption.promise
      );
      targetProcess.emit('SIGTERM');

      await expect(action).rejects.toThrow('Interrupted by SIGTERM');
      expect(fs.readFileSync(envPath)).toEqual(original);
      expect(interruption.signal).toBe('SIGTERM');
      expect(signalExitCode(interruption.signal)).toBe(143);
    } finally {
      interruption.dispose();
      removeDir(tempDir);
    }
  });

  it('replaces stale E2E values instead of preserving them', () => {
    const result = buildEnvFileContent(
      '# EXPO_PUBLIC_E2E=false\nEXPO_PUBLIC_E2E=false\nEXPO_PUBLIC_API_URL=https://metravel.by\n',
      {
        EXPO_PUBLIC_E2E: 'true',
        EXPO_PUBLIC_IS_LOCAL_API: 'false',
        EXPO_PUBLIC_API_URL: 'http://127.0.0.1:8085',
      }
    );

    expect(result).toContain('# EXPO_PUBLIC_E2E=false');
    expect(result).not.toContain('\nEXPO_PUBLIC_E2E=false\n');
    expect(result.match(/^EXPO_PUBLIC_E2E=/gm)).toHaveLength(1);
    expect(result).toContain('EXPO_PUBLIC_E2E=true');
    expect(result).toContain('EXPO_PUBLIC_API_URL=http://127.0.0.1:8085');
  });

  it('restores the exact env file after a forced build failure', async () => {
    const tempDir = makeTempDir('metravel-e2e-env-');
    const envPath = path.join(tempDir, '.env');
    const original = Buffer.from('ORIGINAL=value\r\nEXPO_PUBLIC_E2E=false\r\n', 'utf8');
    fs.writeFileSync(envPath, original);

    try {
      await expect(
        withTemporaryEnvOverrides(envPath, { EXPO_PUBLIC_E2E: 'true' }, async () => {
          expect(fs.readFileSync(envPath, 'utf8')).toContain('EXPO_PUBLIC_E2E=true');
          throw new Error('forced build failure');
        })
      ).rejects.toThrow('forced build failure');
      expect(fs.readFileSync(envPath)).toEqual(original);
    } finally {
      removeDir(tempDir);
    }
  });

  it('restores the exact env file after a successful build action', async () => {
    const tempDir = makeTempDir('metravel-e2e-env-');
    const envPath = path.join(tempDir, '.env');
    const original = Buffer.from('ORIGINAL=value\nEXPO_PUBLIC_E2E=false\n', 'utf8');
    fs.writeFileSync(envPath, original);

    try {
      await withTemporaryEnvOverrides(envPath, { EXPO_PUBLIC_E2E: 'true' }, async () => {
        expect(fs.readFileSync(envPath, 'utf8')).toContain('EXPO_PUBLIC_E2E=true');
      });
      expect(fs.readFileSync(envPath)).toEqual(original);
    } finally {
      removeDir(tempDir);
    }
  });

  it('removes a temporary env file that did not exist before the build', async () => {
    const tempDir = makeTempDir('metravel-e2e-env-');
    const envPath = path.join(tempDir, '.env');

    try {
      await withTemporaryEnvOverrides(envPath, { EXPO_PUBLIC_E2E: 'true' }, async () => {
        expect(fs.existsSync(envPath)).toBe(true);
      });
      expect(fs.existsSync(envPath)).toBe(false);
    } finally {
      removeDir(tempDir);
    }
  });

  it('fails closed when artifact metadata or bundled API config is stale', () => {
    const tempDir = makeTempDir('metravel-e2e-artifact-');
    const jsDirectory = path.join(tempDir, 'js');
    const metaPath = path.join(tempDir, 'meta.json');
    fs.mkdirSync(jsDirectory);
    fs.writeFileSync(
      path.join(jsDirectory, 'entry.js'),
      'const e="true"===String("false").toLowerCase(); resolve({isE2E:e}); const api="https://metravel.by/user/google-login/";'
    );
    fs.writeFileSync(
      metaPath,
      JSON.stringify({
        expoPublic: {
          EXPO_PUBLIC_E2E: 'true',
          EXPO_PUBLIC_IS_LOCAL_API: 'false',
          EXPO_PUBLIC_API_URL: 'http://127.0.0.1:8085',
        },
      })
    );

    try {
      expect(() =>
        assertE2EArtifactConfig({
          expectedApiBase: 'http://127.0.0.1:8085',
          jsDirectory,
          metaPath,
        })
      ).toThrow('does not contain the configured API base and E2E mode');

      fs.writeFileSync(
        path.join(jsDirectory, 'entry.js'),
        'const e="true"===String("true").toLowerCase(); resolve({isE2E:e}); const api="http://127.0.0.1:8085/api/user/google-login/";'
      );
      expect(() =>
        assertE2EArtifactConfig({
          expectedApiBase: 'http://127.0.0.1:8085',
          jsDirectory,
          metaPath,
        })
      ).not.toThrow();

      fs.writeFileSync(
        path.join(jsDirectory, 'entry.js'),
        'const e="true"===String("true").toLowerCase(); resolve({isE2E:e}); const api="http://127.0.0.1:8085";'
      );
      fs.writeFileSync(
        path.join(jsDirectory, 'auth.js'),
        'const googleLoginPath="/user/google-login/";'
      );
      expect(() =>
        assertE2EArtifactConfig({
          expectedApiBase: 'http://127.0.0.1:8085',
          jsDirectory,
          metaPath,
        })
      ).not.toThrow();

      fs.writeFileSync(
        path.join(jsDirectory, 'entry.js'),
        'const e="true"===String("false").toLowerCase(); resolve({isE2E:e}); const api="http://127.0.0.1:8085";'
      );
      expect(() =>
        assertE2EArtifactConfig({
          expectedApiBase: 'http://127.0.0.1:8085',
          jsDirectory,
          metaPath,
        })
      ).toThrow('does not contain the configured API base and E2E mode');

      fs.writeFileSync(
        path.join(jsDirectory, 'entry.js'),
        'const e="true"===String("true").toLowerCase(); resolve({isE2E:e}); const api="https://metravel.by";'
      );
      expect(() =>
        assertE2EArtifactConfig({
          expectedApiBase: 'http://127.0.0.1:8085',
          jsDirectory,
          metaPath,
        })
      ).toThrow('does not contain the configured API base and E2E mode');

      fs.writeFileSync(
        path.join(jsDirectory, 'entry.js'),
        'const e="true"===String("true").toLowerCase(); resolve({isE2E:e}); const api="http://127.0.0.1:8085";'
      );

      fs.writeFileSync(
        path.join(jsDirectory, 'stale-auth.js'),
        'const e="true"===String("").toLowerCase(); resolve({isE2E:e}); const api="https://metravel.by/user/google-login/";'
      );
      expect(() =>
        assertE2EArtifactConfig({
          expectedApiBase: 'http://127.0.0.1:8085',
          jsDirectory,
          metaPath,
        })
      ).toThrow('does not contain the configured API base and E2E mode');

      fs.writeFileSync(
        path.join(jsDirectory, 'stale-auth.js'),
        'const api="//metravel.by/user/google-login/";'
      );
      expect(() =>
        assertE2EArtifactConfig({
          expectedApiBase: 'http://127.0.0.1:8085',
          jsDirectory,
          metaPath,
        })
      ).toThrow('does not contain the configured API base and E2E mode');
    } finally {
      removeDir(tempDir);
    }
  });
});
