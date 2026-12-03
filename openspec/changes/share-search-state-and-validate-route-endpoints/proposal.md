## Why

MeTravel readers cannot share the same catalog and map results because some selected conditions disappear from the URL. Selecting Kraków from nearby-search recovery leaves the text filter applied. The map also offers the current route start as a finish and gives no useful feedback when the point is rejected.

## What Changes

- Preserve catalog and map filters in shareable URLs and remember the departure city between visits.
- Use the departure city as the map search center and the catalog distance origin. Clear the place query when the user chooses the city from map recovery.
- Use the route validator when deciding whether to show the endpoint action and when applying it. Show the validation reason when the user attempts an invalid placement.
- Keep the existing geocoder, API contracts, route distance threshold, and filtered catalog canonicalization. The homepage departure picker remains #3599.

## Capabilities

### New Capabilities

- `shareable-travel-search-state` — shareable catalog and map filters and a remembered departure city.
- `map-route-endpoint-validation` — consistent endpoint eligibility and rejection feedback.

### Modified Capabilities

- `map-city-search` — applies a selected city independently of the place query.

## Impact

#3567 builds on #3566 and #3569. #3598 follows #3583. Desktop and mobile web share the address. Android and iOS share the picker and route validation. The app strings cover RU, BE, UK, PL and EN. Existing accessibility labels and actions apply. The picker uses the existing location service only after user input. Acceptance uses the production catalog and map. Unit tests use isolated fixtures. SEO retains the existing clean catalog canonical. API, authentication and analytics events are unchanged.
