## Why

After failed cleanup the same account ID can refer to a later login, exposing earlier private records.

## What Changes

- Verify recovery on every issuance path.
- Confirm retirement or revocation before acknowledging logout.

## Capabilities

### New Capabilities
- `login-recovery` — verify and retire the login owning a recoverable record.

### Modified Capabilities

None.

## Impact

#5527 uses #5526 on web, Android and iOS, with a retry message in five locales.
