import { test, expect } from './fixtures'
import { seedNecessaryConsent } from './helpers/storage'
import { viewportProfile } from './helpers/mobileProfile'

const slug = 'rozygrysh-trekh-termosov-1'
const name = 'Розыгрыш трех термосов.'
const closed = 'Konkurs zakończony'
const description = '<p>2) Добавляем новое путешествие <a href="https://metravel.by/travels/create">https://metravel.by/travels/create</a></p>' +
  '<p>Акция завершена.</p><a href="/travels/winner">Winner</a>'
const article = {
  id: 1, slug, name, created_at: '2020-11-17T11:14:42Z', author_id: 1, article_type: { id: 1, name: 'Розыгрыш' },
  description,
  rich_text: { description: { safe_html: description } },
}
const pageSize = 'Elementy na stronę'
const previousPage = 'Poprzednia strona'
const nextPage = 'Następna strona'

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  const touch = viewport.width === 390
  test(`@smoke Polish news archive, public author and page-size menu at ${viewport.width}px (#3792 #3793 #3794)`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, ...viewportProfile(viewport, touch) })
    try {
      await context.addInitScript(seedNecessaryConsent)
      await context.addInitScript(() => localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({
        version: 1, mode: 'explicit', locale: 'pl',
      })))
      const pageSizes: string[] = []
      // The detail page tries the numeric suffix before resolving the slug.
      // Stub both transports so an available local API cannot replace the fixture.
      await context.route(url => [
        '/api/articles/', `/api/articles/${article.id}/`, `/api/articles/resolve-slug/${slug}/`,
      ].includes(url.pathname), async route => {
        const url = new URL(route.request().url())
        if (url.pathname === '/api/articles/') {
          pageSizes.push(url.searchParams.get('perPage') ?? '')
          return route.fulfill({ json: { results: [article], count: 31 } })
        }
        if (url.pathname === `/api/articles/${article.id}/`) return route.fulfill({ json: article })
        return route.fulfill({ json: { status: 'exact', id: article.id, slug, item: article } })
      })
      await context.route('**/api/user/1/profile/', route => route.fulfill({
        json: { id: 12, first_name: 'Anna', last_name: 'Nowak', avatar: null },
      }))
      const page = await context.newPage()
      await page.goto('/articles', { waitUntil: 'domcontentloaded' })
      await expect(page.getByRole('heading', { name: 'Aktualności i ogłoszenia', exact: true })).toBeVisible()
      const guides = page.getByRole('link', { name: 'Przewodniki i trasy', exact: true })
      await expect(guides).toBeVisible()
      await expect(guides).toHaveAttribute('href', '/search')
      await expect(page).toHaveTitle('Aktualności i ogłoszenia | MeTravel')
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow')
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://metravel.by/articles')
      const link = page.getByRole('link', { name, exact: true })
      await expect(page.getByTestId('news-section-archive')).toHaveText('Archiwum zakończonych konkursów')
      await expect(page.getByTestId('news-announcements-status')).toContainText('W załadowanych wynikach')
      await expect(link.getByTestId('article-archive-publication-date')).toContainText('2020')
      await expect(link.getByTestId('article-archive-status')).toHaveText(closed)
      await expect(link.getByTestId('article-archive-status')).toBeInViewport()

      const trigger = page.getByRole('button', { name: pageSize + ': 30', exact: true })
      await expect(trigger).toHaveAttribute('aria-haspopup', 'menu')
      await expect(trigger).toHaveAttribute('aria-expanded', 'false')
      await trigger.press('Enter')
      const menu = page.getByRole('menu', { name: pageSize })
      await expect(menu).toBeVisible()
      await expect(trigger).toHaveAttribute('aria-expanded', 'true')
      const current = menu.locator('[role="menuitemradio"][aria-checked="true"]')
      await expect(current).toContainText('30')
      await expect(current).toBeFocused()
      await page.keyboard.press('ArrowDown')
      await expect(menu.getByRole('menuitemradio').filter({ hasText: /50/ })).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(menu).toBeHidden()
      await expect(trigger).toBeFocused()
      await expect(trigger).toHaveAttribute('aria-expanded', 'false')

      if (touch) {
        await expect.poll(() => trigger.evaluate(el => {
          const { left, top, width, height } = el.getBoundingClientRect()
          const target = document.elementFromPoint(left + width / 2, top + height / 2)
          const container = el.closest('[data-testid="article-catalogue-content"]')
          return el.contains(target) ? 'ready' : JSON.stringify({
            top, height, viewport: innerHeight,
            dockTop: document.querySelector('[data-testid="web-mobile-dock-shell"]')?.getBoundingClientRect().top,
            reserved: container && getComputedStyle(container).paddingBottom,
            dockCss: container && getComputedStyle(container).getPropertyValue('--mt-dock-h'),
            occluder: target?.closest('[data-testid]')?.getAttribute('data-testid'),
          })
        }), { message: 'page-size trigger receives touch above the bottom dock' }).toBe('ready')
        await trigger.tap()
      } else await trigger.press('Enter')
      const next = menu.getByRole('menuitemradio').filter({ hasText: /20/ })
      if (touch) await next.tap()
      else {
        await expect(current).toBeFocused()
        await page.keyboard.press('ArrowUp')
        await expect(next).toBeFocused()
        await page.keyboard.press('Enter')
      }
      await expect(page.getByRole('button', { name: pageSize + ': 20', exact: true })).toBeFocused()
      await expect(menu).toBeHidden()
      await expect.poll(() => pageSizes.includes('20')).toBe(true)

      await expect(link).toHaveAttribute('href', '/article/' + slug + '?from=%2Farticles')
      if (touch) await link.tap()
      else await link.press('Enter')
      await expect(page).toHaveURL(url => url.pathname === '/article/' + slug && url.searchParams.get('from') === '/articles')
      const detail = page.getByTestId('article-detail-screen')
      await expect(detail.getByTestId('article-archive-status')).toHaveText(closed)
      await expect(detail.getByTestId('article-archive-status')).toBeInViewport()
      await expect(detail.getByText('2) Добавляем новое путешествие')).toBeVisible()
      await expect(detail.getByRole('link', { name: 'Winner' })).toHaveAttribute('href', '/travels/winner')
      await expect(detail.locator('a[href*="/travels/create"]')).toHaveCount(0)

      // On web the author banner is a real link to the author's routes.
      const author = page.getByRole('link', { name: /Anna Nowak/ })
      await expect(author).toHaveAttribute('href', '/search?user_id=1')
      await expect(author.getByText('Anna Nowak', { exact: true })).toBeVisible()
      await expect(author.getByText('Autor podróży', { exact: true })).toHaveCount(1)
      if (touch) await author.tap()
      else await author.press('Enter')
      await expect(page).toHaveURL(url => url.pathname === '/search' && url.searchParams.get('user_id') === '1')
    } finally {
      await context.close()
    }
  })
}

test.describe('@smoke single-page news archive (#4139)', () => {
  test.use(viewportProfile({ width: 390, height: 844 }, true))

  test('shows the article without controls for a second page', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, ...viewportProfile({ width: 390, height: 844 }, true) })
    try {
      await context.addInitScript(seedNecessaryConsent)
      await context.addInitScript(() => localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({
        version: 1, mode: 'explicit', locale: 'pl',
      })))
      await context.route(url => url.pathname === '/api/articles/', route =>
        route.fulfill({ json: { results: [article], count: 1 } }),
      )
      const page = await context.newPage()
      await page.goto('/articles', { waitUntil: 'domcontentloaded' })
      await expect(page.getByRole('link', { name, exact: true })).toBeVisible()
      await expect(page.getByText('1 wynik', { exact: true })).toBeVisible()
      await expect(page.getByTestId('news-announcements-status')).toHaveText('Brak aktualnych ogłoszeń.')
      await expect(page.getByTestId('news-section-archive')).toHaveText('Archiwum zakończonych konkursów')
      for (const control of [pageSize + ': 30', previousPage, nextPage]) {
        await expect(page.getByRole('button', { name: control, exact: true })).toHaveCount(0)
      }
      await expect(page.getByRole('textbox', { name: 'Bieżąca strona', exact: true })).toHaveCount(0)
    } finally {
      await context.close()
    }
  })
})

test('@smoke multi-page news archive requests and renders actual page two (#4139)', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, ...viewportProfile({ width: 1440, height: 900 }, false) })
  try {
    await context.addInitScript(seedNecessaryConsent)
    await context.addInitScript(() => localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({
      version: 1, mode: 'explicit', locale: 'pl',
    })))
    const results = Array.from({ length: 31 }, (_, index) => {
      const id = index + 100
      return { ...article, id, slug: `test-news-${id}`, name: `Wiadomość testowa ${id}` }
    })
    await context.route(url => url.pathname === '/api/articles/', route => {
      const params = new URL(route.request().url()).searchParams
      const perPage = Number(params.get('perPage') ?? 30)
      const offset = (Number(params.get('page') ?? 1) - 1) * perPage
      return route.fulfill({ json: { results: results.slice(offset, offset + perPage), count: results.length } })
    })
    const page = await context.newPage()
    await page.goto('/articles', { waitUntil: 'domcontentloaded' })
    const first = page.getByRole('link', { name: 'Wiadomość testowa 100', exact: true })
    const last = page.getByRole('link', { name: 'Wiadomość testowa 130', exact: true })
    await expect(first).toBeVisible()
    await expect(last).toHaveCount(0)

    const request = page.waitForRequest(req => {
      const url = new URL(req.url())
      return req.method() === 'GET' && url.pathname === '/api/articles/' &&
        url.searchParams.get('page') === '2' && url.searchParams.get('perPage') === '30'
    })
    await page.getByRole('button', { name: nextPage, exact: true }).click()
    await request
    await expect(last).toBeVisible()
    await expect(first).toHaveCount(0)
    await expect(page.getByRole('button', { name: previousPage, exact: true })).toBeEnabled()
    await expect(page.getByRole('button', { name: nextPage, exact: true })).toBeDisabled()
  } finally {
    await context.close()
  }
})
