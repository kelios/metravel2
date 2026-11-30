# Production build-only SSR parity Specification

## Purpose

Ensure canonical production build-only exports select the validated SSR inputs used by publication while preserving a non-publishing artifact measurement path.

## Requirements

### Requirement: Production wrapper modes select the same SSR inputs
The canonical production wrapper SHALL require the backend SSR capability and set
METRAVEL_WEB_OUTPUT=server, EXPO_PUBLIC_WEB_RUNTIME_SSR=true and
EXPO_PUBLIC_QUEST_WEB_RUNTIME_SSR=true for both DEPLOY=0 and DEPLOY=1 before export.

#### Scenario: A build-only caller inherits static flags
- **WHEN** DEPLOY=0 starts with static or disabled runtime input values
- **THEN** the validated production capability selects the same three SSR values as DEPLOY=1
- **AND** build-prod.sh receives DEPLOY=0

### Requirement: Capability errors stop both modes before export
The wrapper SHALL fail clearly before invoking build-prod.sh when capability is
unreachable, malformed or does not advertise the required quest SSR runtime.

#### Scenario: Build-only cannot obtain capability
- **WHEN** the capability command fails or returns an invalid/disabled capability
- **THEN** the wrapper returns a failure, retains its diagnosis and removes its worktree
- **AND** no static fallback export starts

### Requirement: Build-only remains non-publishing
DEPLOY=0 SHALL skip production checkout mutation guards and published-release
verification while retaining the existing build lock, isolated worktree and cleanup.

#### Scenario: A production checkout is dirty during a build-only measurement
- **WHEN** a valid capability allows a DEPLOY=0 export
- **THEN** no publishing checkout check, publication or rollback runs
- **AND** the measurement uses the same canonical worktree as a production export

### Requirement: Access to the fixed production build workspace is exclusive
Both wrapper modes SHALL hold mutual exclusion for the fixed worktree and its
persistent Metro cache from before worktree preparation through cleanup, including
when two clones in the same parent use the wrapper.

#### Scenario: A sibling clone already holds the workspace
- **WHEN** a second wrapper reaches an occupied workspace
- **THEN** it fails with the lock location and leaves the worktree and cache intact

#### Scenario: A previous run exits
- **WHEN** the previous run releases the workspace after success, failure or interruption
- **THEN** the next run can acquire the same workspace

### Requirement: Cleanup verifies worktree ownership
The wrapper SHALL remove an existing worktree only when it is registered with
and belongs to the caller's repository. The wrapper SHALL refuse an unrecognized
occupied path and include its path and ownership diagnosis in the error.

#### Scenario: A sibling repository owns a worktree at the fixed path
- **WHEN** a wrapper acquires the workspace and finds that foreign worktree
- **THEN** it fails before changing the worktree or starting export

#### Scenario: The caller owns an abandoned worktree
- **WHEN** a wrapper acquires the workspace and finds its own registered worktree
- **THEN** it can replace the worktree and use the same fixed build path
