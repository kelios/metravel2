## Why

Android cannot read a 3,069,829-byte quest list through AsyncStorage 2.2.0's SQLite cursor. A 7,677,829-byte list also exceeds the Android database limit and Chromium localStorage quota (#5507).

## What Changes

- Store the public list on Android and web in storage suited for larger snapshots.
- Preserve offline access to older copies and keep the last committed snapshot on failure.
- Keep the existing per-quest packages, server limits and general public cache out of scope.

## Capabilities

### New Capabilities
- `quest-list-cache`: durable public catalogs by content locale across upgrades.

### Modified Capabilities

None.

## Impact

- Platform impact: Android files, desktop and mobile web IndexedDB. iOS retains its existing file-backed AsyncStorage path.
- Localization impact: existing RU/BE/UK/PL/EN priority, no new text.
- The full catalog remains available offline. No HTTP, UI, accessibility, SEO or analytics changes.
- No new dependencies. Preserve privacy filtering and asynchronous writes. Synthetic storage tests complement a real offline launch after upgrade.
