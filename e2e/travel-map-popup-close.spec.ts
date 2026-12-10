/**
 * E2E: Попапы карты на странице путешествия — открытие и закрытие
 *
 * Проверяет, что на мобильном и десктопном вебе попапы маркеров карты
 * корректно открываются и закрываются, включая fullscreen overlay на узких экранах.
 */

import { test, expect } from './fixtures'
import { IPHONE_SAFARI_USER_AGENT, mobileProfile, viewportProfile } from './helpers/mobileProfile'
import { preacceptCookies, openFallbackTravelDetails, FALLBACK_TRAVEL_ID, FALLBACK_TRAVEL_SLUG, mockFallbackTravelDetails, mockUnavailableApi } from './helpers/navigation'

/** Mock tile requests with 1×1 transparent PNG to speed up tests */
async function installTileMock(page: import('@playwright/test').Page) {
  const pngBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO8m2p8AAAAASUVORK5CYII='
  const png = Buffer.from(pngBase64, 'base64')
  const fulfill = (route: any) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: png })

  await page.route('**://tile.openstreetmap.org/**', fulfill)
  await page.route('**://*.tile.openstreetmap.org/**', fulfill)
  await page.route('**/proxy/tiles/osm/**', fulfill)
}

/** Scroll the travel detail page down to the map section and wait for markers */
async function scrollToMapAndWaitForMarkers(page: import('@playwright/test').Page) {
  const detailsRoot = page.locator('[data-testid="travel-details-page"], [testID="travel-details-page"]').first()
  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent('open-section', { detail: { key: 'map' } }))
  }).catch(() => null)
  const mapTab = detailsRoot.getByRole('tab', { name: /Карта/i }).first()
  if (await mapTab.isVisible().catch(() => false)) {
    await mapTab.click().catch(() => null)
  }
  const mapNavButton = detailsRoot
    .getByRole('button', { name: /Карта маршрута|разделу Карта/i })
    .first()
  if (await mapNavButton.isVisible().catch(() => false)) {
    await mapNavButton.click().catch(() => null)
  }

  const mapSection = page.locator('[data-testid="travel-details-map"], [testID="travel-details-map"]').first()
  const scrollContainer = page.locator('[data-testid="travel-details-scroll"], [testID="travel-details-scroll"]').first()

  // Scroll until the map container or a Leaflet marker appears. Under long
  // serial shard runs, the deferred Leaflet chunk can take longer to hydrate.
  for (let i = 0; i < 35; i++) {
    const markerCount = await page.locator('.leaflet-marker-icon').count()
    if (markerCount > 0) return true
    if (i % 5 === 0) {
      await page.evaluate(() => {
        window.dispatchEvent(new CustomEvent('open-section', { detail: { key: 'map' } }))
      }).catch(() => null)
    }

    if (await mapSection.isVisible().catch(() => false)) {
      await mapSection.scrollIntoViewIfNeeded().catch(() => null)
    }

    if (await scrollContainer.isVisible().catch(() => false)) {
      await scrollContainer.evaluate((node: Element) => {
        const element = node as HTMLElement
        element.scrollTop += 700
        element.dispatchEvent(new Event('scroll', { bubbles: true }))
      }).catch(() => null)
    } else {
      await page.evaluate(() => window.scrollBy(0, 600))
    }
    await page.evaluate(() => {
      window.dispatchEvent(new Event('scroll'))
      window.dispatchEvent(new Event('resize'))
    }).catch(() => null)
    await page.waitForTimeout(500)
  }

  // Final check
  return (await page.locator('.leaflet-marker-icon').count()) > 0
}

async function tapMobileMarker(
  marker: import('@playwright/test').Locator,
  page: import('@playwright/test').Page,
) {
  const closeBtn = page.locator('button[aria-label="Закрыть"]')
  const attempts = [
    () => marker.tap({ timeout: 3_000 }),
    () => marker.click({ timeout: 3_000 }),
    () => marker.dispatchEvent('click', {}, { timeout: 3_000 }),
  ]

  for (const attempt of attempts) {
    await marker.evaluate(el => el.scrollIntoView({ block: 'center', inline: 'center' }), undefined, { timeout: 3_000 }).catch(() => null)
    await attempt().catch(() => null)

    const opened = await closeBtn
      .waitFor({ state: 'visible', timeout: 2_000 })
      .then(() => true)
      .catch(() => false)

    if (opened) return
  }

  // #3854: без этого сообщения красный выглядел как «оверлей не виден» без причины.
  // Тап не открыл окно точки ни одним из способов, поэтому падаем здесь и называем состояние.
  const overlayCount = await page
    .locator('body > div[style*="position: fixed"][style*="z-index: 99990"]')
    .count()
    .catch(() => -1)
  const markerCount = await page.locator('.leaflet-marker-icon').count().catch(() => -1)
  const markerState = await marker
    .evaluate(el => ({ className: el.className, pointId: el.getAttribute('data-point-id') }))
    .catch(() => 'marker detached')
  throw new Error(
    `Marker tap did not open the point popup after ${attempts.length} attempts: ` +
      `markers=${markerCount}, overlays=${overlayCount}, closeButtonVisible=false, marker=${JSON.stringify(markerState)}`,
  )
}

const fixturePoints = [{ id: 1, name: 'Гомель' }, { id: 2, name: 'Ветка' }] as const

async function fixtureMarker(page: import('@playwright/test').Page, point: typeof fixturePoints[number]) {
  const marker = page.getByTestId('travel-details-map').locator(`.leaflet-marker-icon[data-point-id="${point.id}"]`)
  // Explicitly focus the next point: after a popup closes, the previous
  // pan can finish AFTER the next icon first appears and remove it again.
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('open-section', { detail: { key: 'points' } })))
  const card = page.getByTestId(`travel-point-card-${point.id}`)
  // #3871: the project action budget (actionTimeout 30 s), not a tighter 10 s:
  // the card click mounts the points section, and under parallel workers that
  // render alone outlasted 10 s while the click kept waiting for the element.
  await card.getByText(point.name, { exact: true }).click()
  await expect(marker).toHaveClass(/metravel-travel-highlighted-marker/)
  await expect(marker).toBeVisible()
  // #3871: the card focuses the map with an animated `setView`; the icon is
  // visible and highlighted while the map is still moving. A tap computed on a
  // moving icon lands on the map instead, which only closes popups. Wait until
  // the icon holds the same place on two consecutive reads.
  let lastBox = ''
  await expect.poll(async () => {
    const box = await marker.boundingBox()
    const current = box ? `${Math.round(box.x)},${Math.round(box.y)}` : ''
    const atRest = current !== '' && current === lastBox
    lastBox = current
    return atRest
  }, { intervals: [250] }).toBe(true)
  return marker
}

async function openDesktopPopup(page: import('@playwright/test').Page) {
  const popup = page.locator('.leaflet-popup')
  const markers = page.locator('.leaflet-marker-icon')
  const attempts = Math.min(await markers.count(), 4)

  for (let index = 0; index < attempts; index += 1) {
    const marker = markers.nth(index)
    await marker.scrollIntoViewIfNeeded().catch(() => null)

    await marker.click({ force: true }).catch(() => null)
    const clickedOpen = await popup
      .waitFor({ state: 'visible', timeout: 1_500 })
      .then(() => true)
      .catch(() => false)

    if (clickedOpen) return popup

    await marker.dispatchEvent('click').catch(() => null)
    const dispatchedOpen = await popup
      .waitFor({ state: 'visible', timeout: 1_500 })
      .then(() => true)
      .catch(() => false)

    if (dispatchedOpen) return popup
  }

  return popup
}

test.describe('Travel detail page — map popup close @smoke', () => {
  test('mobile: fullscreen popup overlay opens and closes on marker tap', async ({
    browser, baseURL,
  }) => {
    const context = await browser.newContext({
      baseURL,
      ...mobileProfile({ viewport: { width: 390, height: 844 }, userAgent: IPHONE_SAFARI_USER_AGENT, deviceScaleFactor: 1 }),
      storageState: 'e2e/.auth/storageState.json',
      serviceWorkers: 'block',
    })
    const page = await context.newPage()

    try {
      await preacceptCookies(page)
      await mockUnavailableApi(page)
      await installTileMock(page)

      // Navigate to a stable travel detail page with deterministic map markers.
      const navigated = await openFallbackTravelDetails(page)
      expect(navigated, 'No travel cards available').toBe(true)

      // Scroll down to the map section
      const hasMarkers = await scrollToMapAndWaitForMarkers(page)
      expect(hasMarkers, 'No map markers found on travel detail page').toBe(true)

      // Click the first marker
      const marker = await fixtureMarker(page, fixturePoints[0])
      await tapMobileMarker(marker, page)

      // On mobile web, the card is promoted to a fullscreen overlay portal.
      const overlay = page.locator(
        'body > div[style*="position: fixed"][style*="z-index: 99990"]',
      )
      await expect(overlay).toBeVisible({ timeout: 10_000 })
      const closeBtn = overlay.locator('button[aria-label="Закрыть"]')
      await expect(closeBtn).toBeVisible({ timeout: 5_000 })

      // Close the popup via the close button
      await closeBtn.click()

      // The fullscreen overlay should disappear.
      await expect(overlay).not.toBeVisible({ timeout: 5_000 })

      // Verify the map is still interactive after closing. Re-open a different
      // marker because Leaflet keeps the just-closed marker in an internal
      // "already opened" state under mobile emulation.
      const reopenMarker = await fixtureMarker(page, fixturePoints[1])
      await tapMobileMarker(reopenMarker, page)
      await expect(overlay).toBeVisible({ timeout: 10_000 })
      await expect(closeBtn).toBeVisible({ timeout: 5_000 })

      // Close again to confirm repeatability
      await closeBtn.click()
      await expect(overlay).not.toBeVisible({ timeout: 5_000 })
    } finally {
      await context.close()
    }
  })

  test('desktop: leaflet popup opens and closes via the popup card action', async ({ page }) => {
    await preacceptCookies(page)
    await mockUnavailableApi(page)
    await installTileMock(page)

    const navigated = await openFallbackTravelDetails(page)
    expect(navigated, 'No travel cards available').toBe(true)

    const hasMarkers = await scrollToMapAndWaitForMarkers(page)
    expect(hasMarkers, 'No map markers found on travel detail page').toBe(true)

    const popup = await openDesktopPopup(page)
    await expect(popup).toBeVisible({ timeout: 20_000 })

    // The shared popup card owns the accessible close action; Leaflet's raw
    // close button is intentionally disabled to avoid rendering two controls.
    const popupClose = popup.getByRole('button', { name: 'Закрыть попап' })
    await expect(popupClose).toBeVisible({ timeout: 5_000 })
    await popupClose.click()

    // Popup should disappear
    await expect(popup).not.toBeVisible({ timeout: 5_000 })

    // No stuck fullscreen overlays
    const stuckOverlays = page.locator(
      'body > div[style*="position: fixed"][style*="inset: 0"]',
    )
    await expect(stuckOverlays).toHaveCount(0, { timeout: 3_000 })
  })

  test('mobile: popup closes and does not leave orphan portal', async ({
    browser, baseURL,
  }) => {
    const context = await browser.newContext({
      baseURL,
      ...mobileProfile({ viewport: { width: 375, height: 667 }, userAgent: IPHONE_SAFARI_USER_AGENT, deviceScaleFactor: 1 }),
      storageState: 'e2e/.auth/storageState.json',
      serviceWorkers: 'block',
    })
    const page = await context.newPage()

    try {
      await preacceptCookies(page)
      await mockUnavailableApi(page)
      await installTileMock(page)

      const navigated = await openFallbackTravelDetails(page)
      expect(navigated, 'No travel cards available').toBe(true)

      const hasMarkers = await scrollToMapAndWaitForMarkers(page)
      expect(hasMarkers, 'No map markers found on travel detail page').toBe(true)

      // Open and close multiple markers to catch portal leaks
      for (const point of fixturePoints) {
        const m = await fixtureMarker(page, point)

        // Scroll marker into view
        await tapMobileMarker(m, page)

        const overlay = page.locator(
          'body > div[style*="position: fixed"][style*="z-index: 99990"]',
        )
        await expect(overlay).toBeVisible({ timeout: 10_000 })
        const closeBtn = overlay.locator('button[aria-label="Закрыть"]')
        await expect(closeBtn).toBeVisible({ timeout: 10_000 })

        await closeBtn.click()

        // Verify the fullscreen overlay is gone.
        await expect(overlay).not.toBeVisible({ timeout: 5_000 })
      }

      // Final sanity: no orphan portals left
      const orphans = await page.evaluate(() => {
        return document.querySelectorAll(
          'body > div[style*="position: fixed"][style*="z-index: 10000"]',
        ).length
      })
      expect(orphans).toBe(0)
    } finally {
      await context.close()
    }
  })
})

test.describe('Embedded article map captions', () => {
  for (const width of [390, 1440]) {
    test(`renders the correct article address caption at ${width}px`, async ({ browser, baseURL }) => {
      const touch = width === 390
      const profile = touch
        ? mobileProfile({ viewport: { width, height: 900 }, userAgent: IPHONE_SAFARI_USER_AGENT, deviceScaleFactor: 1 })
        : viewportProfile({ width, height: 900 }, false)
      const context = await browser.newContext({
        baseURL,
        ...profile,
        serviceWorkers: 'block',
      })
      const page = await context.newPage()
      const exactRequests: number[] = []
      const answeredRequests: number[] = []
      const caption = 'Подпись есть только у этой точки исходной статьи.'
      try {
        await preacceptCookies(page)
        await mockUnavailableApi(page)
        await installTileMock(page)
        await mockFallbackTravelDetails(page)
        await page.route(/\/api\/map\/point-source\/[12]\//, async route => {
          const url = new URL(route.request().url())
          const id = Number(url.pathname.split('/').filter(Boolean).at(-1))
          expect(route.request().method()).toBe('GET')
          expect(url.searchParams.get('anchor_point_id')).toBe(String(id))
          exactRequests.push(id)
          await route.fulfill({ json: {
            source_id: String(id),
            point_id: id,
            travel_id: FALLBACK_TRAVEL_ID,
            ...(id === 1 ? { place_description: caption } : {}),
          } })
          answeredRequests.push(id)
        })

        await page.goto(`/travels/${FALLBACK_TRAVEL_SLUG}`)
        await expect(page.getByTestId('travel-details-page').first()).toBeVisible()
        expect(await scrollToMapAndWaitForMarkers(page)).toBe(true)
        const marker = (name: string) => page.getByTestId('travel-details-map').getByRole('button', { name, exact: true })
        await expect(marker('Гомель')).toBeVisible()
        expect(exactRequests).toEqual([])

        // #3871: the open popup auto-pans the map; once Гомель's popup has
        // moved Ветка outside the map's visible bounds, the cluster layer
        // (markercluster `removeOutsideVisibleBounds`) takes Ветка's icon out
        // of the DOM and closing the popup does not pan back. A tap by name
        // then had no element to hit and point-source/2 was never requested.
        // Each point is brought into view the way a reader does it, from its
        // card in the points list (`fixtureMarker`, which also waits for the
        // map to stop moving), before the marker is tapped.
        const tapPoint = async (fixture: typeof fixturePoints[number]) => {
          const point = await fixtureMarker(page, fixture)
          await expect(point).toHaveAccessibleName(fixture.name)
          if (touch) {
            await tapMobileMarker(point, page)
            return
          }
          await point.press('Enter')
          const popup = page.locator('.leaflet-popup').filter({ hasText: fixture.name })
          const opened = await popup.waitFor({ state: 'visible', timeout: 2500 }).then(() => true, () => false)
          if (!opened) await point.dispatchEvent('click')
          await expect(popup).toBeVisible()
        }
        await tapPoint(fixturePoints[0])
        await expect(page.getByTestId('map-place-description')).toHaveText(caption)
        expect(exactRequests).toEqual([1])

        const popClose = (name: string) => touch
          ? page.getByRole('button', { name: 'Закрыть', exact: true })
          : page.locator('.leaflet-popup').filter({ hasText: name }).getByRole('button', { name: 'Закрыть попап' })
        await popClose('Гомель').click()
        await expect(popClose('Гомель')).not.toBeVisible()
        // The card hides at once, Leaflet removes its popup after the fade: a tap
        // during the fade went to the closing popup and the map, not to Ветка.
        await expect(page.locator('.leaflet-popup')).toHaveCount(0)
        await tapPoint(fixturePoints[1])
        // Bound to the answered request, not to a response clock started before
        // the point was focused: the wait covers only the tap and the fetch.
        await expect.poll(() => answeredRequests).toEqual([1, 2])
        await expect(popClose('Ветка')).toBeVisible()
        await expect(page.getByTestId('map-place-description')).toHaveCount(0)
        expect(exactRequests).toEqual([1, 2])
      } finally {
        await context.close()
      }
    })
  }
})
