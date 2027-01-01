## Context

The public list in api/questListCache.ts is written from api/quests.ts and read from both full and compact catalog flows. Splitting AsyncStorage rows would still consume the Android 6 MiB database and browser quota.

## Goals / Non-Goals

Preserve the version 2 envelope, priority and sanitation across all platforms. Individual offline quests and the read-only server API remain unchanged.

## Decisions

Use platform-specific questListStorage adapters. On Android serialize writes, verify the staged file and rename over the previous file in the same private directory. Keep files outside offline package inventory. On web both consumers use packageRecords.web for versioned IndexedDB reads and writes with disjoint keys. Wait for transaction completion before retiring older copies. Only packageStore.web needs byte counts and conditional deletion. Static imports keep the catalog available without fetching another script after losing connectivity. On iOS keep AsyncStorage, which already uses separate files for large values.

## Risks / Trade-offs

Quota or I/O failure must preserve the previous copy. Tests cover large entries, overlapping writes, migration and storage failure. Android offline restart after an upgrade and browser persistence need separate acceptance checks. iOS storage is unchanged and the diagnostic file test passed.

## Migration Plan

Read an existing localized AsyncStorage copy if its new equivalent is absent or unreadable. Replace it on the next successful online refresh for that locale. A rollback to the old client after migration requires an online refresh. Retain the old unlocalized fallback until the first successful localized write.
