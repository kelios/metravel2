## Context

`QuestWizard.goToStep` and the shared route visual model both treat the historical progress index as a navigation gate.

## Decisions

- Keep direct selection of any point. A jump moves the cursor only. The postponed mark stays for an explicit skip or a one-step walk past a point, not for points the player has not opened. The current point keeps visual priority.
- Reuse the existing sidebar pills, horizontal navigation and mobile route sheet, with their button semantics, focus handoff, labels and sizes. Derive the same current, answered and postponed flags on all surfaces.
- Keep required points in the finale calculation and use the existing guest gate for unanswered points. Applying an official skip during navigation was rejected because it can change whether the route qualifies for completion.
- A jump uses the existing progress write and step-view tracking. It introduces no API calls, analytics event types, new inputs, translation keys, media or SEO changes.

## Risks / Trade-offs

- A lost cursor or an answer counted by navigation would affect resuming and completion. Verify the persisted progress payload and guest limit in Jest.
- A jump must not mark unopened points as postponed. Verify that those points stay available, the task count does not change, and an explicit skip still marks only the point that was left.

## Migration Plan

The existing progress format supports the jump without migration. Reverting the code restores the prior navigation rule. Saved cursors and reached indices remain readable.

## Validation

Run focused quest navigation, guest, progress and finale tests and lint. After independent review, verify mobile web first and desktop web second with the jump and return scenario, screenshots and console evidence. Shared navigation has no separate native runtime dependency or new locale variants.
