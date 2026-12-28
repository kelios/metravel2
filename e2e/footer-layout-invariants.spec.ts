import { test, expect } from './fixtures';
import { installNoConsoleErrorsGuard } from './helpers/consoleGuards';
import { preacceptCookies, gotoWithRetry, assertNoHorizontalScroll } from './helpers/navigation';
import { getTravelsListPath } from './helpers/routes';
import { seedNecessaryConsent } from './helpers/storage';
import { viewportProfile } from './helpers/mobileProfile';
import { waitForMoreSheetController } from './helpers/chrome';
import { LOCALE_PREFERENCE_STORAGE_KEY } from '../i18n/localeStorage';
import { SUPPORTED_LOCALES } from '../i18n/config';

// Alias for backward compat within this file
const preacceptCookiesAndStabilize = preacceptCookies;

async function waitForNonNullBoundingBoxes(
  page: any,
  locators: any[],
  opts?: { timeoutMs?: number; stepMs?: number; label?: string }
): Promise<(any | null)[]> {
  const timeoutMs = opts?.timeoutMs ?? 5_000;
  const stepMs = opts?.stepMs ?? 100;
  const startedAt = Date.now();
  let last: (any | null)[] = [];

  while (Date.now() - startedAt < timeoutMs) {
    last = await Promise.all(locators.map((l) => l.boundingBox()));
    if (last.every((b) => b != null)) return last;
    await page.waitForTimeout(stepMs);
  }

  // Return the last sample so the caller can craft a helpful assertion message.
  return last;
}

type DesktopBarFrame = { height: number; rows: number; year: string; lang: string };

// Геометрия панели: высота и число различных строк пунктов (по top, допуск 2 px).
const readDesktopBarFrame = () => {
  const bar = document.querySelector<HTMLElement>('[data-testid="footer-desktop-bar"]');
  if (!bar) return null;
  const tops: number[] = [];
  for (const item of bar.querySelectorAll('[data-testid^="footer-item-"]')) {
    const top = item.getBoundingClientRect().top;
    if (!tops.some((known) => Math.abs(known - top) <= 2)) tops.push(top);
  }
  return {
    height: bar.getBoundingClientRect().height,
    rows: tops.length,
    year: /2020–(\d{4})/.exec(bar.textContent ?? '')?.[1] ?? '',
    lang: document.documentElement.lang,
  };
};

test.describe('@perf Footer layout invariants (web)', () => {
  // #3851: на 1280 панель переносилась в две строки после гидратации (год копирайта
  // появлялся только в React, #3489; с #69 год в первом HTML) — CLS 0,0106 в CI.
  // Плюс ряд RU был впритык ширине 1280. Статический кадр всегда
  // русский; в каждой локали гидратированная панель обязана остаться одной строкой
  // той же высоты, что статический кадр.
  test('1280: desktop bar keeps its static-frame height after hydration in every locale', async ({ browser, baseURL }) => {
    test.setTimeout(180_000);
    const openFrame = async (locale: string, hydrate: boolean): Promise<DesktopBarFrame> => {
      const context = await browser.newContext({ baseURL, ...viewportProfile({ width: 1280, height: 800 }, false) });
      try {
        await context.addInitScript(seedNecessaryConsent);
        await context.addInitScript(({ key, value }) => {
          try { window.localStorage.setItem(key, value); } catch { /* ignore */ }
        }, {
          key: LOCALE_PREFERENCE_STORAGE_KEY,
          value: JSON.stringify({ version: 1, mode: 'explicit', locale }),
        });
        const page = await context.newPage();
        // Статический кадр: чанки приложения не исполняются.
        if (!hydrate) await page.route('**/_expo/static/js/**', (route) => route.abort());
        await gotoWithRetry(page, getTravelsListPath());
        await expect(page.getByTestId('footer-desktop-bar')).toBeVisible({ timeout: 30_000 });
        if (hydrate) {
          await page.waitForFunction(
            (expected) => document.documentElement.classList.contains('app-hydrated') &&
              document.documentElement.lang === expected,
            locale,
            { timeout: 30_000 },
          );
        }
        const frame = await page.evaluate(readDesktopBarFrame);
        expect(frame, 'desktop bar is measurable').not.toBeNull();
        return frame!;
      } finally {
        await context.close();
      }
    };

    const staticFrame = await openFrame('ru', false);
    expect(staticFrame.year, 'the static frame already carries the year (#69 removed the hydration gate)').toMatch(/^\d{4}$/);
    expect(staticFrame.rows, `static desktop bar is one row (${JSON.stringify(staticFrame)})`).toBe(1);
    for (const locale of SUPPORTED_LOCALES) {
      const hydrated = await openFrame(locale, true);
      expect(hydrated.rows, `${locale}: hydrated desktop bar is one row (${JSON.stringify(hydrated)})`).toBe(1);
      expect(
        Math.abs(hydrated.height - staticFrame.height),
        `${locale}: desktop bar height static=${staticFrame.height} hydrated=${hydrated.height}`,
      ).toBeLessThanOrEqual(1);
    }
  });

  test('1280 desktop skips the narrow controller; 1279 resize preserves real More keyboard behavior', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await preacceptCookies(page);
    const footerRequests: string[] = [];
    page.on('request', request => {
      if (/\/_expo\/static\/js\/web\/Footer-[a-f0-9]+\.js(?:\?|$)/.test(request.url())) footerRequests.push(request.url());
    });
    await gotoWithRetry(page, getTravelsListPath());
    await expect(page.getByTestId('footer-desktop-bar')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('html')).toHaveClass(/\bapp-hydrated\b/, { timeout: 30_000 });
    await page.waitForLoadState('networkidle');
    await expect(page.getByTestId('footer-more-controller')).toHaveCount(0);
    await expect(page.locator('body[data-footer-more-ready]')).toHaveCount(0);
    expect(footerRequests).toEqual([]);

    const narrow = async () => {
      await page.setViewportSize({ width: 1279, height: 900 });
      await expect(page.getByTestId('footer-desktop-bar')).toBeHidden();
      await waitForMoreSheetController(page);
      const trigger = page.getByTestId('footer-item-more');
      await expect(trigger).toBeVisible();
      await trigger.focus();
      await trigger.press('Enter');
      const sheet = page.getByTestId('footer-more-sheet');
      await expect(sheet).toBeVisible();
      await expect(sheet.getByRole('button', { name: 'Закрыть' })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(sheet).toBeHidden();
      await expect(trigger).toBeFocused();
    };
    await narrow();
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(page.getByTestId('footer-desktop-bar')).toBeVisible();
    await expect(page.getByTestId('footer-more-controller')).toHaveCount(0);
    await expect(page.locator('body[data-footer-more-ready]')).toHaveCount(0);
    await narrow();
  });

  test('initial load: footer height does not jump during the first second', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await preacceptCookiesAndStabilize(page);

    const guard = installNoConsoleErrorsGuard(page);

    await gotoWithRetry(page, getTravelsListPath());

    const desktopBar = page.getByTestId('footer-desktop-bar');
    await expect(desktopBar).toBeVisible({ timeout: 30_000 });

    // Sample height multiple times right after navigation.
    // This catches transient layout shifts (first frame vs settled state).
    const heights: number[] = [];
    for (let i = 0; i < 10; i++) {
       
      const h = await desktopBar.boundingBox().then((b) => (b ? b.height : 0));
      heights.push(h);
       
      await page.waitForTimeout(100);
    }

    const maxH = Math.max(...heights);
    const minH = Math.min(...heights);

    // Allow minor subpixel fluctuations, but not a real jump.
    expect(
      maxH - minH,
      `footer height must be stable during initial load (min=${minH}px max=${maxH}px samples=${heights.join(',')})`
    ).toBeLessThanOrEqual(6);

    guard.assertNoErrorsContaining('6000ms timeout exceeded');
  });

  test('desktop: footer renders within viewport and does not create horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await preacceptCookiesAndStabilize(page);

    const guard = installNoConsoleErrorsGuard(page);

    await gotoWithRetry(page, getTravelsListPath());

    await assertNoHorizontalScroll(page);

    const desktopBar = page.getByTestId('footer-desktop-bar');
    await expect(desktopBar).toBeVisible({ timeout: 30_000 });

    const desktopItems = desktopBar.locator('[data-testid^="footer-item-"]');

    // Stroboscopic guard: within the first second, footer must not become a tall vertical list.
    // This catches layout that persists long enough to be visible to users.
    for (let i = 0; i < 10; i++) {
       
      const h = await desktopBar.boundingBox().then((b) => (b ? b.height : 0));
      expect(h, `desktop footer must not be tall (height=${h}px, sample=${i})`).toBeLessThanOrEqual(140);
       
      await page.waitForTimeout(100);
    }

    const desktopCount = await desktopItems.count();
    expect(desktopCount, 'expected at least 2 items in desktop footer').toBeGreaterThanOrEqual(2);
    const [d0, d1] = await Promise.all([desktopItems.nth(0).boundingBox(), desktopItems.nth(1).boundingBox()]);
    expect(d0, 'expected first desktop footer item to have a bounding box').not.toBeNull();
    expect(d1, 'expected second desktop footer item to have a bounding box').not.toBeNull();
    if (d0 && d1) {
      const yDiff = Math.abs(d0.y - d1.y);
      expect(yDiff, `desktop footer items must be on the same row (yDiff=${yDiff}px)`).toBeLessThanOrEqual(8);
    }

    // Desktop footer contains the copyright text.
    const footerCopy = desktopBar.getByText(/©\s*MeTravel/i);
    await expect(footerCopy).toBeVisible({ timeout: 30_000 });

    // Icons must be rendered (no missing-glyph placeholder squares).
    await expect(page.locator('text=□')).toHaveCount(0);

    guard.assertNoErrorsContaining('6000ms timeout exceeded');

    const copyBox = await footerCopy.boundingBox();
    expect(copyBox, 'expected footer copyright to have a bounding box').not.toBeNull();
    if (copyBox) {
      const viewportW = page.viewportSize()!.width;
      expect(copyBox.x, 'footer should not start off-screen (left)').toBeGreaterThanOrEqual(-1);
      expect(copyBox.x + copyBox.width, 'footer should not overflow viewport (right)').toBeLessThanOrEqual(viewportW + 1);
    }

    // Root keeps both responsive shells mounted; desktop must hide the mobile dock.
    await expect(page.getByTestId('footer-dock-wrapper')).toHaveCount(1);
    await expect(page.getByTestId('footer-dock-wrapper')).toBeHidden();
  });

  test('desktop: consent banner does not push footer over page content', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript(() => {
      window.localStorage.removeItem('metravel_consent_v1');
    });

    const guard = installNoConsoleErrorsGuard(page);

    await gotoWithRetry(page, '/');

    const desktopBar = page.getByTestId('footer-desktop-bar');
    const consentBanner = page.getByTestId('consent-banner');
    await expect(desktopBar).toBeVisible({ timeout: 30_000 });
    await expect(consentBanner).toBeVisible({ timeout: 30_000 });

    const [footerBox, consentBox] = await Promise.all([
      desktopBar.boundingBox(),
      consentBanner.boundingBox(),
    ]);
    expect(footerBox, 'desktop footer must have a bounding box').not.toBeNull();
    expect(consentBox, 'consent banner must have a bounding box').not.toBeNull();

    if (footerBox && consentBox) {
      const viewportH = page.viewportSize()!.height;
      expect(
        footerBox.y + footerBox.height,
        `desktop footer should remain pinned to viewport bottom instead of being pushed into content`
      ).toBeGreaterThanOrEqual(viewportH - 1);
      expect(
        consentBox.y + consentBox.height,
        `consent banner must sit above the desktop footer`
      ).toBeLessThanOrEqual(footerBox.y - 8);
    }

    guard.assertNoErrorsContaining('6000ms timeout exceeded');
  });

  test('mobile: dock renders within viewport and does not create horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await preacceptCookiesAndStabilize(page);

    const guard = installNoConsoleErrorsGuard(page);

    await gotoWithRetry(page, getTravelsListPath());

    await assertNoHorizontalScroll(page);

    const dock = page.getByTestId('footer-dock-wrapper');
    await expect(dock).toBeVisible({ timeout: 30_000 });

    // Stroboscopic guard: dock must never become tall (half-screen regression).
    for (let i = 0; i < 10; i++) {
       
      await expect(page.getByTestId('footer-desktop-bar')).toHaveCount(1);
      await expect(page.getByTestId('footer-desktop-bar')).toBeHidden();

       
      const h = await dock.boundingBox().then((b) => (b ? b.height : 0));
      expect(h, `dock must be compact (height=${h}px, sample=${i})`).toBeLessThanOrEqual(120);
       
      await page.waitForTimeout(100);
    }

    // Dock must be a single-row compact nav (not a vertical list).
    // Prefer stable testids, but also allow role-based targets as fallback for RNW variants.
    const dockCandidates = dock.locator('[data-testid^="footer-item-"], [role="link"], [role="button"]');
    const visibleBoxes = await dockCandidates.evaluateAll((els) =>
      els
        .map((el) => {
          const rect = el.getBoundingClientRect();
          const style = window.getComputedStyle(el as Element);
          return {
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
            visible:
              rect.width > 0 &&
              rect.height > 0 &&
              style.display !== 'none' &&
              style.visibility !== 'hidden' &&
              style.opacity !== '0',
          };
        })
        .filter((item) => item.visible)
    );
    const cnt = visibleBoxes.length;
    expect(cnt, 'expected at least 2 interactive items in the dock').toBeGreaterThanOrEqual(2);
    const [b0, b1] = [visibleBoxes[0], visibleBoxes[1]];
    expect(b0, 'expected first dock item to have a bounding box').not.toBeNull();
    expect(b1, 'expected second dock item to have a bounding box').not.toBeNull();
    if (b0 && b1) {
      const yDiff = Math.abs(b0.y - b1.y);
      expect(yDiff, `dock items must be on the same row (yDiff=${yDiff}px)`).toBeLessThanOrEqual(8);
    }

    const dockMeasure = page.getByTestId('footer-dock-measure');
    await expect(dockMeasure).toBeVisible({ timeout: 30_000 });

    const dockVar = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--mt-dock-h').trim());
    expect(dockVar, 'mobile dock reserve is the CSS variable').not.toBe('');
    expect(dockVar).not.toBe('0px');

    // Icons must be rendered (no missing-glyph placeholder squares).
    await expect(page.locator('text=□')).toHaveCount(0);

    const dockBox = await dock.boundingBox();
    expect(dockBox, 'expected dock wrapper to have a bounding box').not.toBeNull();
    if (dockBox) {
      const viewportW = page.viewportSize()!.width;
      expect(dockBox.x, 'dock should align to the left edge').toBeGreaterThanOrEqual(-1);
      expect(dockBox.x + dockBox.width, 'dock should not overflow viewport (right)').toBeLessThanOrEqual(viewportW + 1);
    }

    guard.assertNoErrorsContaining('6000ms timeout exceeded');
  });

  test('breakpoint: web-mobile dock stays horizontal around 768px', async ({ page }) => {
    const guard = installNoConsoleErrorsGuard(page);

    const widths = [740, 767];
    for (const w of widths) {
      await page.setViewportSize({ width: w, height: 844 });
      await preacceptCookiesAndStabilize(page);
      await gotoWithRetry(page, getTravelsListPath());

      const dock = page.getByTestId('footer-dock-wrapper');
      await expect(dock).toBeVisible({ timeout: 30_000 });
      for (let i = 0; i < 10; i++) {
         
        await expect(page.getByTestId('footer-desktop-bar')).toHaveCount(1);
        await expect(page.getByTestId('footer-desktop-bar')).toBeHidden();

         
        const h = await dock.boundingBox().then((b) => (b ? b.height : 0));
        expect(h, `dock must be compact at width=${w} (height=${h}px, sample=${i})`).toBeLessThanOrEqual(120);
         
        await page.waitForTimeout(100);
      }

      const items = dock.locator('[data-testid^="footer-item-"]');
      const count = await items.count();
      expect(count, `expected at least 3 footer items at width=${w}`).toBeGreaterThanOrEqual(3);

      // Bounding box is null when element is detached/hidden. Wait for stable rendering.
      for (const idx of [0, 1, 2]) {
        const item = items.nth(idx);
        await item.scrollIntoViewIfNeeded().catch(() => null);
        await expect(item).toBeVisible({ timeout: 10_000 });
      }

      const [b0, b1, b2] = await waitForNonNullBoundingBoxes(
        page,
        [items.nth(0), items.nth(1), items.nth(2)],
        { timeoutMs: 10_000, stepMs: 100, label: `footer items width=${w}` }
      );
      expect(b0, `expected footer item[0] to have a bounding box at width=${w}`).not.toBeNull();
      expect(b1, `expected footer item[1] to have a bounding box at width=${w}`).not.toBeNull();
      expect(b2, `expected footer item[2] to have a bounding box at width=${w}`).not.toBeNull();
      if (b0 && b1 && b2) {
        const yDiff01 = Math.abs(b0.y - b1.y);
        const yDiff02 = Math.abs(b0.y - b2.y);
        expect(Math.max(yDiff01, yDiff02), `dock items must be on one row at width=${w} (yDiff=${Math.max(yDiff01, yDiff02)}px)`).toBeLessThanOrEqual(10);
      }

      // Icons must be rendered (no missing-glyph placeholder squares).
      await expect(page.locator('text=□')).toHaveCount(0);

      guard.assertNoErrorsContaining('6000ms timeout exceeded');
    }
  });

  test('mobile: dock reserve variable is set and the in-flow gutter is gone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await preacceptCookiesAndStabilize(page);

    await gotoWithRetry(page, getTravelsListPath());

    const dock = page.getByTestId('footer-dock-measure');
    await expect(dock).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('bottom-gutter')).toHaveCount(0);

    const dockVar = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--mt-dock-h').trim());
    expect(dockVar).not.toBe('');
    expect(dockVar).not.toBe('0px');
  });

});
