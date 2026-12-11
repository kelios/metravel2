## Context

The introduction is already 16 px at 390 and drops to 12.24 px at 1440. The mobile hero uses four article links from the same five-item book slideshow as a second row of large cards.

## Decisions

Raise the type floor in the shared web CSS builder used by the static and hydrated book. Reflow the existing mobile article cards to one horizontal row, keeping all regions and showing the existing All routes link. The existing main action and idea chips retain their sequence. Apply horizontal snap while the mobile shelf has focus and offer a snap point only on the focus-visible card. This reveals the keyboard target in the existing scroll container and keeps the normal swipe behavior in an unfocused shelf.

## Risks and rollback

Check clipping and keyboard focus at short desktop height and on the mobile shelf at 320 and 390 px. Verify forward and reverse Tab, horizontal swipe and vertical scrolling. Verify the seasonal banner and reduced-motion behavior. Revert the shared CSS to restore the previous layout.
