## ADDED Requirements

### Requirement: Recovery of interrupted offline saves

The application SHALL recover verified backups without consuming another package and offer continuation only when the interrupted attempt cannot be proven complete.

#### Scenario: Interrupted replacement
- **WHEN** the process stops after the old package was moved aside and before its replacement was installed
- **THEN** the verified previous package remains readable offline and other packages remain untouched

#### Scenario: Completed save before journal cleanup
- **WHEN** the exact public pinned attempt committed its snapshot and all required files before shutdown
- **THEN** the user is not asked to download it again

#### Scenario: Ambiguous save
- **WHEN** the attempt identity is unavailable or differs, or files are incomplete
- **THEN** the user can still continue or cancel without discarding the previous copy

#### Scenario: Incomplete image
- **WHEN** a download returns a format signature without the required image data
- **THEN** the previous copy remains available and the incomplete download can be retried

#### Scenario: Confirmed incomplete file after restart
- **WHEN** a required file for the exact saved attempt is proven missing, shorter than recorded or zero-filled
- **THEN** the package is marked failed across restarts without deleting any files or the resume offer

#### Scenario: Uncertain verification
- **WHEN** the storage check fails or ownership cannot be proven
- **THEN** the existing ready copy and the resume offer are preserved
