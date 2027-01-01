import { test, expect } from './fixtures'
import { viewportProfile } from './helpers/mobileProfile'
import { preacceptCookies } from './helpers/navigation'

const passportPath = '/books/krakow-museum-passport'
const fileRoot = 'https://metravel.by/travel-books/krakow-museum-passport/2026-12-30-sticker-envelope-v1'

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test.describe(`museum passport files at ${viewport.width}px (#3904)`, () => {
    test.use({ ...viewportProfile(viewport, viewport.width === 390), reducedMotion: 'reduce' })

    test('opens the A4 choice directly and separates the four print files', async ({ page }) => {
      await preacceptCookies(page)
      await page.goto(passportPath, { waitUntil: 'domcontentloaded' })
      const read = page.getByRole('link', { name: 'Читать · A4', exact: true })
      const print = page.getByRole('link', { name: 'Печатать', exact: true })
      await expect(read).toHaveAttribute('href', `${fileRoot}/read.pdf`)
      expect((await read.boundingBox())?.height).toBeGreaterThanOrEqual(44)
      expect((await print.boundingBox())?.height).toBeGreaterThanOrEqual(44)

      await print.focus()
      await page.keyboard.press('Enter')
      const printing = page.getByRole('region', { name: 'Печатать' })
      await expect(printing).toBeFocused()
      const [caveat, choices] = await Promise.all([
        printing.getByText(/приёмка типографией ещё не подтверждены/).boundingBox(),
        printing.getByRole('list').boundingBox(),
      ])
      if (!caveat || !choices) throw new Error('Expected the print disclosure and choices')
      expect(caveat.y + caveat.height).toBeLessThanOrEqual(choices.y)
      const printFiles = printing.locator('a[download]')
      await expect(printFiles).toHaveCount(4)
      for (const [index, filename] of ['booklet-a3.pdf', 'cover-a3.pdf', 'stickers-a4.pdf', 'envelope-a4.pdf'].entries()) {
        await expect(printFiles.nth(index)).toHaveAttribute('href', `${fileRoot}/${filename}`)
      }
      const reading = page.getByRole('region', { name: 'Для чтения' })
      await expect(reading.locator('a[download]')).toHaveAttribute('href', `${fileRoot}/read.pdf`)
      const disclosure = page.locator('details').filter({ hasText: /Все места/ })
      await disclosure.locator('summary').focus()
      await page.keyboard.press('Enter')
      await expect(disclosure).toHaveAttribute('open', '')
    })
  })
}
