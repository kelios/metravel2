import { expect, test, type Page, type Request } from '@playwright/test'

import {
  FALLBACK_TRAVEL_ID,
  FALLBACK_TRAVEL_SLUG,
  assertNoHorizontalScroll,
  gotoWithRetry,
  mockFallbackTravelDetails,
  preacceptCookies,
} from './helpers/navigation'

// #4275: блок «В дорогу» на странице статьи. Статья с занятиями получает строку-вход
// над текстом и панель после него; статья без занятий не делает ни одного игрового запроса.

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]

const longDescription = Array.from(
  { length: 30 },
  (_, index) => `<p>Абзац ${index + 1}. Описание маршрута для проверки блока «В дорогу».</p>`,
).join('')

const card = {
  slug: 'viktorina-zamki',
  legacy_id: '',
  kind: 'quiz',
  engine: '',
  edition: 1,
  title: 'Замки Беларуси',
  summary: '',
  content_locale: 'ru',
  source_locale: 'ru',
  available_locales: ['ru'],
  language_neutral: false,
  audience: [],
  age_min: null,
  age_max: null,
  players_min: 1,
  players_max: null,
  situations: [],
  minutes_min: null,
  minutes_max: null,
  works_offline: false,
  plays_aloud: false,
  quiet_mode: false,
  cover_url: null,
  cover_origin: '',
  print_url: null,
  print_locale: null,
  country_codes: ['BY'],
}

const isGameRequest = (request: Request): boolean => {
  const path = new URL(request.url()).pathname
  return path.includes('/games/activities') || path.includes('/travel-games-media/')
}

async function mockActivitiesFor(page: Page, body: unknown): Promise<string[]> {
  const seen: string[] = []
  await page.route(/\/games\/activities\/for\//, async route => {
    seen.push(route.request().url())
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
  })
  return seen
}

// В сезон адвента строка календаря на телефоне сменяет «В дорогу», поэтому дата задана явно.
const OFF_SEASON = '2027-03-15T12:00:00+01:00'
const ADVENT_SEASON = '2026-12-29T12:00:00+01:00'

async function openArticle(page: Page, overrides: Record<string, unknown>, now = OFF_SEASON) {
  await page.clock.setFixedTime(new Date(now))
  await preacceptCookies(page)
  await mockFallbackTravelDetails(page, { description: longDescription, ...overrides } as Parameters<typeof mockFallbackTravelDetails>[1])
  await gotoWithRetry(page, `/travels/${FALLBACK_TRAVEL_SLUG}`)
  await expect(page.getByTestId('travel-details-description')).toBeVisible({ timeout: 30_000 })
}

for (const viewport of VIEWPORTS) {
  test.describe(`«В дорогу» on an article, ${viewport.width}px (#4275)`, () => {
    test.use({ viewport })

    test('an article with activities gets the entry line and the block after the text', async ({ page }) => {
      const requests = await mockActivitiesFor(page, {
        count: 2,
        quiet: false,
        results: [
          { ...card, match_level: 'travel', match_target_id: String(FALLBACK_TRAVEL_ID) },
          { ...card, slug: 'quiz-belarus', legacy_id: 'belarus', title: 'Беларусь', match_level: 'country', match_target_id: 'BY' },
        ],
      })
      await openArticle(page, { activities_count: 1 })

      const line = page.getByTestId('travel-in-trip-line')
      await expect(line).toBeVisible({ timeout: 30_000 })
      await expect(line).toHaveText(/В дорогу: игры/)

      const panel = page.getByTestId('travel-in-trip-panel')
      await expect(panel).toBeAttached({ timeout: 30_000 })
      await expect(panel.getByText('Замки Беларуси')).toBeAttached()
      await expect(panel.getByText('Беларусь', { exact: true })).toBeAttached()
      await expect(page.getByTestId('travel-in-trip-catalog')).toHaveAttribute('href', '/games')
      expect(requests).toHaveLength(1)
      expect(requests[0]).toContain(`travel=${FALLBACK_TRAVEL_ID}`)

      // Строка-вход прокручивает статью к блоку и переносит туда фокус.
      await line.click()
      await expect(panel).toBeInViewport({ timeout: 10_000 })
      await expect(page.locator('#travel-in-trip')).toBeFocused()
      await assertNoHorizontalScroll(page)

      // Блок стоит после текста статьи и перед призывом сохранить маршрут.
      const order = await page.evaluate(() => {
        const top = (selector: string) => document.querySelector(selector)?.getBoundingClientRect().top ?? null
        return {
          text: top('[data-testid="travel-details-description"] p'),
          panel: top('[data-testid="travel-in-trip-panel"]'),
        }
      })
      expect(order.text).not.toBeNull()
      expect(order.panel).not.toBeNull()
      expect(order.text!).toBeLessThan(order.panel!)
    })

    test('the entry lines and the reading row take two rows at most', async ({ page }) => {
      await mockActivitiesFor(page, { count: 1, quiet: false, results: [{ ...card, match_level: 'travel', match_target_id: String(FALLBACK_TRAVEL_ID) }] })
      await openArticle(page, { activities_count: 1 }, ADVENT_SEASON)

      const advent = page.getByTestId('travel-advent-teaser')
      const inTrip = page.getByTestId('travel-in-trip-line')
      await expect(advent).toBeVisible({ timeout: 30_000 })
      const adventBox = (await advent.boundingBox())!
      if (viewport.width < 768) {
        await expect(inTrip).toBeHidden()
      } else {
        expect((await inTrip.boundingBox())!.y).toBe(adventBox.y)
      }
      const row = page.locator('[data-reader-toolbar-row]')
      const rowBox = (await row.boundingBox())!
      expect(rowBox.y).toBeGreaterThanOrEqual(adventBox.y + adventBox.height)
      expect(rowBox.height).toBe(44)
      await assertNoHorizontalScroll(page)
    })

    test('an article without activities makes no game requests and shows no block', async ({ page }) => {
      const gameRequests: string[] = []
      page.on('request', request => {
        if (isGameRequest(request)) gameRequests.push(request.url())
      })
      await openArticle(page, { activities_count: 0 })

      const scroll = page.getByTestId('travel-details-scroll')
      await scroll.evaluate((node: HTMLElement) => {
        node.scrollTop = node.scrollHeight
        node.dispatchEvent(new Event('scroll', { bubbles: true }))
      })
      // Отложенные секции статьи ниже текста уже отрисованы: если бы блок собирался
      // появиться, его запрос ушёл бы раньше подвала.
      await expect(page.getByTestId('travel-details-footer-resolved-frame')).toBeAttached({ timeout: 30_000 })

      await expect(page.getByTestId('travel-in-trip-line')).toHaveCount(0)
      await expect(page.getByTestId('travel-in-trip')).toHaveCount(0)
      expect(gameRequests).toEqual([])
    })
  })
}

test.describe('«В дорогу» gives way when the context is quiet (#4275)', () => {
  test.use({ viewport: VIEWPORTS[0] })

  test('the entry line and the block disappear together', async ({ page }) => {
    await mockActivitiesFor(page, {
      count: 1,
      quiet: true,
      results: [{ ...card, match_level: 'travel', match_target_id: String(FALLBACK_TRAVEL_ID) }],
    })
    await openArticle(page, { activities_count: 1 })

    await expect(page.getByTestId('travel-in-trip-line')).toHaveCount(0, { timeout: 30_000 })
    await expect(page.getByTestId('travel-in-trip')).toHaveCount(0)
  })
})
