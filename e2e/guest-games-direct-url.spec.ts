import type { BrowserContext } from '@playwright/test'
import { test, expect } from './fixtures'
import { seedNecessaryConsent } from './helpers/storage'
import { viewportProfile } from './helpers/mobileProfile'

// #4272: у каждой игры свой адрес `/games/<slug>`. Прямая ссылка открывает игру манифеста,
// неизвестный адрес показывает «такой игры нет», старый `/games?quiz=<тема>` уводит на адрес темы.
const revision = 'games-direct-qa'
const media = '/travel-games-media/' + revision
const manifest = {
  schemaVersion: 1,
  revision,
  coloringIndexUrl: media + '/coloring.json',
  collections: [],
  decks: [{ id: 'kids', dataUrl: media + '/city.json', pdfUrl: media + '/city.pdf' }],
  quizzes: [{ id: 'poland', dataUrl: media + '/poland.json' }],
}

async function setup(context: BrowserContext) {
  await context.addInitScript(seedNecessaryConsent)
  await context.addInitScript(() => localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({
    version: 1, mode: 'explicit', locale: 'ru',
  })))
  // Каталог API пуст: занятие приходит только из манифеста.
  await context.route('**/api/games/activities/**', route => route.fulfill({ status: 404, json: { detail: 'Not found.' } }))
  await context.route('**/api/games/activities/?*', route => route.fulfill({ json: { count: 0, results: [] } }))
  await context.route('**/travel-games-media/manifest.json', route => route.fulfill({ json: manifest }))
  await context.route('**' + media + '/coloring.json', route => route.fulfill({ json: { schemaVersion: 1, sheets: [] } }))
  await context.route('**' + media + '/city.json', route => route.fulfill({
    json: { schemaVersion: 1, id: 'kids', cards: Array.from({ length: 12 }, (_, index) => ({
      title: 'Городская карточка ' + (index + 1), body: 'Найдите деталь на прогулке.',
    })) },
  }))
  await context.route('**' + media + '/poland.json', route => route.fulfill({
    json: { schemaVersion: 1, id: 'poland', locale: 'ru', title: 'Польша: викторина', questions: Array.from({ length: 3 }, (_, index) => ({
      id: 'q' + (index + 1), prompt: 'Вопрос о Польше ' + (index + 1),
      choices: [{ id: 'salt', label: 'Каменная соль' }, { id: 'iron', label: 'Железо' }],
      correctChoiceId: 'salt', explanation: 'Ответ для проверки игры.',
    })) },
  }))
}

/** Кнопка целиком в окне и не под нижним доком телефона (#4295). */
async function expectClearOfDock(page: import('@playwright/test').Page, name: string) {
  const button = page.getByRole('button', { name, exact: true })
  await expect(button).toBeVisible()
  const dock = page.getByTestId('footer-dock-wrapper')
  await expect.poll(async () => {
    const box = await button.boundingBox()
    if (!box) return 'no-box'
    const height = page.viewportSize()!.height
    const panel = await dock.isVisible() ? await dock.boundingBox() : null
    const bottom = panel ? panel.y : height
    return box.y >= 0 && box.y + box.height <= bottom ? 'clear' : `button=${box.y}-${box.y + box.height} limit=${bottom}`
  }, { timeout: 5_000 }).toBe('clear')
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  const mobile = viewport.width === 390

  test(`@smoke a direct link opens a manifest quiz with its round action in view at ${viewport.width}px (#4272)`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, ...viewportProfile(viewport, mobile) })
    try {
      await setup(context)
      const page = await context.newPage()
      await page.goto('/games/quiz-poland', { waitUntil: 'domcontentloaded' })
      await expect(page.getByRole('heading', { level: 1, name: 'Польша' }).first()).toBeVisible()
      await expectClearOfDock(page, 'Играть онлайн')
      await page.getByRole('button', { name: 'Играть онлайн', exact: true }).click()
      await page.getByRole('button', { name: 'Понятно', exact: true }).click()
      await expect(page.getByRole('heading', { name: 'Вопрос о Польше 1', exact: true })).toBeVisible()
      await expectClearOfDock(page, 'Каменная соль')
      await page.getByRole('button', { name: 'Каменная соль', exact: true }).click()
      await expectClearOfDock(page, 'Следующий вопрос')
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/games\/quiz-poland$/)
    } finally { await context.close() }
  })

  test(`@smoke a direct link opens a manifest deck round at ${viewport.width}px (#4272)`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, ...viewportProfile(viewport, mobile) })
    try {
      await setup(context)
      const page = await context.newPage()
      await page.goto('/games/gorodskie-sledopyty', { waitUntil: 'domcontentloaded' })
      await page.getByRole('button', { name: 'Играть онлайн', exact: true }).click()
      await expect(page.getByTestId('walk-game-active-card')).toBeVisible()
      await expectClearOfDock(page, 'Выполнили')
    } finally { await context.close() }
  })
}

test('@smoke an unknown address shows the «no such game» marker with a way to all games at 390px (#4272)', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, ...viewportProfile({ width: 390, height: 844 }, true) })
  try {
    await setup(context)
    const page = await context.newPage()
    await page.goto('/games/no-such-game-4272', { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('game-not-found')).toBeVisible()
    await expect(page.getByRole('heading', { level: 1, name: 'Такой игры нет' })).toBeVisible()
    await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute('content', /noindex/)
    await page.getByTestId('game-not-found').getByRole('link', { name: 'Все игры в дорогу' }).click()
    await expect(page).toHaveURL(/\/games$/)
  } finally { await context.close() }
})

test('@smoke the old quiz address replaces itself with the quiz address at 390px (#4272)', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, ...viewportProfile({ width: 390, height: 844 }, true) })
  try {
    await setup(context)
    const page = await context.newPage()
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await page.goto('/games?quiz=poland', { waitUntil: 'domcontentloaded' })
    await expect(page).toHaveURL(/\/games\/quiz-poland$/)
    await expect(page.getByRole('button', { name: 'Играть онлайн', exact: true })).toBeVisible()
    // Замена, а не новая запись: «назад» ведёт туда, откуда пришли, а не снова на старый адрес.
    await page.goBack()
    await expect(page).not.toHaveURL(/quiz=poland/)
  } finally { await context.close() }
})
