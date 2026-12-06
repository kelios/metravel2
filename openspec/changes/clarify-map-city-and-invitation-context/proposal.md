## Why

The map uses different sources for the city search, heading, location banner and place invitations. An empty city lookup can erase its controls, keyboard focus can disappear after a city is selected, and the previous radius area can be displayed beside an invitation in a different city.

## What Changes

- Explain an empty city lookup and recover web focus after a city is selected.
- Name the selected city in the map heading and title. Correct the Polish category instruction.
- Open the existing city editor from the unavailable-location banner.
- Use the opened invitation as a temporary radius anchor and restore the previous area on close.

## Capabilities

### New Capabilities

- `map-city-and-invitation-context` defines city search feedback, heading, manual location and transient invitation scope.

### Modified Capabilities

None.

## Impact

- Mobile and desktop web map navigation, shared editor and query orchestration.
- Existing backend APIs and base map metadata remain compatible.
- New map strings in RU, BE, UK, PL and EN and corrected Polish category guidance.
