## Context

The web screen boundary keeps inactive tabs mounted and hidden. On the three affected routes the active content starts without a semantic main. The desktop header links and mobile dock already have distinct responsive owners.

## Decisions

Give the existing active boundary a main role with a column flex box on Home, Search and the Belarus catalogue. A stable element type preserves tab state. The flex box gives the landmark an accessible box. The existing skip targets remain independent. Apply the localized navigation name to the specific regions that own the desktop links and mobile dock.

## Risks and rollback

Check Home, Search, Belarus catalogue and article at 390 and 1440 px, including active and retained tabs, skip targets, and visible navigation. Confirm with real VoiceOver separately. Revert the route allowlist and navigation roles together if the responsive layout regresses.
