import { test, expect } from '@playwright/test'
import { preacceptCookies } from './helpers/navigation'

test.describe('Guest catalog controls #4457 #4469', () => {
  test.use({ storageState: { cookies: [], origins: [] } })
  for (const [width, locale] of [[390, 'ru'], [1440, 'pl']] as const) {
    test(`community transport semantics and keyboard selection ${width} ${locale}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.addInitScript(value => {
        localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({ version: 1, mode: 'explicit', locale: value }))
      }, locale)
      await preacceptCookies(page)
      await page.goto('/trips/community')
      const catalog = page.getByTestId('community-routes')
      await expect(catalog.getByRole('heading', { level: 1 })).toHaveText(locale === 'ru' ? 'Маршруты сообщества' : 'Trasy społecznościowe')
      await expect(page.locator('h1')).toHaveCount(1)
      const choices = catalog.locator('[data-testid^="community-filter-transport-"]')
      await expect(choices.and(catalog.getByRole('button'))).toHaveCount(6)
      const all = page.getByTestId('community-filter-transport-all')
      const bike = page.getByTestId('community-filter-transport-bike')
      await expect(all).toHaveAttribute('aria-pressed', 'true')
      await all.focus()
      await page.keyboard.press('Tab')
      await page.keyboard.press('Tab')
      await expect(bike).toBeFocused()
      const bicycle = page.waitForRequest(req => req.method() === 'GET' && /\/public-trips\//.test(req.url()) &&
        new URL(req.url()).searchParams.get('transport_mode') === 'bicycle')
      await page.keyboard.press('Enter')
      await bicycle
      await expect(bike).toHaveAttribute('aria-pressed', 'true')
      await expect(bike).toBeFocused()
      await expect(catalog.locator('[aria-pressed="true"]')).toHaveCount(1)
      await page.keyboard.press('Shift+Tab')
      await page.keyboard.press('Shift+Tab')
      await expect(all).toBeFocused()
      await page.keyboard.press('Space')
      await expect(all).toHaveAttribute('aria-pressed', 'true')
      await expect(bike).toHaveAttribute('aria-pressed', 'false')
      await expect(all).toBeFocused()
      await expect(catalog.locator('[aria-pressed="true"]')).toHaveCount(1)
    })
  }
  for (const width of [320, 390]) {
    test(`result-map contextual link is a real 44px target and navigates ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 })
      await preacceptCookies(page)
      await page.goto('/places')
      const link = page.getByTestId('places-show-results-on-map')
      await expect(link).toBeVisible()
      await expect(link).toHaveRole('link')
      const target = await link.getAttribute('href')
      expect(target).toContain('view=map')
      const rect = await link.boundingBox()
      expect(rect?.height).toBeGreaterThanOrEqual(44)
      await link.focus()
      await expect(link).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(page).toHaveURL(/[?&]view=map(?:&|$)/)
    })
  }
})
