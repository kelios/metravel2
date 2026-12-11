## Context

The desktop header stacks 24px of catalog-space above a 76px search band. On a short phone the density toggle adds a full separate row. The first HTML currently reserves the regular layout dimensions.

## Decisions

Use matching media queries for the React layout and the Belarus catalog first-frame padding. The wide mode removes the catalog top gap and retains a 72px search band. The narrow mode places the existing density controls in the search row and uses a small count line below. Real content can increase the band's height. The compact-phone query is bounded by usable widths so narrower or zoomed content keeps the spacious stacking behavior.

## Risks and rollback

Check cold-frame heading alignment, the height including the global header, sorting through the active control at each width, and country destination discovery. Restore the regular geometry and independent toolbar to revert. The route and data requests require no migration.
