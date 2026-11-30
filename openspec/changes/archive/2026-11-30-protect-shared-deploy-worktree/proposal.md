## Why

In #3539, a build-only run from a sibling clone removed the fixed worktree of
another active build. The two clones shared the worktree and Metro cache under
separate repository build locks.

## What Changes

- Serialize access to the fixed worktree and Metro cache across sibling clones.
- Refuse to modify a worktree path that Git cannot attribute to the current repository.
- Preserve the canonical SSR artifact layout, existing cache inputs and publication flow.

## Capabilities

### Modified Capabilities

- `production-build-only-ssr-parity` gains shared workspace exclusion and an ownership check in both wrapper modes.

## Impact

Platform impact and localization impact are none. Deploy scripts, local
regression tests and the operations runbook change. The wrapper uses Python 3
and POSIX file locking on the deployment workstation. Actual temporary Git
repositories exercise the lock and ownership rules. Runtime acceptance uses
`DEPLOY=0`. Product UI, API data, SEO, accessibility and analytics are outside
scope. The change protects local files and preserves the fixed Metro layout.
