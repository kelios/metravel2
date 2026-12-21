import { expect, test } from '@playwright/test'
import { viewportProfile } from './helpers/mobileProfile'
import { preacceptCookies } from './helpers/navigation'

// #4370 — only production serves both the public projection and the excursions widget.
for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test.describe(`guest quest navigation at ${viewport.width}px`, () => {
    test.use({ ...viewportProfile(viewport, viewport.width === 390), locale: 'ru-RU',
      storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' })

    test('retains the document links above excursions until the first step', async ({ page, context }) => {
      await context.route('**/api/**', (route) =>
        ['GET', 'HEAD', 'OPTIONS'].includes(route.request().method()) ? route.continue() : route.abort())
      await preacceptCookies(page)
      await page.addInitScript(() => {
        new PerformanceObserver((list) => {
          for (const raw of list.getEntries()) {
            const shift = raw as PerformanceEntry & { hadRecentInput: boolean; sources?: { node: Node | null }[] }
            if (!shift.hadRecentInput && shift.sources?.some(({ node }) =>
              node instanceof Element && node.closest('[data-testid="quest-intro-links"]'))) {
              performance.mark('quest-intro-links-shift')
            }
          }
        }).observe({ type: 'layout-shift', buffered: true })
      })
      const response = await page.goto('/quests/4/minsk-cipher', { waitUntil: 'domcontentloaded' })
      expect(response?.status()).toBe(200)
      const block = page.getByTestId('quest-intro-links')
      const excursions = page.getByTestId('quest-excursions-section')
      await expect(block).toBeVisible({ timeout: 30_000 })
      await expect(excursions).toBeVisible()
      const published = await page.evaluate((html) => {
        const doc = new DOMParser().parseFromString(html, 'text/html')
        return [...doc.querySelectorAll('[data-quest-section="quest-links"] a, [data-quest-section="nearby-cities"] a')]
          .map((node) => node.getAttribute('href'))
      }, await response!.text())
      expect(published.length).toBeGreaterThan(1)
      await block.scrollIntoViewIfNeeded()
      await page.evaluate(() => document.fonts.ready)
      const anchors = await block.locator('a').evaluateAll((nodes) =>
        nodes.map((node) => ({ href: node.getAttribute('href'), height: node.getBoundingClientRect().height })))
      expect(anchors.map(({ href }) => href)).toEqual(published)
      expect(Math.min(...anchors.map(({ height }) => height))).toBeGreaterThanOrEqual(44)
      const links = await block.boundingBox()
      expect(links!.y + links!.height).toBeLessThanOrEqual((await excursions.boundingBox())!.y)
      expect(await page.evaluate(() => performance.getEntriesByName('quest-intro-links-shift').length)).toBe(0)
      await page.getByTestId('quest-intro-start').click()
      await expect(block).toHaveCount(0)
    })
  })
}
