## Why

Web 5a018a00a was published with the assistant disabled. The former direct-parent check only accepts children of 693161228. Each release, including a change to the quest builder or documentation, needs a fresh verified parent.

## What Changes

- Verify an append-only sequence of published OFF revisions starting with 5a018a00a.
- Share the current-source verifier across OFF releases, with separate identities for historical and live evidence.
- Keep the paired history, disabled assistant, size budgets and release locks intact.

## Capabilities

### New Capabilities

- `off-publication-history` verifies the accepted publication sequence and a fresh successor.

## Impact

Web build, Git release checks, preflight, and replay. No user-facing language or API changes.

## Local retry after an incomplete dry run

The first successor to 4034fa5cc stopped before push when the remaining time fell below the reserved window. Account for both local commits and their objects without advancing the published history. Reduce duplicate work inside one synchronous lineage check while preserving the full live observation before returning a result.

The following candidate ef7991dc3 completed its dry build and stopped during
pre-push. Preserve both unpublished pairs and require a complete push receipt
on the new revision. A partial Jest run cannot authorize publication.
