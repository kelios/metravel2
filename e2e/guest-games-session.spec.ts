import type { BrowserContext, Locator } from '@playwright/test'
import { test, expect } from './fixtures'
import { seedNecessaryConsent } from './helpers/storage'
import { viewportProfile } from './helpers/mobileProfile'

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
      await page.goto('/games?quiz=poland', { waitUntil: 'domcontentloaded' })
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
      await action(page.getByRole('button', { name: 'Начать заново' }))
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
      const deck = page.getByTestId('walk-game-deck-kids')
      const card = deck.getByTestId('walk-game-active-card')
      const title = card.getByRole('heading')
      const progress = (done: number) => card.getByText(`Ukończono ${done} z 5`, { exact: true })
      const click = (name: string) => action(deck.getByRole('button', { name, exact: true }))
      for (const name of ['Городские следопыты', 'Город на двоих']) {
        await expect(page.getByRole('button', { name: `Graj online: ${name}`, exact: true })).toBeVisible()
        await expect(page.getByRole('button', { name: `Pobierz PDF · A4: ${name}`, exact: true })).toBeVisible()
      }
      await click('Graj online: Городские следопыты')
      await expect(progress(0)).toBeVisible()
      const first = await title.innerText()
      await click('Przejdź do finału')
      await expect(deck.getByRole('button', { name: 'Zakończ grę', exact: true })).toBeVisible()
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
      await expect(deck.getByText(/Znajdźcie pięć/)).toBeVisible()
      await click('Wznów grę: Городские следопыты')
      await expect(title).toHaveText(third)
      await expect(progress(1)).toBeVisible()
      await click('Wróć do opisu gry')
      await page.reload({ waitUntil: 'domcontentloaded' })
      await expect(card).toBeHidden()
      await click('Wznów grę: Городские следопыты')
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
      await click('Zacznij od nowa')
      await action(page.getByRole('dialog').getByRole('button', { name: 'Zacznij od nowa', exact: true }))
      await expect(progress(0)).toBeVisible()
      await page.reload({ waitUntil: 'domcontentloaded' })
      await expect(progress(0)).toBeVisible()
    } finally { await context.close() }
  })
}
