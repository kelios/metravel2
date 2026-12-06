# catalog-place-locale-and-controls Specification

## Purpose

Keep filters stable across locales and make each places catalog control describe the action it performs.

## Requirements

### Requirement: Place filter labels follow the active locale

The catalog SHALL use localized country and category labels from its list and scope responses while using stable country codes and category IDs for new filter selections. Previously shared filter links SHALL continue to open the corresponding results.

#### Scenario: Change the interface language with a selected country and category

- **WHEN** a visitor switches the language for a catalog with selected filters
- **THEN** the catalog uses the same filter identities and shows the facet and card labels in the new language
- **AND** the same selected place and localized label carry through the existing map navigation

#### Scenario: Open a previously shared filter

- **WHEN** a URL contains a previously supported country or category name
- **THEN** it continues to select the corresponding results

### Requirement: Catalog controls describe and perform the selected action

The web country menu SHALL expose its open and selected states and SHALL support the existing keyboard navigation pattern. A place card that opens the map SHALL announce the map action and the name of the place.

#### Scenario: Choose or cancel a country with the keyboard

- **WHEN** a visitor opens the country menu with Enter
- **THEN** focus moves to the selected or first option, arrow keys move through the options, and Enter applies a choice
- **AND** Escape closes the menu without changing the selection and returns focus to the trigger

#### Scenario: Open the map or the separate article

- **WHEN** a visitor activates the main place card
- **THEN** the accessible name describes going to the map and the existing point ID is passed to the map
- **AND** the independently available article action opens the article
