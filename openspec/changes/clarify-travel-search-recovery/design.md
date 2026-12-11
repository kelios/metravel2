## Context

The quick-filter row already measures its scroll edges. The public search empty result already has a reset, but the full-height empty layout puts more vertical space before it.

## Decisions

The quick-filter row opts into a wider web fade with a decorative Feather chevron in the existing `EdgeFadeScrollRow`. The current measured scroll edge controls the chevron and the overlay lets interactions pass through. The empty public route search uses the shared compact layout and the same reset callback as the toolbar. Collections keeps the established button and expanded state.

## Risks and rollback

At 390 px check both scroll edges and keyboard traversal. At 1440 px the cue should be absent if all presets fit. Check reset and its URL at both sizes. Removing the web opt-in and restoring the empty layout reverts the presentation change without migrating data.
