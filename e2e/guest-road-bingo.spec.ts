import { test, expect } from './fixtures'
import { viewportProfile } from './helpers/mobileProfile'
import { seedNecessaryConsent } from './helpers/storage'

const path = '/games/road-bingo'
const cells = Array.from({ length: 16 }, (_, index) => ({
  text: `Synthetic test cell ${index + 1}`,
  symbol: 'tree',
}))
const payload = {
  schemaVersion: 1,
  cards: [
    { id: 'test-card', title: 'Synthetic test card', age: 'all', cells },
    { id: 'test-pictures', title: 'Synthetic picture card', age: '3-5', cells },
  ],
}
const activity = {
  slug: 'road-bingo', legacy_id: '', kind: 'bingo', engine: '', edition: 1, title: 'Synthetic road bingo',
  summary: '', content_locale: 'ru', source_locale: 'ru', available_locales: ['ru'], language_neutral: false,
  audience: ['family'], age_min: 3, age_max: null, players_min: 2, players_max: null, situations: ['car'],
  minutes_min: null, minutes_max: null, works_offline: true, plays_aloud: false, quiet_mode: true,
  cover_url: null, cover_origin: '', print_url: null, print_locale: null, country_codes: ['BY', 'PL'],
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`@smoke plays road bingo offline after load and opens an A4 sheet at ${viewport.width}px (#4286)`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, ...viewportProfile(viewport, viewport.width === 390) })
    try {
      await context.addInitScript(seedNecessaryConsent)
      await context.addInitScript(() => localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({
        version: 1, mode: 'explicit', locale: 'ru',
      })))
      // The public deployment requires the real published activity; this isolated test uses an explicit API fixture.
      await context.route('**/api/games/activities/road-bingo/?*', route =>
        route.fulfill({ json: { ...activity, payload, bindings: [] } }))
      await context.route('**/api/games/activities/?*', route =>
        route.fulfill({ json: { count: 1, results: [activity] } }))
      const page = await context.newPage()
      await page.goto(path, { waitUntil: 'domcontentloaded' })
      const grid = page.getByTestId('road-bingo-grid')
      await expect(grid.getByRole('button')).toHaveCount(16)
      // The SSR board is visible before hydration. Confirm one mark before going offline.
      const first = grid.getByRole('button', { name: cells[0].text, exact: true })
      await first.click()
      await expect(first).toHaveAttribute('aria-pressed', 'true')
      await context.setOffline(true)
      for (const cell of cells.slice(1, 4)) {
        const button = grid.getByRole('button', { name: cell.text, exact: true })
        await button.click()
        await expect(button).toHaveAttribute('aria-pressed', 'true')
      }
      await expect(page.getByText('Бинго! Выберите безопасное место для остановки и разминки.')).toBeVisible()
      await page.getByRole('button', { name: 'Synthetic picture card' }).click()
      await expect(grid.getByTestId('road-bingo-pictogram')).toHaveCount(16)
      const newWindow = page.waitForEvent('popup')
      await page.getByRole('button', { name: 'Печать А4' }).click()
      const popup = await newWindow
      await expect(popup.getByRole('heading', { name: 'Synthetic picture card' })).toBeVisible()
      await expect(popup.getByRole('button', { name: 'Печать А4' })).toBeVisible()
      await expect(popup.locator('.cell')).toHaveCount(16)
    } finally {
      await context.close()
    }
  })
}
