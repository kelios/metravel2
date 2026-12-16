import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'
import {
  ensureAuthedStorageFallback,
  mockFakeAuthApis,
} from './helpers/auth'

/**
 * #4263: уход с вкладки «Маршрут» во время начального зума Leaflet.
 * Поездка и авторизация — те же, что в e2e/trip-route-import.spec.ts.
 * GPX/KML не нужны: падает основная карта двух точек.
 */

const TRIP_ID = 99003

const savedPoints = [
  {
    id: 1,
    point_type: 'custom',
    order: 1,
    title: 'Закопане',
    description: '',
    lat: 49.2992,
    lng: 19.9496,
  },
  {
    id: 2,
    point_type: 'custom',
    order: 2,
    title: 'Кузьнице',
    description: '',
    lat: 49.2705,
    lng: 19.9483,
  },
]

const VIEWPORTS = [
  { name: 'mobile', width: 390, height: 844 },
  { name: 'desktop', width: 1440, height: 1000 },
] as const

function seedConsent(page: Page) {
  return page.addInitScript(() => {
    try {
      window.localStorage.setItem(
        'metravel_consent_v1',
        JSON.stringify({ necessary: true, analytics: false, date: '2026-01-01T00:00:00.000Z' }),
      )
    } catch {
      // ignore
    }
  })
}

async function setupFakeAuth(page: Page) {
  await ensureAuthedStorageFallback(page)
  await mockFakeAuthApis(page)
}

async function waitForFakeAuth(page: Page) {
  await expect
    .poll(() => page.evaluate(() => Boolean(window.localStorage.getItem('userId'))), {
      timeout: 15_000,
    })
    .toBe(true)
}

const buildTrip = (ownerId: number) => ({
  id: TRIP_ID,
  title: 'E2E импорт трека',
  description: 'Проверка загрузки GPX/KML',
  start_date: '2026-09-01T09:00:00',
  status: 'planned',
  transport_mode: 'walk',
  bike_type: 'regular',
  owner: ownerId,
  participants: [],
  route: { points: savedPoints },
  route_geometry: savedPoints.map((point) => [point.lng, point.lat]),
  route_summary: {
    distance_km: 3.2,
    duration_min: 48,
    elevation_gain_m: 120,
    stops_count: 0,
    provider: 'direct',
  },
  routing_state: {
    provider: 'direct',
    is_optimal: false,
    fallback_reason: 'routing_provider_unavailable',
    warnings: [],
  },
  is_public: false,
  max_participants: 4,
})

async function mockTrip(page: Page) {
  await page.route('**/api/trips/route-templates/', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  )
  await page.route(`**/api/trips/planned/${TRIP_ID}/routes/`, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  )
  await page.route(`**/api/trips/${TRIP_ID}/route-summary/`, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ trip: TRIP_ID, provider: 'fallback', status: 'unavailable', polyline: null }),
    }),
  )
  await page.route(`**/api/trips/planned/${TRIP_ID}/`, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.fallback()
      return
    }
    await waitForFakeAuth(page)
    const ownerId = await page.evaluate(() => Number(window.localStorage.getItem('userId')))
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(buildTrip(ownerId)),
    })
  })
}

const collectPageErrors = (page: Page) => {
  const pageErrors: string[] = []
  page.on('pageerror', (error) => {
    pageErrors.push(error instanceof Error ? error.message : String(error))
  })
  return pageErrors
}

/**
 * Leaflet 1.9 вызывает конец зума ещё и через 250 мс после старта.
 * Окно длиннее таймера: ошибка пришла бы `pageerror`, её отсутствие — условие.
 */
const zoomEndWindowError = (page: Page) =>
  page.waitForEvent('pageerror', { timeout: 1_000 }).then(
    (error) => (error instanceof Error ? error.message : String(error)),
    () => null,
  )

/** Класс зума висит ~250 мс. Проверка на каждом кадре не пропускает это окно. */
const waitForOpeningZoom = (page: Page) =>
  page.waitForFunction(
    () => Boolean(document.querySelector('.leaflet-container .leaflet-zoom-anim')),
    undefined,
    { timeout: 15_000, polling: 'raf' },
  )

const leavePeopleDuringZoom = async (page: Page) => {
  await waitForOpeningZoom(page)
  const pendingError = zoomEndWindowError(page)
  await page.getByTestId('trip-plan-tab-people').click()
  await expect(page.getByTestId('trip-participants')).toBeVisible({ timeout: 15_000 })
  expect(await pendingError).toBeNull()
}

const openPlanner = async (page: Page, viewport: { width: number; height: number }) => {
  await page.setViewportSize(viewport)
  await page.goto(`/trips/plan/${TRIP_ID}`, { waitUntil: 'domcontentloaded' })
  await waitForFakeAuth(page)
}

const expectMapShowsRoute = async (page: Page) => {
  await page.getByTestId('trip-plan-tab-route').click()
  const map = page.getByTestId('trip-plan-route-map')
  await expect(map.locator('.leaflet-container')).toBeVisible({ timeout: 20_000 })
  await expect
    .poll(async () => {
      const markers = await map.locator('.metravel-trip-plan-marker').count()
      const clusters = await map.locator('.marker-cluster').count()
      return markers + clusters
    })
    .toBeGreaterThan(0)
  await expect(map.locator('.leaflet-overlay-pane path')).not.toHaveCount(0)
}

test.describe('Trip planner — leave the route map during zoom (#4263)', () => {
  for (const viewport of VIEWPORTS) {
    test(`leaves during the opening zoom and returns to the route (${viewport.name})`, async ({ page }) => {
      await setupFakeAuth(page)
      await seedConsent(page)
      await mockTrip(page)
      const pageErrors = collectPageErrors(page)

      await openPlanner(page, viewport)
      await leavePeopleDuringZoom(page)

      await page.getByTestId('trip-plan-tab-route').click()
      await leavePeopleDuringZoom(page)

      await expectMapShowsRoute(page)
      expect(await zoomEndWindowError(page)).toBeNull()
      expect(pageErrors, pageErrors.join('\n')).toEqual([])
    })

    test(`switches to people after the opening zoom has settled (${viewport.name})`, async ({ page }) => {
      await setupFakeAuth(page)
      await seedConsent(page)
      await mockTrip(page)
      const pageErrors = collectPageErrors(page)

      await openPlanner(page, viewport)
      const map = page.getByTestId('trip-plan-route-map')
      await expect(map.locator('.leaflet-container')).toBeVisible({ timeout: 20_000 })
      await expect(map.locator('.leaflet-zoom-anim')).toHaveCount(0, { timeout: 5_000 })
      expect(await zoomEndWindowError(page)).toBeNull()

      const leavingSettled = zoomEndWindowError(page)
      await page.getByTestId('trip-plan-tab-people').click()
      await expect(page.getByTestId('trip-participants')).toBeVisible({ timeout: 15_000 })
      expect(await leavingSettled).toBeNull()
      await page.getByTestId('trip-plan-tab-route').click()
      await expectMapShowsRoute(page)
      expect(await zoomEndWindowError(page)).toBeNull()

      expect(pageErrors, pageErrors.join('\n')).toEqual([])
    })
  }
})
