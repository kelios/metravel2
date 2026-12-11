## Purpose

Keep first-visit controls legible and usable while the browser presents the cookie choice and map guidance on a narrow screen.

## ADDED Requirements

### Requirement: Compact controls and predictable order

The web notice SHALL provide both existing choices with equal mobile touch dimensions and a settings link. A mobile map SHALL wait for a pending cookie choice before showing its introductory tip. Its bottom panels SHALL use the measured bottom-chrome reserve.

#### Scenario: Make a choice on the mobile map

- **WHEN** a new mobile visitor opens the map and has not recorded a cookie choice
- **THEN** the map tip waits even before the notice has mounted, and the cookie actions remain reachable above the dock

#### Scenario: Decline or accept

- **WHEN** the visitor selects either existing cookie action
- **THEN** only that choice is recorded, the banner leaves the flow, and the uncompleted map tip becomes eligible
