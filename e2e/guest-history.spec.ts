import { test, expect } from './fixtures'
import { openFallbackTravelDetails, preacceptCookies } from './helpers/navigation'

test.use({ storageState: { cookies: [], origins: [] } })

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`@smoke Polish guest history shows locally viewed routes after reload at ${viewport.width}px (#3663)`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await preacceptCookies(page)
    await page.addInitScript(() => localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({
      version: 1, mode: 'explicit', locale: 'pl',
    })))
    const serverHistoryRequests: string[] = []
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname
      if (path.includes('/api/') && /\/history\//.test(path)) {
        serverHistoryRequests.push(`${request.method()} ${path}`)
      }
    })
    await page.goto('/history', { waitUntil: 'domcontentloaded' })
    await expect(page.getByText('Synchronizuj historię', { exact: true })).toBeVisible()
    await expect(page.getByText('Ostatnio otwierane na tym urządzeniu', { exact: true })).toHaveCount(0)

    expect(await openFallbackTravelDetails(page)).toBe(true)
    const name = 'E2E stable travel details'
    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible()
    // Wait for the real app's throttled cache save before a document reload,
    // rather than fabricating a cached view in the test.
    await expect.poll(() => page.evaluate((title) => {
      const raw = localStorage.getItem('metravel-rq-cache')
      if (!raw) return false
      const queries = JSON.parse(raw).clientState.queries as {
        queryKey: unknown[]; state: { data?: { title?: string }[] }
      }[]
      return queries.some(({ queryKey, state }) => queryKey[0] === 'view-history'
        && queryKey[1] === null && state.data?.some((item) => item.title === title))
    }, name)).toBe(true)
    await page.goto('/history', { waitUntil: 'domcontentloaded' })
    const recent = page.getByText('Ostatnio otwierane na tym urządzeniu', { exact: true })
    await expect(recent).toBeVisible()
    await expect(page.getByText(name, { exact: true }).first()).toBeVisible()
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(recent).toBeVisible()
    await expect(page.getByText(name, { exact: true }).first()).toBeVisible()
    expect(serverHistoryRequests).toEqual([])
  })
}
