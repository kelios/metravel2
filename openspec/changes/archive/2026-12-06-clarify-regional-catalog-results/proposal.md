## Why

The Belarus catalog presents routes returned after seasonal relaxation as exact results, puts inert advice in keyboard navigation, and shows foreign trips in its monthly recommendations.

## What Changes

- Read strict and alternative totals from the existing staged search response and offer a month-only reset when the selected month was relaxed.
- Render informational advice as plain text, with the existing search reset as a separate action.
- Request the Belarus monthly recommendation scope before server ranking and keep global requests in their own cache scope.

## Capabilities

### New Capabilities

- `regional-catalog-result-feedback` describes exact results, alternate suggestions and country-scoped recommendations.

### Modified Capabilities

None.

## Impact

- Shared travel catalog presentation, existing query and navigation state, recommendation requests and cache keys.
- New seasonal labels in RU, BE, UK, PL and EN.
- Existing routes and backend DTOs remain compatible.
