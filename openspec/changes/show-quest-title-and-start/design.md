## Context

The mobile screen header owns the quest heading and uses a single-line slot. The intro already owns the start location, guest allowance and start actions.

## Goals / Non-Goals

Show the complete title on web, keep the compact chrome geometry, and preserve the route and start controls. Keep the current content, API and guest rules.

## Decisions

The intro owns the level-one heading on mobile web. The existing screen-row title becomes its compact label for that state. Other steps retain the current screen heading. The desktop sidebar retains its heading and allows long text to wrap. Reuse the theme media-caption overlay for desktop cover titles and a directional Feather arrow for the web card action.

## Risks / Trade-offs

A title in the main content takes vertical space in the first view. Keeping it in the document flow leaves the short-screen route navigation reachable. The visible title and screen-row label have different roles.
