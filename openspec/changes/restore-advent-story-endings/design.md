## Context

The door sheet limits previously completed tasks to a completion state and the story keeps its current scene only in the component.

## Goals / Non-Goals

Restore the current story for both web account states. Leave the Advent game data, native screen, and credit contract unchanged.

## Decisions

Use a separate localStorage value containing only the ending scene ID and scope the key by owner, campaign, door and region. Resolve the saved ID against the current story at render. An absent, invalid or unavailable value opens the original choices. A valid ending remains readable after reopening. Keep completion calls limited to the first finish and show the existing guest explanation alongside the story.

## Risks / Trade-offs

Storage can be unavailable or cleared. In that case the reader can still replay from the first scene. Older progress records need no migration.
