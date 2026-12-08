import type { Locator, Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { FALLBACK_TRAVEL_SLUG, mockFallbackTravelDetails, preacceptCookies } from './helpers/navigation'

test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' })

async function guestForms(page: Page) {
  const blockedMutations: string[] = []
  await page.route('**/*', route => {
    const request = route.request()
    if (request.method() === 'GET' || request.method() === 'HEAD') return route.continue()
    const path = new URL(request.url()).pathname
    if (/\/api\/(?:user\/|.*subscri)/i.test(path)) blockedMutations.push(path)
    return route.abort()
  })
  await preacceptCookies(page)
  await page.addInitScript(() => {
    if (window.top === window) {
      localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({ version: 1, mode: 'explicit', locale: 'ru' }))
    }
  })
  return blockedMutations
}

async function activate(control: Locator, mobile: boolean) {
  if (mobile) {
    await control.evaluate(element => element.scrollIntoView({ block: 'center' }))
    await control.tap()
  } else {
    await control.press('Enter')
  }
}

const REF_EMAIL = 'route-reader@example.com'

for (const width of [390, 1440]) {
  const mobile = width === 390
  test.describe(`Guest form feedback at ${width}px`, () => {
    test.use({ viewport: { width, height: mobile ? 844 : 900 }, hasTouch: mobile, isMobile: mobile })

    test('@smoke opens an explicit password recovery step and keeps neutral recovery copy (#3637)', async ({ page }) => {
      const attempted = await guestForms(page)
      const resetRequests: string[] = []
      await page.route('**/api/user/reset-password-link/', route => {
        const request = route.request()
        if (request.method() !== 'POST') return route.abort()
        const { email } = request.postDataJSON()
        resetRequests.push(email)
        // Same successful contract for synthetic known and unknown cases. The
        // caller must use its neutral locale string, not the server body.
        return route.fulfill({
          status: 200,
          json: { code: 'password_reset_requested', message: `fixture response for ${email}` },
        })
      })
      await page.goto('/login?intent=favorite&redirect=%2Fsearch%3Fcountry%3DPoland')
      const loginUrl = page.url()
      const trigger = page.getByRole('button', { name: 'Забыли пароль?', exact: true })
      const loginEmail = page.locator('input[autocomplete="email"]')
      await activate(trigger, mobile)
      const step = page.getByTestId('password-recovery-step')
      const email = step.getByRole('textbox', { name: 'Email', exact: true })
      const send = step.getByRole('button', { name: 'Отправить ссылку', exact: true })
      const back = step.getByRole('button', { name: 'Вернуться ко входу', exact: true })
      await expect(step.getByRole('heading', { level: 1, name: 'Восстановление пароля' })).toBeVisible()
      await expect(email).toBeFocused()
      await expect(email).toHaveValue('')
      expect(resetRequests).toEqual([])
      await activate(send, mobile)
      await expect(email).toBeFocused()
      await expect(email).toHaveAttribute('aria-invalid', 'true')
      await expect(email).toHaveAccessibleDescription(/Введите.*email/i)
      expect(resetRequests).toEqual([])

      await activate(back, mobile)
      await expect(step).toHaveCount(0)
      await expect(trigger).toBeFocused()
      await expect(page).toHaveURL(loginUrl)
      expect(resetRequests).toEqual([])

      await loginEmail.fill(REF_EMAIL)
      await activate(trigger, mobile)
      await expect(email).toHaveValue(REF_EMAIL)
      let neutralMessage: string | undefined
      for (const address of [REF_EMAIL, 'unknown-reader@example.com']) {
        await email.fill(address)
        await activate(send, mobile)
        const status = step.getByRole('status')
        await expect(status).toContainText(/если|существует/i)
        const message = (await status.innerText()).trim()
        if (neutralMessage === undefined) neutralMessage = message
        else expect(message).toBe(neutralMessage)
        await expect(status).not.toContainText(address)
      }
      expect(resetRequests).toEqual([REF_EMAIL, 'unknown-reader@example.com'])
      expect(attempted).toEqual([])
    })

    test('@smoke keeps registration messages with their fields and focuses the first invalid one (#3638)', async ({ page }) => {
      const attempted = await guestForms(page)
      await page.goto('/registration')
      const email = page.getByRole('textbox', { name: 'Email', exact: true })
      const password = page.getByLabel('Пароль', { exact: true })
      const submit = page.getByRole('button', { name: 'Зарегистрироваться', exact: true })
      await expect(password).toHaveAccessibleDescription(/8 символов.+латинские буквы.+цифру/i)
      await activate(submit, mobile)
      await expect(email).toBeFocused()
      await expect(email).toHaveAttribute('aria-invalid', 'true')
      await expect(email).toHaveAccessibleDescription(/обязател/i)
      await expect(password).toHaveAccessibleDescription(/обязател.*8 символов/i)
      await email.fill('qa@')
      await password.fill('abc')
      await expect(email).toHaveAccessibleDescription(/корректный email/i)
      await expect(password).toHaveAccessibleDescription(/минимум 8 символов/i)
      await expect(email).toHaveAttribute('aria-invalid', 'true')
      await expect(password).toHaveAttribute('aria-invalid', 'true')
      await activate(submit, mobile)
      await expect(email).toBeFocused()
      await email.fill(REF_EMAIL)
      await expect(email).toHaveAttribute('aria-invalid', 'false')
      await expect(email).not.toHaveAttribute('aria-describedby', /.+/)
      await activate(submit, mobile)
      await expect(password).toBeFocused()
      await password.fill('Synthetic2026')
      await expect(password).toHaveAttribute('aria-invalid', 'false')
      await expect(password).toHaveAccessibleDescription(/^Не менее 8 символов/)
      expect(attempted).toEqual([])
    })

    test('@smoke enables the newsletter only with a plausible email and explicit consent (#3642)', async ({ page }) => {
      const attempted = await guestForms(page)
      await mockFallbackTravelDetails(page)
      await page.goto(`/travels/${FALLBACK_TRAVEL_SLUG}`)
      const email = page.getByRole('textbox', { name: 'Email для подписки на новые маршруты' })
      const consent = page.getByTestId('email-subscribe-consent')
      const submit = page.getByRole('button', { name: 'Подписаться на рассылку новых маршрутов' })
      await expect.poll(async () => {
        if (await email.isVisible()) return true
        await page.evaluate(() => {
          const owner = document.querySelector<HTMLElement>('[data-testid="travel-details-scroll"]')
          if (owner) owner.scrollTop += 1000
          window.scrollBy(0, 1000)
        })
        return false
      }, { timeout: 25000 }).toBe(true)
      await expect(submit).toBeDisabled()
      await expect(email).not.toHaveAttribute('aria-describedby', /.+/)
      await email.fill('qa')
      await activate(consent, mobile)
      await expect(submit).toBeDisabled()
      await expect(email).toHaveAttribute('aria-invalid', 'true')
      await expect(email).toHaveAccessibleDescription(/корректный.+email|корректный адрес/i)
      await email.press('Enter')
      expect(attempted).toEqual([])
      await email.fill(REF_EMAIL)
      await expect(email).toHaveAttribute('aria-invalid', 'false')
      await expect(email).not.toHaveAttribute('aria-describedby', /.+/)
      await expect(submit).toBeEnabled()
      await activate(consent, mobile)
      await expect(submit).toBeDisabled()
      expect(attempted).toEqual([])
    })
  })
}
