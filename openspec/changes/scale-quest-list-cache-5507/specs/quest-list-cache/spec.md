## ADDED Requirements

### Requirement: Complete public catalog per language

The application SHALL retain a complete public catalog for each visited content locale when sufficient disk space is available, including lists beyond the former single-entry and shared-database limits.

#### Scenario: Large snapshot

- **WHEN** a catalog of 5000 quests totaling over 7 MiB is saved and the user reopens the application offline
- **THEN** all 5000 entries are available in the original order without personal completion, rating or route proof

#### Scenario: Interrupted replacement

- **WHEN** storing a new list fails before commit
- **THEN** the last successfully saved list remains readable

### Requirement: Compatibility on upgrade

The application SHALL keep older readable copies available until replacement succeeds, prioritizing the requested locale across storage generations before other locales and finally the old unlocalized list.

#### Scenario: Offline upgrade

- **WHEN** an earlier version saved a Polish list and a newer version saved only a Russian one
- **THEN** opening Polish offline returns the Polish list with personal fields cleared

#### Scenario: Replacement

- **WHEN** an updated Polish catalog is successfully saved
- **THEN** it supersedes the older Polish copy without removing other localized catalogs
