## Why

The manual point form sends the point palette's spaced RGB strings directly to a server field limited to 16 characters. The default blue and several other colors cannot be saved.

## What Changes

- Represent the manual point palette in an RGB form that fits the existing API field without changing its channel values.
- Apply the same length boundary to manual create and edit writes. Keep accepted legacy values readable and editable.

## Capabilities

### New Capabilities

- `manual-point-color`: shared color storage format for manually saved points.

## Impact

- The manually entered point on desktop web, mobile web, Android and iOS. The palette's hue and the API limit remain the same.
