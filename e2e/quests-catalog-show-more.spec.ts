import { expect, test } from './fixtures'
import { viewportProfile } from './helpers/mobileProfile'
import { preacceptCookies } from './helpers/navigation'

/**
 * #4371: каталог `/quests` раскрывается сам только на бюджет — одна порция (24)
 * на телефоне, две на широкой сетке; дальше кнопка «Показать ещё N · осталось M».
 * FAQ и указатель стран под сеткой достижимы без раскрытия всего каталога.
 * Реальные данные набора; порог глубины FAQ записывается в приёмке `testing`.
 */
test.use({ storageState: { cookies: [], origins: [] } })

// Калибруется в приёмке: одна порция карточек на 390 плюс шапка и SEO-вступление.
const FAQ_MAX_TOP_PX = 16_000
const PAGE_SIZE = 24

const scrollToBottom = async (page: import('@playwright/test').Page) => {
  for (let round = 0; round < 6; round += 1) {
    await page.evaluate(() => {
      const scroller = document.querySelector('[data-testid="quests-content"]')
      if (scroller) scroller.scrollTop = scroller.scrollHeight
      window.scrollTo(0, document.documentElement.scrollHeight)
    })
    await page.waitForLoadState('networkidle')
  }
}

for (const profile of [
  { name: 'mobile', viewport: { width: 390, height: 844 }, mobile: true, autoPages: 1 },
  { name: 'desktop', viewport: { width: 1440, height: 900 }, mobile: false, autoPages: 2 },
] as const) {
  test.describe(`quests catalog show more ${profile.name}`, () => {
    test.use(viewportProfile(profile.viewport, profile.mobile))

    test('stops auto reveal at the budget, reveals a page per press and keeps FAQ reachable', async ({ page }) => {
      await preacceptCookies(page)
      await page.goto('/quests', { waitUntil: 'domcontentloaded' })
      const cards = page.locator('[data-testid="quests-grid"] > *')
      await expect(cards.first()).toBeVisible({ timeout: 30_000 })

      await scrollToBottom(page)
      await expect(cards).toHaveCount(PAGE_SIZE * profile.autoPages)
      const showMore = page.getByTestId('quests-show-more')
      await expect(showMore).toBeVisible()
      await expect(showMore).toContainText(`${PAGE_SIZE}`)
      expect((await showMore.boundingBox())!.height).toBeGreaterThanOrEqual(44)

      if (profile.mobile) {
        const faq = page.locator('[data-quests-seo-slot="faq"]')
        await expect(faq).toBeAttached()
        const faqTop = await faq.evaluate((node) => node.getBoundingClientRect().top + window.scrollY
          + (document.querySelector('[data-testid="quests-content"]')?.scrollTop ?? 0))
        expect(faqTop).toBeLessThanOrEqual(FAQ_MAX_TOP_PX)
      }

      await showMore.click()
      await expect(cards).toHaveCount(PAGE_SIZE * (profile.autoPages + 1))
    })
  })
}
