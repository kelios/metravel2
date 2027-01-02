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

test.describe('museum passport map at 1440px (#4620)', () => {
  test.use({ ...viewportProfile({ width: 1440, height: 900 }, false), reducedMotion: 'reduce' })

  test('opens a place from a map that is only partly on screen', async ({ page }) => {
    await preacceptCookies(page)
    await page.goto(passportPath, { waitUntil: 'domcontentloaded' })
    await page.getByLabel('Поиск по польскому названию', { exact: true }).fill('Zamek Królewski na Wawelu')
    await page.getByRole('button', { name: 'Показать на карте', exact: true }).click()
    const map = page.getByRole('region', { name: 'Карта музеев паспорта', exact: true })
    const marker = map.getByRole('button', { name: 'Zamek Królewski na Wawelu', exact: true })
    await expect(marker).toBeVisible()

    // The defect needs the map to overflow the screen: focusing it used to scroll the page under the pointer.
    await map.evaluate((element) => {
      let scroller = element.parentElement
      while (scroller && !(scroller.scrollHeight > scroller.clientHeight && getComputedStyle(scroller).overflowY !== 'visible')) scroller = scroller.parentElement
      if (scroller) scroller.scrollTop += element.getBoundingClientRect().bottom - window.innerHeight - 80
    })
    const box = await marker.boundingBox()
    const mapBox = await map.boundingBox()
    if (!box || !mapBox) throw new Error('Expected a visible marker')
    expect(mapBox.y + mapBox.height).toBeGreaterThan(900)
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { delay: 50 })

    await expect(map.getByRole('link', { name: 'Официальный сайт', exact: true })).toBeVisible()
    await expect(map.getByRole('link', { name: /PDF/ })).toHaveAttribute('href', `${fileRoot}/read.pdf#page=3`)
  })
})
