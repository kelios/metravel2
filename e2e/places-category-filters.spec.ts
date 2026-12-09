import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { preacceptCookies } from './helpers/navigation';
import { viewportProfile } from './helpers/mobileProfile';

const facets = {
  countries: [{ code: 'PL', name: 'Polska', count: 9 }],
  categories: [{ id: 148, name: 'Browar', count: 8 }, { id: 98, name: 'Browar', count: 1 }],
};
const makePlace = (id: number, title: string) => ({
  id: String(id),
  title,
  address: title,
  category: { id, name: 'Browar' },
  country: { code: 'PL', name: 'Polska' },
  lat: 50.13,
  lng: 19.63,
  travel: { url: '/travels/pl' },
  image: null,
});
const older = makePlace(148, 'Testowa druga kategoria');
const brewery = makePlace(98, 'Browar Tenczynek');

// Simulate the real deferred shell focus at the moment React detaches the
// optimistic trigger, before layout effects can restore from a stable commit.
const focusAsTriggerDetaches = (page: Page, destination: 'main' | 'sort') =>
  page.evaluate((targetKind) => {
    const trigger = document.getElementById('places-category-action-148');
    const target = targetKind === 'main'
      ? document.getElementById('main-content')
      : document.querySelector<HTMLElement>('[data-testid="places-sort-select"]');
    if (!trigger || !target) throw new Error('Missing focus fixture elements');
    const removeChild = Node.prototype.removeChild;
    delete target.dataset.placesFixtureFocus;
    Node.prototype.removeChild = function removeAndFocus<T extends Node>(this: Node, child: T): T {
      const removesTrigger = child.contains(trigger);
      const removed = removeChild.call(this, child) as T;
      if (removesTrigger) {
        Node.prototype.removeChild = removeChild;
        target.focus();
        target.dataset.placesFixtureFocus = document.activeElement === target ? 'focused' : 'failed';
      }
      return removed;
    };
  }, destination);

for (const width of [390, 1440]) {
  const touch = width === 390;
  test.describe(`Places category search at ${width}px`, () => {
    test.use({ ...viewportProfile({ width, height: 900 }, touch), storageState: { cookies: [], origins: [] } });
    test('@smoke separates active filters from matches and retains the category action (#3803, #3804, #3805)', async ({ page }) => {
      await preacceptCookies(page);
      await page.addInitScript(() => {
        if (window.top === window) localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({ version: 1, mode: 'explicit', locale: 'pl' }));
      });
      let firstSingleCategoryRequest = false;
      let releaseFirstSingleCategoryResponse!: () => void;
      const deferredSingleCategoryResponse = new Promise<void>((resolve) => { releaseFirstSingleCategoryResponse = resolve; });
      await page.route('**/places/catalog/**', async (route) => {
        const url = new URL(route.request().url());
        if (url.pathname.endsWith('/category-groups/')) return route.fulfill({ json: { groups: [] } });
        const ids = url.searchParams.getAll('category');
        if (ids.length === 1 && ids[0] === '98' && !firstSingleCategoryRequest) {
          firstSingleCategoryRequest = true;
          await deferredSingleCategoryResponse;
        }
        const results = ids.length ? [older, brewery].filter((place) => ids.includes(place.id)) : [older, brewery];
        await route.fulfill({ json: { count: ids.length === 1 && ids[0] === '98' ? 1 : 9, results, facets } });
      });
      await page.goto('/places?category=148%2C98&sort=rating&country=PL&q=piwo', { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('places-results-title')).toContainText('Browar (Бровар)');
      await expect(page.getByTestId('places-results-title')).toContainText('Browar (Пивоварня)');
      await expect(page.getByTestId('places-results-title').locator('[lang="ru"]')).toHaveText(['(Бровар)', '(Пивоварня)']);
      if (touch) await page.getByTestId('places-filters-button').tap();
      const input = page.getByTestId('places-category-search-input');
      const active = page.getByRole('group', { name: 'Wybrane kategorie' });
      const first = page.getByRole('button', { name: 'Browar (Бровар)', exact: true });
      const second = page.getByRole('button', { name: 'Browar (Пивоварня)', exact: true });
      const empty = page.getByTestId('places-category-search-empty');
      const clear = page.getByRole('button', { name: 'Wyczyść wyszukiwanie kategorii', exact: true });

      await input.fill('Browar');
      await expect(active.getByRole('button')).toHaveCount(2);
      await expect(first).toHaveAttribute('aria-pressed', 'true');
      await expect(second).toHaveAttribute('aria-pressed', 'true');
      await expect(first.locator('[lang="ru"]')).toHaveText('(Бровар)');
      await expect(page.getByTestId('places-category-search-matches-selected')).toBeVisible();

      try {
        if (touch) await first.tap();
        else {
          await focusAsTriggerDetaches(page, 'main');
          await first.press('Enter');
          await expect(page.locator('#main-content')).toHaveAttribute('data-places-fixture-focus', 'focused');
        }
        await expect(first).toHaveAttribute('aria-pressed', 'false');
        await expect(active.getByRole('button')).toHaveCount(1);
        await expect.poll(() => new URL(page.url()).searchParams.get('category')).toBe('98');
        await expect.poll(() => firstSingleCategoryRequest).toBe(true);
        // Keep the new scoped result request pending across multiple browser
        // frames. Focus depends on the committed filter scope, not the result fetch.
        await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
        if (touch) await expect(input).not.toBeFocused();
        else await expect(first).toBeFocused();
      } finally {
        releaseFirstSingleCategoryResponse();
      }
      if (!touch) {
        await expect(page.getByTestId('places-results-meta')).toHaveText(/^1\s/);
        await expect(page.getByTestId('places-card-98')).toBeVisible();
        await expect(page.getByTestId('places-card-148')).toHaveCount(0);
        await expect(first).toBeFocused();
        await page.keyboard.press('Space');
        await expect(first).toHaveAttribute('aria-pressed', 'true');
        await expect(active.getByRole('button')).toHaveCount(2);
        await expect.poll(() => new URL(page.url()).searchParams.get('category')?.split(',').sort().join(',')).toBe('148,98');
        await expect(first).toBeFocused();

        // Another focused real control cancels the pending return instead of
        // being treated as an application-shell handoff.
        const sort = page.getByTestId('places-sort-select');
        await focusAsTriggerDetaches(page, 'sort');
        await first.press('Enter');
        await expect(sort).toHaveAttribute('data-places-fixture-focus', 'focused');
        await expect.poll(() => new URL(page.url()).searchParams.get('category')).toBe('98');
        await expect(sort).toBeFocused();

        await first.click();
        await expect(first).toHaveAttribute('aria-pressed', 'true');
        await expect(input).not.toBeFocused();
        await first.click();
        await expect(first).toHaveAttribute('aria-pressed', 'false');
        await expect(input).not.toBeFocused();
      }
      await expect.poll(() => new URL(page.url()).searchParams.get('category')).toBe('98');
      const params = new URL(page.url()).searchParams;
      expect([params.get('q'), params.get('sort'), params.get('country')]).toEqual(['piwo', 'rating', 'PL']);

      await input.fill('xyz_nie_ma_06');
      await expect(empty).toBeVisible();
      await expect(first).toHaveCount(0);
      await expect(active.getByRole('button', { name: 'Browar (Пивоварня)', exact: true })).toBeVisible();
      await expect(second).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByText('Znaleziono kategorie', { exact: true })).toHaveCount(0);
      await expect.poll(() => new URL(page.url()).searchParams.get('category')).toBe('98');

      const urlBeforeClear = page.url();
      if (touch) await clear.tap();
      else await clear.press('Enter');
      await expect(input).toHaveValue('');
      await expect(page).toHaveURL(urlBeforeClear);
      if (touch) await expect(input).not.toBeFocused();
      else {
        await expect(input).toBeFocused();
        await page.keyboard.press('Tab');
        await expect.poll(() => page.evaluate(() => {
          const element = document.activeElement;
          return !!element?.closest('[data-testid="places-sidebar"]') &&
            element !== document.querySelector('[data-testid="places-category-search-input"]');
        })).toBe(true);
      }

      if (!touch) {
        await expect(page.getByTestId('places-card-98')).toBeVisible();
        await input.fill('xyz_nie_ma_06');
        await expect(empty).toBeVisible();
        await second.press('Enter');
        await expect(second).toHaveCount(0);
        await expect(input).toBeFocused();
      }
    });
  });
}
