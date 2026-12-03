## Context

Catalog URL synchronization omitted country, transport and year. Map recovery changed the center while the same text continued into the point request. Route cards used the count of points to choose an action while the route store independently rejected nearby points.

## Goals / Non-Goals

**Goals:** Share the catalog and map search state, persist an explicit departure location, and surface route point eligibility and validation at the map entry points.

**Non-Goals:** A new geocoder, API or navigation contract, changes to the distance threshold, or a homepage city picker.

## Decisions

- Extend the existing catalog query writer and parser. Keep map-specific fields in the map URL writer and store departure locations as one validated name and coordinate pair used by both surfaces. A separate per-screen choice would make catalog and map disagree.
- Keep place-link coordinates for an incoming deep link. When an explicit city or geolocation supersedes that link, remove the old anchor from the address together with its place metadata. Write the radius even when it equals the default, since the recipient may have a different stored radius.
- Keep route validation in the route store and reuse its answer in the popup selector and route actions. Check replacement before modifying stored points. A popup-only distance check would leave manual selection and legacy routes with inconsistent behavior.
- Validate the query parser, anchor priority and route rejection in Jest. Accept responsive web results on mobile and desktop after publication. The shared picker and route validation are exercised by the same unit contracts on native. The web URL behavior has no native equivalent.

## Risks / Trade-offs

Deep-link precedence and route persistence are the main compatibility risks. Regression tests cover replacing a deep link while retaining support for a subsequent link, and rejecting a finish while retaining an existing route. Roll back the frontend revision to restore the earlier UI and query behavior. The backend contracts and stored route shape stay compatible.
