## Context

| Surface | Catalog role | Existing narrowing |
| --- | --- | --- |
| `/search` | Routes and travel articles | Numeric country facets, text, categories and distance |
| `/travelsby` | Belarus routes and hubs | Country scoped to Belarus, travel filters |
| `/places` | Individual places, with links to the map and articles | Country codes, place categories and text |
| `/map` | Explore points spatially or build a route | City, radius, point categories and route mode |

## Goals / Non-Goals

- Make each neighboring surface and the Polish travel catalog findable from shared links.
- Retain route-specific filters and preserve browser history and refresh.

## Decisions

- Use the existing routes in one accessible navigation group. Polish routes resolve to `/search?countries=<country_id>` from the normalized PL row of the search country dictionary, as in the manual filter. The first frame reserves the link geometry without a focusable destination. Missing or conflicting identity cannot produce a link.
- Mount the group in existing content so fixed toolbar geometry remains independent. On the map it is available in the existing filter panel.
- Promote the existing Poland option in the place country menu. Leave the other countries in API order. Move the contribution prompt below the results so the first place row has priority.

## Risks / Trade-offs

- New links affect the rendered body on four routes. Validate their labels, focus, history, refresh and filtered catalog state at the target widths.
