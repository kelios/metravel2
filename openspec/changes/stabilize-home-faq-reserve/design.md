## Context

The real FAQ initially measures 747 px at 390 and 921 px at 1280. Its generic tile skeleton measured 960 px and 408 px. The web home JS asset has a strict no-growth budget.

## Decisions

The canonical responsive home stylesheet uses the existing FAQ gap marker to select that section's slot. A decorative CSS skeleton fills the same responsive reservation before the FAQ mounts. The reservation is a minimum so opened answers and longer localized strings can expand. JavaScript and the shared native branch keep their existing loading behavior.

## Risks and rollback

Check FAQ height before and after the content arrives, surrounding layout shifts and the adjacent desktop slider. Reverting the generated home CSS restores the previous placeholder. No data migration is needed.
