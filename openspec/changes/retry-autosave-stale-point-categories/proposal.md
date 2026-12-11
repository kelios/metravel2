## Why

The map popup and article point list reuse category IDs from cached data. A deleted category causes the server to reject the whole save even though the place can be saved without category IDs.

## What Changes

- Retry an automatic place save once without category IDs after a field-only HTTP 400 response for `categoryIds`.
- Preserve the original category IDs on the first attempt and keep manual validation visible.

## Capabilities

### New Capabilities

- `user-point-autosave`: shared recovery from stale category IDs for automatic point creation.

## Impact

- Map and article autosave on web, Android and iOS. The server payload and validation contract remain in force.
