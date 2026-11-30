const path = require('path')
const { resolveWebOutput } = require('./scripts/lib/webOutput')

const {
  assertGoogleServicesConfig,
  resolveGoogleServicesFile,
} = require('./scripts/android-firebase-config')

const FACEBOOK_PLUGIN = 'react-native-fbsdk-next'

const cleanEnv = (value) => String(value || '').trim()

function withFacebookIosPrivacy(config) {
  const { withInfoPlist } = require('@expo/config-plugins')
  return withInfoPlist(config, (mod) => {
    // The SDK starts only when the user presses the sign-in button (#3543).
    // FBSDK 18 ignores FacebookAutoInitEnabled; the launch-time start is cut
    // in patches/react-native-fbsdk-next+*.patch. The SKAdNetwork reporter is
    // on by default and fetches ios_skadnetwork_conversion_config from Graph
    // API as soon as the SDK is up, so it is switched off explicitly.
    mod.modResults.FacebookAutoInitEnabled = false
    mod.modResults.FacebookAutoLogAppEventsEnabled = false
    mod.modResults.FacebookAdvertiserIDCollectionEnabled = false
    mod.modResults.FacebookSKAdNetworkReportEnabled = false
    return mod
  })
}

// `android.googleServicesFile` is the only switch that makes prebuild copy
// google-services.json and apply the Gradle plugin; without it Firebase never
// initialises and Android cannot obtain an Expo push token (#1818). The config
// is a gitignored secret, so it is wired in only when actually present — web
// and `expo start` must keep working on a machine that does not hold it.
//
// A relative path is deliberate: expo-constants serialises the public app
// config into the APK assets, and an absolute path would ship the build
// machine's home directory. Nothing here throws — an unusable config only skips
// the wiring, and scripts/android-gradle-build.js refuses the Android build
// with the precise reason. An `expo start`/web run must not die over it.
const androidGoogleServices = () => {
  let configPath = null
  try {
    configPath = resolveGoogleServicesFile()
    if (!configPath) return {}
    assertGoogleServicesConfig(configPath)
  } catch (error) {
    process.stderr.write(`[app.config] ${error.message}\n`)
    return {}
  }
  // prebuild resolves this against the project root, so a relative path is
  // enough and keeps the build machine's home directory out of the artifact.
  return { googleServicesFile: path.relative(__dirname, configPath) }
}

module.exports = ({ config }) => {
  const webOutput = resolveWebOutput()
  const appID = cleanEnv(process.env.EXPO_PUBLIC_META_APP_ID)
  const clientToken = cleanEnv(process.env.META_FACEBOOK_CLIENT_TOKEN)
  const facebookEnabled =
    cleanEnv(process.env.EXPO_PUBLIC_FACEBOOK_LOGIN_ENABLED).toLowerCase() ===
    'true'
  const plugins = (config.plugins || []).filter(
    (plugin) =>
      (Array.isArray(plugin) ? plugin[0] : plugin) !== FACEBOOK_PLUGIN,
  )

  if (facebookEnabled && appID && clientToken) {
    // Expo runs plist mods in reverse registration order: register this first
    // so it restores the iOS privacy flags after the shared Facebook plugin.
    plugins.push(withFacebookIosPrivacy)
    plugins.push([
      FACEBOOK_PLUGIN,
      {
        appID,
        clientToken,
        displayName: 'meTravel.by',
        scheme: `fb${appID}`,
        advertiserIDCollectionEnabled: false,
        autoLogAppEventsEnabled: false,
        // Android reads com.facebook.sdk.AutoInitEnabled from the manifest:
        // `true` fully initializes the SDK at process start, before consent
        // and for guests. The sign-in button calls Settings.initializeSDK()
        // (FacebookSdk.fullyInitialize) on press instead (#3543).
        isAutoInitEnabled: false,
        iosUserTrackingPermission: false,
      },
    ])
  }

  return {
    ...config,
    plugins,
    android: { ...config.android, ...androidGoogleServices() },
    ...(process.env.METRAVEL_WEB_OUTPUT ? { web: { ...config.web, output: webOutput } } : {}),
  }
}
