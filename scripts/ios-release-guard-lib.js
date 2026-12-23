const { execFileSync } = require('child_process');
const { execFileSyncWithStdin } = require('./lib/runSyncWithStdin');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const plist = require('@expo/plist').default;
const { getConfig } = require('@expo/config');
const xcode = require('xcode');
const {
  prepareIosSubmitRuntime,
} = require('./ios-submit-runtime');
const { pngHeader } = require('./lib/imageSize');
const { findUndeclaredAiFlags } = require('./lib/nativeReleaseFlags');

const EXPECTED = Object.freeze({
  apnsEnvironment: 'production',
  appIconSha256: '86ebbd3444649460bfbc39a172c9d2200ed79f286b67f8e7b3cdc2f5ba4b4a72',
  // TestFlight is distribution-signed. Apple's alternate developer mode is
  // only available to development-profile builds and must not enter release entitlements.
  associatedDomains: Object.freeze([
    'applinks:metravel.by',
  ]),
  bundleIdentifier: 'by.metravel.app',
  buildNumber: '17',
  deploymentTarget: '16.4',
  displayName: 'MeTravel',
  easCliVersion: '21.8.0',
  easImage: 'macos-tahoe-26.6-xcode-27.2',
  expoRuntimeVersion: 'exposdk:58.0.0',
  productionOrigin: 'https://metravel.by',
  productName: 'metravel',
  scheme: 'metravel',
  version: '1.0.7',
});

// Version and build number are bumped once in EXPECTED; Xcode checks derive from it.
const escapeXcodeValue = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const IOS_PURPOSE_STRINGS = Object.freeze({
  NSCameraUsageDescription:
    'MeTravel uses the camera when you choose to take a photo for your profile, trip, or article.',
  NSFaceIDUsageDescription:
    'MeTravel uses Face ID only when you choose biometric sign-in.',
  NSLocationWhenInUseUsageDescription:
    'MeTravel uses your location to show nearby routes, places, and quest points.',
  NSMotionUsageDescription:
    'MeTravel uses motion data to support location and direction features while you navigate routes and quests.',
  NSPhotoLibraryUsageDescription:
    'MeTravel accesses photos you choose so you can add them to your profile, trips, and articles.',
});

const IOS_IPAD_ORIENTATIONS = Object.freeze([
  'UIInterfaceOrientationPortrait',
  'UIInterfaceOrientationPortraitUpsideDown',
  'UIInterfaceOrientationLandscapeLeft',
  'UIInterfaceOrientationLandscapeRight',
]);

const LOCALIZED_PURPOSE_STRINGS = Object.freeze({
  en: IOS_PURPOSE_STRINGS,
  ru: {
    NSCameraUsageDescription:
      'MeTravel использует камеру, когда вы решаете сделать фото для профиля, путешествия или статьи.',
    NSFaceIDUsageDescription:
      'MeTravel использует Face ID только когда вы выбираете вход по биометрии.',
    NSLocationWhenInUseUsageDescription:
      'MeTravel использует вашу геопозицию, чтобы показывать маршруты, места и точки квестов поблизости.',
    NSMotionUsageDescription:
      'MeTravel использует данные о движении для функций геопозиции и направления во время навигации по маршрутам и квестам.',
    NSPhotoLibraryUsageDescription:
      'MeTravel получает доступ только к выбранным вами фото, чтобы добавить их в профиль, путешествия и статьи.',
  },
  be: {
    NSCameraUsageDescription:
      'MeTravel выкарыстоўвае камеру, калі вы вырашаеце зрабіць фота для профілю, падарожжа або артыкула.',
    NSFaceIDUsageDescription:
      'MeTravel выкарыстоўвае Face ID толькі тады, калі вы выбіраеце ўваход па біяметрыі.',
    NSLocationWhenInUseUsageDescription:
      'MeTravel выкарыстоўвае вашу геапазіцыю, каб паказваць маршруты, месцы і пункты квэстаў паблізу.',
    NSMotionUsageDescription:
      'MeTravel выкарыстоўвае даныя аб руху для функцый геапазіцыі і напрамку падчас навігацыі па маршрутах і квэстах.',
    NSPhotoLibraryUsageDescription:
      'MeTravel атрымлівае доступ толькі да выбраных вамі фота, каб дадаць іх у профіль, падарожжы і артыкулы.',
  },
  uk: {
    NSCameraUsageDescription:
      'MeTravel використовує камеру, коли ви вирішуєте зробити фото для профілю, подорожі або статті.',
    NSFaceIDUsageDescription:
      'MeTravel використовує Face ID лише тоді, коли ви вибираєте вхід за біометрією.',
    NSLocationWhenInUseUsageDescription:
      'MeTravel використовує вашу геопозицію, щоб показувати маршрути, місця та точки квестів поблизу.',
    NSMotionUsageDescription:
      'MeTravel використовує дані про рух для функцій геопозиції та напрямку під час навігації маршрутами й квестами.',
    NSPhotoLibraryUsageDescription:
      'MeTravel отримує доступ лише до вибраних вами фото, щоб додати їх до профілю, подорожей і статей.',
  },
  pl: {
    NSCameraUsageDescription:
      'MeTravel używa aparatu, gdy wybierasz zrobienie zdjęcia do profilu, podróży lub artykułu.',
    NSFaceIDUsageDescription:
      'MeTravel używa Face ID tylko wtedy, gdy wybierasz logowanie biometryczne.',
    NSLocationWhenInUseUsageDescription:
      'MeTravel używa Twojego położenia, aby pokazywać pobliskie trasy, miejsca i punkty questów.',
    NSMotionUsageDescription:
      'MeTravel używa danych o ruchu do obsługi funkcji lokalizacji i kierunku podczas nawigacji po trasach i questach.',
    NSPhotoLibraryUsageDescription:
      'MeTravel uzyskuje dostęp tylko do wybranych przez Ciebie zdjęć, aby dodać je do profilu, podróży i artykułów.',
  },
});

// Keep the permission inventory exact. These are separately audited, non-sensitive
// InfoPlist.strings keys for the three static home-screen shortcuts (#4534).
const LOCALIZED_SHORTCUT_STRINGS = Object.freeze({
  ru: { 'Поиск': 'Поиск', 'Карта': 'Карта', 'Хочу поехать': 'Хочу поехать' },
  be: { 'Поиск': 'Пошук', 'Карта': 'Карта', 'Хочу поехать': 'Хачу паехаць' },
  uk: { 'Поиск': 'Пошук', 'Карта': 'Карта', 'Хочу поехать': 'Хочу поїхати' },
  pl: { 'Поиск': 'Szukaj', 'Карта': 'Mapa', 'Хочу поехать': 'Chcę pojechać' },
  en: { 'Поиск': 'Search', 'Карта': 'Map', 'Хочу поехать': 'I want to go' },
});
const EXPECTED_HOME_SHORTCUTS = [
  ['search', 'Поиск', 'Search'], ['map', 'Карта', 'Location'], ['favorites', 'Хочу поехать', 'Favorite'],
].map(([route, title, icon]) => ({
  UIApplicationShortcutItemType: `by.metravel.app.${route}`,
  UIApplicationShortcutItemTitle: title,
  UIApplicationShortcutItemIconType: `UIApplicationShortcutIconType${icon}`,
}));

const IOS_PRIVACY_DATA = Object.freeze({
  NSPrivacyCollectedDataTypeName: true,
  NSPrivacyCollectedDataTypeEmailAddress: true,
  NSPrivacyCollectedDataTypeOtherUserContactInfo: true,
  NSPrivacyCollectedDataTypeUserID: true,
  NSPrivacyCollectedDataTypeDeviceID: true,
  NSPrivacyCollectedDataTypePreciseLocation: true,
  NSPrivacyCollectedDataTypeCoarseLocation: true,
  NSPrivacyCollectedDataTypeEmailsOrTextMessages: true,
  NSPrivacyCollectedDataTypePhotosorVideos: true,
  NSPrivacyCollectedDataTypeOtherUserContent: true,
  NSPrivacyCollectedDataTypeGameplayContent: true,
  NSPrivacyCollectedDataTypeProductInteraction: true,
  // Отчёты о сбоях и модель устройства/версия ОС уходят только после согласия
  // (utils/appTelemetry.ts); связаны с id установки, а через события — с аккаунтом.
  NSPrivacyCollectedDataTypeCrashData: true,
  NSPrivacyCollectedDataTypeOtherDiagnosticData: true,
});

// Quest progress and closed answers are retained; answer-attempt statistics
// include authenticated users and a persistent app-installation session ID.
// Consented crash reports and diagnostics fix errors and feed crash-free statistics.
// Other launch data remains functionality-only.
const IOS_PRIVACY_DATA_PURPOSES = Object.freeze({
  NSPrivacyCollectedDataTypeUserID: [
    'NSPrivacyCollectedDataTypePurposeAppFunctionality',
    'NSPrivacyCollectedDataTypePurposeAnalytics',
  ],
  NSPrivacyCollectedDataTypeDeviceID: [
    'NSPrivacyCollectedDataTypePurposeAppFunctionality',
    'NSPrivacyCollectedDataTypePurposeAnalytics',
  ],
  NSPrivacyCollectedDataTypeGameplayContent: [
    'NSPrivacyCollectedDataTypePurposeAppFunctionality',
    'NSPrivacyCollectedDataTypePurposeAnalytics',
  ],
  NSPrivacyCollectedDataTypeProductInteraction: [
    'NSPrivacyCollectedDataTypePurposeAnalytics',
  ],
  NSPrivacyCollectedDataTypeCrashData: [
    'NSPrivacyCollectedDataTypePurposeAppFunctionality',
    'NSPrivacyCollectedDataTypePurposeAnalytics',
  ],
  NSPrivacyCollectedDataTypeOtherDiagnosticData: [
    'NSPrivacyCollectedDataTypePurposeAppFunctionality',
    'NSPrivacyCollectedDataTypePurposeAnalytics',
  ],
});

const IOS_REQUIRED_REASON_APIS = Object.freeze({
  NSPrivacyAccessedAPICategoryFileTimestamp: ['C617.1', '0A2A.1', '3B52.1'],
  NSPrivacyAccessedAPICategoryUserDefaults: ['CA92.1', 'C56D.1'],
  NSPrivacyAccessedAPICategoryDiskSpace: ['E174.1', '85F4.1'],
  NSPrivacyAccessedAPICategorySystemBootTime: ['35F9.1'],
});

const PORTABLE_HERMES_CLI_PATH =
  '$(PODS_ROOT)/../../node_modules/hermes-compiler/hermesc/osx-bin/hermesc';

// Meta SDK вернулся в iPhone-сборку (#1918) — но только в конфигурации Limited
// Login без трекинга: #1895 убирал его целиком, потому что встроенный privacy
// manifest SDK объявляет tracking=true. Контракт теперь не «SDK запрещён», а
// «SDK разрешён ровно в этой конфигурации», и держат его проверки ниже:
// автологирование App Events, сбор advertiser ID и автоинициализация выключены,
// iOS-ветка кнопки входа ходит только в режиме 'limited', ATT не запрашивается.
// Список остаётся пустым, чтобы carve-out staleness-проверки Podfile.lock не
// пришлось переписывать при следующем исключении.
const IOS_EXCLUDED_NATIVE_MODULES = Object.freeze([]);
// Поды, без которых Limited Login на устройстве не работает: RN-мост и
// Expo-модуль с FacebookAppDelegate-подписчиком (он форвардит открытие URL
// из диалога Facebook).
const META_SDK_REQUIRED_PODS = Object.freeze([
  'react-native-fbsdk-next',
  'ExpoAdapterFBSDKNext',
  'FBSDKCoreKit',
  'FBSDKLoginKit',
]);
// Фреймворки Meta, чьи собственные privacy-манифесты объявляют трекинг. Тот же
// список — единственное исключение в аудите архива (scripts/ios-artifact-audit-lib.js).
const META_SDK_FRAMEWORK_PREFIX_PATTERN = /^(?:FBSDK|FBAEMKit)/i;
// Флаги, которыми конфигурация объявляет отсутствие трекинга. SDK поднимает
// только нажатие кнопки входа (#3543). FBSDK 18 ключ FacebookAutoInitEnabled уже
// не читает — он остаётся декларацией, а запуск на старте вырезан патчем
// адаптера (см. META_SDK_LAUNCH_FORWARD_PATTERN). SKAdNetwork-репортёр Meta
// включён по умолчанию и сразу после старта SDK запрашивает
// ios_skadnetwork_conversion_config в Graph API, поэтому выключен явно.
const META_SDK_NO_TRACKING_FLAGS = Object.freeze([
  'FacebookAutoInitEnabled',
  'FacebookAutoLogAppEventsEnabled',
  'FacebookAdvertiserIDCollectionEnabled',
  'FacebookSKAdNetworkReportEnabled',
]);
// Expo-адаптер react-native-fbsdk-next форвардит didFinishLaunching в
// ApplicationDelegate Meta: SDK стартовал на каждом холодном запуске, у гостя и
// до согласия, и готовил запрос к Graph API (F-03 QA 1.0.6 (15), #3543).
// Постоянный патч убирает этот вызов и пропускает в SDK только URL fb<AppID>.
const META_SDK_PACKAGE = 'react-native-fbsdk-next';
const META_SDK_ADAPTER_SUBSCRIBER = 'ios/ExpoAdapterFBSDKNext/FacebookAppDelegate.swift';
const META_SDK_LAUNCH_FORWARD_PATTERN =
  /ApplicationDelegate\.shared\.application\(\s*application,\s*didFinishLaunchingWithOptions/;
const META_SDK_QUERY_SCHEMES = Object.freeze([
  'fbapi',
  'fb-messenger-api',
  'fbauth2',
  'fbshareextension',
]);
const PATCH_PACKAGE_COMMAND =
  'node ./node_modules/patch-package/dist/index.js --error-on-fail';

function read(root, relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

// Тела вызовов `callee(...)` по балансу скобок. Для исходника одной кнопки
// этого достаточно: строк со скобками внутри эффектов там нет.
function extractCallBodies(source, callee) {
  const bodies = [];
  const pattern = new RegExp(`\\b${callee}\\(`, 'g');
  let match;
  while ((match = pattern.exec(source)) !== null) {
    const start = match.index + match[0].length;
    let depth = 1;
    let index = start;
    while (index < source.length && depth > 0) {
      if (source[index] === '(') depth += 1;
      else if (source[index] === ')') depth -= 1;
      index += 1;
    }
    bodies.push(source.slice(start, index - 1));
  }
  return bodies;
}

function validateMetaSdkLaunchInit(root, packageJson, facebookNativeButton, fail) {
  const code = 'IOS_META_SDK_EARLY_INIT';
  const patchesDir = path.join(root, 'patches');
  const patchNames = fs.existsSync(patchesDir)
    ? fs.readdirSync(patchesDir).filter(name => name.startsWith(`${META_SDK_PACKAGE}+`) && name.endsWith('.patch'))
    : [];
  if (patchNames.length !== 1) {
    fail(
      code,
      `patches/ must hold exactly one ${META_SDK_PACKAGE} patch that stops the SDK start on launch (found ${patchNames.length})`
    );
    return;
  }
  const patchName = patchNames[0];
  const patchVersion = patchName.slice(`${META_SDK_PACKAGE}+`.length, -'.patch'.length);
  const patchSource = read(root, `patches/${patchName}`);
  const removed = patchSource.split('\n').filter(line => line.startsWith('-') && !line.startsWith('---'))
    .map(line => line.slice(1)).join('\n');
  const added = patchSource.split('\n').filter(line => line.startsWith('+') && !line.startsWith('+++'))
    .map(line => line.slice(1)).join('\n');
  if (!patchSource.includes(META_SDK_ADAPTER_SUBSCRIBER) ||
      !META_SDK_LAUNCH_FORWARD_PATTERN.test(removed) ||
      META_SDK_LAUNCH_FORWARD_PATTERN.test(added)) {
    fail(
      code,
      `patches/${patchName} must remove the didFinishLaunching forward to the Meta ApplicationDelegate in ${META_SDK_ADAPTER_SUBSCRIBER}`
    );
  }
  if (!/isFacebookCallback/.test(added)) {
    fail(code, `patches/${patchName} must forward only fb<AppID> callback URLs to the Meta SDK`);
  }
  const declaredVersion = String(packageJson.dependencies?.[META_SDK_PACKAGE] || '').replace(/^[~^]/, '');
  if (declaredVersion !== patchVersion) {
    fail(
      code,
      `package.json pins ${META_SDK_PACKAGE}@${declaredVersion || 'none'} but the launch patch targets ${patchVersion}`
    );
  }
  // Установленный пакет проверяется, когда он есть: поднятая версия или
  // неприменённый патч возвращают ранний старт при зелёном исходнике патча.
  const installedRoot = path.join(root, 'node_modules', META_SDK_PACKAGE);
  if (fs.existsSync(installedRoot)) {
    const installedVersion = readJson(root, `node_modules/${META_SDK_PACKAGE}/package.json`).version;
    const subscriberPath = path.join(installedRoot, META_SDK_ADAPTER_SUBSCRIBER);
    const subscriber = fs.existsSync(subscriberPath) ? fs.readFileSync(subscriberPath, 'utf8') : '';
    if (installedVersion !== patchVersion ||
        !subscriber ||
        META_SDK_LAUNCH_FORWARD_PATTERN.test(subscriber)) {
      fail(
        code,
        `node_modules/${META_SDK_PACKAGE}@${installedVersion} still starts the Meta SDK on launch — reinstall so patches/${patchName} applies`
      );
    }
  }
  // JS-сторона того же контракта: SDK стартует нажатием, а не монтированием
  // экрана входа и не загрузкой бандла.
  if (new RegExp(`^import\\s+(?!type\\b)[^;]*from\\s+'${META_SDK_PACKAGE}'`, 'm').test(facebookNativeButton)) {
    fail(code, `components/auth/FacebookSignInButton.native.tsx must not import ${META_SDK_PACKAGE} statically`);
  }
  if (!/Settings\.initializeSDK\(\)/.test(facebookNativeButton)) {
    fail(code, 'components/auth/FacebookSignInButton.native.tsx must start the Meta SDK explicitly before login');
  }
  const effectStartsSdk = ['useEffect', 'useLayoutEffect'].some(callee =>
    extractCallBodies(facebookNativeButton, callee).some(body =>
      /initializeSDK|import\(\s*'react-native-fbsdk-next'\s*\)/.test(body)));
  if (effectStartsSdk) {
    fail(
      code,
      'components/auth/FacebookSignInButton.native.tsx must start the Meta SDK on press, not from an effect on mount'
    );
  }
}

function readJson(root, relativePath) {
  return JSON.parse(read(root, relativePath));
}

function count(source, pattern) {
  return (source.match(pattern) || []).length;
}

function findPlugin(app, name) {
  return (app.plugins || []).find(entry => entry === name || (Array.isArray(entry) && entry[0] === name));
}

function findPlugins(app, name) {
  return (app.plugins || []).filter(
    entry => entry === name || (Array.isArray(entry) && entry[0] === name)
  );
}

function pluginOptions(plugin) {
  return Array.isArray(plugin) ? plugin[1] || {} : {};
}

const SPLASH_IMAGESET = 'ios/metravel/Images.xcassets/SplashScreenLogo.imageset';
// The committed splash catalog is what expo-splash-screen generates from
// app.json (plugin/build/getIosSplashConfig.js and withIosSplashAssets.js): the
// logo always ships 1x/2x/3x, and every further image the config declares adds
// its own scale set. The guard reads that declaration instead of counting
// files, so the catalog and app.json cannot drift apart in either direction
// (#2221: an "exactly three files" check rejected the dark triple of #2142).
const SPLASH_CATALOG_VARIANTS = Object.freeze([
  { idiom: 'universal', theme: 'light', scales: ['1x', '2x', '3x'], declared: () => true },
  { idiom: 'universal', theme: 'dark', scales: ['1x', '2x', '3x'], declared: splash => Boolean(splash.dark.image) },
  { idiom: 'ipad', theme: 'light', scales: ['1x', '2x'], declared: splash => Boolean(splash.tabletImage) },
  { idiom: 'ipad', theme: 'dark', scales: ['1x', '2x'], declared: splash => Boolean(splash.dark.tabletImage) },
]);

// Same merge as getIosSplashConfig: `ios` overrides the shared options and the
// two `dark` objects are merged field by field.
function iosSplashConfig(app) {
  const { ios, ...shared } = pluginOptions(findPlugin(app, 'expo-splash-screen'));
  return { ...shared, ...ios, dark: { ...shared.dark, ...ios?.dark } };
}

function splashCatalogSlot(entry) {
  const appearances = Array.isArray(entry?.appearances) ? entry.appearances : [];
  let theme = 'light';
  if (appearances.length > 0) {
    const [only] = appearances;
    theme = appearances.length === 1 && only?.appearance === 'luminosity' && only?.value === 'dark'
      ? 'dark'
      : JSON.stringify(appearances);
  }
  return `${entry?.idiom} ${theme} ${entry?.scale}`;
}

function splashCatalogProblems(root, app, contents) {
  const splash = iosSplashConfig(app);
  const entries = Array.isArray(contents?.images) ? contents.images : [];
  const declaredSlots = SPLASH_CATALOG_VARIANTS
    .filter(variant => variant.declared(splash))
    .flatMap(variant => variant.scales.map(scale => `${variant.idiom} ${variant.theme} ${scale}`));
  const problems = [];
  for (const slot of declaredSlots) {
    const matches = entries.filter(entry => splashCatalogSlot(entry) === slot);
    const filename = matches[0]?.filename;
    if (matches.length !== 1) {
      problems.push(`${slot}: ${matches.length} catalog entries instead of 1`);
    } else if (typeof filename !== 'string' || !filename ||
        !fs.existsSync(path.join(root, SPLASH_IMAGESET, filename))) {
      problems.push(`${slot}: file ${filename || '(not named)'} is missing`);
    }
  }
  for (const entry of entries) {
    const slot = splashCatalogSlot(entry);
    if (!declaredSlots.includes(slot)) problems.push(`${slot}: not declared by app.json`);
  }
  return problems;
}

function hasIosPodspec(packageRoot) {
  return ['.', 'ios'].some(segment => {
    try {
      return fs.readdirSync(path.join(packageRoot, segment))
        .some(entry => entry.endsWith('.podspec'));
    } catch {
      return false;
    }
  });
}

function parseInfoPlistStrings(source) {
  const entries = {};
  const linePattern = /^\s*"([^"]+)"\s*=\s*"([^"]*)";\s*$/gm;
  let match;
  while ((match = linePattern.exec(source)) !== null) entries[match[1]] = match[2];
  const meaningfulLines = source.split(/\r?\n/).filter(line => line.trim() !== '');
  return Object.keys(entries).length === meaningfulLines.length ? entries : null;
}

function jsonEqual(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

const PRODUCTION_AASA_ORIGIN =
  'https://metravel.by/.well-known/apple-app-site-association';
const PRODUCTION_AASA_APPLE_CDN =
  'https://app-site-association.cdn-apple.com/a/v1/metravel.by';

const AASA_ROUTE_POLICY_CASES = Object.freeze([
  Object.freeze({ id: 'travel-detail', path: '/travels/alps', allowed: true }),
  Object.freeze({ id: 'article-detail', path: '/article/123', allowed: true }),
  Object.freeze({ id: 'quest-detail', path: '/quests/warsaw/42', allowed: true }),
  Object.freeze({ id: 'map-root', path: '/map', allowed: true }),
  Object.freeze({ id: 'games-root', path: '/games', allowed: true }),
  Object.freeze({ id: 'game-detail', path: '/games/quiz-poland', allowed: true }),
  Object.freeze({ id: 'game-category', path: '/games/print', allowed: true }),
  Object.freeze({ id: 'game-deeper', path: '/games/quiz-poland/extra', allowed: false }),
  // SharedWebCredentials normalizes the root route's trailing slash. Requiring
  // /map to allow while /map/ denies is therefore impossible on Apple systems.
  Object.freeze({ id: 'map-root-trailing-slash', path: '/map/', allowed: true }),
  Object.freeze({ id: 'user-profile', path: '/user/123', allowed: true }),
  Object.freeze({ id: 'trips-root', path: '/trips', allowed: true }),
  Object.freeze({ id: 'trip-detail', path: '/trips/123', allowed: true }),
  Object.freeze({ id: 'trip-plan', path: '/trips/plan/123', allowed: true }),
  Object.freeze({ id: 'travel-deeper', path: '/travels/alps/extra', allowed: false }),
  Object.freeze({ id: 'article-private', path: '/article/123/edit', allowed: false }),
  Object.freeze({ id: 'quest-deeper', path: '/quests/warsaw/42/extra', allowed: false }),
  Object.freeze({ id: 'map-deeper', path: '/map/extra', allowed: false }),
  Object.freeze({ id: 'user-private', path: '/user/123/settings', allowed: false }),
  Object.freeze({ id: 'trip-deeper', path: '/trips/123/extra', allowed: false }),
  Object.freeze({ id: 'trip-plan-deeper', path: '/trips/plan/123/extra', allowed: false }),
  Object.freeze({ id: 'trip-plan-create', path: '/trips/plan/create', allowed: false }),
  Object.freeze({ id: 'profile-private', path: '/profile', allowed: false }),
  Object.freeze({ id: 'admin-private', path: '/admin/', allowed: false }),
]);

function runAppleAasaRouteMatcher(components, urls, options = {}) {
  const platform = options.platform || process.platform;
  if (platform !== 'darwin') {
    throw new Error('Apple AASA semantic matcher requires macOS');
  }

  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'metravel-aasa-matcher.'));
  const executable = path.join(tempRoot, 'matcher');
  try {
    execFileSync(
      options.xcrunPath || 'xcrun',
      [
        'clang',
        '-fobjc-arc',
        '-framework',
        'Foundation',
        '-F',
        '/System/Library/PrivateFrameworks',
        '-framework',
        'SharedWebCredentials',
        path.join(__dirname, 'ios-aasa-apple-matcher.m'),
        '-o',
        executable,
      ],
      { encoding: 'utf8', stdio: 'pipe', timeout: 20000 }
    );
    const raw = execFileSyncWithStdin(executable, [], {
      encoding: 'utf8',
      input: JSON.stringify({ components, urls }),
      stdio: ['pipe', 'pipe', 'pipe'],
      timeout: 20000,
    });
    const results = JSON.parse(raw);
    if (!Array.isArray(results) || results.length !== urls.length ||
        results.some(result => !result || typeof result.matched !== 'boolean' ||
          typeof result.excluded !== 'boolean')) {
      throw new Error('Apple AASA semantic matcher returned an invalid result');
    }
    return results;
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

function validateAppleAppSiteAssociationRoutePolicy(data, options = {}) {
  const details = data?.applinks?.details;
  if (!Array.isArray(details) || details.length !== 1 ||
      !Array.isArray(details[0]?.components)) {
    return [{
      code: 'IOS_AASA_ROUTE_POLICY',
      detail: 'Apple semantic route matrix requires exactly one components policy',
    }];
  }

  const cases = options.routePolicyCases || AASA_ROUTE_POLICY_CASES;
  const matcher = options.runAasaRouteMatcher || runAppleAasaRouteMatcher;
  let results;
  try {
    results = matcher(
      details[0].components,
      cases.map(routeCase => new URL(routeCase.path, EXPECTED.productionOrigin).href),
      options
    );
    if (!Array.isArray(results) || results.length !== cases.length) {
      throw new Error('Apple AASA semantic matcher returned an invalid result');
    }
  } catch {
    return [{
      code: 'IOS_AASA_MATCHER_UNAVAILABLE',
      detail: 'system Apple AASA semantic matcher could not run; release is blocked',
    }];
  }

  const failed = cases.filter((routeCase, index) => {
    const result = results[index];
    const isAllowed = result?.matched === true && result.excluded !== true;
    return isAllowed !== routeCase.allowed;
  });
  if (failed.length === 0) return [];

  return [{
    code: 'IOS_AASA_ROUTE_POLICY',
    detail: `Apple semantic route matrix failed: ${failed.map(routeCase => routeCase.id).join(', ')}`,
  }];
}

/**
 * TN3155: modern AASA is `appIDs` (array) + `components`. Mixing in legacy
 * `appID` (string) or `paths` leaves Universal Links associated-domain
 * inactive — the #1414 recurrence after #1413 first shipped a mixed file.
 */
function validateAppleAppSiteAssociationDocument(data, expectedBundleId = EXPECTED.bundleIdentifier) {
  const errors = [];
  const fail = (code, detail) => errors.push({ code, detail });
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    fail('IOS_AASA_JSON', 'document is not an object');
    return errors;
  }
  const applinks = data.applinks;
  if (!applinks || typeof applinks !== 'object' || Array.isArray(applinks)) {
    fail('IOS_AASA_APPLINKS', 'applinks object is missing');
    return errors;
  }
  if (Object.prototype.hasOwnProperty.call(applinks, 'apps') &&
      (!Array.isArray(applinks.apps) || applinks.apps.length > 0)) {
    fail(
      'IOS_AASA_MIXED_FORMAT',
      'applinks.apps must be an empty array when using details.appIDs + components'
    );
  }
  const details = applinks.details;
  if (!Array.isArray(details) || details.length < 1) {
    fail('IOS_AASA_DETAILS', 'applinks.details must be a non-empty array');
    return errors;
  }
  const appIdPattern = new RegExp(`^[A-Z0-9]+\\.${expectedBundleId.replace(/\./g, '\\.')}$`);
  details.forEach((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      fail('IOS_AASA_DETAILS', `details[${index}] is not an object`);
      return;
    }
    if (Object.prototype.hasOwnProperty.call(item, 'appID')) {
      fail(
        'IOS_AASA_MIXED_FORMAT',
        `details[${index}] has legacy appID; TN3155 forbids mixing it with components`
      );
    }
    if (Object.prototype.hasOwnProperty.call(item, 'paths')) {
      fail(
        'IOS_AASA_MIXED_FORMAT',
        `details[${index}] has legacy paths; TN3155 forbids mixing them with components`
      );
    }
    if (!Array.isArray(item.appIDs) || item.appIDs.length < 1) {
      fail('IOS_AASA_APPIDS', `details[${index}] must have a non-empty appIDs array`);
    } else if (!item.appIDs.some((id) => typeof id === 'string' && appIdPattern.test(id))) {
      fail(
        'IOS_AASA_APPIDS',
        `details[${index}] appIDs must include <TEAM>.${expectedBundleId}`
      );
    }
    if (!Array.isArray(item.components) || item.components.length < 1) {
      fail('IOS_AASA_COMPONENTS', `details[${index}] must have a non-empty components array`);
    }
  });
  return errors;
}

function readProductionAasaJson(url) {
  const raw = execFileSync(
    'curl',
    ['-fsS', '--max-redirs', '0', '--max-time', '20', '-H', 'Accept: application/json', url],
    { encoding: 'utf8' }
  );
  return JSON.parse(raw);
}

function checkLiveProductionAasa(options = {}) {
  const fetchJson = options.fetchAasaJson || readProductionAasaJson;
  try {
    const origin = fetchJson(PRODUCTION_AASA_ORIGIN);
    const cdn = fetchJson(PRODUCTION_AASA_APPLE_CDN);
    if (!jsonEqual(origin, cdn)) {
      return [{
        code: 'IOS_AASA_CDN_MISMATCH',
        detail: 'origin and Apple CDN AASA documents differ',
      }];
    }
    const schemaErrors = validateAppleAppSiteAssociationDocument(origin);
    if (schemaErrors.length > 0) return schemaErrors;
    return validateAppleAppSiteAssociationRoutePolicy(origin, options);
  } catch (error) {
    return [{
      code: 'IOS_AASA_FETCH',
      detail: error && error.message ? error.message : String(error),
    }];
  }
}

function validateIosRelease(root = process.cwd(), options = {}) {
  const errors = [];
  const fail = (code, detail) => errors.push({ code, detail });
  let app;
  let eas;
  let pods;
  let pinnedNodeVersion;

  try {
    app = readJson(root, 'app.json').expo;
    eas = readJson(root, 'eas.json');
    pods = readJson(root, 'ios/Podfile.properties.json');
    pinnedNodeVersion = read(root, '.node-version').trim();
  } catch (error) {
    return [{ code: 'IOS_RELEASE_CONFIG_PARSE', detail: error.message }];
  }

  try {
    const resolved = getConfig(root, {
      skipPlugins: true,
      skipSDKVersionRequirement: true,
    }).exp;
    if (resolved.name !== app.name || resolved.version !== app.version ||
        resolved.ios?.bundleIdentifier !== app.ios?.bundleIdentifier ||
        resolved.ios?.buildNumber !== app.ios?.buildNumber ||
        resolved.ios?.supportsTablet !== app.ios?.supportsTablet ||
        resolved.ios?.requireFullScreen !== app.ios?.requireFullScreen) {
      fail('IOS_RESOLVED_EXPO_CONFIG', 'resolved Expo config differs from the committed static contract');
    }
  } catch (error) {
    fail('IOS_RESOLVED_EXPO_CONFIG', error.message);
  }

  const submitConfigRuntime = fs.mkdtempSync(
    path.join(os.tmpdir(), 'metravel-ios-submit-config.'),
  );
  try {
    prepareIosSubmitRuntime(root, submitConfigRuntime);
    execFileSync(
      process.execPath,
      [path.join(__dirname, 'ios-submit-runtime.js'), 'validate', submitConfigRuntime],
      { stdio: 'pipe' },
    );
  } catch (error) {
    fail('IOS_SUBMIT_RUNTIME_CONFIG', error.message);
  } finally {
    fs.rmSync(submitConfigRuntime, { recursive: true, force: true });
  }

  let project;
  let info;
  let infoConfig = {};
  let expoPlist;
  let entitlements;
  let entitlementsConfig = {};
  let privacy;
  let privacySource;
  let privacyConfig = {};
  let localizedPurposeSources;
  let scheme;
  let packageJson;
  let yarnLock;
  let podfileLock;
  let buildScript;
  let submitScript;
  let appIconContents;
  let splashContents;
  let appDelegate;
  let questFullMap;
  let questFullMapNative;
  let questNativeMapPng;
  let facebookNativeButton;
  try {
    project = read(root, 'ios/metravel.xcodeproj/project.pbxproj');
    info = read(root, 'ios/metravel/Info.plist');
    expoPlist = read(root, 'ios/metravel/Supporting/Expo.plist');
    entitlements = read(root, 'ios/metravel/metravel.entitlements');
    privacy = read(root, 'ios/metravel/PrivacyInfo.xcprivacy');
    privacySource = read(root, 'plugins/ios/PrivacyInfo.xcprivacy');
    localizedPurposeSources = Object.fromEntries(
      Object.keys(LOCALIZED_PURPOSE_STRINGS).map(locale => [
        locale,
        read(root, `ios/metravel/${locale}.lproj/InfoPlist.strings`),
      ])
    );
    scheme = read(root, 'ios/metravel.xcodeproj/xcshareddata/xcschemes/metravel.xcscheme');
    packageJson = readJson(root, 'package.json');
    yarnLock = read(root, 'yarn.lock');
    podfileLock = read(root, 'ios/Podfile.lock');
    buildScript = read(root, 'scripts/ios-build.sh');
    submitScript = read(root, 'scripts/ios-submit.sh');
    appDelegate = read(root, 'ios/metravel/AppDelegate.swift');
    questFullMap = read(root, 'components/quests/QuestFullMap.tsx');
    questFullMapNative = read(root, 'components/quests/QuestFullMap.native.tsx');
    questNativeMapPng = read(root, 'components/quests/questNativeMapPng.native.ts');
    facebookNativeButton = read(root, 'components/auth/FacebookSignInButton.native.tsx');
    appIconContents = readJson(
      root,
      'ios/metravel/Images.xcassets/AppIcon.appiconset/Contents.json'
    );
    splashContents = readJson(root, `${SPLASH_IMAGESET}/Contents.json`);
  } catch (error) {
    return [{ code: 'IOS_RELEASE_CONFIG_READ', detail: error.message }];
  }
  try {
    infoConfig = plist.parse(info);
    plist.parse(expoPlist);
    entitlementsConfig = plist.parse(entitlements);
    privacyConfig = plist.parse(privacy);
  } catch (error) {
    fail('IOS_PLIST_PARSE', error.message);
  }

  if (app.name !== EXPECTED.displayName) fail('IOS_DISPLAY_NAME_EXPO', String(app.name));
  if (app.version !== EXPECTED.version) fail('IOS_VERSION_EXPO', String(app.version));
  if (app.scheme !== EXPECTED.scheme) fail('IOS_SCHEME_EXPO', String(app.scheme));
  // SDK 55+ always enables New Architecture; the removed app schema field
  // must stay absent. Native properties and compiled plist are checked below.
  if (Object.prototype.hasOwnProperty.call(app, 'newArchEnabled')) {
    fail('IOS_NEW_ARCH_EXPO', 'newArchEnabled is obsolete since Expo SDK 55 (New Architecture is always on)');
  }
  const releaseDependencies = {
    expo: '~58.0.21',
    'react-native': '0.88.0',
    react: '19.3.0',
    'react-dom': '19.3.0',
    'react-native-reanimated': '4.7.1',
    'react-native-worklets': '0.13.0',
    'react-native-screens': '~4.30.0',
  };
  for (const [name, version] of Object.entries(releaseDependencies)) {
    if (packageJson.dependencies?.[name] !== version) {
      fail('IOS_SDK_DEPENDENCY_PARITY', `${name} must be ${version}`);
    }
  }
  if (packageJson.resolutions?.['react-native'] !== '0.88.0' ||
      packageJson.overrides?.['react-native'] !== '0.88.0' ||
      packageJson.devDependencies?.['@react-native/jest-preset'] !== '0.88.0' ||
      packageJson.devDependencies?.['jest-expo'] !== '~58.0.13' ||
      packageJson.expo?.install?.exclude?.some(name => ['expo', 'react', 'react-dom', 'react-native'].includes(name))) {
    fail('IOS_SDK_DEPENDENCY_PARITY', 'runtime, Jest preset and install checks must agree');
  }
  // Expo SDK 58 / RN 0.88.0 ship hermes-compiler 260318099.0.4 (#2727). The SDK 57
  // Hermes V1 regression set (250829098.0.14 and earlier) must never come back
  // through a stale lock entry.
  if (!/^react-native@0\.88\.0:\n {2}version "0\.88\.0"$/m.test(yarnLock) ||
      !/^hermes-compiler@260318099\.0\.4:\n {2}version "260318099\.0\.4"$/m.test(yarnLock) ||
      /^hermes-compiler@250829098\.0\.1[0-6]:/m.test(yarnLock)) {
    fail('IOS_SDK_DEPENDENCY_PARITY', 'lock must select RN 0.88.0 and its transitive Hermes 260318099.0.4');
  }
  if (!/^ {2}- hermes-engine \(260318099\.0\.4\):/m.test(podfileLock) ||
      !/^ {2}- React-Core \(0\.88\.0\):/m.test(podfileLock)) {
    fail('IOS_SDK_NATIVE_PARITY', 'Pods must use RN 0.88.0 and Hermes 260318099.0.4');
  }
  if (app.ios?.supportsTablet !== true) fail('IOS_DEVICE_FAMILY_EXPO', String(app.ios?.supportsTablet));
  if (app.ios?.requireFullScreen !== false || app.orientation !== 'default') {
    fail(
      'IOS_IPAD_WINDOWING_EXPO',
      `requireFullScreen=${String(app.ios?.requireFullScreen)}, orientation=${String(app.orientation)}`
    );
  }
  if (app.ios?.bundleIdentifier !== EXPECTED.bundleIdentifier) {
    fail('IOS_BUNDLE_ID_EXPO', String(app.ios?.bundleIdentifier));
  }
  if (app.ios?.buildNumber !== EXPECTED.buildNumber) {
    fail('IOS_BUILD_NUMBER_EXPO', String(app.ios?.buildNumber));
  }
  const buildProperties = (app.plugins || []).find(
    entry => Array.isArray(entry) && entry[0] === 'expo-build-properties'
  );
  if (buildProperties?.[1]?.ios?.deploymentTarget !== EXPECTED.deploymentTarget) {
    fail('IOS_DEPLOYMENT_TARGET_EXPO', String(buildProperties?.[1]?.ios?.deploymentTarget));
  }

  const expoInfo = app.ios?.infoPlist || {};
  const expoUsageKeys = Object.keys(expoInfo).filter(key => /^NS.+UsageDescription$/.test(key));
  if (!jsonEqual(expoUsageKeys.sort(), Object.keys(IOS_PURPOSE_STRINGS).sort()) ||
      Object.entries(IOS_PURPOSE_STRINGS).some(([key, value]) => expoInfo[key] !== value)) {
    fail('IOS_PURPOSE_STRINGS_EXPO', 'Expo config must contain only the audited launch permission copy');
  }
  if (expoInfo.ITSAppUsesNonExemptEncryption !== false) {
    fail('IOS_ENCRYPTION_EXPO', String(expoInfo.ITSAppUsesNonExemptEncryption));
  }
  if (Object.prototype.hasOwnProperty.call(expoInfo, 'UIBackgroundModes')) {
    fail('IOS_BACKGROUND_MODES_EXPO', JSON.stringify(expoInfo.UIBackgroundModes));
  }

  const locationPlugins = findPlugins(app, 'expo-location');
  const locationOptions = pluginOptions(locationPlugins[0]);
  if (locationPlugins.length !== 1 ||
      locationOptions.locationAlwaysAndWhenInUsePermission !== false ||
      locationOptions.locationAlwaysPermission !== false ||
      locationOptions.locationWhenInUsePermission !== IOS_PURPOSE_STRINGS.NSLocationWhenInUseUsageDescription ||
      locationOptions.isIosBackgroundLocationEnabled !== false ||
      locationOptions.motionUsagePermission !== IOS_PURPOSE_STRINGS.NSMotionUsageDescription) {
    fail(
      'IOS_LOCATION_PLUGIN_SCOPE',
      'expo-location must remain foreground-only and keep the audited Motion permission required by its linked CoreMotion code'
    );
  }
  const imagePickerPlugins = findPlugins(app, 'expo-image-picker');
  const imagePickerOptions = pluginOptions(imagePickerPlugins[0]);
  if (imagePickerPlugins.length !== 1 ||
      imagePickerOptions.photosPermission !== IOS_PURPOSE_STRINGS.NSPhotoLibraryUsageDescription ||
      imagePickerOptions.cameraPermission !== IOS_PURPOSE_STRINGS.NSCameraUsageDescription ||
      imagePickerOptions.microphonePermission !== false) {
    fail('IOS_IMAGE_PICKER_PLUGIN_SCOPE', 'image picker must not declare unused microphone access');
  }
  const mediaLibraryPlugins = findPlugins(app, 'expo-media-library');
  const mediaLibraryOptions = pluginOptions(mediaLibraryPlugins[0]);
  if (mediaLibraryPlugins.length !== 1 ||
      mediaLibraryOptions.photosPermission !== IOS_PURPOSE_STRINGS.NSPhotoLibraryUsageDescription ||
      mediaLibraryOptions.savePhotosPermission !== false ||
      mediaLibraryOptions.isAccessMediaLocationEnabled !== false ||
      mediaLibraryOptions.preventAutomaticLimitedAccessAlert !== false ||
      !jsonEqual(mediaLibraryOptions.granularPermissions, [])) {
    fail('IOS_MEDIA_LIBRARY_PLUGIN_SCOPE', 'media library must not declare unused write or metadata access');
  }
  const localAuthenticationPlugins = findPlugins(app, 'expo-local-authentication');
  const localAuthenticationOptions = pluginOptions(localAuthenticationPlugins[0]);
  if (localAuthenticationPlugins.length !== 1 ||
      localAuthenticationOptions.faceIDPermission !== IOS_PURPOSE_STRINGS.NSFaceIDUsageDescription) {
    fail('IOS_FACE_ID_PLUGIN_SCOPE', 'Face ID permission copy must match the opt-in biometric flow');
  }
  const notificationPlugins = findPlugins(app, 'expo-notifications');
  const notificationOptions = pluginOptions(notificationPlugins[0]);
  const expectedNotificationOptions = {
    icon: './assets/images/notification-icon.png',
    color: '#7a9d8f',
    defaultChannel: 'updates',
    mode: EXPECTED.apnsEnvironment,
    enableBackgroundRemoteNotifications: false,
  };
  // Android's manifest/colors.xml are generated by `expo prebuild` from this
  // same plugin config and are untracked (.gitignore); they don't exist on a
  // clean clone. Icon/color/channel parity with Android is therefore checked
  // against the single tracked source (this plugin config, the shared icon
  // asset checked below), not against generated android/ output.
  if (notificationPlugins.length !== 1 ||
      !jsonEqual(notificationOptions, expectedNotificationOptions) ||
      !fs.existsSync(path.join(root, 'assets/images/notification-icon.png'))) {
    fail(
      'IOS_APNS_PLUGIN_SCOPE',
      'the official notifications plugin must keep production APNs, foreground-only delivery, and the tracked icon/color/channel configuration shared with Android'
    );
  }
  if (packageJson.dependencies?.['expo-task-manager'] || packageJson.devDependencies?.['expo-task-manager']) {
    fail('IOS_BACKGROUND_LOCATION_SCOPE', 'expo-task-manager requires a new background-location capability audit');
  }
  // #1415 открыл owner gate для Sign in with Apple: пока в сборке есть сторонний
  // соцвход (Google/Facebook), App Review Guideline 4.8 делает Apple-вход
  // обязательным. Гейт теперь пиннит включённое состояние, а не выключенное.
  if (app.ios?.usesAppleSignIn !== true) {
    fail('IOS_APPLE_SIGN_IN_SCOPE', 'Sign in with Apple must stay enabled while third-party social login ships (Guideline 4.8)');
  }
  if (!packageJson.dependencies?.['expo-apple-authentication']) {
    fail('IOS_APPLE_SIGN_IN_SCOPE', 'expo-apple-authentication must remain a runtime dependency of the Apple sign-in flow');
  }
  if (!jsonEqual(app.ios?.associatedDomains, EXPECTED.associatedDomains)) {
    fail('IOS_ASSOCIATED_DOMAIN_EXPO', JSON.stringify(app.ios?.associatedDomains));
  }
  if (app.icon !== './assets/images/icon.png' ||
      pluginOptions(findPlugin(app, 'expo-splash-screen')).image !== './assets/images/splash.png') {
    fail('IOS_BRAND_ASSETS_EXPO', 'Expo icon and splash must use the audited release assets');
  }

  if (eas.cli?.version !== EXPECTED.easCliVersion) fail('IOS_EAS_CLI_VERSION', String(eas.cli?.version));
  if (eas.cli?.appVersionSource !== 'local') {
    fail('IOS_APP_VERSION_SOURCE', String(eas.cli?.appVersionSource));
  }
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(pinnedNodeVersion)) {
    fail('IOS_EAS_NODE_PIN', '.node-version must specify an exact Node version');
  }
  for (const profileName of ['development', 'preview', 'production']) {
    const profile = eas.build?.[profileName];
    if (profile?.node !== pinnedNodeVersion) {
      fail('IOS_EAS_NODE_VERSION', `${profileName}:${profile?.node}, expected ${pinnedNodeVersion} (.node-version)`);
    }
    if (profile?.ios?.image !== EXPECTED.easImage) {
      fail('IOS_EAS_IMAGE', `${profileName}:${profile?.ios?.image}`);
    }
    if (profile?.ios?.scheme !== EXPECTED.scheme) {
      fail('IOS_EAS_SCHEME', `${profileName}:${profile?.ios?.scheme}`);
    }
    const aiFlags = profileName === 'development' ? [] : findUndeclaredAiFlags(profile?.env || {});
    if (aiFlags.length) {
      fail('IOS_EAS_AI_FLAGS', `${profileName}:${aiFlags.join(',')}`);
    }
  }
  if (eas.build?.production?.env?.EXPO_PUBLIC_API_URL !== EXPECTED.productionOrigin ||
      eas.build?.production?.env?.PROD_API_URL !== EXPECTED.productionOrigin) {
    fail('IOS_PRODUCTION_ORIGIN', 'production EAS API origins must be canonical HTTPS');
  }
  if (eas.build?.production?.environment !== 'production') {
    fail('IOS_EAS_ENVIRONMENT', String(eas.build?.production?.environment));
  }
  if (eas.build?.production?.autoIncrement !== false) {
    fail('IOS_BUILD_NUMBER_SOURCE', 'production autoIncrement must be false for deterministic local parity');
  }
  if (JSON.stringify(eas.submit || {}).match(/appleId|ascAppId|appleTeamId|ascApiKey/i)) {
    fail('IOS_TRACKED_STORE_ID', 'store credentials/identifiers must come from protected execution inputs');
  }
  if (eas.submit?.production?.ios?.bundleIdentifier !== EXPECTED.bundleIdentifier) {
    fail('IOS_SUBMIT_BUNDLE_ID', String(eas.submit?.production?.ios?.bundleIdentifier));
  }
  if (packageJson.dependencies?.['expo-build-properties'] !== '~58.0.11') {
    fail('IOS_BUILD_PROPERTIES_PIN', String(packageJson.dependencies?.['expo-build-properties']));
  }
  if (!/^expo-build-properties@~58\.0\.11:\n {2}version "58\.0\.1[1-9]"$/m.test(yarnLock)) {
    fail('IOS_BUILD_PROPERTIES_LOCK', 'expo-build-properties ~58.0.11 must be locked');
  }
  const expectedScripts = {
    'ios:artifact:audit': 'node scripts/ios-artifact-audit.js',
    'ios:build:dev': './scripts/ios-build.sh development',
    'ios:build:preview': './scripts/ios-build.sh preview',
    'ios:build:prod': './scripts/ios-build.sh production',
    'ios:submit': './scripts/ios-submit.sh',
  };
  for (const [name, command] of Object.entries(expectedScripts)) {
    if (packageJson.scripts?.[name] !== command) fail('IOS_PACKAGE_SCRIPT', `${name}:${packageJson.scripts?.[name]}`);
  }
  const postinstall = packageJson.scripts?.postinstall;
  if (typeof postinstall !== 'string' ||
      postinstall.split(PATCH_PACKAGE_COMMAND).length !== 2 ||
      !postinstall.trimEnd().endsWith(`&& ${PATCH_PACKAGE_COMMAND}`)) {
    fail(
      'IOS_POSTINSTALL_PATCH',
      'postinstall must run patch-package exactly once as its final fail-closed command'
    );
  }
  if (!buildScript.includes(`EAS_CLI_VERSION='${EXPECTED.easCliVersion}'`) ||
      !submitScript.includes(`EAS_CLI_VERSION='${EXPECTED.easCliVersion}'`) ||
      !buildScript.includes('eas-cli@${EAS_CLI_VERSION}') ||
      !submitScript.includes('eas-cli@${EAS_CLI_VERSION}')) {
    fail('IOS_EAS_WRAPPER_PIN', 'build and upload wrappers must use the pinned EAS CLI');
  }
  if (buildScript.includes('--auto-submit') || submitScript.includes('--auto-submit')) {
    fail('IOS_AUTO_SUBMIT_FORBIDDEN', 'build and upload must remain separate operations');
  }
  if (buildScript.includes('--skip-live-aasa') || submitScript.includes('--skip-live-aasa')) {
    fail('IOS_RELEASE_GUARD_SCOPE', 'build and upload must run the release guard with the live AASA check');
  }
  if (!buildScript.includes('IOS_SIGNED_BUILD_AUTHORIZATION') ||
      !submitScript.includes('IOS_UPLOAD_AUTHORIZATION')) {
    fail('IOS_RELEASE_AUTHORIZATION_GATE', 'explicit build and upload authorization gates are required');
  }
  if (!buildScript.includes('git -C "$PROJECT_ROOT" branch --show-current') ||
      !submitScript.includes('git -C "$PROJECT_ROOT" branch --show-current') ||
      !buildScript.includes('git -C "$PROJECT_ROOT" status --porcelain --untracked-files=normal') ||
      !submitScript.includes('git -C "$PROJECT_ROOT" status --porcelain --untracked-files=normal')) {
    fail('IOS_CANONICAL_SOURCE_STATE', 'build and upload wrappers must require a clean canonical main source state');
  }
  if (!buildScript.includes('preview|production)')) {
    fail(
      'IOS_SIGNED_PROFILE_AUTHORIZATION',
      'preview and production device builds must share the explicit signed-build gate'
    );
  }
  if (!submitScript.includes('--id "$BUILD_ID"') ||
      !submitScript.includes('--non-interactive') ||
      !submitScript.includes('build:view "$BUILD_ID" --json') ||
      !submitScript.includes('IOS_ASC_APP_ID') ||
      !submitScript.includes('ios-submit-runtime.') ||
      !submitScript.includes('ios-eas-artifact-download.js') ||
      !submitScript.includes('ios-artifact-audit.js') ||
      submitScript.includes('--latest') ||
      /EXPO_ASC_(?:API_KEY_PATH|KEY_ID|ISSUER_ID)/.test(submitScript)) {
    fail(
      'IOS_SUBMIT_CREDENTIAL_ROUTE',
      'upload must target and audit an exact artifact, then inject the protected ASC app id only into an ignored runtime config'
    );
  }

  if (pods.newArchEnabled !== 'true') fail('IOS_NEW_ARCH_PODS', String(pods.newArchEnabled));
  const projectPairs = [
    ['IOS_BUNDLE_ID_XCODE', /PRODUCT_BUNDLE_IDENTIFIER = by\.metravel\.app;/g, /PRODUCT_BUNDLE_IDENTIFIER = /g, 2],
    ['IOS_BUILD_NUMBER_XCODE', new RegExp(`CURRENT_PROJECT_VERSION = ${escapeXcodeValue(EXPECTED.buildNumber)};`, 'g'), /CURRENT_PROJECT_VERSION = /g, 2],
    ['IOS_VERSION_XCODE', new RegExp(`MARKETING_VERSION = ${escapeXcodeValue(EXPECTED.version)};`, 'g'), /MARKETING_VERSION = /g, 2],
    ['IOS_DEVICE_FAMILY_XCODE', /TARGETED_DEVICE_FAMILY = "1,2";/g, /TARGETED_DEVICE_FAMILY = /g, 2],
    ['IOS_DEPLOYMENT_TARGET_XCODE', /IPHONEOS_DEPLOYMENT_TARGET = 16\.4;/g, /IPHONEOS_DEPLOYMENT_TARGET = /g, 4],
    ['IOS_PRODUCT_NAME_XCODE', /PRODUCT_NAME = metravel;/g, /PRODUCT_NAME = /g, 2],
  ];
  for (const [code, expectedPattern, assignmentPattern, expectedCount] of projectPairs) {
    if (count(project, expectedPattern) !== expectedCount ||
        count(project, assignmentPattern) !== expectedCount) {
      fail(code, 'all committed Xcode settings must agree exactly');
    }
  }
  if (!scheme.includes('BlueprintName = "metravel"') || !scheme.includes('BuildableName = "metravel.app"')) {
    fail('IOS_XCODE_SCHEME', 'shared metravel scheme must target metravel.app');
  }
  const legacyAppDelegatePaths = [
    'ios/metravel/AppDelegate.h',
    'ios/metravel/AppDelegate.mm',
    'ios/metravel/main.m',
    'ios/metravel/noop-file.swift',
  ];
  // Expo SDK 58 (#2727): the iOS 27 SDK requires the scene-based life cycle. The
  // window and the React Native start belong to SceneDelegate (ExpoAppSceneDelegate);
  // an AppDelegate that still calls startReactNative itself is the SDK 57 template
  // and leaves a black screen under a scene manifest.
  const sceneDelegatePath = path.join(root, 'ios/metravel/SceneDelegate.swift');
  const sceneDelegate = fs.existsSync(sceneDelegatePath) ? fs.readFileSync(sceneDelegatePath, 'utf8') : '';
  if (count(project, /\/\* AppDelegate\.swift in Sources \*\//g) !== 2 ||
      count(project, /path = metravel\/AppDelegate\.swift;/g) !== 1 ||
      count(project, /\/\* SceneDelegate\.swift in Sources \*\//g) !== 2 ||
      count(project, /path = metravel\/SceneDelegate\.swift;/g) !== 1 ||
      /AppDelegate\.(?:h|mm)|main\.m|noop-file\.swift/.test(project) ||
      legacyAppDelegatePaths.some(relativePath => fs.existsSync(path.join(root, relativePath))) ||
      !/@main\s+class AppDelegate:\s*ExpoAppDelegate,\s*ExpoReactNativeFactoryProvider/.test(appDelegate) ||
      !appDelegate.includes('ExpoReactNativeFactory(delegate: delegate)') ||
      /startReactNative\(/.test(appDelegate) ||
      !appDelegate.includes('Bundle.main.url(forResource: "main", withExtension: "jsbundle")') ||
      /EXAppDelegateWrapper|#import\s+<RCTAppDelegate\.h>/.test(appDelegate) ||
      !/@objc\(SceneDelegate\)\s+class SceneDelegate:\s*ExpoAppSceneDelegate/.test(sceneDelegate) ||
      !info.includes('<key>UIApplicationSceneManifest</key>') ||
      !/<key>UISceneDelegateClassName<\/key>\s*<string>\$\(PRODUCT_MODULE_NAME\)\.SceneDelegate<\/string>/.test(info)) {
    fail(
      'IOS_APP_DELEGATE_TEMPLATE',
      'native entrypoint must use the Expo SDK 58 scene-based Swift AppDelegate + SceneDelegate and embedded release bundle'
    );
  }

  const iosAutolinkingExclude = packageJson.expo?.autolinking?.ios?.exclude;
  const excludedMetaPods = Array.isArray(iosAutolinkingExclude)
    ? iosAutolinkingExclude.filter(name => String(name).includes('fbsdk'))
    : [];
  if (excludedMetaPods.length > 0) {
    fail(
      'IOS_META_SDK_CONFIG',
      `package.json expo.autolinking.ios.exclude must not drop ${excludedMetaPods.join(', ')} — Limited Login needs the linked SDK`
    );
  }
  const unlinkedMetaPods = META_SDK_REQUIRED_PODS.filter(name => !podfileLock.includes(name));
  if (unlinkedMetaPods.length > 0) {
    fail(
      'IOS_META_SDK_CONFIG',
      `ios/Podfile.lock must link the Meta SDK for Limited Login — missing ${unlinkedMetaPods.join(', ')}`
    );
  }
  if (!/FBSDKLoginKit\.framework/.test(project)) {
    fail('IOS_META_SDK_CONFIG', 'the Xcode project must embed the Meta SDK frameworks');
  }
  const facebookAppId = String(infoConfig.FacebookAppID || '').trim();
  const missingFacebookKeys = ['FacebookAppID', 'FacebookClientToken', 'FacebookDisplayName']
    .filter(key => String(infoConfig[key] || '').trim().length === 0);
  if (missingFacebookKeys.length > 0) {
    fail(
      'IOS_META_SDK_CONFIG',
      `Info.plist must configure the Meta app for Limited Login — missing ${missingFacebookKeys.join(', ')}`
    );
  }
  // Без схемы fb<AppID> система не вернёт управление приложению из диалога
  // Facebook, и вход зависает на внешнем экране.
  const declaredUrlSchemes = (Array.isArray(infoConfig.CFBundleURLTypes) ? infoConfig.CFBundleURLTypes : [])
    .flatMap(entry => (Array.isArray(entry?.CFBundleURLSchemes) ? entry.CFBundleURLSchemes : []))
    .map(String);
  if (!facebookAppId || !declaredUrlSchemes.includes(`fb${facebookAppId}`)) {
    fail('IOS_META_SDK_CONFIG', 'Info.plist must declare the fb<AppID> callback URL scheme');
  }
  const queriedSchemes = (Array.isArray(infoConfig.LSApplicationQueriesSchemes)
    ? infoConfig.LSApplicationQueriesSchemes
    : []).map(String);
  const missingQuerySchemes = META_SDK_QUERY_SCHEMES.filter(scheme => !queriedSchemes.includes(scheme));
  if (missingQuerySchemes.length > 0) {
    fail(
      'IOS_META_SDK_CONFIG',
      `Info.plist LSApplicationQueriesSchemes must list ${missingQuerySchemes.join(', ')}`
    );
  }
  // Ровно `false`: отсутствующий ключ для SDK означает «включено», поэтому
  // проверка не терпит undefined.
  const trackingFlagsOn = META_SDK_NO_TRACKING_FLAGS.filter(key => infoConfig[key] !== false);
  if (trackingFlagsOn.length > 0) {
    fail(
      'IOS_META_SDK_CONFIG',
      `Info.plist must disable Meta tracking and auto-init — ${trackingFlagsOn.join(', ')} is not false`
    );
  }
  if (fs.existsSync(path.join(root, 'components/auth/FacebookSignInButton.ios.tsx'))) {
    fail(
      'IOS_META_SDK_CONFIG',
      'components/auth/FacebookSignInButton.ios.tsx must not shadow the Limited Login button'
    );
  }
  // Режим входа — единственное, что отделяет Limited Login от классического с
  // ATT, поэтому он проверяется в исходнике, а не в договорённости.
  if (!/Platform\.OS === 'ios'/.test(facebookNativeButton) ||
      !/logInWithPermissions\(\s*permissions,\s*'limited'/.test(facebookNativeButton)) {
    fail(
      'IOS_META_SDK_CONFIG',
      "components/auth/FacebookSignInButton.native.tsx must call logInWithPermissions with 'limited' on iOS"
    );
  }
  if (/'enabled'/.test(facebookNativeButton)) {
    fail(
      'IOS_META_SDK_CONFIG',
      'components/auth/FacebookSignInButton.native.tsx must not request the tracking-enabled login mode'
    );
  }
  validateMetaSdkLaunchInit(root, packageJson, facebookNativeButton, fail);

  const plistPairs = [
    ['IOS_DEVELOPMENT_LANGUAGE_PLIST', /<key>CFBundleDevelopmentRegion<\/key>\s*<string>ru<\/string>/],
    ['IOS_DISPLAY_NAME_PLIST', /<key>CFBundleDisplayName<\/key>\s*<string>MeTravel<\/string>/],
    ['IOS_VERSION_PLIST', /<key>CFBundleShortVersionString<\/key>\s*<string>\$\(MARKETING_VERSION\)<\/string>/],
    ['IOS_BUILD_NUMBER_PLIST', /<key>CFBundleVersion<\/key>\s*<string>\$\(CURRENT_PROJECT_VERSION\)<\/string>/],
    ['IOS_SCHEME_PLIST', /<string>metravel<\/string>/],
    ['IOS_NEW_ARCH_PLIST', /<key>RCTNewArchEnabled<\/key>\s*<true\/>/],
    ['IOS_ENCRYPTION_PLIST', /<key>ITSAppUsesNonExemptEncryption<\/key>\s*<false\/>/],
  ];
  for (const [code, pattern] of plistPairs) if (!pattern.test(info)) fail(code, 'required plist value missing');
  const manuallyDeclaredMinimumOsKeys = ['LSMinimumSystemVersion', 'MinimumOSVersion']
    .filter(key => Object.prototype.hasOwnProperty.call(infoConfig, key));
  if (manuallyDeclaredMinimumOsKeys.length > 0) {
    fail(
      'IOS_MANUAL_MINIMUM_OS_PLIST',
      `Xcode must derive MinimumOSVersion from the deployment target: ${manuallyDeclaredMinimumOsKeys.join(', ')}`
    );
  }
  if (infoConfig.UIRequiresFullScreen !== false ||
      !jsonEqual(infoConfig['UISupportedInterfaceOrientations~ipad'], IOS_IPAD_ORIENTATIONS)) {
    fail(
      'IOS_IPAD_PLIST',
      'iPad must allow resizable windows and support portrait and landscape orientations'
    );
  }
  if (!expoPlist.includes(`<string>${EXPECTED.expoRuntimeVersion}</string>`)) {
    fail('IOS_EXPO_RUNTIME_VERSION', EXPECTED.expoRuntimeVersion);
  }
  if (!/<key>EXUpdatesEnabled<\/key>\s*<false\/>/.test(expoPlist)) {
    fail('IOS_RELEASE_BUNDLE_MODE', 'release must launch the embedded bundle without a development server');
  }

  const nativeUsageKeys = Object.keys(infoConfig).filter(key => /^NS.+UsageDescription$/.test(key));
  if (!jsonEqual(nativeUsageKeys.sort(), Object.keys(IOS_PURPOSE_STRINGS).sort()) ||
      Object.entries(IOS_PURPOSE_STRINGS).some(([key, value]) => infoConfig[key] !== value)) {
    fail('IOS_PURPOSE_STRINGS_NATIVE', 'native Info.plist must contain only the audited launch permission copy');
  }
  if (Object.prototype.hasOwnProperty.call(infoConfig, 'UIBackgroundModes')) {
    fail('IOS_BACKGROUND_MODES_NATIVE', JSON.stringify(infoConfig.UIBackgroundModes));
  }

  const entitlementKeys = Object.keys(entitlementsConfig).sort();
  if (!jsonEqual(entitlementKeys, ['aps-environment', 'com.apple.developer.applesignin', 'com.apple.developer.associated-domains']) ||
      entitlementsConfig['aps-environment'] !== EXPECTED.apnsEnvironment ||
      !jsonEqual(entitlementsConfig['com.apple.developer.associated-domains'], EXPECTED.associatedDomains) ||
      !jsonEqual(entitlementsConfig['com.apple.developer.applesignin'], ['Default'])) {
    fail(
      'IOS_ENTITLEMENT_SCOPE',
      'source entitlements must enable production APNs plus the audited Associated Domain and Sign in with Apple capabilities'
    );
  }

  const purposeLocales = Object.keys(LOCALIZED_PURPOSE_STRINGS);
  try {
    const parsedProject = xcode.project(
      path.join(root, 'ios/metravel.xcodeproj/project.pbxproj')
    );
    parsedProject.parseSync();
    const objects = parsedProject.hash.project.objects;
    const entries = section => Object.entries(objects[section] || {})
      .filter(([id]) => !id.endsWith('_comment'));
    const projects = entries('PBXProject');
    const projectConfig = projects.length === 1 ? projects[0][1] : null;
    const knownRegions = Array.isArray(projectConfig?.knownRegions)
      ? projectConfig.knownRegions
      : [];
    const variantGroups = entries('PBXVariantGroup').filter(
      ([id, group]) => group.name === 'InfoPlist.strings' ||
        objects.PBXVariantGroup?.[`${id}_comment`] === 'InfoPlist.strings'
    );
    const [variantGroupId, variantGroup] = variantGroups.length === 1
      ? variantGroups[0]
      : [];
    const children = Array.isArray(variantGroup?.children) ? variantGroup.children : [];
    const childIds = children.map(child => child.value);
    const fileReferences = objects.PBXFileReference || {};
    const localesValid = childIds.length === purposeLocales.length &&
      new Set(childIds).size === purposeLocales.length &&
      purposeLocales.every(locale => {
        const matchingChildren = children.filter(child => {
          const reference = fileReferences[child.value];
          return child.comment === locale &&
            reference?.name === locale &&
            reference?.path === `metravel/${locale}.lproj/InfoPlist.strings` &&
            reference?.lastKnownFileType === 'text.plist.strings';
        });
        return matchingChildren.length === 1;
      });
    const buildFiles = entries('PBXBuildFile').filter(
      ([, buildFile]) => buildFile.fileRef === variantGroupId
    );
    const variantBuildFileId = buildFiles.length === 1 ? buildFiles[0][0] : null;
    const resourceReferences = entries('PBXResourcesBuildPhase').flatMap(
      ([, phase]) => Array.isArray(phase.files) ? phase.files.map(file => file.value) : []
    );
    const groupReferences = entries('PBXGroup').flatMap(
      ([, group]) => Array.isArray(group.children) ? group.children.map(child => child.value) : []
    );
    const localizationValid = projectConfig?.developmentRegion === 'ru' &&
      purposeLocales.every(locale => knownRegions.includes(locale)) &&
      variantGroups.length === 1 &&
      localesValid &&
      buildFiles.length === 1 &&
      resourceReferences.filter(id => id === variantBuildFileId).length === 1 &&
      groupReferences.filter(id => id === variantGroupId).length === 1;
    if (!localizationValid) {
      fail(
        'IOS_PURPOSE_STRINGS_XCODE',
        'RU fallback and the five-locale InfoPlist.strings variant group must be linked once in Resources'
      );
    }
  } catch (error) {
    fail('IOS_XCODE_PROJECT_PARSE', error.message);
  }

  // `pod install` пере-сериализует канонический Xcode-проект целиком, поэтому
  // отставший tracked `ios/Podfile.lock` виден только в момент сборки — на EAS
  // поды доустанавливаются по autolinking, а локальная фаза
  // `[CP] Check Pods Manifest.lock` падает. Гейт ловит расхождение раньше (#1504).
  // Только закавыченные пути из EXTERNAL SOURCES: свободный поиск по строке
  // ловит ещё и хвосты вида «expo`)» из секции DEPENDENCIES.
  const lockedNodeModules = new Set(
    Array.from(
      podfileLock.matchAll(/:(?:path|podspec): "\.\.\/node_modules\/([^"]+)"/g),
      match => {
        const segments = match[1].split('/');
        return segments[0].startsWith('@') ? segments.slice(0, 2).join('/') : segments[0];
      }
    )
  );
  const nodeModulesRoot = path.join(root, 'node_modules');
  if (fs.existsSync(nodeModulesRoot)) {
    // Пакеты из IOS_EXCLUDED_NATIVE_MODULES законно отсутствуют в lock:
    // autolinking их для iOS не резолвит, хотя podspec в node_modules есть.
    const unlockedPods = Object.keys(packageJson.dependencies || {}).filter(
      name => !IOS_EXCLUDED_NATIVE_MODULES.includes(name) &&
        !lockedNodeModules.has(name) && hasIosPodspec(path.join(nodeModulesRoot, name))
    );
    const orphanedPods = Array.from(lockedNodeModules).filter(
      name => !fs.existsSync(path.join(nodeModulesRoot, name))
    );
    if (unlockedPods.length > 0 || orphanedPods.length > 0) {
      const detail = [
        unlockedPods.length > 0 && `missing from lock: ${unlockedPods.sort().join(', ')}`,
        orphanedPods.length > 0 && `locked but absent from node_modules: ${orphanedPods.sort().join(', ')}`,
      ].filter(Boolean).join('; ');
      fail('IOS_PODFILE_LOCK_STALE', `ios/Podfile.lock is out of sync with node_modules — ${detail}`);
    }

    // React Native 0.86.0 serializes the absolute checkout path to hermesc into
    // the generated local podspec. CocoaPods hashes that JSON into Podfile.lock,
    // so identical installs in two worktrees otherwise produce different
    // hermes-engine checksums (#1504). Keep the upstream relative-path backport
    // applied until the pinned React Native release includes it.
    const hermesPodspecPath = path.join(
      nodeModulesRoot,
      'react-native/sdks/hermes-engine/hermes-engine.podspec'
    );
    if (fs.existsSync(hermesPodspecPath)) {
      const hermesPodspec = fs.readFileSync(hermesPodspecPath, 'utf8');
      const portableHermesPath = hermesPodspec.includes('require "pathname"') &&
        hermesPodspec.includes('Pathname.new(hermesc_path).relative_path_from(pods_root)') &&
        hermesPodspec.includes(`'HERMES_CLI_PATH' => "$(PODS_ROOT)/#{relative_hermesc}"`);
      if (!portableHermesPath) {
        fail(
          'IOS_PODFILE_LOCK_STALE',
          'hermes-engine podspec must keep HERMES_CLI_PATH relative to PODS_ROOT'
        );
      }
    }
  }

  const localHermesPodspecPath = path.join(
    root,
    'ios/Pods/Local Podspecs/hermes-engine.podspec.json'
  );
  if (fs.existsSync(localHermesPodspecPath)) {
    const localHermesPodspec = fs.readFileSync(localHermesPodspecPath, 'utf8');
    let localHermesConfig;
    try {
      localHermesConfig = JSON.parse(localHermesPodspec).user_target_xcconfig || {};
    } catch (error) {
      fail('IOS_PODFILE_LOCK_STALE', `generated hermes-engine podspec is invalid JSON — ${error.message}`);
    }
    const hermesCliPath = localHermesConfig?.HERMES_CLI_PATH;
    if (hermesCliPath !== PORTABLE_HERMES_CLI_PATH) {
      fail(
        'IOS_PODFILE_LOCK_STALE',
        'generated hermes-engine podspec stores a checkout-specific HERMES_CLI_PATH'
      );
    }

    const lockedHermesChecksum = podfileLock.match(/^ {2}hermes-engine: ([a-f0-9]{40})$/m)?.[1];
    const localHermesChecksum = crypto
      .createHash('sha1')
      .update(localHermesPodspec)
      .digest('hex');
    if (!lockedHermesChecksum || lockedHermesChecksum !== localHermesChecksum) {
      fail(
        'IOS_PODFILE_LOCK_STALE',
        `hermes-engine lock checksum differs from the generated local podspec (${lockedHermesChecksum || 'missing'} != ${localHermesChecksum})`
      );
    }
  }
  if (!jsonEqual(infoConfig.UIApplicationShortcutItems, EXPECTED_HOME_SHORTCUTS)) {
    fail('IOS_HOME_SHORTCUTS', 'home-screen shortcuts must match the three audited app routes');
  }
  for (const [locale, expectedPurposeStrings] of Object.entries(LOCALIZED_PURPOSE_STRINGS)) {
    const expectedStrings = { ...expectedPurposeStrings, ...LOCALIZED_SHORTCUT_STRINGS[locale] };
    const parsedStrings = parseInfoPlistStrings(localizedPurposeSources[locale]);
    if (!parsedStrings ||
        !jsonEqual(Object.keys(parsedStrings).sort(), Object.keys(expectedStrings).sort()) ||
        Object.entries(expectedStrings).some(([key, value]) => parsedStrings[key] !== value)) {
      fail('IOS_PURPOSE_STRINGS_LOCALE', `${locale}: permission copy is incomplete or stale`);
    }
  }

  const collectedData = Array.isArray(privacyConfig.NSPrivacyCollectedDataTypes)
    ? privacyConfig.NSPrivacyCollectedDataTypes
    : [];
  const collectedDataByType = Object.fromEntries(
    collectedData.map(entry => [entry.NSPrivacyCollectedDataType, entry])
  );
  const privacyDataValid = collectedData.length === Object.keys(IOS_PRIVACY_DATA).length &&
    Object.entries(IOS_PRIVACY_DATA).every(([type, linked]) => {
      const entry = collectedDataByType[type];
      return entry &&
        entry.NSPrivacyCollectedDataTypeLinked === linked &&
        entry.NSPrivacyCollectedDataTypeTracking === false &&
        jsonEqual(
          entry.NSPrivacyCollectedDataTypePurposes,
          IOS_PRIVACY_DATA_PURPOSES[type] || ['NSPrivacyCollectedDataTypePurposeAppFunctionality']
        );
    });
  if (!privacyDataValid || privacyConfig.NSPrivacyTracking !== false ||
      !jsonEqual(privacyConfig.NSPrivacyTrackingDomains, [])) {
    fail('IOS_PRIVACY_DATA', 'app-owned collection must match the audited no-tracking launch contract');
  }
  // prebuild копирует манифест из plugins/ios (withIosNativeProject.copyAppResources):
  // правка только одной копии потерялась бы при следующем prebuild или ушла бы в сборку непроверенной.
  if (privacySource !== privacy) {
    fail('IOS_PRIVACY_SOURCE_DRIFT', 'ios/metravel/PrivacyInfo.xcprivacy must be a byte copy of plugins/ios/PrivacyInfo.xcprivacy');
  }
  const accessedApis = Array.isArray(privacyConfig.NSPrivacyAccessedAPITypes)
    ? privacyConfig.NSPrivacyAccessedAPITypes
    : [];
  const accessedApisByType = Object.fromEntries(
    accessedApis.map(entry => [entry.NSPrivacyAccessedAPIType, entry.NSPrivacyAccessedAPITypeReasons])
  );
  // CocoaPods privacy aggregation (SDK 58 / RN 0.88) rewrites the reason arrays in
  // its own order; the audited inventory is a set, so compare sorted codes.
  const sortedReasons = reasons => (Array.isArray(reasons) ? [...reasons].sort() : reasons);
  if (accessedApis.length !== Object.keys(IOS_REQUIRED_REASON_APIS).length ||
      Object.entries(IOS_REQUIRED_REASON_APIS).some(
        ([type, reasons]) => !jsonEqual(sortedReasons(accessedApisByType[type]), sortedReasons(reasons))
      )) {
    fail('IOS_PRIVACY_REQUIRED_REASONS', 'required-reason API declarations must match the audited native inventory');
  }
  const privacyBundles = [
    'ExpoApplication_privacy.bundle',
    'ExpoConstants_privacy.bundle',
    'ExpoFileSystem_privacy.bundle',
    'ExpoLocalization_privacy.bundle',
    'ExpoMediaLibrary_privacy.bundle',
    'ExpoNotifications_privacy.bundle',
    'ExpoSystemUI_privacy.bundle',
    'RNCAsyncStorage_resources.bundle',
    // React-Core_privacy.bundle is gone since RN 0.88: React-Core ships prebuilt
    // (RCT_USE_PREBUILT_RNCORE) and carries its privacy manifest inside the xcframework.
    'React-cxxreact_privacy.bundle',
    'React-timing_privacy.bundle',
  ];
  if (privacyBundles.some(bundle => count(project, new RegExp(bundle.replace('.', '\\.'), 'g')) !== 2) ||
      count(project, /PrivacyInfo\.xcprivacy in Resources/g) !== 2) {
    fail('IOS_PRIVACY_RESOURCES', 'app and active SDK privacy resources must be bundled by Xcode');
  }
  // Scan both map entrypoints and the native PNG writer as complete modules.
  // Function-neighbour regexes silently stopped scanning after export refactoring.
  // PNG export must remain a cache-file/share-only path, not photo-library access.
  const questPngExports = [questFullMap, questFullMapNative, questNativeMapPng];
  if (questPngExports.some(source => /expo-media-library|requestPermissionsAsync/.test(source))) {
    fail('IOS_PHOTO_LIBRARY_ADD_SCOPE', 'unavailable quest PNG export must not request photo-library access');
  }

  const iconEntry = appIconContents.images?.find(item => item.filename && item.size === '1024x1024');
  if (!iconEntry) fail('IOS_APP_ICON_CATALOG', '1024x1024 icon entry missing');
  else {
    const iconPath = path.join(root, 'ios/metravel/Images.xcassets/AppIcon.appiconset', iconEntry.filename);
    const expoIconPath = typeof app.icon === 'string' && app.icon.length > 0
      ? path.join(root, app.icon)
      : null;
    const iconBuffer = fs.existsSync(iconPath) ? fs.readFileSync(iconPath) : null;
    const expoIconBuffer = expoIconPath && fs.existsSync(expoIconPath)
      ? fs.readFileSync(expoIconPath)
      : null;
    const dimensions = iconBuffer ? pngHeader(iconBuffer) : null;
    if (dimensions?.width !== 1024 || dimensions?.height !== 1024 ||
        [4, 6].includes(dimensions?.colorType)) {
      fail('IOS_APP_ICON_ASSET', 'App Store icon must be an opaque 1024x1024 PNG');
    }
    const iconHash = iconBuffer
      ? crypto.createHash('sha256').update(iconBuffer).digest('hex')
      : null;
    const expoIconHash = expoIconBuffer
      ? crypto.createHash('sha256').update(expoIconBuffer).digest('hex')
      : null;
    if (iconHash !== EXPECTED.appIconSha256 || expoIconHash !== EXPECTED.appIconSha256) {
      fail(
        'IOS_APP_ICON_BRAND',
        'Expo and native AppIcon assets must both use the audited MeTravel bird artwork'
      );
    }
  }
  const splashProblems = splashCatalogProblems(root, app, splashContents);
  if (splashProblems.length > 0) {
    fail(
      'IOS_SPLASH_ASSETS',
      `splash catalog must hold every scale of each image app.json declares: ${splashProblems.join('; ')}`
    );
  }

  const scanned = [JSON.stringify(app), JSON.stringify(eas), project, info, expoPlist, entitlements];
  const forbidden = [
    ['IOS_PLACEHOLDER_BUNDLE_ID', /com\.yourcompany/i],
    ['IOS_PLACEHOLDER_STORE_ID', /METRAVEL_[A-Z0-9_]*_ID/],
    ['IOS_DEV_ORIGIN', /https?:\/\/(?:localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+)/i],
    ['IOS_TRACKED_SECRET', /(?:BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY|-----BEGIN PRIVATE KEY-----)/],
  ];
  for (const [code, pattern] of forbidden) {
    if (scanned.some(source => pattern.test(source))) fail(code, 'forbidden release value found');
  }

  if (options.checkLiveAasa) {
    errors.push(...checkLiveProductionAasa(options));
  }

  return errors;
}

module.exports = {
  AASA_ROUTE_POLICY_CASES,
  EXPECTED,
  IOS_EXCLUDED_NATIVE_MODULES,
  IOS_IPAD_ORIENTATIONS,
  META_SDK_FRAMEWORK_PREFIX_PATTERN,
  META_SDK_NO_TRACKING_FLAGS,
  IOS_PURPOSE_STRINGS,
  LOCALIZED_PURPOSE_STRINGS,
  PRODUCTION_AASA_APPLE_CDN,
  PRODUCTION_AASA_ORIGIN,
  checkLiveProductionAasa,
  runAppleAasaRouteMatcher,
  validateAppleAppSiteAssociationDocument,
  validateAppleAppSiteAssociationRoutePolicy,
  validateIosRelease,
};
