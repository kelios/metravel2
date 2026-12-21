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

async function openPopup(page: Page, placeId: string | null, activities: unknown, options: {
  photo?: boolean
  description?: string
  beforeResponse?: Promise<void>
} = {}) {
  await preacceptCookies(page)
  const fulfillPng = (route: import('@playwright/test').Route) => route.fulfill({ status: 200, contentType: 'image/png', body: PNG })
  await page.route('**/proxy/tiles/osm/**', fulfillPng)
  await page.route('**/map-test-place.png*', fulfillPng)
  await page.route('**://*.tile.openstreetmap.org/**', fulfillPng)
  await page.addInitScript(() => window.localStorage.setItem('metravel_map_onboarding_completed', 'true'))
  await page.route('**/api/filterformap/**', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ categoryTravelAddress: [] }) }))
  const marker = {
    id: 94281, coord: '53.931290,27.645900', lat: '53.931290', lng: '27.645900',
    address: 'E2E Мирский замок', categoryName: 'Замок',
    travelImageThumbUrl: options.photo ? 'https://metravel.by/map-test-place.png' : '',
    travel_image_thumb_url: options.photo ? 'https://metravel.by/map-test-place.png' : '', urlTravel: '', articleUrl: '',
    ...(placeId ? { place_id: placeId } : {}),
    ...(options.description ? { source_count: 1, primary_source: {
      source_id: 'travel-address:94281', point_id: 94281, travel_id: 7,
      article_title: 'E2E Мирский замок', article_url: '/travels/e2e-mir',
      thumbnail_url: 'https://metravel.by/map-test-place.png', thumbnail_width: 400, thumbnail_height: 300,
      place_description: options.description,
    } } : {}),
  }
  await page.route(/\/api\/travels\/search_travels_for_map(?:_lite)?\//, route =>
    route.fulfill({ json: [marker] }))
  await page.route('**/api/map/clusters/**', route =>
    route.fulfill({ json: { clusters: [], markers: [marker], total_count: 1, source: 'places' } }))
  const requests: string[] = []
  await page.route(/\/api\/games\/activities\/for\//, async route => {
    requests.push(route.request().url())
    await options.beforeResponse
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(activities) })
  })
  await page.goto('/map', { waitUntil: 'domcontentloaded', timeout: 60_000 })
  await page.getByTestId('map-leaflet-wrapper').waitFor({ state: 'visible', timeout: 45_000 })
  await page.waitForSelector('.metravel-pin-marker', { state: 'visible', timeout: 30_000 })
  await page.locator('.metravel-pin-marker[title="E2E Мирский замок"]').click({ force: true })
  const popup = (page.viewportSize()?.width ?? 1280) <= 560
    ? page.getByTestId('map-place-bottom-card')
    : page.locator('.leaflet-popup')
  await popup.waitFor({ state: 'visible', timeout: 10_000 })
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

for (const width of [390, 1280]) {
  for (const withGame of [true, false]) {
    test(`the map popup keeps its geometry at ${width}px when a delayed ${withGame ? 'matching' : 'empty'} answer arrives (#4412)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 })
      let release!: () => void
      const beforeResponse = new Promise<void>(resolve => { release = resolve })
      const results = withGame ? [{ ...card, match_level: 'place', match_target_id: PLACE_ID }] : []
      const requests = await openPopup(page, PLACE_ID, { count: results.length, quiet: false, results }, { photo: true, beforeResponse })
      const reserve = page.getByTestId('place-popup-games-reserve')
      try {
        await expect(reserve).toBeAttached()
        await expect.poll(() => requests.length).toBe(1)
        const geometry = () => reserve.evaluate((node) => {
          const popup = node.closest('.leaflet-popup-content, [data-testid="map-place-bottom-card"]')
          const hero = popup?.querySelector('[aria-label="Открыть фото на весь экран"]')
          return {
            slot: Math.round(node.getBoundingClientRect().height),
            popup: Math.round(popup?.getBoundingClientRect().height ?? 0),
            hero: Math.round(hero?.getBoundingClientRect().height ?? 0),
          }
        })
        const before = await geometry()
        expect(before.slot).toBe(44)
        expect(before.popup).toBeGreaterThan(0)
        expect(before.hero).toBeGreaterThan(0)
        release()
        const line = reserve.getByTestId('activity-slot-line-place_card')
        if (withGame) {
          await expect(line).toBeVisible()
          await expect(line).toHaveText(/В дорогу: раскраска/)
        } else {
          await expect(reserve.getByTestId('activity-slot-frame-place_card')).toHaveCount(0)
          await expect(line).toHaveCount(0)
        }
        await expect.poll(geometry).toEqual(before)
      } finally {
        release()
      }
    })
  }
}

test('scrolls a desktop popup to its games line when the map height is capped (#4412)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openPopup(page, PLACE_ID, {
    count: 1, quiet: false, results: [{ ...card, match_level: 'place', match_target_id: PLACE_ID }],
  }, { photo: true })
  const popup = page.locator('.leaflet-popup')
  const body = popup.getByTestId('place-popup-scroll-body')
  const line = body.getByTestId('activity-slot-line-place_card')
  const hero = popup.getByRole('button', { name: 'Открыть фото на весь экран', exact: true })
  await expect(line).toBeVisible()
  const heroBox = await hero.boundingBox()
  expect(heroBox).not.toBeNull()
  // The actual map normally supplies this learned height. A tighter cap recreates
  // an overflowing body without depending on a particular editor's description.
  await popup.evaluate((node, maxHeight) => node.style.setProperty('--metravel-popup-max-h', `${maxHeight}px`), Math.round(heroBox!.height + 112))
  await expect.poll(() => body.evaluate(node => node.scrollHeight - node.clientHeight)).toBeGreaterThan(0)
  const heroOffset = () => hero.evaluate(node => Math.round(
    node.getBoundingClientRect().top - node.closest('.leaflet-popup-content')!.getBoundingClientRect().top,
  ))
  const before = await heroOffset()
  await line.scrollIntoViewIfNeeded()
  await expect(line).toBeInViewport()
  await expect.poll(() => body.evaluate(node => node.scrollTop)).toBeGreaterThan(0)
  expect(await heroOffset()).toBe(before)
})


// #4412 actual embedded map safe-area regression. Unlike the synthetic-cap test
// above, no test changes the live CSS variable or the popup's position.
test('fits a tall desktop popup and its full games row within the real map bounds', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const description = 'Описание места для проверки прокрутки. '.repeat(7).trim()
  await openPopup(page, PLACE_ID, {
    count: 1, quiet: false, results: [{ ...card, match_level: 'place', match_target_id: PLACE_ID }],
  }, { photo: true, description })
  const popup = page.locator('.leaflet-popup')
  const body = popup.getByTestId('place-popup-scroll-body')
  const hero = popup.getByRole('button', { name: 'Открыть фото на весь экран', exact: true })
  const line = body.getByTestId('activity-slot-line-place_card')
  await expect(body.getByTestId('map-place-description')).toHaveText(description)
  await expect(line).toBeVisible()
  const geometry = () => popup.evaluate(node => {
    const map = node.closest('.leaflet-container')!.getBoundingClientRect()
    const reserve = node.querySelector('[data-testid="activity-slot-line-place_card"]')!.getBoundingClientRect()
    const scroll = node.querySelector('[data-testid="place-popup-scroll-body"]')!.getBoundingClientRect()
    return {
      actualCap: parseFloat(node.style.getPropertyValue('--metravel-popup-max-h')),
      expectedCap: Math.max(0, Math.floor(map.height - 76 - 24 - 20)),
      wholeRowInMap: reserve.top >= map.top - 1 && reserve.bottom <= map.bottom + 1,
      wholeRowInBody: reserve.top >= scroll.top - 1 && reserve.bottom <= scroll.bottom + 1,
    }
  })
  const before = await hero.boundingBox()
  await expect.poll(async () => {
    const { actualCap, expectedCap } = await geometry()
    return actualCap === expectedCap
  }).toBe(true)
  await body.evaluate(node => { node.scrollTop = node.scrollHeight })
  await expect.poll(async () => {
    const { wholeRowInMap, wholeRowInBody } = await geometry()
    return wholeRowInMap && wholeRowInBody
  }).toBe(true)
  const after = await hero.boundingBox()
  expect(before).not.toBeNull()
  expect(after).not.toBeNull()
  // Initial Leaflet pan may finish after the first DOM paint, but scrolling
  // the body itself must never change the hero's natural height.
  expect(after!.height).toBeCloseTo(before!.height, 1)
  await line.click()
  await expect(page.getByTestId('activity-slot-place_card')).toBeVisible()
})
