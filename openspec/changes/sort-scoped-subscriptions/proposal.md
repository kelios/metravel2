## Why

The subscription screen needs server-wide order and a clearly scoped recent-publication filter rather than sorting the first loaded page.

## What Changes

- Opt the dedicated subscriptions route into the deployed compact subscription ordering contract.
- Display default, latest-publication and name order, plus a fixed 30-day UTC publications filter.
- Retire private rows and stale actions on an owner transition or authoritative access refusal.

## Impact

- Affected specs: social-subscriptions
- Affected code: dedicated subscriptions screen, scoped transport/query, optional controls, shared owner-specific invalidation, five locale resources.
- No backend or legacy subscriber/profile request changes.
