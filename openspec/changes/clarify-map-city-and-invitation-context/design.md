## Context

The map uses a departure-origin store, a debounced radius query and a separate invitation layer. The city input and pickers are shared across layouts. The web route carries an initial head while the runtime screen owns structured metadata and the semantic heading.

## Goals / Non-Goals

**Goals**

- Clearly distinguish empty geocoder data and errors.
- Keep keyboard focus usable after the city result disappears.
- Identify the chosen city across title and heading.
- Offer the existing manual editor when geolocation is unavailable.
- Present invitation results in the correct temporary radius scope.

**Non-Goals**

- Change native capabilities, external providers, backend payloads or the canonical route.
- Change the default Belarus title of the base map.

## Decisions

1. Keep empty-result feedback in the city search component. Restore focus to the existing search input only when browser focus is lost.
2. Derive the city title from the selected radius origin. Keep the route's initial head until the runtime screen is ready.
3. Send the manual editor request through the existing map panel command stream. The shared picker keeps control of its editing state and input.
4. Give open invitations a temporary radius anchor. Hold previous rows during the scope transition and resume the saved search on close.

## Risks / Trade-offs

- Browser geolocation denial is distinct from a network or GPS error. The latter keeps retry available.
- Region names are user or geocoder data and are formatted inside localized copy.
- Radius results can be temporarily cached across a change in scope. Consumers need to see the destination scope during the transition.
