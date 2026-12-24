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
      const served = await page.goto(path, { waitUntil: 'domcontentloaded' })
      expect(served?.ok()).toBe(true)
      // Указатель статей рисует только серверный рендер (`search.web.tsx`); у статического
      // экспорта его нет ни в HTML, ни после гидратации. Наличие на проде держит `test:seo:prod`.
      const servedCatalogLinks = /<nav\b[^>]*\bdata-search-catalog-links=/.test(await served!.text())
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
      const buttonInView = async () => await button.isVisible() && await button.evaluate(node => {
        const box = node.getBoundingClientRect()
        const clip = document.querySelector('[data-testid="right-column-scrollview"]')?.getBoundingClientRect()
        return Boolean(clip && box.top >= Math.max(0, clip.top) && box.bottom <= Math.min(window.innerHeight, clip.bottom))
      })
      while (!(await buttonInView()) && Date.now() < deadline) {
        // Search has a long numbered-link footer below the button. A real
        // inertial gesture may pass the button, so scroll back towards its
        // actual geometry rather than jumping scrollTop or waiting at the end.
        if (await button.isVisible()) {
          const [buttonBox, scrollBox] = await Promise.all([button.boundingBox(), scroll.boundingBox()])
          if (buttonBox && scrollBox) {
            const delta = buttonBox.y + buttonBox.height / 2 - (scrollBox.y + scrollBox.height / 2)
            if (Math.abs(delta) > 10) {
              await page.mouse.wheel(0, Math.sign(delta) * Math.min(Math.abs(delta), 600))
              await nextPaint()
              continue
            }
          }
        }
        // Decaying real wheel gesture, not a programmatic jump. Consecutive
        // paint boundaries let the recycler publish its visible frame.
        for (const delta of [600, 410, 280, 170, 90]) {
          await page.mouse.wheel(0, delta)
          await nextPaint()
          if (await buttonInView()) break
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
        // Served numbered links survive hydration and stay below manual continuation.
        const links = page.locator('[data-search-catalog-links]')
        await expect(links).toHaveCount(servedCatalogLinks ? 1 : 0)
        if (servedCatalogLinks) {
          const [buttonBox, linksBox] = await Promise.all([button.boundingBox(), links.boundingBox()])
          expect(linksBox!.y).toBeGreaterThan(buttonBox!.y)
        }
      }
      const beforeManualHeight = await scroll.evaluate(node => node.scrollHeight)
      await button.click()
      await expect.poll(() => pages.filter(number => number === 4).length).toBe(1)
      // Response alone is not enough: ensure the fourth page was rendered into
      // the actual scroll owner before checking the next manual end state.
      await expect.poll(() => scroll.evaluate(node => node.scrollHeight)).toBeGreaterThan(beforeManualHeight)
      await expect(button).toBeVisible()
      await expect(button).toBeEnabled()
      await nextPaint()
      expect(pages).not.toContain(5)
    } finally {
      await context.close()
    }
  })
}
