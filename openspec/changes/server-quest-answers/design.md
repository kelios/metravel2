## Context
The old adapter treats missing rules as free input. Server #4232 accepts public answer checks independently of its publication flag.
## Goals / Non-Goals
Support both payload generations across web and native. Flag activation and store releases require separate coordination.
## Decisions
Prefer answer_input over rules. Keep legacy matching for fresh keyed payloads while the flag is off to preserve accepted spellings. Separate numeric request IDs from progress keys. Separate a pending finish from authoritative completed.
## Risks / Trade-offs
Unconfirmed offline progress requires reconnection. Old installed clients can accept missing rules. Check spelling variants in five locales and invalidate old publications and caches before enabling the flag.
## Migration Plan
Ship the compatible reader first. Coordinate installed versions and content with #4232. Keep the flag off for client rollback.
