import { test, expect } from './fixtures'
import { ensureAuthedStorageFallback, mockFakeAuthApis } from './helpers/auth'
import {
  FALLBACK_TRAVEL_ID,
  FALLBACK_TRAVEL_SLUG,
  gotoWithRetry,
  mockFallbackTravelDetails,
  preacceptCookies,
} from './helpers/navigation'
import {
  HERO_FAVORITE_VIEWPORTS,
  expectGuestFavoriteToggle,
  expectTravelFavoriteAction,
  expectHeroSwipeAdvances,
  expectSsgHandoffActive,
  heroFavoriteButton,
  injectSsgTravelHero,
} from './helpers/travelHeroFavorite'

/**
 * #3022: подписанное сохранение независимо от слоёв SSG-галереи.
 * Детерминированно: мок статьи и вставка SSG-hero в документ.
 */
const TRAVEL_PATH = `/travels/${FALLBACK_TRAVEL_SLUG}`
const ANON_STATE = { cookies: [], origins: [] }

test.describe('Travel details hero favorite (#3022)', () => {
  test.use({ storageState: ANON_STATE })

  for (const viewport of HERO_FAVORITE_VIEWPORTS) {
    test.describe(viewport.name, () => {
      test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width: viewport.width, height: viewport.height })
        await preacceptCookies(page)
        await mockFallbackTravelDetails(page)
        await injectSsgTravelHero(page, TRAVEL_PATH)
      })

      test('guest: toggles locally and explicitly chooses registration for sync', async ({ page }) => {
        await gotoWithRetry(page, TRAVEL_PATH)
        await expectSsgHandoffActive(page)
        await expectTravelFavoriteAction(page, { initialViewport: viewport.isMobile })

        // #5470: the transient legacy toast fired synchronously before routing
        // and could cover the registration password even if it had disappeared
        // by the time the destination loaded. Keep a test-only receipt across
        // a possible same-origin document navigation, not just a final snapshot.
        const toastReceipt = 'e2e-5470-favorite-auth-toast-count'
        await page.evaluate((key) => {
          sessionStorage.setItem(key, '0')
          window.addEventListener('metravel:toast', (event) => {
            const toast = (event as CustomEvent<{ text1?: string }>).detail
            if (toast?.text1 === 'Войдите, чтобы сохранять маршруты') {
              sessionStorage.setItem(key, String(Number(sessionStorage.getItem(key) || '0') + 1))
            }
          })
        }, toastReceipt)
        await expectGuestFavoriteToggle(page, TRAVEL_PATH)

        // Save once more for sync. Only the separate CTA opens the auth choice.
        await heroFavoriteButton(page).click()
        await expect(page.getByRole('status').getByText('Сохранено на этом устройстве', { exact: true })).toBeVisible()
        await page.getByTestId('travel-guest-route-auth').click()
        await expect(page).toHaveURL((url) => url.pathname === '/login' &&
          url.searchParams.get('choose') === '1' && url.searchParams.get('intent') === 'favorite' &&
          url.searchParams.get('redirect') === TRAVEL_PATH)
        await page.getByTestId('article-auth-choice-register').click()
        await expect(page).toHaveURL((url) => url.pathname === '/registration' &&
          url.searchParams.get('intent') === 'favorite' && url.searchParams.get('redirect') === TRAVEL_PATH)
        await expect(page.getByTestId('registration-subtitle')).toHaveText(
          'Аккаунт бесплатный: избранное видно на карте и на всех ваших устройствах.',
        )
        const password = page.getByTestId('registration-scroll-view').locator('input[autocomplete="new-password"]')
        await expect(password).toBeVisible()
        // Playwright's ordinary click detects an overlay intercepting the field.
        // No real credentials, submission, or server mutation is needed.
        const unobstructed = await password.evaluate((input) => {
          const box = input.getBoundingClientRect()
          return document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2) === input
        })
        expect(unobstructed).toBe(true)
        await password.click()
        await expect(password).toBeFocused()
        expect(await page.evaluate((key) => sessionStorage.getItem(key), toastReceipt)).toBe('0')
      })

      test('signed in: action marks favorite, toast undo unmarks it', async ({ page }) => {
        const calls: string[] = []
        await ensureAuthedStorageFallback(page)
        await mockFakeAuthApis(page)
        await page.route('**/api/user/*/favorite-travels/**', (route) =>
          route.request().method() === 'GET'
            ? route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
            : route.fallback(),
        )
        await page.route(/\/api\/travels\/\d+\/(un)?mark-as-favorite\//, async (route) => {
          const { pathname } = new URL(route.request().url())
          calls.push(`${route.request().method()} ${pathname}`)
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ favorite: !pathname.includes('unmark') }),
          })
        })

        await gotoWithRetry(page, TRAVEL_PATH)
        await expectSsgHandoffActive(page)
        await expectTravelFavoriteAction(page)

        await heroFavoriteButton(page).click()
        await expect.poll(() => calls).toContain(`PATCH /api/travels/${FALLBACK_TRAVEL_ID}/mark-as-favorite/`)
        const undo = page.getByRole('button', { name: 'Отменить', exact: true })
        await expect(undo).toBeVisible({ timeout: 10_000 })

        await undo.click()
        await expect.poll(() => calls).toContain(`PATCH /api/travels/${FALLBACK_TRAVEL_ID}/unmark-as-favorite/`)
      })

      if (viewport.isMobile) {
        test('swipe still pages the gallery and favorite remains accessible', async ({ page }) => {
          await gotoWithRetry(page, TRAVEL_PATH)
          await expectSsgHandoffActive(page)
          await expectHeroSwipeAdvances(page)
          await expectTravelFavoriteAction(page)
        })
      }
    })
  }
})
