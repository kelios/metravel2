import type { Page, Route } from '@playwright/test'

import { test, expect } from './fixtures'
import { preacceptCookies } from './helpers/navigation'
import { seedActionConsents } from './helpers/actionConsent'
import { installAnalyticsIntentRecorder, readAnalyticsIntents as readEvents } from './helpers/analytics'
import { runtimeViewport } from './helpers/runtimeViewport'
import { buildQuestProgressStorageKey } from '../utils/questProgressStorage'
import { mockSessionIdentity } from './helpers/auth'

/**
 * #1484: петля возврата после финиша квеста. До неё взаимодействие с продуктом
 * обрывалось на финальном видео — второго действия не было вовсе.
 *
 * Спека доказывает на реальном экране финала три вещи, которые невозможно
 * проверить юнит-тестом компонента: блок «Следующий квест рядом» доживает до
 * DOM внутри визарда, полоса коллекции считает реальные числа каталога, и оба
 * события аналитики запрошены с ожидаемыми параметрами. Доставку провайдерам
 * отдельно ограничивает production-гейт автоматизации (#2192).
 *
 * Прохождение здесь целиком на моках: настоящий прогон на проде занял бы бейдж
 * первопроходца безвозвратно (#1434).
 */

const QUEST_ID = 'e2e-return-loop-quest'
const USER_ID = '7'
const CITY = { id: 1, name: 'Минск', lat: 53.9023, lng: 27.5619, country_code: 'BY' }

const NEAR_QUEST_ID = 'e2e-return-loop-near'
const MID_QUEST_ID = 'e2e-return-loop-mid'
const DONE_QUEST_ID = 'e2e-return-loop-done'
const FAR_QUEST_ID = 'e2e-return-loop-far'

const buildStep = (order: number) => ({
  id: order,
  step_id: `return-loop-step-${order}`,
  title: `Точка ${order}`,
  location: CITY.name,
  story: 'Детерминированный шаг для проверки петли возврата.',
  task: 'Введите любое слово.',
  hint: 'Подойдёт любой непустой ответ.',
  answer_pattern: { type: 'any_text', value: { min_length: 1 } },
  lat: CITY.lat,
  lng: CITY.lng,
  maps_url: 'https://www.openstreetmap.org/?mlat=53.9023&mlon=27.5619',
  image_url: null,
  order,
  is_intro: false,
  country_code: CITY.country_code,
})

const questBundle = {
  id: 91_484,
  quest_id: QUEST_ID,
  title: 'E2E-квест петли возврата',
  cover_url: null,
  steps: [buildStep(1), buildStep(2)],
  finale: { text: 'Квест завершён.', video_url: null, poster_url: null },
  intro: null,
  storage_key: QUEST_ID,
  city: CITY,
  rating_avg: null,
  rating_count: 0,
  user_rating: null,
  completions_count: 0,
  is_completed_by_me: false,
  first_completer: null,
}

const catalogEntry = (over: {
  quest_id: string
  title: string
  lat: number
  lng: number
  duration_min: number | null
  city_id?: string
  city_name?: string
  is_completed_by_me?: boolean
}) => ({
  id: Math.abs(over.quest_id.length * 1000 + over.lat),
  quest_id: over.quest_id,
  title: over.title,
  points: 5,
  city_id: over.city_id ?? String(CITY.id),
  city_name: over.city_name ?? CITY.name,
  country_id: 'BY',
  country_name: 'Беларусь',
  country_code: 'BY',
  lat: over.lat,
  lng: over.lng,
  duration_min: over.duration_min,
  difficulty: 'easy' as const,
  tags: null,
  pet_friendly: false,
  cover_url: null,
  rating_avg: null,
  rating_count: 0,
  completions_count: 0,
  is_completed_by_me: over.is_completed_by_me ?? false,
  first_completer: null,
})

/**
 * Каталог города: четыре квеста Минска (один уже пройден, один проходится
 * прямо сейчас) плюс квест Гродно за пределами радиуса — он обязан отсеяться.
 */
const compactCatalog = [
  catalogEntry({ quest_id: QUEST_ID, title: questBundle.title, lat: CITY.lat, lng: CITY.lng, duration_min: 60 }),
  catalogEntry({
    quest_id: NEAR_QUEST_ID,
    title: 'Соседний квест рядом',
    lat: 53.9123,
    lng: CITY.lng,
    duration_min: 45,
  }),
  catalogEntry({
    quest_id: MID_QUEST_ID,
    title: 'Второй квест того же города',
    lat: 53.9323,
    lng: CITY.lng,
    duration_min: 90,
  }),
  catalogEntry({
    quest_id: DONE_QUEST_ID,
    title: 'Уже пройденный квест',
    lat: 53.9023,
    lng: 27.5719,
    duration_min: 60,
    is_completed_by_me: true,
  }),
  catalogEntry({
    quest_id: FAR_QUEST_ID,
    title: 'Квест другого города за радиусом',
    lat: 53.6884,
    lng: 23.8258,
    duration_min: 60,
    city_id: '2',
    city_name: 'Гродно',
  }),
]

const serverProgress = {
  id: 484,
  quest: questBundle.id,
  quest_id: QUEST_ID,
  current_index: 0,
  unlocked_index: 0,
  answers: {},
  attempts: {},
  hints: {},
  show_map: true,
  completed: false,
  updated_at: '2026-08-01T00:00:00Z',
}

const fulfillJson = (route: Route, value: unknown) =>
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(value) })

const mockApis = async (page: Page) => {
  // A restored browser session can migrate its first local action while this
  // page loads. The real API persists PATCH and returns the saved snapshot;
  // replying with the original empty row would manufacture a rollback to intro.
  let savedProgress = { ...serverProgress }
  await page.route('**/api/**', (route) => {
    const url = new URL(route.request().url())
    const pathname = url.pathname

    if (pathname.includes('/user/me/verifications/')) return fulfillJson(route, { ok: true })
    if (/\/user\/\d+\/profile\//.test(pathname)) {
      return fulfillJson(route, {
        id: Number(USER_ID),
        name: 'E2E',
        email: 'e2e@example.com',
        is_premium: false,
      })
    }
    if (pathname.includes(`/quests/by-quest-id/${QUEST_ID}/`)) return fulfillJson(route, questBundle)
    if (pathname.includes(`/quest-progress/quest/${QUEST_ID}/`)) return fulfillJson(route, savedProgress)
    if (pathname.endsWith(`/quest-progress/${serverProgress.id}/`)) {
      if (route.request().method() === 'PATCH') {
        const changes = route.request().postDataJSON() as Partial<typeof serverProgress>
        savedProgress = { ...savedProgress, ...changes, updated_at: new Date().toISOString() }
      }
      return fulfillJson(route, savedProgress)
    }
    if (pathname.includes('/quest-progress/')) return fulfillJson(route, [])
    // Компактный каталог и полный список квестов ходят по одному пути.
    // Отдаём страницами: на проде это `fetchAllPages`, и одностраничный массив
    // не доказал бы, что блок собирает каталог целиком.
    if (/\/quests\/?$/.test(pathname)) {
      const page = Number(url.searchParams.get('page') || '1')
      const head = compactCatalog.slice(0, 2)
      const tail = compactCatalog.slice(2)
      return page > 1
        ? fulfillJson(route, { results: tail, next: null })
        : fulfillJson(route, { results: head, next: '/api/quests/?page=2' })
    }
    if (pathname.includes('/reviews/')) return fulfillJson(route, [])
    return fulfillJson(route, {})
  })
  await mockSessionIdentity(page, () => USER_ID)
  return { readSavedProgress: () => savedProgress }
}

/**
 * Наблюдение локального intent ставится до навигации; согласие сохраняет
 * обычный сценарий устройства, provider/bot delivery gate остаётся активным.
 */
const seedDevice = async (page: Page, opts?: { finishRecord?: unknown; finishKey?: string }) => {
  await seedActionConsents(page)
  await page.addInitScript(
    ({ user, finishRecord, finishKey }) => {
      try {
        const now = new Date().toISOString()
        window.localStorage.setItem('userId', user)
        window.localStorage.setItem('userName', 'E2E')
        window.localStorage.setItem('isSuperuser', 'false')
        window.localStorage.setItem(
          'metravel_consent_v1',
          JSON.stringify({ necessary: true, analytics: true, date: now }),
        )
        if (finishRecord && finishKey) {
          window.localStorage.setItem(finishKey, JSON.stringify(finishRecord))
        }
      } catch {
        // ignore
      }

    },
    { user: USER_ID, finishRecord: opts?.finishRecord ?? null, finishKey: opts?.finishKey ?? null },
  )
  await installAnalyticsIntentRecorder(page)
}

/** Прогон квеста до засчитанного финала: интро-шаг плюс обе точки. */
const finishQuest = async (page: Page) => {
  const wizard = page.getByTestId('quest-main-content-anchor')
  const stepCard = wizard.locator('[data-screen-content="first"]')
  const startButton = wizard.getByRole('button', { name: 'Начать квест' })
  const answerPlaceholder = 'Опиши своими словами...'
  const expectedTitles = questBundle.steps.map(({ title }) => title)
  const cardFor = (title: string) => stepCard.filter({ has: page.getByText(title, { exact: true }) })
  const diagnosticIds = [
    'quest-main-content-anchor', 'quest-intro-start', 'quest-step-check',
    'quest-guest-gate', 'quest-step-correct-flip', 'quest-step-continue',
  ]
  let expectedStep = 'интро'

  try {
    await expect(startButton).toBeVisible({ timeout: 60_000 })
    await startButton.click()

    for (const [index, { title }] of questBundle.steps.entries()) {
      const step = index + 1
      expectedStep = title
      await test.step(`Шаг ${step}: ${title}`, async () => {
        const current = cardFor(title)
        const answer = current.getByPlaceholder(answerPlaceholder, { exact: true })
        const check = current.getByTestId('quest-step-check')
        await expect(current, `шаг ${step}: открыта нужная карточка`).toBeVisible({ timeout: 30_000 })
        await expect(answer, `шаг ${step}: поле ответа`).toBeVisible({ timeout: 30_000 })
        await expect(check, `шаг ${step}: доступна проверка ответа`).toBeEnabled({ timeout: 30_000 })
        await answer.fill(`ответ ${step}`)
        await expect(answer).toHaveValue(`ответ ${step}`)
        await check.click()

        // После засчитанного ответа должно открыться поле именно следующей точки.
        const next = questBundle.steps[index + 1]
        if (next) {
          await expect(
            cardFor(next.title).getByPlaceholder(answerPlaceholder, { exact: true }),
            `шаг ${step}: визард перешёл к следующей точке`,
          ).toHaveValue('', { timeout: 30_000 })
        }
      })
    }
  } catch (error) {
    const state = await page.evaluate(({ diagnostics, titles, placeholder }) => {
      const visible = (element: Element) => element.getClientRects().length > 0
        && window.getComputedStyle(element).visibility === 'visible'
      const wizard = document.querySelector('[data-testid="quest-main-content-anchor"]')
      const inWizard = wizard ?? document.createElement('div')
      const cardText = Array.from(inWizard.querySelectorAll('[data-screen-content="first"]'))
        .filter(visible)
        .flatMap((card) => Array.from(card.querySelectorAll('div,span')).filter(visible).map((el) => el.textContent))
      return {
        titles: titles.filter((title) => cardText.includes(title)),
        stepControls: diagnostics.map((id) => ({
          id,
          visible: Array.from(document.querySelectorAll(`[data-testid="${id}"]`)).some(visible),
        })),
        answerFields: Array.from(inWizard.querySelectorAll('input'))
          .filter((input) => input.placeholder === placeholder && visible(input)).length,
      }
    }, { diagnostics: diagnosticIds, titles: expectedTitles, placeholder: answerPlaceholder }).catch(() => ({ unavailable: true }))
    console.error('[quest-return-loop synthetic step state]', JSON.stringify({ expectedStep, ...state }))
    throw error
  }

  // После последней точки визард открывает финал сам; пилюля степпера — запасной путь.
  const finaleText = page.getByText('Квест завершён.', { exact: true }).first()
  if (!(await finaleText.isVisible().catch(() => false))) {
    await page.getByText('Финал', { exact: true }).first().click()
  }
  await expect(finaleText, 'финал открыт').toBeVisible({ timeout: 30_000 })
  const routeSheet = page.getByTestId('quest-route-sheet')
  if (await routeSheet.isVisible()) {
    const routePanel = page.getByTestId('bottom-sheet-panel').filter({ has: routeSheet })
    await routePanel.getByRole('button', { name: 'Закрыть', exact: true }).click()
    await expect(routeSheet).toBeHidden()
  }
}

test.describe('Петля возврата после финиша квеста (#1484)', () => {
  test('финал предлагает соседние квесты и считает коллекцию города', async ({ page }) => {
    await preacceptCookies(page)
    await page.setViewportSize(runtimeViewport({ width: 1280, height: 900 }))
    await mockApis(page)
    await seedDevice(page)

    await page.goto(`/quests/minsk/${QUEST_ID}`, { waitUntil: 'domcontentloaded' })
    await finishQuest(page)

    // #2010: каталог для блока уходит, только когда его место дошло до экрана
    // (исключение из «Web loading and hydration policy», docs/RULES.md), а финал
    // открывается сверху. Докручиваем до блока, как это делает игрок.
    const section = page.getByTestId('quest-next-step-section')
    const slot = page.getByTestId('quest-next-step-anchor').or(section).first()
    // Якорь живёт до первого прохода наблюдателя, и пойманный узел может
    // отцепиться посреди прокрутки — шаг повторяется, пока не пройдёт.
    await expect(async () => {
      await slot.scrollIntoViewIfNeeded({ timeout: 5_000 })
    }).toPass({ timeout: 60_000 })
    await expect(section).toBeVisible({ timeout: 60_000 })

    // Коллекция города: только что закрытый квест плюс ранее пройденный —
    // «Пройдено 2 из 4». Квест Гродно в знаменатель не попадает.
    await expect(page.getByText('Коллекция: Минск', { exact: true })).toBeVisible()
    await expect(page.getByText('Пройдено 2 из 4 квестов', { exact: true })).toBeVisible()

    // Два непройденных квеста того же города, ближний первым.
    await expect(section.getByText('Соседний квест рядом', { exact: true })).toBeVisible()
    await expect(section.getByText('Второй квест того же города', { exact: true })).toBeVisible()
    await expect(section.getByText('Уже пройденный квест', { exact: true })).toHaveCount(0)
    await expect(section.getByText('Квест другого города за радиусом', { exact: true })).toHaveCount(0)

    // Расстояние и время прохождения — оба обязательны по тикету.
    await expect(section.getByText('1,1 км', { exact: true })).toBeVisible()
    const nearCard = section.getByRole('link', {
      name: 'Пройти квест по городу Минск: Соседний квест рядом', exact: true,
    })
    const midCard = section.getByRole('link', {
      name: 'Пройти квест по городу Минск: Второй квест того же города', exact: true,
    })
    await expect(nearCard.getByTestId('quest-card-meta-duration').getByText('45 мин', { exact: true })).toBeVisible()
    await expect(midCard.getByTestId('quest-card-meta-duration').getByText('1 ч 30 мин', { exact: true })).toBeVisible()

    // Снимок финала — доказательство приёмки, каталог артефактов игнорируется git.
    await section.screenshot({ path: 'test-results/quest-1484-finale-next-step.png' })

    const collectionViews = await readEvents(page, 'city_collection_view')
    expect(collectionViews.length, 'city_collection_view уходит ровно один раз').toBe(1)
    expect(collectionViews[0].params).toMatchObject({
      city_id: '1',
      source: 'quest_finale',
      completed_count: 2,
      total_count: 4,
    })

    await section.getByRole('link', {
      name: 'Пройти квест по городу Минск: Соседний квест рядом', exact: true,
    }).click()

    await expect.poll(async () => (await readEvents(page, 'next_quest_click')).length, {
      timeout: 15_000,
    }).toBe(1)
    const [click] = await readEvents(page, 'next_quest_click')
    expect(click.params).toMatchObject({
      quest_id: NEAR_QUEST_ID,
      from_quest_id: QUEST_ID,
      position: 1,
      other_city: false,
    })
    expect(Number(click.params.distance_km)).toBeGreaterThan(0)
  })

  test('первый шаг не теряется при восстановлении сессии после старта', async ({ page }) => {
    await preacceptCookies(page)
    await page.setViewportSize(runtimeViewport({ width: 390, height: 844 }))
    const { readSavedProgress } = await mockApis(page)
    await seedDevice(page)

    let probeStarted = false
    let releaseSession!: () => void
    const session = new Promise<void>(resolve => { releaseSession = resolve })
    // The session check starts from an idle callback (`AuthContext`) and drops reads still in
    // flight (#5435). Keep idle work back until the quest is on screen, otherwise the check
    // can overtake the quest bundle and there is nothing to press yet.
    await page.addInitScript(() => {
      const idle = window.requestIdleCallback.bind(window)
      const held: (() => void)[] = []
      let open = false
      window.requestIdleCallback = (callback, options) => {
        if (open) return idle(callback, options)
        held.push(() => idle(callback, options))
        return 0
      }
      ;(window as any).__releaseIdleWork = () => { open = true; held.splice(0).forEach(run => run()) }
    })
    // Restore proves the session owner through `/user/me/` (#5357); hold that proof.
    await page.route(url => url.pathname === '/api/user/me/', async route => {
      probeStarted = true
      await session
      return route.fallback()
    })
    try {
      await page.goto(`/quests/minsk/${QUEST_ID}`, { waitUntil: 'domcontentloaded' })
      const intro = page.getByTestId('quest-intro-start')
      await expect(intro).toBeVisible()
      await page.evaluate(() => (window as any).__releaseIdleWork())
      await expect.poll(() => probeStarted).toBe(true)
      const firstAnswer = page.getByPlaceholder('Опиши своими словами...', { exact: true })
      await intro.click()
      await expect(firstAnswer).toBeVisible()
      expect(readSavedProgress().current_index).toBe(0)

      releaseSession()
      await expect.poll(readSavedProgress).toMatchObject({
        current_index: 1,
        unlocked_index: 1,
        answers: { intro: 'start' },
        completed: false,
      })
      // The authenticated wizard must hydrate its own device copy, rather
      // than merely leaving the first guest screen visible during the request.
      const accountKey = buildQuestProgressStorageKey(questBundle.storage_key, { isAuthenticated: true, userId: USER_ID })
      await expect.poll(() => page.evaluate(key => {
        const raw = localStorage.getItem(key)
        return raw ? JSON.parse(raw).index : null
      }, accountKey)).toBe(1)
      await expect(firstAnswer).toBeVisible()
      await expect(intro).toHaveCount(0)
    } finally {
      releaseSession()
    }
  })

  test('возврат в каталог после финиша шлёт return_visit_after_finish', async ({ page }) => {
    const twoDaysAgo = Date.now() - 2 * 24 * 60 * 60 * 1000
    await preacceptCookies(page)
    await page.setViewportSize(runtimeViewport({ width: 1280, height: 900 }))
    await mockApis(page)
    await seedDevice(page, {
      finishKey: `questFinish:v2:${encodeURIComponent(`user:${USER_ID}`)}`,
      finishRecord: {
        ownerId: `user:${USER_ID}`,
        questId: QUEST_ID,
        cityId: String(CITY.id),
        cityName: CITY.name,
        finishedAt: twoDaysAgo,
      },
    })

    await page.goto('/quests', { waitUntil: 'domcontentloaded' })

    await expect.poll(async () => (await readEvents(page, 'return_visit_after_finish')).length, {
      timeout: 60_000,
    }).toBe(1)
    const [visit] = await readEvents(page, 'return_visit_after_finish')
    expect(visit.params).toMatchObject({
      quest_id: QUEST_ID,
      city_id: String(CITY.id),
      days_since_finish: 2,
    })
  })
})
