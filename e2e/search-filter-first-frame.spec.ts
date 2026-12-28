import type { Page, Route } from '@playwright/test';
import { test, expect } from './fixtures';
import { preacceptCookies } from './helpers/navigation';
import { viewportProfile } from './helpers/mobileProfile';
import { completeSearchFacets } from './helpers/searchFacetsFixture';

type FirstFilterFrame = { expanded: boolean; loading: boolean; options: number };
declare global {
  interface Window {
    __searchFilterProbe: {
      cls: number;
      sidebarShifts: number[];
      lastShift: number;
      firstFrame: FirstFilterFrame | null;
    };
  }
}

const IMAGE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO8ZKfkAAAAASUVORK5CYII=';
const dictionaries = {
  categories: [{ id: 1, name: 'Горы' }],
  categoryTravelAddress: [{ id: 10, name: 'Музей' }],
  companions: [{ id: 20, name: 'С друзьями' }],
  complexity: [{ id: 30, name: 'Легко' }],
  month: [{ id: 7, name: 'Июль' }],
  over_nights_stay: [{ id: 40, name: 'Отель' }],
  // A healthy reference response always includes both duration presets, even
  // if the list of countries or the dictionaries behind other chips is empty.
  quick_filters: [
    { id: 'with_dog', where: { companions: [20] } },
    { id: 'half_day', where: { duration: 'half_day' } },
    { id: 'day', where: { duration: 'day' } },
    { id: 'without_car', where: { without_car: true } },
    { id: 'walking', where: { categories: [1] } },
  ],
  sortings: [{ id: 'newest', name: 'Сначала новые', sortBy: 'created_at', sortOrder: 'desc' }],
  transports: [{ id: 50, name: 'Поезд' }],
};

async function fulfillJson(route: Route, body: unknown) {
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
}

async function installCatalog(page: Page, countryCount: number, delayed: boolean) {
  const countries = Array.from({ length: countryCount }, (_, index) => ({
    country_id: index + 1, title_ru: `Страна ${String(index + 1).padStart(2, '0')}`,
  }));
  let release = () => {};
  const optionsReady = new Promise<void>(resolve => { release = resolve; });
  if (!delayed) release();
  await page.route('**/getFiltersTravel/**', async route => {
    await optionsReady;
    await fulfillJson(route, dictionaries);
  });
  await page.route('**/countriesforsearch/**', async route => {
    await optionsReady;
    await fulfillJson(route, countries);
  });
  await page.route('**/api/travels/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/travels/facets/')) {
      await fulfillJson(route, { total: 100, facets: completeSearchFacets(100) });
    } else if (url.pathname.endsWith('/travels/')) {
      await fulfillJson(route, {
        data: Array.from({ length: 12 }, (_, index) => ({
          id: 990_765 + index, slug: `filter-frame-${index}`, name: `Маршрут ${index + 1}`,
          url: `/travels/filter-frame-${index}`, publish: true, moderation: true,
          countryName: 'Беларусь', cityName: 'Минск', year: '2026',
          travel_image_thumb_url: IMAGE, travel_image_thumb_small_url: IMAGE,
        })),
        total: 100,
      });
    } else {
      await route.fallback();
    }
  });
  return release;
}

async function observeFirstFrame(page: Page) {
  await page.addInitScript(() => {
    const probe = window.__searchFilterProbe = {
      cls: 0, sidebarShifts: [] as number[], lastShift: 0, firstFrame: null as FirstFilterFrame | null,
    };
    new PerformanceObserver(list => {
      for (const rawEntry of list.getEntries()) {
        const entry = rawEntry as PerformanceEntry & {
          value: number; hadRecentInput: boolean; sources: { node?: Element }[];
        };
        if (entry.hadRecentInput) continue;
        probe.cls += entry.value;
        probe.lastShift = performance.now();
        if (entry.sources.some(source => source.node?.closest?.('[data-testid="filter-scrollview"]'))) {
          probe.sidebarShifts.push(entry.value);
        }
      }
    }).observe({ type: 'layout-shift', buffered: true });
    const sample = () => {
      const panel = document.querySelector<HTMLElement>('[data-testid="filter-scrollview"]');
      if (panel && panel.getBoundingClientRect().height > 0 && document.documentElement.classList.contains('rnw-styles-ready')) {
        probe.firstFrame = {
          // #3998: «Страны» (поиск по длинному списку) свёрнуты, раскрыта первая обычная группа.
          expanded: panel.querySelector('[role="button"][aria-label="Свернуть Категории"]') !== null,
          loading: Boolean(panel.querySelector('[data-testid="filter-options-loading-categories"]')),
          options: panel.querySelectorAll('[role="checkbox"]').length,
        };
      } else {
        requestAnimationFrame(sample);
      }
    };
    requestAnimationFrame(sample);
  });
}

test.describe('@smoke /search 1440 — первый кадр фильтров (#2765)', () => {
  test.use({ viewport: { width: 1440, height: 900 }, storageState: { cookies: [], origins: [] } });

  for (const scenario of [
    { name: 'готовые опции', delayed: false, countryCount: 30 },
    { name: 'медленный полный список', delayed: true, countryCount: 30 },
    { name: 'медленный короткий список', delayed: true, countryCount: 1 },
    { name: 'медленный пустой список стран', delayed: true, countryCount: 0 },
  ]) {
    test(`${scenario.name}: группы раскрыты с первого кадра, CLS ≤ 0,01`, async ({ page }, testInfo) => {
      await preacceptCookies(page);
      const releaseOptions = await installCatalog(page, scenario.countryCount, scenario.delayed);
      await observeFirstFrame(page);
      try {
        await page.goto('/search', { waitUntil: 'domcontentloaded' });
        const sidebar = page.getByTestId('filter-scrollview');
        await expect(sidebar).toBeVisible({ timeout: 30_000 });
        if (scenario.delayed) {
          // #3998: searchable «Страны» start collapsed, the first expanded group is «Категории».
          await expect(page.getByTestId('filter-options-loading-categories')).toBeVisible();
          await expect(page.getByTestId('catalog-quick-filters-pending')).toBeVisible();
          await page.screenshot({ path: testInfo.outputPath('filters-loading.png') });
        }
        releaseOptions();
        await expect(sidebar.getByRole('checkbox', { name: 'Горы', exact: true })).toHaveCount(1, { timeout: 30_000 });
        await expect(page.getByTestId('filter-options-loading-categories')).toHaveCount(0);
        const quickFilters = page.getByRole('toolbar').and(page.getByTestId('catalog-quick-filters'));
        await expect(quickFilters.getByTestId('catalog-quick-filter-half_day')).toBeVisible();
        await expect(quickFilters.getByTestId('catalog-quick-filter-day')).toBeVisible();
        await expect(page.getByTestId('catalog-quick-filters-pending')).toHaveCount(0);
        await page.evaluate(() => document.fonts.ready);
        // DOM assertions can pass before the response has painted. Start the quiet
        // window after that paint so lastShift=0 cannot finish the probe early.
        const readyAt = await page.evaluate(async () => {
          await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
          return performance.now();
        });
        await page.waitForFunction(
          readyAt => window.__searchFilterProbe.firstFrame !== null && performance.now() - Math.max(window.__searchFilterProbe.lastShift, readyAt) >= 1_000,
          readyAt,
        );
        const probe = await page.evaluate(() => window.__searchFilterProbe);
        await testInfo.attach('first-frame-cls', { body: JSON.stringify(probe, null, 2), contentType: 'application/json' });
        await page.screenshot({ path: testInfo.outputPath('filters-ready.png') });
        expect(probe.firstFrame?.expanded, 'нет промежуточного свёрнутого кадра').toBe(true);
        if (scenario.delayed) expect(probe.firstFrame?.loading).toBe(true);
        expect(probe.sidebarShifts, 'раскрытие или ответ API не сдвигают колонку фильтров').toEqual([]);
        expect(probe.cls).toBeLessThanOrEqual(0.01);
        // #3998: the long searchable country list opens on demand and still lists every loaded country.
        await expect(sidebar.getByRole('checkbox', { name: /^Страна / })).toHaveCount(0);
        await sidebar.getByRole('button', { name: 'Развернуть Страны' }).click();
        await expect(sidebar.getByRole('checkbox', { name: /^Страна / })).toHaveCount(scenario.countryCount);
        await expect(page.getByTestId('filter-options-loading-countries')).toHaveCount(0);
      } finally {
        releaseOptions();
      }
    });
  }
});


test.describe('@smoke /search 1440 — count reflects the current response (#3868)', () => {
  test.use({ viewport: { width: 1440, height: 900 }, storageState: { cookies: [], origins: [] } });

  test('shows pending then matching counts, including a confirmed zero', async ({ page }) => {
    await preacceptCookies(page);
    await installCatalog(page, 4, false);
    const pendingQuery = 'Кракова';
    const emptyQuery = 'zzqxq8421';
    let releaseResponse = () => {};
    const responseReady = new Promise<void>(resolve => { releaseResponse = resolve; });
    await page.route(url => url.pathname.endsWith('/api/travels/'), async route => {
      const term = new URL(route.request().url()).searchParams.get('query');
      if (term === pendingQuery) await responseReady;
      if (term === emptyQuery) {
        await fulfillJson(route, { data: [], total: 0 });
        return;
      }
      await route.fallback();
    });

    try {
      await page.goto('/search', { waitUntil: 'domcontentloaded' });
      const input = page.getByPlaceholder('Найти маршрут…');
      const sidebarCount = page.getByTestId('filters-results-chip');
      const searchCount = page.getByTestId('results-count-text');
      await expect(sidebarCount).toContainText('100 маршрутов');
      await expect(searchCount).toHaveText('100 маршрутов');

      const submitted = page.waitForRequest(request => {
        const url = new URL(request.url());
        return url.pathname.endsWith('/api/travels/') && url.searchParams.get('query') === pendingQuery;
      });
      await input.fill(pendingQuery);
      await input.press('Enter');
      await submitted;
      await expect(page.getByTestId('search-pending-status')).toBeVisible();
      await expect(page.getByTestId('filters-results-status')).toBeVisible();
      await expect(page.getByText('0 маршрутов', { exact: true })).toHaveCount(0);
      await expect(page.getByText('Ничего не найдено', { exact: true })).toHaveCount(0);

      releaseResponse();
      await expect(sidebarCount).toContainText('100 маршрутов');
      await expect(searchCount).toHaveText('100 маршрутов');
      await expect(page).toHaveURL(url => url.searchParams.get('search') === pendingQuery);

      await input.fill(emptyQuery);
      await input.press('Enter');
      await expect(sidebarCount).toContainText('0 маршрутов');
      await expect(searchCount).toHaveText('0 маршрутов');
      await expect(page.getByText('Ничего не найдено', { exact: true })).toBeVisible();
    } finally {
      releaseResponse();
    }
  });
});

test.describe('@smoke /search 390 — pending count keeps the mobile first row in place (#3868)', () => {
  test.use(viewportProfile({ width: 390, height: 844 }, true));

  test('replaces pending with the confirmed count beside the existing density controls', async ({ page }) => {
    await preacceptCookies(page);
    await installCatalog(page, 4, false);
    let releaseResponse = () => {};
    const responseReady = new Promise<void>(resolve => { releaseResponse = resolve; });
    await page.route(url => url.pathname.endsWith('/api/travels/'), async route => {
      await responseReady;
      await route.fallback();
    });

    try {
      await page.goto('/search', { waitUntil: 'domcontentloaded' });
      const density = page.getByTestId('density-compact');
      const pending = page.getByTestId('search-pending-status');
      const header = page.getByTestId('travel-catalog-search-header');
      await expect(pending).toBeVisible();
      await expect(density).toBeVisible();
      await expect(header.getByTestId('search-pending-status')).toHaveCount(0);
      await expect(page.getByTestId('toolbar-results-count')).toHaveCount(0);
      const pendingDensity = await density.boundingBox();
      const pendingHeader = await header.boundingBox();

      releaseResponse();
      await expect(page.getByTestId('toolbar-results-count')).toHaveText('100 маршрутов');
      await expect(pending).toHaveCount(0);
      const resolvedDensity = await density.boundingBox();
      const resolvedHeader = await header.boundingBox();
      if (!pendingDensity || !resolvedDensity || !pendingHeader || !resolvedHeader) {
        throw new Error('Expected stable search and density geometry');
      }
      expect(Math.abs(resolvedDensity.y - pendingDensity.y)).toBeLessThanOrEqual(1);
      expect(Math.abs(resolvedHeader.height - pendingHeader.height)).toBeLessThanOrEqual(1);
    } finally {
      releaseResponse();
    }
  });
});


for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test.describe(`@smoke /search at ${viewport.width}px — quick filters and confirmed empty (#3898)`, () => {
    test.use(viewportProfile(viewport, viewport.width === 390));

    test('names collections and keeps a keyboard reset in the genuine empty state', async ({ page }) => {
      await preacceptCookies(page);
      await installCatalog(page, 4, false);
      const emptyQuery = 'zzqxq8421';
      await page.route(url => url.pathname.endsWith('/api/travels/'), async route => {
        if (new URL(route.request().url()).searchParams.get('query') === emptyQuery) {
          await fulfillJson(route, { data: [], total: 0 });
        } else {
          await route.fallback();
        }
      });

      await page.goto('/search?utm_source=empty-reset-test', { waitUntil: 'domcontentloaded' });
      const collections = page.getByRole('button', { name: 'Подборки' });
      await expect(collections).toBeVisible();
      await expect(collections).toHaveAttribute('aria-expanded', 'false');

      const quickFilters = page.getByTestId('catalog-quick-filters');
      await expect(quickFilters.getByTestId('catalog-quick-filter-with_dog')).toBeVisible();
      const lastChip = quickFilters.getByTestId('catalog-quick-filter-walking');
      // Chips, the compare action and the catalog links share one row that never wraps.
      const row = page.getByTestId('catalog-controls-row');
      const rail = row.getByTestId('catalog-controls-rail');
      const compare = row.getByTestId('catalog-comparison-toggle');
      await expect(compare).toBeEnabled();
      const rowBox = await row.boundingBox();
      if (!rowBox) throw new Error('Expected the controls row geometry');
      expect(rowBox.height, 'controls stay in one row').toBeLessThanOrEqual(60);
      if (viewport.width === 390) {
        const continuation = rail.getByTestId('edge-chevron-right');
        await expect(continuation).toBeVisible();
        const owner = rail.getByTestId('edge-fade-right');
        await expect(owner).toHaveCSS('pointer-events', 'none');
        await expect(owner).toHaveAttribute('aria-hidden', 'true');
        await quickFilters.getByTestId('catalog-quick-filter-with_dog').focus();
        for (let index = 0; index < 4; index += 1) await page.keyboard.press('Tab');
        await expect(lastChip).toBeFocused();
        await expect(lastChip).toBeInViewport({ ratio: 0.9 });
        // The rail continues past the chips with the compare action and the
        // catalog links; the continuation mark goes away only at its real end.
        await page.keyboard.press('Tab');
        await expect(compare).toBeFocused();
        const lastLink = rail.getByRole('link').last();
        const linkCount = await rail.getByRole('link').count();
        expect(linkCount).toBeGreaterThan(0);
        for (let index = 0; index < linkCount; index += 1) await page.keyboard.press('Tab');
        await expect(lastLink).toBeFocused();
        await expect(lastLink).toBeInViewport({ ratio: 0.9 });
        await expect(continuation).toHaveCount(0);
        await expect(rail.getByTestId('edge-chevron-left')).toBeVisible();
      } else {
        await expect(lastChip).toBeInViewport({ ratio: 0.9 });
        await expect(compare).toBeInViewport({ ratio: 1 });
        await expect(rail.getByTestId('catalog-comparison-toggle')).toHaveCount(0);
      }

      const input = page.getByPlaceholder('Найти маршрут…');
      await input.fill(emptyQuery);
      await input.press('Enter');
      await expect(page).toHaveURL(url => url.searchParams.get('search') === emptyQuery);
      const empty = page.getByTestId('empty-state');
      await expect(empty).toContainText('Ничего не найдено');
      await expect(input).toHaveValue(emptyQuery);
      await expect(page.getByTestId('active-condition-chip-search')).toHaveCount(0);
      const reset = empty.getByRole('button', { name: 'Сбросить условия' });
      await expect(reset).toBeVisible();
      await expect(reset).toBeInViewport({ ratio: 0.9 });
      await reset.focus();
      await expect(reset).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(input).toHaveValue('');
      await expect(empty).toHaveCount(0);
      await expect(page).toHaveURL(url => url.pathname === '/search' && url.search === '?utm_source=empty-reset-test');
      await expect(collections).toBeVisible();
    });
  });
}


const belarusPath = '/travelsby?from=%D0%93%D0%B8%D1%81%D1%81%D0%B5%D0%BD&from_lat=50.58621&from_lng=8.67423';

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 768 }, { width: 2048, height: 942 }]) {
  test.describe(`@smoke Belarus filter labels at ${viewport.width}px (#3865)`, () => {
    test.use(viewportProfile(viewport, viewport.width === 390));

    test('keeps long labels, option counts and the full control available', async ({ page }) => {
      await preacceptCookies(page);
      await installCatalog(page, 4, false);
      const routeLabel = 'Самостоятельное путешествие';
      const placeLabel = 'Археологическая достопримечательность';
      await page.route('**/getFiltersTravel/**', route => fulfillJson(route, {
        ...dictionaries,
        categories: [{ id: 1, name: 'Поход' }, { id: 2, name: routeLabel }],
        categoryTravelAddress: [{ id: 10, name: placeLabel }],
      }));
      await page.route('**/travels/facets/**', route => fulfillJson(route, {
        total: 100,
        facets: {
          categories: [{ id: 1, name: 'Поход', count: 36 }, { id: 2, name: routeLabel, count: 73 }],
          categoryTravelAddress: [{ id: 10, name: placeLabel, count: 91 }],
        },
      }));

      await page.goto(belarusPath, { waitUntil: 'domcontentloaded' });
      if (viewport.width === 390) await page.getByTestId('filters-button').click();
      const panel = page.getByTestId('filter-scrollview');
      await expect(panel).toBeVisible();
      for (const group of ['Категории', 'Что посмотреть']) {
        const expand = panel.getByRole('button', { name: `Развернуть ${group}`, exact: true });
        if (await expand.isVisible()) await expand.click();
        await expect(panel.getByRole('button', { name: `Свернуть ${group}`, exact: true })).toBeVisible();
      }

      for (const [label, count] of [[routeLabel, '73'], [placeLabel, '91'], ['Поход', '36']]) {
        const row = panel.getByRole('checkbox', { name: label, exact: true });
        const text = row.getByText(label, { exact: true });
        const resultCount = row.getByText(count, { exact: true });
        await expect(resultCount).toBeVisible();
        // RN-Web text preserves whitespace with pre-wrap. The label must still wrap.
        await expect(text).toHaveCSS('text-wrap-mode', 'wrap');
        await expect.poll(async () => {
          return text.evaluate(node => {
            const range = document.createRange();
            range.selectNodeContents(node);
            const box = node.getBoundingClientRect();
            const fragments = Array.from(range.getClientRects());
            return fragments.length > 0 && fragments.every(fragment =>
              fragment.right <= box.right + 1 && fragment.bottom <= box.bottom + 1
            ) && node.scrollWidth <= node.clientWidth + 1 && node.scrollHeight <= node.clientHeight + 1;
          });
        }).toBe(true);
        const [rowBox, textBox, countBox] = await Promise.all([row.boundingBox(), text.boundingBox(), resultCount.boundingBox()]);
        if (!rowBox || !textBox || !countBox) throw new Error('Expected visible label, count and row');
        expect(rowBox.height).toBeGreaterThanOrEqual(44);
        expect(countBox.x - (textBox.x + textBox.width)).toBeGreaterThanOrEqual(3);
        expect(countBox.x + countBox.width).toBeLessThan(rowBox.x + rowBox.width);
        if (label === 'Поход') expect(textBox.height).toBeLessThan(30);
      }

      const longOption = panel.getByRole('checkbox', { name: routeLabel, exact: true });
      await longOption.focus();
      await page.keyboard.press('Space');
      await expect(longOption).toHaveAttribute('aria-checked', 'true');
      await page.keyboard.press('Space');
      await expect(longOption).toHaveAttribute('aria-checked', 'false');
    });
  });
}
