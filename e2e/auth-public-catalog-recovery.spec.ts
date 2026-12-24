import { expect, test } from './fixtures';
import type { Page } from '@playwright/test';
import { preacceptCookies } from './helpers/navigation';

// #5436: only the browser's identity proof fails; catalogue endpoints stay real.
// This read-only spec needs the project's authenticated E2E fixture, never a
// personal session and never a fabricated Cookie or Authorization header.
const proofPath = (url: string) => new URL(url).pathname === '/api/user/me/';
const authenticatedControl = (page: Page) => page.getByRole('button', { name: /Открыть (?:меню аккаунта|профиль) /i }).first();
const catalogueControls = {
  '/places': (page: Page) => page.locator('[data-testid^="places-card-slot-"]').first(),
  '/search': (page: Page) => page.getByTestId('toolbar-results-count').or(page.getByTestId('filters-results-status')).first(),
  '/': (page: Page) => page.getByTestId('home-showcase-grid').locator('a[href*="/travels/"]').first(),
  '/quests': (page: Page) => page.locator('[data-testid^="quest-card-media-"]').first(),
  '/map': (page: Page) => page.locator('.leaflet-container').first(),
  '/trips': (page: Page) => page.getByTestId('public-trips-empty').or(page.locator('[data-testid^="trip-card-"]').first()).first(),
} as const;

for (const width of [390, 1440]) {
  test(`#5436 public routes and identity recovery at ${width}px`, async ({ page, baseURL }) => {
    test.setTimeout(180_000);
    const cookies = await page.context().cookies(baseURL);
    test.skip(!cookies.some(cookie => cookie.name === 'authToken' && cookie.httpOnly), 'requires real authenticated E2E storageState');
    await page.setViewportSize({ width, height: 900 });
    await preacceptCookies(page);

    const initialProof = page.waitForResponse(response => proofPath(response.url()) && response.request().method() === 'GET');
    await page.goto('/trips', { waitUntil: 'domcontentloaded' });
    expect((await initialProof).status(), 'E2E session really authenticated before fault injection').toBe(200);
    await expect(authenticatedControl(page)).toBeVisible({ timeout: 30_000 });

    let failing = true;
    let failedProofs = 0;
    let protectedWrites = 0;
    await page.route('**/api/**', async route => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method()) && /(?:rating|favorite|message|trip-application|travels\/.*\/save)/i.test(path)) {
        protectedWrites += 1;
        await route.abort(); // Do not write to the real backend even on regression.
        return;
      }
      if (failing && request.method() === 'GET' && proofPath(request.url())) {
        failedProofs += 1;
        await route.fulfill({ status: 503, json: { detail: 'isolated E2E identity outage' } });
        return;
      }
      await route.continue();
    });

    for (const [path, ready] of Object.entries(catalogueControls)) {
      const previousProofs = failedProofs;
      await page.goto(path, { waitUntil: 'domcontentloaded' });
      await expect.poll(() => failedProofs, { timeout: 30_000 }).toBeGreaterThan(previousProofs);
      if (path === '/') await page.getByTestId('home-showcase-grid').first().scrollIntoViewIfNeeded();
      await expect(ready(page), `${path} public data loaded`).toBeVisible({ timeout: 35_000 });
      await expect(page.getByText(/Не удалось загрузить (?:места|каталог поездок|фильтры|подборку)/i)).toHaveCount(0);
      await expect(authenticatedControl(page)).toHaveCount(0);
      if (path === '/trips') await expect(page.getByTestId('public-trips-organize-account-hint')).toBeVisible();
    }

    // Recover on the same document, not a reload or sign-in with a different owner.
    await page.evaluate(() => { (window as Window & { authRecoveryDocument?: boolean }).authRecoveryDocument = true; });
    const recovered = page.waitForResponse(response => proofPath(response.url()) && response.status() === 200, { timeout: 80_000 });
    failing = false;
    await recovered;
    await expect(authenticatedControl(page)).toBeVisible({ timeout: 30_000 });
    expect(await page.evaluate(() => (window as Window & { authRecoveryDocument?: boolean }).authRecoveryDocument)).toBe(true);
    expect(protectedWrites).toBe(0);
  });
}
