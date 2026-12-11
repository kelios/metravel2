## Context

The current More model builds one long primary list, appends account actions, and separates settings and legal documents with unlabeled dividers. Both header and dock share its renderer.

## Goals / Non-Goals

**Goals:** Improve wayfinding with three localized groups, keep signed-in features near the start, and place books first within the catalogs.

**Non-Goals:** Changes to link destinations, authorization, dock controls, desktop navigation, or consent.

## Decisions

Group the already defined entries in the More section builder and render heading semantics in the shared list. Keep the existing route and account models responsible for deciding which entries exist. A second menu or duplicated links would require separate focus behavior and could drift.

## Risks / Trade-offs

The added headings introduce vertical space. Use compact headings and retain the original scrolling and focus handling. Role and route tests cover entry preservation, and browser QA checks real navigation and focus after review.
