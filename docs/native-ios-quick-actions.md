# iOS home-screen quick actions (#4534)

Source: `plugins/withIosNativeProject.js` and app-owned `plugins/ios/SceneDelegate.swift`, copied into the tracked iOS project on clean prebuild. The three static SpringBoard items are Search, Map, and I want to go, with five OS-localized titles; they follow the OS language, not an in-app language override. The fixed types map only to `metravel:///search`, `metravel:///map`, and `metravel:///favorites`. This is the existing incoming-link policy, not a bypass of screen authentication or biometric privacy. No network or actual account mutation is required by the shortcut dispatch.

A recognized shortcut-only cold launch uses SDK 58's factory/window contract with the React Native initial URL launch key (no second link event). Other cold launch options follow Expo's existing scene implementation. Warm shortcut actions use Expo's scene user-activity forwarding path; they do not call the obsolete app-delegate openURL handler. This source is not proof of actual Swift compilation or delivery while a running JS listener is available.

## Required acceptance before marking Done

Use an isolated iOS test installation, not personal data or an App Store release:

- Run the normal `ios:native:parity` and native release checks. Compile the exact source into a test installation.
- Long-press the app icon in SpringBoard, in each of RU/BE/UK/PL/EN OS locales. Confirm three labels/icons and known destinations (record each locale and iPhone/iPad platform).
- For each item, from a terminated app verify one cold-start navigation to its intended screen; then repeat while the app is backgrounded/running. Use unrelated current route as control. Confirm no duplicate route push, no extra auth prompt for guest Search and Map, and normal existing guest gates for saved/favorites.
- Confirm normal app-icon launch, existing custom/universal links, login return, biometric gate (if enabled in isolated fixture), and scene foreground/background continue to work. A shortcut may not reveal private content before auth.
- Simulate an unknown shortcut type in a native test fixture; it must not interpolate arbitrary URLs or navigate a route. Existing Expo forwarding handles it.
- Capture actual device/simulator exact build, observations and lifecycle evidence. Source/config tests alone cannot mark this task Done.
