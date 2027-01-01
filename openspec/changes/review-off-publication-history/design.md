## Context

The earlier published OFF revisions use distinct historical verifiers. Their accepted bytes and the original install remain immutable.

## Goals / Non-Goals

Support repeated updates with a reviewed list of pins. Keep the existing audit, identity, registry and publication requirements. No automatic enrollment and no assistant activation.

## Decisions

The prior published tree is the source of every prefix and reference. Each record links the direct parent, held source, final tree, archived client, publication and physical capture. The first new record is anchored at the reviewed descriptor for 5a018a00a. The complete sequence is checked before allocator replay in chronological order. No environment setting selects the roster, a custom trust root or a weaker route.

A closure-private verifier authenticates live facts only after a fresh owner observation and independent review. History can attest a prior marker but cannot issue a current-source authorization. The earlier verifier remains available for releases using its exact schema.

## Risks / Trade-offs

Verification time increases with history length. The existing policy-history limit still applies. Any missing private bytes, extra physical Git object, changed locked dependency, mismatched parent or expired review stops publication. The release worktree is reserved for the final reviewed package.

## Migration Plan

Preserve the accepted archive, exact logs and independent receipts. Bind the reference and both mode files, then compute the policy fingerprint. Publish only after pre-push, CI and a production build on the final revision. On failure retain the last published revision and the full history of the attempt.
