import { test, expect } from './fixtures'
import { seedNecessaryConsent } from './helpers/storage'
import { viewportProfile } from './helpers/mobileProfile'

const revision = 'hunt-local-test'
const media = `/travel-games-media/${revision}`
const manifest = { schemaVersion: 1, revision, coloringIndexUrl: `${media}/coloring-index.json`, collections: [], decks: [], quizzes: [] }
const slug = 'hunt-grodno-kolozha'
const card = {
  slug, legacy_id: '', kind: 'hunt', engine: '', edition: 1, title: 'Найди деталь Коложской церкви',
  summary: 'Осмотрите древнюю кладку снаружи.', content_locale: 'ru', source_locale: 'ru', available_locales: ['ru'],
  language_neutral: false, audience: ['family'], situations: ['walk'], quiet_mode: true, works_offline: false,
  payload: { schemaVersion: 1, details: [{ id: 'kolozha-wall', questStepId: 125,
    prompt: 'Опишите своими словами, из чего сложены эти стены.',
    imageUrl: `https://metravel.by${media}/kolozha.webp` }] },
}
const contour = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><path d="M5 5H95V95H5Z" fill="none" stroke="black"/></svg>'

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`@smoke hunt uses server answer verdict without timer or score at ${viewport.width}px (#4288)`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, ...viewportProfile(viewport, viewport.width === 390) })
    try {
      await context.addInitScript(seedNecessaryConsent)
      await context.addInitScript(() => localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({
        version: 1, mode: 'explicit', locale: 'ru',
      })))
      await context.route('**/api/games/activities/?*', route => route.fulfill({ json: { count: 1, results: [card] } }))
      await context.route(`**/api/games/activities/${slug}/?*`, route => route.fulfill({ json: { ...card, bindings: [] } }))
      await context.route('**/travel-games-media/manifest.json', route => route.fulfill({ json: manifest }))
      await context.route(`**${media}/coloring-index.json`, route => route.fulfill({ json: { schemaVersion: 1, sheets: [] } }))
      await context.route(`**${media}/kolozha.webp`, route => route.fulfill({ body: contour, contentType: 'image/svg+xml' }))
      const requests: string[] = []
      await context.route('**/api/quest-steps/125/check-answer/', route => {
        requests.push(route.request().postDataJSON().answer)
        if (requests.length === 1) return route.fulfill({ status: 503, json: { detail: 'Unavailable' } })
        return route.fulfill({ json: { correct: requests.length > 2 } })
      })
      const page = await context.newPage()
      await page.goto(`/games/${slug}`, { waitUntil: 'domcontentloaded' })
      await page.getByRole('button', { name: 'Начать поиск' }).click()
      await expect(page.getByTestId('game-hunt-detail')).toBeVisible()
      const answer = page.getByLabel('Ваш ответ')
      const check = page.getByRole('button', { name: 'Проверить ответ' })
      await expect(check).toBeDisabled()
      await answer.fill('Описание кладки')
      await check.click()
      await expect(page.getByRole('alert')).toHaveText(/Не удалось проверить ответ/)
      await expect(answer).toHaveValue('Описание кладки')
      await check.click()
      await expect(page.getByRole('alert')).toHaveText('Неверно.')
      await check.click()
      await expect(page.getByText('Верно!')).toBeVisible()
      await page.getByRole('button', { name: 'Дальше' }).click()
      await expect(page.getByTestId('game-hunt-finished')).toBeVisible()
      expect(requests).toEqual(['Описание кладки', 'Описание кладки', 'Описание кладки'])
    } finally { await context.close() }
  })
}
