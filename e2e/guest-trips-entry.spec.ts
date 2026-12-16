import { test, expect, type Locator } from '@playwright/test'
import { waitForMoreSheetController } from './helpers/chrome'
import { preacceptCookies } from './helpers/navigation'

test.use({ storageState: { cookies: [], origins: [] } })

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  const mobile = viewport.width === 390
  test.describe(`Guest trips at ${viewport.width}px (#3632)`, () => {
    test.use({ viewport, hasTouch: mobile })

    test('discloses the account requirement and keeps login, registration and listing creation separate', async ({ page }) => {
      await preacceptCookies(page)
      await page.addInitScript(() => {
        localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({
          version: 1, mode: 'explicit', locale: 'ru',
        }))
      })
      const blockedWrites: string[] = []
      await page.route('**/api/**', async (route) => {
        const method = route.request().method()
        const path = new URL(route.request().url()).pathname
        if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
          blockedWrites.push(`${method} ${path}`)
          return route.abort()
        }
        if (path === '/api/public-trips/') {
          return route.fulfill({ json: { count: 0, next: null, previous: null, results: [] } })
        }
        return route.continue()
      })
      const activate = (locator: Locator) => mobile ? locator.tap() : locator.press('Enter')
      await page.goto('/trips', { waitUntil: 'domcontentloaded' })
      await expect(page.getByTestId('public-trips-organize-account-hint')).toBeVisible()
      await expect(page.getByText('Чтобы организовать поездку, нужен аккаунт.', { exact: true })).toBeVisible()

      // #4134: an empty catalog offers to post a listing; it leads to the same
      // account-gated organizer as the header action below.
      const catalog = page.getByTestId('public-trips-empty')
      await expect(catalog.getByText('Пока нет открытых поездок', { exact: true })).toBeVisible()
      await expect(catalog.getByText('Предложите свою поездку, чтобы другие путешественники могли подать заявку.', { exact: true })).toBeVisible()
      await activate(catalog.getByRole('button', { name: 'Создать объявление', exact: true }))
      await expect(page).toHaveURL(/\/trips\/plan\/create\?planner_source=navigation$/)
      await expect(page.getByTestId('trip-create-auth-gate')).toBeVisible()
      await page.goBack()
      await expect(page).toHaveURL(/\/trips\/?$/)

      await activate(page.getByRole('button', { name: 'Организовать мою поездку', exact: true }))
      await expect(page).toHaveURL(/\/trips\/plan\/create\?planner_source=navigation$/)
      const gate = page.getByTestId('trip-create-auth-gate')
      await expect(gate.getByText('Для создания поездки нужен аккаунт')).toBeVisible()
      const login = gate.getByRole('link', { name: 'Войти', exact: true })
      const registration = gate.getByRole('link', { name: 'Создать аккаунт', exact: true })
      const redirect = '/trips/plan/create?planner_source=navigation'
      const assertHref = async (control: Locator, pathname: '/login' | '/registration') => {
        const href = await control.getAttribute('href')
        expect(href, `actual link for ${pathname}`).not.toBeNull()
        const target = new URL(href!, page.url())
        expect(target.pathname).toBe(pathname)
        expect(target.searchParams.get('redirect')).toBe(redirect)
        expect(target.searchParams.get('intent')).toBe('plan-trip')
      }
      await assertHref(login, '/login')
      await assertHref(registration, '/registration')

      await activate(login)
      await expect(page).toHaveURL(/\/login\?/)
      await expect(page.getByTestId('login-subtitle')).toBeVisible()
      await page.goBack()
      await expect(gate).toBeVisible()
      await activate(registration)
      await expect(page).toHaveURL(/\/registration\?/)
      await expect(page.getByTestId('registration-subtitle')).toBeVisible()

      await page.goBack()
      await expect(gate).toBeVisible()
      const header = page.getByTestId('header-context-bar')
      await activate(header.getByRole('button', { name: mobile ? 'Назад' : 'Перейти на Поездки', exact: true }))
      await expect(page).toHaveURL(/\/trips\/?$/)

      if (mobile) {
        await waitForMoreSheetController(page)
        await activate(page.getByTestId('footer-item-more'))
        await activate(page.getByTestId('footer-more-sheet').getByTestId('footer-more-item-trip-rules'))
      } else {
        await activate(page.getByTestId('footer-item-trip-rules'))
      }
      await expect(page).toHaveURL(/\/trip-rules\/?$/)
      expect(blockedWrites).toEqual([])
    })
  })
}
