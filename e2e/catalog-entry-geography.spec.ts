import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { gotoWithRetry, preacceptCookies } from './helpers/navigation'

type Travel = { countryName?: string; country_name?: string }

function countryResults(page: Page, id: number) {
  return page.waitForResponse(response => {
    const url = new URL(response.url())
    if (!url.pathname.endsWith('/api/travels/') || response.request().method() !== 'GET') return false
    const where = JSON.parse(url.searchParams.get('where') ?? '{}') as { countries?: number[] }
    return where.countries?.length === 1 && where.countries[0] === id
  }).then(async response => {
    expect(response.ok()).toBe(true)
    const result = await response.json() as {
      strict_count: number; stage: string; results?: Travel[]; data?: Travel[]; items?: Travel[]
    }
    expect(result.stage).toBe('strict')
    expect(result.strict_count).toBeGreaterThan(0)
    const first = (result.results ?? result.data ?? result.items)?.[0]
    expect(first?.countryName ?? first?.country_name).toContain('Польша')
    return result.strict_count
  })
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`Polish routes, places and map are connected at ${viewport.width}px (#3897)`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await preacceptCookies(page)
    await page.addInitScript(() => {
      localStorage.setItem('metravel_map_onboarding_completed', 'true')
    })
    const dictionary = page.waitForResponse(response => new URL(response.url()).pathname.endsWith('/api/countriesforsearch/'))
    await gotoWithRetry(page, '/search')
    const rows = await (await dictionary).json() as { country_id: number; country_code?: string }[]
    const matches = rows.filter(row => row.country_code?.trim().toUpperCase() === 'PL')
    expect(matches).toHaveLength(1)
    const id = matches[0].country_id
    const href = `/search?countries=${id}`
    const selected = (url: URL) => url.pathname === '/search' && url.searchParams.get('countries') === String(id)
    const catalogs = page.getByTestId('catalog-entry-links').filter({ visible: true })
    const poland = catalogs.getByTestId('catalog-entry-poland')
    await expect(poland).toHaveAttribute('href', href)

    if (viewport.width < 768) await page.getByTestId('filters-button').click()
    const filters = page.getByTestId('filter-scrollview')
    await filters.getByRole('button', { name: 'Развернуть Страны' }).click()
    const [manualTotal] = await Promise.all([
      countryResults(page, id),
      filters.getByRole('checkbox', { name: 'Польша', exact: true }).click(),
    ])
    if (viewport.width < 768) await page.getByTestId('filters-apply-button').click()
    await expect(page).toHaveURL(selected)
    await expect(page.getByTestId('active-condition-chip-countries')).toContainText('Польша')

    await gotoWithRetry(page, '/travelsby')
    await expect(poland).toHaveAttribute('href', href)
    const [viaLink] = await Promise.all([countryResults(page, id), poland.click()])
    await expect(page).toHaveURL(selected)
    expect(viaLink).toBe(manualTotal)
    await expect(page.getByTestId('active-condition-chip-countries')).toContainText('Польша')
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page).toHaveURL(selected)
    await expect(page.getByTestId('active-condition-chip-countries')).toContainText('Польша')

    await catalogs.getByTestId('catalog-entry-places').click()
    await expect(page).toHaveURL(/\/places(?:[?#]|$)/)
    await expect(poland).toHaveAttribute('href', href)
    await expect(page.getByTestId('places-country-select').filter({ visible: true })).toBeVisible()
    await catalogs.getByTestId('catalog-entry-map').click()
    await expect(page).toHaveURL(/\/map(?:[?#]|$)/)
    if (viewport.width < 768) {
      await page.getByTestId('map-mobile-filters-button').click()
    }
    await expect(poland).toHaveAttribute('href', href)
    await page.goBack()
    await expect(page).toHaveURL(/\/places(?:[?#]|$)/)
  })
}

test('a different country at the old ID must not expose a Polish link (#3897)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await preacceptCookies(page)
  await page.route('**/travels/facets/**', route => route.fulfill({
    json: { total: 1, facets: { countries: [{ id: 25, name: 'Беларусь', count: 1 }] } },
  }))
  await page.route('**/countriesforsearch/**', route => route.fulfill({
    json: [{ country_id: 25, title_ru: 'Беларусь', country_code: 'BY' }],
  }))
  await gotoWithRetry(page, '/search')
  const filters = page.getByTestId('filter-scrollview')
  await filters.getByRole('button', { name: 'Развернуть Страны' }).click()
  await expect(filters.getByRole('checkbox', { name: 'Беларусь', exact: true })).toBeVisible()
  await expect(page.getByTestId('catalog-entry-poland')).toHaveCount(0)
  await expect(page.getByTestId('catalog-entry-places')).toHaveAttribute('href', '/places')
})
