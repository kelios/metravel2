import type { Page, Route } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { test, expect } from './fixtures'
import { gotoWithRetry, preacceptCookies } from './helpers/navigation'
import { expectNoHorizontalScroll } from './helpers/layoutAsserts'
import { isRecoverableReactHydrationError } from './helpers/consoleGuards'
import { createQuestFixture } from './helpers/questWizardFixture'
import { ensureAuthedStorageFallback, mockFakeAuthApis } from './helpers/auth'
import { seedActionConsents } from './helpers/actionConsent'

const WAIT_MS = 30_000
const QUEST_DETAIL_URL_RE = /\/quests\/[^/]+\/[^/?#]+/
const QUEST_ID = 'e2e-minsk-quest'
const FAR_QUEST_ID = 'e2e-warsaw-quest'
const IPHONE_SAFARI_USER_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)

const questCity = {
  id: 1,
  name: 'Минск',
  lat: 53.9023,
  lng: 27.5619,
  country_code: 'BY',
}

const questMeta = {
  id: 91_001,
  quest_id: QUEST_ID,
  title: 'E2E-квест по Минску',
  points: 1,
  city_id: String(questCity.id),
  city_name: questCity.name,
  country_id: '1',
  country_name: 'Беларусь',
  country_code: questCity.country_code,
  lat: questCity.lat,
  lng: questCity.lng,
  duration_min: 45,
  difficulty: 'easy',
  tags: {},
  pet_friendly: true,
  cover_url: null,
  rating_avg: null,
  rating_count: 2,
  user_rating: null,
  completions_count: 0,
  is_completed_by_me: false,
  first_completer: null,
}

const farQuestMeta = {
  ...questMeta,
  id: questMeta.id + 1,
  quest_id: FAR_QUEST_ID,
  title: 'E2E-квест по Варшаве',
  city_id: '2',
  city_name: 'Варшава',
  country_id: '2',
  country_name: 'Польша',
  country_code: 'PL',
  lat: 52.2297,
  lng: 21.0122,
}

const questBundle = {
  id: questMeta.id,
  quest_id: QUEST_ID,
  title: questMeta.title,
  cover_url: null,
  steps: [
    {
      id: 1,
      step_id: 'start',
      title: 'Площадь Свободы',
      location: 'Площадь Свободы, Минск',
      story: 'Детерминированная E2E-история для проверки страницы квеста.',
      task: 'Введите любое слово.',
      hint: 'Подойдёт любой непустой ответ.',
      answer_pattern: { type: 'any_text', value: { min_length: 1 } },
      lat: questCity.lat,
      lng: questCity.lng,
      maps_url: 'https://www.openstreetmap.org/?mlat=53.9023&mlon=27.5619',
      image_url: null,
      order: 1,
      is_intro: false,
      country_code: questCity.country_code,
    },
  ],
  finale: {
    text: 'Квест завершён.',
    video_url: null,
    poster_url: null,
  },
  intro: null,
  storage_key: QUEST_ID,
  city: questCity,
  rating_avg: null,
  rating_count: 2,
  user_rating: null,
  completions_count: 0,
  is_completed_by_me: false,
  first_completer: null,
}

const fulfillJson = (route: Route, value: unknown) =>
  route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(value),
  })

const mockQuestApis = async (page: Page, questItems: unknown = [questMeta]) => {
  await page.route('**/api/**', (route) => {
    const pathname = new URL(route.request().url()).pathname

    if (pathname.includes(`/quests/by-quest-id/${QUEST_ID}/`)) return fulfillJson(route, questBundle)
    if (pathname.includes(`/quests/quest${QUEST_ID}/reviews/`)) return fulfillJson(route, [])
    if (pathname.endsWith('/quests/near-location/')) return fulfillJson(route, { results: [], count: 0 })
    if (pathname.endsWith('/quests/')) return fulfillJson(route, questItems)

    return fulfillJson(route, {})
  })
}

// The catalog can legitimately render in several end states depending on the
// e2e backend data: real cards, an empty/error fallback, or the bare heading.
// Treat any of these as "the screen finished its first render" so we never
// flake on data availability.
const QUEST_FALLBACK_RE =
  /ошибка|Internal Server Error|Failed to load quests|не удалось загрузить|квесты не найдены|нет квестов|Нет квестов|0 квестов|Выберите город/i
const RESOURCE_500_RE = /Failed to load resource: the server responded with a status of 500/i
const LOCAL_PROD_API_CORS_RE = /https:\/\/metravel\.by\/api\/(countries|getFiltersTravel)\//
const LOCAL_PROD_ORIGIN_RE = /from origin 'http:\/\/127\.0\.0\.1:\d+'/

const waitForQuestCatalogReady = async (page: Page) =>
  Promise.any([
    page.locator('[data-testid^="quest-card-"]').first().waitFor({ state: 'visible', timeout: WAIT_MS }),
    page.getByRole('link', { name: /Начать приключение/i }).first().waitFor({ state: 'visible', timeout: WAIT_MS }),
    page.getByText(QUEST_FALLBACK_RE).first().waitFor({ state: 'visible', timeout: WAIT_MS }),
    page.getByRole('heading', { name: /Квесты/i }).first().waitFor({ state: 'visible', timeout: WAIT_MS }),
  ])

const getFirstQuestCard = async (page: Page) => {
  const byTestId = page.locator('[data-testid^="quest-card-"]')
  await byTestId.first().waitFor({ state: 'visible', timeout: 5_000 }).catch(() => {})
  if ((await byTestId.count()) > 0) return byTestId.first()

  const byRole = page.getByRole('link', { name: /Начать приключение/i })
  if ((await byRole.count()) > 0) return byRole.first()

  return null
}

test.describe('Quests list -> detail', () => {
  test('quest cards are crawlable links with a sibling reviews action', async ({ page, context }) => {
    await preacceptCookies(page)
    await mockQuestApis(page)

    for (const viewport of [
      { width: 1280, height: 900 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport)
      await gotoWithRetry(page, '/quests')

      const card = page.getByTestId(`quest-card-${QUEST_ID}`)
      const reviewsAction = page.getByTestId(`quest-card-reviews-${QUEST_ID}`)
      await expect(card).toBeVisible({ timeout: WAIT_MS })
      await expect(card).toHaveAttribute('href', `/quests/${questCity.id}/${QUEST_ID}`)
      await expect(card).toHaveJSProperty('tagName', 'A')
      await expect(card.locator('a, button, [role="button"]')).toHaveCount(0)
      expect(await reviewsAction.evaluate((node) => node.closest('a'))).toBeNull()

      const catalogUrl = page.url()
      await reviewsAction.click()
      await expect(page.getByTestId('quest-reviews-modal')).toBeVisible({ timeout: WAIT_MS })
      await expect(page).toHaveURL(catalogUrl)
      await page.getByTestId('quest-reviews-close').click()
    }

    await page.setViewportSize({ width: 1280, height: 900 })
    await gotoWithRetry(page, '/quests')
    const card = page.getByTestId(`quest-card-${QUEST_ID}`)
    const [newTab] = await Promise.all([
      context.waitForEvent('page'),
      card.click({ button: 'middle' }),
    ])
    await newTab.waitForURL(`**/quests/${questCity.id}/${QUEST_ID}`, { timeout: WAIT_MS })
    expect(new URL(newTab.url()).pathname).toBe(`/quests/${questCity.id}/${QUEST_ID}`)
    await newTab.close()
  })

  test('nearby is opt-in and filters the full catalog by current location', async ({ page }) => {
    await page.context().grantPermissions(['geolocation'])
    await page.context().setGeolocation({ latitude: questCity.lat, longitude: questCity.lng })
    await preacceptCookies(page)
    await page.setViewportSize({ width: 1280, height: 900 })
    await mockQuestApis(page, [questMeta, farQuestMeta])

    await gotoWithRetry(page, '/quests')

    const nearbyButton = page.getByTestId('quests-sidebar-nearby-button')
    const nearbyQuestCard = page.getByTestId(`quest-card-${QUEST_ID}`)
    const farQuestCard = page.getByTestId(`quest-card-${FAR_QUEST_ID}`)

    await expect(nearbyButton).toBeVisible({ timeout: WAIT_MS })
    await expect(nearbyButton).not.toHaveAttribute('aria-selected', 'true')
    await expect(nearbyQuestCard).toBeVisible({ timeout: WAIT_MS })
    await expect(farQuestCard).toBeVisible({ timeout: WAIT_MS })

    await nearbyButton.click()

    await expect(nearbyButton).toHaveAttribute('aria-label', 'Рядом со мной, 1 квест')
    await expect(page.getByText('Квесты поблизости', { exact: true })).toBeVisible({ timeout: WAIT_MS })
    await expect(nearbyQuestCard).toBeVisible({ timeout: WAIT_MS })
    await expect(farQuestCard).toHaveCount(0)
  })

  test('#5467 phone opens with the quests nearby once the site may locate the visitor', async ({ page }) => {
    await page.context().grantPermissions(['geolocation'])
    await page.context().setGeolocation({ latitude: questCity.lat, longitude: questCity.lng })
    await page.setViewportSize({ width: 390, height: 844 })
    await preacceptCookies(page)
    await mockQuestApis(page, [questMeta, farQuestMeta])
    await page.addInitScript(() => {
      const shifts: number[] = []
      ;(window as any).__questCatalogShifts = shifts
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) {
          if (!entry.hadRecentInput) shifts.push(entry.value)
        }
      }).observe({ type: 'layout-shift', buffered: true })
    })
    // Мелькнувший целый каталог — дефект: дальняя карточка не должна появиться ни на кадр.
    await page.addInitScript((testId) => {
      new MutationObserver(() => {
        if (document.querySelector(`[data-testid="${testId}"]`)) (window as any).__farQuestSeen = true
      }).observe(document, { childList: true, subtree: true })
    }, `quest-card-${FAR_QUEST_ID}`)

    await gotoWithRetry(page, '/quests')

    await expect(page.getByText('Квесты поблизости', { exact: true })).toBeVisible({ timeout: WAIT_MS })
    await expect(page.getByTestId(`quest-card-${QUEST_ID}`)).toBeVisible({ timeout: WAIT_MS })
    await expect(page.getByTestId(`quest-card-${FAR_QUEST_ID}`)).toHaveCount(0)
    expect(await page.evaluate(() => (window as any).__farQuestSeen === true)).toBe(false)
    const shift = await page.evaluate(() => (window as any).__questCatalogShifts.reduce((sum: number, value: number) => sum + value, 0))
    expect(shift).toBeLessThanOrEqual(0.01)

    // Сброс возвращает весь каталог, а «Рядом» остаётся под тем же пальцем.
    const chip = page.getByTestId('quests-show-nearby')
    const before = await chip.boundingBox()
    await page.getByTestId('quests-reset-filters').click()
    await expect(page.getByTestId(`quest-card-${FAR_QUEST_ID}`)).toBeVisible({ timeout: WAIT_MS })
    expect((await chip.boundingBox())?.x).toBe(before?.x)
    await expectNoHorizontalScroll(page)
  })

  test('iPhone Safari reveals eager and lazy sharp quest covers', async ({ page }) => {
    const questItems = Array.from({ length: 3 }, (_, index) => ({
      ...questMeta,
      ...(index === 2
        ? {
            city_id: farQuestMeta.city_id,
            city_name: farQuestMeta.city_name,
            country_id: farQuestMeta.country_id,
            country_name: farQuestMeta.country_name,
            country_code: farQuestMeta.country_code,
            lat: farQuestMeta.lat,
            lng: farQuestMeta.lng,
          }
        : {}),
      id: questMeta.id + index,
      quest_id: `${QUEST_ID}-${index}`,
      title: `E2E iPhone cover ${index + 1}`,
      cover_url: `https://metravel.by/quest-cover/e2e-${index + 1}.png`,
    }))

    await page.addInitScript((userAgent) => {
      Object.defineProperty(window.navigator, 'userAgent', {
        configurable: true,
        get: () => userAgent,
      })
      Object.defineProperty(window.navigator, 'maxTouchPoints', {
        configurable: true,
        get: () => 5,
      })
    }, IPHONE_SAFARI_USER_AGENT)
    await page.setViewportSize({ width: 390, height: 844 })
    await preacceptCookies(page)
    await mockQuestApis(page, questItems)
    await page.route('**/quest-cover/e2e-*.png*', (route) =>
      route.fulfill({ status: 200, contentType: 'image/png', body: TINY_PNG }),
    )

    await gotoWithRetry(page, '/quests')
    await waitForQuestCatalogReady(page)

    const sharpCovers = page.getByRole('img', { name: /^E2E iPhone cover / })
    await expect(sharpCovers).toHaveCount(3)

    for (const index of [0, 2]) {
      const cover = sharpCovers.nth(index)
      const expectedLoading = index === 0 ? 'eager' : 'lazy'
      await expect(cover).toHaveAttribute('loading', expectedLoading)
      await cover.scrollIntoViewIfNeeded()
      await expect(cover).toHaveAttribute('loading', expectedLoading)
      await expect.poll(async () =>
        cover.evaluate((image) => ({
          complete: (image as HTMLImageElement).complete,
          naturalWidth: (image as HTMLImageElement).naturalWidth,
          opacity: window.getComputedStyle(image).opacity,
        })),
      ).toEqual({ complete: true, naturalWidth: 1, opacity: '1' })
    }

    await expectNoHorizontalScroll(page)

    const mobileNearbyButton = page.getByTestId('quests-show-nearby')
    const touchTarget = await mobileNearbyButton.boundingBox()
    expect(touchTarget?.height ?? 0).toBeGreaterThanOrEqual(44)

    // Доступ выдаётся здесь: с заранее выданным каталог сразу открылся бы «Рядом» (#5467).
    await page.context().grantPermissions(['geolocation'])
    await page.context().setGeolocation({ latitude: questCity.lat, longitude: questCity.lng })
    await mobileNearbyButton.click()

    await expect(page.getByText('Квесты поблизости', { exact: true })).toBeVisible({ timeout: WAIT_MS })
    await expect(page.getByTestId(`quest-card-${QUEST_ID}-0`)).toBeVisible({ timeout: WAIT_MS })
    await expect(page.getByTestId(`quest-card-${QUEST_ID}-2`)).toHaveCount(0)
    await expectNoHorizontalScroll(page)
  })

  test('guest can browse the quest catalog and open a quest detail', async ({ page }) => {
    const consoleErrors: string[] = []
    const pageErrors: string[] = []
    const failedRequestPaths: string[] = []

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text())
    })
    page.on('pageerror', (err) => {
      pageErrors.push(String(err?.message ?? err))
    })
    page.on('requestfailed', (request) => {
      try {
        const url = new URL(request.url())
        failedRequestPaths.push(`${url.origin}${url.pathname}`)
      } catch {
        // Keep diagnostics free of raw query strings or signed media URLs.
      }
    })

    await preacceptCookies(page)
    await page.setViewportSize({ width: 1280, height: 900 })
    await mockQuestApis(page)

    await gotoWithRetry(page, '/quests')
    await waitForQuestCatalogReady(page)

    // The hidden SEO h1 plus the visible catalog heading establish the page identity.
    await expect(page.getByRole('heading', { name: /Квесты/i }).first()).toBeVisible({ timeout: WAIT_MS })

    // Country grouping: the "Рядом со мной" location filter is always present in the sidebar.
    const nearbyButton = page.getByTestId('quests-sidebar-nearby-button')
    await expect(nearbyButton).toBeVisible({ timeout: WAIT_MS })
    // Default catalog state is «Все квесты» and must not masquerade as an
    // active geolocation filter before the user explicitly requests it.
    await expect(nearbyButton).not.toHaveAttribute('aria-selected', 'true')

    // Map toggle control exists ("Показать квесты на карте" / "на карте").
    await expect(
      page.getByTestId('quests-sidebar-toggle-view-mode'),
    ).toBeVisible({ timeout: WAIT_MS })

    // No horizontal overflow on the catalog screen.
    await expectNoHorizontalScroll(page)

    // Open a quest detail if any quest exists; otherwise assert the fallback is shown.
    const card = await getFirstQuestCard(page)
    let backendFallbackVisible = false
    if (card) {
      await Promise.all([
        page.waitForURL(QUEST_DETAIL_URL_RE, { timeout: WAIT_MS }),
        card.click(),
      ])
      await page.waitForLoadState('domcontentloaded')

      await expect(page).toHaveURL(QUEST_DETAIL_URL_RE)
      await expect(page.locator('text=/Квест|Quest/i').first()).toBeVisible({ timeout: WAIT_MS })

      await expect(page.getByTestId('quest-map-toolbar')).toBeVisible({ timeout: WAIT_MS })
      await expect(page.getByTestId('quest-map-route-status')).toBeVisible({ timeout: WAIT_MS })
      await expect(page.locator('.leaflet-container')).toBeVisible({ timeout: WAIT_MS })
      await expect(page.locator('.leaflet-marker-icon').first()).toBeVisible({ timeout: WAIT_MS })

      // Detail screen must also avoid horizontal overflow.
      await expectNoHorizontalScroll(page)
    } else {
      await expect(page.getByText(QUEST_FALLBACK_RE).first()).toBeVisible({ timeout: WAIT_MS })
      backendFallbackVisible = true
    }

    const unexpectedPageErrors = pageErrors.filter((message) => !isRecoverableReactHydrationError(message))
    const hasExpectedLocalProdApiCorsNoise = consoleErrors.some(
      (message) => LOCAL_PROD_ORIGIN_RE.test(message) && LOCAL_PROD_API_CORS_RE.test(message),
    )
    const unexpectedConsoleErrors = consoleErrors.filter((message) => {
      if (backendFallbackVisible && RESOURCE_500_RE.test(message)) return false
      if (
        hasExpectedLocalProdApiCorsNoise &&
        (LOCAL_PROD_API_CORS_RE.test(message) || message.includes('Failed to load resource: net::ERR_FAILED'))
      ) {
        return false
      }
      return true
    })
    expect(unexpectedPageErrors, `page errors: ${pageErrors.join('\n')}`).toHaveLength(0)
    expect(
      unexpectedConsoleErrors,
      `console errors: ${consoleErrors.join('\n')}\nfailed resources: ${[...new Set(failedRequestPaths)].join('\n')}`,
    ).toHaveLength(0)
  })
})

// #3814: the export sheet owns one Escape, even above a fullscreen map.
for (const width of [1440, 390]) {
  test(`quest map export: focus restoration and PNG save at ${width}px`, async ({ page }) => {
    test.slow()
    const quest = createQuestFixture({
      questId: 'e2e-quest-map-export-escape',
      questTitle: 'E2E-квест: экспорт карты',
      questNumericId: 93_814,
      progressId: 38_140,
      viewport: { width, height: 900 },
      points: [
        { id: 'start', lat: 53.9023, lng: 27.5619 },
        { id: 'end', lat: 53.907, lng: 27.567 },
      ],
      beforeStart: async (introPage) => {
        const inlineToolbar = introPage.getByTestId('quest-map-toolbar').first()
        const exportButtonName = 'Скачать маршрут (PNG, GPX, GeoJSON)'
        const inlineExport = inlineToolbar.getByRole('button', { name: exportButtonName, exact: true })
        const deferredMap = introPage.getByTestId('quest-map-deferred-slot').first()
        await expect(async () => {
          // The placeholder can be replaced during hydration. Scroll the
          // deferred map only until its real toolbar has mounted.
          if (!await inlineExport.isVisible() && await deferredMap.isVisible()) {
            await deferredMap.scrollIntoViewIfNeeded({ timeout: 2_000 })
          }
          await expect(inlineExport).toBeVisible({ timeout: 3_000 })
        }).toPass({ timeout: 25_000 })
        const sheet = introPage.getByText('Экспорт маршрута', { exact: true })
        const gpx = introPage.getByRole('button', { name: 'Поделиться GPX', exact: true })
        const geoJson = introPage.getByRole('button', { name: 'Поделиться GeoJSON', exact: true })
        const cancel = introPage.getByRole('button', { name: 'Отмена', exact: true })
        const openWithKeyboard = async (trigger: typeof inlineExport) => {
          // Desktop can replace the toolbar as the lazy map hydrates. Retry
          // only opening it, never the Escape or focus restoration assertions.
          await expect(async () => {
            if (!(await sheet.isVisible())) {
              await trigger.scrollIntoViewIfNeeded({ timeout: 2_000 })
              await expect(trigger).toBeInViewport({ timeout: 2_000 })
              await trigger.focus({ timeout: 2_000 })
              await expect(trigger).toBeFocused({ timeout: 2_000 })
              await introPage.keyboard.press('Enter')
            }
            await expect(sheet).toBeVisible({ timeout: 2_000 })
          }).toPass({ timeout: 15_000 })
        }

        await openWithKeyboard(inlineExport)
        const backdrop = introPage.getByTestId('quest-map-export-backdrop')
        await expect(backdrop).toBeVisible()
        expect(await backdrop.evaluate((overlay) => [5, window.innerHeight - 5]
          .every((y) => overlay.contains(document.elementFromPoint(window.innerWidth / 2, y))))).toBe(true)
        await gpx.focus()
        await expect(gpx).toBeFocused()
        await introPage.keyboard.press('Escape')
        await expect(sheet).toBeHidden()
        await expect(inlineExport).toBeFocused()

        await openWithKeyboard(inlineExport)
        await expect(cancel).toBeVisible()
        await cancel.click()
        await expect(sheet).toBeHidden()
        await expect(inlineExport).toBeFocused()

        const fullscreenTrigger = inlineToolbar.getByRole('button', { name: 'Открыть карту квеста на весь экран', exact: true })
        await fullscreenTrigger.press('Enter')
        const fullscreen = introPage.getByTestId('quest-fullscreen-toolbar')
        const fullscreenDialog = introPage.getByRole('dialog', { name: 'Карта квеста', exact: true })
        const expectMapFocus = () => expect.poll(() =>
          fullscreenDialog.evaluate((el) => el.contains(document.activeElement))
        ).toBe(true)
        await expect(fullscreenDialog).toHaveAttribute('aria-modal', 'true')
        await expect(fullscreenDialog).toHaveAttribute('tabindex', '-1')
        await expectMapFocus()
        await introPage.keyboard.press('Tab')
        await expectMapFocus()
        await introPage.keyboard.press('Shift+Tab')
        await expectMapFocus()
        const fullscreenExport = fullscreen.getByRole('button', { name: exportButtonName, exact: true })
        await openWithKeyboard(fullscreenExport)
        await gpx.focus()
        await expect(gpx).toBeFocused()
        await introPage.keyboard.press('Tab')
        await expect(geoJson).toBeFocused()
        await introPage.keyboard.press('Escape')
        await expect(sheet).toBeHidden()
        await expect(fullscreen).toBeVisible()
        await expect(fullscreenExport).toBeFocused()

        await introPage.keyboard.press('Escape')
        await expect(fullscreen).toBeHidden()
        await expect(fullscreenTrigger).toBeFocused()

        // #3700: exercise the real canvas and download, without relying on live tiles.
        const tiles = '**/proxy/tiles/osm/**/*.png'
        let tilesAvailable = false
        await introPage.route(tiles, route => tilesAvailable ? route.fulfill({
          status: 200,
          contentType: 'image/png',
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: TINY_PNG,
        }) : route.abort())
        const png = introPage.getByRole('button', { name: 'Сохранить как PNG', exact: true })
        await openWithKeyboard(inlineExport)
        await png.click()
        await expect(introPage.getByText('Не удалось сохранить PNG. Откройте меню карты и повторите попытку.')).toBeVisible()
        tilesAvailable = true
        await openWithKeyboard(inlineExport)
        const pendingDownload = introPage.waitForEvent('download')
        await png.click()
        const download = await pendingDownload
        expect(download.suggestedFilename()).toMatch(/\.png$/)
        const mapPng = await readFile(await download.path())
        expect(mapPng.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        expect(mapPng.readUInt32BE(16)).toBe(1200)
        expect(mapPng.readUInt32BE(20)).toBe(900)
      },
    })
    await quest.open(page)
  })
}

// #3609: free-form answers and checked answers have different actions.
for (const width of [390, 1440]) {
  const quest = createQuestFixture({
    questId: 'e2e-free-answer-quest',
    questTitle: 'E2E-квест со свободным ответом',
    questNumericId: 93_609,
    progressId: 90_609,
    viewport: { width, height: 900 },
    points: [
      {
        id: 'free-point',
        lat: 53.9023,
        lng: 27.5619,
        task: 'Что тебе запомнилось?',
        answerPattern: { type: 'any_text', value: { min_length: 4 } },
      },
      {
        id: 'exact-point',
        lat: 53.9032,
        lng: 27.5619,
        task: 'Из чего сложены стены?',
        answerPattern: { type: 'exact', value: 'камень' },
      },
    ],
  })

  test(`@smoke #3609: свободный ответ отличим от проверяемого, ${width}px`, async ({ page }) => {
    await quest.open(page)
    const field = page.getByPlaceholder(/Опиши своими словами/)
    const save = page.getByRole('button', { name: 'Сохранить ответ и продолжить', exact: true })
    await expect(field).toHaveAccessibleDescription(/правильного варианта нет.*4 символа/)
    await expect(save).toHaveText('Сохранить ответ и продолжить')
    await field.fill('да')
    await expect(field).toHaveValue('да')
    await save.click()
    await expect(page.getByRole('alert').filter({ hasText: 'Слишком коротко — напиши хотя бы 4 символа.' })).toBeVisible()
    await expect(field).toHaveAttribute('aria-invalid', 'true')
    await expect(field).toHaveAccessibleDescription(/правильного варианта нет.*Слишком коротко/)
    await expect(save).toBeVisible()

    await field.fill('Мне запомнились окна')
    await expect(field).toHaveValue('Мне запомнились окна')
    await save.click()
    const progress = width === 390
      ? page.getByRole('button', { name: /Маршрут: Точка 2 из 2/ })
      : page.getByText('Задания: 1 / 2', { exact: true })
    await expect(progress).toBeVisible()
    await expect(save).toHaveCount(0)
    await expect(page.getByText('Из чего сложены стены?', { exact: true })).toBeVisible()

    const exactAnswer = page.getByPlaceholder(/Ваш ответ/)
    const check = page.getByRole('button', { name: 'Проверить ответ', exact: true })
    await exactAnswer.fill('дерево')
    await expect(exactAnswer).toHaveValue('дерево')
    await check.click()
    await expect(page.getByText('Неверный ответ', { exact: true })).toBeVisible()
    await expect(progress).toBeVisible()
    await expect(exactAnswer).toBeVisible()
  })
}


const REPORT_QUEST_ID = 'e2e-point-report-return'
const REPORT_QUEST_PATH = `/quests/${questCity.id}/${REPORT_QUEST_ID}`

// This guest → sign-in fixture intentionally belongs to this spec. The shared
// wizard fixture always starts as an account and must retain that contract.
async function openPointReportQuest(page: Page, width: number) {
  const bundle = {
    ...questBundle,
    id: 93_657,
    quest_id: REPORT_QUEST_ID,
    storage_key: REPORT_QUEST_ID,
    title: 'E2E-квест: отметка точки',
    steps: [
      { ...questBundle.steps[0], id: 1, step_id: 'one', title: 'Точка 1' },
      { ...questBundle.steps[0], id: 2, step_id: 'two', title: 'Точка 2', order: 2, lat: 53.907, lng: 27.567 },
    ],
  }
  await page.route((url) => url.pathname === '/api/user/me/', route =>
    route.request().method() === 'GET'
      ? route.fulfill({ status: 401, json: {} })
      : route.fallback(),
  )
  await page.route(`**/api/quests/serving/${questCity.id}/${REPORT_QUEST_ID}/**`, route => fulfillJson(route, {
    schema_version: 1, release_id: 'e2e-point-report', city_id: questCity.id,
    quest_slug: REPORT_QUEST_ID, locale: 'ru', state: 'available',
    canonical_path: REPORT_QUEST_PATH, ru_source_path: REPORT_QUEST_PATH, versions: [],
  }))
  await page.route(`**/api/quests/by-quest-id/${REPORT_QUEST_ID}/**`, route => fulfillJson(route, bundle))
  await page.route('**/api/travels/near-location/**', route => fulfillJson(route, { results: [], count: 0 }))
  await page.route('**/api/quest-answer-attempts/bulk/**', route => fulfillJson(route, { accepted: 0, duplicates: 0, rejected: 0 }))
  // The account starts with a blank row. During sign-in the wizard merges
  // the guest answer into that row; PATCH must return and persist the merged
  // progress so the migration and subsequent GET see the same server state.
  let progressRow = {
    id: 36_570, quest: bundle.id, quest_id: REPORT_QUEST_ID, current_index: 0,
    unlocked_index: 0, answers: {}, attempts: {}, hints: {}, skipped: {},
    show_map: true, completed: false, early_finish: false, updated_at: '2026-08-01T00:00:00Z',
  }
  await page.route('**/api/quest-progress/**', route => {
    const request = route.request()
    const { pathname } = new URL(request.url())
    if (request.method() === 'GET') {
      if (pathname === '/api/quest-progress/') return fulfillJson(route, [progressRow])
      if (pathname === `/api/quest-progress/quest/${REPORT_QUEST_ID}/`) return fulfillJson(route, progressRow)
    }
    if (request.method() === 'PATCH' && pathname === `/api/quest-progress/${progressRow.id}/`) {
      progressRow = { ...progressRow, ...request.postDataJSON(), updated_at: new Date().toISOString() }
      return fulfillJson(route, progressRow)
    }
    return route.fallback()
  })
  await preacceptCookies(page)
  await seedActionConsents(page)
  await page.setViewportSize({ width, height: 900 })
  await page.goto(REPORT_QUEST_PATH, { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'Начать квест' }).click()
}

// #3657: do not send a structured correction merely because sign-in finishes.
test.describe('quest point report auth return', () => {
  test.use({ storageState: { cookies: [], origins: [] } })
  for (const width of [390, 1440]) {
    test(`returns to point 2 with explicit confirmation at ${width}px`, async ({ page }) => {
      test.slow()
      const reports: string[] = []
      await page.route('**/api/quest-steps/*/inaccuracy-reports/', route => {
        if (route.request().method() !== 'POST') return route.fallback()
        reports.push(new URL(route.request().url()).pathname)
        return route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({ step_id: 2, created: true, report_count: 1, needs_review: false }),
        })
      })
      await openPointReportQuest(page, width)
      await page.getByPlaceholder(/Опиши своими словами/).fill('Наблюдение')
      await page.getByTestId('quest-step-check').click()
      await expect(page.getByText('Точка 2', { exact: true }).first()).toBeVisible()
      const report = page.getByTestId('quest-step-inaccuracy-button')
      await report.click()
      await expect(page.getByText('Войдите, чтобы сообщить об изменении места')).toBeVisible()
      const loginParams = new URL(page.url()).searchParams
      expect(loginParams.get('intent')).toBe('quest-point-report')
      const redirect = loginParams.get('redirect')
      expect(redirect).toBe(`${REPORT_QUEST_PATH}?reportPoint=2`)
      expect(reports).toEqual([])

      await page.goBack()
      await expect(page.getByText('Точка 2', { exact: true }).first()).toBeVisible()
      await expect(report).toBeVisible()
      await report.click()
      await expect(page.getByText('Войдите, чтобы сообщить об изменении места')).toBeVisible()

      // Authentication itself is a deterministic session fixture, not a real account login.
      await mockFakeAuthApis(page)
      await ensureAuthedStorageFallback(page)
      await page.goto(redirect!)
      await expect(report).toBeEnabled()
      const send = page.getByRole('button', { name: 'Отправить отметку', exact: true })
      await expect(send).toBeFocused()
      expect(reports).toEqual([])
      await send.click()
      await expect(page.getByTestId('quest-step-inaccuracy-message')).toHaveText('Спасибо, отметка отправлена — точку проверим.')
      expect(reports).toEqual(['/api/quest-steps/2/inaccuracy-reports/'])
    })
  }
})
