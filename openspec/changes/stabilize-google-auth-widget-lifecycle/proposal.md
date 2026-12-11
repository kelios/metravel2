## Why

#3869 found two Google Identity initializations on one SDK when navigating from login to registration. A blocked provider leaves the normal form available and needs a local explanation.

## What Changes

- Reuse the initialized widget client across the two web forms.
- Bind the credential callback to the active form and isolate SDK load and render failures.

## Capabilities

### New Capabilities

- `google-web-widget` — stabilizes Google Identity rendering within the web auth routes.

### Modified Capabilities

## Impact

- Platform impact — desktop web and mobile web.
- Localization impact — an explicit email-and-password alternative in all current locales.
- Existing app auth, OAuth endpoints, return paths, locale selection, consent and native providers retain their contracts.
- Local tests exercise deterministic SDK and failure behavior. Live acceptance uses the real widget without credentials.
