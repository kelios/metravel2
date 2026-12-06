## Context

The catalog already sends its point ID and article when it opens the map. A coordinate merge and a coordinate-only popup lookup can replace that identity. Catalog continuation is shared between the button and scrolling. A deep link to an unloaded discussion has no corresponding card in the current paginated list. The filter panel and toolbar each calculate their own count.

## Decisions

- Resolve a URL anchor and its marker through an exact point or canonical source identity. Preserve published marker data for the proven source. Coordinate-based opening remains available for unnamed coordinate actions.
- Reuse the shared web focus helper after the panel has restored focus. Serialize a request for the next page through the existing infinite query. After the list settles, a discussion key that cannot be resolved through a loaded exact source is cleared through the existing URL helper.
- Use a single definition of active filter selections, including defaults, across both count displays. The search stays compatible with existing query and filter state. The empty result uses the current locale's country option.
- The localized catalog lives at `/places` under the existing locale preference and route contract. Search results can continue linking directly to the exact map point where the catalog lacks an exact-point lookup.

## Validation and rollback

Use focused tests for matching and different point IDs, repeated pagination triggers, discussion key cleanup, shared count and localized country names. Verify exact release scenarios at 390 and 1440 px, including a reloaded link, and record network traffic and screen state through the existing procedure. A scoped revert returns to the preceding behavior.
