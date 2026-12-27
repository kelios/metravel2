import { expect, test, type Page } from '@playwright/test'

import { preacceptCookies } from './helpers/navigation'
import { expectNoHorizontalScroll } from './helpers/layoutAsserts'

const printAction = 'Распечатать квест без аккаунта'
const region = 'Статьи о местах квеста'
const CITY = {
  brest: { id: 12, name: 'Брест', lat: 52.09856, lng: 23.68938, country_code: 'BY' },
  krakow: { id: 1, name: 'Краков', lat: 50.0617, lng: 19.9367, country_code: 'PL' },
}
const routeData = {
  'e2e-brest-print': { id: 92_626, city: CITY.brest, title: 'Печатный квест по Бресту' },
  'e2e-krakow-print': { id: 92_629, city: CITY.krakow, title: 'Печатный квест по Кракову' },
  'e2e-invalid-first-quest-print': { id: 92_628, city: CITY.brest, title: 'Квест с первой точкой без координат' },
  'e2e-empty-quest-print': { id: 92_627, city: CITY.brest, title: 'Квест без соседних статей' },
}
type Slug = keyof typeof routeData

/** The near-location block stays a 1px anchor until the quest scroller brings it on screen. */
async function revealQuestTravels(page: Page) {
  const anchor = page.getByTestId('quest-travels-anchor')
  const block = page.getByRole('region', { name: region, exact: true })
  await expect.poll(async () => {
    if (await block.count()) return 'ready'
    if (await anchor.count()) {
      await anchor.evaluate((node) => {
        node.scrollIntoView({ block: 'center', inline: 'nearest' })
      }).catch(() => undefined)
    }
    return 'waiting'
  }, { timeout: 15_000 }).toBe('ready')
  return block
}

function article(id: number, name: string, slug: string, distance_km: number | null) {
  return { travel: { id, name, slug, url: `https://metravel.by/travels/${slug}`, gallery: [] }, score: 100, distance_km }
}
function resultsFor(slug: Slug) {
  const unrelated = article(646, 'Минск за выходные', 'unrelated-minsk', null)
  if (slug === 'e2e-empty-quest-print') {
    return [unrelated, article(341, 'Дальняя усадьба', 'outside-quest', 3.001)]
  }
  if (slug === 'e2e-krakow-print') {
    return [
      article(568, 'Путеводитель по Кракову', 'krakow-guide', 0.037),
      unrelated,
      article(177, 'Варшава, Закопане и Краков', 'poland-cities', 0.085),
    ]
  }
  return [
    article(664, 'Брест: путеводитель', 'brest-guide', 0.592),
    unrelated,
    article(664, 'Брест: повтор путеводителя', 'brest-guide', 1),
    article(355, 'Брестская крепость', 'brest-fortress', 3),
    article(341, 'Дальняя усадьба', 'outside-quest', 3.001),
  ]
}

async function setupQuest(page: Page, slug: Slug) {
  const { id, city, title } = routeData[slug]
  const path = `/quests/${city.id}/${slug}`
  const postPaths: string[] = []
  const first = { lat: city.lat + 0.003, lng: city.lng + 0.002 }
  const second = { lat: city.lat + 0.01, lng: city.lng + 0.01 }
  const scopeQueries: Record<string, string>[] = []
  await page.context().route('**/*', (route) => {
    const req = route.request()
    const { origin, pathname } = new URL(req.url())
    if (origin === new URL(page.url()).origin && !/^(GET|HEAD)$/.test(req.method())) {
      postPaths.push(pathname)
      return route.abort()
    }
    return /^(GET|HEAD)$/.test(req.method()) ? route.continue() : route.abort()
  })
  await page.route('**/api/**', (route) => {
    const { pathname, searchParams } = new URL(route.request().url())
    if (route.request().method() !== 'GET') return route.fallback()
    if (pathname === `/api/quests/serving/${city.id}/${slug}/`) {
      return route.fulfill({ json: {
        schema_version: 1, release_id: 'e2e-quest-print', city_id: city.id, quest_slug: slug,
        locale: 'ru', state: 'available', canonical_path: path, ru_source_path: path, versions: [],
      } })
    }
    if (pathname === `/api/quests/by-quest-id/${slug}/`) {
      return route.fulfill({ json: {
        id, quest_id: slug, title, city, storage_key: slug, cover_url: null, intro: null, finale: { text: 'Финал.' },
        steps: [{
          id: 1, step_id: 'test-stop', title: 'Первая точка', location: city.name, task: 'Найдите надпись.',
          story: 'Описание места для печатного квеста.', hint: 'Загляните под вывеску.',
          answer_pattern: { type: 'exact', value: 'вывеска' },
          lat: slug === 'e2e-invalid-first-quest-print' ? null : first.lat, lng: first.lng,
          order: 1, is_intro: false, country_code: city.country_code,
        }, ...(slug === 'e2e-krakow-print' ? [] : [{
          id: 2, step_id: 'second-stop', title: 'Вторая точка', location: city.name, task: 'Найдите окно.',
          story: 'Описание второй точки.', hint: 'Посмотрите наверх.',
          answer_pattern: { type: 'exact', value: 'окно' }, ...second,
          order: 2, is_intro: false, country_code: city.country_code,
        }])],
      } })
    }
    if (pathname === '/api/travels/near-location/') {
      const results = resultsFor(slug)
      scopeQueries.push(Object.fromEntries(searchParams))
      return route.fulfill({ json: { count: results.length, results } })
    }
    if (pathname === '/api/quests/') {
      return route.fulfill({ json: [{
        id, quest_id: slug, title, points: 1, city_id: String(city.id), city_name: city.name,
        country_code: city.country_code, lat: city.lat, lng: city.lng,
      }] })
    }
    return route.fulfill({ json: {} })
  })
  // Avoid relying on external map tiles for the HTML preview. Its SVG fallback
  // is the real print document and still renders the route without the tiles.
  await page.route(/https?:\/\/[^/]*openstreetmap\.org\//, (route) => route.abort())
  await page.addInitScript(() => {
    localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({ version: 1, mode: 'explicit', locale: 'ru' }))
  })
  await preacceptCookies(page)
  return { path, first, postPaths, scopeQueries }
}

test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' })

for (const width of [390, 1440]) {
  const mobile = width === 390
  test.describe(`quest guest at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 }, hasTouch: mobile })

    test('@smoke print instructions name the real guest action and open the complete print edition without starting (#3626, #3629)', async ({ page }) => {
      const { path, postPaths } = await setupQuest(page, 'e2e-krakow-print')
      await page.goto('/quests/scenario', { waitUntil: 'domcontentloaded' })
      await expect(page.getByText('Для печати не нужно начинать прохождение или входить в аккаунт.')).toBeVisible()
      await expect(page.getByText(`Нажмите «${printAction}»`, { exact: true })).toBeVisible()
      await expect(page.getByText(/Кнопка находится рядом с «Начать квест»/)).toBeVisible()
      const gameLinks = page.getByTestId('quest-scenario-games').getByRole('link')
      await expect(gameLinks).toHaveCount(5)
      for (const href of ['/games/walk', '/games/friends', '/games/car', '/games/print', '/games/dnevnik-iunogo-puteshestvennika']) {
        await expect(page.getByTestId('quest-scenario-games').locator(`a[href="${href}"]`)).toBeVisible()
      }
      await expectNoHorizontalScroll(page)
      // A visible href is not sufficient: the ordinary click must remain an
      // in-app transition (RNW Pressable used to replace Expo Link's onClick).
      await page.evaluate(() => { (window as unknown as Record<string, unknown>).__scenarioGameNavigation = true })
      await page.getByTestId('quest-scenario-games').locator('a[href="/games/walk"]').click()
      await expect(page).toHaveURL(/\/games\/walk$/)
      expect(await page.evaluate(() => (window as unknown as Record<string, unknown>).__scenarioGameNavigation)).toBe(true)
      await page.goto(path, { waitUntil: 'domcontentloaded' })
      const print = page.getByRole('button', { name: printAction, exact: true })
      const start = page.getByTestId('quest-intro-start')
      await expect(start).toBeVisible()
      await expect(page.getByTestId('quest-intro-guest-limit')).toBeVisible()
      await expect(print).toHaveCount(1)
      await expect(print).toBeVisible()
      await expectNoHorizontalScroll(page)
      if (mobile) await print.tap()
      else await print.press('Enter')
      // The print action first asks for the format; the default is the combined edition.
      const prepare = page.getByTestId('quest-print-prepare')
      await expect(prepare).toBeVisible()
      const popupEvent = page.waitForEvent('popup')
      if (mobile) await prepare.tap()
      else await prepare.press('Enter')
      const popup = await popupEvent
      try {
        await expect(popup.locator('.cover')).toContainText('Печатный квест по Кракову', { timeout: 40_000 })
        for (const selector of ['.map-section', '.task-box', '.diploma-page', '.leader-page']) {
          await expect(popup.locator(selector)).toHaveCount(1)
        }
        await expect(start).toBeVisible()
        await expect(page).toHaveURL(new RegExp(path + '$'))
        expect(postPaths.filter((p) => /quest-progress|quest-answer|consent/.test(p))).toEqual([])
      } finally {
        await popup.close()
      }
    })

    test('@smoke quest article cards require a verified nearby stop, not the same country (#3627)', async ({ page }) => {
      const { path, first, scopeQueries } = await setupQuest(page, 'e2e-brest-print')
      await page.goto(path, { waitUntil: 'domcontentloaded' })
      const block = await revealQuestTravels(page)
      await expect(block).toHaveCount(1)
      await expect(block.getByTestId('quest-travel-card-664')).toBeVisible()
      await expect(block.getByTestId('quest-travel-card-355')).toBeVisible()
      await expect(block.getByTestId('quest-travel-card-646')).toHaveCount(0)
      await expect(block.getByTestId('quest-travel-card-341')).toHaveCount(0)
      await expect(page.getByTestId('quest-travel-card-664')).toHaveCount(1)
      expect(scopeQueries).toEqual([{ lat: String(first.lat), lng: String(first.lng), limit: '8' }])
    })
  })
}

test('@smoke a settled unverified recommendation response leaves no quest article block (#3627)', async ({ page }) => {
  const { path } = await setupQuest(page, 'e2e-empty-quest-print')
  const near = page.waitForResponse((response) =>
    new URL(response.url()).pathname === '/api/travels/near-location/' && response.status() === 200,
  )
  await page.goto(path, { waitUntil: 'domcontentloaded' })
  await expect(page.getByTestId('quest-intro-start')).toBeVisible()
  const anchor = page.getByTestId('quest-travels-anchor')
  await expect(anchor).toBeAttached()
  await anchor.evaluate((node) => {
    node.scrollIntoView({ block: 'center', inline: 'nearest' })
  })
  expect((await (await near).json()).count).toBe(2)
  await page.evaluate(() => new Promise<void>((resolve) => {
    requestAnimationFrame(() => { requestAnimationFrame(() => resolve()) })
  }))
  await expect(page.getByRole('region', { name: region, exact: true })).toHaveCount(0)
  await expect(page.getByTestId('quest-travel-card-646')).toHaveCount(0)
  await expect(page.getByTestId('quest-travel-card-341')).toHaveCount(0)
})

test('@smoke a verified stop retains a multi-city article in the quest recommendations (#3627)', async ({ page }) => {
  const { path } = await setupQuest(page, 'e2e-krakow-print')
  await page.goto(path, { waitUntil: 'domcontentloaded' })
  const block = await revealQuestTravels(page)
  await expect(block.getByTestId('quest-travel-card-568')).toBeVisible()
  await expect(block.getByTestId('quest-travel-card-177')).toBeVisible()
  await expect(block.getByTestId('quest-travel-card-646')).toHaveCount(0)
})

test('@smoke invalid first stop never uses a city or a valid later stop (#3627)', async ({ page }) => {
  const { path, scopeQueries } = await setupQuest(page, 'e2e-invalid-first-quest-print')
  await page.goto(path, { waitUntil: 'domcontentloaded' })
  await expect(page.getByTestId('quest-intro-print')).toBeVisible()
  await page.evaluate(() => new Promise<void>((resolve) => {
    requestAnimationFrame(() => { requestAnimationFrame(() => resolve()) })
  }))
  await expect(page.getByRole('region', { name: region, exact: true })).toHaveCount(0)
  expect(scopeQueries).toEqual([])
})
