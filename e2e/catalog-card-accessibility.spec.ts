import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { gotoWithRetry, preacceptCookies } from './helpers/navigation'
import { mobileProfile } from './helpers/mobileProfile'

const places = [
  { id: 501, title: 'Pałac na Wyspie', score: 4.8, count: 28, provider: 'Google' },
  { id: 502, title: 'Teatr na Wyspie', score: 4.3, count: 13, provider: 'TripAdvisor' },
]

async function preparePolishGuest(page: Page) {
  await preacceptCookies(page)
  await page.addInitScript(() => {
    localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({ version: 1, mode: 'explicit', locale: 'pl' }))
  })
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test.describe(`@smoke accessible catalog cards (${viewport.width}px)`, () => {
    test.use({
      ...(viewport.width === 390 ? mobileProfile({ viewport }) : { viewport }),
      storageState: { cookies: [], origins: [] },
    })

    test('names each place action and announces each guest rating only once (#3807/#3808)', async ({ page }) => {
      await preparePolishGuest(page)
      await page.route('**/places/catalog/**', route => {
        if (new URL(route.request().url()).pathname.endsWith('/category-groups/')) {
          return route.fulfill({ json: { groups: [] } })
        }
        return route.fulfill({ json: {
          count: places.length,
          results: places.map(({ id, title, score, count, provider }) => ({
            id, title, address: title,
            lat: 52.22, lng: 21.03,
            country: { code: 'PL', name: 'Polska' },
            travel: { url: `/travels/catalog-place-qa-${id}` },
            primary_source: { point_id: id, travel_id: id, article_url: `/travels/catalog-place-qa-${id}` },
            rating: { value: score, count, sources: [{ provider, value: score, count }] },
          })),
          facets: { countries: [], categories: [] },
        } })
      })
      const commentsReadIds: number[] = []
      await page.route('**/places/*/comments/**', async route => {
        const match = new URL(route.request().url()).pathname.match(/\/places\/(\d+)\/comments\/$/)
        if (!match || route.request().method() !== 'GET') return route.abort()
        commentsReadIds.push(Number(match[1]))
        await route.fulfill({ json: { results: [], next: null } })
      })
      await gotoWithRetry(page, '/places?category=&sort=rating&q=%C5%81azienki&country=pl')

      for (const { id, title, score, count, provider } of places) {
        const card = page.getByTestId(`places-card-${id}`)
        const commentsName = `Komentarze · ${title}`
        const scoreLabel = String(score).replace('.', ',')
        const ratingName = `Ocena ${scoreLabel} z 5, źródło ${provider}, ${count} ocen`
        const comments = card.getByRole('button', { name: commentsName, exact: true })
        const navigation = card.getByRole('button', { name: `Nawigacja i akcje: ${title}`, exact: true })
        await expect(comments.getByText('Komentarze', { exact: true })).toBeVisible()
        const article = card.getByRole('link', { name: `Otwórz artykuł: ${title}`, exact: true })
        await expect(article).toBeVisible()
        await expect(article).toHaveAttribute('href', `/travels/catalog-place-qa-${id}`)
        await expect(card.getByRole('img', { name: ratingName, exact: true })).toBeVisible()
        const visibleDuplicate = card.getByTestId(`places-rating-${id}`)
        await expect(visibleDuplicate).toBeVisible()
        await expect(visibleDuplicate).toHaveAttribute('aria-hidden', 'true')
        const snapshot = await card.ariaSnapshot()
        expect(snapshot.split(scoreLabel)).toHaveLength(2)
        expect(snapshot.split(provider)).toHaveLength(2)
        expect(snapshot).toContain(`${count} ocen`)
        expect(snapshot).not.toContain(`(${count})`)

        await navigation.click()
        const sheet = page.getByTestId('bottom-sheet-panel')
        await expect(sheet.getByRole('button', { name: `Otwórz punkt w Mapach Google: ${title}`, exact: true })).toBeVisible()
        await sheet.getByRole('button', { name: 'Zamknij', exact: true }).click()
        await expect(sheet).not.toBeVisible()

        await comments.click()
        await expect(sheet.getByRole('heading', { name: commentsName, exact: true })).toBeVisible()
        await expect.poll(() => commentsReadIds.at(-1)).toBe(id)
        await sheet.getByRole('button', { name: 'Zamknij', exact: true }).click()
        await expect(sheet).not.toBeVisible()
      }
      expect(new Set(commentsReadIds)).toEqual(new Set(places.map(place => place.id)))
    })

    test('distinguishes neighboring travel favorite and plan actions (#3791)', async ({ page }) => {
      await preparePolishGuest(page)
      const titles = ['Szlak nad Wisłą', 'Spacer przez Łazienki']
      await page.route('**/travels/**', route => {
        const path = new URL(route.request().url()).pathname
        if (path !== '/travels/' && !path.endsWith('/api/travels/')) return route.fallback()
        return route.fulfill({ json: {
          data: titles.map((name, index) => ({
            id: 770 + index, name, slug: `catalog-action-${index}`, url: `/travels/catalog-action-${index}`,
            countryName: 'Polska', travel_image_thumb_url: '/assets/images/open-book-bg.webp',
            publish: true, moderation: true,
          })),
          total: titles.length,
        } })
      })
      await gotoWithRetry(page, '/search')
      await expect(page.getByTestId('travel-card-link')).toHaveCount(titles.length)
      for (const title of titles) {
        const favorite = page.getByRole('button', { name: `Dodaj do „Chcę pojechać”: ${title}`, exact: true })
        const plan = page.getByRole('button', { name: `Dodaj do planu: ${title}`, exact: true })
        await expect(favorite).toBeVisible()
        await expect(favorite).toHaveAttribute('title', 'Dodaj do „Chcę pojechać”')
        await expect(plan).toBeVisible()
        await expect(plan).not.toHaveAttribute('title', /Szlak nad Wisłą|Spacer przez Łazienki/)
        await expect(favorite).toHaveAttribute('aria-pressed', 'false')
        await expect(plan).toHaveAttribute('aria-pressed', 'false')
      }
    })
  })
}
