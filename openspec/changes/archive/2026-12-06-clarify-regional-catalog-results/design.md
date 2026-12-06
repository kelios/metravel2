## Context

One public list powers the Belarus hub and the global catalog. Relaxed search responses already contain a strict total, returned stage and removed filters. The showcase endpoint accepts an existing country filter before choosing its limited results.

## Goals / Non-Goals

**Goals**

- Make strict counts visible separately from seasonal alternatives.
- Preserve the original search state until the visitor removes the month.
- Make non-interactive advice accessible as text and keep reset actionable.
- Scope the monthly shelf before ranking and isolate regional and global keys.

**Non-Goals**

- Introduce search endpoints or change the search ranking.
- Change recommendation content, locale ownership or the article layout.

## Decisions

1. Use the existing response stage for the results heading and alternate group. The route and query effects already serialize individual filter changes.
2. Share a text variant for unclickable empty-state advice. Existing explicit actions keep their accessible roles.
3. Use the route's established Belarus context to scope the monthly request. Append the region to the existing global key prefix so invalidation continues to cover both variants.

## Risks / Trade-offs

- Staged results can remove several filters. The alternative label includes the actual removed conditions, while the month action changes just that one field.
- Active staged data persists across multiple pages. The strict and alternative totals and their labels are derived from the same existing response metadata.
- A region can have no monthly results. Its empty state remains scoped and cannot reuse globally cached cards.
