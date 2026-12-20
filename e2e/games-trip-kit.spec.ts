import { expect, test } from './fixtures'
import { LARGE_TRIP_ID, mockLargePlannedTrip, waitForFakeAuth } from './helpers/largePlannedTripFixture'

/**
 * #4282: «Набор в дорогу» во вкладке «Подготовка» планировщика. Контекст поездки приватный
 * (`trip=<id>&universal=1`, с сессией), выбор «кто едет» и снятые пункты — на устройстве,
 * пункт «Распечатать раскраски, взять карандаши» добавляется в чек-лист владельцем.
 */

const card = {
  slug: 'raskraska-mir', legacy_id: '', kind: 'coloring', engine: '', edition: 1,
  title: 'Мирский замок', summary: '', content_locale: 'ru', source_locale: 'ru', available_locales: ['ru'],
  language_neutral: true, audience: [], age_min: null, age_max: null, players_min: 1, players_max: null,
  situations: [], minutes_min: null, minutes_max: null, works_offline: true, plays_aloud: false, quiet_mode: false,
  cover_url: null, cover_origin: '', print_url: 'https://metravel.by/travel-games-media/e2e/mir-a4.pdf', print_locale: 'ru',
  country_codes: ['BY'],
}
const deck = { ...card, slug: 'deck-road', kind: 'deck', title: 'Игры в машине', print_url: null, print_locale: null }

test.use({ viewport: { width: 1280, height: 900 } })

test('the owner sees the kit, totals it, removes an item and adds the printing item to the checklist', async ({ page }) => {
  await mockLargePlannedTrip(page)
  const gear: { id: number; title: string; category: string; status: string; sort_order: number }[] = []
  await page.route(`**/api/trips/planned/${LARGE_TRIP_ID}/gear/**`, async route => {
    if (route.request().method() === 'POST') {
      const body = route.request().postDataJSON() as { title: string; category: string }
      const item = { id: gear.length + 1, title: body.title, category: body.category, status: 'todo', sort_order: gear.length }
      gear.push(item)
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(item) })
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(gear) })
  })
  const requests: string[] = []
  await page.route(/\/api\/games\/activities\/for\//, async route => {
    requests.push(route.request().url())
    await route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({
        count: 2, quiet: false,
        results: [
          { ...card, match_level: 'point', match_target_id: '5' },
          { ...deck, match_level: 'universal', match_target_id: '' },
        ],
      }),
    })
  })

  await page.goto(`/trips/plan/${LARGE_TRIP_ID}`, { waitUntil: 'domcontentloaded' })
  await waitForFakeAuth(page)
  await page.getByTestId('trip-plan-tab-more').click()

  const kit = page.getByTestId('trip-games-kit')
  await expect(kit).toBeVisible({ timeout: 30_000 })
  expect(requests[0]).toContain(`trip=${LARGE_TRIP_ID}`)
  expect(requests[0]).toContain('universal=1')
  await expect(kit.getByTestId('trip-games-kit-totals')).toHaveText('2 занятия · 1 лист')

  await kit.getByTestId('trip-games-kit-toggle-raskraska-mir').click()
  await expect(kit.getByTestId('trip-games-kit-totals')).toHaveText('1 занятие · 0 листов')
  await kit.getByTestId('trip-games-kit-toggle-raskraska-mir').click()

  await kit.getByTestId('trip-games-kit-add-checklist').click()
  await expect(kit.getByTestId('trip-games-kit-checklist-added')).toBeVisible({ timeout: 10_000 })
  expect(gear.map(item => [item.title, item.category])).toEqual([['Распечатать раскраски, взять карандаши', 'other']])

  // Выбор переживает перезагрузку: он хранится на устройстве по поездке.
  await kit.getByTestId('trip-games-kit-company-kids').click()
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByTestId('trip-plan-tab-more').click()
  await expect(page.getByTestId('trip-games-kit-company-kids')).toHaveAttribute('aria-pressed', 'true', { timeout: 30_000 })
})

test('an empty catalog answer shows «Набор пока недоступен» with the link to all games', async ({ page }) => {
  await mockLargePlannedTrip(page)
  await page.route(/\/api\/games\/activities\/for\//, route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ count: 0, quiet: false, results: [] }) }))

  await page.goto(`/trips/plan/${LARGE_TRIP_ID}`, { waitUntil: 'domcontentloaded' })
  await waitForFakeAuth(page)
  await page.getByTestId('trip-plan-tab-more').click()
  await expect(page.getByTestId('trip-games-kit-unavailable')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('trip-games-kit-catalog')).toHaveAttribute('href', '/games')
})
