## Context

The per-repository build lock still protects direct builds and all linked
worktrees. The production bundle evidence records the fixed absolute path and
checks it during archive creation.

## Goals and Scope

Protect the worktree and Metro cache as one workspace across sibling clones.
Keep the absolute build path, transform inputs, publication and source checks.

## Decisions

- Preserve the repository lock and acquire a second nonblocking lock keyed by
  the fixed worktree path. Per-clone build paths would require updating
  canonical artifact layout and checking byte calibration again.
- Use Python 3's POSIX file lock. The workspace lock survives as an open
  descriptor during the build and releases when the last holder exits.
  Removing PID lock files during automated stale recovery can race with a
  new owner. The workspace lock file stays on disk between runs.
- Require Git registration and matching ownership for occupied paths before
  relying on Git's own removal. A clear error identifies foreign paths.

## Risks and Rollback

Workstations need Python 3 with POSIX file locking. A current script invoked in
parallel with a legacy script cannot coordinate through the new lock. Update
active clones before parallel use. Revert the scoped commit to roll back the
wrapper under the normal review and publication cycle.

## Verification

Use real Git repositories and real lock processes in targeted Jest tests,
shell and source checks, then run the wrapper with `DEPLOY=0` using sibling
clones. Repeat the affected checks if the lock protocol, ownership logic or
artifact path changes. Product viewport and native checks do not cover the
changed filesystem boundary.
