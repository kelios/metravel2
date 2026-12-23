## Why

Sprint 39 can reach 643 published quests, beyond the original private snapshot admission of 500. A coordinated finite bound is needed, without increasing the page, byte, heap or CPU budgets.

## What Changes

- Admit at most 700 distinct quest identities in the private builder catalog and receipt, with a named `quests` refusal.
- Preserve all existing validation, scoring and NDJSON output format and limits. The bounded sibling title cache remains 500.
- Coordinate the builder-first activation with the backend admission, proof reserve and capacity telemetry in #5294.

## Capabilities

- Modified: `quest-web-builder-output`.

## Impact

Only the private web publication builder's admission changes; no public contract, content, locale, app or page changes.
