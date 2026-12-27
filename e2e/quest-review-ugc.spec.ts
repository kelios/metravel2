import fs from 'node:fs'
import path from 'node:path'

import type { Page, Route } from '@playwright/test'
import type { ApiQuestProgress } from '../api/questTypes'
import type { QuestProgressServerPayload } from '../utils/questProgressMerge'

import { test, expect } from './fixtures'
import { ensureAuthedStorageFallback } from './helpers/auth'
import { gotoWithRetry, preacceptCookies } from './helpers/navigation'
import { seedActionConsents } from './helpers/actionConsent'

/**
 * #1486: отзыв после финиша и порог показа агрегата в каталоге.
 * Фото/очередь точек не входят: live API отвергает collection=questReviewPhoto
 * (400 invalid choice) и локальный inaccuracy-reports даёт 404 HTML.
 */

const WAIT_MS = 60_000
const ARTIFACT_DIR = path.join('.codex-temp', 'quest-1486')
const NONE_ID = 'e2e-reviews-none'
const FEW_ID = 'e2e-reviews-few'
const MANY_ID = 'e2e-reviews-many'
const SUBMIT_ID = 'e2e-review-submit'
const USER_ID = '7'

const fulfillJson = (route: Route, value: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(value) })

const catalogQuest = (over: {
  quest_id: string
  title: string
  rating_avg: number | null
  rating_count: number
  id?: number
}) => ({
  id: over.id ?? Math.abs(over.quest_id.length * 97),
  quest_id: over.quest_id,
  title: over.title,
  points: '5',
  city_id: '1',
  city_name: 'Минск',
  country_id: '1',
  country_name: 'Беларусь',
  country_code: 'BY',
  lat: '53.9',
  lng: '27.5667',
  duration_min: 90,
  difficulty: 'easy',
  tags: null,
  pet_friendly: false,
  cover_url: null,
  rating_avg: over.rating_avg,
  rating_count: over.rating_count,
  user_rating: null,
  completions_count: over.rating_count,
  is_completed_by_me: false,
  first_completer: null,
})

const CATALOG = [
  catalogQuest({ quest_id: NONE_ID, title: 'Квест без отзывов', rating_avg: null, rating_count: 0 }),
  catalogQuest({ quest_id: FEW_ID, title: 'Квест с двумя отзывами', rating_avg: 5, rating_count: 2 }),
  catalogQuest({
    quest_id: MANY_ID,
    title: 'Квест с тремя отзывами',
    rating_avg: 4.5,
    rating_count: 3,
  }),
]

const MOCK_REVIEWS = [
  {
    id: 11,
    rating: 5,
    liked: 'Замечательный маршрут по центру.',
    disliked: '',
    author_name: 'Тестовая Анна',
    author_avatar: null,
    created_at: '2025-09-01T10:00:00Z',
  },
  {
    id: 12,
    rating: 4,
    liked: 'Интересные загадки.',
    disliked: 'Одна точка была сложновата.',
    author_name: 'Тестовый Дмитрий',
    author_avatar: null,
    created_at: '2025-08-15T12:00:00Z',
  },
]

const buildStep = (order: number) => ({
  id: order,
  step_id: `review-submit-step-${order}`,
  title: `Точка ${order}`,
  location: 'Минск',
  story: 'Шаг для отправки отзыва.',
  task: 'Введите любое слово.',
  hint: 'Подойдёт любой непустой ответ.',
  answer_pattern: { type: 'any_text', value: { min_length: 1 } },
  lat: 53.9,
  lng: 27.5667,
  maps_url: 'https://www.openstreetmap.org/?mlat=53.9&mlon=27.5667',
  image_url: null,
  order,
  is_intro: false,
  country_code: 'BY',
})

const submitBundle = {
  id: 91486,
  quest_id: SUBMIT_ID,
  title: 'E2E отправка отзыва',
  cover_url: null,
  steps: [buildStep(1)],
  finale: { text: 'Квест завершён.', video_url: null, poster_url: null },
  intro: null,
  storage_key: SUBMIT_ID,
  city: { id: 1, name: 'Минск', lat: 53.9, lng: 27.5667, country_code: 'BY' },
  rating_avg: null,
  rating_count: 0,
}

async function mockCatalogApis(page: Page) {
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url())
    const pathname = url.pathname.replace(/\/+$/, '')

    if (pathname.includes(`/quests/quest${MANY_ID}/reviews`)) {
      return fulfillJson(route, MOCK_REVIEWS)
    }
    if (pathname.includes('/reviews')) {
      return fulfillJson(route, { results: [], next: null })
    }
    if (pathname.endsWith('/quests') || pathname.endsWith('/api/quests')) {
      return fulfillJson(route, { results: CATALOG, next: null })
    }
    return route.fallback()
  })
}

/**
 * #2175: клик по карточке каталога — только когда она дорисована, в видимой
 * зоне и стоит на месте. Колонка каталога квестов прокручивается с
 * `scroll-behavior: smooth` (screens/tabs/QuestsScreen.styles.ts), и прокрутка
 * к цели внутри клика под нагрузкой хоста не давала Playwright двух одинаковых
 * кадров положения за 30 с. Ждём условие, а не время; при провале печатаем,
 * что было на экране.
 */
async function clickSettledCatalogCard(page: Page, testId: string): Promise<void> {
  const card = page.getByTestId(testId).first()
  await expect(card, `в каталоге нет карточки ${testId}`).toBeVisible()
  await card.scrollIntoViewIfNeeded()

  const samples: string[] = []
  try {
    await expect
      .poll(async () => {
        const box = await card.boundingBox()
        samples.push(box ? `${Math.round(box.x)},${Math.round(box.y)},${Math.round(box.width)}x${Math.round(box.height)}` : 'none')
        const [previous, current] = samples.slice(-2)
        return samples.length >= 2 && current !== 'none' && current === previous
      })
      .toBe(true)
    await expect(card).toBeInViewport()
  } catch (error) {
    const diagnostics = await page.evaluate(() => ({
      cards: document.querySelectorAll('[data-testid^="quest-card-"]').length,
      modalOpen: !!document.querySelector('[data-testid="quest-reviews-modal"]'),
      viewport: `${window.innerWidth}x${window.innerHeight}`,
    }))
    throw new Error(
      `карточка ${testId} не встала на место: ${JSON.stringify({ ...diagnostics, lastBoxes: samples.slice(-4) })}\n${String(error)}`,
    )
  }

  await card.click()
}

test.describe('#1486 quest review UGC', () => {
  test('catalog hides the average until 3 reviews and still opens the reader', async ({ page }) => {
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true })
    await preacceptCookies(page)
    await mockCatalogApis(page)

    for (const viewport of [
      { name: '1280', width: 1280, height: 900 },
      { name: '390', width: 390, height: 844 },
    ] as const) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      await gotoWithRetry(page, '/quests')

      await expect(page.getByTestId(`quest-card-${NONE_ID}`).first()).toBeVisible({
        timeout: WAIT_MS,
      })
      await expect(page.getByTestId(`quest-card-reviews-${NONE_ID}`)).toHaveCount(0)
      await expect(page.getByTestId(`quest-card-rating-${NONE_ID}`)).toHaveCount(0)
      await expect(page.getByTestId(`quest-card-reviews-${FEW_ID}`).first()).toBeVisible()
      await expect(page.getByTestId(`quest-card-rating-${FEW_ID}`)).toHaveCount(0)
      await expect(page.getByTestId(`quest-card-reviews-${MANY_ID}`).first()).toBeVisible()
      await expect(page.getByTestId(`quest-card-rating-${MANY_ID}`).first()).toBeVisible()

      await page.screenshot({
        path: path.join(ARTIFACT_DIR, `catalog-${viewport.name}.png`),
        fullPage: false,
      })
    }

    await clickSettledCatalogCard(page, `quest-card-reviews-${MANY_ID}`)
    const modal = page.getByTestId('quest-reviews-modal')
    await expect(modal).toBeVisible({ timeout: WAIT_MS })
    await expect(page.getByText('Тестовая Анна')).toBeVisible()
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'reader-many.png') })
    await page.getByTestId('quest-reviews-close').click()
    // Модалка уходит с анимацией: следующий клик — по каталогу, а не по её оверлею.
    await expect(modal, 'модалка отзывов не закрылась').toHaveCount(0)

    await clickSettledCatalogCard(page, `quest-card-reviews-${FEW_ID}`)
    await expect(page.getByTestId('quest-reviews-empty')).toBeVisible({ timeout: WAIT_MS })
    await expect(page.getByText('Пока нет отзывов')).toBeVisible()
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'reader-empty.png') })
  })

  test('finale submit shows an error that can be retried, then thanks only after 200', async ({
    page,
    baseURL,
  }) => {
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true })
    let reviewPosts = 0
    let servingHits = 0
    let cityHits = 0
    const postedBodies: unknown[] = []
    const reviewReads: { afterPosts: number; status: 404 | 200 }[] = []

    await preacceptCookies(page)
    await seedActionConsents(page)
    await ensureAuthedStorageFallback(page, { userId: USER_ID, userName: 'E2E' })
    if (!baseURL) throw new Error('Review submit fixture requires a Playwright baseURL')
    const origin = new URL(baseURL).origin
    const numericUserId = Number(USER_ID)
    const progressId = 1486
    const initialProgress: ApiQuestProgress = {
      id: progressId,
      user: numericUserId,
      quest: submitBundle.id,
      current_index: 0,
      unlocked_index: 0,
      answers: {},
      attempts: {},
      hints: {},
      skipped: {},
      show_map: true,
      completed: false,
      early_finish: false,
      completed_at: null,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    }
    const readProgress = (): ApiQuestProgress | null => progress
    let progress: ApiQuestProgress | null = null
    let progressReads = 0
    const unexpectedApi: string[] = []
    // The owner transport uses the exact decimal string; DRF returns a numeric PK.
    const expectedReview = {
      user: USER_ID,
      quest: submitBundle.id,
      rating: 5,
      liked: 'Сюжет',
      disliked: '',
    }
    const expectedReceipt = { id: 77, ...expectedReview, user: numericUserId }
    let savedReview: typeof expectedReceipt | null = null
    const catalogEntry = catalogQuest({
      quest_id: SUBMIT_ID,
      title: submitBundle.title,
      rating_avg: null,
      rating_count: 0,
      id: submitBundle.id,
    })
    // This account and all writes exist only in the fixture, never at the proxy.
    await page.route((url) => url.pathname.startsWith('/api/'), async (route) => {
      const request = route.request()
      const url = new URL(request.url())
      const method = request.method()
      const pathname = url.pathname.replace(/\/+$/, '')
      const rejectRequest = () => {
        unexpectedApi.push(`${method} ${pathname}`)
        return route.abort('blockedbyclient')
      }
      if (url.origin !== origin) return rejectRequest()
      const isRussian = url.searchParams.size === 1 && url.searchParams.get('lang') === 'ru'

      if (method === 'POST' && pathname === '/api/quest-reviews/create-only') {
        const headers = await request.allHeaders()
        if (!progress?.completed || headers['x-metravel-expected-owner'] !== USER_ID || headers['if-none-match'] !== '*') return rejectRequest()
        const body = request.postDataJSON()
        expect(body).toEqual(expectedReview)
        reviewPosts += 1
        postedBodies.push(body)
        if (reviewPosts === 1) return fulfillJson(route, { detail: 'save failed' }, 500)
        // Retry needs a fresh scoped absence observation after the failed request.
        expect(reviewReads).toContainEqual({ afterPosts: 1, status: 404 })
        expect(reviewPosts).toBe(2)
        expect(savedReview).toBeNull()
        savedReview = { ...expectedReceipt }
        return fulfillJson(route, savedReview, 200)
      }
      // The quest surface asks for road games; this fixture offers none.
      if (method === 'GET' && pathname === '/api/games/activities/for') {
        return fulfillJson(route, { count: 0, quiet: false, results: [] })
      }
      if (pathname === '/api/quest-progress') {
        if (method === 'GET') return fulfillJson(route, progress ? [progress] : [])
        if (method === 'POST' && !progress && request.postDataJSON()?.quest === submitBundle.id) {
          progress = { ...initialProgress }
          return fulfillJson(route, progress, 201)
        }
        return rejectRequest()
      }
      if (pathname === `/api/quest-progress/${progressId}` && method === 'PATCH' && progress) {
        const update = request.postDataJSON() as QuestProgressServerPayload
        progress = {
          ...progress,
          ...update,
          id: progressId,
          user: numericUserId,
          quest: submitBundle.id,
          completed_at: update.completed ? '2026-01-01T00:01:00Z' : progress.completed_at,
        }
        return fulfillJson(route, progress)
      }
      if (method !== 'GET') return rejectRequest()
      switch (pathname) {
        case `/api/quest-progress/quest/${SUBMIT_ID}`:
          progressReads += 1
          return progress ? fulfillJson(route, progress) : fulfillJson(route, { detail: 'Not found' }, 404)
        case '/api/user/me':
          return fulfillJson(route, { id: numericUserId, terms_accepted_current: true })
        case '/api/user/blocked':
          return fulfillJson(route, [])
        case '/api/user/me/verifications':
          return fulfillJson(route, {})
        case `/api/user/${USER_ID}/profile`:
          return fulfillJson(route, { id: numericUserId, user: numericUserId, first_name: 'E2E', last_name: 'User', avatar: null })
        case '/api/subscribe/status':
          return fulfillJson(route, { subscribed: false, email: '' })
        case `/api/quests/quest${submitBundle.id}/review/users/${USER_ID}`: {
          if ((await request.allHeaders())['x-metravel-expected-owner'] !== USER_ID) return rejectRequest()
          const status = savedReview ? 200 : 404
          reviewReads.push({ afterPosts: reviewPosts, status })
          return savedReview ? fulfillJson(route, savedReview, 200) : fulfillJson(route, { code: 'quest_review_absent' }, 404)
        }
        case `/api/quests/by-quest-id/${SUBMIT_ID}`:
          return fulfillJson(route, submitBundle)
        case `/api/quests/quest${submitBundle.id}/reviews`:
          return fulfillJson(route, { results: [], next: null })
        case '/api/travels/near-location':
          return fulfillJson(route, [])
        case '/api/achievements/me':
          return fulfillJson(route, { detail: 'Not available in fixture' }, 404)
      }
      if (isRussian && pathname === `/api/quests/serving/1/${SUBMIT_ID}`) {
        servingHits += 1
        return fulfillJson(route, {
          schema_version: 1,
          release_id: 'e2e-review-submit',
          city_id: 1,
          quest_slug: SUBMIT_ID,
          locale: 'ru',
          state: 'available',
          canonical_path: `/quests/1/${SUBMIT_ID}`,
          ru_source_path: `/quests/1/${SUBMIT_ID}`,
          versions: [],
        })
      }
      if (isRussian && pathname === '/api/quests/by-city/1') {
        cityHits += 1
        return fulfillJson(route, [catalogEntry])
      }
      if (pathname === '/api/quests') {
        return fulfillJson(route, { results: [catalogEntry], next: null })
      }
      return rejectRequest()
    })

    await page.setViewportSize({ width: 1280, height: 900 })
    await gotoWithRetry(page, `/quests/1/${SUBMIT_ID}`)
    const startButton = page.getByRole('button', { name: 'Начать квест' })
    await expect(startButton).toBeVisible({ timeout: WAIT_MS })
    await expect.poll(() => servingHits, { message: 'Quest serving fixture requested' }).toBeGreaterThan(0)
    await expect.poll(() => cityHits, { message: 'City quest classification fixture requested' }).toBeGreaterThan(0)
    await expect.poll(() => progressReads, { message: 'Initial quest progress requested' }).toBeGreaterThan(0)
    expect(readProgress()).toBeNull()
    await expect(page.getByTestId('quest-review-section')).toHaveCount(0)
    await startButton.click()

    const answer = page.getByPlaceholder('Опиши своими словами...', { exact: true })
    await expect(answer).toBeVisible({ timeout: 30_000 })
    const activeProgress = readProgress() ?? initialProgress
    expect(activeProgress.completed).toBe(false)
    expect(activeProgress.answers).not.toHaveProperty('review-submit-step-1')
    await answer.fill('ответ 1')
    await expect(answer).toHaveValue('ответ 1')
    await page.getByRole('button', { name: 'Сохранить ответ и продолжить', exact: true }).click()
    await expect.poll(readProgress).toMatchObject({
      current_index: 1,
      unlocked_index: 1,
      answers: { 'review-submit-step-1': 'ответ 1' },
      completed: true,
    })
    await expect(page.getByText('Квест завершён.', { exact: true }).first()).toBeVisible({
      timeout: 30_000,
    })

    const section = page.getByTestId('quest-review-section')
    await expect(section).toBeVisible({ timeout: WAIT_MS })
    const fiveStar = section.getByRole('button', { name: 'Оценить на 5 из 5' }).last()
    await expect(fiveStar).toBeEnabled({ timeout: WAIT_MS })
    await fiveStar.click()
    await section.getByPlaceholder('Расскажите, что было интересно').fill('Сюжет')
    await expect(section.getByTestId('quest-review-section-submit')).toBeEnabled({ timeout: WAIT_MS })
    await section.getByTestId('quest-review-section-submit').click()

    await expect(section.getByTestId('quest-review-section-error')).toBeVisible({ timeout: WAIT_MS })
    await expect(section.getByText('Спасибо за отзыв!')).toHaveCount(0)
    await expect(section.getByPlaceholder('Расскажите, что было интересно')).toHaveValue('Сюжет')
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'submit-error.png') })
    expect(reviewPosts).toBe(1)
    expect(savedReview).toBeNull()
    expect(reviewReads).toContainEqual({ afterPosts: 0, status: 404 })
    expect(reviewReads).toContainEqual({ afterPosts: 1, status: 404 })
    await expect(section.getByTestId('quest-review-section-submit')).toBeEnabled()

    await section.getByTestId('quest-review-section-submit').click()
    await expect(section.getByText('Спасибо за отзыв!')).toBeVisible({ timeout: WAIT_MS })
    await expect(section.getByTestId('quest-review-section-error')).toHaveCount(0)
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'submit-success.png') })

    expect(reviewPosts).toBe(2)
    expect(savedReview).toEqual(expectedReceipt)
    for (const body of postedBodies) {
      expect(body).toEqual(expectedReview)
    }
    expect(unexpectedApi, 'Unexpected API requests were blocked').toEqual([])
    fs.writeFileSync(
      path.join(ARTIFACT_DIR, 'submit.json'),
      JSON.stringify({ reviewPosts, postedBodies, reviewReads, servingHits, cityHits, progress }, null, 2),
    )
  })
})
