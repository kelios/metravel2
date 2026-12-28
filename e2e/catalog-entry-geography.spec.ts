import { expect, test } from './fixtures'
import { gotoWithRetry, preacceptCookies } from './helpers/navigation'

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`Polish routes, places and map are connected at ${viewport.width}px (#3897)`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await preacceptCookies(page)
    await page.addInitScript(() => {
      localStorage.setItem('metravel_map_onboarding_completed', 'true')
    })
    await gotoWithRetry(page, '/travelsby')

    // На /travelsby ссылки на соседние каталоги лежат в панели «Идеи и города».
    await page.getByTestId('belarus-hub-topics-toggle').click()
    const catalogs = page.getByTestId('catalog-entry-links')
    const poland = catalogs.getByTestId('catalog-entry-poland')
    await expect(poland).toHaveAttribute('href', '/search?countries=25')
    await poland.click()
    await expect(page).toHaveURL(/\/search\?.*\bcountries=25\b/)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page).toHaveURL(/\/search\?.*\bcountries=25\b/)

    await catalogs.getByTestId('catalog-entry-places').click()
    await expect(page).toHaveURL(/\/places(?:[?#]|$)/)
    // #1334: до измерения ширины /places отдаёт обе шапки (topBar и компактную),
    // лишнюю прячет критический CSS — в DOM на кадр два селектора страны.
    await expect(page.getByTestId('places-country-select').filter({ visible: true })).toBeVisible()
    await catalogs.getByTestId('catalog-entry-map').click()
    await expect(page).toHaveURL(/\/map(?:[?#]|$)/)
    if (viewport.width < 768) {
      await page.getByTestId('map-mobile-filters-button').click()
    }
    await expect(catalogs.getByTestId('catalog-entry-poland')).toHaveAttribute('href', '/search?countries=25')

    await page.goBack()
    await expect(page).toHaveURL(/\/places(?:[?#]|$)/)
  })
}
