## Why

#3913 measures a large height difference between the generic card placeholder and the home FAQ after loading. The resulting scroll shift can move content the visitor is reading.

## What Changes

- Give the deferred web FAQ a responsive reserve sized for its initial content.
- Preserve the loading trigger and the eager Home JavaScript budget.

## Capabilities

### New Capabilities

- `home-faq-reserve` — stabilizes the FAQ area before its deferred content arrives.

### Modified Capabilities

## Impact

- Platform impact — mobile and desktop web.
- Localization impact — existing questions, answers and translations remain available.
- The decorative placeholder is outside the tab order. Existing FAQ controls, data, SEO and analytics retain their contracts.
- Browser acceptance uses the live home and verifies scroll CLS and asset size.
