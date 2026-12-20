import { test, expect } from './fixtures'
import { viewportProfile } from './helpers/mobileProfile'

const activePlace = '7c9e6679-7425-40de-944b-e07fc1f90ae7'
const emptyPlace = 'aa9e6679-7425-40de-944b-e07fc1f90ae8'
const places = [
  { id: '1', place_id: activePlace, activities_count: 1, title: 'Первое место' },
  { id: '2', place_id: emptyPlace, activities_count: 0, title: 'Второе место' },
  { id: '3', title: 'Старая запись' },
  { id: '4', place_id: 'ba9e6679-7425-40de-944b-e07fc1f90ae9', activities_count: 1, title: 'Устаревший счётчик' },
].map(place => ({ lat: 53.451, lng: 26.473, ...place }))
const sheet = {
  slug: 'raskraska-mir', legacy_id: '', kind: 'coloring', engine: '', edition: 1,
  title: 'Мирский замок', summary: '', content_locale: 'ru', source_locale: 'ru', available_locales: ['ru'],
  language_neutral: true, audience: [], age_min: null, age_max: null, players_min: 1, players_max: null,
  situations: [], minutes_min: null, minutes_max: null, works_offline: true, plays_aloud: false, quiet_mode: false,
  cover_url: null, cover_origin: '', print_url: 'https://metravel.by/travel-games-media/e2e/mir-a4.pdf', print_locale: 'ru',
  country_codes: ['BY'],
}

for (const width of [390, 1440]) {
  const touch = width === 390
  test.describe(`Place games at ${width}px`, () => {
    test.use({ ...viewportProfile({ width, height: 900 }, touch), storageState: { cookies: [], origins: [] } })
    test('shows badges from the catalog and asks for games only after opening the shared sheet', async ({ page }) => {
      await page.addInitScript(() => {
        if (window.top === window) localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({ version: 1, mode: 'explicit', locale: 'ru' }))
      })
      await page.route('**/places/catalog/**', (route) => route.fulfill({
        json: { count: places.length, results: places, facets: { countries: [], categories: [] }, groups: [] },
      }))
      const requests: string[] = []
      await page.route(/\/api\/games\/activities\/for\//, (route) => {
        const id = new URL(route.request().url()).searchParams.get('place') ?? ''
        requests.push(id)
        return route.fulfill({
          json: id === activePlace
            ? { count: 1, quiet: false, results: [{ ...sheet, match_level: 'place', match_target_id: id }] }
            : { count: 0, quiet: false, results: [] },
        })
      })
      await page.goto('/places', { waitUntil: 'domcontentloaded' })
      const badge = page.getByTestId('places-card-slot-1').getByTestId('place-games-badge')
      await expect(badge).toHaveAccessibleName('Есть игры')
      expect((await badge.boundingBox())?.height).toBeGreaterThanOrEqual(44)
      for (const id of ['2', '3']) {
        const card = page.getByTestId(`places-card-slot-${id}`)
        await expect(card).toBeAttached()
        await expect(card.getByTestId('place-games-badge')).toHaveCount(0)
      }
      expect(requests).toEqual([])
      await badge.click()
      await expect(page.getByTestId('activity-slot-place_card')).toBeVisible()
      await expect(page.getByText('Мирский замок', { exact: true })).toBeVisible()
      expect(requests).toEqual([activePlace])
      expect(new URL(page.url()).pathname).toBe('/places')

      await page.getByTestId('bottom-sheet-panel').getByRole('button', { name: /закрыть/i }).click()
      await page.getByTestId('places-card-slot-4').getByTestId('place-games-badge').click()
      await expect(page.getByText('Здесь пока нет занятий.', { exact: true })).toBeVisible()
      expect(requests).toEqual([activePlace, places[3].place_id])
    })
  })
}
