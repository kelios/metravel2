## Context
Backend #5234 accepts protocol 2 and gates only addressed bundle/check-answer after rollout. Existing progress writes retain partial answers and server validates terminal credit.

## Decisions
Apply the capability at the first-party API send boundary on exact relative endpoint families, including auth retries. Interpret HTTP 426 only with the exact code and minimum protocol. An upgrade is not an offline success: suppress both durable fallback and stale query rendering; do not erase storage. In-progress step presents a recoverable action without accepting an answer. Persist raw draft before explicit reload or opening store, separately from accepted answers. Queue does not discard upgrade-blocked entries or schedule repeated retries in the same process.

## Risks / rollback
Do not introduce a global app gate or send capability to other origins. Preserve legacy server response semantics. Revert this client change to roll back source; do not enable server flags until actual signed versions and coordinated validation.
