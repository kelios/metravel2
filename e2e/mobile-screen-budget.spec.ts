import type { Locator, Page } from '@playwright/test'

import { expect, test } from './fixtures'
import { prepareMobileScreenBudgetAuth } from './helpers/mobileScreenBudgetAuth'
import {
  MOBILE_SCREEN_BUDGET,
  MOBILE_VIEWPORTS,
  SCREENS,
  type ScreenDef,
  measureEmptyCtaDockGap,
  measureScreenAllCombos,
  printResultsTable,
  resolveScreenTarget,
  sampleDarkBottomColor,
  seedTheme,
  assertWithinBudget,
} from './helpers/mobileScreenBudget'
import { preacceptCookies } from './helpers/navigation'

/**
 * #2094: замер мобильного бюджета экрана — все 13 экранов без мутации
 * бэкенда и экран прохождения квеста в трёх состояниях (#2147, гостем;
 * `/trips/plan/:id` со своей тестовой поездкой живёт отдельно в
 * `mobile-screen-budget-trip-plan.live.spec.ts`, тот же набор метрик и общий
 * JSON). Дефолтный suite — этот файл НЕ входит ни в `LIVE_CONTRACT_SPECS`,
 * ни в `PRODUCTION_SMOKE_SPECS` (`scripts/e2e-suite-classification.js`), это
 * и есть контракт «дефолтный прогон не мутирует бэкенд, но видит все
 * экраны». Публичная подмножина повторяется в
 * `mobile-screen-budget-production-smoke.spec.ts` против прода.
 *
 * Один тест = один экран = одна навигация, все 4 комбинации (390×844 и
 * 402×874 × light/dark) снимаются поверх неё (`measureScreenAllCombos`) —
 * было 52 теста по ~9 с (7,9 мин на одном воркере), стало 13.
 *
 * Авторизованные экраны явно получают fixture-сессию и согласованные private
 * API данные: дефолтный regression работает с E2E_AUTH_MODE=guest, без логинов
 * и зависимости от состояния аккаунта. Гостевые квесты остаются гостевыми.
 */

async function measureScreen(page: Page, screen: ScreenDef): Promise<void> {
  const target = await resolveScreenTarget(page, screen)
  await measureScreenAllCombos(page, {
    screenKey: screen.key,
    path: target.path,
    title: target.title,
    viewports: screen.viewports ?? MOBILE_VIEWPORTS,
    ctaTestId: screen.ctaTestId,
    budget: MOBILE_SCREEN_BUDGET[screen.key],
    prepare: screen.prepare,
  })
}

test.describe('Mobile screen budget (#2094)', () => {
  test('dark bottom rejects a white underlay behind the unchanged dock @ 390x844', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await preacceptCookies(page)
    await seedTheme(page, 'dark')
    await page.goto('/')
    const dock = page.getByTestId('footer-dock-wrapper')
    await expect(dock).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    const natural = await sampleDarkBottomColor(page)
    expect(natural.matchesThemeBackground, JSON.stringify(natural)).toBe(true)
    const frostBackground = await dock.evaluate((el) => getComputedStyle(el).backgroundColor)
    const previous = await dock.evaluate((el) => {
      if (!el.parentElement) throw new Error('Dock underlay owner missing')
      const old = el.parentElement.style.backgroundColor
      el.parentElement.style.backgroundColor = '#fff'
      return old
    })
    try {
      const injected = await sampleDarkBottomColor(page)
      expect(await dock.evaluate((el) => getComputedStyle(el).backgroundColor), 'frost panel CSS stays unchanged').toBe(frostBackground)
      console.log('[mobile-screen-budget] injected white underlay', JSON.stringify(injected))
      expect(injected.matchesThemeBackground, 'the same pixel gate must reject an actual white underlay').toBe(false)
      expect(injected.failures.length).toBeGreaterThan(0)
      // Isolate the injected color metric through the production budget assertion.
      const budget = MOBILE_SCREEN_BUDGET.home
      expect(assertWithinBudget({
        screen: 'home', path: '/', viewport: '390x844', theme: 'dark',
        firstContentTopRatio: null, pinnedChromeRatio: null,
        titleOccurrences: 0, searchboxCount: budget.searchboxCountExpected,
        ctaOccluded: null, darkBottomMatchesTheme: injected.matchesThemeBackground,
        unlabeledInteractive: 0, emptyCtaDockGap: null, brandRowVisible: budget.brandRowExpected,
      }, budget)).toEqual(['home @ 390x844/dark: darkBottomMatchesTheme было true, стало false'])
    } finally {
      await dock.evaluate((el, old) => {
        if (el.parentElement) el.parentElement.style.backgroundColor = old
      }, previous)
    }
    expect((await sampleDarkBottomColor(page)).matchesThemeBackground, 'control restored').toBe(true)
  })
  test('search dark underlay measures actual card scroll bottom and restores its position', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await preacceptCookies(page)
    await seedTheme(page, 'dark')
    await page.goto('/search')
    const owner = page.getByTestId('cards-scroll-container').getByTestId('right-column-scrollview')
    await expect(owner).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await expect.poll(() => owner.evaluate(el => el.scrollHeight - el.clientHeight)).toBeGreaterThan(80)
    const initial = await owner.evaluate(el => { el.scrollTop = 80; return el.scrollTop })
    expect(initial).toBe(80)
    const natural = await sampleDarkBottomColor(page)
    expect(natural.matchesThemeBackground, JSON.stringify(natural)).toBe(true)
    expect(await owner.evaluate(el => el.scrollTop)).toBe(initial)
    const dock = page.getByTestId('footer-dock-wrapper')
    const previous = await dock.evaluate(el => {
      if (!el.parentElement) throw new Error('Dock underlay owner missing')
      const old = el.parentElement.style.backgroundColor
      el.parentElement.style.backgroundColor = '#fff'
      return old
    })
    try {
      const injected = await sampleDarkBottomColor(page)
      expect(injected.matchesThemeBackground, 'actual card-bottom sampler must reject white underlay').toBe(false)
      expect(injected.failures.length).toBeGreaterThan(0)
      expect(await owner.evaluate(el => el.scrollTop)).toBe(initial)
    } finally {
      await dock.evaluate((el, old) => { if (el.parentElement) el.parentElement.style.backgroundColor = old }, previous)
    }
    expect((await sampleDarkBottomColor(page)).matchesThemeBackground, 'restored underlay').toBe(true)
    expect(await owner.evaluate(el => el.scrollTop)).toBe(initial)
  })

  for (const screen of SCREENS.filter((s) => !s.guest)) {
    test(screen.key, async ({ page }) => {
      if (screen.requiresAuth) await prepareMobileScreenBudgetAuth(page)
      await measureScreen(page, screen)
    })
  }

  // #2147: экран прохождения квеста — гостем даже в авторизованном прогоне
  // (`E2E_AUTH_MODE=required`): вошедшему тот же адрес отдаёт экран согласия.
  test.describe('guest', () => {
    test.use({ storageState: { cookies: [], origins: [] } })
    for (const screen of SCREENS.filter((s) => s.guest)) {
      test(screen.key, async ({ page }) => {
        // Состояние доводится действием и повторяется после перезагрузки при
        // смене темы (на вложенном экране нет живого переключателя) — две
        // полные загрузки квеста не укладываются в стандартные 120 с.
        test.setTimeout(240_000)
        await measureScreen(page, screen)
      })
    }
  })

  // #2104: пустая вкладка профиля — компактная заглушка `ui/EmptyState`, кнопка
  // «Создать маршрут» целиком выше дока без прокрутки. Пустой опубликованный
  // срез и начальные счётчики задаём одной согласованной fixture.
  for (const viewport of MOBILE_VIEWPORTS) {
    test(`profile empty tab CTA above dock @ ${viewport.name}`, async ({ page }) => {
      await prepareMobileScreenBudgetAuth(page, { emptyPublished: true })
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      await page.goto('/profile')
      const publishedTab = page.getByRole('tab', { name: /Опубл/ }).first()
      await expect(publishedTab, 'профиль открыт гостем — нет веб-сессии на этом origin').toBeVisible({ timeout: 60_000 })
      await publishedTab.click()
      const cta = page.locator('[data-testid="empty-state-action"]').first()
      await expect(cta).toBeVisible()
      const gap = await measureEmptyCtaDockGap(page)
      console.log(`[mobile-screen-budget] profile-published-empty @ ${viewport.name}: emptyCtaDockGap=${gap}`)
      expect(gap, 'низ кнопки заглушки над доком без прокрутки').not.toBeNull()
      expect(gap as number).toBeGreaterThanOrEqual(0)
    })
  }

  // #2141: узкий экран 320×640. До правки вкладки профиля шли desktop-веткой
  // (по одной в строку, tablist 464 px), быстрые действия — отдельным рядом, и
  // заголовок заглушки стоял на 909 px (прод 04.10.2026, зазор кнопки −497).
  test('profile empty tab fits the first screen @ 320x640', async ({ page }) => {
    await prepareMobileScreenBudgetAuth(page, { emptyPublished: true })
    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto('/profile')
    const publishedTab = page.getByRole('tab', { name: /Опубл/ }).first()
    await expect(publishedTab, 'профиль открыт гостем — нет веб-сессии на этом origin').toBeVisible({ timeout: 60_000 })
    await publishedTab.click()
    const cta = page.locator('[data-testid="empty-state-action"]').first()
    await expect(cta).toBeVisible()
    const tablistHeight = await page.locator('[role="tablist"]').first().evaluate((el) => el.getBoundingClientRect().height)
    const gap = await measureEmptyCtaDockGap(page)
    console.log(`[mobile-screen-budget] profile-published-empty @ 320x640: tablistHeight=${Math.round(tablistHeight)} emptyCtaDockGap=${gap}`)
    await test.info().attach('profile-empty-320', { body: await page.screenshot(), contentType: 'image/png' })
    expect(tablistHeight, 'вкладки профиля одной строкой, а не столбиком').toBeLessThan(100)
    expect(gap, 'низ кнопки заглушки над доком без прокрутки').not.toBeNull()
    expect(gap as number).toBeGreaterThanOrEqual(0)
  })

  test('compact profile filter toggle preserves active search and sort without a default extra row', async ({ page }) => {
    await prepareMobileScreenBudgetAuth(page)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/profile')
    const toggle = page.getByTestId('profile-travel-filter-toggle')
    await expect(toggle).toBeVisible()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    const search = page.getByRole('searchbox', { name: 'Поиск по названию' })
    await expect(search).toHaveCount(0)
    const tablist = page.getByRole('tablist').first()
    const railHeight = (await tablist.boundingBox())!.height
    expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    expect((await toggle.boundingBox())!.width).toBeGreaterThanOrEqual(44)
    await toggle.press('Enter')
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(search).toBeVisible()
    await search.fill('Прогулка')
    await page.getByRole('button', { name: 'Недавно изменённые', exact: true }).click()
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(search).toHaveCount(0)
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    expect((await tablist.boundingBox())!.height).toBe(railHeight)
    await toggle.click()
    await expect(search).toHaveValue('Прогулка')
    await expect(page.getByRole('button', { name: 'Сначала недавно изменённые. Вернуть обычный порядок' })).toBeVisible()
    await page.getByRole('button', { name: 'Сбросить', exact: true }).click()
    await expect(search).toHaveValue('')
    await toggle.click()
    await expect(search).toHaveCount(0)
  })

  // #2114: /trips/my без сдвигов при подгрузке данных — блок «Обновления по
  // поездкам» монтируется под устоявшимся списком, счётчики сегментов держат слот.
  // Прод до правки: 390 — 0,027; 800 — 0,035–0,045; 1024 — 0,045 (источник
  // `my-trips-updates`). CLS считается с начала навигации, ответы fixture удерживаются до первого кадра.
  for (const viewport of [
    { name: '390x844', width: 390, height: 844 },
    { name: '800x1024', width: 800, height: 1024 },
    { name: '1024x768', width: 1024, height: 768 },
  ]) {
    test(`trips-my CLS while data loads @ ${viewport.name}`, async ({ page }) => {
      let releaseTripLists = () => {}
      const tripListsHeld = new Promise<void>((resolve) => { releaseTripLists = resolve })
      await prepareMobileScreenBudgetAuth(page, { beforeTripListsResponse: () => tripListsHeld })
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      await page.addInitScript(() => {
        type Shift = { hadRecentInput: boolean; value: number; sources?: Array<{ node?: Element; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }> }
        const w = window as unknown as { __mtCls: number; __mtShifts: string[] }
        w.__mtCls = 0
        w.__mtShifts = []
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as unknown as Shift[]) {
            if (entry.hadRecentInput) continue
            w.__mtCls += entry.value
            const sources = (entry.sources ?? [])
              .slice(0, 3)
              .map((src) => `${src.node?.getAttribute?.('data-testid') ?? src.node?.nodeName ?? '?'}:${JSON.stringify(src.previousRect)}>${JSON.stringify(src.currentRect)}`)
            w.__mtShifts.push(`${entry.value.toFixed(4)} ${sources.join(' ')}`)
          }
        }).observe({ type: 'layout-shift', buffered: true })
      })
      try {
        await page.goto('/trips/my')
        await expect(page.getByTestId('my-trips-segment-organized-count-pending')).toBeAttached()
        await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
        releaseTripLists()
        // Авторизованный fixture: 12 организуемых поездок, 3 участия и 2 заявки.
        // Гостю запросы выключены, блок монтируется сразу и CLS ≈ 0 — это не замер.
        // Невидимый резерв «(0)» (countPending) тоже текст — сначала он должен уйти.
        await expect(page.getByTestId('my-trips-segment-organized-count-pending')).toHaveCount(0, { timeout: 60_000 })
        await expect(page.getByTestId('my-trips-segment-organized')).toContainText('(12)', { timeout: 60_000 })
        await expect(page.getByTestId('my-trips-segment-participating')).toContainText('(3)')
        await expect(page.getByTestId('my-trips-segment-applications')).toContainText('(2)')
        await expect(page.getByTestId('my-trips-updates')).toBeVisible({ timeout: 60_000 })
        // Дать догрузиться уведомлениям и картинкам карточек.
        await page.waitForLoadState('networkidle').catch(() => null)
        const { cls, shifts } = await page.evaluate(() => {
          const w = window as unknown as { __mtCls: number; __mtShifts: string[] }
          return { cls: w.__mtCls, shifts: w.__mtShifts }
        })
        console.log(`[mobile-screen-budget] trips-my @ ${viewport.name}: cls=${cls.toFixed(4)} shifts=${JSON.stringify(shifts)}`)
        expect(cls).toBeLessThanOrEqual(0.05)
        // Механизм #2114 не вернулся: ни блок «Обновления», ни сегменты не сдвигаются
        // (до правки они и были источником; один порог 0,05 этого не отличал).
        expect(shifts.filter((line) => /my-trips-updates/.test(line))).toEqual([])
        // #2157: иконка сегмента «от планшета» стоит в разметке с первого кадра
        // (CHIP_LAYOUT + critical CSS) — появление иконки не расширяет чип и не сдвигает соседей.
        expect(shifts.filter((line) => /my-trips-segment-/.test(line))).toEqual([])
      } finally {
        releaseTripLists()
      }
    })
  }

  // #2176: вкладка «Маршруты» своего профиля — каркас списка стоит на месте
  // карточек. Прод до правки (05.10.2026): каркас был собран отдельно от сетки
  // (две плашки с `marginTop: 16`), и узел списка переезжал на 16 px вверх в
  // момент ответа API — CLS 0,017 на 320, 0,029 на 390, 0,007 на 1280.
  for (const viewport of [
    { name: '320x640', width: 320, height: 640 },
    { name: '390x844', width: 390, height: 844 },
    { name: '1280x900', width: 1280, height: 900 },
  ]) {
    test(`profile travels skeleton holds the cards' place @ ${viewport.name}`, async ({ page }) => {
      // The baseline skeleton reserves title + secondary metadata. A draft
      // without a supplied duration exercises that variant, not the optional
      // decision row covered by populated screen fixtures elsewhere.
      await prepareMobileScreenBudgetAuth(page, { profileTravelDurationDays: null })
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      await page.addInitScript(() => {
        type Shift = { hadRecentInput: boolean; value: number; sources?: Array<{ node?: Element; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }> }
        const w = window as unknown as { __mtShifts: string[] }
        w.__mtShifts = []
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as unknown as Shift[]) {
            if (entry.hadRecentInput) continue
            const sources = (entry.sources ?? []).map(
              (src) => `${src.node?.getAttribute?.('data-testid') ?? src.node?.nodeName ?? '?'}:${Math.round(src.previousRect.top)}>${Math.round(src.currentRect.top)}`,
            )
            w.__mtShifts.push(`${entry.value.toFixed(4)} ${sources.join(' ')}`)
          }
        }).observe({ type: 'layout-shift', buffered: true })
      })
      // Список придерживается, пока каркас не измерен: на быстрой сети он живёт ~200 мс.
      let releaseTravels = () => {}
      const travelsHeld = new Promise<void>((resolve) => {
        releaseTravels = resolve
      })
      await page.route(/\/api\/travels\/\?/, async (route) => {
        await travelsHeld
        await route.fallback()
      })
      const profileList = page.getByTestId('profile-travel-list')
      const rectOf = (target: Locator) =>
        target.first().evaluate((el) => {
          const { top, left, width, height } = el.getBoundingClientRect()
          return { top, left, width, height }
        })

      await page.goto('/profile')
      await expect(page.getByRole('tab', { name: /Опубл/ }).first(), 'профиль открыт гостем — нет веб-сессии на этом origin').toBeVisible({ timeout: 60_000 })
      await expect(page.getByTestId('profile-travel-grid-skeleton')).toBeVisible()
      const skeletonList = await rectOf(profileList)
      const skeletonCell = await rectOf(profileList.getByTestId('travel-list-item-skeleton'))

      releaseTravels()
      // Два черновика fixture гарантируют непустую вкладку «Маршруты».
      await expect(profileList.getByTestId('travel-card-link').first()).toBeVisible({ timeout: 60_000 })
      await expect(page.getByTestId('profile-travel-grid-skeleton')).toHaveCount(0)
      const cardLink = profileList.getByTestId('travel-card-link').first()
      await expect(cardLink).toHaveAccessibleName(/Статус: Черновик/)
      await expect(cardLink).toHaveAccessibleName(/Страны: Беларусь/)
      await expect(profileList.getByTestId('publication-status-icon').first()).toBeVisible()
      await expect(profileList.getByTestId('decision-meta')).toHaveCount(0)
      const list = await rectOf(profileList)
      const card = await rectOf(cardLink)
      const shifts = await page.evaluate(() => (window as unknown as { __mtShifts: string[] }).__mtShifts)
      console.log(
        `[mobile-screen-budget] profile-travels @ ${viewport.name}: skeletonTop=${Math.round(skeletonCell.top)} cardTop=${Math.round(card.top)} ` +
          `skeleton=${Math.round(skeletonCell.width)}x${Math.round(skeletonCell.height)} card=${Math.round(card.width)}x${Math.round(card.height)} shifts=${JSON.stringify(shifts)}`,
      )

      expect(Math.abs(list.top - skeletonList.top), 'верх списка не двигается при замене каркаса карточками').toBeLessThanOrEqual(0.5)
      expect(Math.abs(card.top - skeletonCell.top)).toBeLessThanOrEqual(0.5)
      expect(Math.abs(card.left - skeletonCell.left)).toBeLessThanOrEqual(0.5)
      expect(Math.abs(card.width - skeletonCell.width), 'ячейка каркаса — той же ширины, что карточка').toBeLessThanOrEqual(0.5)
      // Both slots are square; the asserted no-duration draft keeps the same
      // title + secondary metadata rows as the skeleton's baseline variant.
      expect(Math.abs(card.height - skeletonCell.height)).toBeLessThanOrEqual(6)
      // Узел списка один и тот же до и после ответа: его сдвиг браузер записал бы сюда.
      expect(shifts.filter((line) => /profile-travel-list/.test(line))).toEqual([])
    })
  }

  for (const viewport of [
    { name: '320x640', width: 320, height: 640 },
    { name: '390x844', width: 390, height: 844 },
    { name: '1280x900', width: 1280, height: 900 },
  ]) {
    test(`profile tabs have counters in their first frame without list-response shifts @ ${viewport.name}`, async ({ page }) => {
      await prepareMobileScreenBudgetAuth(page)
      await page.setViewportSize(viewport)
      await page.addInitScript(() => {
        type Shift = { hadRecentInput: boolean; sources?: Array<{ node?: Node }> }
        const state = window as unknown as { __profileTabs: { first: string[] | null; shifts: string[] } }
        state.__profileTabs = { first: null, shifts: [] }
        new MutationObserver(() => {
          if (state.__profileTabs.first !== null) return
          const tabs = Array.from(document.querySelectorAll('[role="tablist"] [role="tab"]'))
          if (tabs.some((tab) => tab.getAttribute('aria-label')?.startsWith('Черновики маршрутов'))) {
            state.__profileTabs.first = tabs.map((tab) => tab.getAttribute('aria-label') ?? '')
          }
        }).observe(document, { childList: true, subtree: true })
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as unknown as Shift[]) {
            if (entry.hadRecentInput) continue
            for (const source of entry.sources ?? []) {
              const element = source.node instanceof Element ? source.node : source.node?.parentElement
              const tab = element?.closest('[role="tab"]')
              if (tab) state.__profileTabs.shifts.push(tab.getAttribute('aria-label') ?? '')
            }
          }
        }).observe({ type: 'layout-shift', buffered: true })
      })
      const gates = ['travels', 'subscribers', 'subscriptions'].map((key) => {
        let release = () => {}
        const held = new Promise<void>((resolve) => { release = resolve })
        return { key, held, release }
      })
      const requestedLists = new Set<string>()
      await page.route(/\/api\/(?:travels|user\/(?:subscribers|subscriptions))\/(?:\?|$)/, async (route) => {
        const gate = gates.find(({ key }) => route.request().url().includes(`/${key}/`))
        if (gate) requestedLists.add(gate.key)
        await gate?.held
        await route.fallback()
      })
      const profileResponse = page.waitForResponse((response) => /\/api\/user\/\d+\/profile\/$/.test(response.url()) && response.ok())
      try {
        await page.goto('/profile')
        const profile = await (await profileResponse).json() as { tab_counters?: Record<string, number> | null }
        const counts = profile.tab_counters
        expect(counts, 'свой профиль должен отдавать tab_counters').toBeTruthy()
        await expect(page.getByRole('tab', { name: /^Черновики маршрутов/ })).toBeAttached()
        const first = await page.evaluate(() => (window as unknown as { __profileTabs: { first: string[] } }).__profileTabs.first)
        const countLabels = [
          ['travels', 'Маршруты'], ['published', 'Опубликованные маршруты'], ['drafts', 'Черновики маршрутов'],
          ['subscribers', 'Подписчики'], ['subscriptions', 'Подписки'],
        ] as const
        for (const [key, label] of countLabels) {
          const count = counts![key]
          expect(Number.isInteger(count), `tab_counters.${key} — целое число`).toBe(true)
          expect(count, `tab_counters.${key} — неотрицательный счётчик`).toBeGreaterThanOrEqual(0)
          expect(first).toContain(count > 0 ? `${label}: ${count}` : label)
        }
        const tabGeometry = () => page.locator('[role="tablist"] [role="tab"]').evaluateAll((tabs) => tabs.map((tab) =>
          [tab, ...tab.querySelectorAll('svg, [dir="auto"]')].map((node) => {
            const { x, y, width, height } = node.getBoundingClientRect()
            return { x, y, width, height }
          })
        ))
        await page.evaluate(() => document.fonts.ready)
        await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
        expect([...requestedLists].filter((key) => key !== 'travels'), 'списки подписок остаются ленивыми до открытия вкладки').toEqual([])
        for (const key of ['subscriptions', 'subscribers', 'travels']) {
          const label = countLabels.find(([countKey]) => countKey === key)![1]
          const count = counts![key]
          const tab = page.getByRole('tab', { name: count > 0 ? `${label}: ${count}` : label, exact: true })
          const response = page.waitForResponse((result) => {
            const url = new URL(result.url())
            if (!url.pathname.endsWith(`/api/${key === 'travels' ? '' : 'user/'}${key}/`) || !result.ok()) return false
            if (key !== 'travels') return url.searchParams.get('view') === 'compact' && url.searchParams.get('page') === '1'
            const where = JSON.parse(url.searchParams.get('where') || '{}') as Record<string, unknown>
            return where.user_id != null && where.publication_status == null && where.publish == null && where.moderation == null
          })
          await tab.click()
          await expect(tab).toHaveAttribute('aria-selected', 'true')
          await expect.poll(() => requestedLists.has(key)).toBe(true)
          await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
          const before = await tabGeometry()
          gates.find((gate) => gate.key === key)!.release()
          const listResponse = await response
          await listResponse.finished()
          if (key === 'travels') {
            await expect(page.getByTestId('profile-travel-grid-skeleton')).toHaveCount(0)
            for (const [countKey, label] of countLabels.slice(0, 3)) {
              const count = counts![countKey]
              await expect(page.getByRole('tab', { name: count > 0 ? `${label}: ${count}` : label, exact: true })).toBeAttached()
            }
          } else {
            const socialPage = await listResponse.json() as { count: number; next: string | null; results: unknown[] }
            expect(Array.isArray(socialPage.results), `${key} возвращает compact-страницу`).toBe(true)
            expect(socialPage.count, `${key} совпадает со счётчиком профиля`).toBe(counts![key])
            expect(socialPage.next, 'фикстура целиком помещается на первой странице').toBeNull()
            expect(socialPage.results.length).toBe(socialPage.count)
            await expect(page.getByRole('tab', { name: socialPage.count > 0 ? `${label}: ${socialPage.count}` : label, exact: true })).toBeAttached()
          }
          await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
          const after = await tabGeometry()
          expect(after).toHaveLength(before.length)
          for (const [tabIndex, nodes] of before.entries()) {
            expect(after[tabIndex], `${key}: состав вкладки ${tabIndex}`).toHaveLength(nodes.length)
            for (const [nodeIndex, bounds] of nodes.entries()) {
              for (const coordinate of ['x', 'y', 'width', 'height'] as const) {
                expect(Math.abs(after[tabIndex][nodeIndex][coordinate] - bounds[coordinate]), `${key}: вкладка ${tabIndex}, узел ${nodeIndex}, ${coordinate}`).toBeLessThanOrEqual(0.5)
              }
            }
          }
        }
        const shifts = await page.evaluate(() => (window as unknown as { __profileTabs: { shifts: string[] } }).__profileTabs.shifts)
        expect(shifts, 'ответы списков не сдвигают вкладки профиля').toEqual([])
      } finally {
        gates.forEach((gate) => gate.release())
      }
    })
  }

  test.afterAll(() => {
    printResultsTable(SCREENS.map((s) => s.key))
  })
})
