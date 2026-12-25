## ADDED Requirements

### Requirement: Compare verified legacy place style metadata

Same-place style comparison SHALL accept verified archived place metadata
with absent or undefined kind as well as explicit places; it SHALL reject
explicit invalid kinds, quests or thematic editions. It SHALL preserve
explicit catalogue summary kind, country and family, selected point identity,
profile and exact preview revision and source digest checks.

#### Scenario: Four country styles include legacy place metadata
- **WHEN** a selected-place comparison loads pinned country-style metadata in which legacy siblings omit kind
- **THEN** their exact same-point and same-profile previews and edition links are eligible alongside the reference edition

#### Scenario: Incompatible metadata is excluded
- **WHEN** metadata has an explicit non-place kind, a thematic edition, an unrelated family or point, or an incompatible profile or preview revision/source digest
- **THEN** the comparison does not offer a substituted page or edition link
