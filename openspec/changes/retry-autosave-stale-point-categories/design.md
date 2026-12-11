## Context

Both automatic saves already share the saved-point hook module for cache and removal behavior. The API client exposes DRF field errors through `ApiError.data`.

## Goals / Non-Goals

- Recover the point with one retry for the specific category validation failure, keeping the same coordinates, attributes and UI feedback.
- Keep manual form validation, server categories and the endpoint schema outside this change.

## Decisions

- Share one `createAutosavedPoint` helper between the map toggle and the article point list. The map keeps its existing optimistic entry through both attempts and rolls it back if both attempts fail.
- Read map-point category IDs through the existing point metadata parser. The radius and cluster APIs both return a camel-case `categoryIds` array. The popup preserves those IDs and supported legacy numeric forms. It treats string values in the legacy `category` field as display text, including strings made up of digits.
- Require a submitted nonempty category list and an HTTP 400 with `categoryIds` as the sole field error and with at least one text message in its array. Omit the field from the one retry because the response lists missing IDs in human-readable text. Parsing that text or refreshing a dictionary before saving would couple recovery to language or another request.
- Capture the account and credential write mark at the start. Recheck both before starting the retry and at the transport boundary after the API client reads credentials.

## Risks / Trade-offs

- Other field failures and network errors propagate. The retry can omit valid IDs from a rejected mixed list, which is permitted by #3911. On a successful first attempt all IDs reach the server.
