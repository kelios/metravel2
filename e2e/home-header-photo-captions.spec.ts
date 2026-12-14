import { test, expect } from './fixtures'
import { preacceptCookies } from './helpers/navigation'
import type { Locator } from '@playwright/test'

test.use({ locale: 'ru-RU', reducedMotion: 'reduce', storageState: { cookies: [], origins: [] } })

const LOCALES = [['be', 'BY'], ['uk', 'UK'], ['pl', 'PL'], ['en', 'EN'], ['ru', 'RU']] as const

async function contrastOverWhitePhoto(overlay: Locator) {
  return overlay.evaluate((element) => {
    const bounds = element.getBoundingClientRect()
    const parse = (css: string) => {
      const [r, g, b, alpha = 1] = (css.match(/[\d.]+/g) ?? []).map(Number)
      return { rgb: [r, g, b], alpha }
    }
    const stops = [...getComputedStyle(element).backgroundImage.matchAll(/(rgba?\([^)]+\)) (\d+)%/g)]
      .map(([, css, at]) => ({ ...parse(css), at: Number(at) }))
    if (stops.length < 2) throw new Error('Photo caption gradient is missing')

    const paint = (fill: ReturnType<typeof parse>, below: number[]) =>
      fill.rgb.map((channel, index) => channel * fill.alpha + below[index] * (1 - fill.alpha))
    const luminance = (rgb: number[]) =>
      rgb.reduce((sum, channel, index) => {
        const value = channel / 255
        return sum + [0.2126, 0.7152, 0.0722][index] * (
          value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
        )
      }, 0)
    const selectors = [
      ['title', '[data-home-primary-title]'],
      ['subtitle', '[data-home-primary-subtitle]'],
    ] as const
    return selectors.flatMap(([label, selector]) => {
      const text = element.querySelector(selector)
      const box = text?.getBoundingClientRect()
      if (!text || !box || box.height <= 0) return []

      // The top of the line box is the lightest point of a bottom-to-top gradient.
      const at = Math.min(100, Math.max(0, ((bounds.bottom - box.top) / bounds.height) * 100))
      const index = Math.max(1, stops.findIndex((stop) => stop.at >= at))
      const [start, end] = [stops[index - 1], stops[index]]
      const fraction = (at - start.at) / (end.at - start.at)
      const background = paint({ rgb: start.rgb, alpha: start.alpha + fraction * (end.alpha - start.alpha) }, [255, 255, 255])
      const style = getComputedStyle(text)
      const foreground = paint(parse(style.color), background)
      const size = parseFloat(style.fontSize)
      const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700)
      return [{ label, ratio: (luminance(foreground) + 0.05) / (luminance(background) + 0.05), minimum: large ? 3 : 4.5 }]
    })
  })
}

async function cornerChipContrastOverWhitePhoto(text: Locator) {
  return text.evaluate((element) => {
    const parse = (css: string) => {
      const [r, g, b, alpha = 1] = (css.match(/[\d.]+/g) ?? []).map(Number)
      return { rgb: [r, g, b], alpha }
    }
    const paint = (fill: ReturnType<typeof parse>, below: number[]) =>
      fill.rgb.map((channel, index) => channel * fill.alpha + below[index] * (1 - fill.alpha))
    const luminance = (rgb: number[]) =>
      rgb.reduce((sum, channel, index) => {
        const value = channel / 255
        return sum + [0.2126, 0.7152, 0.0722][index] * (
          value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
        )
      }, 0)
    const background = paint(parse(getComputedStyle(element.parentElement!).backgroundColor), [255, 255, 255])
    const foreground = paint(parse(getComputedStyle(element).color), background)
    return (luminance(foreground) + 0.05) / (luminance(background) + 0.05)
  })
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`home guest entry and photo captions at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await preacceptCookies(page)
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto('/', { waitUntil: 'domcontentloaded' })

    const login = page.getByTestId(viewport.width < 1280 ? 'mobile-header-login' : 'header-login-cta')
    await expect(login).toHaveCount(1)
    await expect(login).toBeVisible()
    const menuAnchor = page.getByTestId('account-menu-anchor')
    if (viewport.width >= 1280) {
      await expect(login).toHaveAttribute('href', '/login')
      const loginBox = (await login.boundingBox())!
      const menuBox = (await menuAnchor.boundingBox())!
      expect(Math.abs(loginBox.x + loginBox.width - menuBox.x)).toBeLessThanOrEqual(1)
      await menuAnchor.click()
      await expect(menuAnchor).toHaveAttribute('aria-expanded', 'true')
      await expect(page.getByRole('dialog').getByRole('button', { name: 'Зарегистрироваться' })).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(menuAnchor).toHaveAttribute('aria-expanded', 'false')
    } else {
      await expect(menuAnchor).toHaveCount(0)
    }
    const switcher = page.getByTestId('header-language-switcher')
    const getSwitcherX = () => switcher.evaluate((node) => node.getBoundingClientRect().x)
    await expect(switcher.getByText('RU', { exact: true })).toBeVisible()
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    const originalX = await getSwitcherX()
    for (const [locale, code] of LOCALES) {
      await switcher.click()
      await page.getByTestId(`header-language-option-${locale}`).click()
      await expect(switcher.getByText(code, { exact: true })).toBeVisible()
      await expect.poll(async () => Math.abs((await getSwitcherX()) - originalX)).toBeLessThanOrEqual(1)
    }

    // The painted caption is the mobile week card or the current book slide.
    // Sibling slides stay mounted at opacity 0, and Playwright still treats
    // those boxes as :visible, so the current marker is the one overlay.
    const overlay = page.locator('[data-home-primary-overlay="current"]')
    await expect(overlay).toHaveCount(1)
    const contrasts = await contrastOverWhitePhoto(overlay)
    expect(contrasts.map(({ label }) => label)).toEqual(['title', 'subtitle'])
    expect(contrasts.filter(({ ratio, minimum }) => ratio < minimum)).toEqual([])
    // «Маршрут недели» — чип в верхнем углу кадра, вне скрима: держит контраст
    // своей подложкой на белом небе, а подпись внизу не дорастает до 4/5 фото.
    const eyebrow = overlay.locator('xpath=..').locator('[data-home-primary-eyebrow]')
    await expect(eyebrow).toHaveCount(1)
    const eyebrowContrast = await cornerChipContrastOverWhitePhoto(eyebrow)
    expect(eyebrowContrast).toBeGreaterThanOrEqual(4.5)
    const media = await overlay.locator('xpath=..').boundingBox()
    const caption = await overlay.boundingBox()
    expect(caption!.height / media!.height).toBeLessThanOrEqual(0.6)
    await test.info().attach('caption-contrast', { body: JSON.stringify({ contrasts, eyebrowContrast }), contentType: 'application/json' })
    await overlay.scrollIntoViewIfNeeded()
    await page.screenshot({ path: test.info().outputPath('home-caption.png') })

    const randomRoute = page.getByTestId('home-no-ideas').getByTestId('home-no-ideas-random')
    const homeScroller = page.locator('[data-home-runtime-layout]')
    await expect.poll(async () => {
      if (await randomRoute.isVisible()) return true
      await homeScroller.evaluate((node) => node.scrollBy(0, node.clientHeight * 0.8))
      return false
    }, { timeout: 30_000 }).toBe(true)
    await randomRoute.scrollIntoViewIfNeeded()
    await expect(randomRoute).toHaveAttribute('href', '/roulette')
    await randomRoute.click()
    await expect(page).toHaveURL(/\/roulette(?:[?#]|$)/)
    expect(errors).toEqual([])
  })
}
