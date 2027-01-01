import type { Page } from '@playwright/test'

import { test, expect } from './fixtures'
import { gotoWithRetry, preacceptCookies } from './helpers/navigation'

const PLACE_ID = 'c8df6a13-bd0c-4cda-a4bc-7d065ead040b'
const PLACE_PATH = `/travel/new?place_request_id=${PLACE_ID}&contribution_source=places`
const LOGIN_PATH = `/login?${new URLSearchParams({ redirect: PLACE_PATH, intent: 'create-travel' })}`

function expectCreateTravelLogin(url: URL) {
  expect(url.pathname).toBe('/login')
  expect(url.searchParams.get('intent')).toBe('create-travel')
  expect(url.searchParams.get('redirect')).toBe(PLACE_PATH)
  expect(url.search).not.toContain('%2Flogin')
  expect(url.search).not.toContain('%2Fregistration')
}

async function openCreateTravelLogin(page: Page, width: number) {
  await page.setViewportSize({ width, height: width < 1280 ? 844 : 900 })
  await preacceptCookies(page)
  await gotoWithRetry(page, LOGIN_PATH, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  await expect(page.locator('html')).toHaveClass(/app-hydrated/)
  await expect(page.getByRole('heading', { level: 1, name: 'Расскажите о своей поездке', exact: true })).toBeVisible()
  expectCreateTravelLogin(new URL(page.url()))
}

async function clickHeaderLogin(page: Page, width: number) {
  const id = width < 1280 ? 'mobile-header-login' : 'header-login-cta'
  // Прежний экран оставляет свою шапку в DOM. aria-hidden стоит на внешней
  // шапке, не на внутреннем слоте аккаунта, поэтому клик берём из видимой
  // шапки текущего экрана (тот же фильтр, что в e2e/helpers/chrome.ts).
  const header = page.locator(
    '[data-testid="main-header"]:visible:not([aria-hidden="true"]):not([aria-hidden="true"] *)',
  )
  const login = header.getByTestId(id)
  await expect(login).toHaveCount(1, { timeout: 15_000 })
  await login.click()
}

test.describe('header login keeps the create-travel return (#3623)', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('repeated header clicks on login and registration do not nest the return address', async ({ page }) => {
    await openCreateTravelLogin(page, 1440)
    const before = page.url().length

    await clickHeaderLogin(page, 1440)
    await expect.poll(() => page.url()).toContain('intent=create-travel')
    expectCreateTravelLogin(new URL(page.url()))
    expect(page.url().length).toBeLessThanOrEqual(before)

    await clickHeaderLogin(page, 1440)
    expectCreateTravelLogin(new URL(page.url()))

    await gotoWithRetry(page, `/registration?${new URLSearchParams({
      redirect: PLACE_PATH,
      intent: 'create-travel',
      subject: 'Жиличи',
    })}`, { waitUntil: 'domcontentloaded' })
    await expect(page.locator('html')).toHaveClass(/app-hydrated/)
    await clickHeaderLogin(page, 1440)
    await expect.poll(() => new URL(page.url()).pathname).toBe('/login')
    const afterRegistration = new URL(page.url())
    expectCreateTravelLogin(afterRegistration)
    expect(afterRegistration.searchParams.get('subject')).toBe('Жиличи')
    await clickHeaderLogin(page, 1440)
    expectCreateTravelLogin(new URL(page.url()))
  })

  test('phone auth form has no header login to nest', async ({ page }) => {
    await openCreateTravelLogin(page, 390)
    const before = page.url()
    await expect(page.getByTestId('mobile-header-login')).toHaveCount(0)
    await expect(page.getByTestId('header-login-cta')).toHaveCount(0)
    expect(page.url()).toBe(before)
    expectCreateTravelLogin(new URL(page.url()))
  })

  test('signing in returns to the selected place', async ({ page }) => {
    const email = process.env.E2E_EMAIL?.trim() ?? ''
    const password = process.env.E2E_PASSWORD?.trim() ?? ''
    expect(email.length > 0 && password.length > 0, 'return after login needs E2E_EMAIL and E2E_PASSWORD').toBe(true)

    await openCreateTravelLogin(page, 1440)
    await clickHeaderLogin(page, 1440)
    await clickHeaderLogin(page, 1440)
    expectCreateTravelLogin(new URL(page.url()))

    const form = page.getByRole('heading', { level: 1, name: 'Расскажите о своей поездке', exact: true }).locator('..')
    await form.locator('input[type="email"]').fill(email)
    await form.locator('input[type="password"]').fill(password)
    const terms = form.getByTestId('auth-terms-gate-notice')
    await expect(terms.getByRole('link', { name: 'Пользовательское соглашение' })).toHaveAttribute('href', '/terms')
    const [loginResponse] = await Promise.all([
      page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/user/login/'),
      form.getByRole('button', { name: 'Войти', exact: true }).click(),
    ])
    expect(loginResponse.ok(), 'Login returned HTTP ' + loginResponse.status()).toBe(true)

    await expect(page).toHaveURL((url) => (
      url.pathname === '/travel/new'
      && url.searchParams.get('place_request_id') === PLACE_ID
      && url.searchParams.get('contribution_source') === 'places'
    ))
  })
})
