import { test as base, expect, type Locator } from '@playwright/test'
import { clipping } from './helpers/homeElementClipping'
import { mobileProfile } from './helpers/mobileProfile'

const { DEFAULT_LIVE_ORIGIN, SHA_PATTERN, fetchLiveSha } = require('../scripts/lib/live-build-source') as {
  DEFAULT_LIVE_ORIGIN: string
  SHA_PATTERN: RegExp
  fetchLiveSha(origin: string): { sha: string; reason?: string }
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

function readPublishedHomeSha() {
  const live = fetchLiveSha(DEFAULT_LIVE_ORIGIN)
  expect(live.sha, live.reason ?? 'The published source marker is invalid').toMatch(SHA_PATTERN)
  return live.sha
}

const test = base.extend<{ publishedHome: void }>({
  publishedHome: [async ({ baseURL }, use) => {
    expect(baseURL && new URL(baseURL).origin).toBe(DEFAULT_LIVE_ORIGIN)
    const expected = process.env.HOME_DISCOVERY_EXPECTED_SOURCE_SHA
    if (expected !== undefined) expect(expected, 'The expected home source must be a full SHA').toMatch(SHA_PATTERN)
    const initial = readPublishedHomeSha()
    if (expected !== undefined) expect(initial, 'The reviewed source is not published').toBe(expected)
    await use()
    expect(readPublishedHomeSha(), 'The published source changed during the test').toBe(initial)
  }, { auto: true }],
})

// The route cards and city quests use the home loader in the deployed SSR document.
test.use({ locale: 'ru-RU', storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' })

test.beforeEach(async ({ context, page }) => {
  await context.route('**/*', (route) => (
    SAFE_METHODS.has(route.request().method()) ? route.continue() : route.abort('blockedbyclient')
  ))
  expect((await page.goto('/', { waitUntil: 'domcontentloaded' }))?.status()).toBe(200)
  await expect(page.locator('html')).toHaveClass(/\bapp-hydrated\b/)
  const decline = page.getByTestId('consent-decline').filter({ visible: true }).first()
  if (await decline.isVisible()) await decline.click()
  await page.evaluate(() => document.fonts.ready)
})

async function measurePointerTarget(locator: Locator) {
  return locator.evaluate((node) => new Promise<{ visible: boolean; height: number }>((resolve) => {
    const observer = new IntersectionObserver(([entry]) => {
      observer.disconnect()
      const { x, y, width, height } = entry.boundingClientRect
      const center = document.elementFromPoint(x + width / 2, y + height / 2)
      resolve({ visible: entry.intersectionRatio >= 0.99 && node.contains(center), height })
    })
    observer.observe(node)
  }))
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 1440, height: 768 }]) {
  test.describe(`home book at ${viewport.width}×${viewport.height} (#3900)`, () => {
    test.use({ viewport, reducedMotion: 'reduce' })

    test('keeps introductory type readable and reveals both search controls on focus', async ({ page }) => {
      const hero = page.getByTestId('home-hero').filter({ visible: true }).first()
      const subtitle = hero.getByTestId('home-hero-subtitle').filter({ visible: true }).first()
      await expect(subtitle).toHaveCSS('font-size', '16px')

      const search = hero.getByRole('searchbox').filter({ visible: true }).first()
      const action = hero.getByRole('button', { name: 'Смотреть маршруты', exact: true })
        .filter({ visible: true }).first()
      for (const control of [search, action]) {
        await control.focus()
        await expect(control).toBeFocused()
        await expect.poll(async () => {
          const { visible, height } = await measurePointerTarget(control)
          return visible && height >= 44
        }).toBe(true)
      }
    })
  })
}

async function expectFocusedHeading(card: Locator) {
  await expect(card).toBeFocused()
  await expect(card).toHaveCSS('scroll-snap-align', 'start')
  const heading = card.locator('[data-home-popular-title]')
  await expect.poll(async () => (await clipping(heading)).clipped).toBeLessThan(0.01)
}

for (const viewport of [{ width: 320, height: 640 }, { width: 390, height: 844 }]) {
  test.describe(`home route shelf at ${viewport.width}px (#3900)`, () => {
    test.use(mobileProfile({ viewport, deviceScaleFactor: 2 }))

    test('reveals every focused title and keeps the catalogue and quests reachable', async ({ page }) => {
      const hero = page.getByTestId('home-hero').filter({ visible: true }).first()
      const grid = hero.locator('[data-home-popular-grid]').filter({ visible: true }).first()
      const links = grid.getByRole('link')
      await expect(links).toHaveCount(4)
      expect(await links.evaluateAll(cards => new Set(cards.map(card => Math.round(card.getBoundingClientRect().top))).size)).toBe(1)
      expect(await links.evaluateAll(cards => Math.min(...cards.map(card => card.getBoundingClientRect().width)))).toBeGreaterThanOrEqual(140)
      expect(await grid.evaluate(node => node.scrollWidth > node.clientWidth)).toBe(true)
      await expect(links.first()).toHaveCSS('touch-action', 'manipulation')
      await expect(grid).toHaveCSS('scroll-snap-type', 'none')
      const catalogue = hero.locator('[data-home-popular-see-all]')
      await expect(catalogue).toHaveAttribute('href', '/search')
      await expect(catalogue).toHaveCSS('min-height', '44px')
      await expect(page.locator('[data-home-quest-title]')).toBeAttached()
      await expect(page.locator('[data-home-quest-promo] a[href^="/quests/"]').first()).toBeAttached()

      await grid.evaluate(node => node.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }))
      await catalogue.focus()
      for (let index = 0; index < 4; index += 1) {
        await page.keyboard.press('Tab')
        await expectFocusedHeading(links.nth(index))
      }
      await expect(grid).toHaveCSS('scroll-snap-type', 'x mandatory')
      await expect.poll(() => grid.evaluate(node => Math.abs(node.scrollWidth - node.clientWidth - node.scrollLeft)))
        .toBeLessThanOrEqual(1)
      for (let index = 2; index >= 0; index -= 1) {
        await page.keyboard.press('Shift+Tab')
        await expectFocusedHeading(links.nth(index))
      }
      await page.keyboard.press('Shift+Tab')
      await expect(catalogue).toBeFocused()
      await expect(grid).toHaveCSS('scroll-snap-type', 'none')

      for (let index = 0; index < 4; index += 1) await page.keyboard.press('Tab')
      await expect(links.last()).toBeFocused()
      const route = await links.last().getAttribute('href')
      expect(route).toMatch(/^\/travels\/[^/]+$/)
      await page.keyboard.press('Enter')
      await expect(page).toHaveURL(url => url.pathname === route)
      await expect(page.getByTestId('travel-details-title').filter({ visible: true }).first()).toBeVisible()
      await page.goBack({ waitUntil: 'domcontentloaded' })
      await expect(page).toHaveURL(url => url.pathname === '/')
      await expect(links).toHaveCount(4)

      await catalogue.focus()
      await page.keyboard.press('Enter')
      await expect(page).toHaveURL(url => url.pathname === '/search')
    })
  })
}
