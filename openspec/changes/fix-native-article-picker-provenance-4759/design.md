## Context

The accepted fc6 structural editor V3 and in-place native theme update are retained. The earlier #4759 d41e81b4 handoff is not available on the current checkout; this isolated replacement starts from the exact published source plus approved sixteen-card overlay. Prior source-only evidence is not substituted for new checks.

## Decisions

Reuse `getCatalogMatchScopeKey` and `uploadImage(..., undefined, {isCurrent})`, avoiding a parallel auth store or broad upload rewrite. Each source and actual Quill runtime carries non-secret origin IDs on both directions of the bridge; queued host commands are rejected by the receiver. React commits the lease before accepting events; retired sources/documents cannot start picker, edit, or save. One captured picker operation is eligible until cancellation, reload, scope invalidation or unmount. No pending result can be applied to a different document. Only known picker MIME/consistent filename fallback is accepted. Actual bytes remain the server's responsibility.

Rejected: guessing JPEG from a URI, accepting MIME without renaming the multipart filename, replaying upload after auth, and applying a stale numeric request to the latest callback. Risks: physical device reload ordering, OS filename/content metadata differences, verified owner remount and parent draft allocation contract. Rollback: revert task-scoped patch, not structural editor or prior theme source. Verify isolated Jest, TypeScript, actual Android/iOS device and known fixture bytes on authorized test environment before claiming Done.
