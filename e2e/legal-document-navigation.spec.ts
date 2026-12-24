import { test, expect } from './fixtures'
import { viewportProfile } from './helpers/mobileProfile'

const TERMS_LINKS = [
  ['/privacy', 'Polityką prywatności'],
  ['/community-rules', 'Zasadami społeczności'],
  ['/trip-rules', 'Zasadami udziału w wyjazdach'],
  ['/disclaimer', 'Wyłączeniem odpowiedzialności'],
] as const
const CONSENT = JSON.stringify({ necessary: true, analytics: false, date: '2026-01-01T00:00:00.000Z' })

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  const mobile = viewport.width === 390
  test(`@smoke Polish legal document headings and inline navigation at ${viewport.width}px (#3725, #3726, #3652)`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, ...viewportProfile(viewport, mobile) })
    try {
      const page = await context.newPage()
      await page.addInitScript(consent => {
        localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({ version: 1, mode: 'explicit', locale: 'pl' }))
        if (localStorage.getItem('metravel_consent_v1') === null) {
          localStorage.setItem('metravel_consent_v1', consent)
        }
      }, CONSENT)
      const doc = page.getByTestId('legal-document').filter({ visible: true })
      await page.goto('/terms', { waitUntil: 'domcontentloaded' })
      await expect(doc.locator('h1')).toHaveCount(1)
      await expect(doc.locator('h2').filter({ hasText: /^1\. Konto$/ })).toBeVisible()
      if (!mobile) {
        const footer = page.getByTestId('footer-desktop')
        for (const [path] of TERMS_LINKS) {
          await expect(footer.locator(`a[href="${path}"]`)).toBeVisible()
        }
        await expect(footer.locator('a[href="/cookies"]')).toBeVisible()
      }

      for (const [path, name] of TERMS_LINKS) {
        const link = doc.getByRole('link', { name, exact: true })
        await expect(link).toHaveAttribute('href', path)
        if (!mobile) {
          // The article and links are consecutive stops in the actual Tab order.
          if (path === '/privacy') {
            await doc.focus()
            await page.keyboard.press('Tab')
            await expect(link).toBeFocused()
          } else {
            await link.focus()
          }
          await page.keyboard.press('Enter')
        } else {
          await link.tap()
        }
        await expect(page).toHaveURL(url => url.pathname === path)
        await expect(doc.locator('h1')).toHaveCount(1)
        if (path === '/privacy') {
          await expect(doc.locator('h2').filter({ hasText: /^11\. Kontakty$/ })).toBeVisible()
          await expect(doc.locator('h2').filter({ hasText: /^4\. Pliki cookie i pamięć lokalna$/ })).toBeVisible()
          const cookies = doc.getByRole('link', { name: 'Ustawienia cookies i analityki', exact: true })
          await expect(cookies).toHaveAttribute('href', '/cookies')
          if (mobile) {
            await cookies.tap()
          } else {
            await doc.focus()
            // #4640: the contents disclosure is the first stop of a long document.
            await page.keyboard.press('Tab')
            await expect(doc.getByTestId('legal-toc-toggle')).toBeFocused()
            await page.keyboard.press('Tab')
            await expect(cookies).toBeFocused()
            await page.keyboard.press('Enter')
          }
          await expect(page).toHaveURL(url => url.pathname === '/cookies')
          expect(await page.evaluate(() => localStorage.getItem('metravel_consent_v1'))).toBe(CONSENT)
          await page.goBack()
          await expect(cookies).toBeVisible()
        } else if (path === '/trip-rules') {
          await expect(doc.locator('h2').filter({ hasText: /^4\. Bezpieczeństwo i kontakty$/ })).toBeVisible()
        }
        await page.goBack()
        await expect(page).toHaveURL(url => url.pathname === '/terms')
        await expect(link).toBeVisible()
      }
    } finally {
      await context.close()
    }
  })
  test(`@smoke legal contents disclosure has real expanded state and fragment navigation at ${viewport.width}px (#4640)`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, ...viewportProfile(viewport, mobile) })
    try {
      const page = await context.newPage()
      await page.addInitScript(consent => {
        localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({ version: 1, mode: 'explicit', locale: 'pl' }))
        localStorage.setItem('metravel_consent_v1', consent)
      }, CONSENT)
      for (const [path, headKey] of [['/terms', 'legal-terms'], ['/privacy', 'privacy-policy']] as const) {
        await page.goto(path, { waitUntil: 'domcontentloaded' })
        await expect(page.locator('html')).toHaveClass(/\bapp-hydrated\b/)
        const doc = page.getByTestId('legal-document').filter({ visible: true })
        const toggle = doc.getByTestId('legal-toc-toggle')
        const activate = async (control: typeof toggle) => {
          if (mobile) await control.tap()
          else { await control.focus(); await page.keyboard.press('Enter') }
        }
        await expect(toggle).toHaveRole('button')
        await expect(toggle).toHaveAttribute('aria-expanded', 'false')
        const anchor = `legal-${headKey}-section-2`
        const link = doc.getByTestId(`legal-toc-${anchor}`)
        const heading = doc.locator(`h2[id="${anchor}"]`)
        await expect(link).toHaveCount(0)
        await activate(toggle)
        await expect(toggle).toHaveAttribute('aria-expanded', 'true')
        await expect(link).toHaveAttribute('href', `#${anchor}`)
        await activate(link)
        await expect(page).toHaveURL(url => url.pathname === path && url.hash === `#${anchor}`)
        await expect(heading).toBeFocused()
        await expect(heading).toBeInViewport()
        await activate(toggle)
        await expect(toggle).toHaveAttribute('aria-expanded', 'false')
        await expect(link).toHaveCount(0)
      }
    } finally { await context.close() }
  })
}
