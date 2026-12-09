import { test, expect } from './fixtures'
import { IPHONE_SAFARI_USER_AGENT, mobileProfile } from './helpers/mobileProfile'
import { preacceptCookies } from './helpers/navigation'

/**
 * #1568 — приёмочный flow «один физический объект = один маркер + карточка с
 * перелистыванием материалов» на фикстурах (Национальная библиотека: travel 389
 * и 646 описывают одно место).
 *
 * Тест закрывает интеграцию слайсов, которую не видит ни одна из их проверок:
 * группировку маркеров (#1573) вместе с pager карточки (#1572) и ленивой
 * загрузкой источников (#1571), плюс сетевой контракт из Task Contract:
 * sources запрашиваются ТОЛЬКО после открытия карточки и один раз на place.
 *
 * Живой API (`GET /api/map/places/{place_id}/sources/`) здесь намеренно
 * замокан: фикстуры дают детерминированный flow, а приёмка на задеплоенном
 * backend — отдельный шаг MAP-20 (`docs/MANUAL_TEST_CASES.md`).
 */

const PLACE_ID = 501
const NEARBY_PLACE_ID = 502

const TRANSPARENT_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO8m2p8AAAAASUVORK5CYII=',
  'base64',
)

/** Две записи одного места: разные статьи, фото и point_id — но общий place_id. */
const LIBRARY_SOURCE_A = {
  // Production #1567 currently serializes source_id as the point-id string.
  // Keep this fixture live-shaped so the integration test cannot pass only
  // against the earlier `travel-address:<id>` proposal form.
  source_id: '14029',
  point_id: 14029,
  travel_id: 389,
  article_title: 'Из Мозыря в Микашевичи через Минск',
  place_description: 'Обзорная площадка у главного входа.',
  place_description_translations: { pl: 'Taras widokowy przy głównym wejściu.' },
  article_url: '/travels/iz-mozyrya-v-mikashevichi',
  thumbnail_url: 'https://images.example.test/e2e-source-a.png',
  thumbnail_width: 400,
  thumbnail_height: 300,
}

const LIBRARY_SOURCE_B = {
  source_id: '15688',
  point_id: 15688,
  travel_id: 646,
  article_title: 'Минск за выходные: путеводитель по столице Беларуси',
  place_description: 'Выставочный зал у второго входа.',
  article_url: '/travels/minsk-za-vykhodnye',
  thumbnail_url: 'https://images.example.test/e2e-source-b.png',
  thumbnail_width: 400,
  thumbnail_height: 300,
}

/**
 * Плоские строки map-выдачи: переходная форма несёт только place identity.
 * `source_count`/`primary_source` намеренно отсутствуют — renderer обязан
 * донести вычисленный grouped summary до карточки (#1568 seam regression).
 *
 * `urlTravel` держит `?id=` — документированный fallback до #1961. Без
 * `primary_source` стек ♥/статуса иначе ходил бы в resolve-slug/by-slug
 * на каждое открытие попапа (#1963).
 */
const LIBRARY_ROW_A = {
  id: 14029,
  place_id: PLACE_ID,
  coord: '53.931290,27.645900',
  lat: '53.931290',
  lng: '27.645900',
  address: 'Национальная библиотека Беларуси',
  categoryName: 'Библиотека',
  travelImageThumbUrl: LIBRARY_SOURCE_A.thumbnail_url,
  urlTravel: `${LIBRARY_SOURCE_A.article_url}?id=${LIBRARY_SOURCE_A.travel_id}`,
  articleUrl: '',
}

const LIBRARY_ROW_B = {
  ...LIBRARY_ROW_A,
  id: 15688,
  travelImageThumbUrl: LIBRARY_SOURCE_B.thumbnail_url,
  urlTravel: `${LIBRARY_SOURCE_B.article_url}?id=${LIBRARY_SOURCE_B.travel_id}`,
}

/** Соседнее самостоятельное место: другой place_id — склейки быть не должно. */
const NEARBY_ROW = {
  id: 15687,
  place_id: NEARBY_PLACE_ID,
  // Keep the distinct place inside the default radius, but outside the visual
  // Leaflet cluster at the initial zoom so the test can address both markers.
  coord: '53.990000,27.800000',
  lat: '53.990000',
  lng: '27.800000',
  address: 'Центральный ботанический сад НАН',
  categoryName: 'Ботанический сад',
  source_count: 1,
  primary_source: {
    source_id: '15687',
    point_id: 15687,
    travel_id: 646,
    article_title: 'Минск за выходные',
    article_url: '/travels/minsk-za-vykhodnye',
    thumbnail_url: 'https://images.example.test/e2e-source-c.png',
    thumbnail_width: 400,
    thumbnail_height: 300,
  },
  travelImageThumbUrl: 'https://images.example.test/e2e-source-c.png',
  urlTravel: '/travels/minsk-za-vykhodnye',
  articleUrl: '',
}

const MAP_ROWS = [LIBRARY_ROW_A, LIBRARY_ROW_B, NEARBY_ROW]
const LIBRARY_MARKER_SELECTOR = '.metravel-pin-marker[title="Национальная библиотека Беларуси"]'
const NEARBY_MARKER_SELECTOR = '.metravel-pin-marker[title="Центральный ботанический сад НАН"]'

type SourcesTracker = { count: number; slugRequests: number }

async function installMapMocks(page: any): Promise<SourcesTracker> {
  const tracker: SourcesTracker = { count: 0, slugRequests: 0 }

  const fulfillPng = (route: any) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TRANSPARENT_PNG })

  await page.route('**://tile.openstreetmap.org/**', fulfillPng)
  await page.route('**://*.tile.openstreetmap.org/**', fulfillPng)
  await page.route('**/proxy/tiles/osm/**', fulfillPng)
  await page.route('https://images.example.test/**', fulfillPng)

  await page.route('**/api/filterformap/**', (route: any) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ categoryTravelAddress: [] }),
    }),
  )

  const fulfillRows = (route: any) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(MAP_ROWS),
    })

  await page.route('**/api/travels/search_travels_for_map/**', fulfillRows)
  await page.route('**/api/travels/search_travels_for_map_lite/**', fulfillRows)

  // Серверная кластеризация отдаёт те же места как markers (#1347 payload).
  await page.route('**/api/map/clusters/**', (route: any) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        clusters: [],
        markers: MAP_ROWS,
        total_count: MAP_ROWS.length,
        source: 'places',
      }),
    }),
  )

  // Ленивая коллекция материалов: считаем КАЖДОЕ обращение, чтобы поймать
  // как преждевременный запрос на рендере маркеров, так и повторный на листании.
  await page.route('**/api/map/places/**/sources/**', (route: any) => {
    tracker.count += 1
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ results: [LIBRARY_SOURCE_A, LIBRARY_SOURCE_B], next: null }),
    })
  })

  // #1963: попап с явным id статьи (primary_source.travel_id или `?id=` до
  // #1961) не должен ходить в resolve-slug/by-slug. Считаем перехваты и
  // отвечаем 404, чтобы живой API не маскировал регресс.
  await page.route(/\/api\/travels\/(?:resolve-slug|by-slug)\//, (route: any) => {
    tracker.slugRequests += 1
    return route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({ detail: 'slug lookup must not run when travel id is known' }),
    })
  })

  return tracker
}

async function gotoMap(page: any) {
  const mapWrapper = page.getByTestId('map-leaflet-wrapper')

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const url = attempt === 0 ? '/map' : `/map?e2eRetry=${attempt}`
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 })
    const appeared = await mapWrapper.isVisible({ timeout: 5_000 }).catch(() => false)
    if (appeared) return
  }

  await mapWrapper.waitFor({ state: 'visible', timeout: 30_000 })
}

test.describe('#1568 map place sources — one marker, paged sources', () => {
  test('groups two articles of one place into a single marker and pages both sources', async ({
    page,
  }) => {
    await preacceptCookies(page)
    await page.addInitScript(() => {
      window.localStorage.setItem('metravel_map_onboarding_completed', 'true')
    })
    const sources = await installMapMocks(page)

    await gotoMap(page)
    await page.waitForSelector('.metravel-pin-marker', { state: 'visible', timeout: 30_000 })

    // Три строки выдачи описывают два места: библиотека склеена в один маркер.
    await expect
      .poll(async () => page.locator('.metravel-pin-marker').count(), { timeout: 15_000 })
      .toBe(2)

    // Маркеры сети не касаются: sources ленивы до первого открытия карточки.
    expect(sources.count).toBe(0)

    // Штампуем живые DOM-узлы маркеров: если слой пересоберётся при листании
    // источников, штамп исчезнет вместе со старыми элементами (#1347 churn).
    await page.evaluate(() => {
      document
        .querySelectorAll('.metravel-pin-marker')
        .forEach((el) => el.setAttribute('data-e2e-marker-stamp', '1'))
    })

    // Библиотека — две записи, склеенные в один маркер. Выбираем по title, а не
    // по DOM-порядку Leaflet, который может меняться при кластеризации.
    await page.locator(LIBRARY_MARKER_SELECTOR).click({ force: true })

    const counter = page.getByTestId('place-source-pager-counter')
    await expect(counter).toHaveText('Материал 1 из 2', { timeout: 15_000 })
    await expect.poll(async () => sources.count, { timeout: 10_000 }).toBe(1)
    await expect(page.getByTestId('map-place-description')).toHaveText(LIBRARY_SOURCE_A.place_description)

    await expect(page.getByTestId('popup-article-action').first()).toBeVisible()

    // Вперёд: второй материал со своей статьёй.
    await page.getByTestId('place-source-pager-next').click()
    await expect(counter).toHaveText('Материал 2 из 2', { timeout: 10_000 })
    await expect(page.getByTestId('map-place-description')).toHaveText(LIBRARY_SOURCE_B.place_description)

    // Назад: снова первый.
    await page.getByTestId('place-source-pager-prev').click()
    await expect(counter).toHaveText('Материал 1 из 2', { timeout: 10_000 })

    // Листание идёт по кэшу: ни одного нового запроса sources.
    expect(sources.count).toBe(1)
    // Legacy-строки без primary_source несут `?id=` — slug-запроса нет (#1963).
    expect(sources.slugRequests).toBe(0)

    // И не трогает marker layer: оба исходных узла живы со своим штампом.
    await expect(page.locator('.metravel-pin-marker[data-e2e-marker-stamp="1"]')).toHaveCount(2)
  })

  test('keeps a nearby distinct place separate and renders no pager for a single source', async ({
    page,
  }) => {
    await preacceptCookies(page)
    await page.addInitScript(() => {
      window.localStorage.setItem('metravel_map_onboarding_completed', 'true')
    })
    const sources = await installMapMocks(page)

    await gotoMap(page)
    await page.waitForSelector('.metravel-pin-marker', { state: 'visible', timeout: 30_000 })
    await expect
      .poll(async () => page.locator('.metravel-pin-marker').count(), { timeout: 15_000 })
      .toBe(2)

    // Самостоятельное место — ботанический сад с одним материалом.
    await page.locator(NEARBY_MARKER_SELECTOR).click({ force: true })

    const popup = page.locator('.leaflet-popup')
    const overlayClose = page.locator('[aria-label="Закрыть"]')
    const opened = await popup
      .isVisible({ timeout: 10_000 })
      .catch(() => false)
    if (!opened) await expect(overlayClose).toBeVisible({ timeout: 10_000 })

    await expect(page.getByTestId('place-source-pager')).toHaveCount(0)
    await expect(page.getByTestId('map-place-description')).toHaveCount(0)
    expect(sources.count).toBe(0)
    // Grouped DTO: id статьи в primary_source — slug-запроса нет (#1963).
    expect(sources.slugRequests).toBe(0)
  })
})

test.describe('#1568 map place sources — mobile web surface', () => {
  test.use(mobileProfile({ deviceScaleFactor: 1, userAgent: IPHONE_SAFARI_USER_AGENT }))

  test('bottom card pages both sources of one place and keeps sources cached', async ({ page }) => {
    await preacceptCookies(page)
    await page.addInitScript(() => {
      window.localStorage.setItem('metravel_map_onboarding_completed', 'true')
    })
    const sources = await installMapMocks(page)

    await gotoMap(page)
    await page.waitForSelector('.metravel-pin-marker', { state: 'visible', timeout: 30_000 })
    await expect
      .poll(async () => page.locator('.metravel-pin-marker').count(), { timeout: 15_000 })
      .toBe(2)
    expect(sources.count).toBe(0)

    await page.locator(LIBRARY_MARKER_SELECTOR).click({ force: true })

    const counter = page.getByTestId('place-source-pager-counter')
    await expect(counter).toHaveText('Материал 1 из 2', { timeout: 15_000 })
    await expect.poll(async () => sources.count, { timeout: 10_000 }).toBe(1)
    await expect(page.getByTestId('map-place-description')).toHaveText(LIBRARY_SOURCE_A.place_description)

    await page.getByTestId('place-source-pager-next').tap()
    await expect(counter).toHaveText('Материал 2 из 2', { timeout: 10_000 })
    await expect(page.getByTestId('map-place-description')).toHaveText(LIBRARY_SOURCE_B.place_description)

    await page.getByTestId('place-source-pager-prev').tap()
    await expect(counter).toHaveText('Материал 1 из 2', { timeout: 10_000 })

    expect(sources.count).toBe(1)
    expect(sources.slugRequests).toBe(0)
  })
})

for (const width of [390, 1440]) {
  test.describe(`#3604 exact linked point at ${width}px`, () => {
    test.use(width === 390 ? mobileProfile({ deviceScaleFactor: 1 }) : { viewport: { width, height: 900 } })

    test('@smoke loads the selected article point description without borrowing sibling text', async ({ page }) => {
      test.setTimeout(120_000)
      await preacceptCookies(page)
      await page.addInitScript(() => {
        window.localStorage.setItem('metravel_map_onboarding_completed', 'true')
        window.localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({
          version: 1, mode: 'explicit', locale: 'pl',
        }))
      })
      await installMapMocks(page)
      const responses = new Map<number, { source_id: string; point_id: number; travel_id: number; article_url: string }>([
        [LIBRARY_SOURCE_A.point_id, LIBRARY_SOURCE_A],
        [LIBRARY_SOURCE_B.point_id, LIBRARY_SOURCE_B],
        [15687, {
          source_id: '15687', point_id: 15687, travel_id: 124,
          article_url: '/travels/empty-description-control',
        }],
      ])
      await page.route(/\/api\/map\/point-source\/\d+\//, async (route) => {
        const responseUrl = new URL(route.request().url())
        const pointId = Number(responseUrl.pathname.split('/').filter(Boolean).at(-1))
        const anchorId = Number(responseUrl.searchParams.get('anchor_point_id'))
        const sameCanonicalPlace = pointId === LIBRARY_SOURCE_B.point_id && anchorId === LIBRARY_SOURCE_A.point_id
        const data = pointId === anchorId || sameCanonicalPlace ? responses.get(pointId) : undefined
        await route.fulfill(data ? { json: data } : { status: 404 })
      })

      for (const [source, expected] of [
        [LIBRARY_SOURCE_B, LIBRARY_SOURCE_B.place_description],
        [LIBRARY_SOURCE_A, LIBRARY_SOURCE_A.place_description_translations.pl],
        [responses.get(15687)!, null],
      ] as const) {
        const query = new URLSearchParams({
          lat: LIBRARY_ROW_A.lat,
          lng: LIBRARY_ROW_A.lng,
          radius: '5',
          focusPlace: '1',
          placeId: String(source === LIBRARY_SOURCE_B ? LIBRARY_SOURCE_A.point_id : source.point_id),
          placeSourcePointId: String(source.point_id),
          placeTitle: 'Punkt na mapie',
          placeTravelUrl: source.article_url,
          placeTravelId: String(source.travel_id),
        })
        const exactResponse = page.waitForResponse(r => new URL(r.url()).pathname.endsWith(`/map/point-source/${source.point_id}/`) && r.ok())
        await page.goto(`/map?${query}`, { waitUntil: 'domcontentloaded' })
        await exactResponse
        const caption = page.getByTestId('map-place-description')
        await expect(page.getByTestId('popup-article-action').first()).toBeVisible()
        if (expected) await expect(caption).toHaveText(expected)
        else await expect(caption).toHaveCount(0)
      }
    })
  })
}
