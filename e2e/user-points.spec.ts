import type { Request } from '@playwright/test';
import type { FilterDictionaries } from '../types/types';
import { test, expect } from './fixtures';
import { preacceptCookies } from './helpers/navigation';
import { ensureAuthedStorageFallback, mockFakeAuthApis } from './helpers/auth';

type MockPoint = {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  color: string;
  status: string;
  categoryIds: string[];
  address?: string;
};

function uniqueName(prefix: string) {
  return `${prefix} ${Date.now()}-${Math.floor(Math.random() * 100000)}`;
}

async function openUserPoints(page: any): Promise<void> {
  await mockFakeAuthApis(page);
  await ensureAuthedStorageFallback(page);
  await page.goto('/userpoints', { waitUntil: 'domcontentloaded' });

  if (/\/login/.test(page.url())) {
    await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => null);
  }

  await expect(
    page.getByTestId('userpoints-screen').or(page.locator('.leaflet-container')).first(),
  ).toBeVisible({ timeout: 30_000 });
}

test.describe('User points', () => {
  async function openFiltersPanelTab(page: import('@playwright/test').Page) {
    const panel = page.getByTestId('userpoints-screen').getByRole('radiogroup', { name: 'Панель', exact: true });
    const filters = panel.getByTestId('segmented-filters');
    await filters.click();
    await expect(filters).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('userpoints-actions-open')).toBeVisible({ timeout: 30_000 });
  }

  async function openListPanelTab(page: import('@playwright/test').Page) {
    const panel = page.getByTestId('userpoints-screen').getByRole('radiogroup', { name: 'Панель', exact: true });
    const list = panel.getByTestId('segmented-list');
    await list.click();
    await expect(list).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('userpoints-panel-content-list')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('userpoints-list-search')).toBeVisible();
  }

  async function installTileMock(page: any) {
    // Return a tiny transparent 1x1 PNG for any tile request.
    const pngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO8m2p8AAAAASUVORK5CYII=';
    const png = Buffer.from(pngBase64, 'base64');

    const routeTile = async (route: any) => {
      return route.fulfill({
        status: 200,
        contentType: 'image/png',
        body: png,
      });
    };

    // Match common OSM tile hosts used by our base layer + fallbacks.
    await page.route('**://tile.openstreetmap.org/**', routeTile);
    await page.route('**://*.tile.openstreetmap.org/**', routeTile);
    await page.route('**://*.tile.openstreetmap.fr/**', routeTile);
    await page.route('**://*.tile.openstreetmap.de/**', routeTile);
    await page.route('**/proxy/tiles/osm/**', routeTile);
  }

  // #4449: геокод поиска «Моих точек» — свой шлюз адресного поиска, не Nominatim.
  async function installAddressSearchMock(page: any, result?: { lat: number; lng: number; label?: string }) {
    const results = result
      ? [
          {
            label: String(result.label ?? 'Search result'),
            name: String(result.label ?? 'Search result').split(',')[0],
            street: null,
            locality: null,
            country_code: null,
            layer: 'city',
            category: 'place=city',
            lat: result.lat,
            lng: result.lng,
          },
        ]
      : [];

    const bodies: Array<Record<string, unknown>> = [];
    await page.route('**/api/routing/address-search/**', async (route: any) => {
      bodies.push(route.request().postDataJSON());
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ results }),
      });
    });
    return bodies;
  }

  test('renders map tiles on /userpoints and shows search + recommendations in list panel', async ({ page }) => {
    await preacceptCookies(page);
    await page.addInitScript(() => {
      try {
        const coords = {
          latitude: 50.06143,
          longitude: 19.93658,
          accuracy: 10,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
        };

        const makePosition = () => ({
          coords,
          timestamp: Date.now(),
        });

        (navigator as any).geolocation = {
          getCurrentPosition: (success: any) => success(makePosition()),
          watchPosition: (success: any) => {
            success(makePosition());
            return 1;
          },
          clearWatch: () => undefined,
        };
      } catch {
        // noop
      }
    });
    await installTileMock(page);
    const api = await installUserPointsApiMock(page);

    const pointName = uniqueName('Point');
    api.addPoint({
      name: pointName,
      latitude: 50.06143,
      longitude: 19.93658,
      color: 'red',
      status: 'planned',
      categoryIds: ['other'],
      address: 'Kraków',
    });

    await openUserPoints(page);

    // Wait for Leaflet container.
    await expect(page.locator('.leaflet-container').first()).toBeVisible({ timeout: 30_000 });

    // Verify that base tile layer is mounted.
    // In some environments (mocked tiles, headless), tile <img> elements may not become visible reliably.
    // We assert the presence of tile panes + attribution which indicates layers were attached.
    await expect(page.locator('.leaflet-tile-pane')).toHaveCount(1, { timeout: 30_000 });
    await expect(page.locator('.leaflet-control-attribution')).toHaveCount(1, { timeout: 30_000 });

    // Locate-me should work (zoom level can vary with tile mocking), assert map remains functional.
    await page.getByRole('button', { name: 'Моё местоположение' }).click({ timeout: 30_000 });
    await expect(page.locator('.leaflet-tile-pane')).toHaveCount(1, { timeout: 30_000 });

    await expect(page.locator('.leaflet-marker-icon').first()).toBeVisible({ timeout: 30_000 });

    // Recommendations + always-expanded filters live in the Filters tab; search
    // lives only in the list header (#3134: one search field per screen).
    await openFiltersPanelTab(page);
    await expect(page.getByTestId('userpoints-filters-inline')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('searchbox', { name: 'Поиск по точкам', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Выбрать 3 случайные точки', exact: true })).toBeVisible({ timeout: 30_000 });

    // List item card should also expose the same coordinate actions.
    await openListPanelTab(page);
    const listPanel = page.getByTestId('userpoints-panel-content-list').first();
    await expect(listPanel.getByText(pointName).first()).toBeVisible({ timeout: 30_000 });
    await expect(listPanel.getByTestId('userpoints-list-search')).toBeVisible({ timeout: 30_000 });
    // #3134: the only entry to filters is the panel tab; reset shows only with active filters.
    await expect(listPanel.getByTestId('userpoints-list-open-filters')).toHaveCount(0);
    await expect(listPanel.getByTestId('userpoints-list-reset-filters')).toHaveCount(0);
    await expect(listPanel.getByRole('button', { name: 'Копировать координаты' }).first()).toBeVisible({ timeout: 30_000 });
    await expect(listPanel.getByRole('button', { name: 'Поделиться в Telegram' }).first()).toBeVisible({ timeout: 30_000 });
    // Individual map providers live behind the shared navigation disclosure.
    await expect(
      listPanel.getByRole('button', { name: 'Навигация и действия', exact: true }).first()
    ).toBeVisible({ timeout: 30_000 });
  });

  test('auto-zooms to show all points when geolocation is present', async ({ page }) => {
    await preacceptCookies(page);
    await page.addInitScript(() => {
      try {
        const coords = {
          latitude: 50.06143,
          longitude: 19.93658,
          accuracy: 10,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
        };

        const makePosition = () => ({
          coords,
          timestamp: Date.now(),
        });

        (navigator as any).geolocation = {
          getCurrentPosition: (success: any) => success(makePosition()),
          watchPosition: (success: any) => {
            success(makePosition());
            return 1;
          },
          clearWatch: () => undefined,
        };
      } catch {
        // noop
      }
    });
    await installTileMock(page);
    const api = await installUserPointsApiMock(page);

    api.addPoint({
      name: uniqueName('Point A'),
      latitude: 49.82,
      longitude: 19.95,
      color: 'red',
      status: 'planned',
      categoryIds: ['other'],
      address: 'A',
    });
    api.addPoint({
      name: uniqueName('Point B'),
      latitude: 50.12,
      longitude: 20.12,
      color: 'green',
      status: 'planned',
      categoryIds: ['other'],
      address: 'B',
    });

    await openUserPoints(page);
    await expect(page.locator('.leaflet-container').first()).toBeVisible({ timeout: 30_000 });
    // Tile loading can be flaky in CI/local due to layer initialization timing.
    // For this regression we only need the map + markers to exist.
    await expect(page.locator('.leaflet-marker-icon').first()).toBeVisible({ timeout: 30_000 });

    // Prefer Leaflet bounds over pixel-level assertions (less flaky under resize/fitBounds).
    await page.waitForFunction(() => {
      const w = window as any;
      return Boolean(w.__metravelUserPointsMap && typeof w.__metravelUserPointsMap.getBounds === 'function');
    });

    const points = [
      { lat: 49.82, lng: 19.95 },
      { lat: 50.12, lng: 20.12 },
    ];

    await expect
      .poll(
        async () => {
          return page.evaluate((pts) => {
            const map = (window as any).__metravelUserPointsMap;
            const bounds = map?.getBounds?.();
            if (!bounds) return false;
            if (typeof bounds.contains !== 'function') return false;
            return pts.every((p: any) => bounds.contains([p.lat, p.lng]));
          }, points);
        },
        { timeout: 30_000 }
      )
      .toBeTruthy();
  });

  test('clicking a list card focuses its marker and marker click opens the popup', async ({ page }) => {
    await preacceptCookies(page);
    await page.addInitScript(() => {
      try {
        const coords = {
          latitude: 50.06143,
          longitude: 19.93658,
          accuracy: 10,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
        };

        const makePosition = () => ({
          coords,
          timestamp: Date.now(),
        });

        (navigator as any).geolocation = {
          getCurrentPosition: (success: any) => success(makePosition()),
          watchPosition: (success: any) => {
            success(makePosition());
            return 1;
          },
          clearWatch: () => undefined,
        };
      } catch {
        // noop
      }
    });
    await installTileMock(page);
    const api = await installUserPointsApiMock(page);

    const pointName = uniqueName('Popup Point');
    api.addPoint({
      name: pointName,
      latitude: 50.06143,
      longitude: 19.93658,
      color: 'red',
      status: 'planned',
      categoryIds: ['other'],
      address: 'Kraków',
    });

    await openUserPoints(page);
    await expect(page.locator('.leaflet-container').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.leaflet-tile-pane')).toHaveCount(1, { timeout: 30_000 });
    await expect(page.locator('.leaflet-control-attribution')).toHaveCount(1, { timeout: 30_000 });

    await openListPanelTab(page);
    const listPanel = page.getByTestId('userpoints-panel-content-list').first();
    await expect(listPanel.getByText(pointName).first()).toBeVisible({ timeout: 30_000 });
    await listPanel.getByText(pointName).first().click({ timeout: 30_000 });

    const marker = page.locator('.leaflet-marker-icon').first();
    await expect(marker).toHaveAttribute('aria-label', pointName, { timeout: 30_000 });
    await marker.click({ timeout: 30_000 });

    const popup = page.locator('.leaflet-popup').first();
    await expect(popup).toBeVisible({ timeout: 30_000 });
    await expect(popup.getByText(pointName).first()).toBeVisible({ timeout: 30_000 });
  });

  test('search falls back to map geocoding when no points match', async ({ page }) => {
    await preacceptCookies(page);
    await page.addInitScript(() => {
      try {
        const coords = {
          latitude: 50.06143,
          longitude: 19.93658,
          accuracy: 10,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
        };

        const makePosition = () => ({
          coords,
          timestamp: Date.now(),
        });

        (navigator as any).geolocation = {
          getCurrentPosition: (success: any) => success(makePosition()),
          watchPosition: (success: any) => {
            success(makePosition());
            return 1;
          },
          clearWatch: () => undefined,
        };
      } catch {
        // noop
      }
    });

    await installTileMock(page);
    const searchBodies = await installAddressSearchMock(page, { lat: 52.2297, lng: 21.0122, label: 'Warsaw, Poland' });
    await installUserPointsApiMock(page);

    await openUserPoints(page);
    await expect(page.locator('.leaflet-container').first()).toBeVisible({ timeout: 30_000 });

    // #3134: the search field lives in the list header, not in the Filters tab.
    await openListPanelTab(page);
    const searchBox = page.getByTestId('userpoints-list-search');
    await searchBox.fill('Warsaw');

    // #4449: по вводу место на карте не ищется — только по явному действию.
    await page.waitForTimeout(900);
    expect(searchBodies).toEqual([]);
    await searchBox.press('Enter');

    // Search marker should appear even though points list is empty.
    await expect(page.locator('.leaflet-marker-icon')).toHaveCount(1, { timeout: 30_000 });
    expect(searchBodies).toEqual([expect.objectContaining({ text: 'Warsaw', mode: 'search' })]);
  });

  async function installUserPointsApiMock(page: any) {
    const points: MockPoint[] = [];
    let nextId = 1;

    // The manual form gets its categories from useFilterOptions, which loads both dictionaries.
    await page.route('**/api/countriesforsearch/**', (route: any) => route.fulfill({ json: [] }));
    await page.route('**/api/getFiltersTravel/**', async (route: any) => {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          categories: [],
          categoryTravelAddress: [{ id: 2, name: 'Test category' }],
          companions: [],
          complexity: [],
          month: [],
          over_nights_stay: [],
          transports: [],
          sortings: [],
        } satisfies FilterDictionaries),
      });
    });

    await page.route('**/api/user-points/**', async (route: any) => {
      const req = route.request();
      const url = req.url();
      const method = req.method().toUpperCase();

      const json = async () => {
        try {
          return await req.postDataJSON();
        } catch {
          return null;
        }
      };

      // list
      if (method === 'GET' && /\/api\/user-points\/?(\?.*)?$/.test(url)) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(points),
        });
      }

      // create
      if (method === 'POST' && /\/api\/user-points\/?$/.test(url)) {
        const body = await json();
        const p: MockPoint = {
          id: nextId++,
          name: String(body?.name ?? ''),
          latitude: Number(body?.latitude),
          longitude: Number(body?.longitude),
          color: String(body?.color ?? 'blue'),
          status: String(body?.status ?? 'planning'),
          categoryIds: Array.isArray(body?.categoryIds)
            ? body.categoryIds.map((v: any) => String(v))
            : Array.isArray(body?.category_ids)
              ? body.category_ids.map((v: any) => String(v))
              : body?.category
                ? [String(body.category)]
                : ['other'],
          address: body?.address ? String(body.address) : undefined,
        };

        if (!p.name || !Number.isFinite(p.latitude) || !Number.isFinite(p.longitude)) {
          return route.fulfill({
            status: 400,
            contentType: 'application/json',
            body: JSON.stringify({ detail: 'Invalid payload' }),
          });
        }
        if (p.color.length > 16) {
          return route.fulfill({
            status: 400,
            contentType: 'application/json',
            body: JSON.stringify({ color: ['Ensure this field has no more than 16 characters.'] }),
          });
        }

        points.push(p);
        return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(p) });
      }

      // delete
      const delMatch = url.match(/\/api\/user-points\/(\d+)\/?$/);
      if (method === 'DELETE' && delMatch) {
        const id = Number(delMatch[1]);
        const idx = points.findIndex((x) => x.id === id);
        if (idx < 0) {
          return route.fulfill({ status: 404, json: { detail: 'Not found' } });
        }
        points.splice(idx, 1);
        return route.fulfill({ status: 204, contentType: 'application/json', body: '' });
      }

      // Existing server purge contract: authenticated owner's entire collection.
      if (method === 'DELETE' && /\/api\/user-points\/purge\/?$/.test(url)) {
        const deleted = points.length;
        points.splice(0, deleted);
        return route.fulfill({ status: 200, json: { deleted } });
      }

      // patch update
      const patchMatch = url.match(/\/api\/user-points\/(\d+)\/?$/);
      if (method === 'PATCH' && patchMatch) {
        const id = Number(patchMatch[1]);
        const body = await json();
        const idx = points.findIndex((x) => x.id === id);
        if (idx < 0) {
          return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ detail: 'Not found' }) });
        }
        const prev = points[idx];
        const updated: MockPoint = {
          ...prev,
          ...(body ?? {}),
          id,
          latitude: body?.latitude != null ? Number(body.latitude) : prev.latitude,
          longitude: body?.longitude != null ? Number(body.longitude) : prev.longitude,
        };
        points[idx] = updated;
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(updated) });
      }

      // bulk update
      if (method === 'PATCH' && /\/api\/user-points\/bulk-update\/?$/.test(url)) {
        const body = await json();
        const ids = Array.isArray(body?.pointIds) ? body.pointIds.map((x: any) => Number(x)) : [];
        const updates = body?.updates ?? {};

        let updatedCount = 0;
        for (const id of ids) {
          const idx = points.findIndex((x) => x.id === id);
          if (idx < 0) continue;
          points[idx] = { ...points[idx], ...updates, id };
          updatedCount++;
        }

        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ updated: updatedCount, points }),
        });
      }

      // import (optional)
      if (method === 'POST' && /\/api\/user-points\/import\/?$/.test(url)) {
        return route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({ created: 0, updated: 0, skipped: 0, errors: [] }),
        });
      }

      return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ detail: 'Unhandled mock route' }) });
    });

    return {
      points,
      addPoint: (p: Omit<MockPoint, 'id'>) => {
        const point: MockPoint = { ...p, id: nextId++ };
        points.push(point);
        return point;
      },
    };
  }

  async function openActionsMenu(page: any) {
    await page.keyboard.press('Escape').catch(() => undefined);
    await page.keyboard.press('Escape').catch(() => undefined);
    await page.waitForTimeout(150);

    // The userpoints screen is map-first; actions live in the list header.
    // The header is rendered inside the "Фильтры" tab of the side panel.
    await openFiltersPanelTab(page);
    await expect(page.getByTestId('userpoints-actions-open')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('userpoints-actions-open').click({ force: true });

    const actionsDialog = page
      .getByRole('dialog')
      .filter({ has: page.getByRole('button', { name: 'Выбрать точки', exact: true }) })
      .first();
    await actionsDialog.waitFor({ state: 'visible', timeout: 30_000 });
    return actionsDialog;
  }

  test('saves a manual point with the default color and shows it after reload', async ({ page }) => {
    await preacceptCookies(page);
    await installTileMock(page);
    const api = await installUserPointsApiMock(page);
    await openUserPoints(page);

    const actions = await openActionsMenu(page);
    await actions.getByRole('button', { name: 'Добавить вручную', exact: true }).click();
    const save = page.getByRole('button', { name: 'Сохранить точку', exact: true });
    const form = page.getByRole('dialog').filter({ has: save }).last();
    const pointName = uniqueName('Manual point');
    await form.getByPlaceholder('Например: Любимое кафе').fill(pointName);
    await form.getByPlaceholder('50.000000').fill('50.062');
    await form.getByPlaceholder('20.000000').fill('19.938');
    await form.getByTestId('simple-multiselect.open-button').click();
    await page.getByTestId('simple-multiselect.item.2').click();
    await page.getByRole('button', { name: 'Готово', exact: true }).click();

    const created = page.waitForResponse((response) =>
      response.request().method() === 'POST' && /\/api\/user-points\/?$/.test(response.url()),
    );
    await save.click();
    expect((await created).status()).toBe(201);
    await expect(save).toBeHidden();
    expect(api.points).toContainEqual(expect.objectContaining({ name: pointName, color: 'rgb(33,150,243)' }));

    await page.reload({ waitUntil: 'domcontentloaded' });
    await openListPanelTab(page);
    await expect(page.getByTestId('userpoints-panel-content-list').getByText(pointName, { exact: true })).toBeVisible();
  });

  test('list + selection mode + map view (smoke)', async ({ page }) => {
    const api = await installUserPointsApiMock(page);
    const pointA = api.addPoint({
      name: uniqueName('E2E Point A'),
      latitude: 52.2297,
      longitude: 21.0122,
      color: 'blue',
      status: 'planning',
      categoryIds: ['other'],
    });
    const pointB = api.addPoint({
      name: uniqueName('E2E Point B'),
      latitude: 50.0647,
      longitude: 19.945,
      color: 'blue',
      status: 'planning',
      categoryIds: ['other'],
    });

    await test.step('Open /userpoints', async () => {
      await preacceptCookies(page);
      await openUserPoints(page);
      await expect(page).not.toHaveURL(/\/login/);
      await expect(page.getByTestId('userpoints-screen')).toBeVisible({ timeout: 30_000 });
    });

    await test.step('Switch to list view', async () => {
      await openListPanelTab(page);
    });

    await test.step('Enter selection mode via actions menu', async () => {
      const actionsDialog = await openActionsMenu(page);
      const selectPointsButton = actionsDialog.getByRole('button', { name: 'Выбрать точки', exact: true });
      await selectPointsButton.click({ force: true }).catch(() => undefined);
      await selectPointsButton.evaluate((el: any) => (el as HTMLElement)?.click?.()).catch(() => undefined);
      await expect(page.getByText('Выберите точки в списке')).toBeVisible({ timeout: 15_000 });
      await expect(page.getByRole('button', { name: 'Готово', exact: true })).toBeVisible({ timeout: 15_000 });
    });

    await test.step('Select 2 points and go to map view', async () => {
      const backToList = page.getByRole('button', { name: 'Назад к списку', exact: true });
      await backToList.click({ force: true }).catch(() => undefined);
      await backToList.evaluate((el: any) => (el as HTMLElement)?.click?.()).catch(() => undefined);
      await expect(page.getByTestId('userpoints-panel-content-list').first()).toBeVisible({ timeout: 30_000 });
      const cardA = page.getByTestId(`userpoints-point-card-${pointA.id}`);
      const cardB = page.getByTestId(`userpoints-point-card-${pointB.id}`);

      await expect(cardA).toBeVisible({ timeout: 30_000 });
      await cardA.evaluate((el: any) => (el as HTMLElement)?.click?.());

      await expect(cardB).toBeVisible({ timeout: 30_000 });
      await cardB.evaluate((el: any) => (el as HTMLElement)?.click?.());

      await expect(page.getByText(/Выбрано:\s*2/)).toBeVisible({ timeout: 15_000 });

      // Map-first UI: the map is already visible during selection mode.
      await expect(page.locator('.leaflet-container').first()).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId('bulk-map-more')).toBeVisible({ timeout: 30_000 });
    });

    await test.step('Exit selection mode', async () => {
      await page.getByRole('button', { name: 'Готово' }).click();
      await expect(page.getByText(/Выбрано:/)).toHaveCount(0);
    });
  });

	  test('bulk update + delete selected + delete all (mock API)', async ({ page }) => {
	    const api = await installUserPointsApiMock(page);
	
	    const pointNameA = uniqueName('E2E Bulk A');
	    const pointNameB = uniqueName('E2E Bulk B');
	    const pointNameC = uniqueName('E2E Bulk C');
	
	    // Seed 3 points directly in mock storage (faster than UI for this test)
	    const pointA = api.addPoint({
	      name: pointNameA,
	      latitude: 55.7,
	      longitude: 37.6,
	      color: 'blue',
	      status: 'planning',
	      categoryIds: ['other'],
	    });
	    const pointB = api.addPoint({
	      name: pointNameB,
	      latitude: 55.71,
	      longitude: 37.61,
	      color: 'blue',
	      status: 'planning',
	      categoryIds: ['other'],
	    });
	    const pointC = api.addPoint({
	      name: pointNameC,
	      latitude: 55.72,
	      longitude: 37.62,
	      color: 'blue',
      status: 'planning',
      categoryIds: ['other'],
    });

    const unchangedC = { ...pointC, categoryIds: [...pointC.categoryIds] };
    await preacceptCookies(page);
    await openUserPoints(page);
    await expect(page.getByTestId('userpoints-screen')).toBeVisible({ timeout: 30_000 });
    await openListPanelTab(page);

    await expect(page.getByText(pointNameA).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(pointNameB).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(pointNameC).first()).toBeVisible({ timeout: 30_000 });

    // Enter selection mode
    const actionsDialog = await openActionsMenu(page);
    const selectPointsButton = actionsDialog.getByRole('button', { name: 'Выбрать точки', exact: true });
    await selectPointsButton.click({ force: true }).catch(() => undefined);
    await selectPointsButton.evaluate((el: any) => (el as HTMLElement)?.click?.()).catch(() => undefined);
    await expect(page.getByText('Выберите точки в списке')).toBeVisible({ timeout: 15_000 });

    // Select A + B
    const backToList = page.getByRole('button', { name: 'Назад к списку', exact: true });
    await backToList.click({ force: true }).catch(() => undefined);
    await backToList.evaluate((el: any) => (el as HTMLElement)?.click?.()).catch(() => undefined);
    await expect(page.getByTestId('userpoints-panel-content-list').first()).toBeVisible({ timeout: 30_000 });
    const cardA = page.getByTestId(`userpoints-point-card-${pointA.id}`);
    const cardB = page.getByTestId(`userpoints-point-card-${pointB.id}`);

    await expect(cardA).toBeVisible({ timeout: 30_000 });
    await cardA.evaluate((el: any) => (el as HTMLElement)?.click?.());

    await expect(cardB).toBeVisible({ timeout: 30_000 });
    await cardB.evaluate((el: any) => (el as HTMLElement)?.click?.());
    await expect(page.getByText(/Выбрано:\s*2/)).toBeVisible({ timeout: 15_000 });

    // Bulk edit: set status to archived
    await page.getByRole('button', { name: 'Изменить', exact: true }).click();
    await expect(page.getByText('Изменить выбранные', { exact: true })).toBeVisible({ timeout: 30_000 });

    // Open Status select (2nd SimpleMultiSelect trigger) and choose 'archived'
    const bulkDialog = page.getByRole('dialog').filter({ has: page.getByText('Изменить выбранные', { exact: true }) }).first();
    const triggers = bulkDialog.getByRole('button', { name: 'Открыть выбор', exact: true });
    await triggers.last().click({ force: true });
    // Close SimpleMultiSelect modal: on RN-web the "Готово" footer can be unclickable due to overlay layers.
    // We close via the dialog close/backdrop button (accessibilityLabel="Закрыть").
    // IMPORTANT: scope all interactions to the same visible dialog instance to avoid hitting a hidden/other modal.
    const selectDialog = page
      .getByRole('dialog')
      .filter({ has: page.getByText(/Выбрано:\s*\d+/, { exact: false }) })
      .first();
    await selectDialog.waitFor({ state: 'visible', timeout: 30_000 });
    await selectDialog.locator('[data-testid="simple-multiselect.item.archived"]').click({ force: true });
    await expect(selectDialog.getByText(/Выбрано:\s*1/, { exact: false })).toBeVisible({ timeout: 15_000 });

    // Close only the nested select. Escape is handled by every stacked RN-web
    // Modal and can also dismiss the parent bulk-edit dialog.
    await selectDialog.getByRole('button', { name: 'Закрыть', exact: true }).last().click({ force: true });
    await selectDialog.waitFor({ state: 'hidden', timeout: 30_000 });
    await expect(bulkDialog).toBeVisible({ timeout: 30_000 });

    // Ensure selection propagated back to the bulk dialog trigger (placeholder should disappear).
    await expect(triggers.last().getByText('Выберите...', { exact: true })).toHaveCount(0, { timeout: 15_000 });

    // #4737/#4738: bulk edit is a bounded batch of owner-scoped per-ID
    // PATCH receipts, not the legacy aggregate /bulk-update endpoint.
    const writes: Request[] = [];
    const pathOf = (request: Request) => new URL(request.url()).pathname;
    const pointPath = (id: number) => '/api/user-points/' + id + '/';
    const collectWrites = (request: Request) => {
      if (pathOf(request).startsWith('/api/user-points/') && ['POST', 'PATCH', 'PUT', 'DELETE'].includes(request.method())) writes.push(request);
    };
    page.on('request', collectWrites);
    const selectedIds = [pointA.id, pointB.id];
    const waitForPointWrite = (method: 'PATCH' | 'DELETE', id: number) => page.waitForResponse(response =>
      response.request().method() === method && pathOf(response.request()) === pointPath(id)
    );
    const assertWrites = (from: number, expected: Array<{ method: string; path: string }>) => {
      const actual = writes.slice(from).map(request => ({ method: request.method(), path: pathOf(request) }));
      expect(actual).toHaveLength(expected.length);
      expect(actual).toEqual(expect.arrayContaining(expected));
    };
    const updateResponses = Promise.all(selectedIds.map(id => waitForPointWrite('PATCH', id)));
    const applyButton = bulkDialog.getByRole('button', { name: 'Применить', exact: true });
    await applyButton.click({ force: true }).catch(async () => {
      // Fallback for RN-web when the native press handler rejects the synthetic click.
      await applyButton.evaluate((el: any) => (el as HTMLElement)?.click?.());
    });
    const updated = await updateResponses;
    for (const [index, response] of updated.entries()) {
      expect(response.status()).toBe(200);
      expect(await response.request().headerValue('X-MeTravel-Expected-Owner')).toBe('1');
      expect(response.request().postDataJSON()).toEqual({ status: 'archived' });
      expect(await response.json()).toMatchObject({ id: selectedIds[index], status: 'archived' });
    }
    await bulkDialog.waitFor({ state: 'hidden', timeout: 30_000 });
    await expect(page.getByText('Выберите точки в списке')).toHaveCount(0, { timeout: 30_000 });
    assertWrites(0, selectedIds.map(id => ({ method: 'PATCH', path: pointPath(id) })));

    // The card UI does not necessarily render status label text.
    // Assert through the in-memory mock API storage that bulk update applied.
    await expect(page.getByText(pointNameA).first()).toBeVisible();
    await expect(page.getByText(pointNameB).first()).toBeVisible();
    await expect.poll(() => api.points.find((p) => p.name === pointNameA)?.status, { timeout: 30_000 }).toBe('archived');
    await expect.poll(() => api.points.find((p) => p.name === pointNameB)?.status, { timeout: 30_000 }).toBe('archived');
    expect(api.points.find(p => p.id === pointC.id)).toEqual(unchangedC);
    await expect(page.getByText(pointNameC).first()).toBeVisible();

    // App exits selection mode after bulk apply; re-enter selection mode to delete selected.
    const actionsDialogAfterEdit = await openActionsMenu(page);
    const selectPointsButton2 = actionsDialogAfterEdit.getByRole('button', { name: 'Выбрать точки', exact: true });
    await selectPointsButton2.click({ force: true }).catch(() => undefined);
    await selectPointsButton2.evaluate((el: any) => (el as HTMLElement)?.click?.()).catch(() => undefined);
    await expect(page.getByText('Выберите точки в списке')).toBeVisible({ timeout: 15_000 });

    await backToList.click({ force: true }).catch(() => undefined);
    await backToList.evaluate((el: any) => (el as HTMLElement)?.click?.()).catch(() => undefined);
    await expect(page.getByTestId('userpoints-panel-content-list').first()).toBeVisible({ timeout: 30_000 });
    await cardA.evaluate((el: any) => (el as HTMLElement)?.click?.());
    await cardB.evaluate((el: any) => (el as HTMLElement)?.click?.());
    await expect(page.getByText(/Выбрано:\s*2/)).toBeVisible({ timeout: 15_000 });

    // Delete selected
    await page.getByTestId('bulk-map-more').click();
    await page.getByTestId('bulk-map-menu-delete').click();
    await expect(page.getByText('Удалить выбранные?', { exact: true })).toBeVisible({ timeout: 30_000 });
    const deleteResponses = Promise.all(selectedIds.map(id => waitForPointWrite('DELETE', id)));
    await page.getByRole('button', { name: 'Удалить', exact: true }).click();
    for (const response of await deleteResponses) {
      expect(response.status()).toBe(204);
      expect(await response.request().headerValue('X-MeTravel-Expected-Owner')).toBe('1');
      expect(response.request().postData()).toBeNull();
    }

    await expect(page.getByText(pointNameA)).toHaveCount(0);
    await expect(page.getByText(pointNameB)).toHaveCount(0);
	    await expect(page.getByText(pointNameC).first()).toBeVisible({ timeout: 30_000 });
    assertWrites(2, selectedIds.map(id => ({ method: 'DELETE', path: pointPath(id) })));
    expect(api.points).toEqual([unchangedC]);

    // Delete all via menu
    const actionsDialog2 = await openActionsMenu(page);
    await actionsDialog2.getByRole('button', { name: 'Удалить все точки', exact: true }).click();
    await expect(page.getByText('Удалить все точки?', { exact: true })).toBeVisible({ timeout: 30_000 });
    const purgeResponse = page.waitForResponse(response =>
      response.request().method() === 'DELETE' && pathOf(response.request()) === '/api/user-points/purge/'
    );
    await page.getByRole('button', { name: 'Удалить все', exact: true }).click();
    const purged = await purgeResponse;
    expect(purged.status()).toBe(200);
    expect(await purged.json()).toEqual({ deleted: 1 });
    expect(purged.request().postData()).toBeNull();
	    await expect(page.getByText(pointNameC)).toHaveCount(0);
    assertWrites(4, [{ method: 'DELETE', path: '/api/user-points/purge/' }]);
    expect(api.points).toEqual([]);
    page.off('request', collectWrites);
	  });
	});
