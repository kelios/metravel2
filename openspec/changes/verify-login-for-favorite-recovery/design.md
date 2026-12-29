## Context

The account probe in api/authIdentity.ts and process epochs in utils/verifiedOwnerSession.ts cannot distinguish a restart from another login of the same account. The server may reuse a Token.

## Goals / Non-Goals

Prove the installation, principal and exact login. Preserve identity checks, push unregister ordering, provider UX and ordinary authorization. Defer guest migration to #5228.

## Decisions

Only explicit issuance negotiates #5526. The installation survives logout. Web uses HttpOnly cookies and a nonsecret owner/login pair under a browser lock. Native uses strict SecureStore and the existing credential queue. A recovery lease checks the actual private response, stored binding and transition epoch, expiring on auth or tab changes. Require a fresh request on resume. Rotation preserves the binding.

On logout close recovery before asynchronous work. Keep logout available on double failure. Account deletion already confirms revocation.

Only explicit web logout may look up a missing browser mirror via GET /user/logout/session/. Require a matching owner and an exact login identifier or an explicit legacy null. For a legacy null, require an explicit legacy-cookie POST to the same route and an exact cleared_legacy_cookie receipt. This clears only the browser cookies and session, preserving a concurrent native login. Resolve a fresh logout even with a syntactically valid but stale mirror. Pin that exact target across retries. Do not retry a conflict as legacy logout. A storage change or a data-free BroadcastChannel notification invalidates other tabs' recovery leases and pending retries. A successful lookup can never unlock recovery.

During a failed sign-out retain an actionable, dismissible message in the web toast host. Invalidate the retry on an auth transition. Use the existing native confirmation or the in-place biometric gate on mobile.

## Risks / Trade-offs

Storage denial or a missing server prevents recovery. A delayed sign-out must never retry against a newer login. Legacy logout cannot prove specific revocation. Keep proof material out of diagnostics and JS browser storage.

## Migration Plan

Deploy #5526 first, verify web and native before activating #5228. Rollback disables private recovery. Retain the server's revocation state.
