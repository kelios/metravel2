import { test, expect } from './fixtures';
import { mockFakeAuthApis } from './helpers/auth';

/**
 * Favorites flow coverage.
 *
 * The /favorites screen has three deterministic states that were previously
 * untested at the UI level (only an API-seeded happy path existed in
 * travel-full-flow.spec.ts):
 *   1. Guest  -> guest list and optional sign-in.
 *   2. Authed + empty -> empty state ("Сохраняй маршруты…").
 *   3. Authed + has favorites -> saved card renders and can be removed.
 *
 * Favorites are server state on React Query (#994), persisted via
 * persistQueryClient. We seed the auth token through addInitScript and drive the
 * favorites list through a mocked GET favorite-travels response, so the flow is
 * fully deterministic and does not depend on a live backend.
 */

const ANON_STATE = { cookies: [], origins: [] };

const ENCRYPTION_KEY = 'metravel_encryption_key_v1';

function xorEncrypt(text: string, key: string): string {
  let result = '';
  for (let i = 0; i < text.length; i += 1) {
    result += String.fromCharCode(text.charCodeAt(i) ^ key.charCodeAt(i % key.length));
  }
  return `enc1:${Buffer.from(result, 'binary').toString('base64')}`;
}

function seedConsent(page: import('@playwright/test').Page) {
  return page.addInitScript(() => {
    try {
      window.localStorage.setItem(
        'metravel_consent_v1',
        JSON.stringify({ necessary: true, analytics: false, date: '2026-01-01T00:00:00.000Z' })
      );
    } catch {
      // ignore
    }
  });
}

/**
 * Seeds a fake authenticated session. Favorites are server state on React Query
 * (#994): the /favorites screen lazily fetches them (ensureFavoritesServerData),
 * so we drive the list purely through the mocked GET favorite-travels below —
 * no localStorage favorites-cache seeding is needed anymore.
 */
async function seedAuthAndFavorites(
  page: import('@playwright/test').Page,
  favorites: Array<{ id: number; title: string; url: string }>
) {
  let serverFavorites = [...favorites];
  const token = xorEncrypt('e2e-fake-token', ENCRYPTION_KEY);
  const refresh = xorEncrypt('e2e-fake-refresh-token', ENCRYPTION_KEY);
  const userId = '1';

  await page.addInitScript(
    (payload: { token: string; refresh: string; userId: string }) => {
      try {
        window.localStorage.setItem('secure_userToken', payload.token);
        window.localStorage.setItem('secure_refreshToken', payload.refresh);
        window.localStorage.setItem('userId', payload.userId);
        window.localStorage.setItem('userName', 'E2E User');
        window.localStorage.setItem('isSuperuser', 'false');
      } catch {
        // ignore
      }
    },
    { token, refresh, userId }
  );

  // Keep auth hydration from invalidating the fake token, and make any lazy
  // server refresh return the same favorites we seeded into the cache.
  await mockFakeAuthApis(page);
  await page.route('**/api/user/*/favorite-travels/**', (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        serverFavorites.map((f) => ({
          id: f.id,
          name: f.title,
          url: f.url,
          slug: String(f.id),
          travel_image_thumb_url: '',
          updated_at: '2025-01-01T00:00:00.000Z',
        }))
      ),
    });
  });
  await page.route('**/api/travels/*/unmark-as-favorite/**', async (route) => {
    if (route.request().method() !== 'PATCH') {
      await route.continue();
      return;
    }
    const match = new URL(route.request().url()).pathname.match(/\/travels\/(\d+)\/unmark-as-favorite\//);
    const removedId = Number(match?.[1]);
    serverFavorites = serverFavorites.filter((favorite) => favorite.id !== removedId);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ favorite: false }),
    });
  });
}

test.describe('@smoke Favorites', () => {
  // Each scenario starts anonymously and installs its own session when needed.
  test.use({ storageState: ANON_STATE });

  test('empty web guest list offers discovery and optional sign-in', async ({ page }) => {
    await seedConsent(page);

    await page.goto('/favorites', { waitUntil: 'domcontentloaded', timeout: 120_000 });

    await expect(page.getByRole('heading', { name: 'В «Хочу поехать» пока пусто' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Найти маршруты', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Войти', exact: true }).click();
    await expect(page).toHaveURL((url) =>
      url.pathname === '/login'
      && url.searchParams.get('redirect') === '/favorites'
      && url.searchParams.get('intent') === 'favorites'
    );
  });

  test.describe(() => {
    test('authenticated user with no favorites sees the empty state', async ({ page }) => {
      await seedAuthAndFavorites(page, []);
      await seedConsent(page);

      await page.goto('/favorites', { waitUntil: 'domcontentloaded', timeout: 120_000 });

      await expect(page.getByText('В «Хочу поехать» пока пусто', { exact: true })).toBeVisible({
        timeout: 30_000,
      });
      await expect(
        page.getByText('Нажмите ♥ на карточке маршрута, чтобы добавить место, куда хотите поехать.', {
          exact: true,
        })
      ).toBeVisible();
      // The auth gate must NOT be shown for an authenticated user.
      await expect(page.getByText('Войдите в аккаунт', { exact: true })).toHaveCount(0);
    });

    test('authenticated user sees a saved favorite and can remove it', async ({ page }) => {
      const favorite = { id: 990001, title: 'E2E Saved Favorite', url: '/travels/990001' };
      await seedAuthAndFavorites(page, [favorite]);
      await seedConsent(page);

      await page.goto('/favorites', { waitUntil: 'domcontentloaded', timeout: 120_000 });

      await expect(page.getByText('Хочу поехать', { exact: true }).first()).toBeVisible({
        timeout: 30_000,
      });
      await expect(page.getByText(favorite.title, { exact: true }).first()).toBeVisible({
        timeout: 30_000,
      });

      const removeBtn = page.getByLabel('Удалить из «Хочу поехать»').first();
      await expect(removeBtn).toBeVisible();
      await removeBtn.click();
      await expect(page.getByText(favorite.title, { exact: true })).toHaveCount(0, {
        timeout: 15_000,
      });
    });
  });
});
