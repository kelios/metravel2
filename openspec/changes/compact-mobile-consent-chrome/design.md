## Context

At small widths the banner stacks three 44 px controls, and the map sheet adds a guessed 112 px consent inset. Map tip auto-opening currently waits only once the consent banner declares itself visible in the DOM.

## Goals / Non-Goals

**Goals:** Reduce occupied space and keep controls reachable with a 44 px height, prevent the delayed banner and map tip from competing, and use the measured bottom reserve.

**Non-Goals:** Changes to data processing, analytics behavior, consent storage, or native layout.

## Decisions

The banner keeps one shared row that wraps if the actual width is too small. The mobile map reads the existing measured bottom-chrome reserve. The map tip treats missing consent as pending even before the notice mounts. The root banner rechecks existing consent when navigating back from settings. A flag set by either explicit banner choice keeps this order correct for the current page when browser storage is unavailable. Reducing the button height or racing the two mount timers would leave the underlying access problems.

## Risks / Trade-offs

Very narrow safe areas may cause a real row wrap. Test the common 320 and 390 px widths and the longer Polish controls. Confirm the notice-only and map-tip-only states separately in browser testing.
