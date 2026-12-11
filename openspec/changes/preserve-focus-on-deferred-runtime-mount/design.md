## Context

The global runtime sees body focus between the collection and detail views on the same pathname. The task confirms that its late focus action prevents the detail card from recognizing lost focus.

## Decisions

Check browser user activation during the existing unchanged-path mount guard. Keep explicit root focus and path changes in the existing route branch. Browsers exposing no activation signal follow their current fallback path.

## Risks and rollback

Cover actual body and heading focus in jsdom and the timed invitation transition on both widths. Reverting the guard restores the previous behavior.
