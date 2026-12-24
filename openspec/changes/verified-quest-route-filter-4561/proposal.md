## Why

#4561: the public quest catalog shows duration, but not verified route distance or obstacles. Distance to the place is not length of the route, and lack of an obstacle record is not proof of accessibility.

## What Changes

Add a local, explicit verified-route opt-in and independent maximum distance, no stairs, no steep slope and step-free filters. Show only current verified facts on matching cards; unknown is not a match. Keep the existing catalog/search, personal states, sorting, URL behavior and SEO unchanged outside the opted-in view. No geolocation request or new analytics event; no inference from coordinates or editorial copy.

## Capabilities

### Modified Capabilities

- `quest-catalog-sidebar` — verified physical filters and consistent list/map results.

## Impact

Platform impact: desktop/mobile web and shared Android/iOS catalog UI. Localization impact: RU, BE, UK, PL, EN labels, unknown/error states and factual formatting. Dependency #5317 read-only opt-in catalog projection; production positive examples are still absent. Explicit guest projection only, no-store, bounded request on activation, no persistent cache, no new startup request. The no-proof state is safely unavailable during errors/offline; fixture tests prove behavior only. Actual mobile/desktop acceptance must use independently verified urban walk and long cycling route records. No real data writes or change to backend/permissions/SEO.
