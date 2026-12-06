## Context

The places API supports `lang`, stable country codes and category IDs. The client omits the language and currently couples display names to selection and cache identity. The browser sorting selector uses a keyboard-enabled Menu with checked options and return focus. The catalog body opens a map through a common place card which currently defaults to the accessible label for opening a route.

## Decisions

- Thread the active locale into the existing places list and facet responses and their cache keys. Read category IDs and country codes from the normal adapter. New choices use these identifiers. Keep the compatibility behavior of the server for older incoming links that encode names. Complete known starter and collection selections from verified IDs.
- Continue to show localized labels from the response when matching selected controls, headings and card content. Client translation dictionaries for server categories would drift independently of the facets.
- Resolve older category names through the shared country-independent dictionary only when needed. For a named country on a settled empty search, reuse the existing unsearched facet cache for that country and locale so the title stays localized.
- Keep the explicitly localized category on the same source point when the map merges its fetched marker with the catalog link. Use the label carried in `placeCategory`. The `categories` map filter and coordinate coincidence cannot identify the intended label.
- Follow the existing sorting Menu and provide locale-appropriate names for current values. Carry the specific map action label to the common card by its existing accessible label prop. Selection and article destinations continue to use existing handlers.

## Validation and rollback

Cover filter identity, first list and scope keys, translated facets, prior URL input, common keyboard behavior and independent card navigation. Run locale governance, static checks and bundle calibration. On the exact published revision, test 390 px before 1440 px and verify labels, keyboard behavior, routes, screenshots and console. A scoped revert returns to the preceding implementation.
