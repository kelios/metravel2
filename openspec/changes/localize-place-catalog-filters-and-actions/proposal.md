## Why

The places catalog shows Russian country and category names in Polish and other locales (#3587). The country selector also lacks expected keyboard navigation (#3595), and a card that opens the map announces a route (#3596). One catalog visit covers all three paths.

## What Changes

- Read localized country and category names from the existing places API. New selections use stable country codes and category IDs across locales. Existing links remain usable.
- Connect the country selector to the existing keyboard menu for both web layouts.
- Give the main card action a localized name describing the map and retain the independent article action.

## Capabilities

### New Capabilities

- `catalog-place-locale-and-controls` covers locale-independent filter identity, keyboard selection and the accessible card action.

## Impact

Scope covers the places API client, catalog state and components, labels and targeted tests. Mobile and desktop web use the same catalog. Native shares filter identity and card labels. App-owned labels cover RU, BE, UK, PL and EN. The backend contract from #3581 supplies the localized facet labels.
