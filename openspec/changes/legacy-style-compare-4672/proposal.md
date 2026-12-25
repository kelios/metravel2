## Why

#4672: Current published legacy Belarus photo, graphic and fantasy metadata omit
`kind`; the verified metadata loader accepts the archived place-book shape but
style comparison rejects it. Only the watercolor image is displayed.

## What Changes

- Permit legacy archived metadata with omitted/undefined kind as place metadata
  in style comparison, matching the existing metadata loader.
- Retain explicit catalogue summary kind, country/family/theme/point/profile
  and exact preview source revision and digest checks.
- No publication, image generation, data rewrite, new API or UI copy.

## Capabilities

### Modified Capabilities
- `book-visual-styles`: exact same-place comparisons for archived editions.

## Impact

Web comparison only; no native, localization, PDF rendering, API or metadata
schema change. Verify the four styles for the same selected place on 390×844
and 1440×900 once the source has been released.
