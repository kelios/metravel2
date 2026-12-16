## Why

After an email request the quest gate opens again without a session. Submitting twice can invalidate the original link. The generic analytics bucket cannot distinguish recoverable failures.

## What Changes

- Keep quest guests on a neutral receipt with explicit sign-in and a password setup email action.
- Send one registration POST per attempt and report bounded failure reasons without personal data.

## Capabilities

### New Capabilities

### Modified Capabilities

- `email-auth-feedback` — registration acknowledgement and error classification.

## Impact

Shared registration form, existing registration and password reset clients, growth events, five translations and regression tests. No server, authentication mechanism or store release changes.
