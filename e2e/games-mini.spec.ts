import { test, expect } from './fixtures'
import { viewportProfile } from './helpers/mobileProfile'
import { seedNecessaryConsent } from './helpers/storage'

// #4285. Только локальные ответы каталога для тестов. Приёмка на сайте идёт на опубликованных выпусках.
const revision = 'mini-games-qa'
const media = `/travel-games-media/${revision}`
const pairs = [
  { travelId: 201, image: `${media}/a.webp`, label: 'Башня' },
  { travelId: 202, image: `${media}/b.webp`, label: 'Мост' },
]
const games = [
  { kind: 'reveal', travelId: 201, image: pairs[0].image, alt: 'Кирпичная кладка', options: ['Мост', 'Башня'], answer: 1 },
  { kind: 'memory', pairs },
  { kind: 'truefalse', items: [
    { travelId: 201, statement: 'Первое утверждение', isTrue: false, explain: 'Пояснение к первой карточке' },
    { travelId: 202, statement: 'Второе утверждение', isTrue: true, explain: 'Пояснение ко второй карточке' },
  ] },
  { kind: 'estimate', questions: [
    { travelId: 202, question: 'Длина моста', min: 0, max: 10, step: 1, answer: 6, unit: 'м' },
  ] },
] as const
const cards = games.map(({ kind }) => ({
  slug: `mini-qa-${kind}`, engine: kind, kind: 'mini-game', edition: 1, title: `Пятиминутка ${kind}`,
  content_locale: 'ru', source_locale: 'ru', available_locales: ['ru'], situations: ['waiting'], audience: ['family'],
}))
const bindings = pairs.map(({ travelId }) => ({ target_type: 'travel', target_id: String(travelId) }))

test.beforeEach(async ({ context }) => {
  await context.addInitScript(seedNecessaryConsent)
  await context.addInitScript(() => localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({
    version: 1, mode: 'explicit', locale: 'ru',
  })))
  await context.route('**/travel-games-media/manifest.json', route => route.fulfill({
    json: { schemaVersion: 1, revision, coloringIndexUrl: `${media}/index.json`, collections: [], decks: [], quizzes: [] },
  }))
  await context.route(`**${media}/index.json`, route => route.fulfill({ json: { schemaVersion: 1, sheets: [] } }))
  await context.route(url => pairs.some(pair => pair.image === url.pathname), route => {
    const color = new URL(route.request().url()).pathname === pairs[0].image ? 'brown' : 'blue'
    return route.fulfill({
      contentType: 'image/svg+xml',
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="${color}"/></svg>`,
    })
  })
  await context.route('**/api/games/activities/?*', route => route.fulfill({
    json: { count: cards.length, results: cards },
  }))
  for (const card of cards) {
    // В локальной сборке без SSR игру загружает деталь каталога, не маркер «не найдено».
    await context.route(`**/_expo/loaders/**/games/${card.slug}*`, route =>
      route.fulfill({ contentType: 'application/json', body: 'null' }))
    await context.route(`**/api/games/activities/${card.slug}/?*`, route => route.fulfill({
      json: { ...card, bindings, payload: { schemaVersion: 1, game: games.find(game => game.kind === card.engine) } },
    }))
  }
})

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test.describe(`@smoke mini-games at ${viewport.width}px (#4285)`, () => {
    test.use({ ...viewportProfile(viewport, viewport.width === 390), storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' })

    for (const { slug, engine, title } of cards) {
      test(`a guest opens ${engine} from the catalog and finishes the round`, async ({ page }) => {
        await page.goto('/games', { waitUntil: 'domcontentloaded' })
        await page.locator(`a[href="/games/${slug}?from=catalog"]`).click()
        await expect(page).toHaveURL(`/games/${slug}?from=catalog`)
        await expect(page.getByTestId('game-intro')).toContainText(title)
        await page.getByTestId('mini-play').click()
        await expect(page.getByTestId(`mini-${engine}`)).toBeVisible()
        await expect(page.getByTestId('mini-results')).toHaveCount(0)
        switch (engine) {
          case 'reveal':
            await page.getByTestId('mini-reveal-option-0').click()
            await expect(page.getByTestId('mini-reveal-miss')).toBeVisible()
            await page.getByTestId('mini-reveal-option-1').click()
            break
          case 'memory':
            // Идентификаторы принадлежат картам и сохраняются при перемешивании.
            for (const id of [0, 1, 2, 3]) await page.getByTestId(`mini-memory-card-${id}`).click()
            break
          case 'truefalse':
            await page.getByTestId('mini-truefalse-false').click()
            await expect(page.getByTestId('mini-truefalse-verdict')).toContainText('Пояснение к первой карточке')
            await page.getByTestId('mini-truefalse-next').click()
            await expect(page.getByTestId('mini-truefalse-card-1')).toContainText('Второе утверждение')
            await page.getByTestId('mini-truefalse-true').click()
            await page.getByTestId('mini-truefalse-next').click()
            break
          case 'estimate':
            await page.getByTestId('mini-estimate-plus').click()
            await expect(page.getByTestId('mini-estimate-value')).toContainText('6 м')
            await page.getByTestId('mini-estimate-submit').click()
            break
        }
        await page.getByTestId('mini-results').click()
        const finale = page.getByTestId('game-finale')
        await expect(finale).toBeVisible()
        await expect(finale.getByRole('link', { name: 'Все игры в дорогу' })).toHaveAttribute('href', '/games')
        await expect(finale.getByRole('button', { name: 'Сыграть ещё раз' })).toBeVisible()
        await expect(finale.getByTestId('game-scoreboard')).toHaveCount(0)
      })
    }

    test('a direct link permits two teams to earn and lose their own stakes', async ({ page }) => {
      await page.goto('/games/mini-qa-reveal', { waitUntil: 'domcontentloaded' })
      await page.getByTestId('mini-teams').click()
      await page.getByTestId('game-driver-notice').getByRole('button', { name: 'Понятно' }).click()
      await page.getByTestId('mini-bet-1-2').click()
      await expect(page.getByTestId('mini-show-answer')).toBeDisabled()
      await page.getByTestId('mini-bet-2-3').click()
      await page.getByTestId('mini-show-answer').click()
      await expect(page.getByTestId('mini-reveal-answer')).toContainText('Башня')
      await page.getByTestId('mini-right-1').click()
      await page.getByTestId('mini-settle').click()
      await page.getByTestId('mini-results').click()
      const scores = page.getByTestId('game-finale').getByTestId('game-scoreboard')
      await expect(scores.getByTestId('game-score-row-0')).toContainText(/Команда 1[^\d−-]*2\D*Больше всех/)
      await expect(scores.getByTestId('game-score-row-1')).toContainText(/Команда 2\D*[-−]3(?!\d)/)
    })
  })
}
