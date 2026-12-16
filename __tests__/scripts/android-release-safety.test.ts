import fs from 'fs';
import path from 'path';

import { makeTempDir, removeDir } from './cli-test-utils';

const {
  PROTECTED_TRACKS,
  assertProtectedTracksUnchanged,
  maxVersionCodeFromTracks,
  normalizeTrack,
  parseArgs,
} = require('../../scripts/android-play-release');
const {
  REQUIRED_GRADLE_PROPERTIES,
  createBuildEnvironment,
  findMissingReleaseOptimizations,
  getFacebookBuildConfig,
  readAndroidManifestMetaData,
  readAndroidResource,
  usesReactNativeSourceBuild,
  verifyFacebookAndroidResources,
} = require('../../scripts/android-gradle-build');
const {
  loadAndroidReleaseEnvironment,
} = require('../../scripts/android-release-secrets');
const {
  javaVersionSupported,
  nodeVersionSupported,
} = require('../../scripts/android-release-agent');
const {
  IMMUTABLE_TRACKS,
  TESTING_TRACKS,
  assertTestingTracksUpdated,
  parseTestingArgs,
} = require('../../scripts/android-play-testing-release');

const ROOT = path.resolve(__dirname, '../..');

describe('Android release safety contract', () => {
  it('contains no Android or all-platform EAS commands', () => {
    const packageJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    const scripts = Object.values(packageJson.scripts).join('\n');

    expect(scripts).not.toMatch(/eas\s+build[^\n]*--platform\s+android/);
    expect(scripts).not.toMatch(/eas\s+submit[^\n]*--platform\s+android/);
    expect(scripts).not.toMatch(/eas\s+(?:build|submit)[^\n]*--platform\s+all/);
  });

  it('keeps eas.json iOS-only', () => {
    const easConfig = JSON.parse(fs.readFileSync(path.join(ROOT, 'eas.json'), 'utf8'));

    expect(JSON.stringify(easConfig)).not.toContain('"android"');
  });

  it('does not allow a caller-selected Play track', () => {
    expect(PROTECTED_TRACKS).toEqual(['alpha', 'internal', 'beta']);
    expect(() => parseArgs(['upload-production', '--track', 'alpha'])).toThrow(
      'unsupported argument: --track'
    );
    expect(() => parseArgs(['upload-production', '--aab'])).toThrow('--aab requires a path');
  });

  it('allows only the explicit closed/internal testing release pair', () => {
    expect(TESTING_TRACKS).toEqual(['alpha', 'internal']);
    expect(IMMUTABLE_TRACKS).toEqual(['production', 'beta']);
    expect(
      parseTestingArgs(['upload-testing', '--aab', 'candidate.aab', '--commit'])
    ).toMatchObject({
      command: 'upload-testing',
      aab: 'candidate.aab',
      commit: true,
    });
    expect(() =>
      parseTestingArgs(['upload-testing', '--track', 'beta'])
    ).toThrow('unsupported argument: --track');
  });

  it('requires both testing tracks to contain the requested completed release', () => {
    const valid = {
      alpha: normalizeTrack({
        track: 'alpha',
        releases: [{ status: 'completed', versionCodes: ['15'] }],
      }),
      internal: normalizeTrack({
        track: 'internal',
        releases: [{ status: 'completed', versionCodes: ['15'] }],
      }),
    };

    expect(() => assertTestingTracksUpdated(valid, 15)).not.toThrow();
    expect(() =>
      assertTestingTracksUpdated(
        {
          ...valid,
          internal: normalizeTrack({
            track: 'internal',
            releases: [{ status: 'completed', versionCodes: ['14'] }],
          }),
        },
        15
      )
    ).toThrow('testing Google Play track was not updated as requested: internal');
  });

  it('detects any change to a protected track snapshot', () => {
    const alpha = normalizeTrack({
      track: 'alpha',
      releases: [{ status: 'completed', versionCodes: ['11'] }],
    });
    const emptyInternal = normalizeTrack({ track: 'internal', releases: [] });
    const emptyBeta = normalizeTrack({ track: 'beta', releases: [] });
    const before = { alpha, internal: emptyInternal, beta: emptyBeta };

    expect(() => assertProtectedTracksUnchanged(before, before)).not.toThrow();
    expect(() =>
      assertProtectedTracksUnchanged(before, {
        ...before,
        alpha: normalizeTrack({
          track: 'alpha',
          releases: [{ status: 'completed', versionCodes: ['12'] }],
        }),
      })
    ).toThrow('protected Google Play track changed inside the edit: alpha');
  });

  it('requires a new versionCode instead of reusing the closed-test build', () => {
    expect(
      maxVersionCodeFromTracks([
        { track: 'alpha', releases: [{ status: 'completed', versionCodes: ['11'] }] },
        { track: 'production', releases: [] },
      ])
    ).toBe(11);
  });

  it('configures release signing through the Expo Gradle mod', async () => {
    const withAndroidReleaseSafety = require('../../plugins/withAndroidReleaseSafety');
    const { mods } = withAndroidReleaseSafety({});
    const contents = `android {
    signingConfigs {
        debug {
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            signingConfig signingConfigs.debug
        }
    }
    packagingOptions {
    }
}
dependencies {
    implementation("com.facebook.react:react-android")
}
`;
    const { modResults } = await mods.android.appBuildGradle({
      modRequest: {},
      modResults: { language: 'groovy', contents },
    });
    const gradle = modResults.contents;
    const buildTypesStart = gradle.indexOf('buildTypes {');
    const packagingOptionsStart = gradle.indexOf('packagingOptions {', buildTypesStart);
    expect(buildTypesStart).toBeGreaterThan(-1);
    expect(packagingOptionsStart).toBeGreaterThan(buildTypesStart);

    const buildTypesBlock = gradle.slice(buildTypesStart, packagingOptionsStart);
    const releaseBlock = buildTypesBlock.slice(buildTypesBlock.indexOf('release {'));

    expect(releaseBlock).not.toMatch(/signingConfig\s+signingConfigs\.debug/);
    expect(releaseBlock).toMatch(/signingConfig\s+signingConfigs\.release/);
    expect(gradle).toContain('METRAVEL_ANDROID_KEYSTORE_PATH');

    const buildScript = fs.readFileSync(path.join(ROOT, 'scripts/android-build.sh'), 'utf8');
    expect(buildScript).toContain('android-release-agent.js');

    const secretLoader = fs.readFileSync(
      path.join(ROOT, 'scripts/android-release-secrets.js'),
      'utf8'
    );
    expect(secretLoader).toContain('metravel-android-upload-store-password');
    expect(secretLoader).not.toMatch(
      /METRAVEL_ANDROID_KEYSTORE_PASSWORD:\s*["'][^"']+["']/
    );

    const gradleRunner = fs.readFileSync(
      path.join(ROOT, 'scripts/android-gradle-build.js'),
      'utf8'
    );
    expect(gradleRunner).toContain("NODE_ENV: 'production'");
    expect(gradleRunner).toContain('LOCAL_ENV_PATH');
    expect(gradleRunner).toContain('PROD_ENV_PATH');
    expect(gradleRunner).toContain(
      "[task, '--no-daemon', '--no-parallel', '--max-workers=2']"
    );
    expect(gradleRunner).toContain("[task, '--no-daemon']");
    expect(gradleRunner).toContain('verifyFacebookAndroidResources');

    const releaseAgent = fs.readFileSync(
      path.join(ROOT, 'scripts/android-release-agent.js'),
      'utf8'
    );
    expect(releaseAgent).toContain('resolveGoogleServicesFile');
    expect(releaseAgent).toContain('google-services.json is missing');
  });

  it('loads a portable release bundle without macOS Keychain', () => {
    const root = makeTempDir('metravel-android-secrets-');
    const secrets = path.join(root, '.secrets');
    fs.mkdirSync(secrets);
    fs.writeFileSync(path.join(secrets, 'upload.jks'), 'fixture');
    fs.writeFileSync(
      path.join(secrets, 'android.env'),
      'EXPO_PUBLIC_API_URL=https://example.test\n'
    );
    fs.writeFileSync(path.join(secrets, 'play.json'), '{}');
    fs.writeFileSync(
      path.join(secrets, 'metravel-android-release.json'),
      JSON.stringify({
        version: 1,
        keystorePath: '.secrets/upload.jks',
        keystorePassword: 'fixture-store-password',
        keyAlias: 'metravel-upload',
        keyPassword: 'fixture-key-password',
        productionEnvPath: '.secrets/android.env',
        serviceAccountPath: '.secrets/play.json',
      })
    );

    try {
      const environment = loadAndroidReleaseEnvironment({
        rootDir: root,
        environment: {},
        allowKeychain: false,
      });
      expect(environment).toMatchObject({
        METRAVEL_ANDROID_KEYSTORE_PATH: path.join(secrets, 'upload.jks'),
        METRAVEL_ANDROID_KEYSTORE_PASSWORD: 'fixture-store-password',
        METRAVEL_ANDROID_KEY_ALIAS: 'metravel-upload',
        METRAVEL_ANDROID_KEY_PASSWORD: 'fixture-key-password',
        METRAVEL_ANDROID_PROD_ENV_PATH: path.join(secrets, 'android.env'),
        GOOGLE_PLAY_SERVICE_ACCOUNT_PATH: path.join(secrets, 'play.json'),
      });
    } finally {
      removeDir(root);
    }
  });

  it('uses the portable production environment when configured', () => {
    const root = makeTempDir('metravel-android-env-');
    const productionEnv = path.join(root, 'android.env');
    fs.writeFileSync(
      productionEnv,
      'EXPO_PUBLIC_API_URL=https://portable.example.test\n'
    );
    try {
      expect(
        createBuildEnvironment('production', {
          METRAVEL_ANDROID_PROD_ENV_PATH: productionEnv,
        })
      ).toMatchObject({
        EXPO_PUBLIC_API_URL: 'https://portable.example.test',
        NODE_ENV: 'production',
        EXPO_ENV: 'prod',
      });
    } finally {
      removeDir(root);
    }
  });

  it('accepts the pinned Node line and supported local JDKs', () => {
    expect(nodeVersionSupported('22.13.1')).toBe(true);
    expect(nodeVersionSupported('22.18.0')).toBe(true);
    expect(nodeVersionSupported('20.19.4')).toBe(false);
    expect(javaVersionSupported(17)).toBe(true);
    expect(javaVersionSupported(21)).toBe(true);
    expect(javaVersionSupported(11)).toBe(false);
    expect(javaVersionSupported(22)).toBe(false);
  });

  it('fails closed when native Facebook Login credentials are incomplete', () => {
    expect(() =>
      getFacebookBuildConfig({
        EXPO_PUBLIC_FACEBOOK_LOGIN_ENABLED: 'true',
        EXPO_PUBLIC_META_APP_ID: '0',
      })
    ).toThrow('Facebook Login is enabled');

    expect(
      getFacebookBuildConfig({
        EXPO_PUBLIC_FACEBOOK_LOGIN_ENABLED: 'true',
        EXPO_PUBLIC_META_APP_ID: '123456789',
        META_FACEBOOK_CLIENT_TOKEN: 'client-token',
      })
    ).toEqual({
      enabled: true,
      appId: '123456789',
      clientToken: 'client-token',
    });
  });

  describe.each(['debug', 'production'])('%s Facebook resources', (mode) => {
    it.each([true, false])('keeps auto-init off with login enabled=%s', (enabled) => {
      const dir = makeTempDir('metravel-android-facebook-');
      const values = path.join(dir, 'values.xml');
      const manifest = path.join(dir, 'AndroidManifest.xml');
      const env = {
        EXPO_PUBLIC_FACEBOOK_LOGIN_ENABLED: String(enabled),
        EXPO_PUBLIC_META_APP_ID: '123456789',
        META_FACEBOOK_CLIENT_TOKEN: 'client-token',
      };
      const verify = () => verifyFacebookAndroidResources(mode, env, { values, manifest });
      const autoInit = (value: string) =>
        `<meta-data android:name="com.facebook.sdk.AutoInitEnabled" android:value="${value}" />`;
      const appId = enabled ? '123456789' : '0';
      try {
        fs.writeFileSync(values, `<resources>
          <string name="facebook_app_id">${appId}</string>
          <string name="facebook_client_token">${enabled ? 'client-token' : '0'}</string>
          <string name="fb_login_protocol_scheme">fb${appId}</string>
        </resources>`);
        fs.writeFileSync(manifest, autoInit('false'));
        expect(verify).not.toThrow();
        for (const metadata of [autoInit('true'), '']) {
          fs.writeFileSync(manifest, metadata);
          expect(verify).toThrow('do not match');
        }
        fs.writeFileSync(manifest, autoInit('false'));
        fs.writeFileSync(values, fs.readFileSync(values, 'utf8').replace(
          /"facebook_client_token">[^<]+/, '"facebook_client_token">wrong'
        ));
        expect(verify).toThrow('do not match');
      } finally {
        removeDir(dir);
      }
    });
  });

  it('reads generated Android resource values without logging credentials', () => {
    const xml = `
      <resources>
        <string name="facebook_app_id" translatable="false">123456789</string>
        <bool name="facebook_auto_init_enabled">true</bool>
      </resources>
    `;

    expect(readAndroidResource(xml, 'string', 'facebook_app_id')).toBe('123456789');
    expect(readAndroidResource(xml, 'bool', 'facebook_auto_init_enabled')).toBe('true');
    expect(readAndroidResource(xml, 'string', 'missing')).toBe('');
  });

  it('reads Facebook auto-init from the merged Android manifest', () => {
    const manifest = `
      <manifest xmlns:android="http://schemas.android.com/apk/res/android">
        <application>
          <meta-data
            android:name="com.facebook.sdk.AutoInitEnabled"
            android:value="true" />
        </application>
      </manifest>
    `;

    expect(
      readAndroidManifestMetaData(
        manifest,
        'com.facebook.sdk.AutoInitEnabled'
      )
    ).toBe('true');
    expect(readAndroidManifestMetaData(manifest, 'missing')).toBe('');
  });
});

// Regression guard for #1110: a stale android/ used to build a release with R8
// silently disabled, and Gradle still reported BUILD SUCCESSFUL.
describe('release optimisations reach android/ (#1110)', () => {
  const APPLIED_GRADLE_PROPERTIES = REQUIRED_GRADLE_PROPERTIES.join('\n');
  const APPLIED_APP_GRADLE =
    'proguardFiles getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro"';

  it('reports nothing missing once the config plugin has been applied', () => {
    expect(
      findMissingReleaseOptimizations({
        gradleProperties: APPLIED_GRADLE_PROPERTIES,
        appBuildGradle: APPLIED_APP_GRADLE,
      })
    ).toEqual([]);
  });

  it('flags a native project generated without the release plugin', () => {
    const missing = findMissingReleaseOptimizations({
      gradleProperties: 'org.gradle.jvmargs=-Xmx2048m',
      appBuildGradle:
        'proguardFiles getDefaultProguardFile("proguard-android.txt"), "proguard-rules.pro"',
    });

    expect(missing).toContain('android.enableMinifyInReleaseBuilds=true');
    expect(missing).toContain('android.enableShrinkResourcesInReleaseBuilds=true');
    expect(missing).toContain('android.r8.optimizedResourceShrinking=true');
    expect(missing).toContain(
      'getDefaultProguardFile("proguard-android-optimize.txt")'
    );
  });

  it('does not accept a property that is commented out or set to false', () => {
    const missing = findMissingReleaseOptimizations({
      gradleProperties: [
        '#android.enableMinifyInReleaseBuilds=true',
        'android.enableShrinkResourcesInReleaseBuilds=false',
        'android.r8.optimizedResourceShrinking=true',
      ].join('\n'),
      appBuildGradle: APPLIED_APP_GRADLE,
    });

    expect(missing).toContain('android.enableMinifyInReleaseBuilds=true');
    expect(missing).toContain('android.enableShrinkResourcesInReleaseBuilds=true');
    expect(missing).not.toContain('android.r8.optimizedResourceShrinking=true');
  });

  it('keeps the prebuild script executable and actually running prebuild', () => {
    const scriptPath = path.join(ROOT, 'scripts/android-prebuild.sh');
    // package.json invokes it as ./scripts/android-prebuild.sh, so a non-executable
    // mode makes `npm run android:prebuild` fail with "Permission denied".
    expect(fs.statSync(scriptPath).mode & 0o111).not.toBe(0);
    expect(fs.readFileSync(scriptPath, 'utf8')).toMatch(/npx expo prebuild -p android/);
  });
});

// #2743: React Native and Hermes are prebuilt Maven artifacts. An android/ from
// before the change keeps the source-build includeBuild across a non-clean
// prebuild; the build must refuse it instead of silently compiling RN again.
describe('React Native comes from prebuilt artifacts (#2743)', () => {
  it('rejects the legacy react-native source build in settings.gradle', () => {
    expect(
      usesReactNativeSourceBuild(
        "include ':app'\nincludeBuild('../node_modules/react-native') {\n  dependencySubstitution {}\n}"
      )
    ).toBe(true);
  });

  it('accepts the stock Expo settings.gradle includeBuild entries', () => {
    expect(
      usesReactNativeSourceBuild(
        [
          'includeBuild(reactNativeGradlePlugin)',
          'includeBuild(expoPluginsPath)',
          'includeBuild(expoAutolinking.reactNativeGradlePlugin)',
          "include ':app'",
        ].join('\n')
      )
    ).toBe(false);
  });
});
