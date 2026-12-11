## Context

Google Identity maintains one page client and replaces its configuration on subsequent initialization. The application previously initialized whenever a component mounted, even when the previous route was retained.

## Decisions

Track the active client by SDK object and client ID. Its initialization installs a stable callback, whose recipient is the focused auth form. The same form owns its rendered DOM and clears it when deactivated. The existing language-specific script replacement still creates a fresh client. Report load and render errors inside the provider slot with the email-and-password alternative.

[Google Identity JavaScript API reference](https://developers.google.com/identity/gsi/web/reference/js-reference)

## Risks and rollback

Check login, registration, return addresses, the widget language, unavailable fallback, and unchanged form controls. Revert the widget coordination and fallback together to restore the previous component lifecycle.
