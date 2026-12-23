## Why

#5428 is a narrow performance step linked to #5293. The 23 Dec watcher measured 24.208 CPU seconds of the unchanged 30-second budget. A synthetic profile identified repeated bundle JSON parsing for sibling titles, repeated sorting of a city's quests and linear receipt lookups.

## What Changes

Reuse a bounded, locale-local copy of short sibling title strings, sort each city group once for detail links, and use the already validated receipt index. Keep full detail reads, mandatory parsing of unused private bundle members, spoiler and cohort checks, publication/SEO proof, output bytes/order and all existing limits unchanged. No production capacity claim from the Mac diagnostic.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `quest-web-builder-output`: bounded reuse of sibling presentation data without altering output or safety.

## Impact

Only the frontend build-time quest projection and focused tests change. No backend API, native runtime, resource limit, stale proof, release policy or incremental publication change.
