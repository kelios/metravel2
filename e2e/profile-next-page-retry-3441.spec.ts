import { test, expect, type Page, type TestInfo } from '@playwright/test'
import { ensureAuthedStorageFallback, ensureCurrentTermsAccepted } from './helpers/auth'
import { mobileProfile } from './helpers/mobileProfile'
import { gotoWithRetry, preacceptCookies } from './helpers/navigation'

// Browser-only fault injection for the authenticated author's list. The first
// response comes from local API8000; no backend or production state is changed.
const profiles = [
  { name: 'mobile', options: mobileProfile() },
  { name: 'desktop', options: { viewport: { width: 1440, height: 900 } } },
]
const useCiAuthorFixture = process.env.E2E_PROFILE_RETRY_FIXTURE === '1'
const fixtureAuthor = { id: 3441, name: 'E2E pagination author' }
const fixtureTravel = { userIds: String(fixtureAuthor.id), countries: [], countryName: 'Polska', travelAddress: [], countPoints: 0 }
const cardSelector = '[data-testid^="travel-card-pagination-3441-"]:not([data-testid$="-safety-menu"])'
const ACCOUNT_AVATAR_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)

const unexpectedFixtureRequests = new WeakMap<Page, string[]>()

type ListProbe = { page2Requests: number; allowPage2: boolean; failFirstPage: boolean; page1Requests: number }

function readAuthorFilter(url: URL): { user_id?: string; publication_status?: string[] } | null {
  try {
    const where: unknown = JSON.parse(url.searchParams.get('where') || '')
    return where && typeof where === 'object' && !Array.isArray(where) ? where : null
  } catch {
    return null
  }
}


// The default suite is a guest. This list is the signed-in author's, so the
// spec opens its own cookie session instead of depending on storageState.
async function ensureAuthorSession(page: Page, origin: string) {
  if (useCiAuthorFixture) {
    // All unowned API requests must fail closed, even when the app ignores
    // them. The scoped pagination handler falls back here for other slices.
    const unexpected: string[] = []
    unexpectedFixtureRequests.set(page, unexpected)
    await page.route(url => url.pathname === '/api' || url.pathname.startsWith('/api/'), route => {
      const request = route.request()
      const url = new URL(request.url())
      if (request.method() === 'GET' && url.origin === origin) {
        if (!url.search) {
          switch (url.pathname) {
            case '/api/user/me/':
              return route.fulfill({ json: { id: fixtureAuthor.id, terms_accepted_current: true } })
            case '/api/user/blocked/':
              return route.fulfill({ json: [] })
            case '/api/user/me/verifications/':
              return route.fulfill({ json: {} })
            case `/api/user/${fixtureAuthor.id}/profile/`:
              return route.fulfill({ json: { id: fixtureAuthor.id, user: fixtureAuthor.id, first_name: fixtureAuthor.name, avatar: null } })
            case '/api/message-threads/unread-count/':
              return route.fulfill({ json: { count: 0 } })
          }
        }
        const query = url.searchParams
        if (url.pathname === '/api/user/blocked/' && query.size === 1 && query.get('page') === '1') {
          return route.fulfill({ json: { results: [], count: 0, next: null, previous: null } })
        }
        if ((url.pathname === '/api/user/subscriptions/' || url.pathname === '/api/user/subscribers/') &&
            query.size === 3 && query.get('view') === 'compact' && query.get('page') === '1' && query.get('page_size') === '20') {
          return route.fulfill({ json: { results: [], count: 0, next: null, previous: null } })
        }
        if (url.pathname === '/api/travels/' && query.size === 3 && query.get('page') === '1' && query.get('perPage') === '1') {
          const where = readAuthorFilter(url)
          const status = where?.publication_status
          if (where?.user_id === String(fixtureAuthor.id) && Object.keys(where).length === 2 &&
              Array.isArray(status) && status.length === 2 && status.includes('draft') && status.includes('pending_review')) {
            return route.fulfill({ json: { data: [], count: 0, total: 0 } })
          }
        }
      }
      unexpected.push(`${request.method()} ${url.origin}${url.pathname} [query keys: ${Array.from(url.searchParams.keys()).join(', ')}]`)
      return route.abort()
    })
    await ensureAuthedStorageFallback(page, { userId: String(fixtureAuthor.id), userName: fixtureAuthor.name })
    return
  }

  const email = process.env.E2E_EMAIL?.trim()
  const password = process.env.E2E_PASSWORD?.trim()
  expect(Boolean(email && password), 'author pagination needs E2E_EMAIL and E2E_PASSWORD').toBe(true)
  const response = await page.request.post('/api/user/login/', { data: { email, password } })
  expect(response.ok(), `local author login HTTP ${response.status()}`).toBe(true)
  const json = await response.json() as { id?: unknown; name?: unknown; email?: unknown; is_superuser?: unknown }
  const userId = json.id != null ? String(json.id) : ''
  expect(userId, 'login payload includes id').not.toBe('')
  await page.addInitScript((metadata: { userId: string; userName: string; isSuperuser: string }) => {
    window.localStorage.removeItem('secure_userToken')
    window.localStorage.removeItem('secure_refreshToken')
    window.localStorage.setItem('userId', metadata.userId)
    window.localStorage.setItem('userName', metadata.userName)
    window.localStorage.setItem('isSuperuser', metadata.isSuperuser)
  }, {
    userId,
    userName: String(json.name ?? json.email ?? '').trim(),
    isSuperuser: json.is_superuser ? 'true' : 'false',
  })
  await ensureCurrentTermsAccepted(page.request, { allowWrite: true })
}

// The signed-in account points at an avatar file the local media store does
// not have. The profile header requests that file at the 96 and 160 slots.
// Pagination does not own the file, so the browser gets a placeholder.
async function stubMissingAccountAvatar(page: Page) {
  await page.route(url => url.pathname.startsWith('/avatar/'), async route => {
    if (route.request().method() !== 'GET') return route.fallback()
    return route.fulfill({ status: 200, contentType: 'image/png', body: ACCOUNT_AVATAR_PNG })
  })
}

async function interceptAuthorList(page: Page, probe: ListProbe, origin: string) {
  let template: Record<string, unknown> | undefined = useCiAuthorFixture ? fixtureTravel : undefined
  await page.route(url => url.pathname === '/api/travels/' && url.searchParams.has('where'), async route => {
    if (route.request().method() !== 'GET') return route.fallback()
    const url = new URL(route.request().url())
    if (useCiAuthorFixture && url.origin !== origin) return route.fallback()
    const where = readAuthorFilter(url)
    const owner = useCiAuthorFixture ? String(fixtureAuthor.id) : await page.evaluate(() => localStorage.getItem('userId'))
    // Other slices fall back to the explicit allowlist in synthetic mode.
    if (!owner || !where || String(where.user_id) !== owner || where.publication_status || url.searchParams.get('perPage') !== '20') {
      return route.fallback()
    }
    const pageNumber = Number(url.searchParams.get('page') || 1)
    if (useCiAuthorFixture && (Object.keys(where).length !== 1 || url.searchParams.size !== 3 ||
        !['1', '2', '3'].includes(url.searchParams.get('page') ?? ''))) {
      return route.fallback()
    }
    if (!template) {
      const response = await route.fetch({ headers: await route.request().allHeaders() })
      expect(response.ok(), 'local author list must be healthy before browser-only injection').toBe(true)
      const payload = await response.json()
      const rows = Array.isArray(payload) ? payload : payload.data ?? payload.results ?? payload.items
      expect(Array.isArray(rows) && rows.length > 0, 'local authenticated author needs at least one real route').toBe(true)
      template = rows[0] as Record<string, unknown>
    }
    if (pageNumber === 1) probe.page1Requests += 1
    if (pageNumber === 2) probe.page2Requests += 1
    if ((pageNumber === 1 && probe.failFirstPage) || (pageNumber === 2 && !probe.allowPage2)) {
      return route.fulfill({ status: 503, contentType: 'text/html', body: '<h1>Service Unavailable</h1>' })
    }
    const start = (pageNumber - 1) * 20
    const data = Array.from({ length: Math.min(20, Math.max(0, 45 - start)) }, (_, index) => {
      const number = start + index + 1
      return {
        ...template,
        id: 3441000 + number,
        slug: `pagination-3441-${number}`,
        url: `/travels/pagination-3441-${number}`,
        name: `Pagination route ${number}`,
        // Local S3 does not have the real cover. Leave the slot empty so the
        // fixture does not log a 404 for media that was never part of the case.
        media: null,
        travel_image_thumb_url: null,
        travel_image: null,
        gallery: [],
      }
    })
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data, total: 45, count: 45 }) })
  })
}

async function scrollListEnd(page: Page) {
  await page.getByTestId('profile-travel-list').evaluate(list => {
    for (let node = list.parentElement; node; node = node.parentElement) {
      if (node.scrollHeight > node.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(node).overflowY)) {
        node.scrollTop = node.scrollHeight
        return
      }
    }
    window.scrollTo(0, document.documentElement.scrollHeight)
  })
}

function captureErrors(page: Page) {
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  page.on('pageerror', error => pageErrors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
  return { pageErrors, consoleErrors }
}

async function attachProbe(info: TestInfo, probe: ListProbe, errors: ReturnType<typeof captureErrors>) {
  await info.attach('pagination-evidence', { body: JSON.stringify({ ...probe, ...errors }, null, 2), contentType: 'application/json' })
  expect(errors.pageErrors).toEqual([])
  // The injected 503 is expected; all other console errors remain failures.
  expect(errors.consoleErrors.filter(message => !/503|Service Unavailable/.test(message))).toEqual([])
}

for (const profile of profiles) {
  test.describe(`#3441 ${profile.name}`, () => {
    test.use({ ...profile.options, ...(useCiAuthorFixture ? { serviceWorkers: 'block' } : {}) })
    test.beforeEach(async ({ page, baseURL }) => {
      const apiUrl = new URL(process.env.E2E_API_URL || 'http://not-configured.invalid')
      expect(['localhost', '127.0.0.1'], 'fault injection requires an explicit loopback API').toContain(apiUrl.hostname)
      expect(apiUrl.protocol).toBe('http:')
      if (useCiAuthorFixture) {
        expect(apiUrl.port, 'fixture mode needs an explicit loopback port').toMatch(/^\d+$/)
      } else {
        expect(apiUrl.port).toBe('8000')
      }
      await preacceptCookies(page)
      await ensureAuthorSession(page, new URL(baseURL!).origin)
    })

    test.afterEach(async ({ page }) => {
      if (useCiAuthorFixture) {
        expect(unexpectedFixtureRequests.get(page), 'unexpected synthetic author API requests').toEqual([])
      }
    })

    test('persistent footer, repeated 503, same-page retry appends 20 → 40 cards', async ({ page, baseURL }, info) => {
      const probe: ListProbe = { page2Requests: 0, allowPage2: false, failFirstPage: false, page1Requests: 0 }
      const errors = captureErrors(page)
      await stubMissingAccountAvatar(page)
      await interceptAuthorList(page, probe, new URL(baseURL!).origin)
      await gotoWithRetry(page, '/profile')
      const cards = page.locator(cardSelector)
      await expect(cards).toHaveCount(20, { timeout: 20_000 })
      await scrollListEnd(page)
      const footer = page.getByTestId('profile-next-page-error')
      const retry = page.getByTestId('profile-next-page-retry')
      await expect(footer).toBeVisible()
      await expect(footer).toContainText('503')
      await expect(retry).toHaveCount(1)
      const footerShownAt = Date.now()
      // Persistence beyond the old toast lifetime is the assertion itself.
      await expect.poll(async () => {
        await expect(retry).toBeVisible()
        return Date.now() - footerShownAt
      }, { timeout: 6500, intervals: [250] }).toBeGreaterThan(4500)
      await expect(retry).toBeVisible()
      await expect(cards).toHaveCount(20)
      expect(probe.page2Requests).toBe(1)
      await page.screenshot({ path: info.outputPath('persistent-footer.png'), fullPage: false })

      await retry.click()
      await expect.poll(() => probe.page2Requests).toBe(2)
      await expect(retry).toBeVisible()
      await expect(retry).toHaveCount(1)
      await expect(cards).toHaveCount(20)
      probe.allowPage2 = true
      await retry.click()
      await expect(cards).toHaveCount(40)
      await expect(retry).toHaveCount(0)
      expect(probe.page2Requests).toBe(3)
      expect(probe.page1Requests).toBe(1)
      await page.screenshot({ path: info.outputPath('recovered-list.png'), fullPage: false })
      await attachProbe(info, probe, errors)
    })

    test('empty first-page error keeps its existing retry and no next-page footer', async ({ page, baseURL }, info) => {
      const probe: ListProbe = { page2Requests: 0, allowPage2: false, failFirstPage: true, page1Requests: 0 }
      const errors = captureErrors(page)
      await stubMissingAccountAvatar(page)
      await interceptAuthorList(page, probe, new URL(baseURL!).origin)
      await gotoWithRetry(page, '/profile')
      const retry = page.getByRole('button', { name: 'Повторить', exact: true })
      await expect(retry).toBeVisible()
      await expect(page.getByTestId('profile-next-page-retry')).toHaveCount(0)
      await expect(page.locator(cardSelector)).toHaveCount(0)
      probe.failFirstPage = false
      await retry.click()
      await expect(page.locator(cardSelector)).toHaveCount(20)
      expect(probe.page1Requests).toBe(2)
      expect(probe.page2Requests).toBe(0)
      await attachProbe(info, probe, errors)
    })
  })
}
