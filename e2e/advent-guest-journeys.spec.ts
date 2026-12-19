import { test, expect } from './fixtures'
import { seedNecessaryConsent } from './helpers/storage'

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  const mobile = viewport.width === 390
  test.describe(`Advent guest journeys at ${viewport.width}px`, () => {
    test.use({ viewport, hasTouch: mobile, reducedMotion: 'reduce', locale: 'ru-RU' })

    test.beforeEach(async ({ page }) => {
      await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'))
      await page.addInitScript(seedNecessaryConsent)
      await page.addInitScript(() => localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({
        version: 1, mode: 'explicit', locale: 'ru',
      })))
    })

    test('@smoke opens the home promo gift on its first activation and after it is already opened (#3621)', async ({ page }) => {
      for (let attempt = 0; attempt < 2; attempt++) {
        await page.goto('/')
        const cta = page.getByTestId('home-advent-cta')
        await expect(cta).toHaveAccessibleName('Открыть дверцу дня')
        if (mobile) await cta.tap()
        else await cta.press('Enter')
        const sheet = page.getByTestId('advent-door-sheet-5')
        await expect(sheet).toBeVisible()
        await page.getByTestId('bottom-sheet-panel').getByRole('button', { name: 'Закрыть', exact: true }).click()
        await expect(sheet).toBeHidden()
        await expect(page.getByTestId('advent-door-5')).toBeVisible()
      }
    })

    test('@smoke retains the unfinished selfcheck, then restores title and actions without celebration after reload (#3690 #3691)', async ({ page }) => {
      await page.goto('/advent')
      const door = page.getByTestId('advent-door-5')
      const sheet = page.getByTestId('advent-door-sheet-5')
      const first = sheet.getByTestId('advent-selfcheck-item-0')
      const second = sheet.getByTestId('advent-selfcheck-item-1')
      await door.click()
      if (mobile) {
        await first.tap()
        await second.tap()
      } else {
        await first.scrollIntoViewIfNeeded()
        await first.focus()
        const before = await first.evaluate(node => node.getBoundingClientRect().top)
        await first.press('Space')
        await expect(first).toHaveAttribute('aria-checked', 'true')
        expect(await first.evaluate(node => node.getBoundingClientRect().top)).toBeCloseTo(before, 0)
        await second.press('Enter')
      }
      await expect(sheet.getByText('Отмечено: 2 из 10')).toBeVisible()
      if (mobile) await page.getByTestId('bottom-sheet-panel').getByRole('button', { name: 'Закрыть', exact: true }).click()
      else await page.keyboard.press('Escape')
      await expect(sheet).toBeHidden()
      await door.click()
      await expect(first).toHaveAttribute('aria-checked', 'true')
      await expect(second).toHaveAttribute('aria-checked', 'true')
      await expect(sheet.getByText('Отмечено: 2 из 10')).toBeVisible()
      // A shared-content door still keeps separate drafts for the user's selected calendar.
      await page.evaluate(() => localStorage.setItem('advent-region-storage', JSON.stringify({ state: { region: 'pl' }, version: 0 })))
      await page.reload()
      // #4076: the history entry keeps ?day=5, so reload restores the open sheet without a new door press.
      await expect(sheet).toBeVisible()
      await expect(first).toHaveAttribute('aria-checked', 'false')
      await expect(second).toHaveAttribute('aria-checked', 'false')
      await expect(sheet.getByText('Отмечено: 0 из 10')).toBeVisible()
      await page.evaluate(() => localStorage.setItem('advent-region-storage', JSON.stringify({ state: { region: 'by' }, version: 0 })))
      await page.reload()
      // #4076: the history entry keeps ?day=5, so reload restores the open sheet without a new door press.
      await expect(sheet).toBeVisible()
      await expect(sheet.getByText('Отмечено: 2 из 10')).toBeVisible()
      await sheet.getByTestId('advent-selfcheck-submit').click()
      const result = sheet.getByTestId('advent-selfcheck-result')
      const medal = result.getByTestId('advent-title-medal-title')
      await expect(medal).toBeVisible()
      const title = await medal.innerText()
      await expect(result.getByTestId('advent-selfcheck-share')).toBeVisible()
      await page.reload()
      // #4076: the history entry keeps ?day=5, so reload restores the open sheet without a new door press.
      await expect(sheet).toBeVisible()
      await expect(medal).toHaveText(title)
      await expect(result.getByTestId('advent-selfcheck-share')).toBeVisible()
      await expect(result.getByTestId('advent-selfcheck-download')).toBeVisible()
      await expect(result.getByTestId('advent-selfcheck-celebration')).toHaveCount(0)
    })

    test('reopens the latest story ending and lets legacy completions choose again (#3867)', async ({ page }) => {
      await page.clock.setFixedTime(new Date('2026-12-10T12:00:00+01:00'))
      const progressKey = 'advent-progress-storage'
      const endingKey = 'advent-story-ending:guest:2026:10:by'
      await page.addInitScript(() => localStorage.setItem('advent-region-storage', JSON.stringify({
        state: { region: 'by' }, version: 0,
      })))
      const target = '/advent?day=10'
      const sheet = page.getByTestId('advent-door-sheet-10')
      const pick = async (choice: number) => {
        const action = sheet.getByTestId(`advent-story-choice-${choice}`)
        if (mobile) await action.tap()
        else await action.press('Enter')
      }

      await page.goto(target)
      await pick(0)
      await pick(0)
      await expect(sheet.getByTestId('advent-story-scene-endingTable')).toBeVisible()
      await expect(sheet.getByTestId('advent-guest-solved')).toBeVisible()
      const readCredit = () => page.evaluate(key => localStorage.getItem(key), progressKey)
      await expect.poll(readCredit).toContain('"tasksDone":{"10"')
      const credit = await readCredit()
      await page.reload()
      await expect(sheet.getByTestId('advent-story-scene-endingTable')).toBeVisible()
      await expect(sheet.getByTestId('advent-story-celebration')).toHaveCount(0)

      await sheet.getByTestId('advent-story-again').click()
      await pick(0)
      await pick(1)
      await expect(sheet.getByTestId('advent-story-scene-endingYard')).toBeVisible()
      await page.getByTestId('bottom-sheet-panel').getByRole('button', { name: 'Закрыть', exact: true }).click()
      await expect(sheet).toBeHidden()
      await expect(page.getByTestId('advent-door-11')).toBeDisabled()
      await page.getByTestId('advent-door-10').click()
      await expect(sheet.getByTestId('advent-story-scene-endingYard')).toBeVisible()
      await expect(sheet.getByTestId('advent-story-again')).toBeVisible()
      expect(await page.evaluate(key => localStorage.getItem(key), progressKey)).toBe(credit)

      await page.evaluate(key => localStorage.removeItem(key), endingKey)
      await page.goto(target)
      await expect(sheet.getByTestId('advent-story-choice-0')).toBeVisible()
      await expect(sheet.getByTestId('advent-guest-solved')).toBeVisible()
      await expect(sheet.getByTestId('advent-story-scene-endingYard')).toHaveCount(0)
      expect(await page.evaluate(key => localStorage.getItem(key), progressKey)).toBe(credit)
    })

    test('copies the explicitly shared progress as text and leaves the calendar URL free of personal state (#3704)', async ({ page }) => {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'share', { configurable: true, value: undefined })
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: { writeText: async (value: string) => { sessionStorage.setItem('test-advent-copy', value) } },
        })
      })
      await page.goto('/advent')
      await page.getByTestId('advent-door-5').click()
      await page.getByTestId('bottom-sheet-panel').getByRole('button', { name: 'Закрыть', exact: true }).click()
      if (mobile) await page.getByTestId('advent-dock-open').click()
      const progressPanel = mobile ? page.getByTestId('advent-dock-sheet') : page
      const actions = progressPanel.getByTestId('advent-share-card')
      await actions.getByRole('button', { name: 'Поделиться прогрессом', exact: true }).click()
      await expect(actions.getByText('Прогресс и ссылка скопированы')).toBeVisible()
      const copied = await page.evaluate(() => sessionStorage.getItem('test-advent-copy'))
      const [progress, link] = copied?.split('\n') ?? []
      expect(progress).toContain('Открыто 1 из 24')
      const url = new URL(link)
      expect(url.pathname).toBe('/advent')
      expect([...url.searchParams.keys()].sort()).toEqual(['utm_campaign', 'utm_medium', 'utm_source'])
      expect(url.searchParams.get('utm_campaign')).toBe('advent_2026_progress')
    })
  })
}
