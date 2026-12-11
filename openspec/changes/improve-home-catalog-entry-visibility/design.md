## Context

The introduction is already 16 px at 390 and drops to 12.24 px at 1440. The mobile hero uses four article links from the same five-item book slideshow as a second row of large cards.

## Decisions

Raise the type floor in the shared web CSS builder used by the static and hydrated book. Reflow the existing mobile article cards to one horizontal row, keeping all regions and showing the existing All routes link. The existing main action and idea chips retain their sequence. The row does not introduce animation or a separate history route.

## Risks and rollback

Check clipping and keyboard focus at short desktop height and each card at 390 px. Verify the seasonal banner and reduced-motion behavior. Revert the shared CSS to restore the previous layout.
