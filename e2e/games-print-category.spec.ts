import { test, expect } from './fixtures'
import { seedNecessaryConsent } from './helpers/storage'

const revision = 'print-category-test'
const media = `/travel-games-media/${revision}`
const file = `${media}/sheet-a4.pdf`
const booklet = `${media}/booklet.pdf`
const manifest = {
  schemaVersion: 1,
  revision,
  coloringIndexUrl: `${media}/coloring-index.json`,
  quizzes: [],
  decks: [],
  collections: [{ id: 'test-booklet', title: 'Пробный сборник', pdfUrl: booklet, sheetCount: 1 }],
}
const index = {
  schemaVersion: 1,
  sheets: [{ id: 'test-sheet', travelId: 1, placeTitle: 'Пробный лист', pdfUrl: file, previewUrl: `${media}/sheet.webp` }],
}
const published = {
  slug: 'published-print-game', legacy_id: '', kind: 'coloring', edition: 1, title: 'Опубликованная игра',
  content_locale: 'ru', source_locale: 'ru', available_locales: ['ru'], language_neutral: true,
  audience: ['kids'], situations: ['print'], print_url: `https://metravel.by${file}`, print_locale: 'ru',
}

test('@smoke print rubric exposes public PDFs directly, but lists only published games as documents', async ({ context, page }) => {
  await context.addInitScript(seedNecessaryConsent)
  await context.addInitScript(() => localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({
    version: 1, mode: 'explicit', locale: 'ru',
  })))
  await context.route('**/api/games/activities/?*', route => route.fulfill({ json: { count: 1, results: [published] } }))
  await context.route('**/travel-games-media/manifest.json', route => route.fulfill({ json: manifest }))
  await context.route(`**${manifest.coloringIndexUrl}`, route => route.fulfill({ json: index }))
  await context.route(`**${file}`, route => route.fulfill({ body: 'PDF fixture', contentType: 'text/plain' }))

  await page.goto('/games')
  await expect(page.getByRole('link', { name: /PDF.*Пробный сборник/ })).toHaveAttribute('href', `https://metravel.by${booklet}`)

  await expect(page.getByRole('button', { name: /Скачать всю книжку.*Пробный сборник/ })).toBeVisible()

  await page.goto('/games/print')
  const sheet = page.getByRole('link', { name: /PDF.*Пробный лист/ })
  await expect(sheet).toHaveAttribute('href', `https://metravel.by${file}`)
  await expect(page.getByRole('link', { name: /PDF.*Пробный сборник/ })).toHaveAttribute('href', `https://metravel.by${booklet}`)
  await expect(page.getByRole('link', { name: 'Опубликованная игра' })).toHaveAttribute('href', '/games/published-print-game?from=catalog')
  const structuredData = page.locator('script[type="application/ld+json"][data-seo-jsonld="game-category"]')
  await expect.poll(() => structuredData.textContent()).toContain('https://metravel.by/games/published-print-game')
  expect(await structuredData.textContent()).not.toContain('test-sheet')
  await expect(page.locator('a[href*="raskraska-test-sheet"]')).toHaveCount(0)
  await sheet.press('Enter')
  await expect(page).toHaveURL(`https://metravel.by${file}`)
})
