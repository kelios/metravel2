import { test, expect } from './fixtures';
import { mockUnavailableApi } from './helpers/navigation';
import { getTravelsListPath } from './helpers/routes';
import { waitForMoreSheetController } from './helpers/chrome';

const waitForConsentBanner = async (page: any) => {
  const banner = page.getByTestId('consent-banner');
  await expect(banner).toBeVisible({ timeout: 30_000 });
};

const navigateWithRetry = async (page: any, path: string) => {
  let lastError: any = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      lastError = null;
      break;
    } catch (error) {
      lastError = error;
      await page.waitForTimeout(500);
    }
  }
  if (lastError) throw lastError;
};

test.describe('@smoke Footer navigation', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test.beforeEach(async ({ page }) => {
    await mockUnavailableApi(page);
    await page.addInitScript(() => {
      window.localStorage.removeItem('metravel_consent_v1');
    });
  });

  test('desktop footer navigation works with banner visible', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    const actions = [
      { testId: 'footer-item-about', path: /\/about/ },
      { testId: 'footer-item-contact', path: /\/contact/ },
      { testId: 'footer-item-privacy', path: /\/privacy/ },
      { testId: 'footer-item-cookies', path: /\/cookies/ },
    ];

    for (const action of actions) {
      await navigateWithRetry(page, '/');
      await waitForConsentBanner(page);

      const footer = page.getByTestId('footer-desktop-bar');
      await footer.scrollIntoViewIfNeeded();
      await expect(footer).toBeVisible({ timeout: 10_000 });

      const item = page.getByTestId(action.testId);
      await expect(item).toBeVisible();
      // #2788: the floating banner anchors above the desktop footer, not over its links.
      const [itemBox, bannerBox] = await Promise.all([item.boundingBox(), page.getByTestId('consent-banner').boundingBox()]);
      expect(bannerBox!.y + bannerBox!.height).toBeLessThanOrEqual(itemBox!.y);
      if (action.testId === 'footer-item-contact') {
        await expect(item).toHaveAttribute('href', '/contact');
        await page.getByTestId('footer-item-about').focus();
        await page.keyboard.press('Tab');
        await expect(item).toBeFocused();
        await page.keyboard.press('Enter');
      } else {
        await item.click();
      }

      await expect(page).toHaveURL(action.path);
    }
  });

  for (const answer of ['consent-accept', 'consent-decline'] as const) {
    test(`desktop footer navigation works after ${answer}`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await navigateWithRetry(page, '/');
      await waitForConsentBanner(page);
      await page.getByTestId(answer).click();
      await expect(page.getByTestId('consent-banner')).toBeHidden({ timeout: 10_000 });

      const footer = page.getByTestId('footer-desktop-bar');
      await footer.scrollIntoViewIfNeeded();
      await expect(footer).toBeVisible({ timeout: 10_000 });
      await page.getByTestId('footer-item-about').click();
      await expect(page).toHaveURL(/\/about/);
    });
  }

  test('mobile dock "More" items navigate with banner visible', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });

    const targets = [
      { label: 'Места', path: /\/places/ },
      // The /articles item of the sheet is labelled «Новости и объявления» now.
      { label: 'Новости и объявления', path: /\/articles/ },
      { label: 'Связаться с нами', path: /\/contact/ },
    ];

    for (const target of targets) {
      await navigateWithRetry(page, getTravelsListPath());
      await waitForConsentBanner(page);

      const dock = page.getByTestId('footer-dock-wrapper');
      await expect(dock).toBeVisible({ timeout: 30_000 });

      await waitForMoreSheetController(page);
      await page.getByTestId('footer-item-more').click();
      await expect(page.getByTestId('footer-more-sheet')).toBeVisible({ timeout: 10_000 });
      const moreOpen = await page.evaluate(() => document.body.getAttribute('data-footer-more-open'));
      expect(moreOpen).toBe('true');
      await expect(page.getByTestId('consent-banner')).toBeHidden({ timeout: 5_000 });

      const sheet = page.getByTestId('footer-more-sheet');
      await sheet.getByText(target.label, { exact: true }).click();
      await expect(page).toHaveURL(target.path);
    }
  });
});
