## Why

#3662 blocked production publication because Metro module identifiers changed the compressed size of a tiny named chunk with identical feature code. Five archived builds reproduce the difference. Their stripped sources are the same size, and replacing only the numeric identifier assignments produces identical sources and identical Brotli size.

## What Changes

- Compare the affected named chunk's measured Brotli bytes against its existing rounded ceiling plus an explicitly configured allowance of 32 bytes.
- Restore the 2.5 KiB ceiling on `index:quests-country` and preserve the allowance during budget regeneration.
- Report the measured bytes and the byte limit when the allowance is exceeded. Preserve exact delivered measurements and the policy of all other rows.

## Capabilities

### New Capabilities

- `named-bundle-brotli-budget` applies a bounded byte allowance to an explicitly configured named chunk with measured Metro identifier variance.

## Impact

Scope covers the web bundle guard, budget configuration, automated guard tests and Problem Memory. Product behavior and localization have no impact. A task-only revert restores the preceding guard.
