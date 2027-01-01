## Context

The last published release and the remote branch tip differ by one commit. A failed deployment left an additional busy object outside branch reachability.

## Goals / Non-Goals

Authenticate the difference and require fresh developer and independent evidence. General retries and automatic acceptance are out of scope.

## Decisions

Use a distinct schema and verified context. Pin the exact parent and prior, all 19 extra objects, the interrupted process receipt and both negative registry samples. Check path and mode changes relative to the branch tip. Compare assets and installed inputs to the published anchor. Reuse of the expired evidence or branch rewriting would lose these guarantees.

## Risks / Trade-offs

A second interruption requires a separate review. Missing evidence blocks release. Retain the active OFF release on any failure before publication. After publication use the standard rollback procedure and preserve all receipts.
