## Why
The #4456 edge cache namespace now separates ordinary and square quest covers, but browser immutable URLs previously cached incorrect geometry. Existing edge acceptance does not clear a browser's prior cache identity.

## What Changes
- Add one deterministic browser-only delivery revision to canonical first-party quest-cover `src`, responsive candidates and genuine cover placeholders after existing media URL selection/optimization.
- Preserve path, width, surface, format, quality and existing parameters; no broad purge, storage/manifest mutation or native/OG/PDF URL changes.

## Capabilities
### New Capabilities
- `quest-cover-browser-cache-revision`: browser-only quest cover cache identity following independently accepted edge isolation.

## Impact
ImageCardMedia web delivery and pure URL helper; same server render/hydration result, unchanged native source. Edge cache key ignores the delivery revision; no new backend derivative or format.
