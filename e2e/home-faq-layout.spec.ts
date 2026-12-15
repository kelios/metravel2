import { test, expect } from './fixtures'
import { viewportProfile } from './helpers/mobileProfile'
import { preacceptCookies } from './helpers/navigation'

const slotSelector = '[data-home-runtime-layout] [style*="var(--home-gap-faq)"]'

declare global {
  interface Window {
    homeFaqShifts?: { time: number; value: number; attributed: boolean }[]
  }
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) {
  test.describe(`home FAQ layout at ${viewport.width}px (#3913)`, () => {
    test.use(viewportProfile(viewport, viewport.width === 390))

    test('reserves its height until the questions load and expand', async ({ page }, testInfo) => {
      await preacceptCookies(page)
      await page.addInitScript(selector => {
        if (!PerformanceObserver.supportedEntryTypes.includes('layout-shift')) return
        const shifts: NonNullable<Window['homeFaqShifts']> = []
        window.homeFaqShifts = shifts
        new PerformanceObserver(entries => {
          for (const raw of entries.getEntries()) {
            const entry = raw as PerformanceEntry & { value: number; hadRecentInput: boolean; sources: { node: Node | null }[] }
            if (entry.hadRecentInput) continue
            const slot = document.querySelector(selector)
            const attributed = entry.sources.some(({ node }) => !!node && Boolean(
              slot?.contains(node) || slot?.nextElementSibling?.contains(node),
            ))
            shifts.push({ time: entry.startTime, value: entry.value, attributed })
          }
        }).observe({ type: 'layout-shift', buffered: true })
      }, slotSelector)

      await page.goto('/', { waitUntil: 'domcontentloaded' })
      const slot = page.locator(slotSelector)
      const faq = page.getByTestId('home-faq')
      await expect(slot).toBeAttached()
      await expect(slot).toHaveCSS('min-height', viewport.width === 390 ? '748px' : '922px')
      await expect(faq).toHaveCount(0)

      const before = await slot.evaluate(async node => {
        const scroller = node.closest('[data-home-runtime-layout]')
        if (!scroller) throw new Error('Home scroll region is missing')
        for (let step = 0; step < 32; step += 1) {
          const top = node.getBoundingClientRect().top
          if (top < innerHeight * 1.15) break
          scroller.scrollTop += Math.min(innerHeight * 0.6, top - innerHeight * 1.12)
          await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
        }
        return {
          height: node.getBoundingClientRect().height,
          mark: performance.now(),
          pending: node.querySelector('[data-testid="home-faq"]') === null,
        }
      })
      expect(before.pending, 'the measured first frame contains the FAQ fallback').toBe(true)
      await slot.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }))
      await expect(faq.getByRole('heading', { level: 2 })).toBeVisible()
      const after = await slot.evaluate(async node => {
        await document.fonts.ready
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
        return { height: node.getBoundingClientRect().height, shifts: window.homeFaqShifts ?? [] }
      })
      expect(Math.abs(after.height - before.height)).toBeLessThanOrEqual(2)
      const measured = after.shifts.filter(shift => shift.time >= before.mark)
      await testInfo.attach('faq-layout-shifts', { body: JSON.stringify(measured), contentType: 'application/json' })
      expect(measured.filter(shift => shift.attributed).reduce((sum, shift) => sum + shift.value, 0)).toBeLessThanOrEqual(0.005)

      const nextQuestion = faq.getByRole('button').nth(1)
      await nextQuestion.focus()
      await page.keyboard.press('Enter')
      await expect(nextQuestion).toHaveAttribute('aria-expanded', 'true')
    })
  })
}
