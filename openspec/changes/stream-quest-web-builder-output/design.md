## Context

The public projector already emits validated pages by cohort. Both entry points call scripts/lib/questWebProjectionCli.js.

## Goals / Non-Goals

**Goals:** Bound the private stream by locale and discovery and keep the original encoding of each page.
**Non-Goals:** Changes to the projection, translation logic, input budget or public API.

## Decisions

Use the existing projectQuestWeb callback and count UTF-8 bytes before each write. RU landings share the RU detail budget. Keep the legacy writer and receipt for default consumers. Raising a common limit would leave the worker reading a whole document. Verify both modes with focused Jest tests and a packaged builder. The backend consumer and production memory and capacity checks belong to area=back #4202.

## Risks / Trade-offs

A mixed deployment can break parsing. Deploy the builder first, verify the pinned digest, then let #4202 request the stream. Roll back the worker first while the legacy document fits. Unknown modes fail closed. No UI runtime behavior changes.
