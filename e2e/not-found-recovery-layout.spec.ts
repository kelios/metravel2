import { test, expect } from './fixtures'
import { preacceptCookies } from './helpers/navigation'

// #4374: real RN Web Image sizing, not jsdom. The 720×480 and 384×256
// sources formerly forced their intrinsic 480/256px heights into narrow cards.
for (const width of [390, 1440]) {
  test(`@smoke not-found route photographs share a stable 3:2 frame at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await preacceptCookies(page)
    await page.goto('/abracadabra-not-found-layout-4374', { waitUntil: 'domcontentloaded' })
    const cards = page.getByTestId('not-found-popular-routes').locator('a')
    await expect(cards).toHaveCount(3)
    const frames = page.getByTestId('not-found-popular-image')
    await expect(frames).toHaveCount(3)
    // Wait for the real local asset to decode; a loading placeholder alone is
    // insufficient. All three differently sized assets must fit their frame.
    await expect.poll(() => frames.evaluateAll(elements => elements.every(frame => {
      const image = frame.querySelector('img')
      return image?.complete && image.naturalWidth > 0
    }))).toBe(true)
    await expect.poll(() => frames.evaluateAll(elements => elements.map(frame => {
      const f = frame.getBoundingClientRect()
      const image = frame.querySelector('img')?.getBoundingClientRect()
      return !!image && Math.abs(f.width / f.height - 1.5) < 0.02 &&
        Math.abs(image.width - f.width) < 2 && Math.abs(image.height - f.height) < 2
    }))).toEqual([true, true, true])
    const heights = await cards.evaluateAll(elements => elements.map(card => card.getBoundingClientRect().height))
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(2)
    await expect(page.getByTestId('not-found-search')).toBeVisible()
  })
}

// #4374: with search and cards the block can be taller than a short phone
// screen. Centring it in a fixed container pushed the heading above the top
// with nothing to scroll; the screen must start at the heading and scroll down.
test('@smoke not-found heading stays reachable on a short phone screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await preacceptCookies(page)
  await page.goto('/abracadabra-not-found-short-4374', { waitUntil: 'domcontentloaded' })
  const heading = page.getByRole('heading', { level: 1 })
  await expect(heading).toBeVisible()
  await expect.poll(() => heading.evaluate(element => element.getBoundingClientRect().top)).toBeGreaterThanOrEqual(0)
  const back = page.getByRole('button', { name: 'Назад' })
  await back.scrollIntoViewIfNeeded()
  await expect(back).toBeInViewport()
})

// #5453: the error document is a root Stack screen outside the tabs.
for (const width of [390, 1440]) {
  test(`@smoke not-found uses desktop global navigation without changing the phone layout at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await preacceptCookies(page)
    await page.goto('/not-found-header-5453-unknown', { waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const header = page.getByTestId('main-header')
    if (width === 1440) {
      await expect(header).toBeVisible()
      await expect(header.locator('a[href="/"]')).toBeVisible()
      await expect(header.locator('a[href="/search"]')).toBeVisible()
      await expect(header.getByTestId('header-language-switcher')).toBeVisible()
      await expect(header.getByText('Войти', { exact: true })).toBeVisible()
      expect(await header.getAttribute('id')).toBe('main-navigation')
      // A shared missing document must not pretend to be the active route.
      await expect(header.locator('[data-travel-nav-active="true"]')).toHaveCount(0)
      await expect(header.getByTestId('header-context-bar')).toHaveCount(0)
    } else {
      await expect(header).not.toBeVisible()
    }
    await expect(page.getByTestId('not-found-search')).toBeVisible()
  })
}
