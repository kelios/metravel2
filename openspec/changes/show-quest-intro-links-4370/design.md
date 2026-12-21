## Context

The public detail document already has ordered, localized links. The regular screen replaces that document during hydration. Backend #4375 accepts optional section kinds.

## Goals / Non-Goals

Preserve intro links across hydration and web navigation. Leave the finale, native UI and catalog queries unchanged.

## Decisions

- Tag detail sections in `scripts/lib/questWebProjection.js`. Classify safe paths while `utils/questPublicPage.js` validates the page. A duplicate list in the backend would risk drift. Localized headings cannot identify sections.
- Pass grouped links through `QuestPublicLoaderScreen.web.tsx` to the wizard within the current route. Render immediately after the reading content. Keep the existing side rail at 1600 px and up.
- Check link parity and analytics in Jest and verify order on mobile web then desktop web using Playwright.

## Risks / Trade-offs

The previous builder has no kinds. Show no links or placeholder for those pages. Keep the server validator out of the web client. Restore the preceding SSR pair to roll back.
