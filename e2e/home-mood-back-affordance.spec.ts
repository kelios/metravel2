import { test, expect } from './fixtures';
import { preacceptCookies } from './helpers/navigation';

// #1725: с главной по подсказке «Замки» попадаешь в отфильтрованный список.
// Это результат перехода, а не раздел «Маршруты» из дока, поэтому на нём обязан
// быть один явный способ вернуться. Телефонная ширина — там дыра была самой
// заметной: в нижней панели пункта «Главная» нет вовсе.
test.use({
  locale: 'ru-RU',
  storageState: { cookies: [], origins: [] },
  viewport: { width: 390, height: 844 },
});

test.describe('@smoke Back affordance on a filtered list', () => {
  test('home mood chip → filtered search → back to home', async ({ page }) => {
    await preacceptCookies(page);

    await page.goto('/', { waitUntil: 'domcontentloaded' });

    // Ряд подсказок живёт на первом экране героя, скролл не нужен.
    const castlesChip = page.getByTestId('home-hero')
      .getByRole('button', { name: 'Замки и дворцы. Идея поездки', exact: true });
    await expect(castlesChip).toBeVisible();
    await castlesChip.click();

    await expect(page).toHaveURL(/\/search\?/);
    await expect.poll(() => new URL(page.url()).searchParams.get('categoryTravelAddress')).toBe('33,43');

    // Expo keeps the previous route mounted; only the active bar should own Back.
    const contextBar = page.locator('#main-navigation').getByTestId('header-context-bar');
    await expect(contextBar).toBeVisible({ timeout: 30_000 });

    const backButton = contextBar.getByRole('button', { name: 'Назад', exact: true });
    await expect(backButton).toBeVisible();

    await backButton.click();
    await expect(page).toHaveURL(/\/(index)?$/);
  });

  test('the same list without a filter stays a section and keeps no back row', async ({ page }) => {
    await preacceptCookies(page);

    await page.goto('/search', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1_500);

    await expect(page.getByTestId('header-context-bar')).toHaveCount(0);
  });
});
