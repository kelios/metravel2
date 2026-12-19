import { expect, test } from '@playwright/test'
import { mobileProfile } from './helpers/mobileProfile'

// #4369: стартовая карточка квеста показывает обложку над заголовком, а кнопка
// «Начать квест» остаётся в первом экране телефона и при показанном баннере
// согласия. Кадр — тот же адрес, что у серверного документа: после гидратации он
// не скачивается второй раз. Живые данные quest4, гость; приёмка — в `testing`.
const QUEST_PATH = '/quests/4/minsk-cipher'

for (const profile of [
  { name: 'mobile', viewport: { width: 390, height: 844 }, dpr: 3, cover: [132, 160] },
  { name: 'desktop', viewport: { width: 1440, height: 900 }, dpr: 1, cover: [220, 280] },
] as const) {
  test.describe(`quest intro cover ${profile.name}`, () => {
    test.use({
      ...(profile.name === 'mobile'
        ? mobileProfile({ viewport: profile.viewport, deviceScaleFactor: profile.dpr })
        : { viewport: profile.viewport, deviceScaleFactor: profile.dpr }),
      storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' })

    test('cover above the start card, start button in the first screen, one h1, one cover download', async ({ page }) => {
      const coverRequests = new Map<string, number>()
      page.on('request', (request) => {
        if (request.resourceType() !== 'image') return
        const url = new URL(request.url())
        if (!/quest-cover|cover/i.test(url.pathname)) return
        coverRequests.set(request.url(), (coverRequests.get(request.url()) ?? 0) + 1)
      })

      await page.goto(QUEST_PATH, { waitUntil: 'domcontentloaded' })
      const start = page.getByTestId('quest-intro-start')
      await expect(start).toBeVisible({ timeout: 30_000 })
      const cover = page.getByTestId('quest-intro-cover')
      await expect(cover).toBeVisible()

      const coverBox = await cover.boundingBox()
      const startBox = await start.boundingBox()
      expect(coverBox && startBox).toBeTruthy()
      expect(coverBox!.height).toBeGreaterThanOrEqual(profile.cover[0])
      expect(coverBox!.height).toBeLessThanOrEqual(profile.cover[1])
      expect(coverBox!.y).toBeLessThan(startBox!.y)

      // Баннер согласия у гостя без cookie показан: кнопка целиком выше него.
      const banner = page.getByTestId('consent-banner')
      const bannerTop = await banner.isVisible() ? (await banner.boundingBox())?.y ?? profile.viewport.height : profile.viewport.height
      expect(startBox!.y + startBox!.height).toBeLessThanOrEqual(Math.min(bannerTop, profile.viewport.height))

      await expect(page.locator('h1')).toHaveCount(1)
      for (const count of coverRequests.values()) expect(count).toBe(1)

      await start.click()
      await expect(page.getByTestId('quest-intro-cover')).toHaveCount(0)
    })
  })
}
