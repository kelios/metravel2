import { test, expect, type Page } from '@playwright/test'
import { prepareMobileScreenBudgetAuth } from './helpers/mobileScreenBudgetAuth'
import { gotoWithRetry, preacceptCookies } from './helpers/navigation'

// #4705: ответы об архиве подменены целиком. Ни один архив не создаётся и не
// читается: в нём личные данные, и каждый POST собирает новый.
const EXPORT_ID = 4705
const archive = (patch: Record<string, unknown>) => ({
  requested_at: '2027-01-02T09:00:00Z', ready_at: null, expires_at: null, download_url: null, ...patch,
})
const STATES = {
  pending: archive({ status: 'queued' }),
  ready: archive({
    status: 'ready', ready_at: '2027-01-02T09:00:00Z', expires_at: '2027-01-09T09:00:00Z',
    download_url: `https://metravel.by/api/user/data-export/${EXPORT_ID}/download/`,
  }),
  expired: archive({ status: 'expired' }),
}

async function interceptExport(page: Page) {
  const server = { state: 'pending' as keyof typeof STATES, posts: 0, reads: 0, downloads: 0, owners: new Set<string>() }
  await page.route(url => url.pathname.startsWith('/api/user/data-export/'), async route => {
    const request = route.request()
    if (request.method() === 'OPTIONS') return route.fallback()
    const { pathname } = new URL(request.url())
    server.owners.add(request.headers()['x-metravel-expected-owner'] ?? 'missing')
    if (request.method() === 'POST') {
      server.posts += 1
      return route.fulfill({ status: 500, json: { detail: 'POST is not a part of this case' } })
    }
    if (pathname === '/api/user/data-export/latest/') {
      server.reads += 1
      return route.fulfill({ status: 200, json: STATES[server.state] })
    }
    server.downloads += 1
    if (server.state !== 'ready' || pathname !== `/api/user/data-export/${EXPORT_ID}/download/`) {
      return route.fulfill({ status: 404, json: { detail: 'Not found.' } })
    }
    return route.fulfill({
      status: 200, contentType: 'application/json', body: '{"user":{"id":1}}',
      headers: { 'content-disposition': `attachment; filename="metravel-data-export-${EXPORT_ID}.json"` },
    })
  })
  return server
}

const status = (page: Page) => page.getByTestId('data-export-status')
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })

test.describe('#4705 data export state in settings', () => {
  test('pending → ready → expired survive a reload, viewing never creates an archive', async ({ page }) => {
    await preacceptCookies(page)
    await prepareMobileScreenBudgetAuth(page)
    const server = await interceptExport(page)
    await gotoWithRetry(page, '/settings')

    await expect(status(page)).toContainText('ещё собирается')
    await expect(button(page, /Скачать архив/)).toHaveCount(0)

    server.state = 'ready'
    await button(page, 'Обновить статус').click()
    await expect(status(page)).toContainText('можно скачать до 9 января')
    await page.reload()
    await expect(status(page)).toContainText('можно скачать до 9 января')

    const download = page.waitForEvent('download')
    await button(page, /Скачать архив/).click()
    expect((await download).suggestedFilename()).toBe(`metravel-data-export-${EXPORT_ID}.json`)

    // Срок вышел, пока экран был открыт: сервер отказал, экран показал почему.
    server.state = 'expired'
    await button(page, /Скачать архив/).click()
    await expect(status(page)).toContainText('истёк')
    await expect(button(page, /Скачать архив/)).toHaveCount(0)
    await page.reload()
    await expect(status(page)).toContainText('истёк')
    await expect(button(page, 'Собрать новый архив')).toBeVisible()

    expect(server).toMatchObject({ posts: 0, downloads: 2 })
    expect([...server.owners]).toEqual(['1'])
  })

  for (const width of [320, 360, 390, 1440]) {
    test(`archive actions share one row at ${width}`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 900 })
      await preacceptCookies(page)
      await prepareMobileScreenBudgetAuth(page)
      const server = await interceptExport(page)
      for (const [state, second] of [['pending', 'Обновить статус'], ['ready', /Скачать архив/]] as const) {
        server.state = state
        await gotoWithRetry(page, '/settings')
        const left = button(page, 'Собрать новый архив')
        const right = button(page, second)
        await right.scrollIntoViewIfNeeded()
        const [a, b] = [await left.boundingBox(), await right.boundingBox()]
        expect(a && b && Math.abs(a.y - b.y)).toBeLessThanOrEqual(1)
        expect(a!.x + a!.width).toBeLessThanOrEqual(b!.x)
        expect(b!.x + b!.width).toBeLessThanOrEqual(width)
        await info.attach(`${state}-${width}`, { body: await page.screenshot(), contentType: 'image/png' })
      }
      // Две строки по 16: длиннее — кнопки ниже уедут после ответа сервера.
      expect((await status(page).boundingBox())!.height).toBeLessThanOrEqual(33)
    })
  }

  for (const locale of ['be', 'uk', 'pl', 'en']) {
    test(`ready status keeps two lines at 320 in ${locale}`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 900 })
      await page.addInitScript(value => localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({
        version: 1, mode: 'explicit', locale: value,
      })), locale)
      await preacceptCookies(page)
      await prepareMobileScreenBudgetAuth(page)
      const server = await interceptExport(page)
      server.state = 'ready'
      await gotoWithRetry(page, '/settings')
      await expect(status(page)).toContainText('9')
      expect((await status(page).boundingBox())!.height).toBeLessThanOrEqual(33)
    })
  }
})
