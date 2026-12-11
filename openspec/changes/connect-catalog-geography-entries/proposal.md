## Why

The route catalog, Belarus hub, place catalog and map expose different searches, but the next catalog is difficult to discover. Finding Polish routes requires knowing where the country selector is.

## What Changes

- Add a shared group of catalog links and an entry for Polish routes using the existing search URL.
- Prioritize Poland in the place catalog's country menu and put the contribution prompt below the place results.

## Capabilities

### New Capabilities

- `catalog-geography-entry`: discoverable links between the public route catalog, places and the map.

## Impact

- Desktop and mobile web `/search`, `/travelsby`, `/places` and `/map`. Existing URLs, filter contracts and native screens remain available.
