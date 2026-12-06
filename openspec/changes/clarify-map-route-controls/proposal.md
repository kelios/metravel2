## Why

Map address suggestions depend on pointer selection, and a typed draft can look like a confirmed endpoint beside an older route summary. The map also has keyboard gaps in its tabs, transport choices and guide. Embedded maps show Leaflet zoom labels in English.

## What Changes

- Allow keyboard selection of route addresses.
- Identify unconfirmed address edits and pause route calculation actions until the visitor chooses an address or cancels editing.
- Provide arrow navigation and one tab stop per map tablist and transport radio group.
- Move keyboard focus into the map guide and restore focus when it closes.
- Localize Leaflet zoom controls on the travel and quest maps.

## Capabilities

### New Capabilities

- `map-route-controls` specifies address drafts, keyboard controls and labels across the map surfaces.

### Modified Capabilities

None.

## Impact

The route form and web map controls change. Backend routing and geocoder requests keep their existing contracts. The address search shares its lookup and caching with other consumers. Five production locales receive the route draft instructions.
