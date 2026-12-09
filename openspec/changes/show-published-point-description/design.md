## Context
Catalog link can open a synthetic map marker while the actual group uses a different article point as its representative. Coordinate matching cannot determine the correct text.

## Goals / Non-Goals
Keep descriptions tied to the exact visible point. Do not copy route prose, invitations or translations from another point.

## Decisions
An additive source summary carries original text and optional approved translations. For catalog deep links the URL carries numeric source ID, not text, and the server validates it against the anchor point. The visitor's selected locale picks a supplied translation, otherwise the original. Existing deep links and older servers show no unsupported text; existing actions stay intact.

## Risks / Trade-offs
Only a deep-linked popup triggers the bounded exact lookup; normal marker popups reuse existing source metadata. A missing, private or mismatched point stays blank. Metadata does not affect the native layout.
