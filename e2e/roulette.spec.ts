import { test, expect } from './fixtures';
import { preacceptCookies } from './helpers/navigation';

const rouletteTravel = {
  id: 71001,
  slug: 'e2e-roulette-route',
  url: '/travels/e2e-roulette-route',
  name: 'E2E Roulette Route',
  cityName: 'Минск',
  countryName: 'Беларусь',
  publish: true,
  moderation: true,
  travel_image_thumb_url: '',
};

async function mockRouletteApi(page: import('@playwright/test').Page) {
  // Полный справочник стран (`/countries/`, 234 записи) рулетке не нужен:
  // дефолтные страны берутся из словаря фильтра `/countriesforsearch/`, который
  // страница грузит в любом случае. Считаем запросы, чтобы поймать регресс.
  let fullCountriesRequests = 0;
  await page.route('**/getFiltersTravel/**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      categories: [],
      categoryTravelAddress: [],
      companions: [],
      complexity: [],
      month: [],
      over_nights_stay: [],
      sortings: [],
      transports: [],
      year: '',
    }),
  }));
  await page.route('**/countriesforsearch/**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify([{ id: 3, name: 'Беларусь' }]),
  }));
  await page.route('**/countries/**', (route) => {
    fullCountriesRequests += 1;
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ id: 3, name: 'Беларусь' }]),
    });
  });
  await page.route('**/travels/facets/**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ total: 1, facets: {} }),
  }));
  await page.route('**/travels/random/**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ data: [rouletteTravel], total: 1 }),
  }));

  return { getFullCountriesRequests: () => fullCountriesRequests };
}

test.describe('Roulette', () => {
  test('spins and reaches a defined result or empty state', async ({ page }) => {
    await preacceptCookies(page);
    const { getFullCountriesRequests } = await mockRouletteApi(page);

    await page.goto('/roulette', { waitUntil: 'domcontentloaded' });

    const spin = page.getByRole('button', { name: 'Крутить рулетку' }).first();
    await expect(spin).toBeVisible({ timeout: 30_000 });
    await expect(spin).toBeEnabled();
    await spin.click();

    await expect(page.locator('[data-testid="travel-card-link"]').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('E2E Roulette Route', { exact: true }).first()).toBeVisible();

    expect(getFullCountriesRequests()).toBe(0);
  });
});

for (const mobile of [true, false]) {
  test.describe(`Roulette pool on ${mobile ? '390px touch' : '1440px keyboard'}`, () => {
    test.use({ viewport: { width: mobile ? 390 : 1440, height: 900 }, hasTouch: mobile });

    test('separates all countries from defaults and caps each roll at the settled unique pool', async ({ page }) => {
      await preacceptCookies(page);
      await mockRouletteApi(page);
      const defaults = [3, 160];
      await page.route('**/countriesforsearch/**', route => route.fulfill({ json: [
        { country_id: 3, title_ru: 'Беларусь' },
        { country_id: 160, title_ru: 'Польша' },
        { country_id: 112, title_ru: 'Люксембург' },
      ] }));
      type Scope = { countries?: number[]; year?: string };
      const getScope = (url: string): Scope => JSON.parse(new URL(url).searchParams.get('where') ?? '{}');
      const scopeCount = ({ countries, year }: Scope) =>
        year === '1900' ? 0 : countries?.includes(112) ? 2 : countries?.length === 1 ? 1 : 5;
      let releaseZero!: () => void;
      const zeroResponse = new Promise<void>(resolve => { releaseZero = resolve; });
      await page.route('**/travels/facets/**', async route => {
        const scope = getScope(route.request().url());
        if (scope.year === '1900') await zeroResponse;
        return route.fulfill({ json: { total: scopeCount(scope), facets: {} } });
      });
      const rolls: Scope[] = [];
      await page.route('**/travels/random/**', route => {
        const scope = getScope(route.request().url());
        rolls.push(scope);
        const candidates = Array.from({ length: scopeCount(scope) }, (_, index) => ({
          ...rouletteTravel,
          id: rouletteTravel.id + index,
          name: `E2E pool route ${index}`,
          slug: `e2e-pool-route-${index}`,
          url: `/travels/e2e-pool-route-${index}`,
        }));
        return route.fulfill({ json: { data: candidates.length ? [candidates[0], ...candidates] : [], total: candidates.length } });
      });
      await page.goto('/roulette', { waitUntil: 'domcontentloaded' });
      const main = page.getByRole('main');
      await expect(main).toHaveCount(1);
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      const skipMain = page.locator('a[data-skip-link][href="#route-main-content"]');
      await skipMain.focus();
      await skipMain.press('Enter');
      await expect(main).toHaveAttribute('id', 'route-main-content');
      await expect(main).toBeFocused();
      const activate = async (locator: import('@playwright/test').Locator) => {
        if (mobile) await locator.tap();
        else { await locator.focus(); await page.keyboard.press('Enter'); }
      };
      const panel = async () => {
        if (mobile) await activate(page.getByTestId('mobile-filters-button'));
      };
      const apply = async () => {
        if (mobile) await activate(page.getByTestId('filters-apply-button'));
      };
      const spin = page.getByRole('button', { name: 'Крутить рулетку' }).first();
      const cards = page.locator('[data-testid="travel-card-link"]');
      const pool = page.getByTestId('roulette-pool-countries');
      await expect(pool).toContainText('Беларусь, Польша');
      await panel();
      await activate(page.getByTestId('roulette-all-countries'));
      await apply();
      await expect(pool).toContainText('Все страны');
      await activate(spin);
      await expect(cards).toHaveCount(3);
      expect(rolls.at(-1)?.countries).toBeUndefined();
      await panel();
      await activate(page.getByTestId(mobile ? 'filters-apply-footer' : 'filters-header').getByRole('button', {
        name: 'Вернуть настройки по умолчанию', exact: true,
      }));
      await apply();
      await expect(pool).toContainText('Беларусь, Польша');
      await activate(spin);
      await expect(cards).toHaveCount(3);
      expect(rolls.at(-1)?.countries?.sort((a, b) => a - b)).toEqual(defaults);

      await panel();
      const openCountries = page.getByRole('button', { name: 'Развернуть Страны', exact: true });
      if (await openCountries.isVisible()) await activate(openCountries);
      await activate(page.getByRole('checkbox', { name: 'Беларусь', exact: true }));
      await activate(page.getByRole('checkbox', { name: 'Польша', exact: true }));
      await apply();
      await expect(pool).toContainText('Все страны');
      await panel();
      if (await openCountries.isVisible()) await activate(openCountries);
      await activate(page.getByRole('checkbox', { name: 'Люксембург', exact: true }));
      await apply();
      await expect(page.getByText('Нажми на компас: покажем 2 маршрута.')).toBeVisible();
      await activate(spin);
      await expect(cards).toHaveCount(2);
      expect(rolls.at(-1)?.countries).toEqual([112]);

      await panel();
      const year = page.getByRole('textbox', { name: 'Фильтр по году' });
      await year.fill('1900');
      await apply();
      await expect(cards).toHaveCount(0);
      await expect(page.getByTestId('roulette-confirmed-zero')).toHaveCount(0);
      releaseZero();
      const empty = page.getByTestId('roulette-confirmed-zero');
      await expect(empty).toBeVisible();
      await expect(spin).toHaveCount(0);
      await activate(empty.getByRole('button', { name: 'Вернуть настройки по умолчанию' }));
      await expect(pool).toContainText('Беларусь, Польша');
      await activate(spin);
      await expect(cards).toHaveCount(3);
      expect(rolls.at(-1)?.year).toBeUndefined();

      await panel();
      if (await openCountries.isVisible()) await activate(openCountries);
      await activate(page.getByRole('checkbox', { name: 'Беларусь', exact: true }));
      await apply();
      await expect(page.getByText('Нажми на компас: покажем 1 маршрут.')).toBeVisible();
      await activate(spin);
      await expect(cards).toHaveCount(1);
      expect(rolls.at(-1)?.countries).toEqual([160]);
    });
  });
}
