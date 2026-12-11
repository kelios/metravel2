## Context

The web partner iframe's existing width-dependent estimate enters normal flow before the frame has content. The first compact version moved the height reservation to readiness. The resulting 922–940 px of growth moved visible following content in production even inside `TravelDetailsMeasuredFlow`.

## Decisions

- Give the shared web widget an opt-in compact status for article excursions. Keep its original sizing policy for the quest consumers. The article owns a responsive preview footprint of 208–324 px around the widget module boundary. Loading and unavailable statuses fill this footprint and give the hidden iframe no keyboard stop.
- Treat a valid positive height message from the current iframe as readiness. The cross-origin load event only requests height because it can also fire on HTTP failure. A deadline from iframe mount settles a missing response and releases the frame. Check message origin, source, widget ID and finite positive height before exposing the frame. Separate widget URLs by React key to reset the attempt.
- Place the web Suspense boundary inside the anchored article section. Reuse its compact status for loading the widget module, awaiting the iframe and reporting an unavailable response. Once ready, let the iframe fill its measured content height inside the same bounded, focusable scroll region. This makes the complete offers reachable without depending on overflow rules inside the cross-origin document. Expanding the entire iframe on readiness already produced live layout shifts. Reserving its full height up front would reproduce the blank section.
- Reuse the excursion loading label, add the unavailable message in all five locales and announce state changes as a status. Use theme tokens for status text and retain the existing light surface for the actual partner document.

## Risks / Trade-offs

- A useful but silent partner document becomes unavailable after the deadline. The height message already drives integrations for the current widget. Verify real responses on both control articles.
- Check the preview and following content in all states at both widths. Verify touch and keyboard access through the last offer and that vertical scrolling can continue into the article.
- The iframe title, loading trigger, URL, native renderers and quest sizing retain their existing contract. SEO, data, auth and analytics need no migration. Roll back by reverting #3914's commit.
