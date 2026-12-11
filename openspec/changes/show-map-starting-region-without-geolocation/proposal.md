## Why

The map exposes its first area as an anonymous centre while web startup can request location before the visitor chooses it. The existing city picker is easier to find after a browser denial than on the first visit.

## What Changes

- Start the web map with its existing saved or default area independently of geolocation. Request live location after the visitor uses the location control.
- Identify the Minsk fallback in the radius summary. Use that summary to open the existing city picker.

## Capabilities

### New Capabilities

- `map-starting-region`: visible, selectable starting area on the main web map.

## Impact

- Mobile and desktop web `/map`. Existing route, filters, selected-area storage and native location lifecycle keep their current contracts.
