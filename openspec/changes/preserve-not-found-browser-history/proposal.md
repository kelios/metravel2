## Why

#3893 reproduced React #418 on desktop and mobile after visiting a real 404, opening Search through the page, reloading and pressing browser Back. The browser restored the missing address within the Search document. A separate document visit to Search returned to the true 404 without a hydration error.

## What Changes

- The web 404 recovery links use browser document navigation both before and after the application starts.
- Regression checks verify a real Search document response, reload and browser Back with zero hydration errors.

## Capabilities

### New Capabilities

- `not-found-document-history` — browser history for navigation between the generic 404 and the public catalogues.

### Modified Capabilities

## Impact

- Platform impact — desktop web and mobile web.
- Localization impact — existing recovery link labels in all current locales.
- Accessibility — preserve keyboard navigation, the existing landmarks and focus order.
- SEO and HTTP — preserve the true 404, noindex and catalogue destination paths.
- Native routing, APIs, permissions and analytics keep their existing contracts.
