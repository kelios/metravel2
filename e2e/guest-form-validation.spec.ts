import type { Locator, Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { FALLBACK_TRAVEL_SLUG, mockFallbackTravelDetails, preacceptCookies } from './helpers/navigation'
import { viewportProfile } from './helpers/mobileProfile'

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

async function assertUniqueDescriptionTargets(input: Locator, expected: string[]) {
  const targets = await input.evaluate(element => (
    (element.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean).map(id => ({
      id,
      count: element.ownerDocument.querySelectorAll(`#${CSS.escape(id)}`).length,
    }))
  ))
  expect(targets).toEqual(expected.map(id => ({ id, count: 1 })))
}

async function chromiumPasswordDescription(page: Page) {
  const session = await page.context().newCDPSession(page)
  try {
    const { root } = await session.send('DOM.getDocument')
    const { nodeId } = await session.send('DOM.querySelector', {
      nodeId: root.nodeId, selector: 'input[autocomplete="new-password"][aria-describedby~="registration-password-help"]',
    })
    const { nodes } = await session.send('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false })
    return String(nodes[0]?.description?.value ?? '')
  } finally {
    await session.detach()
  }
}

const REF_EMAIL = 'route-reader@example.com'
const PASSWORD_HELP_ID = 'registration-password-help'
const PASSWORD_ERROR_ID = 'registration-password-error'
const EMAIL_ERROR_ID = 'registration-email-error'

for (const width of [390, 1440]) {
  const mobile = width === 390
  test.describe(`Guest form feedback at ${width}px`, () => {
    test.use(viewportProfile({ width, height: mobile ? 844 : 900 }, mobile))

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

    test('@smoke keeps registration messages with their fields and focuses the first invalid one (#3638)', async ({ page, browserName }) => {
      const attempted = await guestForms(page)
      await page.goto('/registration')
      const email = page.getByRole('textbox', { name: 'Email', exact: true })
      const password = page.getByLabel('Пароль', { exact: true })
      const submit = page.getByRole('button', { name: 'Зарегистрироваться', exact: true })
      const registrationUrl = page.url()
      const checkPassword = async (expected: RegExp, ids: string[]) => {
        await expect(password).toHaveAccessibleDescription(expected)
        await assertUniqueDescriptionTargets(password, ids)
        if (browserName === 'chromium') {
          const actualAx = await chromiumPasswordDescription(page)
          expect(actualAx).toMatch(expected)
          expect(actualAx).not.toMatch(/[\uE000-\uF8FF]/u)
        }
      }
      await checkPassword(/8 символов.+латинские буквы.+цифру/i, [PASSWORD_HELP_ID])
      await activate(submit, mobile)
      await expect(email).toBeFocused()
      await expect(email).toHaveAttribute('aria-invalid', 'true')
      await expect(email).toHaveAccessibleDescription(/обязател/i)
      await assertUniqueDescriptionTargets(email, [EMAIL_ERROR_ID])
      await checkPassword(/^Пароль обязателен.*8 символов/i, [PASSWORD_ERROR_ID, PASSWORD_HELP_ID])
      await email.fill('qa@')
      await password.fill('abc')
      await expect(email).toHaveAccessibleDescription(/корректный email/i)
      await assertUniqueDescriptionTargets(email, [EMAIL_ERROR_ID])
      await checkPassword(/минимум 8 символов.*латинские буквы/i, [PASSWORD_ERROR_ID, PASSWORD_HELP_ID])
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
      await checkPassword(/^Не менее 8 символов/, [PASSWORD_HELP_ID])

      await activate(page.getByRole('button', { name: 'Войти в аккаунт', exact: true }), mobile)
      await expect(page).toHaveURL(/\/login(?:\?|$)/)
      await expect(page.locator(`#${PASSWORD_HELP_ID}`)).toHaveCount(0)
      await page.goBack()
      await expect(page).toHaveURL(registrationUrl)
      await checkPassword(/^Не менее 8 символов/, [PASSWORD_HELP_ID])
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
      // Consent is recipient-scoped (#4804): correcting an address revokes it.
      await expect(consent).toHaveAttribute('aria-checked', 'false')
      await expect(submit).toBeDisabled()
      await activate(consent, mobile)
      await expect(submit).toBeEnabled()
      await activate(consent, mobile)
      await expect(submit).toBeDisabled()
      expect(attempted).toEqual([])
    })
  })
}
