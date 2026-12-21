import { test, expect } from './fixtures'
import { seedNecessaryConsent } from './helpers/storage'
import { viewportProfile } from './helpers/mobileProfile'

const revision = 'road-deck-safety-fixture'
const slug = 'voprosy-v-dorogu'
const title = 'Тестовая дорожная колода'
const card = {
  slug, legacy_id: '', kind: 'deck', engine: '', edition: 1, title, summary: 'Локальная проверка.',
  content_locale: 'ru', source_locale: 'ru', available_locales: ['ru'], language_neutral: false,
  audience: ['family'], situations: ['car', 'waiting'], plays_aloud: true, works_offline: true,
  payload: { schemaVersion: 1, cards: [
    { title: 'Первое задание', body: 'Назовите город.' },
    { title: 'Второе задание', body: 'Назовите цвет.' },
    { title: 'Финал', body: 'Раунд окончен.' },
  ] },
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`@smoke road deck safety cannot be skipped by reopening at ${viewport.width}px (#4293)`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, ...viewportProfile(viewport, viewport.width === 390) })
    try {
      await context.addInitScript(seedNecessaryConsent)
      await context.addInitScript(() => localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({
        version: 1, mode: 'explicit', locale: 'ru',
      })))
      // Only local fixtures answer game reads; no production write/analytics can
      // escape the browser even if consent or event timing regresses.
      await context.route('**/*', route =>
        ['GET', 'HEAD', 'OPTIONS'].includes(route.request().method()) ? route.continue() : route.abort())
      await context.route('**/api/games/activities/?*', route => route.fulfill({ json: { count: 1, results: [card] } }))
      await context.route(`**/api/games/activities/${slug}/?*`, route => route.fulfill({ json: { ...card, bindings: [] } }))
      await context.route('**/travel-games-media/manifest.json', route => route.fulfill({
        json: { schemaVersion: 1, revision, coloringIndexUrl: `/travel-games-media/${revision}/coloring-index.json`, collections: [], decks: [], quizzes: [] },
      }))
      await context.route(`**/travel-games-media/${revision}/coloring-index.json`, route => route.fulfill({ json: { schemaVersion: 1, sheets: [] } }))
      const page = await context.newPage()
      // Enter via the real catalog route rather than assuming unpublished SSR
      // fixture slugs exist in the production document gateway.
      const enter = async () => {
        await page.goto('/games', { waitUntil: 'domcontentloaded' })
        await page.getByTestId(`walk-game-deck-${slug}`).getByRole('link').click()
      }
      const play = page.getByRole('button', { name: 'Играть онлайн', exact: true })
      const warning = page.getByTestId('game-driver-safety')
      const round = page.getByTestId('walk-game-active-card')
      const confirm = page.getByRole('button', { name: 'Понятно', exact: true })
      await enter()
      await play.click()
      await expect(warning).toHaveText(/только для пассажиров/)
      await expect(round).toHaveCount(0)

      await enter()
      await expect(play).toBeVisible()
      await play.click()
      await expect(warning).toBeVisible()
      await confirm.click()
      await expect(round).toBeVisible()

      await enter()
      await expect(warning).toBeVisible()
      await expect(round).toHaveCount(0)
      await confirm.click()
      await expect(round).toBeVisible()
    } finally { await context.close() }
  })
}
