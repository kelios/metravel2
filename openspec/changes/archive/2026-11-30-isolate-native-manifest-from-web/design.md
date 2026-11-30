## Context

Expo's `ExponentConstants.web.js` reads `process.env.APP_MANIFEST`. The Metro Nocturnal and Babel paths both turn that reference into a serialized manifest. The raw browser artifact in the retained iOS release probe contains the owner and mobile release version in that getter. The computed public-config path in the current Expo worker strips several native keys, including iOS and Android objects. Its explicit `APP_MANIFEST` override bypasses that upstream filtering.

| Consumer | Web runtime use | Manifest fields |
| --- | --- | --- |
| `utils/index.ts`, About, Contact, Settings | The existing formatter renders the version row | Web release version. The mobile version formatter still reads `expoConfig`, legacy manifest, native version and build values, and platform package IDs. |
| `utils/appTelemetry.ts` | Native telemetry events and crash reporting are gated to native | `expoConfig.version`, Android `versionCode`, iOS `buildNumber` |
| `services/notifications.ts` | Push API returns before metadata lookup on web | `easConfig.projectId`, `expoConfig.extra.eas.projectId` |
| Expo Router startup store, feature flags, sitemap, origin and RSC middleware | Router uses the config during client startup and server rendering | `sdkVersion`, `extra.router` routing options, origins, redirects and rewrites |
| Expo Linking and Expo Asset | Web URL creation uses the current origin. Expo Linking exports scheme helpers and the asset runtime retains its runtime URL getters. | Top-level scheme. Asset lookup reads runtime `experienceUrl` and the Expo Updates manifest getter. |
| Expo Notifications web transport | Web push is outside the product path in `services/notifications.ts` | The dependency can read optional web VAPID/service worker settings. The project defines neither. |
| `app.config.js`, `scripts/lib/metroCacheInputs.js`, `scripts/lib/productionBundleEvidence.js` | Build-time reads outside browser modules | Canonical Expo config evaluation and source/cache provenance |

## Goals / Non-Goals

Preserve Expo runtime module identity, imports and routing behavior while cutting native metadata at the web transform boundary. Keep the version formatter and the existing HTML web build stamp on the routes that display them. Scope follows the proposal.

## Decisions

1. `metro.config.js` wraps the Expo transform worker. For the web `ExponentConstants` module it replaces the manifest expression with JSON projected from the existing public config or its explicit override. The wrapper delegates source transformation with the original module path and dependencies. It leaves native targets and embedded native DOM targets on the existing worker path. Source resolution aliases would change the protected module graph and require replicating Expo's runtime getters.
2. The web projection keeps the SDK version, public URL scheme and the Expo Router configuration. Its outer allowlist prevents native version, iOS, Android, owner and EAS fields from entering the browser module. Expo's app config can continue to serve native builds, config plugins and export planning. The Metro cache and production build fingerprint record the worker source. The existing config fingerprint still records both inputs to configuration selection.
3. `getAppVersionInfo` passes the independent web release value `1.0.6` to the existing formatter. Future web version changes belong to that value. This preserves synchronous SSR and hydration and avoids a new chunk or network request for the row.
4. The existing bundle budget guard inspects the emitted serialized manifest getter for forbidden keys. This scopes the check to manifest data while allowing ordinary application properties with the same names. Pair the artifact check with transformer, cache and version tests.

## Risks / Trade-offs

- Expo upgrades can change the manifest consumer or source expression. An ambiguous expression in the targeted worker input fails the build. The artifact guard detects a reintroduced native manifest and paired tests cover the delivered bytes.
- Router fields are needed on both rendering paths. Preserve the existing router configuration and validate navigation, initial HTML and browser hydration on mobile web and desktop.
- The plan changes no API, auth, localization or metadata generation, accessibility semantics, native privacy settings, analytics schema, or asset geometry. Filtering reduces manifest exposure and adds no web request.

## Migration Plan

Deploy through the existing production SSR pipeline. Calibrate from eligible retained client artifacts and verify the comparison with only the native version altered. Revert the worker, version source, guard and corresponding byte caps together if rollback is needed.
