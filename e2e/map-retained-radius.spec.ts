import { test, expect } from './fixtures'
import { preacceptCookies } from './helpers/navigation'

test.use({
  locale: 'ru-RU',
  permissions: [],
  storageState: { cookies: [], origins: [] },
  viewport: { width: 1440, height: 900 },
})

test('a home shortcut overrides the radius of a retained map tab', async ({ page }) => {
  await preacceptCookies(page)
  await page.goto('/map?radius=100', { waitUntil: 'domcontentloaded' })
  const summary = page.getByTestId('map-radius-summary')
  await expect(summary).toBeVisible()
  await expect(summary.getByText('100 км · окрестности Минска', { exact: true })).toBeVisible()

  await page.locator('a[href="/"]').filter({ has: page.locator('[data-header-logo-wordmark]') }).click()
  await expect(page).toHaveURL((url) => url.pathname === '/')
  const shortcut = page.getByTestId('home-hero')
    .getByRole('button', { name: 'Карта до 60 км · по умолчанию от Минска. Подобрать идею поездки', exact: true })
  await expect(shortcut).toBeVisible()
  await shortcut.click()

  await expect(page).toHaveURL((url) => url.pathname === '/map' && url.searchParams.get('radius') === '60')
  await expect(summary).toBeVisible()
  await expect(summary.getByText('60 км · окрестности Минска', { exact: true })).toBeVisible()
  expect(new URL(page.url()).searchParams.get('radius')).toBe('60')
})
