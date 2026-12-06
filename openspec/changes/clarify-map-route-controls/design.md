## Context

The route store owns confirmed endpoints and published route results. The address input previously owned text independently from the controls that could recalculate the route. Desktop map tabs and transport choices have existing press actions. The map guide uses an overlay that covers the route behind it.

## Goals / Non-Goals

**Goals**

- Preserve confirmed endpoints while an address edit is pending.
- Make address suggestions, map tabs, transport choices and the guide usable from the keyboard.
- Keep visible and accessible names for embedded map zoom consistent with the active locale.

**Non-Goals**

- Change provider, routing or map tile contracts.
- Introduce another address lookup or replace Leaflet zoom behavior.

## Decisions

1. The web filter panel owns independent drafts for its start and finish inputs while the route store continues to own confirmed endpoints. The visible mobile web editor also suspends the compact summary and transport control. Explicit cancellation restores the visible confirmed values and controls. Automatically restoring on blur was considered and discarded because a visitor may leave the field to read or use the draft instructions.
2. Keep focus in the web combobox during suggestion navigation. Route address selection still passes through the endpoint validator. Direct coordinate entry retains the existing Enter fallback.
3. Reuse the active press actions for tab and radio arrow navigation. Keep this enabled only for the map groups covered by the contract.
4. Give the open guide a named dialog with existing focus containment. Restore the desktop trigger or the mobile toolbar entry when the initiating popover has closed.
5. Update the existing zoom controls on each embedded map with translations from the active locale. Keep current zoom, buttons and attribution.

## Risks / Trade-offs

- The transport selector can recompute a route for the confirmed endpoints. Pause that action while the draft is visible along with explicit retry and build.
- The start must be confirmed before a finish can be entered. Declined endpoint selections retain the prior route and validation feedback.
- Restore focus when an action removes its control and the browser has lost focus.
