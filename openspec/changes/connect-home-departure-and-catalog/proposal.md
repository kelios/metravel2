## Why

Home collections and the public catalog form one trip discovery flow. Users need to select their departure city before following a collection, understand why a route matched, and see a catalog heading that fits their selected country.

## What Changes

- Add the shared departure picker beside the home collections and expose the selected city on the radius-map chip (#3599).
- Align the castles and palaces chip with its existing filters, and show actual point matches on public travel cards (#3589).
- Use a geographic-neutral title and heading for the general catalog, including the first server frame (#3674).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `shareable-travel-search-state`: home departure selection, point-category match evidence and general catalog naming.

## Impact

Home hero and fallback geometry, shared travel card metadata, five UI locales, and web catalog metadata and shell. The picker uses the existing departure state and API. Point matches use the backend contract supplied by #3588.
