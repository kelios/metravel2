import { test, expect } from './fixtures'
import { gotoWithRetry, preacceptCookies } from './helpers/navigation'
import { ensureAuthedStorageFallback, mockFakeAuthApis } from './helpers/auth'

// Пункт "Борд задач" в меню аккаунта (components/layout/AccountMenu.tsx) виден
// только супер-админу (authStore.isSuperuser). Обычному юзеру и гостю — нет.

const getAccountAnchor = (page: any) =>
  page
    .locator('[data-testid="account-menu-anchor"]:visible')
    .or(page.getByRole('button', { name: /Открыть меню аккаунта/i }))
    .first()

const isMissingRouteShell = async (page: any) => {
  const text = await page.locator('body').innerText({ timeout: 1000 }).catch(() => '')
  return /Страница не найдена|Not found/i.test(text)
}

const waitForAccountAnchor = async (page: any) => {
  let anchor = getAccountAnchor(page)
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const visible = await anchor.waitFor({ state: 'visible', timeout: attempt === 0 ? 1500 : 5000 })
      .then(() => true)
      .catch(() => false)
    if (visible) return anchor

    if (await isMissingRouteShell(page)) {
      await gotoWithRetry(page, '/', { timeout: 60_000, maxAttempts: 2 })
    } else {
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 60_000 })
    }
    anchor = getAccountAnchor(page)
  }
  await expect(anchor, `account menu anchor did not render after route stabilization; url=${page.url()}`)
    .toBeVisible({ timeout: 15_000 })
  return anchor
}

const openAccountMenu = async (page: any) => {
  const anchor = await waitForAccountAnchor(page)

  await anchor.hover().catch(() => null)
  await anchor.focus().catch(() => null)
  await anchor.click()

  const menu = page.getByTestId('web-menu-panel')
  await expect(menu).toBeVisible({ timeout: 10_000 })
  return menu
}

const menuAction = (page: any, name: string) =>
  page.getByTestId('web-menu-panel').getByRole('button', { name, exact: true })

const taskBoardItem = (page: any) => menuAction(page, 'Борд задач')

const expectCompactAccountMenu = async (menu: any) => {
  const layout = await menu.evaluate((element: HTMLElement) => {
    const rect = element.getBoundingClientRect()
    return {
      top: rect.top,
      bottom: rect.bottom,
      overflowY: getComputedStyle(element).overflowY,
      viewportHeight: window.innerHeight,
    }
  })

  expect(layout.top).toBeGreaterThanOrEqual(7)
  expect(layout.bottom).toBeLessThanOrEqual(layout.viewportHeight - 7)
  // Admin actions can exceed the panel height; they remain reachable within
  // the viewport through the menu's own scroll area.
  expect(layout.overflowY).toBe('auto')
  const lastAction = menu.getByRole('button', { name: 'Документы', exact: true })
  await lastAction.scrollIntoViewIfNeeded()
  await expect(lastAction).toBeInViewport()
}

test.describe('@smoke AccountMenu: task-board item visibility', () => {
  test('superuser sees the task-board item', async ({ page }) => {
    await ensureAuthedStorageFallback(page, { isSuperuser: true })
    await mockFakeAuthApis(page)

    await page.setViewportSize({ width: 1280, height: 720 })
    await preacceptCookies(page)
    await gotoWithRetry(page, '/', { waitUntil: 'domcontentloaded', timeout: 60_000, attempts: 4 })

    const menu = await openAccountMenu(page)

    await expect(taskBoardItem(page)).toBeVisible({ timeout: 10_000 })
    // sanity: regular account items are present too
    await expect(menuAction(page, 'Выход')).toBeVisible()
    await expectCompactAccountMenu(menu)

    // Web sections behave as an accordion: opening travels keeps the panel
    // compact and replaces the account links instead of stacking both groups.
    await menuAction(page, 'Путешествия').click()
    await expect(menu.getByRole('link', { name: 'Добавить путешествие', exact: true })).toBeVisible()
    // #2829: рядом с полным мастером — вход в короткую заметку.
    const noteLink = menu.getByRole('link', { name: 'Короткая заметка', exact: true })
    await expect(noteLink).toBeVisible()
    await expect(taskBoardItem(page)).toHaveCount(0)
    await expectCompactAccountMenu(menu)

    const documentStartedAt = await page.evaluate(() => performance.timeOrigin)
    await noteLink.click()
    await expect(page).toHaveURL((url) => url.pathname === '/travel/new' && url.searchParams.get('mode') === 'note')
    await expect(page.getByTestId('travel-note.root')).toBeVisible({ timeout: 30_000 })
    await expect(menu).toBeHidden()
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentStartedAt)
  })

  test('regular authenticated user does NOT see the task-board item', async ({ page }) => {
    await ensureAuthedStorageFallback(page) // isSuperuser='false'
    await mockFakeAuthApis(page)

    await page.setViewportSize({ width: 1280, height: 720 })
    await preacceptCookies(page)
    await gotoWithRetry(page, '/', { waitUntil: 'domcontentloaded', timeout: 60_000, attempts: 4 })

    await openAccountMenu(page)

    // account menu is open (Выход present), but no task-board entry
    await expect(menuAction(page, 'Выход')).toBeVisible({ timeout: 10_000 })
    await expect(taskBoardItem(page)).toHaveCount(0)
  })
})

test.describe('@smoke AccountMenu: task-board item hidden for guest', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('guest sees no task-board item and keeps arrows inside each theme setting (#3696)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await preacceptCookies(page)
    await gotoWithRetry(page, '/', { waitUntil: 'domcontentloaded', timeout: 60_000, attempts: 4 })

    const menu = await openAccountMenu(page)

    // Guest menu shows login, never the task board.
    const login = menuAction(page, 'Войти')
    await expect(login).toBeVisible({ timeout: 10_000 })
    await expect(taskBoardItem(page)).toHaveCount(0)
    await login.focus()
    await page.keyboard.press('ArrowDown')
    await expect(menu.locator('[role="radio"]:focus')).toHaveCount(0)

    for (const id of ['theme-toggle', 'seasonal-theme-toggle']) {
      const group = menu.getByTestId(id)
      const selected = group.getByRole('radio', { checked: true })
      const before = await selected.getAttribute('data-testid')
      await selected.focus()
      await page.keyboard.press('ArrowDown')
      await expect(selected).toBeFocused()
      await expect(selected).toHaveAttribute('tabindex', '0')
      expect(await selected.getAttribute('data-testid')).not.toBe(before)
      await page.keyboard.press('ArrowUp')
      await expect(selected).toHaveAttribute('data-testid', before!)
      await expect(selected).toBeFocused()
    }
  })
})
