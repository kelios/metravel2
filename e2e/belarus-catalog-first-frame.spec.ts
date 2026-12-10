import type { Page, Route } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { mobileProfile } from './helpers/mobileProfile'
import { preacceptCookies } from './helpers/navigation'

test.use({ storageState: { cookies: [], origins: [] } })

type LandingMetrics = {
  shifts: number[]
  lastShift: number
}

declare global {
  interface Window {
    catalogLandingMetrics?: LandingMetrics
  }
}

const viewports = [
  { width: 390, height: 844 },
  { width: 1024, height: 800 },
  { width: 1280, height: 800 },
]

for (const viewport of viewports) {
  test.describe(`Belarus catalog at ${viewport.width}px`, () => {
    test.use(viewport.width === 390 ? mobileProfile({ viewport }) : { viewport })

    test('keeps its heading in place from the first frame', async ({ page }) => {
      await page.route('**/api/**', route =>
        ['GET', 'HEAD', 'OPTIONS'].includes(route.request().method()) ? route.continue() : route.abort(),
      )
      let resumeScripts = () => {}
      const scriptsReady = new Promise<void>(resolve => { resumeScripts = resolve })
      let heldScripts = 0
      await page.route(/\/_expo\/static\/js\//, async route => {
        heldScripts += 1
        await scriptsReady
        await route.continue()
      })

      const pageErrors: string[] = []
      page.on('pageerror', error => pageErrors.push(error.message))
      await page.addInitScript(() => {
        if (!PerformanceObserver.supportedEntryTypes.includes('layout-shift')) return

        const metrics: LandingMetrics = { shifts: [], lastShift: 0 }
        window.catalogLandingMetrics = metrics
        const observer = new PerformanceObserver(list => {
          for (const raw of list.getEntries()) {
            const entry = raw as PerformanceEntry & { value: number; hadRecentInput: boolean }
            if (entry.hadRecentInput) continue
            metrics.shifts.push(entry.value)
            metrics.lastShift = entry.startTime
          }
        })
        observer.observe({ type: 'layout-shift', buffered: true })
      })

      const intro = page.getByTestId('belarus-travel-seo-hub')
      const heading = intro.getByRole('heading', { level: 1 })
      const readLinks = () => intro.getByRole('link').evaluateAll(links => links.map(link => link.getAttribute('href')))
      const initial = await (async () => {
        try {
          await page.goto('/travelsby', { waitUntil: 'commit' })
          await expect.poll(() => heldScripts, { message: 'application scripts are held before hydration' }).toBeGreaterThan(0)
          await expect(page.getByTestId('travel-catalog-intro-shell')).toBeVisible()
          await expect(heading).toBeVisible()
          return { box: await heading.boundingBox(), links: await readLinks() }
        } finally {
          resumeScripts()
        }
      })()
      expect(initial.links.length).toBeGreaterThan(0)

      await expect(page.getByTestId('travels-list')).toBeVisible()
      await expect(page.getByTestId('travel-catalog-intro-shell')).toHaveCount(0)
      await expect(heading).toBeVisible()
      expect(await readLinks()).toEqual(initial.links)
      const hydratedBox = await heading.boundingBox()
      if (!initial.box || !hydratedBox) throw new Error('Expected the heading in both frames')
      expect(Math.abs(initial.box.x - hydratedBox.x), 'heading horizontal offset').toBeLessThanOrEqual(2)
      expect(Math.abs(initial.box.y - hydratedBox.y), 'heading vertical offset').toBeLessThanOrEqual(8)
      if (viewport.width >= 1024) {
        await expect(page.getByTestId('filter-scrollview').getByRole('checkbox').first()).toBeVisible()
      } else {
        await expect(page.getByTestId('filters-button')).toBeVisible()
      }

      const readyAt = await page.evaluate(async () => {
        await document.fonts.ready
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
        return performance.now()
      })
      await page.waitForFunction(readyTime => {
        const metrics = window.catalogLandingMetrics
        return metrics && performance.now() - Math.max(metrics.lastShift, readyTime) >= 1000
      }, readyAt)
      const shifts = await page.evaluate(() => {
        if (!window.catalogLandingMetrics) throw new Error('Layout shift observer is unavailable')
        return window.catalogLandingMetrics.shifts
      })
      expect(shifts.reduce((score, shift) => score + shift, 0), 'cumulative first-visit shifts').toBeLessThanOrEqual(0.1)
      expect(pageErrors).toEqual([])
    })
  })
}

async function fulfillJson(route: Route, body: unknown) {
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
}

async function installDelayedFacets(page: Page) {
  let releaseFacets = () => {}
  const facetsReady = new Promise<void>(resolve => { releaseFacets = resolve })
  const dictionaries = {
    categories: [{ id: 1, name: 'Food' }, { id: 2, name: 'Природа' }],
    categoryTravelAddress: [{ id: 10, name: 'Музей' }],
    companions: [{ id: 20, name: 'С друзьями' }],
    complexity: [{ id: 30, name: 'Легко' }],
    month: [{ id: 7, name: 'Июль' }],
    over_nights_stay: [{ id: 40, name: 'Отель' }],
    transports: [{ id: 50, name: 'Поезд' }],
    sortings: [{ id: 'newest', name: 'Сначала новые', sortBy: 'created_at', sortOrder: 'desc' }],
  }
  await page.route('**/getFiltersTravel/**', route => fulfillJson(route, dictionaries))
  await page.route('**/countriesforsearch/**', route => fulfillJson(route, [{ country_id: 112, title_ru: 'Беларусь' }]))
  const facetPayload = {
    total: 4,
    facets: {
      categories: [{ id: 1, name: 'Food', count: 0 }, { id: 2, name: 'Природа', count: 4 }],
      categoryTravelAddress: [{ id: 10, name: 'Музей', count: 2 }],
      companions: [{ id: 20, name: 'С друзьями', count: 2 }],
      complexity: [{ id: 30, name: 'Легко', count: 2 }],
      month: [{ id: 7, name: 'Июль', count: 2 }],
      over_nights_stay: [{ id: 40, name: 'Отель', count: 2 }],
      transports: [{ id: 50, name: 'Поезд', count: 2 }],
    },
  }
  await page.route('**/api/travels/**', async route => {
    const url = new URL(route.request().url())
    const path = url.pathname.replace(/\/$/, '')
    if (path.endsWith('/travels')) {
      await fulfillJson(route, { data: [], total: 0 })
      return
    }
    await route.fallback()
  })
  // Last route wins. Names stay on the rows so a zero count is a zero count.
  await page.route('**/travels/facets**', async route => {
    await facetsReady
    await fulfillJson(route, facetPayload)
  })
  return releaseFacets
}

for (const width of [1024, 1280]) {
  test.describe(`Belarus catalog facet counts at ${width}px`, () => {
    test.use({ viewport: { width, height: 800 }, storageState: { cookies: [], origins: [] } })

    test('does not show an empty category before counts arrive', async ({ page }) => {
      await preacceptCookies(page)
      const releaseFacets = await installDelayedFacets(page)
      const sidebarShifts: number[] = []
      await page.addInitScript(() => {
        const target = window as Window & { __facetSidebarShifts?: number[] }
        target.__facetSidebarShifts = []
        if (!PerformanceObserver.supportedEntryTypes.includes('layout-shift')) return
        new PerformanceObserver(list => {
          for (const raw of list.getEntries()) {
            const entry = raw as PerformanceEntry & {
              value: number
              hadRecentInput: boolean
              sources?: { node?: Element }[]
            }
            if (entry.hadRecentInput) continue
            if (entry.sources?.some(source => source.node?.closest?.('[data-testid="filter-scrollview"]'))) {
              target.__facetSidebarShifts?.push(entry.value)
            }
          }
        }).observe({ type: 'layout-shift', buffered: true })
      })

      try {
        await page.goto('/travelsby', { waitUntil: 'domcontentloaded' })
        const sidebar = page.getByTestId('filter-scrollview')
        const heading = page.getByTestId('belarus-travel-seo-hub').getByRole('heading', { level: 1 })
        await expect(heading).toBeVisible()
        await expect(page.getByTestId('filter-options-loading-categories')).toBeVisible()
        await expect(sidebar.getByRole('checkbox', { name: 'Food', exact: true })).toHaveCount(0)
        await page.evaluate(async () => {
          await document.fonts.ready
        })
        const header = sidebar.getByRole('button', { name: 'Свернуть Категории' })
        const before = await header.boundingBox()
        const headingBefore = await heading.boundingBox()
        if (!before || !headingBefore) throw new Error('Expected the category header and the guide heading')
        await page.evaluate(() => {
          const target = window as Window & { __facetSidebarShifts?: number[] }
          target.__facetSidebarShifts = []
        })

        releaseFacets()
        const nature = sidebar.getByRole('checkbox', { name: 'Природа', exact: true })
        await expect(nature).toBeVisible()
        await expect(sidebar.getByRole('checkbox', { name: 'Food', exact: true })).toHaveCount(0)
        await page.evaluate(async () => {
          await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
        })
        const after = await header.boundingBox()
        const headingAfter = await heading.boundingBox()
        const natureBox = await nature.boundingBox()
        if (!after || !headingAfter || !natureBox) throw new Error('Expected the settled filter geometry')
        expect(Math.abs(before.y - after.y), 'category header vertical offset').toBeLessThanOrEqual(2)
        expect(Math.abs(headingBefore.y - headingAfter.y), 'guide heading vertical offset').toBeLessThanOrEqual(2)
        expect(natureBox.y, 'first category stays below its header').toBeGreaterThan(after.y)
        sidebarShifts.push(...await page.evaluate(() => (window as Window & { __facetSidebarShifts?: number[] }).__facetSidebarShifts ?? []))
        expect(sidebarShifts, 'facet response does not move the filter column').toEqual([])
      } finally {
        releaseFacets()
      }
    })
  })
}
