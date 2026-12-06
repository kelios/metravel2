## Why

Opening a place from the catalog can select another record at the same coordinate (#3601). The places catalog has duplicate pagination and leaves unresolved discussion links in the address (#3740). The route search shows different filter counts and omits the selected country from its empty state (#3765).

## What Changes

- Carry the exact selected place identity to the map popup and preserve its material when records share coordinates.
- Use the shared focus recovery after the map panel closes, make each pagination intent issue one page request, and clear discussion links that cannot resolve in the loaded catalog.
- Give the filter panel and search toolbar the same count and name the selected country in a settled empty result.

## Capabilities

### New Capabilities

- `place-links-and-search-filters` covers exact place links, predictable catalog controls and a consistent definition of active search filters.

## Impact

The map renderer, places catalog and route search share the affected frontend paths. Mobile web and desktop web use the same routes. The existing popup behavior on native remains the control when shared marker records change. Empty-state copy uses the active locale. The catalogs keep their existing API contracts.
