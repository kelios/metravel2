import { test, expect } from './fixtures'
import { preacceptCookies } from './helpers/navigation'

for (const width of [390, 1440]) {
  const mobile = width === 390
  test.describe(`home weekend departure at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 }, hasTouch: mobile })

    test('@smoke chooses a departure city on home and reuses it on search and map (#3599)', async ({ page }) => {
      await preacceptCookies(page)
      // Спек проверяет перенос города отправления, а не данные карты: без API стенда
      // (набор smoke) поиск точек отвечает 502 и /map уходит в экран ошибки без сводки радиуса.
      await page.route('**/api/travels/search_travels_for_map/**', route => route.fulfill({
        json: { results: [], total: 0 },
      }))
      await page.route('**/api/map/clusters/**', route => route.fulfill({
        json: { clusters: [], markers: [], total_count: 0, source: 'travel_addresses' },
      }))
      await page.route('https://nominatim.openstreetmap.org/search?*', async route => {
        expect(new URL(route.request().url()).searchParams.get('q')).toBe('Kraków')
        await route.fulfill({
          json: [{
            place_id: '3599', name: 'Kraków', lat: '50.0647', lon: '19.945',
            display_name: 'Kraków, Polska', type: 'city', address: { city: 'Kraków' },
          }],
        })
      })
      const activate = (control: ReturnType<typeof page.getByTestId>) =>
        mobile ? control.tap() : control.press('Enter')
      await page.goto('/', { waitUntil: 'domcontentloaded' })
      const controls = page.getByTestId('home-weekend-departure')
      const map = controls.getByTestId('home-weekend-radius-map')
      await expect(map).toBeVisible()
      await expect(map).not.toContainText('Kraków')
      await activate(controls.getByTestId('departure-origin-choose'))
      await controls.getByTestId('departure-origin-input').fill('Kraków')
      await activate(controls.getByTestId('departure-origin-search'))
      await activate(controls.getByTestId('departure-origin-result-0'))
      await expect(controls.getByTestId('departure-origin-name')).toHaveText('Kraków')
      await expect(map).toContainText(/60.*Kraków/)

      await activate(page.getByRole('button', { name: /Замки.+иде/i }).first())
      await expect(page).toHaveURL(/\/search\?/)
      await expect.poll(() => Object.fromEntries(new URL(page.url()).searchParams)).toMatchObject({
        sort: 'distance', from: 'Kraków', from_lat: '50.06470', from_lng: '19.94500',
      })
      await page.goBack()
      await expect(controls.getByTestId('departure-origin-name')).toHaveText('Kraków')

      await activate(map)
      await expect(page).toHaveURL(/\/map\?/)
      // На телефоне сводка не стоит ярусом под рядом карты (ряд — одна строка):
      // её несёт имя кнопки ◎, а видимая пилюля живёт в поповере радиуса.
      if (mobile) {
        await expect(page.getByTestId('map-mobile-radius-button')).toHaveAccessibleName(/60.*Kraków/)
      } else {
        await expect(page.getByTestId('map-radius-summary')).toContainText(/60.*Kraków/)
      }
    })
  })
}
