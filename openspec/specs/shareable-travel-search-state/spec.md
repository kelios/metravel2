# Shareable travel search state

## Purpose

Let readers open and share the same travel catalog and nearby map conditions while retaining a departure city between visits.

## Requirements

### Requirement: URLs reproduce selected search conditions

The web catalog SHALL encode its shareable filters and text query in its URL. The web map SHALL encode the selected place types, text query, radius and departure-city coordinates. A URL SHALL restore its supplied conditions even when the recipient has saved other defaults. Existing catalog canonicalization and unrelated URL parameters SHALL be preserved.

#### Scenario: Share catalog filters

- **WHEN** a reader selects Poland and the dog companion filter and opens the resulting URL in another tab
- **THEN** the new tab restores both filters and the resulting list.

#### Scenario: Crawl the catalog with filters

- **WHEN** a crawler requests a filtered catalog URL in production
- **THEN** the static document declares `noindex, follow` and canonical `/search`, while the unfiltered catalog and valid page links are rendered by the indexable server route.

#### Scenario: Share a map after changing the center

- **WHEN** a reader opens a specific place link, selects Kraków as the departure city and shares the current map URL
- **THEN** the recipient's map uses Kraków and the selected radius, including the default radius, without the previous place anchor.

### Requirement: Catalog and map share a departure city

The catalog and map SHALL use the chosen city for catalog distance labels, distance sorting and the map search center. A valid city in the opening URL SHALL take precedence over a previously saved city. An explicit city SHALL take precedence over geolocation for this purpose.

#### Scenario: Return after choosing a departure city

- **WHEN** a reader chooses Kraków on the map and later opens the catalog without a city in the URL
- **THEN** the catalog uses Kraków for distance labels and distance sorting.

#### Scenario: No position available

- **WHEN** the visitor has not chosen a city or allowed geolocation
- **THEN** the map labels its radius relative to the map center, the catalog names any fallback used for distance sorting, and the homepage map link invites the visitor to choose a departure location.
