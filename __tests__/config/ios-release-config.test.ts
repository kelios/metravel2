import { execFileSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

const plist = require('@expo/plist').default;
const {
  EXPECTED,
  IOS_IPAD_ORIENTATIONS,
  validateIosRelease,
} = require('../../scripts/ios-release-guard-lib');

const root = path.resolve(__dirname, '../..');
const tempRoots: string[] = [];

type TestAppConfig = {
  expo: {
    plugins: Array<string | [string, Record<string, unknown>]>;
  };
};

type TestPrivacyManifest = {
  NSPrivacyCollectedDataTypes: Array<{
    NSPrivacyCollectedDataType: string;
    NSPrivacyCollectedDataTypePurposes: string[];
  }>;
};

function notificationPlugin(config: TestAppConfig): [string, Record<string, unknown>] {
  const plugin = config.expo.plugins.find(
    (entry): entry is [string, Record<string, unknown>] =>
      Array.isArray(entry) && entry[0] === 'expo-notifications'
  );
  if (!plugin) throw new Error('notification plugin fixture is missing');
  return plugin;
}

const SPLASH_IMAGESET = 'ios/metravel/Images.xcassets/SplashScreenLogo.imageset';

type SplashCatalogEntry = {
  idiom: string;
  scale: string;
  filename?: string;
  appearances?: Array<{ appearance: string; value: string }>;
};

type FixtureChanges = Record<string, (value: string) => string>;
// Постоянный патч адаптера Meta SDK (#3543): имя несёт версию пакета, поэтому
// фикстура берёт его из patches/, а не из захардкоженного пути.
const META_SDK_PATCHES = fs.readdirSync(path.join(root, 'patches'))
  .filter(name => name.startsWith('react-native-fbsdk-next+') && name.endsWith('.patch'))
  .map(name => `patches/${name}`);

function rewriteSplashCatalog(
  change: (images: SplashCatalogEntry[]) => SplashCatalogEntry[]
): FixtureChanges {
  return {
    [`${SPLASH_IMAGESET}/Contents.json`]: value => {
      const contents = JSON.parse(value);
      return JSON.stringify({ ...contents, images: change(contents.images) });
    },
  };
}

function rewriteSplashConfig(change: (splash: Record<string, unknown>) => void): FixtureChanges {
  return {
    'app.json': value => {
      const config = JSON.parse(value) as TestAppConfig;
      const plugin = config.expo.plugins.find(
        (entry): entry is [string, Record<string, unknown>] =>
          Array.isArray(entry) && entry[0] === 'expo-splash-screen'
      );
      if (!plugin) throw new Error('splash plugin fixture is missing');
      change(plugin[1]);
      return JSON.stringify(config);
    },
  };
}

function splashFindings(testRoot: string): string[] {
  return validateIosRelease(testRoot)
    .filter((error: { code: string }) => error.code === 'IOS_SPLASH_ASSETS')
    .map((error: { detail: string }) => error.detail);
}

// `.codex-temp` is ignored and absent in a fresh clone until ios-submit.sh
// creates it, so "no runtime directories yet" must not be a read error.
function submitRuntimeDirectories(): string[] {
  const parent = path.join(root, '.codex-temp');
  if (!fs.existsSync(parent)) return [];
  return fs.readdirSync(parent)
    .filter(name => name.startsWith('ios-submit-runtime.'))
    .sort();
}

// Guard-visible dependency metadata comes from the actual frozen install, but
// every file is a private copy. Negative Podspec/SDK tests must never mutate
// the installation under test via shared symbolic links or hard links.
function copyFixtureDependencyMetadata(tempRoot: string, includeInstalledPods: boolean): void {
  const copy = (relativePath: string) => {
    const source = path.join(root, 'node_modules', relativePath);
    const target = path.join(tempRoot, 'node_modules', relativePath);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(source, target);
  };
  copy('expo/package.json');
  copy('expo/virtual/env.js');
  if (!includeInstalledPods) return;

  // Mirror the real package-presence and Podspec-discovery inputs read by
  // validateIosRelease rather than fabricating a green dependency inventory.
  const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const podfileLock = fs.readFileSync(path.join(root, 'ios/Podfile.lock'), 'utf8');
  const locked = [...podfileLock.matchAll(/:(?:path|podspec): "\.\.\/node_modules\/([^"]+)"/g)]
    .map(match => {
      const segments = match[1].split('/');
      return segments[0].startsWith('@') ? segments.slice(0, 2).join('/') : segments[0];
    });
  const packages = new Set([...Object.keys(packageJson.dependencies || {}), ...locked]);
  for (const name of packages) {
    const installed = path.join(root, 'node_modules', name);
    if (!fs.existsSync(installed)) continue;
    fs.mkdirSync(path.join(tempRoot, 'node_modules', name), { recursive: true });
    if (fs.existsSync(path.join(installed, 'package.json'))) copy(`${name}/package.json`);
    for (const segment of ['', 'ios']) {
      const directory = path.join(installed, segment);
      if (!fs.existsSync(directory) || !fs.statSync(directory).isDirectory()) continue;
      for (const file of fs.readdirSync(directory)) {
        if (file.endsWith('.podspec')) copy(path.join(name, segment, file));
      }
    }
  }
  for (const file of [
    'react-native/sdks/hermes-engine/hermes-engine.podspec',
    'react-native-fbsdk-next/ios/ExpoAdapterFBSDKNext/FacebookAppDelegate.swift',
  ]) {
    if (fs.existsSync(path.join(root, 'node_modules', file))) copy(file);
  }
}

function fixture(changes: FixtureChanges, options: {includeInstalledPods?: boolean} = {}): string {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'metravel-ios-release-'));
  tempRoots.push(tempRoot);
  const requiredFiles = [
    'app.json',
    'app.config.js',
    'eas.json',
    '.node-version',
    'package.json',
    'yarn.lock',
    'scripts/ios-build.sh',
    'scripts/ios-submit.sh',
    'scripts/ios-submit-runtime.js',
    'scripts/android-firebase-config.js',
    'scripts/lib/webOutput.js',
    'assets/images/notification-icon.png',
    'assets/images/icon.png',
    'ios/Podfile.properties.json',
    'ios/Podfile.lock',
    'ios/metravel/AppDelegate.swift',
    'ios/metravel/SceneDelegate.swift',
    'ios/metravel.xcodeproj/project.pbxproj',
    'ios/metravel.xcodeproj/xcshareddata/xcschemes/metravel.xcscheme',
    'ios/metravel/Info.plist',
    'ios/metravel/Supporting/Expo.plist',
    'ios/metravel/metravel.entitlements',
    'ios/metravel/PrivacyInfo.xcprivacy',
    'plugins/ios/PrivacyInfo.xcprivacy',
    'ios/metravel/en.lproj/InfoPlist.strings',
    'ios/metravel/ru.lproj/InfoPlist.strings',
    'ios/metravel/be.lproj/InfoPlist.strings',
    'ios/metravel/uk.lproj/InfoPlist.strings',
    'ios/metravel/pl.lproj/InfoPlist.strings',
    'ios/metravel/Images.xcassets/AppIcon.appiconset/Contents.json',
    'ios/metravel/Images.xcassets/AppIcon.appiconset/App-Icon-1024x1024@1x.png',
    'ios/metravel/Images.xcassets/SplashScreenLogo.imageset/Contents.json',
    'ios/metravel/Images.xcassets/SplashScreenLogo.imageset/image.png',
    'ios/metravel/Images.xcassets/SplashScreenLogo.imageset/image@2x.png',
    'ios/metravel/Images.xcassets/SplashScreenLogo.imageset/image@3x.png',
    'ios/metravel/Images.xcassets/SplashScreenLogo.imageset/dark_image.png',
    'ios/metravel/Images.xcassets/SplashScreenLogo.imageset/dark_image@2x.png',
    'ios/metravel/Images.xcassets/SplashScreenLogo.imageset/dark_image@3x.png',
    'components/quests/QuestFullMap.tsx',
    'components/quests/QuestFullMap.native.tsx',
    'components/quests/questNativeMapPng.native.ts',
    'components/auth/FacebookSignInButton.native.tsx',
    ...META_SDK_PATCHES,
  ];
  for (const relativePath of requiredFiles) {
    const target = path.join(tempRoot, relativePath);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const source = fs.readFileSync(path.join(root, relativePath));
    const rewrite = changes[relativePath];
    fs.writeFileSync(target, rewrite ? rewrite(source.toString()) : source);
  }
  copyFixtureDependencyMetadata(tempRoot, options.includeInstalledPods ?? true);
  return tempRoot;
}

describe('iOS release configuration', () => {
  afterEach(() => {
    for (const tempRoot of tempRoots.splice(0)) {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  it('keeps regenerated Facebook privacy flags disabled when login is enabled', () => {
    const generated = JSON.parse(execFileSync(process.execPath, ['-e', `
const configure = require('./app.config.js');
const { withPlugins, compileModsAsync } = require('@expo/config-plugins');
async function generate(wrongOrder = false) {
  const base = JSON.parse(JSON.stringify(require('./app.json').expo));
  base.plugins.push(['react-native-fbsdk-next', { isAutoInitEnabled: true }]);
  const resolved = configure({ config: base });
  resolved._internal = { projectRoot: process.cwd() };
  const facebook = resolved.plugins.filter(entry => Array.isArray(entry) && entry[0] === 'react-native-fbsdk-next');
  if (wrongOrder) {
    const privacyIndex = resolved.plugins.findIndex(entry => typeof entry === 'function' && entry.name === 'withFacebookIosPrivacy');
    const [privacy] = resolved.plugins.splice(privacyIndex, 1);
    resolved.plugins.push(privacy);
  }
  const transformed = withPlugins(resolved, resolved.plugins);
  const compiled = await compileModsAsync(transformed, {
    projectRoot: process.cwd(), platforms: ['ios', 'android'],
    introspect: true, ignoreExistingNativeFiles: true,
  });
  const info = compiled._internal.modResults.ios.infoPlist;
  const metadata = compiled._internal.modResults.android.manifest.manifest.application[0]['meta-data'];
  return { resolved, facebook, info, metadata };
}
(async () => {
const { resolved, facebook, info, metadata } = await generate();
const wrongOrder = await generate(true);
process.stdout.write(JSON.stringify({
  pluginCount: facebook.length,
  preservesOtherPlugins: resolved.plugins.includes('expo-image'),
  preservesLogin: info.FacebookAppID === process.env.EXPO_PUBLIC_META_APP_ID,
  trackingPermission: facebook[0][1].iosUserTrackingPermission,
  flags: [info.FacebookAutoInitEnabled, info.FacebookAutoLogAppEventsEnabled, info.FacebookAdvertiserIDCollectionEnabled, info.FacebookSKAdNetworkReportEnabled],
  androidAutoInit: metadata.find(entry => entry.$['android:name'] === 'com.facebook.sdk.AutoInitEnabled').$['android:value'],
  wrongOrderFlags: [wrongOrder.info.FacebookAutoInitEnabled, wrongOrder.info.FacebookSKAdNetworkReportEnabled],
}));
})().catch(error => { console.error(error.message); process.exitCode = 1; });
`], {
      cwd: root,
      env: {
        ...process.env,
        EXPO_PUBLIC_FACEBOOK_LOGIN_ENABLED: 'true',
        EXPO_PUBLIC_META_APP_ID: '1234567890',
        META_FACEBOOK_CLIENT_TOKEN: 'test-client-token',
      },
      encoding: 'utf8',
    }));

    expect(generated).toEqual({
      pluginCount: 1,
      preservesOtherPlugins: true,
      preservesLogin: true,
      trackingPermission: false,
      flags: [false, false, false, false],
      // Android поднимает SDK при старте процесса, если AutoInitEnabled=true;
      // SDK стартует только кнопкой входа (#3543).
      androidAutoInit: 'false',
      // Плагин Meta сам пишет autoInit=false, а SKAdNetwork-ключ не трогает,
      // поэтому флаги не зависят от порядка регистрации плагинов.
      wrongOrderFlags: [false, false],
    });
  });

  it('keeps Expo, EAS, Xcode, plist, privacy, entitlement, and assets in parity', () => {
    expect(EXPECTED.easImage).toBe('macos-tahoe-26.6-xcode-27.2');
    expect(validateIosRelease(root)).toEqual([]);
  });

  it('keeps all EAS Node profiles on the exact repository runtime pin', () => {
    const pin = fs.readFileSync(path.join(root, '.node-version'), 'utf8').trim();
    const eas = JSON.parse(fs.readFileSync(path.join(root, 'eas.json'), 'utf8'));
    expect(pin).toMatch(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
    expect(['development', 'preview', 'production'].map(profile => eas.build[profile].node))
      .toEqual([pin, pin, pin]);
  });

  it('rejects stale, ranged and missing EAS Node pins independently', () => {
    const pin = fs.readFileSync(path.join(root, '.node-version'), 'utf8').trim();
    const testRoot = fixture({
      'eas.json': value => {
        const eas = JSON.parse(value);
        eas.build.development.node = '22.13.1';
        eas.build.preview.node = '^22';
        delete eas.build.production.node;
        return JSON.stringify(eas);
      },
    });
    expect(validateIosRelease(testRoot).filter((error: { code: string }) =>
      error.code === 'IOS_EAS_NODE_VERSION')).toEqual([
      { code: 'IOS_EAS_NODE_VERSION', detail: `development:22.13.1, expected ${pin} (.node-version)` },
      { code: 'IOS_EAS_NODE_VERSION', detail: `preview:^22, expected ${pin} (.node-version)` },
      { code: 'IOS_EAS_NODE_VERSION', detail: `production:undefined, expected ${pin} (.node-version)` },
    ]);
  });

  it('validates future EAS Node pins against the fixture repository, not a hardcoded version', () => {
    const future = '22.99.0';
    const testRoot = fixture({
      '.node-version': () => future,
      'eas.json': value => {
        const eas = JSON.parse(value);
        for (const profile of ['development', 'preview', 'production']) eas.build[profile].node = future;
        return JSON.stringify(eas);
      },
    });
    expect(validateIosRelease(testRoot).filter((error: { code: string }) =>
      error.code.startsWith('IOS_EAS_NODE'))).toEqual([]);
  });

  it('fails closed when the EAS Node source pin is missing or not an exact version', () => {
    for (const invalidPin of ['22.x', '22.024.0']) {
      const invalid = fixture({
        '.node-version': () => invalidPin,
        'eas.json': value => {
          const eas = JSON.parse(value);
          for (const profile of ['development', 'preview', 'production']) eas.build[profile].node = invalidPin;
          return JSON.stringify(eas);
        },
      });
      // Agreement is insufficient if the canonical pin itself is invalid.
      expect(validateIosRelease(invalid)).toEqual(expect.arrayContaining([
        { code: 'IOS_EAS_NODE_PIN', detail: '.node-version must specify an exact Node version' },
      ]));
    }
    const missing = fixture({});
    fs.unlinkSync(path.join(missing, '.node-version'));
    expect(validateIosRelease(missing)).toEqual([
      { code: 'IOS_RELEASE_CONFIG_PARSE', detail: expect.stringContaining('.node-version') },
    ]);
  });

  it.each([true, false])('rejects removed Expo newArchEnabled=%s', enabled => {
    const testRoot = fixture({
      'app.json': value => {
        const config = JSON.parse(value);
        config.expo.newArchEnabled = enabled;
        return JSON.stringify(config);
      },
    });
    expect(validateIosRelease(testRoot)).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'IOS_NEW_ARCH_EXPO' }),
    ]));
  });

  it.each([
    ['expo', '~57.0.30'],
    ['react-native', '0.86.3'],
    ['react-native-reanimated', '4.5.1'],
    ['react-native-worklets', '0.10.1'],
    ['react-native-screens', '~4.26.0'],
  ])('rejects affected or mismatched %s', (name, version) => {
    const testRoot = fixture({
      'package.json': value => {
        const config = JSON.parse(value);
        config.dependencies[name] = version;
        return JSON.stringify(config);
      },
    });
    expect(validateIosRelease(testRoot)).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'IOS_SDK_DEPENDENCY_PARITY' }),
    ]));
  });

  it.each(['resolutions', 'overrides', 'install-exclusion', 'jest-preset'])('rejects hidden RN parity drift: %s', drift => {
    const testRoot = fixture({
      'package.json': value => {
        const config = JSON.parse(value);
        if (drift === 'resolutions') config.resolutions['react-native'] = '0.86.3';
        if (drift === 'overrides') config.overrides['react-native'] = '0.86.3';
        if (drift === 'install-exclusion') config.expo.install = { exclude: ['react-native'] };
        if (drift === 'jest-preset') config.devDependencies['@react-native/jest-preset'] = '0.86.3';
        return JSON.stringify(config);
      },
    });
    expect(validateIosRelease(testRoot)).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'IOS_SDK_DEPENDENCY_PARITY' }),
    ]));
  });

  it('rejects affected Hermes in the JS lock', () => {
    const testRoot = fixture({
      'yarn.lock': value => value.replace(/260318099\.0\.4/g, '250829098.0.14'),
    });
    expect(validateIosRelease(testRoot)).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'IOS_SDK_DEPENDENCY_PARITY' }),
    ]));
  });

  it('rejects affected Hermes in the native lock', () => {
    const testRoot = fixture({
      'ios/Podfile.lock': value => value.replace(/260318099\.0\.4/g, '250829098.0.14'),
    });
    expect(validateIosRelease(testRoot)).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'IOS_SDK_NATIVE_PARITY' }),
    ]));
  });

  it('rejects disabled native New Architecture', () => {
    const testRoot = fixture({
      'ios/Podfile.properties.json': value => {
        const config = JSON.parse(value);
        config.newArchEnabled = 'false';
        return JSON.stringify(config);
      },
    });
    expect(validateIosRelease(testRoot)).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'IOS_NEW_ARCH_PODS' }),
    ]));
  });

  it('rejects a stale build number in either Expo or committed Xcode settings', () => {
    const staleBuild = String(Number(EXPECTED.buildNumber) - 1);
    const expoRoot = fixture({
      'app.json': value => {
        const config = JSON.parse(value);
        config.expo.ios.buildNumber = staleBuild;
        return JSON.stringify(config);
      },
    });
    const xcodeRoot = fixture({
      'ios/metravel.xcodeproj/project.pbxproj': value => value.replace(
        /CURRENT_PROJECT_VERSION = \d+;/g,
        `CURRENT_PROJECT_VERSION = ${staleBuild};`
      ),
    });
    for (const [testRoot, code] of [
      [expoRoot, 'IOS_BUILD_NUMBER_EXPO'],
      [xcodeRoot, 'IOS_BUILD_NUMBER_XCODE'],
    ]) {
      expect(validateIosRelease(testRoot)).toEqual(expect.arrayContaining([
        expect.objectContaining({ code }),
      ]));
    }
  });

  it('does not fail on read when the untracked android/ directory is absent', () => {
    const testRoot = fixture({});
    expect(fs.existsSync(path.join(testRoot, 'android'))).toBe(false);
    const codes = validateIosRelease(testRoot).map((error: { code: string }) => error.code);
    expect(codes).not.toContain('IOS_RELEASE_CONFIG_READ');
    expect(codes).not.toContain('IOS_APNS_PLUGIN_SCOPE');
  });

  it('resolves production APNs without background delivery and preserves Android notification metadata', () => {
    const output = execFileSync(
      process.execPath,
      [path.join(root, 'node_modules/expo/bin/cli'), 'config', '--type', 'introspect', '--json'],
      {
        cwd: root,
        encoding: 'utf8',
        env: {
          ...process.env,
          EXPO_PUBLIC_FACEBOOK_LOGIN_ENABLED: 'false',
          EXPO_PUBLIC_META_APP_ID: '',
          META_FACEBOOK_CLIENT_TOKEN: '',
        },
      }
    );
    const config = JSON.parse(output);
    const ios = config._internal.modResults.ios;
    const android = config._internal.modResults.android;
    const notificationMetadata = android.manifest.manifest.application[0]['meta-data'];

    expect(ios.entitlements).toEqual({
      'aps-environment': 'production',
      'com.apple.developer.applesignin': ['Default'],
      'com.apple.developer.associated-domains': ['applinks:metravel.by'],
    });
    expect(ios.infoPlist.UIBackgroundModes).toBeUndefined();
    expect(ios.infoPlist.NSMotionUsageDescription).toBe(
      'MeTravel uses motion data to support location and direction features while you navigate routes and quests.'
    );
    expect(ios.infoPlist.UIRequiresFullScreen).toBe(false);
    expect(ios.infoPlist['UISupportedInterfaceOrientations~ipad']).toEqual(
      IOS_IPAD_ORIENTATIONS
    );
    expect(notificationMetadata).toEqual(expect.arrayContaining([
      expect.objectContaining({
        $: expect.objectContaining({
          'android:name': 'com.google.firebase.messaging.default_notification_channel_id',
          'android:value': 'updates',
        }),
      }),
      expect.objectContaining({
        $: expect.objectContaining({
          'android:name': 'expo.modules.notifications.default_notification_icon',
          'android:resource': '@drawable/notification_icon',
        }),
      }),
      expect.objectContaining({
        $: expect.objectContaining({
          'android:name': 'expo.modules.notifications.default_notification_color',
          'android:resource': '@color/notification_icon_color',
        }),
      }),
    ]));
    expect(android.colors.resources.color).toEqual(expect.arrayContaining([
      expect.objectContaining({
        _: '#7a9d8f',
        $: expect.objectContaining({ name: 'notification_icon_color' }),
      }),
    ]));
  });

  it('fails closed on native identity drift', () => {
    const testRoot = fixture({
      'ios/metravel.xcodeproj/project.pbxproj': value =>
        value.replace('PRODUCT_BUNDLE_IDENTIFIER = by.metravel.app;', 'PRODUCT_BUNDLE_IDENTIFIER = by.metravel.drift;'),
    });
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_BUNDLE_ID_XCODE' })])
    );
  });

  it('rejects the development alternate mode from distribution release inputs', () => {
    const alternateModeEntry = '\n        "applinks:metravel.by?mode=developer"';
    const expoRoot = fixture({
      'app.json': value => value.replace(
        '"applinks:metravel.by"',
        `"applinks:metravel.by",${alternateModeEntry}`
      ),
    });
    const nativeRoot = fixture({
      'ios/metravel/metravel.entitlements': value => value.replace(
        '<string>applinks:metravel.by</string>',
        '<string>applinks:metravel.by</string>\n      <string>applinks:metravel.by?mode=developer</string>'
      ),
    });

    expect(validateIosRelease(expoRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_ASSOCIATED_DOMAIN_EXPO' })])
    );
    expect(validateIosRelease(nativeRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_ENTITLEMENT_SCOPE' })])
    );
  });

  it('fails closed when universal iPhone and iPad support drifts', () => {
    const expoRoot = fixture({
      'app.json': value => value.replace('"supportsTablet": true', '"supportsTablet": false'),
    });
    const expoWindowRoot = fixture({
      'app.json': value => value.replace('"requireFullScreen": false', '"requireFullScreen": true'),
    });
    const expoPortraitRoot = fixture({
      'app.json': value => value.replace('"orientation": "default"', '"orientation": "portrait"'),
    });
    const xcodeRoot = fixture({
      'ios/metravel.xcodeproj/project.pbxproj': value =>
        value.replaceAll('TARGETED_DEVICE_FAMILY = "1,2";', 'TARGETED_DEVICE_FAMILY = 1;'),
    });
    const plistRoot = fixture({
      'ios/metravel/Info.plist': value => value.replace(
        /\s*<key>UISupportedInterfaceOrientations~ipad<\/key>\s*<array>[\s\S]*?<\/array>/,
        ''
      ),
    });
    const fixedWindowPlistRoot = fixture({
      'ios/metravel/Info.plist': value => value.replace(
        /(<key>UIRequiresFullScreen<\/key>\s*)<false\/>/,
        '$1<true/>'
      ),
    });

    expect(validateIosRelease(expoRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_DEVICE_FAMILY_EXPO' })])
    );
    expect(validateIosRelease(expoWindowRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_IPAD_WINDOWING_EXPO' })])
    );
    expect(validateIosRelease(expoPortraitRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_IPAD_WINDOWING_EXPO' })])
    );
    expect(validateIosRelease(xcodeRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_DEVICE_FAMILY_XCODE' })])
    );
    expect(validateIosRelease(plistRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_IPAD_PLIST' })])
    );
    expect(validateIosRelease(fixedWindowPlistRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_IPAD_PLIST' })])
    );
  });

  it('fails closed when the native AppIcon no longer matches the audited bird artwork', () => {
    const testRoot = fixture({});
    const iconPath = path.join(
      testRoot,
      'ios/metravel/Images.xcassets/AppIcon.appiconset/App-Icon-1024x1024@1x.png'
    );
    const changedIcon = Buffer.from(fs.readFileSync(iconPath));
    changedIcon[changedIcon.length - 1] ^= 0xff;
    fs.writeFileSync(iconPath, changedIcon);

    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_APP_ICON_BRAND' })])
    );
  });

  it('returns a brand finding instead of throwing when the Expo icon path is missing', () => {
    const testRoot = fixture({
      'app.json': value => value.replace('    "icon": "./assets/images/icon.png",\n', ''),
    });

    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_APP_ICON_BRAND' })])
    );
  });

  it('accepts the light and dark splash triples that app.json declares', () => {
    expect(splashFindings(fixture({}))).toEqual([]);
  });

  it.each(['image@3x.png', 'dark_image@3x.png'])(
    'fails closed when the splash file %s is lost',
    file => {
      const testRoot = fixture({});
      fs.rmSync(path.join(testRoot, SPLASH_IMAGESET, file));
      expect(splashFindings(testRoot)).toEqual([
        expect.stringContaining(`file ${file} is missing`),
      ]);
    }
  );

  it.each([
    ['image@2x.png', 'universal light 2x'],
    ['dark_image@2x.png', 'universal dark 2x'],
  ])('fails closed when the splash catalog drops the entry of %s', (file, slot) => {
    const testRoot = fixture(
      rewriteSplashCatalog(images => images.filter(image => image.filename !== file))
    );
    expect(splashFindings(testRoot)).toEqual([
      expect.stringContaining(`${slot}: 0 catalog entries`),
    ]);
  });

  it('fails closed when the catalog returns to three files while app.json declares a dark splash', () => {
    const testRoot = fixture(
      rewriteSplashCatalog(images => images.filter(image => !image.appearances))
    );
    expect(splashFindings(testRoot)).toEqual([
      expect.stringContaining('universal dark 1x: 0 catalog entries'),
    ]);
  });

  it('follows app.json when the dark splash is withdrawn: stale dark entries fail, the light triple passes', () => {
    const withoutDark = rewriteSplashConfig(splash => {
      delete splash.dark;
    });
    expect(splashFindings(fixture(withoutDark))).toEqual([
      expect.stringContaining('universal dark 1x: not declared by app.json'),
    ]);
    expect(splashFindings(fixture({
      ...withoutDark,
      ...rewriteSplashCatalog(images => images.filter(image => !image.appearances)),
    }))).toEqual([]);
  });

  it('rejects a duplicated scale, an entry without a file name and an undeclared appearance', () => {
    const duplicated = fixture(rewriteSplashCatalog(images => [...images, { ...images[0] }]));
    expect(splashFindings(duplicated)).toEqual([
      expect.stringContaining('universal light 1x: 2 catalog entries'),
    ]);

    const unnamed = fixture(rewriteSplashCatalog(images => images.map(
      image => (image.filename === 'dark_image.png' ? { ...image, filename: undefined } : image)
    )));
    expect(splashFindings(unnamed)).toEqual([
      expect.stringContaining('universal dark 1x: file (not named) is missing'),
    ]);

    const highContrast = fixture(rewriteSplashCatalog(images => [
      ...images,
      {
        idiom: 'universal',
        scale: '1x',
        filename: 'image.png',
        appearances: [{ appearance: 'contrast', value: 'high' }],
      },
    ]));
    expect(splashFindings(highContrast)).toEqual([
      expect.stringContaining('1x: not declared by app.json'),
    ]);
  });

  it('requires the tablet pair once app.json declares a tablet splash', () => {
    const withTablet = rewriteSplashConfig(splash => {
      splash.tabletImage = './assets/images/splash.png';
    });
    expect(splashFindings(fixture(withTablet))).toEqual([
      expect.stringContaining('ipad light 1x: 0 catalog entries'),
    ]);
    expect(splashFindings(fixture({
      ...withTablet,
      ...rewriteSplashCatalog(images => [
        ...images,
        { idiom: 'ipad', scale: '1x', filename: 'image.png' },
        { idiom: 'ipad', scale: '2x', filename: 'image@2x.png' },
      ]),
    }))).toEqual([]);
  });

  it.each<[string[], boolean]>([
    [['--skip-live-aasa'], false],
    [[], true],
  ])('runs the guard CLI with args %j as checkLiveAasa=%s', (args, checkLiveAasa) => {
    const validate = jest.fn(() => []);
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const argv = process.argv;
    process.argv = [argv[0], 'ios-release-guard.js', ...args];
    try {
      jest.isolateModules(() => {
        jest.doMock('../../scripts/ios-release-guard-lib', () => ({ validateIosRelease: validate }));
        require('../../scripts/ios-release-guard');
      });
    } finally {
      process.argv = argv;
      log.mockRestore();
      jest.dontMock('../../scripts/ios-release-guard-lib');
    }
    expect(validate).toHaveBeenCalledWith(process.cwd(), { checkLiveAasa });
  });

  it.each(['scripts/ios-build.sh', 'scripts/ios-submit.sh'])(
    'fails closed when %s runs the guard without the live AASA check',
    script => {
      const testRoot = fixture({
        [script]: value => value.replace(
          'node scripts/ios-release-guard.js',
          'node scripts/ios-release-guard.js --skip-live-aasa'
        ),
      });
      expect(validateIosRelease(testRoot)).toEqual(
        expect.arrayContaining([expect.objectContaining({ code: 'IOS_RELEASE_GUARD_SCOPE' })])
      );
    }
  );

  it('fails closed if the Apple-rejected manual LSMinimumSystemVersion key returns', () => {
    const testRoot = fixture({
      'ios/metravel/Info.plist': value => value.replace(
        '<key>LSRequiresIPhoneOS</key>',
        '<key>LSMinimumSystemVersion</key>\n<string>16.4</string>\n<key>LSRequiresIPhoneOS</key>'
      ),
    });
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_MANUAL_MINIMUM_OS_PLIST' })])
    );
  });

  it('fails closed on a legacy native app delegate', () => {
    const testRoot = fixture({
      'ios/metravel/AppDelegate.swift': () => `
        #import <RCTAppDelegate.h>
        @interface AppDelegate : EXAppDelegateWrapper
        @end
      `,
    });
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_APP_DELEGATE_TEMPLATE' })])
    );
  });

  it('fails closed on duplicate AppDelegate source references', () => {
    const testRoot = fixture({
      'ios/metravel.xcodeproj/project.pbxproj': value => value.replace(
        '/* AppDelegate.swift in Sources */',
        '/* AppDelegate.swift in Sources */\n/* AppDelegate.swift in Sources */'
      ),
    });
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_APP_DELEGATE_TEMPLATE' })])
    );
  });

  it('fails closed when the AppDelegate starts React Native itself (pre-scene SDK 57 template)', () => {
    const testRoot = fixture({
      'ios/metravel/AppDelegate.swift': value => value.replace(
        '    return super.application(application, didFinishLaunchingWithOptions: launchOptions)',
        '    window = UIWindow(frame: UIScreen.main.bounds)\n    factory.startReactNative(withModuleName: "main", in: window, launchOptions: launchOptions)\n    return super.application(application, didFinishLaunchingWithOptions: launchOptions)'
      ),
    });
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_APP_DELEGATE_TEMPLATE' })])
    );
  });

  it('fails closed when the scene delegate is missing', () => {
    const testRoot = fixture({});
    fs.rmSync(path.join(testRoot, 'ios/metravel/SceneDelegate.swift'));
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_APP_DELEGATE_TEMPLATE' })])
    );
  });

  it('fails closed when Info.plist drops the scene manifest', () => {
    const testRoot = fixture({
      'ios/metravel/Info.plist': value => value.replace('<key>UISceneDelegateClassName</key>', '<key>UISceneDelegateClassNameRemoved</key>'),
    });
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_APP_DELEGATE_TEMPLATE' })])
    );
  });

  it('fails closed when a deleted legacy entrypoint returns', () => {
    const testRoot = fixture({});
    fs.writeFileSync(path.join(testRoot, 'ios/metravel/main.m'), 'int main() { return 0; }');
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_APP_DELEGATE_TEMPLATE' })])
    );
  });

  it.each(['development', 'preview', 'production'])('rejects the Xcode 26 image in the %s profile', profileName => {
    const previousImage = 'macos-tahoe-26.5-xcode-26.6';
    const testRoot = fixture({
      'eas.json': value => {
        const config = JSON.parse(value);
        config.build[profileName].ios.image = previousImage;
        return JSON.stringify(config);
      },
    });
    expect(validateIosRelease(testRoot)).toContainEqual({
      code: 'IOS_EAS_IMAGE',
      detail: `${profileName}:${previousImage}`,
    });
  });

  it.each(['preview', 'production'])('rejects AI flags in the %s EAS profile (#5239)', profileName => {
    const testRoot = fixture({
      'eas.json': value => {
        const config = JSON.parse(value);
        config.build[profileName].env = { ...config.build[profileName].env, EXPO_PUBLIC_AI_ASSISTANT: '1' };
        return JSON.stringify(config);
      },
    });
    expect(validateIosRelease(testRoot)).toContainEqual({
      code: 'IOS_EAS_AI_FLAGS',
      detail: `${profileName}:EXPO_PUBLIC_AI_ASSISTANT`,
    });
  });

  it('fails closed when the managed submit credential lookup targets another bundle', () => {
    const testRoot = fixture({
      'eas.json': value => value.replace(
        '"bundleIdentifier": "by.metravel.app"',
        '"bundleIdentifier": "by.metravel.other"'
      ),
    });
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_SUBMIT_BUNDLE_ID' })])
    );
  });

  it('fails closed on placeholder store identifiers and development origins', () => {
    const testRoot = fixture({
      'eas.json': value => value.replace(
        '"bundleIdentifier": "by.metravel.app"',
        '"ascAppId": "METRAVEL_APP_ID", "bundleIdentifier": "by.metravel.app", "note": "http://192.168.1.10"'
      ),
    });
    const codes = validateIosRelease(testRoot).map((error: { code: string }) => error.code);
    expect(codes).toEqual(expect.arrayContaining(['IOS_TRACKED_STORE_ID', 'IOS_PLACEHOLDER_STORE_ID', 'IOS_DEV_ORIGIN']));
  });

  it('fails closed when upload can select the latest build or prompt for credentials', () => {
    const testRoot = fixture({
      'scripts/ios-submit.sh': value => value
        .replace('--id "$BUILD_ID"', '--latest')
        .replace(' --non-interactive', ''),
    });
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_SUBMIT_CREDENTIAL_ROUTE' })])
    );
  });

  it('resolves the isolated submit config runtime before an EAS build starts', () => {
    expect(validateIosRelease(root)).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'IOS_SUBMIT_RUNTIME_CONFIG' }),
      ])
    );
  });

  it('fails the pre-build guard when an isolated submit config dependency is missing', () => {
    const testRoot = fixture({});
    fs.rmSync(path.join(testRoot, 'scripts/android-firebase-config.js'));
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'IOS_SUBMIT_RUNTIME_CONFIG' }),
      ])
    );
  });

  it('injects the protected ASC app id only into a temporary submit config', () => {
    const exactBuildId = '11111111-1111-4111-8111-111111111111';
    const fakeBin = fs.mkdtempSync(path.join(os.tmpdir(), 'metravel-ios-submit-bin-'));
    tempRoots.push(fakeBin);
    const fakeNode = path.join(fakeBin, 'node');
    fs.writeFileSync(fakeNode, `#!/bin/sh
case "$1" in
  *ios-release-guard.js|*ios-eas-artifact-download.js|*ios-artifact-audit.js) exit 0 ;;
esac
exec "$REAL_NODE" "$@"
`);
    fs.chmodSync(fakeNode, 0o755);
    const fakeGit = path.join(fakeBin, 'git');
    fs.writeFileSync(fakeGit, `#!/bin/sh
if [ "$1" = "-C" ]; then shift 2; fi
if [ "$1" = "branch" ]; then printf 'main\\n'; fi
if [ "$1" = "rev-parse" ]; then printf 'test-revision\\n'; fi
exit 0
    `);
    fs.chmodSync(fakeGit, 0o755);
    const fakeNpx = path.join(fakeBin, 'npx');
    fs.writeFileSync(fakeNpx, `#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
if (process.env.IOS_ASC_APP_ID) process.exit(25);
if (process.argv.includes('build:view')) {
  process.stdout.write('{}');
  process.exit(0);
}
const config = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'eas.json'), 'utf8'));
const appConfig = require(path.join(process.cwd(), 'app.config.js'));
const appJson = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'app.json'), 'utf8'));
appConfig({ config: appJson.expo });
if (!process.cwd().includes('/.codex-temp/ios-submit-runtime.')) process.exit(20);
if (config.submit?.production?.ios?.ascAppId !== process.env.EXPECTED_ASC_APP_ID) process.exit(21);
if (!process.argv.includes('--id') || !process.argv.includes('${exactBuildId}')) process.exit(22);
if (!process.argv.includes('--non-interactive') || process.argv.includes('--latest')) process.exit(23);
for (const directory of ['node_modules', 'plugins', 'assets', 'ios']) {
  if (!fs.lstatSync(path.join(process.cwd(), directory)).isSymbolicLink()) process.exit(24);
}
`);
    fs.chmodSync(fakeNpx, 0o755);

    const trackedConfigBefore = fs.readFileSync(path.join(root, 'eas.json'), 'utf8');
    const runtimeDirectoriesBefore = submitRuntimeDirectories();
    execFileSync('bash', [path.join(root, 'scripts/ios-submit.sh'), exactBuildId], {
      cwd: root,
      env: {
        ...process.env,
        PATH: `${fakeBin}${path.delimiter}${process.env.PATH}`,
        IOS_UPLOAD_AUTHORIZATION: '1',
        IOS_ASC_APP_ID: '1234567890',
        EXPECTED_ASC_APP_ID: '1234567890',
        REAL_NODE: process.execPath,
      },
    });

    expect(fs.readFileSync(path.join(root, 'eas.json'), 'utf8')).toBe(trackedConfigBefore);
    expect(submitRuntimeDirectories()).toEqual(runtimeDirectoriesBefore);
  });

  it('refuses upload when the protected ASC app id is missing', () => {
    expect(() => execFileSync(
      'bash',
      [path.join(root, 'scripts/ios-submit.sh'), '11111111-1111-4111-8111-111111111111'],
      {
        cwd: root,
        env: {
          ...process.env,
          IOS_UPLOAD_AUTHORIZATION: '1',
          IOS_ASC_APP_ID: '',
        },
        stdio: 'pipe',
      }
    )).toThrow();
  });

  it('fails closed when a signed preview build bypasses explicit authorization', () => {
    const testRoot = fixture({
      'scripts/ios-build.sh': value => value.replace('preview|production)', 'production)'),
    });
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_SIGNED_PROFILE_AUTHORIZATION' })])
    );
  });

  it('fails closed when build or upload can run from a non-canonical source state', () => {
    const testRoot = fixture({
      'scripts/ios-build.sh': value => value
        .replace(
          'git -C "$PROJECT_ROOT" branch --show-current',
          'git -C "$PROJECT_ROOT" branch --show-current-disabled'
        )
        .replace(
          'git -C "$PROJECT_ROOT" status --porcelain --untracked-files=normal',
          'git -C "$PROJECT_ROOT" status --short'
        ),
    });
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_CANONICAL_SOURCE_STATE' })])
    );
  });

  it('fails closed when background or Always location returns', () => {
    const testRoot = fixture({
      'app.json': value => {
        const config = JSON.parse(value);
        const location = config.expo.plugins.find(
          (plugin: unknown) => Array.isArray(plugin) && plugin[0] === 'expo-location'
        );
        location[1].locationAlwaysAndWhenInUsePermission = 'Allow background location';
        location[1].isIosBackgroundLocationEnabled = true;
        config.expo.ios.infoPlist.UIBackgroundModes = ['location'];
        return JSON.stringify(config);
      },
    });
    const codes = validateIosRelease(testRoot).map((error: { code: string }) => error.code);
    expect(codes).toEqual(expect.arrayContaining([
      'IOS_BACKGROUND_MODES_EXPO',
      'IOS_LOCATION_PLUGIN_SCOPE',
    ]));
  });

  it('fails closed when the location plugin can omit the Motion purpose required by linked CoreMotion code', () => {
    const testRoot = fixture({
      'app.json': value => {
        const config = JSON.parse(value);
        const location = config.expo.plugins.find(
          (plugin: unknown) => Array.isArray(plugin) && plugin[0] === 'expo-location'
        );
        delete location[1].motionUsagePermission;
        return JSON.stringify(config);
      },
    });
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_LOCATION_PLUGIN_SCOPE' })])
    );
  });

  it.each([
    ['is missing', (config: TestAppConfig) => {
      config.expo.plugins = config.expo.plugins.filter(
        (plugin: unknown) => !Array.isArray(plugin) || plugin[0] !== 'expo-notifications'
      );
    }],
    ['uses development APNs', (config: TestAppConfig) => {
      const plugin = notificationPlugin(config);
      plugin[1].mode = 'development';
    }],
    ['enables background remote notifications', (config: TestAppConfig) => {
      const plugin = notificationPlugin(config);
      plugin[1].enableBackgroundRemoteNotifications = true;
    }],
    ['drops Android metadata parity', (config: TestAppConfig) => {
      const plugin = notificationPlugin(config);
      delete plugin[1].defaultChannel;
    }],
  ])('fails closed when the notifications plugin %s', (_label, mutate) => {
    const testRoot = fixture({
      'app.json': value => {
        const config = JSON.parse(value) as TestAppConfig;
        mutate(config);
        return JSON.stringify(config);
      },
    });
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_APNS_PLUGIN_SCOPE' })])
    );
  });

  it('fails closed when image picker microphone access returns', () => {
    const testRoot = fixture({
      'app.json': value => {
        const config = JSON.parse(value);
        const imagePicker = config.expo.plugins.find(
          (plugin: unknown) => Array.isArray(plugin) && plugin[0] === 'expo-image-picker'
        );
        imagePicker[1].microphonePermission = 'Allow microphone access';
        config.expo.ios.infoPlist.NSMicrophoneUsageDescription = 'Allow microphone access';
        return JSON.stringify(config);
      },
    });
    const codes = validateIosRelease(testRoot).map((error: { code: string }) => error.code);
    expect(codes).toEqual(expect.arrayContaining([
      'IOS_PURPOSE_STRINGS_EXPO',
      'IOS_IMAGE_PICKER_PLUGIN_SCOPE',
    ]));
  });

  it('fails closed when a native purpose string is reintroduced without launch value', () => {
    const testRoot = fixture({
      'ios/metravel/Info.plist': value => value.replace(
        /<\/dict>\s*<\/plist>\s*$/,
        '<key>NSPhotoLibraryAddUsageDescription</key>\n<string>Save photos</string>\n</dict>\n</plist>'
      ),
    });
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_PURPOSE_STRINGS_NATIVE' })])
    );
  });

  it('fails closed when media-library write access returns', () => {
    const testRoot = fixture({
      'app.json': value => {
        const config = JSON.parse(value);
        const mediaLibrary = config.expo.plugins.find(
          (plugin: unknown) => Array.isArray(plugin) && plugin[0] === 'expo-media-library'
        );
        mediaLibrary[1].savePhotosPermission = 'Allow photo-library writes';
        return JSON.stringify(config);
      },
    });
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_MEDIA_LIBRARY_PLUGIN_SCOPE' })])
    );
  });

  it('fails closed if a localized home shortcut is missing or its route changes', () => {
    const missing = fixture({
      'ios/metravel/pl.lproj/InfoPlist.strings': value => value.split('\n').filter(line => !line.includes('"Поиск"')).join('\n'),
    });
    expect(validateIosRelease(missing)).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'IOS_PURPOSE_STRINGS_LOCALE' })]));
    const wrong = fixture({ 'ios/metravel/Info.plist': value => value.replace('by.metravel.app.favorites', 'by.metravel.app.settings') });
    expect(validateIosRelease(wrong)).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'IOS_HOME_SHORTCUTS' })]));
  });

  it('fails closed when a localized permission purpose is missing', () => {
    const testRoot = fixture({
      'ios/metravel/pl.lproj/InfoPlist.strings': value => value
        .split('\n')
        .filter(line => !line.includes('NSFaceIDUsageDescription'))
        .join('\n'),
    });
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_PURPOSE_STRINGS_LOCALE' })])
    );
  });

  it.each([
    ['drops APNs', (value: string) => value.replace(
      '    <key>aps-environment</key>\n    <string>production</string>\n',
      ''
    )],
    ['uses development APNs', (value: string) => value.replace(
      '<string>production</string>',
      '<string>development</string>'
    )],
  ])('fails closed when source entitlements %s', (_label, mutate) => {
    const testRoot = fixture({
      'ios/metravel/metravel.entitlements': mutate,
    });
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_ENTITLEMENT_SCOPE' })])
    );
  });

  it('fails closed when native Info.plist enables background remote notifications', () => {
    const testRoot = fixture({
      'ios/metravel/Info.plist': value => value.replace(
        /<\/dict>\s*<\/plist>\s*$/,
        '<key>UIBackgroundModes</key>\n<array>\n<string>remote-notification</string>\n</array>\n</dict>\n</plist>'
      ),
    });
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_BACKGROUND_MODES_NATIVE' })])
    );
  });

  it('fails closed when Sign in with Apple is turned off while social login ships', () => {
    // Guideline 4.8: сторонний соцвход в сборке делает Apple-вход обязательным (#1415).
    const testRoot = fixture({
      'app.json': value => value.replace('"usesAppleSignIn": true', '"usesAppleSignIn": false'),
    });
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_APPLE_SIGN_IN_SCOPE' })])
    );
  });

  it('fails closed when the Apple authentication package leaves runtime dependencies', () => {
    const testRoot = fixture({
      'package.json': value => value.replace(/\n\s*"expo-apple-authentication": "[^"]+",/, ''),
    });
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_APPLE_SIGN_IN_SCOPE' })])
    );
  });

  it('fails closed when the Apple sign-in entitlement is dropped from the native target', () => {
    const testRoot = fixture({
      'ios/metravel/metravel.entitlements': value => value.replace(
        '    <key>com.apple.developer.applesignin</key>\n    <array>\n      <string>Default</string>\n    </array>\n',
        ''
      ),
    });
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_ENTITLEMENT_SCOPE' })])
    );
  });

  it('fails closed when native localization fallback is not Russian', () => {
    const testRoot = fixture({
      'ios/metravel.xcodeproj/project.pbxproj': value => value.replace(
        'developmentRegion = ru;',
        'developmentRegion = en;'
      ),
      'ios/metravel/Info.plist': value => value.replace(
        /(<key>CFBundleDevelopmentRegion<\/key>\s*)<string>ru<\/string>/,
        '$1<string>en</string>'
      ),
    });
    const codes = validateIosRelease(testRoot).map((error: { code: string }) => error.code);
    expect(codes).toEqual(expect.arrayContaining([
      'IOS_DEVELOPMENT_LANGUAGE_PLIST',
      'IOS_PURPOSE_STRINGS_XCODE',
    ]));
  });

  it('fails closed when a localization file is not a child of the Xcode variant group', () => {
    const testRoot = fixture({
      'ios/metravel.xcodeproj/project.pbxproj': value => value.replace(
        '\t\t\t\t1416A0071416A0071416A007 /* pl */,\n',
        ''
      ),
    });
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_PURPOSE_STRINGS_XCODE' })])
    );
  });

  it('fails closed when the tracked Podfile.lock is behind node_modules', () => {
    // Источник истины для подов — autolinking по node_modules, а не сам lock:
    // отставший lock роняет фазу `[CP] Check Pods Manifest.lock` уже на сборке (#1504).
    const testRoot = fixture({
      'ios/Podfile.lock': value => value
        .split('\n')
        .filter(line => !line.includes('../node_modules/expo-apple-authentication'))
        .join('\n'),
    });
    const podspecDirectory = path.join(testRoot, 'node_modules/expo-apple-authentication/ios');
    fs.mkdirSync(podspecDirectory, { recursive: true });
    fs.writeFileSync(path.join(podspecDirectory, 'ExpoAppleAuthentication.podspec'), '');
    // detail проверяется прицельно: фикстура задевает и обратную ветку тоже,
    // а изолировать надо именно «пакет есть, записи в lock нет».
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({
        code: 'IOS_PODFILE_LOCK_STALE',
        detail: expect.stringContaining('missing from lock: expo-apple-authentication'),
      })])
    );
  });

  it('fails closed when Podfile.lock keeps a pod whose package left node_modules', () => {
    // Обратное направление того же расхождения: пакет выпилили из зависимостей,
    // а запись в lock осталась — `pod install` снова разъедет sandbox (#1504).
    const testRoot = fixture({}, { includeInstalledPods: false });
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({
        code: 'IOS_PODFILE_LOCK_STALE',
        detail: expect.stringContaining('locked but absent from node_modules: '),
      })])
    );
  });

  it('fails closed when the Hermes podspec embeds one checkout path', () => {
    const testRoot = fixture({});
    const podspecPath = path.join(
      testRoot,
      'node_modules/react-native/sdks/hermes-engine/hermes-engine.podspec'
    );
    fs.mkdirSync(path.dirname(podspecPath), { recursive: true });
    fs.writeFileSync(
      podspecPath,
      `spec.user_target_xcconfig = {
        'HERMES_CLI_PATH' => "#{hermes_compiler_path}/hermesc/osx-bin/hermesc"
      }`
    );
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({
        code: 'IOS_PODFILE_LOCK_STALE',
        detail: 'hermes-engine podspec must keep HERMES_CLI_PATH relative to PODS_ROOT',
      })])
    );
  });

  it.each([
    [
      'does not request a nonzero exit code',
      (value: string) => value.replace(' --error-on-fail', ''),
    ],
    [
      'swallows a patch-package failure',
      (value: string) => value.replace(
        'node ./node_modules/patch-package/dist/index.js --error-on-fail',
        '(node ./node_modules/patch-package/dist/index.js --error-on-fail || true)'
      ),
    ],
  ])('fails closed when postinstall %s', (_label, rewritePostinstall) => {
    const testRoot = fixture({
      'package.json': rewritePostinstall,
    });
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({
        code: 'IOS_POSTINSTALL_PATCH',
        detail: 'postinstall must run patch-package exactly once as its final fail-closed command',
      })])
    );
  });

  it.each([
    ['an absolute path', '/tmp/one-checkout/node_modules/hermes-compiler/hermesc'],
    [
      'another checkout behind PODS_ROOT',
      '$(PODS_ROOT)/../../../tmp/one-checkout/node_modules/hermes-compiler/hermesc',
    ],
  ])('fails closed when the generated Hermes podspec keeps %s', (_label, hermesCliPath) => {
    const localPodspec = `${JSON.stringify({
      user_target_xcconfig: {
        HERMES_CLI_PATH: hermesCliPath,
      },
    }, null, 2)}\n`;
    const checksum = crypto.createHash('sha1').update(localPodspec).digest('hex');
    const testRoot = fixture({
      'ios/Podfile.lock': value => value.replace(
        /^ {2}hermes-engine: [a-f0-9]{40}$/m,
        `  hermes-engine: ${checksum}`
      ),
    });
    const localPodspecPath = path.join(
      testRoot,
      'ios/Pods/Local Podspecs/hermes-engine.podspec.json'
    );
    fs.mkdirSync(path.dirname(localPodspecPath), { recursive: true });
    fs.writeFileSync(localPodspecPath, localPodspec);
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({
        code: 'IOS_PODFILE_LOCK_STALE',
        detail: 'generated hermes-engine podspec stores a checkout-specific HERMES_CLI_PATH',
      })])
    );
  });

  it('fails closed when the Hermes lock checksum differs from the generated podspec', () => {
    const testRoot = fixture({});
    const localPodspecPath = path.join(
      testRoot,
      'ios/Pods/Local Podspecs/hermes-engine.podspec.json'
    );
    fs.mkdirSync(path.dirname(localPodspecPath), { recursive: true });
    fs.writeFileSync(
      localPodspecPath,
      `${JSON.stringify({
        user_target_xcconfig: {
          HERMES_CLI_PATH:
            '$(PODS_ROOT)/../../node_modules/hermes-compiler/hermesc/osx-bin/hermesc',
        },
      }, null, 2)}\n`
    );
    const hermesErrors = validateIosRelease(testRoot).filter(
      (error: { code: string }) => error.code === 'IOS_PODFILE_LOCK_STALE'
    );
    expect(hermesErrors).toEqual([
      expect.objectContaining({
        code: 'IOS_PODFILE_LOCK_STALE',
        detail: expect.stringContaining('hermes-engine lock checksum differs'),
      }),
    ]);
  });

  // Контракт перевёрнут (#1918): Meta SDK допущен в iPhone-сборку, но только в
  // конфигурации Limited Login без трекинга. Гейт держит именно её.
  it.each<[string, Record<string, (value: string) => string>, string]>([
    [
      'iOS autolinking excludes the SDK again',
      {
        'package.json': value => {
          const pkg = JSON.parse(value);
          pkg.expo.autolinking.ios = { exclude: ['react-native-fbsdk-next'] };
          return JSON.stringify(pkg, null, 2);
        },
      },
      'must not drop react-native-fbsdk-next',
    ],
    [
      'Podfile.lock loses the Meta login pod',
      { 'ios/Podfile.lock': value => value.replace(/FBSDKLoginKit/g, 'SomeOtherKit') },
      'must link the Meta SDK for Limited Login',
    ],
    [
      'the Xcode project stops embedding the Meta frameworks',
      {
        'ios/metravel.xcodeproj/project.pbxproj': value =>
          value.replace(/FBSDKLoginKit\.framework/g, 'SomeOtherKit.framework'),
      },
      'must embed the Meta SDK frameworks',
    ],
    [
      'Info.plist loses the Meta client token',
      {
        'ios/metravel/Info.plist': value => value.replace(
          /<key>FacebookClientToken<\/key>\s*<string>[^<]*<\/string>\s*/,
          ''
        ),
      },
      'missing FacebookClientToken',
    ],
    [
      'Info.plist loses the fb<AppID> callback scheme',
      {
        'ios/metravel/Info.plist': value => value.replace(
          /<dict>\s*<key>CFBundleURLSchemes<\/key>\s*<array>\s*<string>fb\d+<\/string>\s*<\/array>\s*<\/dict>\s*/,
          ''
        ),
      },
      'must declare the fb<AppID> callback URL scheme',
    ],
    [
      'Info.plist loses a Meta query scheme',
      {
        'ios/metravel/Info.plist': value => value.replace(
          /<string>fbauth2<\/string>\s*/,
          ''
        ),
      },
      'LSApplicationQueriesSchemes must list fbauth2',
    ],
    [
      'app events auto-logging is switched on',
      {
        'ios/metravel/Info.plist': value => value.replace(
          /(<key>FacebookAutoLogAppEventsEnabled<\/key>\s*)<false\/>/,
          '$1<true/>'
        ),
      },
      'FacebookAutoLogAppEventsEnabled is not false',
    ],
    [
      'advertiser ID collection is switched on',
      {
        'ios/metravel/Info.plist': value => value.replace(
          /(<key>FacebookAdvertiserIDCollectionEnabled<\/key>\s*)<false\/>/,
          '$1<true/>'
        ),
      },
      'FacebookAdvertiserIDCollectionEnabled is not false',
    ],
    [
      'SDK auto-init is switched on',
      {
        'ios/metravel/Info.plist': value => value.replace(
          /(<key>FacebookAutoInitEnabled<\/key>\s*)<false\/>/,
          '$1<true/>'
        ),
      },
      'FacebookAutoInitEnabled is not false',
    ],
    [
      'the SKAdNetwork reporter is switched on',
      {
        'ios/metravel/Info.plist': value => value.replace(
          /(<key>FacebookSKAdNetworkReportEnabled<\/key>\s*)<false\/>/,
          '$1<true/>'
        ),
      },
      'FacebookSKAdNetworkReportEnabled is not false',
    ],
    [
      'the iOS branch drops the limited login mode',
      {
        'components/auth/FacebookSignInButton.native.tsx': value =>
          value.replace("permissions,\n      'limited',", 'permissions,'),
      },
      "must call logInWithPermissions with 'limited' on iOS",
    ],
    [
      'the iOS branch asks for the tracking-enabled mode',
      {
        'components/auth/FacebookSignInButton.native.tsx': value =>
          value.replace("'limited',", "'enabled',"),
      },
      'must not request the tracking-enabled login mode',
    ],
  ])('fails closed when the Limited Login configuration drifts: %s', (_name, changes, detail) => {
    const testRoot = fixture(changes);
    expect(validateIosRelease(testRoot, { checkLiveAasa: false })).toEqual(
      expect.arrayContaining([expect.objectContaining({
        code: 'IOS_META_SDK_CONFIG',
        detail: expect.stringContaining(detail),
      })])
    );
  });

  // F-03 QA 1.0.6 (15), #3543: Meta SDK стартовал на каждом холодном запуске
  // через Expo-адаптер и готовил запрос к Graph API у гостя и до согласия.
  it('keeps the Meta SDK launch patch tracked, applied and paired with the button', () => {
    expect(META_SDK_PATCHES).toHaveLength(1);
    const patch = fs.readFileSync(path.join(root, META_SDK_PATCHES[0]), 'utf8');
    expect(patch).toContain('ios/ExpoAdapterFBSDKNext/FacebookAppDelegate.swift');
    const installed = fs.readFileSync(
      path.join(root, 'node_modules/react-native-fbsdk-next/ios/ExpoAdapterFBSDKNext/FacebookAppDelegate.swift'),
      'utf8'
    );
    expect(installed).not.toMatch(/didFinishLaunchingWithOptions:\s*launchOptions/);
    expect(installed).toContain('isFacebookCallback');
  });

  it.each([
    [
      'the launch patch is dropped',
      (testRoot: string) => fs.rmSync(path.join(testRoot, META_SDK_PATCHES[0])),
      'must hold exactly one react-native-fbsdk-next patch',
    ],
    [
      'the launch patch keeps the didFinishLaunching forward',
      (testRoot: string) => {
        const target = path.join(testRoot, META_SDK_PATCHES[0]);
        fs.writeFileSync(target, fs.readFileSync(target, 'utf8')
          .replace(/^-(\s+ApplicationDelegate\.shared\.application\()/m, ' $1')
          .replace(/^-(\s+application,)/m, ' $1')
          .replace(/^-(\s+didFinishLaunchingWithOptions)/m, ' $1'));
      },
      'must remove the didFinishLaunching forward',
    ],
    [
      'the installed package is not patched',
      (testRoot: string) => {
        const pkgRoot = path.join(testRoot, 'node_modules/react-native-fbsdk-next');
        fs.mkdirSync(path.join(pkgRoot, 'ios/ExpoAdapterFBSDKNext'), { recursive: true });
        fs.writeFileSync(path.join(pkgRoot, 'package.json'), JSON.stringify({
          version: META_SDK_PATCHES[0].replace(/^patches\/react-native-fbsdk-next\+|\.patch$/g, ''),
        }));
        fs.writeFileSync(
          path.join(pkgRoot, 'ios/ExpoAdapterFBSDKNext/FacebookAppDelegate.swift'),
          'ApplicationDelegate.shared.application(\n  application,\n  didFinishLaunchingWithOptions: launchOptions\n)\n'
        );
      },
      'still starts the Meta SDK on launch',
    ],
    [
      'the button starts the SDK from a mount effect',
      (testRoot: string) => {
        const target = path.join(testRoot, 'components/auth/FacebookSignInButton.native.tsx');
        fs.writeFileSync(target, fs.readFileSync(target, 'utf8').replace(
          "  if (!enabled) return null\n",
          "  useEffect(() => {\n    void import('react-native-fbsdk-next').then((sdk) => sdk.Settings.initializeSDK())\n  }, [])\n\n  if (!enabled) return null\n"
        ));
      },
      'must start the Meta SDK on press, not from an effect on mount',
    ],
    [
      'the button imports the SDK statically',
      (testRoot: string) => {
        const target = path.join(testRoot, 'components/auth/FacebookSignInButton.native.tsx');
        fs.writeFileSync(
          target,
          "import { Settings } from 'react-native-fbsdk-next'\n" + fs.readFileSync(target, 'utf8')
        );
      },
      'must not import react-native-fbsdk-next statically',
    ],
  ])('fails closed when the Meta SDK can start before the sign-in press: %s', (_name, mutate, detail) => {
    const testRoot = fixture({});
    mutate(testRoot);
    expect(validateIosRelease(testRoot, { checkLiveAasa: false })).toEqual(
      expect.arrayContaining([expect.objectContaining({
        code: 'IOS_META_SDK_EARLY_INIT',
        detail: expect.stringContaining(detail),
      })])
    );
  });

  it('fails closed when a stub file shadows the Limited Login button on iOS', () => {
    // Заглушка #1895 резолвится Metro раньше `.native.tsx`, поэтому её возврат
    // молча выключает вход на iPhone при зелёных остальных проверках.
    const testRoot = fixture({});
    fs.writeFileSync(
      path.join(testRoot, 'components/auth/FacebookSignInButton.ios.tsx'),
      'export default function FacebookSignInButton() { return null }\n'
    );
    expect(validateIosRelease(testRoot, { checkLiveAasa: false })).toEqual(
      expect.arrayContaining([expect.objectContaining({
        code: 'IOS_META_SDK_CONFIG',
        detail: expect.stringContaining('must not shadow the Limited Login button'),
      })])
    );
  });

  it('fails closed when privacy collection or tracking drifts', () => {
    const testRoot = fixture({
      'ios/metravel/PrivacyInfo.xcprivacy': value => value
        .replace(
          '<string>NSPrivacyCollectedDataTypeDeviceID</string>\n\t\t\t<key>NSPrivacyCollectedDataTypeLinked</key>\n\t\t\t<true/>',
          '<string>NSPrivacyCollectedDataTypeDeviceID</string>\n\t\t\t<key>NSPrivacyCollectedDataTypeLinked</key>\n\t\t\t<false/>'
        )
        .replace('<key>NSPrivacyTracking</key>\n\t<false/>', '<key>NSPrivacyTracking</key>\n\t<true/>'),
    });
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_PRIVACY_DATA' })])
    );
  });

  it.each([
    'NSPrivacyCollectedDataTypeGameplayContent',
    'NSPrivacyCollectedDataTypeProductInteraction',
    // Отчёты о сбоях и диагностика по согласию (1.0.6, R1): без них форма App Privacy неполна.
    'NSPrivacyCollectedDataTypeCrashData',
    'NSPrivacyCollectedDataTypeOtherDiagnosticData',
  ])('fails closed when collected data %s is omitted', type => {
    const omit = (value: string) => {
      const manifest = plist.parse(value) as TestPrivacyManifest;
      manifest.NSPrivacyCollectedDataTypes = manifest.NSPrivacyCollectedDataTypes.filter(
        entry => entry.NSPrivacyCollectedDataType !== type
      );
      return plist.build(manifest);
    };
    // Обе копии одинаковы: падает именно сверка типов данных, а не дрейф копии.
    const testRoot = fixture({
      'ios/metravel/PrivacyInfo.xcprivacy': omit,
      'plugins/ios/PrivacyInfo.xcprivacy': omit,
    });
    const errors = validateIosRelease(testRoot, { checkLiveAasa: false });
    expect(errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_PRIVACY_DATA' })])
    );
    expect(errors).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_PRIVACY_SOURCE_DRIFT' })])
    );
  });

  it.each([
    ['NSPrivacyCollectedDataTypeCrashData', 'NSPrivacyCollectedDataTypePurposeAppFunctionality'],
    ['NSPrivacyCollectedDataTypeCrashData', 'NSPrivacyCollectedDataTypePurposeAnalytics'],
    ['NSPrivacyCollectedDataTypeOtherDiagnosticData', 'NSPrivacyCollectedDataTypePurposeAppFunctionality'],
    ['NSPrivacyCollectedDataTypeOtherDiagnosticData', 'NSPrivacyCollectedDataTypePurposeAnalytics'],
  ])('fails closed when %s loses purpose %s', (type, purpose) => {
    const testRoot = fixture({
      'ios/metravel/PrivacyInfo.xcprivacy': value => {
        const manifest = plist.parse(value) as TestPrivacyManifest;
        const entry = manifest.NSPrivacyCollectedDataTypes.find(
          data => data.NSPrivacyCollectedDataType === type
        );
        if (!entry) throw new Error(`privacy fixture is missing ${type}`);
        entry.NSPrivacyCollectedDataTypePurposes = entry.NSPrivacyCollectedDataTypePurposes.filter(
          value => value !== purpose
        );
        return plist.build(manifest);
      },
    });
    expect(validateIosRelease(testRoot, { checkLiveAasa: false })).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_PRIVACY_DATA' })])
    );
  });

  it('fails closed when the tracked manifest drifts from the prebuild source in plugins/ios', () => {
    const testRoot = fixture({
      'plugins/ios/PrivacyInfo.xcprivacy': value => value.replace(
        '<string>NSPrivacyCollectedDataTypeCrashData</string>',
        '<string>NSPrivacyCollectedDataTypePerformanceData</string>'
      ),
    });
    expect(validateIosRelease(testRoot, { checkLiveAasa: false })).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_PRIVACY_SOURCE_DRIFT' })])
    );
  });

  it.each([
    'NSPrivacyCollectedDataTypeUserID',
    'NSPrivacyCollectedDataTypeDeviceID',
    'NSPrivacyCollectedDataTypeGameplayContent',
    'NSPrivacyCollectedDataTypeProductInteraction',
  ])('fails closed when quest Analytics purpose is omitted for %s', type => {
    const testRoot = fixture({
      'ios/metravel/PrivacyInfo.xcprivacy': value => {
        const manifest = plist.parse(value) as TestPrivacyManifest;
        const entry = manifest.NSPrivacyCollectedDataTypes.find(
          data => data.NSPrivacyCollectedDataType === type
        );
        if (!entry) throw new Error(`privacy fixture is missing ${type}`);
        entry.NSPrivacyCollectedDataTypePurposes = entry.NSPrivacyCollectedDataTypePurposes.filter(
          purpose => purpose !== 'NSPrivacyCollectedDataTypePurposeAnalytics'
        );
        return plist.build(manifest);
      },
    });
    expect(validateIosRelease(testRoot, { checkLiveAasa: false })).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_PRIVACY_DATA' })])
    );
  });

  it('resolves Expo and the submit runtime against a complete temporary fixture', () => {
    const testRoot = fixture({});
    const errors = validateIosRelease(testRoot, { checkLiveAasa: false });
    for (const code of ['IOS_RESOLVED_EXPO_CONFIG', 'IOS_SUBMIT_RUNTIME_CONFIG', 'IOS_PODFILE_LOCK_STALE', 'IOS_META_SDK_EARLY_INIT']) {
      expect(errors).not.toEqual(expect.arrayContaining([expect.objectContaining({ code })]));
    }
  });

  it('keeps negative native dependency mutations isolated from the frozen install', () => {
    const testRoot = fixture({});
    expect(fs.lstatSync(path.join(testRoot, 'node_modules')).isSymbolicLink()).toBe(false);
    for (const relativePath of [
      'expo-apple-authentication/ios/ExpoAppleAuthentication.podspec',
      'react-native/sdks/hermes-engine/hermes-engine.podspec',
      'react-native-fbsdk-next/package.json',
      'react-native-fbsdk-next/ios/ExpoAdapterFBSDKNext/FacebookAppDelegate.swift',
    ]) {
      const source = path.join(root, 'node_modules', relativePath);
      const target = path.join(testRoot, 'node_modules', relativePath);
      const original = fs.readFileSync(source);
      expect(fs.realpathSync(target)).not.toBe(fs.realpathSync(source));
      expect(fs.readFileSync(target)).toEqual(original);
      fs.writeFileSync(target, 'isolated negative fixture');
      expect(fs.readFileSync(source)).toEqual(original);
    }
  });

  it('fails closed when unavailable quest PNG export requests library access', () => {
    const testRoot = fixture({
      // #2127: якорь — native-ветка PNG-экспорта (сообщение тостом, не Alert).
      'components/quests/QuestFullMap.tsx': value => value.replace(
        "            void showToast({\n                type: 'info',",
        "            require('expo-media-library').requestPermissionsAsync();\n            void showToast({\n                type: 'info',"
      ),
    });
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_PHOTO_LIBRARY_ADD_SCOPE' })])
    );
  });

  it('fails closed when the native quest PNG export requests library access', () => {
    const testRoot = fixture({
      'components/quests/QuestFullMap.native.tsx': value => value.replace(
        '        if (isExportingPng) return;',
        "        require('expo-media-library').requestPermissionsAsync();\n        if (isExportingPng) return;"
      ),
    });
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_PHOTO_LIBRARY_ADD_SCOPE' })])
    );
  });

  it('fails closed when the extracted native PNG writer requests library access', () => {
    const testRoot = fixture({
      'components/quests/questNativeMapPng.native.ts': value => {
        const anchor = '        await FileSystem.writeAsStringAsync(fileUri, base64,';
        expect(value).toContain(anchor);
        return value.replace(anchor, "        require('expo-media-library').requestPermissionsAsync();\n" + anchor);
      },
    });
    expect(validateIosRelease(testRoot, { checkLiveAasa: false })).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_PHOTO_LIBRARY_ADD_SCOPE' })])
    );
  });

  it('fails closed when an active SDK privacy resource is not copied', () => {
    const testRoot = fixture({
      'ios/metravel.xcodeproj/project.pbxproj': value => value.replace(
        'ExpoFileSystem_privacy.bundle',
        'ExpoFileSystem_missing.bundle'
      ),
    });
    expect(validateIosRelease(testRoot)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'IOS_PRIVACY_RESOURCES' })])
    );
  });

  it('reports a deterministic error when a required release file is unreadable', () => {
    const testRoot = fixture({});
    fs.rmSync(path.join(testRoot, 'ios/metravel/PrivacyInfo.xcprivacy'));
    expect(validateIosRelease(testRoot)).toEqual([
      expect.objectContaining({ code: 'IOS_RELEASE_CONFIG_READ' }),
    ]);
  });
});
