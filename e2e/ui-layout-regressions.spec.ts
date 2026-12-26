import { test, expect } from './fixtures';
import {
  expectFullyInViewport,
  expectNoHorizontalScroll,
  expectNoOverlap,
  expectTopmostAtCenter,
} from './helpers/layoutAsserts';
import { installNoConsoleErrorsGuard } from './helpers/consoleGuards';
import { preacceptCookies, gotoWithRetry, waitForMainListRender } from './helpers/navigation';
import { getTravelsListPath } from './helpers/routes';
import { waitForMoreSheetController } from './helpers/chrome';

// Alias for backward compat within this file
const preacceptCookiesAndStabilize = preacceptCookies;

// Use shared helper
const waitForMainToRender = waitForMainListRender;

function getSearchLocator(page: any) {
  // Prefer accessibility label (stable across layouts). Fallback to web id.
  return page
    .getByRole('searchbox', { name: /^Поиск маршрутов(?:\.|$)/ })
    .or(page.getByRole('textbox', { name: /Поле поиска путешествий/i }))
    .or(page.locator('#search-input'));
}

test.describe('@perf UI layout regression guards (overlap/cutoff/viewport)', () => {
  const VIEWPORTS = [
    { name: 'mobile', width: 375, height: 667 },
    { name: 'tablet', width: 768, height: 1024 },
    { name: 'desktop', width: 1280, height: 800 },
  ] as const;

  async function waitForNonNullBoundingBox(locator: any, timeoutMs = 15_000, stepMs = 100) {
    const startedAt = Date.now();
    let last: any | null = null;
    while (Date.now() - startedAt < timeoutMs) {
      last = await locator.boundingBox();
      if (last) return last;
      await locator.page().waitForTimeout(stepMs);
    }
    return last;
  }

  test('Home hero: title does not overlap right card (desktop)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await preacceptCookiesAndStabilize(page);

    const guard = installNoConsoleErrorsGuard(page);
    await gotoWithRetry(page, '/');

    const hero = page.getByTestId('home-hero');
    await expect(hero).toBeVisible({ timeout: 30_000 });
    await expectNoHorizontalScroll(page);

    const title = page.getByTestId('home-hero-left-frame').getByText(/Куда поехать/i).first();
    await expect(title).toBeVisible({ timeout: 30_000 });

    const imageSlot = hero.getByRole('link').first();
    // RNW can render the node in a hidden state briefly; wait for stable layout instead.
    const imageBox = await waitForNonNullBoundingBox(imageSlot, 30_000, 150);
    expect(imageBox, 'home hero image slot must have a bounding box (visible in layout)').not.toBeNull();
    await expectNoOverlap(title, imageSlot, { labelA: 'home hero title', labelB: 'home hero image slot' });

    guard.assertNoErrorsContaining('6000ms timeout exceeded');
  });

  test('Home hero: mood chips do not overlap CTAs (mobile)', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 740 });
    await preacceptCookiesAndStabilize(page);

    const guard = installNoConsoleErrorsGuard(page);
    await gotoWithRetry(page, '/');

    const hero = page.getByTestId('home-hero');
    await expect(hero).toBeVisible({ timeout: 30_000 });
    await expectNoHorizontalScroll(page);

    const primaryCta = page.getByRole('button', { name: /Смотреть маршруты/i }).locator(':visible').first();
    await expect(primaryCta).toBeVisible({ timeout: 30_000 });

    // Chips are rendered on mobile web as pressables with aria-label "Идея поездки ...".
    const firstChip = page.getByRole('button', { name: /Идея поездки/i }).first();
    await expect(firstChip).toBeVisible({ timeout: 30_000 });

    const [ctaBox, chipBox] = await Promise.all([primaryCta.boundingBox(), firstChip.boundingBox()]);
    expect(ctaBox, 'primary CTA must have a bounding box').not.toBeNull();
    expect(chipBox, 'first mood chip must have a bounding box').not.toBeNull();
    if (ctaBox && chipBox) {
      expect(
        chipBox.y,
        `mood chips must start below CTAs (chipTop=${chipBox.y}, ctaBottom=${ctaBox.y + ctaBox.height})`
      ).toBeGreaterThanOrEqual(ctaBox.y + ctaBox.height - 1);
    }

    guard.assertNoErrorsContaining('6000ms timeout exceeded');
  });

  test('Home hero: compact web layout stacks CTAs without overflow', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await preacceptCookiesAndStabilize(page);

    const guard = installNoConsoleErrorsGuard(page);
    await gotoWithRetry(page, '/');

    const hero = page.getByTestId('home-hero');
    await expect(hero).toBeVisible({ timeout: 30_000 });
    await expectNoHorizontalScroll(page);

    const cta = page.getByRole('button', { name: /Смотреть маршруты/i }).locator(':visible').first();
    await expect(cta).toBeVisible({ timeout: 30_000 });

    const ctaBox = await cta.boundingBox();

    expect(ctaBox, 'hero CTA must have a bounding box').not.toBeNull();

    guard.assertNoErrorsContaining('6000ms timeout exceeded');
  });

  for (const vp of VIEWPORTS) {
    test(`no horizontal scroll + key elements not clipped (${vp.name})`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await preacceptCookiesAndStabilize(page);

      const guard = installNoConsoleErrorsGuard(page);
      await gotoWithRetry(page, getTravelsListPath());
      await waitForMainToRender(page);

      await expectNoHorizontalScroll(page);

      // Header should be present and on top.
      const header = page.locator('[data-testid="main-header"]:visible').first();
      await expect(header).toBeVisible({ timeout: 30_000 });
      await expectFullyInViewport(header, page, { label: 'main header', margin: 2 });

      // Search should be visible and clickable (not covered by some overlay).
      const search = getSearchLocator(page);
      await expect(search).toBeVisible({ timeout: 30_000 });
      await expectTopmostAtCenter(page, search, 'search input');

      // Footer: web "tablet" currently renders the mobile dock (see useResponsive/isTablet).
      // Therefore assert based on what is actually present.
      const dock = page.getByTestId('footer-dock-wrapper');
      if (await dock.isVisible().catch(() => false)) {
        await expect(dock).toBeVisible({ timeout: 30_000 });
        await dock.scrollIntoViewIfNeeded();
        await expectFullyInViewport(dock, page, { label: 'footer dock' });

        // Bottom gutter is only required when the dock is fixed over scrollable content.
        // On some web/tablet layouts it may be absent.
        const { dockHeight, gutterHeight, hasGutter } = await page.evaluate(() => {
          const dockEl = document.querySelector('[data-testid="footer-dock-measure"]') as HTMLElement | null;
          const gutterEl = document.querySelector('[data-testid="bottom-gutter"]') as HTMLElement | null;
          return {
            dockHeight: dockEl ? dockEl.offsetHeight : 0,
            gutterHeight: gutterEl ? gutterEl.offsetHeight : 0,
            hasGutter: !!gutterEl,
          };
        });
        expect(dockHeight, 'footer dock height should be measurable').toBeGreaterThan(0);
        if (hasGutter) {
          expect(gutterHeight, 'bottom gutter height should be measurable').toBeGreaterThan(0);
          expect(gutterHeight).toBeGreaterThanOrEqual(dockHeight - 1);
        }

        // Dock must not overlap the search bar (common z-index regression).
        await expectNoOverlap(dock, search, { labelA: 'footer dock', labelB: 'search input' });
      } else {
        const bar = page.getByTestId('footer-desktop-bar');
        const barVisible = await bar.isVisible({ timeout: 5_000 }).catch(() => false);
        if (barVisible) {
          await bar.scrollIntoViewIfNeeded();
          await expectFullyInViewport(bar, page, { label: 'footer desktop bar', margin: 2 });
        } else {
          test.info().annotations.push({
            type: 'note',
            description: `No footer dock/bar rendered for ${vp.name} at this scroll position.`,
          });
        }
      }

      // Travel cards: if any exist, first card must be fully visible in viewport after scrollIntoView.
      const cardLink = page.locator('[data-testid="travel-card-link"]').first();
      if ((await cardLink.count()) > 0) {
        await cardLink.scrollIntoViewIfNeeded();
        await expect(cardLink).toBeVisible();
        await expectFullyInViewport(cardLink, page, { label: 'first travel card' });
        await expectTopmostAtCenter(page, cardLink, 'first travel card');

        // Guard against right-edge clipping (card partially off-screen even if visible).
        const box = await cardLink.boundingBox();
        expect(box, 'first travel card must have a bounding box').not.toBeNull();
        if (box) {
          const viewportW = page.viewportSize()!.width;
          expect(
            box.x + box.width,
            `first travel card must not overflow viewport (right). right=${box.x + box.width}, viewportW=${viewportW}`
          ).toBeLessThanOrEqual(viewportW + 1);
        }
      }

      // Mobile/tablet dock: at the bottom of the list, the last card must not be covered by the fixed dock.
      if (await dock.isVisible().catch(() => false)) {
        const cards = page.locator('[data-testid="travel-card-link"]');
        const count = await cards.count();
        if (count > 0) {
          const last = cards.nth(count - 1);
          await last.scrollIntoViewIfNeeded();
          await expect(last).toBeVisible();
          await expectNoOverlap(dock, last, { labelA: 'footer dock', labelB: 'last travel card' });
        }
      }

      guard.assertNoErrorsContaining('6000ms timeout exceeded');
    });

    test(`menu does not cause overlap/cutoff when opened (${vp.name})`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await preacceptCookiesAndStabilize(page);

      await gotoWithRetry(page, getTravelsListPath());
      await waitForMainToRender(page);

      // Baseline: before opening menu there should be no horizontal overflow.
      await expectNoHorizontalScroll(page);

      const header = page.locator('[data-testid="main-header"]:visible').first();
      await expect(header).toBeVisible({ timeout: 30_000 });

      if (vp.name === 'desktop') {
        const before = await page.evaluate(() => {
          const docEl = document.documentElement;
          return {
            clientWidth: docEl?.clientWidth ?? 0,
            scrollWidth: docEl?.scrollWidth ?? 0,
          };
        });

        const accountMenu = page.locator('[data-testid="account-menu-anchor"]:visible').first();
        await expect(accountMenu).toBeVisible({ timeout: 30_000 });
        await accountMenu.hover().catch(() => null);
        await accountMenu.click();

        // Menu must not cover the trigger (account menu anchor).
        const webPanel = page.getByTestId('web-menu-panel');
        const menuOpened = await Promise.race([
          webPanel.waitFor({ state: 'visible', timeout: 10_000 }).then(() => 'panel').catch(() => null),
          page.getByRole('menuitem').first().waitFor({ state: 'visible', timeout: 10_000 }).then(() => 'item').catch(() => null),
        ]);

        if (menuOpened === 'panel' && (await webPanel.count()) > 0) {
          await expect(webPanel).toBeVisible({ timeout: 10_000 });
          const [anchorBox, panelBox] = await Promise.all([accountMenu.boundingBox(), webPanel.boundingBox()]);
          expect(anchorBox, 'account menu anchor must have a bounding box').not.toBeNull();
          expect(panelBox, 'web menu panel must have a bounding box').not.toBeNull();
          if (anchorBox && panelBox) {
            expect(
              panelBox.y,
              `web menu panel must start below account menu anchor (panelTop=${panelBox.y}, anchorBottom=${anchorBox.y + anchorBox.height})`
            ).toBeGreaterThanOrEqual(anchorBox.y + anchorBox.height - 1);
          }
        }

        // Opening account menu must not introduce horizontal scroll.
        await expectNoHorizontalScroll(page);

        const after = await page.evaluate(() => {
          const docEl = document.documentElement;
          return {
            clientWidth: docEl?.clientWidth ?? 0,
            scrollWidth: docEl?.scrollWidth ?? 0,
          };
        });

        expect(
          after.clientWidth,
          `AccountMenu open must not change documentElement.clientWidth (before=${before.clientWidth}, after=${after.clientWidth})`
        ).toBe(before.clientWidth);
        expect(
          after.scrollWidth,
          `AccountMenu open must not increase documentElement.scrollWidth (before=${before.scrollWidth}, after=${after.scrollWidth})`
        ).toBeLessThanOrEqual(before.scrollWidth);

        // Close by clicking outside.
        await page.mouse.click(10, 10);
        await expectNoHorizontalScroll(page);
        return;
      }

      // Stable testIDs: the header menu button opens the shared «Ещё» sheet (#2779).
      const burger = page.locator('[data-testid="mobile-menu-open"]:visible').first();
      const accountMenu = page.locator('[data-testid="account-menu-anchor"]:visible').first();
      await expect
        .poll(
          async () => {
            if (await burger.isVisible().catch(() => false)) return 'burger';
            if (await accountMenu.isVisible().catch(() => false)) return 'account';
            return 'none';
          },
          {
            message: 'mobile or account menu trigger should appear after header hydration',
            timeout: 30_000,
          },
        )
        .not.toBe('none');
      const hasMobileBurger = await burger.isVisible().catch(() => false);

      // Tablet can render desktop header variant depending on responsive breakpoints.
      // In that case validate menu behavior via the desktop account menu trigger.
      if (!hasMobileBurger) {
        await expect(accountMenu).toBeVisible({ timeout: 30_000 });
        await accountMenu.hover().catch(() => null);
        await accountMenu.click();

        const webPanel = page.getByTestId('web-menu-panel');
        const menuOpened = await Promise.race([
          webPanel.waitFor({ state: 'visible', timeout: 10_000 }).then(() => 'panel').catch(() => null),
          page.getByRole('menuitem').first().waitFor({ state: 'visible', timeout: 10_000 }).then(() => 'item').catch(() => null),
        ]);
        expect(menuOpened).toBeTruthy();
        await expectNoHorizontalScroll(page);

        await page.mouse.click(10, 10);
        await expectNoHorizontalScroll(page);
        return;
      }

      await waitForMoreSheetController(page);
      await burger.click();

      const overlay = page.getByTestId('footer-more-backdrop');
      const panel = page.getByTestId('footer-more-sheet');
      const close = page.getByTestId('footer-more-close');

      await expect(overlay).toBeVisible({ timeout: 10_000 });
      await expect(panel).toBeVisible({ timeout: 10_000 });
      await expect(close).toBeVisible({ timeout: 10_000 });

      // Opening menu must not introduce horizontal scroll.
      await expectNoHorizontalScroll(page);

      // A transformed sheet is visible to Playwright while it is still sliding in.
      // Wait for the open position before taking the viewport and hit-test snapshots.
      await expect(panel).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
      await expectFullyInViewport(close, page, { label: 'menu close button', margin: 2 });

      // The More sheet is a bounded vertical ScrollView: the first actual nav
      // link must be visible and clickable immediately, while later catalog
      // links may legitimately start below its fold. Playwright isVisible()
      // alone also returns true for elements clipped by a scroll container.
      const menuList = panel.getByTestId('footer-more-list');
      const firstMenuNav = menuList.locator('a[href][data-testid^="footer-more-item-"]').first();
      await expect(firstMenuNav).toBeVisible({ timeout: 10_000 });
      await expectFullyInViewport(firstMenuNav, page, { label: 'first menu nav item', margin: 2 });
      await expectTopmostAtCenter(page, firstMenuNav, 'first menu nav item');

      const menuNav = menuList.getByTestId('footer-more-item-travelsby');
      await expect(menuNav).toBeVisible({ timeout: 10_000 });
      const [beforeList, beforeNav, beforeScroll, beforeDocumentScroll] = await Promise.all([
        menuList.boundingBox(),
        menuNav.boundingBox(),
        menuList.evaluate(element => element.scrollTop),
        page.evaluate(() => ({ x: window.scrollX, y: window.scrollY })),
      ]);
      expect(beforeList, 'menu list must have a layout box').not.toBeNull();
      expect(beforeNav, 'menu nav item must have a layout box').not.toBeNull();
      await menuNav.scrollIntoViewIfNeeded();
      await expectFullyInViewport(menuNav, page, { label: 'menu nav item', margin: 2 });
      await expectTopmostAtCenter(page, menuNav, 'menu nav item');
      const [afterList, afterNav, afterScroll, afterDocumentScroll] = await Promise.all([
        menuList.boundingBox(),
        menuNav.boundingBox(),
        menuList.evaluate(element => element.scrollTop),
        page.evaluate(() => ({ x: window.scrollX, y: window.scrollY })),
      ]);
      expect(afterList, 'scrolled menu list must have a layout box').not.toBeNull();
      expect(afterNav, 'scrolled menu nav item must have a layout box').not.toBeNull();
      if (beforeList && beforeNav && afterList && afterNav) {
        expect(afterNav.y, 'menu nav item must be within the scrolled list (top)').toBeGreaterThanOrEqual(afterList.y - 2);
        expect(afterNav.y + afterNav.height, 'menu nav item must be within the scrolled list (bottom)').toBeLessThanOrEqual(afterList.y + afterList.height + 2);
        if (beforeNav.y < beforeList.y - 2 || beforeNav.y + beforeNav.height > beforeList.y + beforeList.height + 2) {
          expect(afterScroll, 'reaching a clipped nav item must scroll the menu list').not.toBe(beforeScroll);
        }
      }
      expect(afterDocumentScroll, 'menu list scrolling must not scroll the page').toEqual(beforeDocumentScroll);
      await expectNoHorizontalScroll(page);

      // When menu is open, it must be topmost (not behind content).
      await expectTopmostAtCenter(page, close, 'menu close button');

      // And the header should not be visually covered by footer (rare but happens with fixed/sticky stacks).
      const footerDock = page.getByTestId('footer-dock-wrapper');
      if (await footerDock.isVisible().catch(() => false)) {
        await expectNoOverlap(footerDock, header, { labelA: 'footer dock', labelB: 'header' });
      }

      // Close menu and ensure search is clickable again.
      await close.click();
      await expect(overlay).toHaveCount(0);
      const search = getSearchLocator(page);
      await expect(search).toBeVisible({ timeout: 30_000 });
      await expectTopmostAtCenter(page, search, 'search input after closing menu');

      await expectNoHorizontalScroll(page);
    });
  }
});
