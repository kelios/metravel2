## Context

The pinned book.json fetch validates metadata bytes and identity against the
catalogue summary; archived place editions may omit kind. The metadata
function deliberately returns its immutable JSON unchanged. The style helper
previously checked an explicit places kind and therefore rejected exact legacy
siblings after the catalogue had accepted them.

## Goals / Non-Goals

Allow only explicit places or omitted/undefined kind for the already loaded
book, not explicit null, invalid kinds or quests. Catalogue summary candidates
continue requiring explicit places. No changes to book.json, family
classification, thematic exclusion, point matching, profile, preview
revision/digest, links or presentation.

## Decisions

Use a local boolean predicate for the reference/loaded book, rather than
normalizing all returned metadata or changing published contracts. Existing
helper and mounted comparison tests cover the exact regression as well as
negative family and integrity conditions.

## Risks / Trade-offs

A legacy kind is allowed only at this exact comparison boundary. The explicit
catalogue and existing metadata/source verification remain authoritative.
Actual four-image and same-stop link behavior requires guest web acceptance
after the normal release, not source tests alone.
