## Why

During the December 10 checks for #3909, a 3.5-second delay or controlled 503 left 1040–1244 px of blank space under Excursions on eligible articles. Ticket #3914 covers the site's response to those states.

## What Changes

- Show a compact, localized status while the article's partner offers are loading and when the request cannot complete.
- Keep the article heading and anchor available during loading and failure. Show the real offers after a successful response and preserve the reader's scroll position.

## Capabilities

### New Capabilities

### Modified Capabilities

- `travel-deferred-flow-stability` gains a requirement for compact pending and unavailable excursion states.

## Impact

- Platform impact — desktop web and mobile web. Existing Android, iOS and quest widget presentation is preserved.
- Localization impact — all current locales. Status text is app-owned.
- Dependencies — the existing partner iframe and its height message. The external request URL, SEO, analytics and article data contracts stay as they are.
- Fallback policy — a short status in the article. Request interception is used only for delayed and 503 checks. Normal and unsupported-country checks use live public articles.
- Out of scope — partner policy, offer content, country eligibility and extra external requests.
- Open questions — none affecting implementation.
