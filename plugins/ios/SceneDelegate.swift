internal import Expo
import React
import UIKit

@objc(SceneDelegate)
class SceneDelegate: ExpoAppSceneDelegate {
  // Only these app-owned types can become routes. Never use userInfo or a
  // supplied URL. The existing Expo Router incoming-link policy/auth gate
  // remains responsible for navigating the actual screen.
  private static func quickActionURL(_ shortcut: UIApplicationShortcutItem) -> URL? {
    switch shortcut.type {
    case "by.metravel.app.search": return URL(string: "metravel:///search")
    case "by.metravel.app.map": return URL(string: "metravel:///map")
    case "by.metravel.app.favorites": return URL(string: "metravel:///favorites")
    default: return nil
    }
  }

  override func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    // Expo SDK 58's base implementation forwards a cold shortcut *after*
    // starting React Native. Such an event can be lost before JS subscribes.
    // For a known shortcut-only launch, use the same factory/window contract
    // but provide the URL at startup, so Linking.getInitialURL() can read it.
    // Ordinary URL/activity launches and unknown shortcuts stay with Expo.
    guard connectionOptions.urlContexts.isEmpty,
      connectionOptions.userActivities.isEmpty,
      let shortcut = connectionOptions.shortcutItem,
      let url = Self.quickActionURL(shortcut),
      let windowScene = scene as? UIWindowScene,
      let provider = UIApplication.shared.delegate as? ExpoReactNativeFactoryProvider,
      let factory = provider.reactNativeFactory else {
      super.scene(scene, willConnectTo: session, options: connectionOptions)
      return
    }

    let window = UIWindow(windowScene: windowScene)
    self.window = window
    provider.window = window
    let urlKey = UIApplication.LaunchOptionsKey(rawValue: "UIApplicationLaunchOptionsURLKey")
    factory.startReactNative(
      withModuleName: provider.reactNativeFactoryModuleName,
      in: window,
      initialProperties: initialProperties,
      launchOptions: [urlKey: url]
    )
  }

  override func windowScene(
    _ windowScene: UIWindowScene,
    performActionFor shortcutItem: UIApplicationShortcutItem,
    completionHandler: @escaping (Bool) -> Void
  ) {
    guard let url = Self.quickActionURL(shortcutItem) else {
      super.windowScene(windowScene, performActionFor: shortcutItem, completionHandler: completionHandler)
      return
    }
    // RCTLinkingManager explicitly ignores app-delegate openURL when a scene
    // manifest is present. Use Expo's scene user-activity forwarding, which
    // delivers one React Native URL event and deduplicates delegate subscribers.
    let activity = NSUserActivity(activityType: NSUserActivityTypeBrowsingWeb)
    activity.webpageURL = url
    self.scene(windowScene, continue: activity)
    completionHandler(true)
  }
}
