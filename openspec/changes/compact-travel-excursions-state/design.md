## Context

The web partner iframe's existing width-dependent estimate enters normal flow before the frame has content. The article already wraps the excursion section in `TravelDetailsMeasuredFlow` to keep its following sections in place across height changes.

## Decisions

- Give the shared web widget an opt-in compact status for article excursions. Keep its original sizing policy for the quest consumers. The article slot remains available for intersection detection. The hidden iframe uses the estimate for its own viewport while loading and advertises no keyboard stop in that state.
- Treat a valid positive height message from the current iframe as readiness. The cross-origin load event only requests height because it can also fire on HTTP failure. A deadline from iframe mount settles a missing response and releases the frame. Check message origin, source, widget ID and finite positive height before exposing the frame. Separate widget URLs by React key to reset the attempt.
- Place the web Suspense boundary inside the anchored article section. Reuse its compact status for loading the widget module, awaiting the iframe and reporting an unavailable response. Send success growth through the existing measured leaf. Probing the partner with a second request would add third-party traffic and rely on cross-origin permissions. Dropping the whole section after failure would also remove its anchor.
- Reuse the excursion loading label, add the unavailable message in all five locales and announce state changes as a status. Use theme tokens for status text and retain the existing light surface for the actual partner document.

## Risks / Trade-offs

- A useful but silent partner document becomes unavailable after the deadline. The height message already drives integrations for the current widget. Verify real responses on both control articles.
- Success can grow the section after people start scrolling. Check the existing measured flow and article CLS at both widths with an ordinary response and an intentional delay.
- The iframe title, loading trigger, URL, native renderers and quest sizing retain their existing contract. SEO, data, auth and analytics need no migration. Roll back by reverting #3914's commit.
