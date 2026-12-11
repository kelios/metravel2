# home-catalog-entry-visibility Specification

## Purpose
TBD - created by archiving change improve-home-catalog-entry-visibility. Update Purpose after archive.
## Requirements
### Requirement: The web home offers readable discovery controls

The web home SHALL preserve the existing route discovery choices and improve their visibility on narrow or short viewports.

#### Scenario: Reading the desktop book introduction

- **WHEN** a visitor opens the book layout at 1440 px
- **THEN** the introduction is at least 16 px
- **AND** search and its main action remain accessible and usable on short windows

#### Scenario: Moving from the mobile hero to city quests

- **WHEN** a visitor scrolls beyond the mobile hero
- **THEN** the four existing featured route cards are available in a single row with a direct route catalogue link
- **AND** Advent and city quests remain reachable in their existing order

#### Scenario: Revealing a mobile route by keyboard

- **WHEN** a visitor tabs forward or backward through the shelf at 320 or 390 px
- **THEN** the focused card’s heading is fully visible within the shelf
- **AND** an unfocused shelf can still scroll horizontally by touch
