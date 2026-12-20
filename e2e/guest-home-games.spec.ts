import type { BrowserContext, Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { seedNecessaryConsent } from './helpers/storage'
import { viewportProfile } from './helpers/mobileProfile'

// #4283: секция «Игры в дорогу» на главной — после «Маршрутов на выходные», сезонный
// заголовок, до трёх карточек общего каталога и ссылка в каталог. Пустой каталог — секции
// нет, и рамка не держит под неё место.
const revision = 'home-games-qa'
const media = '/travel-games-media/' + revision
const manifest = {
  schemaVersion: 1,
  revision,
  coloringIndexUrl: media + '/coloring.json',
  collections: [{ id: 'belarus-poland-01', title: 'Раскраска в дорогу', pdfUrl: media + '/book.pdf', sheetCount: 9 }],
  decks: [{ id: 'kids', dataUrl: media + '/kids.json', pdfUrl: media + '/kids.pdf' }],
  quizzes: [{ id: 'belarus', dataUrl: media + '/belarus.json' }, { id: 'poland', dataUrl: media + '/poland.json' }],
}
const slotSelector = '[data-home-games-slot]'

async function setup(context: BrowserContext, { empty }: { empty: boolean }) {
  await context.addInitScript(seedNecessaryConsent)
  await context.addInitScript(() => localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({
    version: 1, mode: 'explicit', locale: 'ru',
  })))
  await context.route('**/api/games/activities/?*', route => route.fulfill({ json: { count: 0, next: null, previous: null, results: [] } }))
  await context.route('**/travel-games-media/manifest.json', route => (empty
    ? route.fulfill({ status: 503, body: 'unavailable' })
    : route.fulfill({ json: manifest })))
}

/** Домотать внутренний скроллер главной до рамки: IntersectionObserver видит её только в его окне. */
async function scrollToSlot(page: Page) {
  const slot = page.locator(slotSelector)
  await expect(slot).toBeAttached({ timeout: 30_000 })
  await expect.poll(() => slot.evaluate(node => {
    const scroller = node.closest('[data-home-runtime-layout]')
    if (!scroller) throw new Error('Home scroll region is missing')
    const top = node.getBoundingClientRect().top
    if (top > innerHeight * 0.5) scroller.scrollTop += Math.min(innerHeight * 0.6, top - innerHeight * 0.4)
    return node.querySelector('[data-home-games]') !== null
  }), { message: 'home games section settled', timeout: 30_000 }).toBe(true)
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  const mobile = viewport.width === 390
  test.describe(`home «Игры в дорогу» at ${viewport.width}px (#4283)`, () => {
    test.use(viewportProfile(viewport, mobile))

    test('shows the seasonal section with three cards right after the weekend routes', async ({ page, context }) => {
      await setup(context, { empty: false })
      await page.clock.setFixedTime(new Date(2026, 11, 20, 12))
      await page.goto('/', { waitUntil: 'domcontentloaded' })
      await scrollToSlot(page)

      const slot = page.locator(slotSelector)
      // Рамка — последний узел отложенного чанка выходных, после их подборки.
      expect(await slot.evaluate(node => node.parentElement?.querySelector('[data-testid="home-weekend-departure"]') !== null)).toBe(true)

      const section = page.getByTestId('home-games')
      await expect(section).toBeVisible()
      await expect(section.getByRole('heading', { level: 2 })).toHaveText('В дорогу на зимние каникулы')
      const cards = section.locator('[data-testid^="home-games-card-"]')
      await expect(cards).toHaveCount(3)
      // Общая карточка занятия (#4410): вся карточка — одна ссылка на страницу занятия с
      // источником `slot`; у книжки раскраски PDF — соседняя пилюля, а не кнопка внутри ссылки.
      const opens = section.getByRole('link', { name: /^Открыть: / })
      await expect(opens).toHaveCount(3)
      await expect(section.getByRole('button', { name: /^Скачать PDF/ })).toHaveCount(1)
      expect(await section.locator('a a, a button, a [role="button"]').count()).toBe(0)
      for (const href of await opens.evaluateAll(nodes => nodes.map(node => node.getAttribute('href')))) {
        expect(href).toMatch(/^\/games\/[a-z0-9-]+\?from=slot$/)
      }
      await expect(section.getByTestId('home-games-catalog')).toHaveAttribute('href', '/games')

      const boxes = await cards.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON() as DOMRect))
      if (mobile) {
        // Компактные карточки списком: один столбец одной ширины, каждая на своей строке.
        expect(new Set(boxes.map(box => Math.round(box.left))).size).toBe(1)
        expect(new Set(boxes.map(box => Math.round(box.top))).size).toBe(3)
        expect(Math.abs(boxes[0].width - boxes[2].width)).toBeLessThanOrEqual(1)
      } else {
        // Три колонки одной ширины в один ряд.
        expect(new Set(boxes.map(box => Math.round(box.top))).size).toBe(1)
        expect(Math.abs(boxes[0].width - boxes[2].width)).toBeLessThanOrEqual(1)
      }
      for (const box of boxes) expect(box.height).toBeGreaterThanOrEqual(44)
      // Готовая секция занимает свою высоту: резерв рамки снят.
      await expect(slot).toHaveCSS('min-height', '0px')
    })

    test('renders no section and keeps no space when the catalog is empty', async ({ page, context }) => {
      await setup(context, { empty: true })
      await page.goto('/', { waitUntil: 'domcontentloaded' })
      await scrollToSlot(page)

      const slot = page.locator(slotSelector)
      await expect(page.getByTestId('home-games')).toHaveCount(0)
      await expect(slot.locator('[data-home-games="empty"]')).toBeAttached()
      await expect(slot).toHaveCSS('margin-top', '0px')
      await expect.poll(() => slot.evaluate(node => node.getBoundingClientRect().height)).toBe(0)
    })
  })
}
