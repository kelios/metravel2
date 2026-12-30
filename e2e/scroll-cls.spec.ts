import type { Request } from '@playwright/test'
import { test, expect } from './fixtures'
import { maxSessionCls, type Shift } from './helpers/layoutShift'
import { viewportProfile } from './helpers/mobileProfile'
import { preacceptCookies } from './helpers/navigation'

type ShiftSource = { node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }

/**
 * #5531: на ПК блоки под списком (кнопка, призыв, подвал) стояли в кадре и уезжали
 * вниз с каждой догруженной порцией, а отложенные секции главной рисовали первый кадр
 * раскладкой чужой ширины. CLS был 0,18–0,59 на ПК и 0,99 на телефоне при пороге 0,1.
 *
 * Колесо — щелчками по 100 px: мгновенный прыжок на 700 px обгоняет переработку рядов
 * FlashList и даёт сдвиг, которого у живой мыши нет.
 */
const CASES: Array<{ path: string; width: number; delay?: number }> = [
  { path: '/', width: 390 },
  { path: '/', width: 1024 },
  { path: '/', width: 1440 },
  { path: '/travelsby', width: 1100 },
  { path: '/travelsby', width: 1366 },
  { path: '/places', width: 1280 },
  { path: '/places', width: 1920 },
  // Медленный ответ: читатель уже видит резерв следующей порции, и заметно, переезжает ли он.
  { path: '/places', width: 1280, delay: 1_500 },
  { path: '/travelsby', width: 1366, delay: 1_500 },
  { path: '/quests', width: 1280 },
  { path: '/quests', width: 1920 },
]

for (const { path, width, delay = 0 } of CASES) {
  test(`@perf #5531 ${path} at ${width}px${delay ? ' on a slow network' : ''} keeps CLS green through a wheel scroll`, async ({ browser, baseURL }, testInfo) => {
    test.setTimeout(60_000)
    const context = await browser.newContext({
      baseURL, ...viewportProfile({ width, height: 900 }, width < 768), locale: 'ru-RU', storageState: { cookies: [], origins: [] },
    })
    try {
      const page = await context.newPage()
      await context.route('**/api/**', async route => {
        if (!['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.abort('blockedbyclient')
        if (delay) await new Promise(resolve => setTimeout(resolve, delay))
        await route.continue().catch(() => undefined)
      })
      await preacceptCookies(page)
      await page.addInitScript(() => {
        const entries: Shift[] = []
        ;(window as unknown as { __shifts: Shift[] }).__shifts = entries
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) {
            const { startTime, value, hadRecentInput } = entry as PerformanceEntry & Shift
            const sources = ((entry as unknown as { sources?: ShiftSource[] }).sources ?? []).map(({ node, previousRect, currentRect }) => {
              const element = node instanceof Element ? node : node?.parentElement
              const owner = element?.closest('[data-testid], [data-home-route-slot], [id]')
              return {
                node: `${element?.tagName ?? 'removed'} in ${owner?.getAttribute('data-testid') ?? owner?.getAttribute('data-home-route-slot') ?? owner?.id ?? '-'}: ${(element?.textContent ?? '').slice(0, 60)}`,
                from: [previousRect.y, previousRect.height].map(Math.round), to: [currentRect.y, currentRect.height].map(Math.round),
              }
            })
            entries.push({ startTime, value, hadRecentInput, sources })
          }
        }).observe({ type: 'layout-shift', buffered: true })
      })
      const pendingApi = new Set<Request>()
      page.on('request', request => { if (request.url().includes('/api/')) pendingApi.add(request) })
      page.on('requestfinished', request => { pendingApi.delete(request) })
      page.on('requestfailed', request => { pendingApi.delete(request) })
      const served = await page.goto(path, { waitUntil: 'domcontentloaded' })
      expect(served?.ok()).toBe(true)
      // Без публикации каталога сервер отдаёт урезанную главную, и блок квестов вырастает на клиенте.
      // Это другой документ: контракт главной проверяется там, где публикация есть (прод, сборка на его данных).
      if (path === '/') {
        const local = /^(localhost|127\.0\.0\.1)$/.test(new URL(page.url()).hostname)
        test.skip(served?.headers()['x-metravel-quest-discovery-state'] === 'degraded'
          || local && process.env.EXPO_PUBLIC_QUEST_WEB_RUNTIME_SSR !== 'true', 'нет публикации каталога квестов')
        expect(await served!.text(), 'сервер отдаёт блок квестов').toContain('data-home-quest-promo')
      }
      await expect(page.locator('html')).toHaveClass(/\bapp-hydrated\b/, { timeout: 30_000 })
      await page.mouse.move(width / 2, 500)
      for (let step = 0; step < 12; step++) {
        for (let notch = 0; notch < 7; notch++) {
          await page.mouse.wheel(0, 100)
          await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())))
        }
        // Следующий жест — после ответов и кадра: сдвиг виден, когда порция уже встала.
        // `networkidle` для этого не годится: Playwright запоминает его первое срабатывание.
        await expect.poll(() => pendingApi.size, { timeout: 10_000 }).toBe(0)
        await page.evaluate(() => new Promise<void>(resolve =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
      }
      // Без данных список пуст, страница короткая и сдвигаться нечему: такой прогон не доказательство.
      const travelled = await page.evaluate(() =>
        Math.max(window.scrollY, ...Array.from(document.querySelectorAll('*'), element => element.scrollTop)))
      expect(travelled, 'страница наполнена и пролистана').toBeGreaterThan(3_000)
      const entries = await page.evaluate(() => (window as unknown as { __shifts: Shift[] }).__shifts)
      const cls = maxSessionCls(entries)
      await testInfo.attach('scroll-cls', { body: JSON.stringify({ path, width, cls, entries }), contentType: 'application/json' })
      expect(cls).toBeLessThanOrEqual(0.1)
    } finally {
      await context.close()
    }
  })
}
