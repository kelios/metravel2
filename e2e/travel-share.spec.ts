import { test, expect } from './fixtures';
import { preacceptCookies, openFallbackTravelDetails, FALLBACK_TRAVEL_SLUG, mockFallbackTravelDetails } from './helpers/navigation';
import { viewportProfile } from './helpers/mobileProfile';

/**
 * Share affordances on the travel detail page (ShareButtons, mounted in the
 * footer section). Previously untested. Uses the deterministic fallback travel
 * so the test does not depend on a live backend.
 */
test.describe('Travel detail — share', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('share panel exposes social + copy actions', async ({ page }) => {
    await preacceptCookies(page);
    expect(await openFallbackTravelDetails(page)).toBe(true);

    // The share panel lives in the footer section — scroll it into view so the
    // deferred section mounts.
    const scroll = page.locator('[data-testid="travel-details-scroll"]');
    await expect(scroll).toBeVisible();
    await scroll.evaluate((node: HTMLElement) => {
      node.scrollTop = node.scrollHeight;
      node.dispatchEvent(new Event('scroll', { bubbles: true }));
    });

    const sharePanel = page.getByRole('region', { name: 'Поделиться маршрутом' });
    await expect(sharePanel).toBeVisible({ timeout: 20_000 });
    await expect(sharePanel.getByLabel('Поделиться в Telegram')).toBeVisible();
    await expect(page.getByLabel('Поделиться во ВКонтакте').first()).toBeVisible();
    await expect(page.getByLabel('Поделиться в WhatsApp').first()).toBeVisible();
    await expect(page.getByLabel('Копировать ссылку').first()).toBeVisible();
  });
});


for (const width of [390, 1440]) {
  test.describe(`public travel share at ${width}px`, () => {
    test.use(viewportProfile({ width, height: 900 }, width === 390));
    test('#3668 copies the canonical article, not the sender’s filters', async ({ page }) => {
      await preacceptCookies(page);
      await mockFallbackTravelDetails(page);
      await page.addInitScript(() => {
        const captured: string[] = [];
        Object.defineProperty(window, '__capturedTravelShares', { value: captured });
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: { writeText: async (text: string) => { captured.push(text); } },
        });
      });
      const article = `/travels/${FALLBACK_TRAVEL_SLUG}`;
      const filters = { countries: '25', search: 'Kraków', from: 'Brest', from_lat: '52.10000', from_lng: '23.70000' };
      const catalog = `/search?${new URLSearchParams(filters)}`;
      await page.goto(`${article}?returnTo=${encodeURIComponent(catalog)}`, { waitUntil: 'domcontentloaded' });
      const returnLink = page.getByTestId('catalog-results-link').first();
      const assertReturnLink = async () => {
        await expect(returnLink).toHaveAttribute('href', /\/search\?/);
        const href = (await returnLink.getAttribute('href'))!;
        const result = new URL(href, page.url());
        expect(result.pathname).toBe('/search');
        expect(Object.fromEntries(result.searchParams)).toMatchObject(filters);
      };
      await assertReturnLink();
      const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
      expect(canonical).toBeTruthy();
      expect(new URL(canonical!).pathname).toBe(article);
      expect(new URL(canonical!).search).toBe('');

      const scroll = page.getByTestId('travel-details-scroll');
      await expect(scroll).toBeVisible();
      await scroll.evaluate((node: HTMLElement) => {
        node.scrollTop = node.scrollHeight;
        node.dispatchEvent(new Event('scroll', { bubbles: true }));
      });
      const panel = page.getByRole('region', { name: 'Поделиться маршрутом' });
      await expect(panel).toBeVisible({ timeout: 20_000 });
      await panel.getByLabel('Копировать ссылку').click();
      await panel.getByLabel('Скопировать текст для поста').click();
      const clipboard = () => page.evaluate(() => (window as Window & { __capturedTravelShares?: string[] }).__capturedTravelShares);
      await expect.poll(clipboard).toHaveLength(2);
      const [link, post] = (await clipboard())!;
      expect(link).toBe(canonical);
      expect(post).toContain(canonical);
      expect(post).not.toContain('returnTo');
      expect(post).not.toContain('from_lat');
      expect(post).not.toContain('Brest');
      await assertReturnLink();
    });
  });
}
