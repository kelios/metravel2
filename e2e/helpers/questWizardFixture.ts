import { expect, type Page, type Route } from '@playwright/test'

import { buildQuestProgressStorageKey } from '../../utils/questProgressStorage'
import { ensureAuthedStorageFallback, mockFakeAuthApis } from './auth'
import { preacceptCookies } from './navigation'
import { seedActionConsents } from './actionConsent'

/**
 * Детерминированный квест для спек визарда.
 *
 * Живой контент для этих проверок не годится: далёкая точка, долг маршрута и
 * ширина ряда действий зависят от геометрии маршрута и числа точек, а они на
 * проде меняются. Каждая спека задаёт свои координаты и получает предсказуемый
 * маршрут.
 *
 * Авторизация локальная и детерминированная: feature-спеки не зависят от
 * `storageState` глобального сетапа и не вызывают внешний Google auth flow.
 * Без этой фикстуры визард уходит в гостевой режим (гейт после двух бесплатных
 * точек подменяет карточку шага), а `saveProgress` молча выходит и PATCH не уходит.
 */

export type QuestFixturePoint = {
  id: string
  lat: number
  lng: number
  /** Проверяемый ответ точки (#2905); по умолчанию — свободный текст от одного символа. */
  answerPattern?: { type: string; value: unknown }
  hint?: string
  task?: string
}

export type QuestFixtureOptions = {
  questId: string
  questTitle: string
  /** Числовой id квеста: под ним уходит телеметрия попыток. */
  questNumericId: number
  progressId: number
  /** Set before navigation so the first map frame uses the requested viewport. */
  viewport?: { width: number; height: number }
  /** Observe an actual intro frame before the fixture's existing Start click. */
  beforeStart?: (page: Page) => Promise<void>
  points: QuestFixturePoint[]
}

export type QuestFixture = {
  city: { id: number; name: string; lat: number; lng: number; country_code: string }
  stepTotal: number
  /** Тела всех исходящих PATCH прогресса в порядке отправки. */
  patched: Record<string, unknown>[]
  lastPatch: () => Record<string, unknown> | undefined
  open: (page: Page) => Promise<void>
  answerCurrentStep: (page: Page, value: string, completedAfter: number) => Promise<void>
}

const questCity = { id: 1, name: 'Минск', lat: 53.9023, lng: 27.5619, country_code: 'BY' }

const fulfillJson = (route: Route, value: unknown) =>
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(value) })

// Пока восстанавливается сессия, первая карточка уже доступна гостю.
// Перед вводом ответа дожидаемся сохранения старта в копии аккаунта:
// при миграции гостя визард перемонтируется (#4243, quest-return-loop).
export async function waitForAccountQuestStart(page: Page, storageKey: string, userId: string) {
  const accountKey = buildQuestProgressStorageKey(storageKey, { isAuthenticated: true, userId })
  await expect.poll(() => page.evaluate(key => {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw).index : null
  }, accountKey), { message: 'старт сохранён в прогрессе аккаунта' }).toBe(1)
}

export function createQuestFixture(options: QuestFixtureOptions): QuestFixture {
  const { questId, questTitle, questNumericId, progressId, points } = options

  const buildStep = (index: number) => {
    const point = points[index]
    return {
      id: index + 1,
      step_id: point.id,
      title: `Точка ${index + 1}`,
      location: 'Минск',
      story: 'Детерминированный шаг спеки визарда.',
      task: point.task ?? 'Введите любое слово.',
      hint: point.hint ?? 'Подойдёт любой непустой ответ.',
      answer_pattern: point.answerPattern ?? { type: 'any_text', value: { min_length: 1 } },
      lat: point.lat,
      lng: point.lng,
      maps_url: `https://www.openstreetmap.org/?mlat=${point.lat}&mlon=${point.lng}`,
      image_url: null,
      order: index + 1,
      is_intro: false,
      country_code: questCity.country_code,
    }
  }

  const questBundle = {
    id: questNumericId,
    quest_id: questId,
    title: questTitle,
    cover_url: null,
    steps: points.map((_, index) => buildStep(index)),
    finale: { text: 'Квест завершён.', video_url: null, poster_url: null },
    intro: null,
    storage_key: questId,
    city: questCity,
    rating_avg: null,
    rating_count: 0,
    user_rating: null,
    completions_count: 0,
    is_completed_by_me: false,
    first_completer: null,
  }

  const patched: Record<string, unknown>[] = []

  const freshServerRow = () => ({
    id: progressId,
    quest: questNumericId,
    quest_id: questId,
    current_index: 0,
    unlocked_index: 0,
    answers: {} as Record<string, string>,
    attempts: {} as Record<string, number>,
    hints: {} as Record<string, boolean>,
    show_map: true,
    completed: false,
    skipped: {} as Record<string, boolean>,
    early_finish: false,
    updated_at: '2026-08-01T00:00:00Z',
  })

  const open = async (page: Page) => {
    let serverRow = freshServerRow()
    let recommendationsFulfilled = false
    patched.length = 0

    await ensureAuthedStorageFallback(page, { userId: '1', userName: 'Quest E2E User' })
    await mockFakeAuthApis(page)
    // Гео-рекомендации не входят в фикстуру визарда: живые карточки зависят от
    // каталога и медиа локального S3. Пустой ответ оставляет сеть и геометрию
    // детерминированными, не скрывая ошибки других запросов.
    await page.route((url) => url.pathname === '/api/travels/near-location/', async (route) => {
      if (route.request().method() !== 'GET') return route.fallback()
      await fulfillJson(route, { results: [], count: 0 })
      recommendationsFulfilled = true
    })
    // Publication is part of this synthetic quest identity too; the live catalog
    // cannot resolve the fixture slug used by the map and wizard scenarios.
    await page.route((url) => url.pathname === `/api/quests/serving/${questCity.id}/${questId}/`
      && url.searchParams.get('lang') === 'ru', (route) => {
      if (route.request().method() !== 'GET') return route.fallback()
      return fulfillJson(route, {
        schema_version: 1, release_id: 'e2e-fixture-release', city_id: questCity.id,
        quest_slug: questId, locale: 'ru', state: 'available',
        canonical_path: `/quests/${questCity.id}/${questId}`,
        ru_source_path: `/quests/${questCity.id}/${questId}`, versions: [],
      })
    })
    await page.route(`**/api/quests/by-quest-id/${questId}/**`, (route) => fulfillJson(route, questBundle))
    await page.route(`**/api/quest-progress/quest/${questId}/**`, (route) => fulfillJson(route, serverRow))
    // Строка прогресса живая: PATCH её обновляет, чтобы следующий писатель
    // (`withQuestProgress`) перед слиянием видел то же, что и сервер, — иначе
    // клиент слал бы один и тот же снапшот по кругу.
    await page.route('**/api/quest-progress/*/', (route) => {
      let body: Record<string, unknown> | null = null
      try {
        body = route.request().postDataJSON()
      } catch {
        body = null
      }
      if (body) {
        patched.push(body)
        serverRow = { ...serverRow, ...body, updated_at: new Date().toISOString() }
      }
      return fulfillJson(route, serverRow)
    })
    // Телеметрия попыток адресована числовому id мок-квеста, которого в БД нет:
    // без заглушки прогон писал бы живой POST в базу, на которую нацелен таргет.
    await page.route('**/api/quest-answer-attempts/bulk/**', (route) =>
      fulfillJson(route, { accepted: 0, duplicates: 0, rejected: 0 }),
    )

    await preacceptCookies(page)
    await page.setViewportSize(options.viewport ?? { width: 1280, height: 900 })
    await seedActionConsents(page)

    await page.goto(`/quests/${questCity.id}/${questId}`, { waitUntil: 'domcontentloaded' })
    const startButton = page.getByRole('button', { name: 'Начать квест' })
    await expect(startButton).toBeVisible({ timeout: 60_000 })
    // The empty near-location stub used to be awaited on every intro. Quest
    // detail now fetches that list only once its anchor is visible, so a 390px
    // intro never sends the request. Wait for the stub when the anchor is
    // already on screen; otherwise continue. Response.finished() is not used:
    // it stalled three parallel specs for 120s with the intro already ready.
    await expect.poll(async () => {
      if (recommendationsFulfilled) return 'ready'
      const anchor = page.getByTestId('quest-travels-anchor')
      if ((await anchor.count()) === 0) return 'waiting'
      const inView = await anchor.evaluate((node) => {
        const box = node.getBoundingClientRect()
        return box.bottom > 0 && box.top < window.innerHeight && box.width > 0
      }).catch(() => true)
      return inView ? 'waiting' : 'ready'
    }, { timeout: 10_000 }).toBe('ready')
    await options.beforeStart?.(page)
    await startButton.click()
    await waitForAccountQuestStart(page, questBundle.storage_key, '1')
  }

  /**
   * Отвечает на текущую точку и дожидается роста счётчика заданий: визард
   * переключает шаг сам, и без явного ожидания следующий `fill` попадает в поле
   * уже пройденной точки.
   */
  const answerCurrentStep = async (page: Page, value: string, completedAfter: number) => {
    const card = page.getByTestId('quest-main-content-anchor').locator('[data-screen-content="first"]')
    const answer = card.getByRole('textbox')
    await expect(answer).toBeVisible({ timeout: 30_000 })
    await expect(card.getByTestId('quest-step-correct-flip')).toHaveCount(0)
    await expect(answer).toHaveValue('')
    await answer.fill(value)
    await expect(answer).toHaveValue(value)
    await card.getByTestId('quest-step-check').click()
    await expect(page.getByText(`Задания: ${completedAfter} / ${points.length}`)).toBeVisible({
      timeout: 30_000,
    })
  }

  return {
    city: questCity,
    stepTotal: points.length,
    patched,
    lastPatch: () => patched[patched.length - 1],
    open,
    answerCurrentStep,
  }
}
