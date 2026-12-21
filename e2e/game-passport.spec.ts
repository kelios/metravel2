import { readFile } from 'node:fs/promises'
import { test, expect } from './fixtures'
import { viewportProfile } from './helpers/mobileProfile'
import { seedNecessaryConsent } from './helpers/storage'

// Опубликованный лист с привязкой к статье. Гостю достаточно данных устройства.
const sheet = '/games/raskraska-nesvizh'

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`Guest passport keeps one dated stamp after reopening a coloring sheet at ${viewport.width}px (#4291)`, async ({ browser, baseURL }, testInfo) => {
    const context = await browser.newContext({ baseURL, acceptDownloads: true, ...viewportProfile(viewport, viewport.width === 390) })
    try {
      await context.addInitScript(seedNecessaryConsent)
      await context.addInitScript(() => localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({
        version: 1, mode: 'explicit', locale: 'ru',
      })))
      const progressRequests: string[] = []
      context.on('request', request => {
        if (new URL(request.url()).pathname.startsWith('/api/games/progress/')) progressRequests.push(request.method())
      })
      const page = await context.newPage()
      const passport = page.getByTestId('game-passport')
      const stamp = passport.getByTestId('game-passport-stamp')
      const complete = page.getByTestId('passport-complete')
      const open = page.getByTestId('passport-open')

      await page.goto('/profile', { waitUntil: 'domcontentloaded' })
      await expect(passport.getByTestId('game-passport-guest')).toBeVisible()
      await expect(passport.getByTestId('game-passport-slot')).toHaveCount(3)
      await expect(passport.getByTestId('game-passport-first')).toBeVisible()
      await expect(stamp).toHaveCount(0)
      await passport.screenshot({ path: testInfo.outputPath('empty.png') })

      await page.goto(sheet, { waitUntil: 'domcontentloaded' })
      await complete.click()
      await open.click()
      await expect(page).toHaveURL(/\/profile\/?(?:[?#].*)?$/)
      await expect(stamp).toHaveCount(1)
      await expect(stamp).toContainText(/Несвиж/i)
      await expect(stamp).toContainText(/\d{2}\.\d{2}\.\d{4}/)
      const original = await stamp.innerText()
      await passport.screenshot({ path: testInfo.outputPath('stamped.png') })

      // Повторный визит сохраняет завершение даже после полной перезагрузки страницы.
      await page.goto(sheet, { waitUntil: 'domcontentloaded' })
      await expect(open).toBeVisible()
      await expect(complete).toHaveCount(0)
      await open.click()
      await expect(stamp).toHaveCount(1)
      await expect(stamp).toHaveText(original, { useInnerText: true })

      const pending = page.waitForEvent('download')
      await passport.getByTestId('game-passport-pdf').click()
      const download = await pending
      expect(download.suggestedFilename()).toMatch(/\.pdf$/i)
      const booklet = await readFile(await download.path())
      expect(booklet.subarray(0, 5).toString()).toBe('%PDF-')
      expect(progressRequests).toEqual([])
    } finally { await context.close() }
  })
}
