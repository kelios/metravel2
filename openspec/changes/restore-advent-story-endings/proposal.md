## Why

Completed Advent stories restore the progress mark after reopening or refreshing the web page. The selected ending and the replay button are lost.

## What Changes

- Restore the latest ending on the same browser for the current player.
- Offer the story choices when an older completion has no valid saved ending.
- Keep repeat reading separate from the existing Advent credit and reward.

## Capabilities

### New Capabilities

- `advent-story-replay` — reopening a completed story and reading a different branch on web.

## Impact

Advent screen and story components, local browser storage, and browser regression coverage. Server progress and Advent content keep their existing contracts.
