import type { BrowserContext, Locator } from '@playwright/test'
import { test, expect } from './fixtures'
import { seedNecessaryConsent } from './helpers/storage'
import { viewportProfile } from './helpers/mobileProfile'
import { waitForMoreSheetController } from './helpers/chrome'
import { ensureAuthedStorageFallback, mockFakeAuthApis } from './helpers/auth'
import { gamesStaticResources as ruGames } from '@/i18n/locales/ru/static/games_static'
import { resolveStaticRouteSeo } from '@/utils/seoRoutes/staticRoutes'

const revision = 'games-qa'
const media = '/travel-games-media/' + revision
const manifest = {
  schemaVersion: 1,
  revision,
  coloringIndexUrl: media + '/coloring.json',
  collections: [],
  decks: [
    { id: 'kids', dataUrl: media + '/city.json', pdfUrl: media + '/city.pdf' },
    { id: 'adults', dataUrl: media + '/two.json', pdfUrl: media + '/two.pdf' },
  ],
  quizzes: [{ id: 'poland', dataUrl: media + '/poland.json' }],
}

async function setup(context: BrowserContext, locale: 'ru' | 'pl') {
  await context.addInitScript(seedNecessaryConsent)
  await context.addInitScript(locale => localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({
    version: 1, mode: 'explicit', locale,
  })), locale)
  // This suite exercises the explicit legacy manifest fixture. A populated
  // local Django catalogue otherwise legitimately takes precedence over it.
  // Own both the detail miss and empty list, exactly as games-coloring does.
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
    json: { schemaVersion: 1, id: 'poland', locale: 'ru', title: 'Польша: викторина', questions: Array.from({ length: 10 }, (_, index) => ({
      id: 'q' + (index + 1), prompt: 'Вопрос о Польше ' + (index + 1),
      choices: [{ id: 'salt', label: 'Каменная соль' }, { id: 'iron', label: 'Железо' }, { id: 'gold', label: 'Золото' }],
      correctChoiceId: 'salt', explanation: 'Ответ для проверки игры.', sourceUrl: 'https://example.test/poland',
    })) },
  }))
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  const mobile = viewport.width === 390
  test(`@smoke RU road quiz retains the question, answers, and score across refresh at ${viewport.width}px (#3630)`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, ...viewportProfile(viewport, mobile) })
    try {
      await setup(context, 'ru')
      const page = await context.newPage()
      const action = (button: Locator) => mobile ? button.tap() : button.press('Enter')
      // #4272: у викторины свой адрес; до старта — описание, в машине — предупреждение водителю.
      await page.goto('/games/quiz-poland', { waitUntil: 'domcontentloaded' })
      await action(page.getByRole('button', { name: 'Играть онлайн', exact: true }))
      await action(page.getByRole('button', { name: 'Понятно', exact: true }))
      await expect(page.getByRole('heading', { name: 'Вопрос о Польше 1', exact: true })).toBeVisible()
      await action(page.getByRole('button', { name: 'Каменная соль', exact: true }))
      await expect(page.getByRole('heading', { name: 'Верно!' })).toBeVisible()
      await action(page.getByRole('button', { name: 'Следующий вопрос' }))
      await expect(page.getByRole('heading', { name: 'Вопрос о Польше 2', exact: true })).toBeVisible()
      await page.reload({ waitUntil: 'domcontentloaded' })
      await expect(page.getByText('Вопрос 2 из 10', { exact: true })).toBeVisible()
      const iron = page.getByRole('button', { name: 'Железо', exact: true })
      await action(iron)
      await expect(page.getByRole('heading', { name: 'Неверно.' })).toBeVisible()
      await page.reload({ waitUntil: 'domcontentloaded' })
      await expect(page.getByRole('heading', { name: 'Неверно.' })).toBeVisible()
      // #4297: после ответа варианты — подписанный итог, а не выключенные кнопки.
      await expect(iron).toHaveCount(0)
      await expect(page.getByRole('listitem').filter({ hasText: 'Железо' })).toContainText('Ваш ответ')
      await action(page.getByRole('button', { name: 'Следующий вопрос' }))
      for (let question = 3; question <= 10; question++) {
        await expect(page.getByText(`Вопрос ${question} из 10`, { exact: true })).toBeVisible()
        await action(iron)
        await action(page.getByRole('button', { name: question === 10 ? 'Посмотреть результат' : 'Следующий вопрос' }))
      }
      await expect(page.getByText('Правильных ответов: 1 из 10', { exact: true })).toBeVisible()
      await action(page.getByRole('button', { name: 'Сыграть ещё раз' }))
      await expect(page.getByText('Вопрос 1 из 10', { exact: true })).toBeVisible()
      await action(iron)
      // «Начать заново» — в меню «⋯» раунда.
      await action(page.getByRole('button', { name: 'Ещё действия', exact: true }))
      await action(page.getByRole('button', { name: 'Начать заново', exact: true }))
      await action(page.getByRole('dialog').getByRole('button', { name: 'Начать заново', exact: true }))
      await page.reload({ waitUntil: 'domcontentloaded' })
      await expect(page.getByText('Вопрос 1 из 10', { exact: true })).toBeVisible()
      await expect(iron).toBeEnabled()
    } finally { await context.close() }
  })

  test(`@smoke PL walk game resumes after reload and description without repeating visited cards at ${viewport.width}px (#3630 #3796 #3731 #3735)`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, ...viewportProfile(viewport, mobile) })
    try {
      await setup(context, 'pl')
      const page = await context.newPage()
      const action = (button: Locator) => mobile ? button.tap() : button.press('Enter')
      await page.goto('/games', { waitUntil: 'domcontentloaded' })
      for (const name of ['Городские следопыты', 'Город на двоих']) {
        await expect(page.getByRole('link', { name: `Graj online: ${name}`, exact: true })).toBeVisible()
        await expect(page.getByRole('button', { name: `Pobierz PDF · A4: ${name}`, exact: true })).toBeVisible()
      }
      // #4272: колода играется на своём адресе.
      await action(page.getByRole('link', { name: 'Graj online: Городские следопыты', exact: true }))
      await expect(page).toHaveURL(/\/games\/gorodskie-sledopyty\?from=catalog$/)
      const card = page.getByTestId('walk-game-active-card')
      const title = card.getByRole('heading')
      const progress = (done: number) => page.getByText(`Ukończono ${done} z 5`, { exact: true })
      const click = (name: string) => action(page.getByRole('button', { name, exact: true }))
      await click('Graj online')
      await expect(progress(0)).toBeVisible()
      const first = await title.innerText()
      await click('Przejdź do finału')
      // An early finale names what the button does: the walk ends with this count.
      await expect(page.getByRole('button', { name: 'Zakończ spacer teraz', exact: true })).toBeVisible()
      await click('Wróć do zadań')
      await expect(title).toHaveText(first)
      await expect(progress(0)).toBeVisible()
      await click('Zrobione')
      await expect(progress(1)).toBeVisible()
      await expect(title).not.toHaveText(first)
      const second = await title.innerText()
      await click('Przejdź do finału')
      await click('Wróć do zadań')
      await expect(title).toHaveText(second)
      await expect(progress(1)).toBeVisible()
      await page.reload({ waitUntil: 'domcontentloaded' })
      await expect(progress(1)).toBeVisible()
      await expect(title).toHaveText(second)
      await click('Pomiń')
      await expect(title).not.toHaveText(second)
      const third = await title.innerText()
      expect(third).not.toBe(first)
      await click('Wróć do opisu gry')
      await expect(card).toBeHidden()
      await expect(page.getByTestId('game-intro').getByText(/Znajdźcie pięć/)).toBeVisible()
      await click('Graj online')
      await expect(title).toHaveText(third)
      await expect(progress(1)).toBeVisible()
      await click('Wróć do opisu gry')
      await page.reload({ waitUntil: 'domcontentloaded' })
      await expect(page.getByTestId('game-intro')).toBeVisible()
      await expect(card).toBeHidden()
      await click('Graj online')
      await expect(title).toHaveText(third)
      await expect(progress(1)).toBeVisible()
      const seen = [first, second, third]
      for (let count = 0; count < 3; count++) {
        await click('Pomiń')
        await expect(title).not.toHaveText(seen.at(-1)!)
        const next = await title.innerText()
        expect(seen).not.toContain(next)
        seen.push(next)
      }
      await expect(progress(1)).toBeVisible()
      await click('Więcej działań')
      await click('Zacznij od nowa')
      await action(page.getByRole('dialog').getByRole('button', { name: 'Zacznij od nowa', exact: true }))
      await expect(progress(0)).toBeVisible()
      await page.reload({ waitUntil: 'domcontentloaded' })
      await expect(progress(0)).toBeVisible()
    } finally { await context.close() }
  })
}

// #4295: после ответа основное действие раунда не уходит под плавающий нижний док телефона.
test('@smoke RU road quiz keeps the next-step button above the bottom dock after an answer at 390px (#4295)', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, ...viewportProfile({ width: 390, height: 844 }, true) })
  try {
    await setup(context, 'ru')
    // Реальные вопросы с пояснением и источником уносят кнопку ниже сгиба; короткая заглушка этого не воспроизводит.
    const longExplanation = Array.from({ length: 12 }, () => 'Ответ для проверки игры в дороге.').join(' ')
    await context.route('**' + media + '/poland.json', route => route.fulfill({
      json: { schemaVersion: 1, id: 'poland', locale: 'ru', title: 'Польша: викторина', questions: Array.from({ length: 10 }, (_, index) => ({
        id: 'q' + (index + 1), prompt: 'Вопрос о Польше ' + (index + 1),
        choices: [{ id: 'salt', label: 'Каменная соль' }, { id: 'iron', label: 'Железо' }, { id: 'gold', label: 'Золото' }],
        correctChoiceId: 'salt', explanation: longExplanation, sourceUrl: 'https://example.test/poland',
      })) },
    }))
    const page = await context.newPage()
    await page.goto('/games/quiz-poland', { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'Играть онлайн', exact: true }).tap()
    await page.getByRole('button', { name: 'Понятно', exact: true }).tap()
    await expect(page.getByRole('heading', { name: 'Вопрос о Польше 1', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Каменная соль', exact: true }).tap()
    await expect(page.getByRole('heading', { name: 'Верно!' })).toBeVisible()
    const next = page.getByRole('button', { name: 'Следующий вопрос' })
    const dock = page.getByTestId('footer-dock-wrapper')
    await expect(next).toBeVisible()
    await expect(dock).toBeVisible()
    // Прокрутка к действию — плавная/асинхронная: геометрия сходится в условии, а не по sleep.
    await expect.poll(async () => {
      const [button, panel] = await Promise.all([next.boundingBox(), dock.boundingBox()])
      if (!button || !panel) return 'no-box'
      const viewportHeight = page.viewportSize()!.height
      const overlap = Math.min(button.y + button.height, panel.y + panel.height) - Math.max(button.y, panel.y)
      const fullyVisible = button.y >= 0 && button.y + button.height <= viewportHeight
      return overlap <= 0 && fullyVisible && button.y + button.height <= panel.y ? 'clear' : `overlap=${overlap} button=${button.y}-${button.y + button.height} dock=${panel.y}`
    }, { timeout: 5_000 }).toBe('clear')
  } finally { await context.close() }
})

// #4296: SSR-заголовок `/games` не должен теряться при клиентском переходе без перезагрузки.
test('@smoke games tab title is set after a client-side navigation to /games at 390px (#4296)', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, ...viewportProfile({ width: 390, height: 844 }, true) })
  try {
    await setup(context, 'ru')
    const page = await context.newPage()
    const expected = resolveStaticRouteSeo('/games', (key: string) => ruGames[key.replace('gamesStatic:', '') as keyof typeof ruGames] as string)!.title
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    expect(await page.title()).not.toBe(expected)
    await page.evaluate(() => { (window as unknown as { __clientNavMarker: boolean }).__clientNavMarker = true })
    // Раздел игр — в листе «Ещё» нижнего дока телефона: ссылка внутри сайта, не `goto`.
    // Лист открывается одним тапом после готовности контроллера (#3849): повтор тапа скрыл бы потерянный первый.
    const gamesItem = page.getByTestId('footer-more-item-games')
    await waitForMoreSheetController(page)
    await page.getByTestId('footer-dock-wrapper').getByTestId('footer-item-more').tap()
    await expect(gamesItem).toBeVisible()
    await expect(gamesItem).toHaveAccessibleName(ruGames.navTitle)
    await gamesItem.tap()
    await expect(page).toHaveURL(/\/games$/)
    // Заголовок есть и в шапке экрана, и в теле страницы: достаточно любого из них.
    await expect(page.getByRole('heading', { level: 1, name: ruGames.catalogTitle }).first()).toBeVisible()
    await expect.poll(() => page.title(), { timeout: 5_000 }).toBe(expected)
    // Переход клиентский: маркер окна пережил навигацию, документ не перезагружался.
    expect(await page.evaluate(() => (window as unknown as { __clientNavMarker?: boolean }).__clientNavMarker)).toBe(true)
    const category = page.locator('a[href="/games/car"]').first()
    await expect(category).toBeVisible()
    await category.click()
    await expect(page).toHaveURL(/\/games\/car$/)
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://metravel.by/games/car')
  } finally { await context.close() }
})

// #4404: вошедший игрок — факт завершения уходит в `PUT /api/games/progress/` (бэкенд #4279)
// без состояния раунда; на входе — `GET` прогресса аккаунта.
test('signed-in account sends the finished road quiz to PUT /api/games/progress/ at 1440px (#4404)', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, ...viewportProfile({ width: 1440, height: 900 }, false) })
  try {
    await setup(context, 'ru')
    const page = await context.newPage()
    await ensureAuthedStorageFallback(page, { userId: '4404' })
    await mockFakeAuthApis(page)
    let reads = 0
    const writes: { activities: Record<string, Record<string, unknown>> }[] = []
    await page.route(url => url.pathname === '/api/games/progress/', async route => {
      const request = route.request()
      if (request.method() === 'GET') {
        reads += 1
        return route.fulfill({ json: { activities: {} } })
      }
      if (request.method() !== 'PUT') return route.fallback()
      const body = request.postDataJSON() as { activities: Record<string, Record<string, unknown>> }
      writes.push(body)
      return route.fulfill({ json: { activities: body.activities, unknown: [], rejected: [] } })
    })

    const action = (button: Locator) => button.press('Enter')
    await page.goto('/games/quiz-poland', { waitUntil: 'domcontentloaded' })
    await action(page.getByRole('button', { name: 'Играть онлайн', exact: true }))
    await action(page.getByRole('button', { name: 'Понятно', exact: true }))
    for (let question = 1; question <= 10; question++) {
      await expect(page.getByText(`Вопрос ${question} из 10`, { exact: true })).toBeVisible()
      await action(page.getByRole('button', { name: 'Каменная соль', exact: true }))
      await action(page.getByRole('button', { name: question === 10 ? 'Посмотреть результат' : 'Следующий вопрос' }))
    }
    await expect(page.getByText('Правильных ответов: 10 из 10', { exact: true })).toBeVisible()

    await expect.poll(() => reads, { timeout: 10_000 }).toBeGreaterThanOrEqual(1)
    // Запись с дебаунсом: ждём снимок с завершением.
    await expect.poll(() => writes.at(-1)?.activities['quiz:poland'], { timeout: 15_000 }).toMatchObject({
      status: 'completed', bestScore: 10, firstCompletedAt: expect.any(String),
    })
    // Только факты занятия: ни раунда, ни места в колоде, ни заданий маршрута.
    for (const body of writes) {
      expect(Object.keys(body)).toEqual(['activities'])
      for (const record of Object.values(body.activities)) {
        expect(Object.keys(record).sort()).toEqual(['bestScore', 'edition', 'firstCompletedAt', 'status'])
      }
    }
    // Ходы раунда запросов не делают: начало и завершение — не больше двух записей.
    expect(writes.length).toBeLessThanOrEqual(2)
  } finally { await context.close() }
})


test('@smoke guest sees quiz completion and best score in catalog after finale (#4428)', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, ...viewportProfile({ width: 390, height: 844 }, true) })
  try {
    await setup(context, 'ru')
    const page = await context.newPage()
    await page.goto('/games/quiz-poland', { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'Играть онлайн', exact: true }).tap()
    await page.getByRole('button', { name: 'Понятно', exact: true }).tap()
    for (let question = 1; question <= 10; question++) {
      await expect(page.getByText(`Вопрос ${question} из 10`, { exact: true })).toBeVisible()
      await page.getByRole('button', { name: 'Каменная соль', exact: true }).tap()
      await page.getByRole('button', { name: question === 10 ? 'Посмотреть результат' : 'Следующий вопрос' }).tap()
    }
    await expect(page.getByText('Правильных ответов: 10 из 10', { exact: true })).toBeVisible()
    await page.goto('/games', { waitUntil: 'domcontentloaded' })
    const link = page.getByRole('link', { name: 'Польша', exact: true })
    await expect(link).toHaveAccessibleDescription('Пройдено · 10/10')
    await expect(link.getByText('Пройдено · 10/10', { exact: true })).toBeVisible()
  } finally { await context.close() }
})
