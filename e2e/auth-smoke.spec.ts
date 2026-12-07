import { test, expect } from './fixtures';
import { gotoWithRetry, preacceptCookies } from './helpers/navigation';
import { getTravelsListPath } from './helpers/routes';

test.describe('@smoke Auth smoke', () => {
  test('travels page loads (with storageState if available)', async ({ page }) => {
    await preacceptCookies(page);

    await gotoWithRetry(page, getTravelsListPath());

    // Page should render travel list (cards/skeletons) OR empty state OR landing hero on new homepage.
    await Promise.any([
      page.waitForSelector('[data-testid="travel-card-link"], [testID="travel-card-link"], [data-testid="travel-list-item-skeleton"], [testID="travel-list-item-skeleton"]', {
        timeout: 30_000,
      }),
      page.waitForSelector('[data-testid="list-travel-skeleton"], [testID="list-travel-skeleton"]', { timeout: 30_000 }),
      page.waitForSelector('text=/Пока нет (маршрутов|путешествий)/i', { timeout: 30_000 }),
      page.waitForSelector('text=Ничего не найдено', { timeout: 30_000 }),
      page.waitForSelector('[data-testid="results-count-wrapper"], [testID="results-count-wrapper"]', { timeout: 30_000 }),
      page.waitForSelector('text=Результаты', { timeout: 30_000 }),
      page.waitForSelector('text=Пиши о своих путешествиях', { timeout: 30_000 }),
    ]);
  });
});

test.describe('@smoke Auth return to filtered catalog (#3664)', () => {
  test.use({ storageState: { cookies: [], origins: [] }, locale: 'ru-RU' });

  for (const width of [390, 1440]) {
    test(`switching account forms preserves a nested catalog URL at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await preacceptCookies(page);

      const catalog = '/search?' + new URLSearchParams({
        search: 'Закопане', from: 'Kraków', from_lat: '50.06470', from_lng: '19.94500',
      });
      const article = '/travels/zakopane?returnTo=' + encodeURIComponent(catalog) + '#map';
      const subject = 'Что посмотреть вокруг Закопане';
      const query = new URLSearchParams({ redirect: article, intent: 'favorite', subject });
      await gotoWithRetry(page, '/registration?' + query);

      const hasContext = (url: URL, pathname: string) => {
        if (url.pathname !== pathname || url.searchParams.get('intent') !== 'favorite'
          || url.searchParams.get('subject') !== subject) return false;
        const redirect = url.searchParams.get('redirect');
        if (redirect !== article) return false;
        const articleUrl = new URL(redirect, url.origin);
        return articleUrl.searchParams.get('returnTo') === catalog && articleUrl.hash === '#map';
      };

      await page.getByRole('button', { name: 'Войти в аккаунт', exact: true }).click();
      await expect(page).toHaveURL(url => hasContext(url, '/login'));
      await page.getByRole('link', { name: 'Зарегистрируйтесь', exact: true }).click();
      await expect(page).toHaveURL(url => hasContext(url, '/registration'));
    });
  }
});
