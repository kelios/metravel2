## Why

The native 1.0.6 version bump changed the delivered web entry by one uncompressed byte and increased the Brotli entry by 282 bytes. The browser started with an inlined Expo configuration, tying the exact web size checks to native store releases.

## What Changes

- Ship only the Expo configuration needed by the web runtime.
- Keep the web version row on About, Contact and Settings with a web release version independent of mobile builds.
- Detect reintroduced native manifest metadata in the exported JavaScript and tighten the exact entry and home Brotli caps to the canonical measurements.

## Capabilities

### Modified Capabilities

- `web-startup-payload-budget` gains a web artifact invariant for native releases.

## Impact

- Platform impact is desktop and mobile web with shared version formatting. Android and iOS retain their existing native build metadata and its consumers.
- Localization impact is none because the version row retains its existing format and translations.
- Web rendering, routing, API, SEO metadata, accessibility and analytics retain their existing contracts. The change limits the Expo configuration exposed to browsers and removes the native version input from initial client bytes.
- The canonical production SSR build environment is required for byte measurements. Browser verification uses real web routes and the existing Settings test account.
- Out of scope are native release values, App Store and Google Play operations, startup chunk topology, and higher size ceilings.
- There are no unresolved scope decisions.
