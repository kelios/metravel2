## Context

ProfileOverviewTab renders awards. ProfileScreen guests see only an invitation. The games list omits bindings. The backend counts unique targets in games/services/passport.py.

## Goals / Non-Goals

Show the owner's passport and three achievement metrics. Badge awards and thresholds belong to AchievementEngine. No public profile changes or new progress fields.

## Decisions

Use useGameProgressOwner and the existing per-owner store. Cache only public binding metadata on the device, resolve missing details for completed activities. Derive stamps instead of persisting an award counter. Use firstCompletedAt, travel/place keys, route task IDs and a daily UTC limit of three. Explicit completion is separate from print. Share totals and a public games link only.

## Risks / Trade-offs

Missing bindings cannot prove a stamp. Preserve known bindings offline. Route marks on other devices depend on #4432. Revert the UI and calculation together without migrating progress. Verify Jest, lint, i18n, eager web, Playwright profile at 390 then 1440 and A5 output.
