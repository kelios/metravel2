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
  test(`@perf #4373 mobile catalogue ${path} settles after two automatic continuations`, async ({ browser, baseURL }, testInfo) => {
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
      expect((await page.goto(path, { waitUntil: 'domcontentloaded' }))?.ok()).toBe(true)
      const scroll = page.locator(tid('right-column-scrollview')).first()
      await expect(scroll).toBeVisible()
      await expect(page.locator(tid('travel-card-link')).first()).toBeVisible({ timeout: 30_000 })
      await expect(page.locator('html')).toHaveClass(/\bapp-hydrated\b/, { timeout: 30_000 })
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
      const buttonInView = async () => await button.isVisible() && await button.evaluate(node => {
        const box = node.getBoundingClientRect()
        return box.top >= 0 && box.bottom <= window.innerHeight
      })
      while (!(await buttonInView()) && Date.now() < deadline) {
        for (const delta of [1400, 1000, 700, 500, 300]) {
          await page.mouse.wheel(0, delta)
          await nextPaint()
        }
        await nextPaint()
      }
      await expect(button).toBeInViewport()
      await expect(button).toBeEnabled()
      await expect.poll(() => pages).toEqual(expect.arrayContaining([2, 3]))
      await nextPaint()
      expect(pages).not.toContain(4)
      expect(errors).toEqual([])
      const observation = await page.evaluate(() => (window as any).__catalogLayoutShifts) as { supported: boolean; entries: Shift[] }
      expect(observation.supported).toBe(true)
      expect(observation.entries.every(e => Number.isFinite(e.startTime) && Number.isFinite(e.value))).toBe(true)
      const fullCls = maxSessionCls(observation.entries)
      const cls = maxSessionCls(observation.entries.filter(entry => entry.startTime >= scrollStart))
      await testInfo.attach('catalog-mobile-cls', { body: JSON.stringify({ path, pages, fullCls, cls, scrollStart, entries: observation.entries, errors }), contentType: 'application/json' })
      await page.screenshot({ path: testInfo.outputPath('catalog-after-three-automatic-pages.png') })
      expect(cls).toBeLessThanOrEqual(0.1)
      if (path === '/search') {
        // Numbered pagination links are still present below manual continuation.
        const links = page.locator('[data-search-catalog-links]')
        await expect(links).toBeAttached()
        const [buttonBox, linksBox] = await Promise.all([button.boundingBox(), links.boundingBox()])
        expect(linksBox!.y).toBeGreaterThan(buttonBox!.y)
      }
      await button.click()
      await expect.poll(() => pages.filter(number => number === 4).length).toBe(1)
      await expect(button).toBeVisible()
      await expect(button).toBeEnabled()
      await nextPaint()
      expect(pages).not.toContain(5)
    } finally {
      await context.close()
    }
  })
}
