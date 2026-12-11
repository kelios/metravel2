## Context

The mobile author link shares a single-line metadata row between the article's router SSR and React runtime. A separate static shell and the React loading skeleton reserve the same row. The clickable categories are real Pressables in Quick Facts.

## Decisions

- Give the author link a 44 px box inside the matching 44 px row in `travelFirstScreenLayout.ts`. Update the geometry lock in `ssg-skeletons.js` and keep the focus outline inside the row. The surrounding controls own their own space, so offset hit areas would overlap adjacent content.
- Size each actionable web category using the existing touch-target tokens in `QuickFacts.tsx`. Keep its label and filter value. Web action sizing and flexible wrapping accommodate longer labels without assigning tap area to static categories.
- Use the existing `mediaCaptionOverlay` token on the web counter, with the current light text. Over an entirely white image this gives 5.74:1. Keep the token change in the overlay so the photo layout, resource URLs, activation and focus behavior are stable.

## Risks / Trade-offs

- Rows grow where readers need to press them. Preserve the same vertical reservation across hydration and verify author/category actions at 390 and 1440, with focus and 200% zoom checks.
- Check the counter against three gallery frames and the slider/performance gates. SEO, analytics and article data require no migration. Roll back by reverting #3907's commit.
