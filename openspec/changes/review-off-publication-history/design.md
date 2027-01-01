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

## Unpublished local source after 4034fa5cc

The 1331488d3 and a143dcef2 commits have the same published parent. A timed-out dry run supplies no publication evidence. Authenticate the independent record, the pin-only difference, all objects added by these roots and their physical layout at the accepted parent. Replay these objects exactly once before calculating the next delta. Reject either root as a new candidate and reject any receipt or release directory for either commit, including dangling links. Preserve both registry observations.

Archive traversal may resolve historical descriptors before the full current verification. It cannot grant permission. On the same synchronous call, check the original binding again and establish the full current context before returning. Do not retain admission across calls. Reject changed inputs, expired evidence, unrelated objects or altered pack contents.

Rollback before push leaves 4034fa5cc active. Preserve the local evidence of any interruption. Require a new verified source before another trial.

## Pre-push stop after the dry build

Record the two successive local pairs separately at the same live anchor.
Recheck all four absent revisions before and after the current observation.
Count only the additional 31 objects after the earlier 276, including both
new commit objects. Authenticate the successful dry receipt separately from
the interrupted push. Preserve the same inspection window and resource
limits. The supervisor can select the existing four-worker Jest setting
for pre-push only. The signed-off scope and required test selection remain
identical. On a stop keep the evidence and restart with fresh observations.

## Concurrent budget reports during native verification

A status refresh can create and remove index.lock, changing the timestamps of
the Git directory while its index bytes stay identical. Read status with
optional locking disabled. Keep the full before/after directory comparison
and reject actual changes. Retain the failed test run as a separate third
pair of unpublished commits, including process samples, exact failing suite,
physical object inventory and evidence of absence for both commits. Only a
new complete run on the next candidate can pass the native gate.
