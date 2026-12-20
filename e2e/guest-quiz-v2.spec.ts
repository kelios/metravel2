import { test, expect } from './fixtures'
import { viewportProfile } from './helpers/mobileProfile'
import { seedNecessaryConsent } from './helpers/storage'

const revision = 'games-quiz-v2-qa'
const media = '/travel-games-media/' + revision
const levels = ['age-8-10', 'age-11-14', 'adult']
const quiz = {
  schemaVersion: 2, id: 'poland', locale: 'ru', title: 'Викторина v2',
  questions: levels.flatMap(level => Array.from({ length: 12 }, (_, index) => ({
    id: `${level}-q${index + 1}`, level, prompt: `Проверочный вопрос ${level}: ${index + 1}`,
    choices: [{ id: 'a', label: 'Вариант А' }, { id: 'b', label: 'Вариант Б' }, { id: 'c', label: 'Вариант В' }],
    correctChoiceId: 'b', explanation: 'Пояснение к ответу.', sourceUrl: 'https://example.test/quiz-source',
    photo: { url: media + '/castle.webp', alt: 'Фото замка' },
    followUp: { kind: 'travel', slug: 'nesvizh-i-mir' },
  }))),
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`@smoke quiz v2 plays a ten-question level with follow-up and restores its sample at ${viewport.width}px (#4287)`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, ...viewportProfile(viewport, viewport.width === 390) })
    try {
      await context.addInitScript(seedNecessaryConsent)
      await context.addInitScript(() => localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({
        version: 1, mode: 'explicit', locale: 'ru',
      })))
      await context.route('**/api/games/activities/**', route => route.fulfill({ status: 404, json: { detail: 'Not found.' } }))
      await context.route('**/api/games/activities/?*', route => route.fulfill({ json: { count: 0, results: [] } }))
      await context.route('**/travel-games-media/manifest.json', route => route.fulfill({ json: {
        schemaVersion: 1, revision, coloringIndexUrl: media + '/coloring.json', collections: [], decks: [],
        quizzes: [{ id: 'poland', dataUrl: media + '/poland.json' }],
      } }))
      await context.route('**' + media + '/poland.json', route => route.fulfill({ json: quiz }))
      await context.route('**' + media + '/coloring.json', route => route.fulfill({ json: { schemaVersion: 1, sheets: [] } }))
      await context.route('https://metravel.by' + media + '/castle.webp', route =>
        route.fulfill({ contentType: 'image/gif', body: Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64') }),
      )
      const page = await context.newPage()
      await page.goto('/games/quiz-poland', { waitUntil: 'domcontentloaded' })
      await page.getByRole('button', { name: 'Играть онлайн', exact: true }).click()
      await page.getByRole('button', { name: 'Понятно', exact: true }).click()
      await expect(page.getByRole('button', { name: '8–10 лет', exact: true })).toBeVisible()
      await page.getByRole('button', { name: 'Для взрослых', exact: true }).click()

      const prompt = page.getByRole('heading', { name: /^Проверочный вопрос adult:/ })
      await expect(prompt).toBeVisible()
      await expect(page.getByRole('img', { name: 'Фото замка' })).toBeVisible()
      await expect(page.getByRole('link', { name: 'Читать статью' })).toHaveCount(0)
      const firstPrompt = await prompt.textContent()
      const answer = page.getByRole('button', { name: 'Вариант Б', exact: true })
      await answer.click()
      await expect(page.getByRole('link', { name: 'Читать статью' })).toHaveAttribute('href', '/travels/nesvizh-i-mir')
      await expect(page.locator('a[href*="example.test/quiz-source"]')).toHaveCount(0)
      await page.reload({ waitUntil: 'domcontentloaded' })
      await expect(prompt).toHaveText(firstPrompt!)
      await expect(page.getByRole('link', { name: 'Читать статью' })).toBeVisible()

      const seen = new Set([firstPrompt])
      for (let question = 2; question <= 10; question++) {
        await page.getByRole('button', { name: 'Следующий вопрос', exact: true }).click()
        await expect(prompt).toBeVisible()
        seen.add(await prompt.textContent())
        await answer.click()
      }
      expect(seen.size).toBe(10)
      await page.getByRole('button', { name: 'Посмотреть результат', exact: true }).click()
      await expect(page.getByTestId('game-finale')).toBeVisible()
    } finally { await context.close() }
  })
}
