import { expect, test } from '@playwright/test'
import { mobileProfile } from './helpers/mobileProfile'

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
