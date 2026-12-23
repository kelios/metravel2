import type { Locator, Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { gotoWithRetry, preacceptCookies } from './helpers/navigation'
import { mobileProfile } from './helpers/mobileProfile'

const MOBILE_VIEWPORT = { width: 390, height: 844 }

const DESKTOP_VIEWPORT = { width: 1440, height: 900 }
// #4118: подсказки «Старт/Финиш» идут только через свой шлюз (#4320).
const gatewayAddress = (label: string, lat: number, lng: number) => ({
  label, name: label, street: null, locality: null, country_code: null, layer: null, category: null, lat, lng,
})
const STATION = gatewayAddress('Брест-Центральный', 52.09762, 23.68443)
const FORTRESS = gatewayAddress('Брестская крепость', 52.08252, 23.66165)

// #4449: кириллица ищется только явным поиском (`mode: "search"`, Enter или
// «Найти»); живой запрос подсказок с кириллицей — нарушение контракта.
async function mockRouteAddresses(page: Page) {
  const liveCyrillicRequests: string[] = []
  await page.route('**/api/routing/address-search/', async route => {
    const { text, mode } = route.request().postDataJSON() as { text?: string; mode?: string }
    if (text && /[\u0400-\u052F]/.test(text) && mode !== 'search') liveCyrillicRequests.push(text)
    const result = text ? [STATION, FORTRESS].find(address => address.label.startsWith(text)) : undefined
    await route.fulfill({ json: { results: result ? [result] : [] } })
  })
  return liveCyrillicRequests
}

async function expectUncoveredOption(option: Locator) {
  await option.scrollIntoViewIfNeeded()
  await expect.poll(() => option.evaluate(element => {
    const { x, y, width, height } = element.getBoundingClientRect()
    return element.contains(document.elementFromPoint(x + width / 2, y + height / 2))
  })).toBe(true)
}

const MOCK_POINTS = [
  {
    id: 32001,
    coord: '53.900600,27.559000',
    address: 'Минск, Верхний город',
    categoryName: 'Замки',
    travelImageThumbUrl: '',
    articleUrl: '',
    urlTravel: '/travels/mock-upper-town',
  },
  {
    id: 32002,
    coord: '53.915400,27.546100',
    address: 'Минск, Комсомольское озеро',
    categoryName: 'Озёра',
    travelImageThumbUrl: '',
    articleUrl: '',
    urlTravel: '/travels/mock-lake',
  },
]

async function installTileMock(page: any) {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO8m2p8AAAAASUVORK5CYII=',
    'base64',
  )
  const routeTile = async (route: any) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: png })
  await page.route('**://tile.openstreetmap.org/**', routeTile)
  await page.route('**://*.tile.openstreetmap.org/**', routeTile)
  await page.route('**/proxy/tiles/osm/**', routeTile)
}

async function installMapApiMocks(page: any) {
  await page.route('**/api/filterformap/**', async (route: any) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        countries: [],
        categories: [],
        categoryTravelAddress: [{ id: 'castles', name: 'Замки' }],
        companions: [],
        complexity: [],
        month: [],
        over_nights_stay: [],
        transports: [],
        radius: [
          { id: '5', name: '5' },
          { id: '30', name: '30' },
          { id: '60', name: '60' },
        ],
        year: '',
      }),
    }),
  )
  await page.route('**/api/travels/search_travels_for_map/**', async (route: any) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_POINTS) }),
  )
  await page.route('**/api/travels/near-route/**', async (route: any) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) }),
  )
  await page.route('**/api/routing/route/**', async (route: any) => {
    const payload = route.request().postDataJSON()
    const points = Array.isArray(payload?.points) ? payload.points : []
    const geometry = points.map((point: any) => [Number(point.lng), Number(point.lat)])
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        geometry,
        distance_m: 11_400,
        duration_s: 1_620,
        provider: 'e2e',
      }),
    })
  })
}

async function seedMobileMapEnvironment(page: any) {
  await page.context().grantPermissions(['geolocation'])
  await page.context().setGeolocation({ latitude: 53.9006, longitude: 27.559, accuracy: 10 })
  await page.addInitScript(() => {
    try {
      window.localStorage.setItem('metravel_map_onboarding_completed', 'true')
    } catch {
      // noop
    }
  })
}

async function seedControllableLiveLocation(page: any) {
  await page.context().grantPermissions(['geolocation'])
  await page.context().setGeolocation({ latitude: 53.9006, longitude: 27.559, accuracy: 8 })
  await page.addInitScript(() => {
    try {
      window.localStorage.setItem('metravel_map_onboarding_completed', 'true')
    } catch {
      // noop
    }
  })
}

async function seedDeniedLocation(page: any) {
  await page.context().clearPermissions()
  await page.addInitScript(() => {
    try {
      window.localStorage.setItem('metravel_map_onboarding_completed', 'true')
    } catch {
      // noop
    }
  })
}

async function gotoMobileMap(page: any) {
  await page.setViewportSize(MOBILE_VIEWPORT)
  await gotoWithRetry(page, '/map')
  const homeHeadline = page.getByText('Пиши о своих путешествиях', { exact: true })
  if (await homeHeadline.isVisible().catch(() => false)) {
    const mapFooterItem = page.getByTestId('footer-item-map')
    if (await mapFooterItem.isVisible().catch(() => false)) {
      await mapFooterItem.click({ force: true })
    }
  }
  await page.waitForURL(/\/map(\?|$)/, { timeout: 30_000 }).catch(() => null)
  await expect(page.getByTestId('map-mobile-layout')).toBeVisible({ timeout: 60_000 })
}

function byTid(page: any, id: string) {
  return page.locator(`[data-testid="${id}"], [testID="${id}"]`).first()
}

test.describe('@smoke mobile web route address selection (#3647)', () => {
  test.use(mobileProfile({ viewport: MOBILE_VIEWPORT }))

  test('taps start and finish suggestions above route hints and draft controls', async ({ page }) => {
    await preacceptCookies(page)
    await seedDeniedLocation(page)
    await installTileMock(page)
    await installMapApiMocks(page)

    const [station, fortress] = [STATION, FORTRESS]
    const liveCyrillicRequests = await mockRouteAddresses(page)

    await gotoMobileMap(page)
    await byTid(page, 'map-mobile-filters-button').tap()
    await expect(byTid(page, 'filters-panel')).toBeVisible()
    await byTid(page, 'map-mobile-route-button').tap()

    const start = byTid(page, 'route-start-address')
    const finish = byTid(page, 'route-end-address')
    await expect(start).toBeVisible()
    await expect(byTid(page, 'route-hint-start')).toBeVisible()
    await expect(finish).toHaveCount(0)

    const tapSuggestion = async (label: string) => {
      const option = page.getByRole('option', { name: label, exact: true })
      await expectUncoveredOption(option)
      await option.tap()
    }

    await start.fill(station.label)
    await byTid(page, 'route-start-address-submit').tap()
    await tapSuggestion(station.label)
    await expect(start).toHaveValue(station.label)
    await expect(finish).toBeVisible()
    await expect(finish).toBeEmpty()

    await finish.fill(fortress.label)
    await byTid(page, 'route-end-address-submit').tap()
    const routeRequest = page.waitForRequest(request =>
      request.method() === 'POST' && new URL(request.url()).pathname === '/api/routing/route/',
    )
    await tapSuggestion(fortress.label)
    const request = await routeRequest
    expect(request.postDataJSON().points).toEqual([
      { lat: station.lat, lng: station.lng },
      { lat: fortress.lat, lng: fortress.lng },
    ])
    await expect(start).toHaveValue(station.label)
    await expect(finish).toHaveValue(fortress.label)
    await expect(byTid(page, 'route-address-draft')).toHaveCount(0)

    await byTid(page, 'route-clear').tap()
    await expect(start).toBeEmpty()
    await expect(finish).toHaveCount(0)
    await expect(byTid(page, 'route-hint-start')).toBeVisible()
    expect(liveCyrillicRequests).toEqual([])
  })
})

test.describe('@smoke desktop web route address selection (#3647)', () => {
  test.use({ viewport: DESKTOP_VIEWPORT })

  for (const inputMethod of ['mouse', 'keyboard'] as const) {
    test(`selects distinct addresses with ${inputMethod} and resets the route`, async ({ page }) => {
      await preacceptCookies(page)
      await seedDeniedLocation(page)
      await installTileMock(page)
      await installMapApiMocks(page)
      const liveCyrillicRequests = await mockRouteAddresses(page)

      await gotoWithRetry(page, '/map')
      await expect(byTid(page, 'filters-panel')).toBeVisible({ timeout: 60_000 })
      const routeTab = byTid(page, 'map-panel-tab-route')
      await routeTab.click()

      const start = byTid(page, 'route-start-address')
      const finish = byTid(page, 'route-end-address')
      await expect(start).toBeVisible()
      await expect(finish).toHaveCount(0)

      const tabTo = async (target: Locator) => {
        for (let steps = 0; steps < 24; steps++) {
          if (await target.evaluate(element => document.activeElement === element)) break
          await page.keyboard.press('Tab')
        }
        await expect(target).toBeFocused()
      }
      const chooseAddress = async (input: Locator, submit: Locator, address: typeof STATION, draft: string) => {
        // #4449: кириллица без Enter подсказок не получает — поле подсказывает Enter.
        if (inputMethod === 'keyboard') {
          await tabTo(input)
          await page.keyboard.type(draft)
          await expect(byTid(page, 'address-search-submit-hint')).toBeVisible()
          await page.keyboard.press('Enter')
          await expect(input).toBeFocused()
        } else {
          await input.click()
          await input.fill(draft)
          await submit.click()
        }
        await expect(byTid(page, 'route-address-draft')).toBeVisible()
        const option = page.getByRole('option', { name: address.label, exact: true })
        await expect(option).toBeVisible()
        if (inputMethod === 'keyboard') {
          await page.keyboard.press('ArrowDown')
          await expect(option).toHaveAttribute('aria-selected', 'true')
          await page.keyboard.press('Enter')
        } else {
          await expectUncoveredOption(option)
          await option.click()
        }
        await expect(input).toHaveValue(address.label)
        await expect(byTid(page, 'route-address-draft')).toHaveCount(0)
      }

      if (inputMethod === 'keyboard') await routeTab.focus()
      await chooseAddress(start, byTid(page, 'route-start-address-submit'), FORTRESS, 'Брестская')
      await expect(finish).toBeEmpty()

      const routeResponse = page.waitForResponse(response =>
        response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/routing/route/',
      )
      if (inputMethod === 'keyboard') await start.focus()
      await chooseAddress(finish, byTid(page, 'route-end-address-submit'), STATION, 'Брест-Центр')
      const response = await routeResponse
      expect(response.status()).toBe(200)
      expect(response.request().postDataJSON().points).toEqual([
        { lat: FORTRESS.lat, lng: FORTRESS.lng },
        { lat: STATION.lat, lng: STATION.lng },
      ])
      await expect(start).toHaveValue(FORTRESS.label)
      await expect(byTid(page, 'route-stats-block')).toBeVisible()

      const clear = byTid(page, 'route-clear')
      if (inputMethod === 'keyboard') {
        await routeTab.focus()
        await tabTo(clear)
        await page.keyboard.press('Enter')
      } else {
        await clear.click()
      }
      await expect(start).toBeEmpty()
      await expect(finish).toHaveCount(0)
      await expect(byTid(page, 'route-hint-start')).toBeVisible()
      expect(liveCyrillicRequests).toEqual([])
    })
  }
})

test.describe('@smoke mobile map route toolbar (#597)', () => {
  test('enter route mode, switch transport, clear back to radius', async ({ page }) => {
    test.setTimeout(240_000)

    await preacceptCookies(page)
    await seedMobileMapEnvironment(page)
    await installTileMock(page)
    await installMapApiMocks(page)
    await gotoMobileMap(page)

    const routeBtn = byTid(page, 'map-mobile-route-button')
    const transportBtn = byTid(page, 'map-mobile-transport-button')
    const clearBtn = byTid(page, 'map-mobile-route-clear-button')
    const radiusBtn = byTid(page, 'map-mobile-radius-button')
    const hint = byTid(page, 'map-mobile-route-hint')

    await test.step('Selected place offers a one-tap route from the trusted position', async () => {
      await byTid(page, 'map-center-user-quick').click()
      // The first fixture equals the GPS fix, so the <100 m guard correctly
      // refuses a route there. Pick the distant fixture by name instead of
      // depending on marker order or overlapping live-location pins.
      await byTid(page, 'map-mobile-open-list').click()
      await page.getByTestId('map-travel-card').filter({ hasText: 'Комсомольское озеро' }).click()
      const cardAction = byTid(page, 'popup-primary-action')
      await expect(cardAction).toContainText('Маршрут от меня', { timeout: 15_000 })
      await cardAction.click()
      await expect(byTid(page, 'map-mobile-route-summary')).toBeVisible({ timeout: 15_000 })
      // #1440: разделитель дробной части берётся из локали интерфейса — на RU
      // это запятая, а не английская точка из toFixed.
      await expect(page.getByText('11,4 км', { exact: true })).toBeVisible()
      await expect(page.getByText('27 мин', { exact: true })).toBeVisible()
      await expect(page.getByText('2/2', { exact: true })).toBeVisible()
      // #1699 — сводка ЗАНИМАЕТ ярус выбора старта, а не встаёт вторым ярусом:
      // поверх карты в режиме маршрута всегда ровно одна строка под тулбаром.
      await expect(byTid(page, 'map-mobile-route-start-selector')).toHaveCount(0)
      await byTid(page, 'map-mobile-route-clear-button').click({ force: true })
      await expect(radiusBtn).toBeVisible({ timeout: 15_000 })
    })

    await test.step('Radius mode: route entry visible, contextual icons hidden', async () => {
      await expect(routeBtn).toBeVisible({ timeout: 30_000 })
      // #2777: вход в маршрут сохраняет видимую подпись в верхнем тулбаре.
      await expect(routeBtn).toHaveAccessibleName('Построить маршрут')
      await expect(routeBtn.getByText('Маршрут', { exact: true })).toBeVisible()
      await expect(radiusBtn).toBeVisible()
      await expect(transportBtn).toHaveCount(0)
      await expect(clearBtn).toHaveCount(0)
    })

    await test.step('Enter route mode → contextual icons + hint appear, radius hidden', async () => {
      // Без force: предыдущий шаг оставляет тост «Маршрут построен» (fixed,
      // z-index 99999) ровно над нижней полосой, где живёт FAB. force-клик ушёл
      // бы в тост; обычный клик ждёт, пока кнопка реально начнёт принимать
      // события — то же, что сделал бы пользователь.
      await routeBtn.click()
      await expect(transportBtn).toBeVisible({ timeout: 10_000 })
      await expect(clearBtn).toBeVisible()
      await expect(byTid(page, 'map-mobile-route-start-selector')).toBeVisible()
      await expect(byTid(page, 'map-mobile-route-start-user')).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await expect(hint).toBeVisible()
      await expect(radiusBtn).toHaveCount(0)
    })

    await test.step('Start source switches directly between the map and current location', async () => {
      await byTid(page, 'map-mobile-route-start-map').click({ force: true })
      await expect(byTid(page, 'map-mobile-route-start-map')).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await expect(page.getByText('0/2', { exact: true })).toBeVisible()
      await expect(
        page.getByText('Коснитесь карты, чтобы выбрать новый старт маршрута.', { exact: true }),
      ).toBeVisible()

      await byTid(page, 'map-mobile-route-start-user').click({ force: true })
      await expect(byTid(page, 'map-mobile-route-start-user')).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await expect(page.getByText('1/2', { exact: true })).toBeVisible()
    })

    await test.step('Transport popover switches profile to bike', async () => {
      await transportBtn.click({ force: true })
      const bikeOption = byTid(page, 'map-mobile-transport-option-bike')
      await expect(bikeOption).toBeVisible({ timeout: 10_000 })
      await bikeOption.click({ force: true })
      // Bike keeps the settings popover open for exact profile selection.
      await expect(byTid(page, 'map-mobile-transport-option-bike')).toHaveAttribute(
        'aria-checked',
        'true',
      )
      await expect(byTid(page, 'map-bike-profile-control')).toBeVisible()
      await byTid(page, 'map-bike-profile-road').click({ force: true })
      await expect(byTid(page, 'map-bike-profile-road')).toHaveAttribute('aria-pressed', 'true')
      // Close the popover by toggling the transport button again, then wait for
      // it to fully unmount so its full-screen catcher can't intercept the next
      // toolbar tap.
      await transportBtn.click({ force: true })
      await expect(byTid(page, 'map-mobile-transport-popover')).toHaveCount(0, { timeout: 10_000 })
    })

    await test.step('Toolbar stays a single row ≤20% of viewport height', async () => {
      const overlay = byTid(page, 'map-mobile-top-overlay')
      const box = await overlay.boundingBox()
      // The overlay root is full-height (box-none); assert the icon row itself is
      // a single compact band by checking route + list buttons share a row top.
      const routeBox = await routeBtn.boundingBox()
      const listBox = await byTid(page, 'map-mobile-open-list').boundingBox()
      expect(routeBox && listBox).toBeTruthy()
      if (routeBox && listBox) {
        expect(Math.abs(routeBox.y - listBox.y)).toBeLessThan(8)
      }
      // Buttons live well within the top 20% (≈168px) of an 844px viewport.
      if (routeBox) expect(routeBox.y + routeBox.height).toBeLessThan(844 * 0.2)
      expect(box).toBeTruthy()
    })

    await test.step('Clear route returns to radius mode', async () => {
      await clearBtn.click({ force: true })
      // Radius button re-appears once mode flips back to 'radius'.
      await expect(radiusBtn).toBeVisible({ timeout: 15_000 })
      // Contextual route icons unmount (auto-retried until the re-render settles).
      await expect(transportBtn).toHaveCount(0, { timeout: 15_000 })
      await expect(clearBtn).toHaveCount(0, { timeout: 15_000 })
    })
  })

  // #2252 — открытие фильтров меняет только режим: построенный маршрут
  // (только в памяти, пока гость явно не запомнит его) переживает переход, возврат в
  // маршрут показывает ту же сводку; стирает только «Очистить маршрут».
  test('opening filters keeps the built route (#2252)', async ({ page }) => {
    test.setTimeout(180_000)

    await preacceptCookies(page)
    await seedMobileMapEnvironment(page)
    await installTileMock(page)
    await installMapApiMocks(page)
    await gotoMobileMap(page)
    await byTid(page, 'map-center-user-quick').click()

    const persistedPointCount = () =>
      page.evaluate(() => {
        try {
          const raw = window.sessionStorage.getItem('map-route-draft-v1')
          const points = raw ? JSON.parse(raw)?.points : null
          return Array.isArray(points) ? points.length : 0
        } catch {
          return -1
        }
      })

    const cardAction = byTid(page, 'popup-primary-action')
    // The first fixture is at the GPS fix: <100 m must leave the route empty.
    // Select it from the list because the live-location pin overlaps its marker.
    await byTid(page, 'map-mobile-open-list').click()
    await page.getByTestId('map-travel-card').filter({ hasText: 'Верхний город' }).click()
    await expect(cardAction).toContainText('Маршрут от меня', { timeout: 15_000 })
    await cardAction.click()
    await expect(page.getByText('Вы уже на месте', { exact: true })).toBeVisible()
    await expect(byTid(page, 'map-mobile-route-summary')).toHaveCount(0)
    expect(await persistedPointCount()).toBe(0)
    await byTid(page, 'map-place-bottom-card-close').click()

    // List selection also brings the distant fixture into view after the nearby focus zoom.
    await byTid(page, 'map-mobile-open-list').click()
    await page.getByTestId('map-travel-card').filter({ hasText: 'Комсомольское озеро' }).click()
    await expect(cardAction).toContainText('Маршрут от меня', { timeout: 15_000 })
    await cardAction.click()
    await expect(byTid(page, 'map-mobile-route-summary')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText('2/2', { exact: true })).toBeVisible()
    expect(await persistedPointCount()).toBe(0) // GPS-based route is never saved automatically.
    await byTid(page, 'map-route-draft-save').click()
    await expect.poll(persistedPointCount, { timeout: 10_000 }).toBe(2)

    await byTid(page, 'map-mobile-filters-button').click()
    // Режим мест: ярус маршрута уходит, точки остаются в сторе и в persist.
    await expect(byTid(page, 'map-mobile-route-summary')).toHaveCount(0, { timeout: 15_000 })
    await expect(byTid(page, 'map-mobile-radius-button')).toBeVisible({ timeout: 15_000 })
    expect(await persistedPointCount()).toBe(2)

    await byTid(page, 'map-mobile-route-button').click()
    await expect(byTid(page, 'map-mobile-route-summary')).toBeVisible({ timeout: 15_000 })
    expect(await persistedPointCount()).toBe(2)

    // Негативный контроль: явное действие по-прежнему стирает маршрут.
    await byTid(page, 'map-mobile-route-clear-button').click()
    await expect.poll(persistedPointCount, { timeout: 10_000 }).toBe(0)
  })

  // #2251 — вход в тур на телефоне: строка «Показать подсказки по карте» в
  // карточке «Слои и настройки карты». Бокс ≥ 44×44, в центре — сам вход,
  // карточка не шире окна на 320/360/390; нажатие закрывает карточку и
  // открывает тур, «Готово» снова пишет ключ пройденного тура.
  test('layers card carries the map tour entry (#2251)', async ({ page }) => {
    test.setTimeout(180_000)

    await preacceptCookies(page)
    await seedMobileMapEnvironment(page)
    await installTileMock(page)
    await installMapApiMocks(page)
    await gotoMobileMap(page)

    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 844 })
      const layersBtn = byTid(page, 'map-mobile-layers-button')
      await layersBtn.click()
      const entry = page.getByRole('button', { name: 'Показать подсказки по карте' })
      await expect(entry).toBeVisible({ timeout: 15_000 })
      const box = await entry.boundingBox()
      expect(box, `entry box at ${width}`).toBeTruthy()
      expect(box!.width).toBeGreaterThanOrEqual(44)
      expect(box!.height).toBeGreaterThanOrEqual(44)
      expect(box!.x).toBeGreaterThanOrEqual(0)
      expect(box!.x + box!.width).toBeLessThanOrEqual(width)
      const hitsEntry = await page.evaluate(({ x, y }) => {
        const el = document.elementFromPoint(x, y)
        return Boolean(el?.closest('[data-testid="map-mobile-help-button"]'))
      }, { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 })
      expect(hitsEntry, `entry is topmost at ${width}`).toBe(true)
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(overflow, `no horizontal overflow at ${width}`).toBeLessThanOrEqual(0)
      if (width < 390) await byTid(page, 'map-mobile-layers-popover-close').click()
    }

    await page.getByRole('button', { name: 'Показать подсказки по карте' }).click()
    await expect(byTid(page, 'map-mobile-layers-popover')).toHaveCount(0, { timeout: 10_000 })
    const next = byTid(page, 'onboarding-next')
    await expect(next).toBeVisible({ timeout: 15_000 })
    expect(
      await page.evaluate(() => window.localStorage.getItem('metravel_map_onboarding_completed')),
    ).toBe('true')
    // #2303 — the phone tour: an intro, then every step lights a real toolbar
    // node (non-zero spotlight) and its card stays inside the window.
    const viewport = page.viewportSize()!
    for (let step = 0; step < 4; step += 1) {
      const card = await byTid(page, 'onboarding-card').boundingBox()
      expect(card, `card at step ${step}`).toBeTruthy()
      expect(card!.x).toBeGreaterThanOrEqual(0)
      expect(card!.x + card!.width).toBeLessThanOrEqual(viewport.width)
      expect(card!.y + card!.height).toBeLessThanOrEqual(viewport.height)
      if (step > 0) {
        await expect(byTid(page, 'onboarding-spotlight')).toBeVisible({ timeout: 5_000 })
        const spot = await byTid(page, 'onboarding-spotlight').boundingBox()
        expect(spot, `spotlight at step ${step}`).toBeTruthy()
        expect(spot!.width).toBeGreaterThan(8)
        expect(spot!.height).toBeGreaterThan(8)
      }
      await next.click()
    }
    await expect(next).toHaveCount(0, { timeout: 10_000 })
    await expect
      .poll(() => page.evaluate(() => window.localStorage.getItem('metravel_map_onboarding_completed')))
      .toBe('true')
  })

  test('denied location keeps fallback out of the route and offers a map start', async ({ page }) => {
    await preacceptCookies(page)
    await seedDeniedLocation(page)
    await installTileMock(page)
    await installMapApiMocks(page)
    await gotoMobileMap(page)

    // Вход в маршрут — иконка верхнего тулбара (подписи «Маршрут» у неё нет).
    await expect(byTid(page, 'map-mobile-route-button')).toBeVisible()
    await byTid(page, 'map-mobile-route-button').click({ force: true })
    await expect(page.getByText('0/2', { exact: true })).toBeVisible()
    await expect(byTid(page, 'map-mobile-route-request-location')).toBeVisible()
    await expect(byTid(page, 'map-mobile-route-start-map')).toBeVisible()
    await byTid(page, 'map-mobile-route-start-map').click({ force: true })
    await expect(
      page.getByText('Коснитесь карты, чтобы выбрать новый старт маршрута.', { exact: true }),
    ).toBeVisible()
  })

  test('live marker follows, manual pan disables follow, and blur cleans up', async ({ page }) => {
    await preacceptCookies(page)
    await seedControllableLiveLocation(page)
    await installTileMock(page)
    await installMapApiMocks(page)
    await gotoMobileMap(page)

    const map = page.locator('.leaflet-container').first()
    const userMarker = page.locator('[aria-label="Вы здесь"]').first()
    // #3903: permission alone does not start tracking. Ask for the first fix.
    await expect(userMarker).toHaveCount(0)
    await byTid(page, 'map-center-user-quick').click()
    await expect(userMarker).toBeVisible({ timeout: 30_000 })
    await map.evaluate((el: any) => {
      el.__liveLocationIdentity = 'same-map'
      const geolocation = navigator.geolocation as any
      const originalClearWatch = geolocation.clearWatch.bind(geolocation)
      ;(window as any).__metravelGeoClearCount = 0
      geolocation.clearWatch = (watchId: number) => {
        ;(window as any).__metravelGeoClearCount += 1
        originalClearWatch(watchId)
      }
    })

    await byTid(page, 'map-center-user-quick').click({ force: true })
    await page.waitForTimeout(300)
    const followedMarkerBox = await userMarker.boundingBox()
    expect(followedMarkerBox).toBeTruthy()
    await page.context().setGeolocation({ latitude: 53.9106, longitude: 27.569, accuracy: 7 })

    await expect.poll(async () => {
      const cached = await page.evaluate(() => {
        const raw = window.localStorage.getItem('metravel:lastKnownCoords')
        return raw ? JSON.parse(raw) : null
      })
      return Number(cached?.latitude)
    }).toBeCloseTo(53.9106, 4)
    // Radius zoom is 11 or 12. At 53.9°N this 0.01° jump is about 29 px at
    // zoom 11 and 57 px at zoom 12. The night settled at 28 px and 41 px, so
    // a 50 px bar only fits a closer map (#4243).
    await expect.poll(async () => {
      const markerBox = await userMarker.boundingBox()
      if (!markerBox || !followedMarkerBox) return 0
      return Math.hypot(markerBox.x - followedMarkerBox.x, markerBox.y - followedMarkerBox.y)
    }).toBeGreaterThan(20)
    expect(await map.evaluate((el: any) => el.__liveLocationIdentity)).toBe('same-map')

    // Let the programmatic follow animation settle before a genuine user drag.
    await page.waitForTimeout(800)
    const markerBoxBeforePan = await userMarker.boundingBox()
    expect(markerBoxBeforePan).toBeTruthy()
    const mapBox = await map.boundingBox()
    expect(mapBox).toBeTruthy()
    if (mapBox) {
      await page.mouse.move(mapBox.x + mapBox.width / 2, mapBox.y + mapBox.height / 2)
      await page.mouse.down()
      await page.mouse.move(mapBox.x + mapBox.width / 2 + 120, mapBox.y + mapBox.height / 2)
      await page.mouse.up()
    }
    await page.waitForTimeout(300)
    const pannedMarkerBox = await userMarker.boundingBox()
    expect(pannedMarkerBox).toBeTruthy()
    if (pannedMarkerBox && markerBoxBeforePan) {
      expect(Math.abs(pannedMarkerBox.x - markerBoxBeforePan.x)).toBeGreaterThan(50)
    }
    await page.context().setGeolocation({ latitude: 53.9111, longitude: 27.5695, accuracy: 7 })
    await expect.poll(async () => {
      const cached = await page.evaluate(() => {
        const raw = window.localStorage.getItem('metravel:lastKnownCoords')
        return raw ? JSON.parse(raw) : null
      })
      return Number(cached?.latitude)
    }).toBeCloseTo(53.9111, 4)
    await expect.poll(async () => {
      const markerBox = await userMarker.boundingBox()
      if (!markerBox || !pannedMarkerBox) return 999
      return Math.hypot(markerBox.x - pannedMarkerBox.x, markerBox.y - pannedMarkerBox.y)
    }).toBeLessThan(40)

    await page.context().clearPermissions()
    await expect(page.getByText('Обновляем местоположение…', { exact: true })).toBeVisible()
    await expect(userMarker).toBeVisible()

    await page.getByTestId('footer-item-home').click({ force: true })
    await expect.poll(() => page.evaluate(() => (window as any).__metravelGeoClearCount)).toBeGreaterThan(0)
  })
})
