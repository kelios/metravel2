import fs from 'fs';
import path from 'path';

import { makeTempDir, removeDir, runNodeCli } from './cli-test-utils';

const {
  FLAG_ONLY_MODULES,
  NATIVE_RELEASE_AI_FLAGS,
  assertBundleWithoutDisabledAi,
  assertNativeReleaseAiFlags,
  findUndeclaredAiFlags,
  isNativeReleaseBundleCommand,
} = require('../../scripts/lib/nativeReleaseFlags');
const { createBuildEnvironment } = require('../../scripts/android-gradle-build');

const ROOT = path.resolve(__dirname, '../..');

const withDir = (run: (dir: string) => void) => {
  const dir = makeTempDir('metravel-native-flags-');
  try {
    run(dir);
  } finally {
    removeDir(dir);
  }
};

describe('AI flags of native release builds (#5239)', () => {
  it('declares every EXPO_PUBLIC_AI_* key the app reads, all off until #2888', () => {
    const contract = ['utils/aiPicksConfig.ts', 'utils/aiAssistantConfig.ts', 'utils/runtimeConfigContract.js']
      .map((file) => fs.readFileSync(path.join(ROOT, file), 'utf8'))
      .join('\n');
    const keys = new Set(contract.match(/EXPO_PUBLIC_AI_[A-Z_]*[A-Z]/g));
    expect([...keys].filter((key) => !(key in NATIVE_RELEASE_AI_FLAGS))).toEqual([]);
    expect(Object.values(NATIVE_RELEASE_AI_FLAGS).filter(Boolean)).toEqual([]);
  });

  it.each([
    'EXPO_PUBLIC_AI_PICKS',
    'EXPO_PUBLIC_AI_PICKS_URL',
    'EXPO_PUBLIC_AI_SIMILAR_SOURCE',
    'EXPO_PUBLIC_AI_ASSISTANT',
    'EXPO_PUBLIC_AI_ASSISTANT_URL',
    'EXPO_PUBLIC_AI_FUTURE_FEATURE',
  ])('rejects %s and names the key without its value', (key) => {
    expect(findUndeclaredAiFlags({ [key]: 'secret-value' })).toEqual([key]);
    expect(() => assertNativeReleaseAiFlags({ [key]: 'secret-value' }, 'Test')).toThrow(key);
    expect(() => assertNativeReleaseAiFlags({ [key]: 'secret-value' }, 'Test')).not.toThrow('secret-value');
  });

  // Metro folds the literal: "0" is a truthy string and still pulls the module in.
  it('accepts only absent or empty values', () => {
    expect(findUndeclaredAiFlags({ EXPO_PUBLIC_AI_PICKS: '', EXPO_PUBLIC_API_URL: 'x' })).toEqual([]);
    expect(findUndeclaredAiFlags({ EXPO_PUBLIC_AI_PICKS: '0' })).toEqual(['EXPO_PUBLIC_AI_PICKS']);
  });

  it('recognises only a production export:embed', () => {
    const embed = ['node', 'cli', 'export:embed', '--platform', 'ios'];
    expect(isNativeReleaseBundleCommand([...embed, '--dev', 'false'])).toBe(true);
    expect(isNativeReleaseBundleCommand([...embed, '--dev=false'])).toBe(true);
    expect(isNativeReleaseBundleCommand([...embed, '--dev', 'true'])).toBe(false);
    expect(isNativeReleaseBundleCommand(embed)).toBe(false);
    expect(isNativeReleaseBundleCommand(['node', 'cli', 'export', '-p', 'web'])).toBe(false);
  });

  it('builds the Android release environment with explicit flags and no dotenv', () => {
    withDir((dir) => {
      const prodEnv = path.join(dir, 'prod.env');
      fs.writeFileSync(prodEnv, 'EXPO_PUBLIC_API_URL=https://example.test\n');
      const base = { METRAVEL_ANDROID_PROD_ENV_PATH: prodEnv };
      expect(createBuildEnvironment('production', base)).toMatchObject({
        ...NATIVE_RELEASE_AI_FLAGS,
        EXPO_NO_DOTENV: '1',
      });
      expect(() => createBuildEnvironment('production', { ...base, EXPO_PUBLIC_AI_ASSISTANT: '1' }))
        .toThrow('EXPO_PUBLIC_AI_ASSISTANT');
      fs.appendFileSync(prodEnv, 'EXPO_PUBLIC_AI_PICKS=1\n');
      expect(() => createBuildEnvironment('production', base)).toThrow('EXPO_PUBLIC_AI_PICKS');
    });
  });

  it('keeps AI flags available to the local debug build', () => {
    expect(createBuildEnvironment('debug', { EXPO_PUBLIC_AI_PICKS: '1' })).toMatchObject({
      EXPO_PUBLIC_AI_PICKS: '1',
    });
  });

  it('stops metro.config.js of a release bundle before Metro starts', () => {
    const load = (dev: string) => runNodeCli(
      ['-e', "require('./metro.config.js')", '--', 'export:embed', '--platform', 'android', '--dev', dev],
      { NODE_ENV: 'development', EXPO_PUBLIC_AI_PICKS: '1' },
      { cwd: ROOT },
    );
    const release = load('false');
    expect(release.status).not.toBe(0);
    expect(release.stderr).toContain('EXPO_PUBLIC_AI_PICKS');
    expect(load('true').status).toBe(0);
  });

  it('detects modules of a disabled feature in the finished bundle', () => {
    withDir((dir) => {
      const map = path.join(dir, 'bundle.map');
      const write = (sources: string[]) =>
        fs.writeFileSync(map, JSON.stringify({ sections: [{ map: { sources } }] }));
      write(['/app/index.tsx']);
      expect(() => assertBundleWithoutDisabledAi(map)).not.toThrow();
      for (const [flag, modulePath] of Object.entries(FLAG_ONLY_MODULES)) {
        expect([modulePath, fs.existsSync(path.join(ROOT, modulePath as string))]).toEqual([modulePath, true]);
        write(['/app/index.tsx', `/${modulePath}`]);
        expect(() => assertBundleWithoutDisabledAi(map)).toThrow(flag);
      }
      write([]);
      expect(() => assertBundleWithoutDisabledAi(map)).toThrow('no sources');
      expect(() => assertBundleWithoutDisabledAi(path.join(dir, 'absent.map'))).toThrow('missing');
    });
  });
});
