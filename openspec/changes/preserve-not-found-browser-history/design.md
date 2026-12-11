## Context

On production, an Expo Link opened Search inside the 404 history document. After Search reloaded, early browser Back selected the missing address but kept the Search document, so the first React route diverged from that document. Opening Search as a new document returned to the actual 404 in the same recorded A/B scenario.

## Decisions

The web recovery row in `components/screens/NotFoundContent.tsx` uses React Native Web anchors without router interception. The browser owns document requests and history for these three existing destinations. The shared document markup, theme, link sizing and SEO remain in the same screen.

## Risks and rollback

Check both browser widths, all links and the reload-to-Back sequence. If reverting the anchor change, use the same production comparison because the static export alone does not reproduce the original failure. No data migration or server change is needed.
