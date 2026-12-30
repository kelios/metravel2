import { test, expect } from './fixtures'
import { mobileProfile } from './helpers/mobileProfile'
import { preacceptCookies, tid } from './helpers/navigation'

type Shift = { startTime: number; value: number; hadRecentInput: boolean }

function maxSessionCls(entries: Shift[]) {
  let total = 0, highest = 0, start = -Infinity, last = -Infinity
  for (const entry of entries.filter(entry => !entry.hadRecentInput)) {
    if (entry.startTime - last >= 1000 || entry.startTime - start >= 5000) {
      total = 0
      start = entry.startTime
    }
    total += entry.value
    highest = Math.max(total, highest)
    last = entry.startTime
  }
  return highest
}

for (const path of ['/travelsby', '/search']) {
  test(`@perf #4373 mobile catalogue ${path} automatically appends four pages`, async ({ browser, baseURL }, testInfo) => {
    test.setTimeout(120_000)
    const context = await browser.newContext({
      ...mobileProfile({ viewport: { width: 390, height: 844 } }),
      baseURL,
      locale: 'ru-RU',
      storageState: { cookies: [], origins: [] },
    })
    try {
      const page = await context.newPage()
      const errors: string[] = []
      const pages: number[] = []
      page.on('pageerror', error => errors.push(error.message))
      page.on('response', response => {
        const url = new URL(response.url())
        if (/\/api\/travels\/?$/.test(url.pathname) && response.request().method() === 'GET' && response.ok()) {
          const number = Number(url.searchParams.get('page') ?? '1')
          if (Number.isFinite(number)) pages.push(number)
        }
      })
      // No synthetic analytics or other server mutations during a guest scroll.
      await context.route('**/api/**', route => {
        if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.continue()
        return route.abort('blockedbyclient')
      })
      await preacceptCookies(page)
      await page.addInitScript(() => {
        const result = { supported: PerformanceObserver.supportedEntryTypes.includes('layout-shift'), entries: [] as Shift[] }
        ;(window as any).__catalogLayoutShifts = result
        if (!result.supported) return
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) {
            const shift = entry as PerformanceEntry & { value: number; hadRecentInput: boolean }
            result.entries.push({ startTime: shift.startTime, value: shift.value, hadRecentInput: shift.hadRecentInput })
          }
        }).observe({ type: 'layout-shift', buffered: true })
      })
      const served = await page.goto(path, { waitUntil: 'domcontentloaded' })
      expect(served?.ok()).toBe(true)
      const scroll = page.locator(tid('right-column-scrollview')).first()
      await expect(scroll).toBeVisible()
      await expect(page.locator(tid('travel-card-link')).first()).toBeVisible({ timeout: 30_000 })
      await expect(page.locator('html')).toHaveClass(/\bapp-hydrated\b/, { timeout: 30_000 })
      await page.waitForFunction(() => document.getElementById('root')?.getAttribute('data-first-screen-ready') === 'true' &&
        !document.querySelector('#ssg-skeleton,[data-testid="travel-catalog-intro-shell"]'), undefined, { timeout: 30_000 })
      await page.evaluate(() => document.fonts.ready.then(() => undefined))
      // First-frame layout is a separate task scope. Record it, then measure
      // trusted wheel traversal starting from a rendered, hydrated result.
      const nextPaint = () => page.evaluate(() => new Promise<void>(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
      await nextPaint()
      const box = await scroll.boundingBox()
      expect(box).not.toBeNull()
      await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2)
      const button = page.locator(tid('catalog-show-more-routes'))

      // Actual wheel gestures with decaying deltas, not programmatic scrollTop jumps.
      const scrollStart = await page.evaluate(() => performance.now())
      const deadline = Date.now() + 85_000
      for (const nextPage of [2, 3, 4, 5]) {
        const before = await scroll.evaluate(node => node.scrollHeight)
        while (!pages.includes(nextPage) && Date.now() < deadline) {
          for (const delta of [600, 410, 280, 170, 90]) {
            await page.mouse.wheel(0, delta)
            await nextPaint()
            if (pages.includes(nextPage)) break
          }
          if (await button.isVisible()) break
        }
        await expect(button).toHaveCount(0)
        expect(pages.filter(number => number === nextPage)).toHaveLength(1)
        await expect.poll(() => scroll.evaluate(node => node.scrollHeight)).toBeGreaterThan(before)
        await expect(page.locator('[data-search-catalog-links]')).toHaveCount(0)
        await nextPaint()
      }
      expect(errors).toEqual([])
      const observation = await page.evaluate(() => (window as any).__catalogLayoutShifts) as { supported: boolean; entries: Shift[] }
      expect(observation.supported).toBe(true)
      expect(observation.entries.every(e => Number.isFinite(e.startTime) && Number.isFinite(e.value))).toBe(true)
      const fullCls = maxSessionCls(observation.entries)
      const cls = maxSessionCls(observation.entries.filter(entry => entry.startTime >= scrollStart))
      await testInfo.attach('catalog-mobile-cls', { body: JSON.stringify({ path, pages, fullCls, cls, scrollStart, entries: observation.entries, errors }), contentType: 'application/json' })
      await page.screenshot({ path: testInfo.outputPath('catalog-after-five-pages.png') })
      expect(cls).toBeLessThanOrEqual(0.1)
    } finally {
      await context.close()
    }
  })
}
