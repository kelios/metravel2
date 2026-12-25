## Why
#5236 prepares the web and native client before the coordinated #4318 protection rollout. Previously an upgrade response could be interpreted as offline data or permanent queue rejection.

## What Changes
Send the protocol capability on addressed quest bundle, answer and progress endpoints; classify exact upgrade response; keep progress/drafts; show an update action scoped to quests. Existing legacy server mode remains supported. No server flag, build, submission or release.

## Capabilities

### New Capabilities
- `quest-client-protocol`: protocol negotiation and safe upgrade recovery.

## Impact
Shared web/native quest transport, state, queue and locale-owned UI; backend #5234 and release #4318.
