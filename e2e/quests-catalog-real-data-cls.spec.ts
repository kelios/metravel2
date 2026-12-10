import { expect, test } from './fixtures'
import { viewportProfile } from './helpers/mobileProfile'
import { preacceptCookies } from './helpers/navigation'

/**
 * #3870: каталог квестов на реальных данных, а не на моках.
 *
 * `first-frame-before-hydration.spec.ts` подаёт каталог фикстурой: её счётчик
 * короче настоящего, и сдвиг шапки на проде (CLS 0,057–0,062 на 1280) там не
 * виден. Здесь ответы API идут через прокси e2e-сервера в настоящий бэкенд
 * набора (локальная копия прод-базы, `E2E_API_URL`); пишущие запросы
 * обрываются. Замер — от первого кадра до карточек каталога и числа игроков,
 * которое приходит отдельным запросом последним.
 */
test.use({ storageState: { cookies: [], origins: [] } })

const LOCALES = ['ru', 'be', 'uk'] as const
// Порог страницы города строже: до #3870 её сдвиг был 0,0096 — на самой границе 0,01.
const ROUTES = [
  { path: '/quests', clsMax: 0.01 },
  { path: '/quests/minsk', clsMax: 0.005 },
] as const
const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]

type Shift = { value: number; time: number; sources: { node: string | null; from: number[]; to: number[] }[] }

declare global {
  interface Window {
    __questsCatalogCls?: { total: number; shifts: Shift[] }
  }
}

for (const viewport of VIEWPORTS) {
  const mobile = viewport.width < 768
  test.describe(`каталог квестов на реальных данных, ${viewport.width}px (#3870)`, () => {
    test.use(viewportProfile(viewport, mobile))

    for (const { path: route, clsMax } of ROUTES) {
      for (const locale of mobile ? (['ru'] as const) : LOCALES) {
        test(`${route} ${locale}: CLS до загруженного каталога ≤ ${clsMax}`, async ({ page }) => {
          await page.route('**/api/**', (request) =>
            ['GET', 'HEAD', 'OPTIONS'].includes(request.request().method()) ? request.continue() : request.abort(),
          )
          await preacceptCookies(page)
          await page.addInitScript((lang) => {
            window.localStorage.setItem(
              '@metravel/locale-preference:v1',
              JSON.stringify({ version: 1, mode: 'explicit', locale: lang }),
            )
            const state = { total: 0, shifts: [] as Shift[] }
            window.__questsCatalogCls = state
            new PerformanceObserver((list) => {
              for (const raw of list.getEntries()) {
                const entry = raw as PerformanceEntry & { value: number; hadRecentInput: boolean; sources?: any[] }
                if (entry.hadRecentInput) continue
                state.total += entry.value
                state.shifts.push({
                  value: entry.value,
                  time: Math.round(entry.startTime),
                  sources: (entry.sources ?? []).map((source) => {
                    const node = source.node instanceof Element ? source.node : null
                    return {
                      node: node?.closest('[data-testid]')?.getAttribute('data-testid') ?? node?.nodeName ?? null,
                      from: [source.previousRect.y, source.previousRect.height].map(Math.round),
                      to: [source.currentRect.y, source.currentRect.height].map(Math.round),
                    }
                  }),
                })
              }
            }).observe({ type: 'layout-shift', buffered: true })
          }, locale)

          // Число игроков полного каталога — последний поздний текст шапки.
          const playersStats = route === '/quests'
            ? page.waitForResponse((response) => new URL(response.url()).pathname === '/api/quests/stats/', { timeout: 60_000 }).catch(() => null)
            : Promise.resolve(null)

          await page.goto(route, { waitUntil: 'domcontentloaded' })
          await page.waitForFunction(() => document.documentElement.classList.contains('app-hydrated'), null, { timeout: 60_000 })
          await page.waitForFunction((lang) => document.documentElement.lang === lang, locale, { timeout: 30_000 })
          await expect(page.getByTestId('quests-grid')).toBeVisible({ timeout: 60_000 })
          await playersStats
          // Два кадра после последнего ответа: шапка дорисовала текст.
          await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))

          const cls = await page.evaluate(() => window.__questsCatalogCls ?? { total: Number.NaN, shifts: [] })
          expect(cls.total, `layout-shift: ${JSON.stringify(cls.shifts)}`).toBeLessThanOrEqual(clsMax)
        })
      }
    }
  })
}
