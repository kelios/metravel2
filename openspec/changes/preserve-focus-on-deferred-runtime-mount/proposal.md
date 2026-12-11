## Why

#3853 reproduces a race when a visitor opens place details before the deferred route-focus effect starts. The disappearing collection link leaves focus on the document body and the late effect claims it before the detail heading appears.

## What Changes

- Preserve focus recovery owned by the active screen after interaction on the same document path.
- Keep existing focus routing on actual path changes and explicit initial root focus.

## Capabilities

### New Capabilities

- `web-route-focus` — coordinates focus ownership between deferred web chrome and the active route.

### Modified Capabilities

## Impact

- Platform impact — desktop web and mobile web.
- Localization impact — existing UI text in all locales.
- URL, API, routing, data and native behavior retain their contracts.
- The controlled real-browser timing sequence and actual DOM focus regression are complementary.
