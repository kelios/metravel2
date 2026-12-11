## Why

The first-visit cookie notice uses extra mobile space, especially when its actions stack at 320 px. The map can also schedule its first-use tip before the delayed cookie notice is mounted (#3894).

## What Changes

- Shorten the notice and keep its controls in a compact, wrapping mobile row.
- Preserve equal touch targets and the existing choices and settings link.
- Let a pending cookie decision precede the map tip and use measured bottom-chrome space for mobile map panels.

## Capabilities

### New Capabilities

- `mobile-consent-chrome`: first-visit mobile cookie notice and its ordering with the map tip.

### Modified Capabilities

## Impact

The web notice, localized message, mobile map chrome, and tests change. Consent storage, analytics decisions, and the native UI retain their contracts.
