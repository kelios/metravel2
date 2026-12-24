import { test, expect } from './fixtures'
import { seedNecessaryConsent } from './helpers/storage'
import { viewportProfile } from './helpers/mobileProfile'

// Fake coordinates near the ordinary guest map's Minsk fallback (not owned
// geodata). Closing an invitation deliberately restores that camera at z12.
const tower = { id: 'ca782c98-f5ed-4d81-b440-3711f0d72128', name: 'Kamyenyets Tower', lat: 53.9006, lng: 27.529 }
const pinsk = { id: '6f5b8a26-26c7-4cf4-a67f-d31c40e68650', name: 'Jesuit Collegium in Pinsk', lat: 53.9006, lng: 27.559 }
const kobryn = { id: '6f5b8a26-26c7-4cf4-a67f-d31c40e68651', name: 'Suvorov House in Kobryn', lat: 53.919, lng: 27.575 }
const requests = [tower, pinsk, kobryn].map((point, index) => ({
  ...point,
  place_id: `3f5b8a26-26c7-4cf4-a67f-d31c40e6865${index}`,
  status: 'open',
  country: { id: 1, code: 'by' },
  category: { id: 33, name: 'Museum' },
  region: 'brest',
  prompt: 'Tell us about your trip.',
  description: 'A place to learn about local history.',
}))
const WRITE_TRIP = 'Tell the story of your trip'

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  const touch = viewport.width === 390
  test(`@smoke invitations share the selected place, recover focus and return at ${viewport.width}px (#3809, #3810, #3811)`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, ...viewportProfile(viewport, touch) })
    let allowPinsk = () => {}
    const pinskResponse = new Promise<void>(resolve => { allowPinsk = resolve })
    try {
      await context.addInitScript(seedNecessaryConsent)
      await context.addInitScript(() => {
        localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({
          version: 1, mode: 'explicit', locale: 'en',
        }))
        // Returning guest, as in helpers/mapPanelTabs: the mobile-only tour
        // is not the subject of these map and invitation interactions.
        localStorage.setItem('metravel_map_onboarding_completed', 'true')
      })
      await context.route(url => /\/places\/requests\/(?:[\w-]+\/)?$/.test(url.pathname), async route => {
        const id = new URL(route.request().url()).pathname.split('/').filter(Boolean).at(-1)
        if (id === 'requests') {
          await route.fulfill({ json: { count: requests.length, results: requests } })
          return
        }
        if (id === pinsk.id) await pinskResponse
        const request = requests.find(point => point.id === id)
        await route.fulfill({ status: request ? 200 : 404, json: request ?? {} })
      })
      const page = await context.newPage()
      const map = `/map?place_request_id=${tower.id}&utm_source=qa&tag=one&tag=two`
      await page.goto(map, { waitUntil: 'domcontentloaded' })
      const dialog = page.getByTestId('bottom-sheet-panel').filter({ has: page.getByRole('heading', { name: 'Looking for stories' }) })
      const mapHeading = (name: string) => dialog.getByRole('heading', { name, exact: true })
      const openList = () => dialog.getByRole('button', { name: 'List of invitations', exact: true }).press('Enter')
      const selects = (placeId: string) => (url: URL) =>
        url.pathname === '/map' && url.searchParams.get('place_request_id') === placeId &&
        url.searchParams.get('utm_source') === 'qa' && url.searchParams.getAll('tag').join() === 'one,two'

      await expect(mapHeading(tower.name)).toBeVisible()
      await openList()
      await dialog.getByRole('button', { name: pinsk.name, exact: true }).press('Enter')
      await expect(dialog.getByText('Loading invitations', { exact: true })).toBeFocused()
      allowPinsk()
      await expect(mapHeading(pinsk.name)).toBeFocused()
      await expect(page).toHaveURL(selects(pinsk.id))
      await page.keyboard.press('Tab')
      await expect(dialog.getByRole('button', { name: WRITE_TRIP })).toBeFocused()
      await openList()
      await dialog.getByRole('button', { name: kobryn.name, exact: true }).press('Enter')
      await expect(mapHeading(kobryn.name)).toBeFocused()
      await expect(page).toHaveURL(selects(kobryn.id))

      const copied = await context.newPage()
      await copied.goto(page.url(), { waitUntil: 'domcontentloaded' })
      await expect(copied.getByTestId('bottom-sheet-panel').getByRole('heading', { name: kobryn.name })).toBeVisible()
      await copied.close()
      await page.reload({ waitUntil: 'domcontentloaded' })
      await expect(mapHeading(kobryn.name)).toBeVisible()
      await dialog.getByRole('button', { name: 'Close', exact: true }).click()
      await expect(dialog).toBeHidden()

      const pin = page.getByRole('button', { name: `${pinsk.name} · looking for a story`, exact: true })
      if (touch) {
        // Leaflet pans keyboard-focused pins into view. Tap the actual marker
        // after that pan rather than dispatching a click to an offscreen pin.
        await pin.evaluate(el => (el as HTMLElement).focus({ preventScroll: true }))
        // locator.tap would auto-scroll the transformed map pane. Keep the
        // camera's position and send a real touch to the pin's topmost center.
        let hit: { x: number; y: number } | null = null
        await expect.poll(async () => {
          const probe = await pin.evaluate(async el => {
            const center = () => {
              const { left, top, width, height } = el.getBoundingClientRect()
              return { x: left + width / 2, y: top + height / 2 }
            }
            const before = center()
            await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
            const point = center()
            const top = document.elementFromPoint(point.x, point.y)
            const moving = Math.hypot(before.x - point.x, before.y - point.y) > 0.5
            return {
              point,
              ready: !moving && el.contains(top),
              moving,
              hit: top?.outerHTML.split('>')[0].slice(0, 180) ?? null,
              viewport: [innerWidth, innerHeight],
              onboardingOpen: document.body.getAttribute('data-map-onboarding-open'),
            }
          })
          hit = probe.ready ? probe.point : null
          return hit ? 'ready' : JSON.stringify(probe)
        }, { message: 'selected pin is a stable topmost touch target' }).toBe('ready')
        if (!hit) throw new Error('Missing a hittable pin')
        const { x, y } = hit as { x: number; y: number }
        await page.touchscreen.tap(x, y)
      } else await pin.press('Enter')
      await expect(mapHeading(pinsk.name)).toBeVisible()
      await expect(page).toHaveURL(selects(pinsk.id))
      // RNW activates the dialog role, focus trap and Escape listener only
      // when the opening animation completes, not when content first paints.
      const activeDialog = page.getByRole('dialog', { name: 'Looking for stories' })
      await expect(activeDialog).toBeVisible()
      await expect.poll(() => activeDialog.evaluate(el => el.contains(document.activeElement))).toBe(true)
      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()
      if (!touch) await expect(pin).toBeFocused()

      const collection = '/places/help?source=author_page&region=brest'
      await page.goto(collection, { waitUntil: 'domcontentloaded' })
      const readMore = page.getByRole('link', { name: `More about the place: ${pinsk.name}`, exact: true })
      await readMore.press('Enter')
      await expect(page).toHaveURL(url => url.pathname === '/places/help' &&
        url.searchParams.get('source') === 'author_page' && url.searchParams.get('region') === 'brest' &&
        url.searchParams.get('request') === pinsk.id)
      await expect(page.getByRole('heading', { name: pinsk.name, exact: true })).toBeFocused()
      // The card's button row reads secondary then primary: the map, then writing.
      await page.keyboard.press('Tab')
      await expect(page.getByRole('button', { name: `On the map: ${pinsk.name}`, exact: true })).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(page.getByRole('button', { name: WRITE_TRIP })).toBeFocused()
      const detailUrl = page.url()
      await page.getByRole('button', { name: 'Back to the collection', exact: true }).press('Enter')
      await expect(page).toHaveURL(url => url.pathname + url.search === collection)
      await expect(readMore).toBeFocused()
      await page.goto(detailUrl, { waitUntil: 'domcontentloaded' })
      await expect(page.getByRole('heading', { name: pinsk.name, exact: true })).toBeVisible()
      await expect(page.getByRole('heading', { name: tower.name, exact: true })).toBeHidden()
    } finally {
      allowPinsk()
      await context.close()
    }
  })
}
