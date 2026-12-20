import type { Page } from '@playwright/test'

import { expect, test } from './fixtures'
import { preacceptCookies } from './helpers/navigation'

/**
 * #4281: строка «В дорогу» в попапе места на карте. Только точное совпадение места (UUID
 * `place_id`), строка появляется после ответа каталога и открывает нижний лист; у места без
 * занятий строки нет, кластеры и попап работают как раньше.
 */

const PLACE_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7'
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO8m2p8AAAAASUVORK5CYII=', 'base64')

const card = {
  slug: 'raskraska-mir', legacy_id: '', kind: 'coloring', engine: '', edition: 1,
  title: 'Мирский замок', summary: '', content_locale: 'ru', source_locale: 'ru', available_locales: ['ru'],
  language_neutral: true, audience: [], age_min: null, age_max: null, players_min: 1, players_max: null,
  situations: [], minutes_min: null, minutes_max: null, works_offline: true, plays_aloud: false, quiet_mode: false,
  cover_url: null, cover_origin: '', print_url: 'https://metravel.by/travel-games-media/e2e/mir-a4.pdf', print_locale: 'ru',
  country_codes: ['BY'],
}

async function openPopup(page: Page, placeId: string | null, activities: unknown) {
  await preacceptCookies(page)
  const fulfillPng = (route: import('@playwright/test').Route) => route.fulfill({ status: 200, contentType: 'image/png', body: PNG })
  await page.route('**/proxy/tiles/osm/**', fulfillPng)
  await page.route('**://*.tile.openstreetmap.org/**', fulfillPng)
  await page.addInitScript(() => window.localStorage.setItem('metravel_map_onboarding_completed', 'true'))
  await page.route('**/api/filterformap/**', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ categoryTravelAddress: [] }) }))
  await page.route('**/api/travels/search_travels_for_map/**', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify([{
      id: 94281, coord: '53.451000,26.473000', address: 'E2E Мирский замок', categoryName: 'Замок',
      travelImageThumbUrl: '', travel_image_thumb_url: '', urlTravel: '', articleUrl: '',
      ...(placeId ? { place_id: placeId } : {}),
    }]),
  }))
  const requests: string[] = []
  await page.route(/\/api\/games\/activities\/for\//, async route => {
    requests.push(route.request().url())
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(activities) })
  })
  await page.goto('/map', { waitUntil: 'domcontentloaded', timeout: 60_000 })
  await page.getByTestId('map-leaflet-wrapper').waitFor({ state: 'visible', timeout: 45_000 })
  await page.waitForSelector('.metravel-pin-marker', { state: 'visible', timeout: 30_000 })
  await page.locator('.metravel-pin-marker').first().click({ force: true })
  await page.locator('.leaflet-popup').waitFor({ state: 'visible', timeout: 10_000 })
  return requests
}

test.use({ viewport: { width: 1280, height: 900 } })

test('a place with its own coloring page gets the line that opens the sheet', async ({ page }) => {
  const requests = await openPopup(page, PLACE_ID, {
    count: 1, quiet: false, results: [{ ...card, match_level: 'place', match_target_id: PLACE_ID }],
  })
  const line = page.locator('.leaflet-popup').getByTestId('activity-slot-line-place_card')
  await expect(line).toBeVisible({ timeout: 20_000 })
  await expect(line).toHaveText(/В дорогу: раскраска/)
  expect(requests[0]).toContain(`place=${PLACE_ID}`)

  await line.click()
  await expect(page.getByTestId('activity-slot-place_card')).toBeVisible({ timeout: 10_000 })
  await expect(page.getByText('Мирский замок', { exact: true })).toBeVisible()
})

test('a point without place_id asks for no games and draws no line', async ({ page }) => {
  const requests = await openPopup(page, null, { count: 0, quiet: false, results: [] })
  await expect(page.locator('.leaflet-popup').getByRole('button', { name: 'Закрыть попап', exact: true })).toBeVisible()
  // Рамка рисуется вместе с телом попапа, до чанка и запроса: без неё запроса не будет и позже.
  await expect(page.locator('.leaflet-popup').getByTestId('activity-slot-frame-place_card')).toHaveCount(0)
  await expect(page.getByTestId('activity-slot-line-place_card')).toHaveCount(0)
  expect(requests).toEqual([])
})

test('a place whose only activity is its country quiz draws no line', async ({ page }) => {
  const requests = await openPopup(page, PLACE_ID, {
    count: 1, quiet: false, results: [{ ...card, kind: 'quiz', match_level: 'country', match_target_id: 'BY' }],
  })
  await expect.poll(() => requests.length, { timeout: 20_000 }).toBe(1)
  // Рамка снимается только решением «показать нечего», а не потому, что ответ ещё не разобран.
  await expect(page.getByTestId('activity-slot-frame-place_card')).toHaveCount(0)
  await expect(page.getByTestId('activity-slot-line-place_card')).toHaveCount(0)
})
