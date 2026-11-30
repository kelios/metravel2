## ADDED Requirements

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
