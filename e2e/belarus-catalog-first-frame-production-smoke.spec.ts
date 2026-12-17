import { expect, test } from '@playwright/test'
import { mobileProfile } from './helpers/mobileProfile'
import { preacceptCookies } from './helpers/navigation'

const { DEFAULT_LIVE_ORIGIN } = require('../scripts/lib/live-build-source') as {
  DEFAULT_LIVE_ORIGIN: string
}

// #4201: the local spec stays in the default suite. This companion is the
// post-deploy probe. CLS stays near zero when the shell node is replaced,
// so a Lighthouse gate does not see the heading jump.
test.use({ storageState: { cookies: [], origins: [] } })

const viewports = [
  { width: 390, height: 844 },
  { width: 1024, height: 800 },
  { width: 1280, height: 800 },
  { width: 1440, height: 768 },
]

for (const viewport of viewports) {
  test.describe(`Published Belarus catalog at ${viewport.width}×${viewport.height}`, () => {
    test.use(viewport.width === 390 ? mobileProfile({ viewport }) : { viewport })

    test('keeps the guest H1 in place from the first frame', async ({ page, baseURL }) => {
      expect(baseURL && new URL(baseURL).origin, 'This probe runs only against the published site').toBe(DEFAULT_LIVE_ORIGIN)
      await page.route('**/*', (route) => {
        const method = route.request().method()
        return method === 'GET' || method === 'HEAD' || method === 'OPTIONS'
          ? route.continue()
          : route.abort('blockedbyclient')
      })
      await preacceptCookies(page)

      let resumeScripts = () => {}
      const scriptsReady = new Promise<void>((resolve) => {
        resumeScripts = resolve
      })
      let heldScripts = 0
      await page.route(/\/_expo\/static\/js\//, async (route) => {
        heldScripts += 1
        await scriptsReady
        await route.continue()
      })

      const pageErrors: string[] = []
      page.on('pageerror', (error) => pageErrors.push(error.message))
      const heading = page.getByTestId('belarus-travel-seo-hub').getByRole('heading', { level: 1 })

      const initial = await (async () => {
        try {
          const response = await page.goto('/travelsby', { waitUntil: 'commit' })
          expect(response?.status()).toBe(200)
          await expect.poll(() => heldScripts, { message: 'application scripts are held before hydration' }).toBeGreaterThan(0)
          await expect(page.getByTestId('travel-catalog-intro-shell')).toBeVisible()
          await expect(heading).toBeVisible()
          return await heading.boundingBox()
        } finally {
          resumeScripts()
        }
      })()

      await expect(page.getByTestId('travels-list')).toBeVisible()
      await expect(page.getByTestId('travel-catalog-intro-shell')).toHaveCount(0)
      await expect(heading).toBeVisible()
      const hydrated = await heading.boundingBox()
      if (!initial || !hydrated) throw new Error('Expected the heading in both frames')
      expect(Math.abs(initial.x - hydrated.x), 'heading horizontal offset').toBeLessThanOrEqual(2)
      expect(Math.abs(initial.y - hydrated.y), 'heading vertical offset').toBeLessThanOrEqual(2)
      expect(pageErrors).toEqual([])
    })
  })
}
