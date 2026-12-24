import { expect, test } from '@playwright/test'
import { waitForMoreSheetController, waitForRuntimeHeader } from './helpers/chrome'
import { FALLBACK_TRAVEL_ID, FALLBACK_TRAVEL_SLUG, mockFallbackTravelDetails, preacceptCookies } from './helpers/navigation'
import type { OfflinePackageManifest } from '../services/offline/types'
import { viewportProfile } from './helpers/mobileProfile'

test.use({ storageState: { cookies: [], origins: [] }, locale: 'ru-RU' })

for (const width of [390, 1440]) {
  const mobile = width === 390
  test.describe(`guest offline library at ${width}px`, () => {
    test.use(viewportProfile({ width, height: 844 }, mobile))

    test('open from the menu, filter local packages and open from a saved copy (#3628 #3655)', async ({ page }) => {
      await preacceptCookies(page)
      await mockFallbackTravelDetails(page)
      const route = `/travels/${FALLBACK_TRAVEL_SLUG}`
      await page.addInitScript(({ travelId, travelRoute }) => {
        if (localStorage.getItem('offline-library-qa-fixture')) return
        const base = {
          schemaVersion: 1, authScope: 'public', status: 'ready', pinned: true,
          includePhotos: false, assetCount: 0, etag: null, updatedAt: null,
          savedAt: Date.now(), lastOpenedAt: Date.now(),
        } as const
        const manifests: OfflinePackageManifest[] = [
          { ...base, key: `travel:${travelId}`, type: 'travel', sourceId: String(travelId), route: travelRoute, title: 'E2E stable travel details', bytes: 1024 },
          { ...base, key: 'quest:qa-library', type: 'quest', sourceId: 'qa-library', route: '/quests', title: 'QA library quest', bytes: 1024 },
        ]
        localStorage.setItem('offline-catalog:manifest:v1', JSON.stringify(manifests))
        localStorage.setItem('offline-library-qa-fixture', '1')
      }, { travelId: FALLBACK_TRAVEL_ID, travelRoute: route })
      await page.goto('/search', { waitUntil: 'domcontentloaded' })
      await waitForRuntimeHeader(page)

      if (mobile) {
        await waitForMoreSheetController(page)
        await page.getByTestId('mobile-menu-open').tap()
        await page.getByTestId('footer-more-item-offline').tap()
      } else {
        await page.getByTestId('account-menu-anchor').press('Enter')
        const entry = page.getByRole('link', { name: 'Офлайн-материалы', exact: true })
        await expect(entry).toHaveAttribute('href', '/offline')
        // The account dialog owns the first focus until the visitor moves it.
        // Walk there with real Tab events instead of injecting focus via locator.press.
        for (let step = 0; step < 24 && !(await entry.evaluate((link) => document.activeElement === link)); step++) {
          await page.keyboard.press('Tab')
        }
        await expect(entry).toBeFocused()
        await page.keyboard.press('Enter')
      }

      await expect(page).toHaveURL(/\/offline$/)
      const summary = page.getByTestId('offline-active-filter-summary')
      await expect(summary).toHaveText(/^2 объекта · 2 КБ$/)
      const main = page.getByRole('main')
      await expect(main).toHaveCount(1)
      await expect(main.getByRole('heading', { level: 1 })).toHaveCount(1)
      const skipMain = page.locator('a[data-skip-link][href="#route-main-content"]')
      await skipMain.focus()
      await skipMain.press('Enter')
      await expect(main).toHaveAttribute('id', 'route-main-content')
      await expect(main).toBeFocused()
      for (const [key, title] of [
        [`travel:${FALLBACK_TRAVEL_ID}`, 'E2E stable travel details'],
        ['quest:qa-library', 'QA library quest'],
      ]) {
        await expect(main.getByRole('button', { name: `Открыть: ${title}`, exact: true })).toBeVisible()
        await expect(main.getByRole('button', { name: `Обновить: ${title}`, exact: true })).toBeVisible()
        // A ready package keeps removal in its «⋯» sheet: two buttons plus the menu fit one row.
        await main.getByTestId(`offline-more-${key}`).click()
        const remove = page.getByRole('button', { name: `Удалить: ${title}`, exact: true })
        await expect(remove).toBeVisible()
        await page.keyboard.press('Escape')
        await expect(remove).toBeHidden()
      }
      await page.getByRole('button', { name: 'Карты', exact: true }).click()
      await expect(summary).toHaveText(/^0 объектов · 0 Б$/)
      await expect(page.getByText('В этой категории нет офлайн-материалов', { exact: true })).toBeVisible()
      // The total is not filtered: web states the accounted volume of its own copies (#4104).
      await expect(page.getByText('Учтённый объём копий: 2 КБ (оценка)', { exact: true })).toBeVisible()
      await page.getByRole('button', { name: 'Квесты', exact: true }).click()
      await expect(summary).toHaveText(/^1 объект · 1 КБ$/)
      await expect(page.getByText('QA library quest', { exact: true })).toBeVisible()
      await page.getByRole('button', { name: 'Все', exact: true }).click()
      await expect(summary).toHaveText(/^2 объекта · 2 КБ$/)

      await page.goto(route, { waitUntil: 'domcontentloaded' })
      const saved = page.getByTestId('offline-save-chip')
      // #4181: the fixture package has includePhotos=false, so the status must say photos are not saved.
      await expect(saved).toHaveAttribute('aria-label', 'Сохранено офлайн · Фото не сохранены', { timeout: 60_000 })
      // The hero facts swap in under an inert transition layer; `press` does not wait for it.
      await expect.poll(() => saved.evaluate((chip) => !chip.closest('[inert]'))).toBe(true)
      if (mobile) await saved.tap()
      else await saved.press('Enter')
      const library = page.getByTestId('offline-save-open-library')
      await expect(library).toHaveAccessibleName('Офлайн-материалы')
      if (mobile) await library.tap()
      else await library.press('Enter')
      await expect(page).toHaveURL(/\/offline$/)
      await expect(page.getByTestId(`offline-item-travel:${FALLBACK_TRAVEL_ID}`)).toContainText('Нужна открытая вкладка') // #4104: web copy lives only while the tab stays open
    })
  })
}
