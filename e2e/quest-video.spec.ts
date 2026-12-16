import type { Page, Route } from '@playwright/test'

import { test, expect } from './fixtures'
import { seedActionConsents } from './helpers/actionConsent'
import { ensureAuthedStorageFallback, mockFakeAuthApis } from './helpers/auth'
import { isRecoverableReactHydrationError } from './helpers/consoleGuards'
import { preacceptCookies } from './helpers/navigation'
import { waitForAccountQuestStart } from './helpers/questWizardFixture'

const QUEST_ID = 'e2e-video-quest'
const YOUTUBE_ID = 'dQw4w9WgXcQ'
const QUEST_CITY_ID = '1'
const USER_ID = '1'
const PROGRESS_ID = 91_004

const questMeta = {
  id: 91_004,
  quest_id: QUEST_ID,
  title: 'E2E-квест с видео',
  points: 1,
  city_id: QUEST_CITY_ID,
  city_name: 'Минск',
  country_id: '1',
  country_name: 'Беларусь',
  country_code: 'BY',
  lat: 53.9023,
  lng: 27.5619,
  duration_min: 45,
  difficulty: 'easy',
  tags: {},
  pet_friendly: true,
  cover_url: null,
  rating_avg: null,
  rating_count: 0,
  user_rating: null,
  completions_count: 0,
  is_completed_by_me: false,
  first_completer: null,
}

const questBundle = {
  id: questMeta.id,
  quest_id: QUEST_ID,
  title: questMeta.title,
  cover_url: null,
  steps: [
    {
      id: 1,
      step_id: 'video-step',
      title: 'Финальная точка',
      location: 'Минск',
      story: 'Детерминированный шаг для проверки видео в финале.',
      task: 'Введите любое слово.',
      hint: 'Подойдёт любой непустой ответ.',
      answer_pattern: { type: 'any_text', value: { min_length: 1 } },
      lat: 53.9023,
      lng: 27.5619,
      maps_url: 'https://www.openstreetmap.org/?mlat=53.9023&mlon=27.5619',
      image_url: null,
      order: 1,
      is_intro: false,
      country_code: 'BY',
    },
  ],
  finale: {
    text: 'Квест завершён.',
    video_url: `https://www.youtube.com/watch?v=${YOUTUBE_ID}`,
    poster_url: null,
  },
  intro: null,
  storage_key: QUEST_ID,
  city: {
    id: 1,
    name: 'Минск',
    lat: 53.9023,
    lng: 27.5619,
    country_code: 'BY',
  },
  rating_avg: null,
  rating_count: 0,
  user_rating: null,
  completions_count: 0,
  is_completed_by_me: false,
  first_completer: null,
}

const fulfillJson = (route: Route, value: unknown) =>
  route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(value),
  })

const mockQuestApis = async (page: Page) => {
  // #4238: the finale opens only after the account's server row confirms the
  // completion; a guest who finishes gets the sign-in gate instead. The row is
  // live: a PATCH updates it and the response echoes it, like the real API.
  let serverRow: Record<string, unknown> = {
    id: PROGRESS_ID,
    quest: questMeta.id,
    quest_id: QUEST_ID,
    current_index: 0,
    unlocked_index: 0,
    answers: {},
    attempts: {},
    hints: {},
    show_map: true,
    completed: false,
    skipped: {},
    early_finish: false,
    updated_at: '2026-08-01T00:00:00Z',
  }

  await page.route('**/api/**', (route) => {
    const pathname = new URL(route.request().url()).pathname

    if (pathname.includes(`/quests/by-quest-id/${QUEST_ID}/`)) {
      return fulfillJson(route, questBundle)
    }
    if (pathname.endsWith(`/quest-progress/quest/${QUEST_ID}/`)) {
      return fulfillJson(route, serverRow)
    }
    if (pathname.endsWith(`/quest-progress/${PROGRESS_ID}/`)) {
      let body: Record<string, unknown> | null = null
      try {
        body = route.request().postDataJSON()
      } catch {
        body = null
      }
      if (body) serverRow = { ...serverRow, ...body, updated_at: new Date().toISOString() }
      return fulfillJson(route, serverRow)
    }
    if (pathname.includes('/quest-answer-attempts/bulk/')) {
      return fulfillJson(route, { accepted: 0, duplicates: 0, rejected: 0 })
    }
    if (pathname.includes(`/quests/quest${QUEST_ID}/reviews/`)) {
      return fulfillJson(route, [])
    }
    if (pathname.endsWith('/quests/near-location/')) {
      return fulfillJson(route, { results: [], count: 0 })
    }
    if (pathname.endsWith('/quests/')) {
      return fulfillJson(route, [questMeta])
    }

    return fulfillJson(route, {})
  })

  // Registered after the catch-all, so these account reads win over it.
  await mockFakeAuthApis(page)

  // The test validates our embed contract, not YouTube availability.
  await page.route('https://www.youtube.com/embed/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Video fixture</title>' }),
  )
}

// This spec owns a synthetic signed-in session: an inherited account or a
// service worker could bypass the mocks or hydrate another owner.
test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' })

test.describe('Quest finale video', () => {
  test('a completed quest renders its normalized YouTube finale embed without media errors', async ({ page }) => {
    const pageErrors: string[] = []
    const mediaErrors: string[] = []

    page.on('pageerror', (error) => pageErrors.push(error.message))
    page.on('console', (message) => {
      const text = message.text()
      if (text.includes('[WebVideo] Video error') || text.includes('Failed to load media')) {
        mediaErrors.push(text)
      }
    })

    await preacceptCookies(page)
    await seedActionConsents(page)
    await ensureAuthedStorageFallback(page, { userId: USER_ID, userName: 'Quest E2E User' })
    await page.setViewportSize({ width: 1280, height: 900 })
    await mockQuestApis(page)

    // This fixture does not exist in the static export. Enter it through the real
    // catalog link so the test exercises the same client-side route as a user,
    // instead of hydrating generic index HTML at a fabricated detail URL.
    await page.goto('/quests', { waitUntil: 'domcontentloaded' })
    const questCard = page.getByTestId(`quest-card-${QUEST_ID}`)
    await expect(questCard).toBeVisible({ timeout: 30_000 })
    await expect(questCard).toHaveAttribute('href', `/quests/${QUEST_CITY_ID}/${QUEST_ID}`)
    await expect(questCard).toHaveJSProperty('tagName', 'A')
    await questCard.click()
    await expect(page).toHaveURL(new RegExp(`/quests/${QUEST_CITY_ID}/${QUEST_ID}$`))

    await page.getByRole('button', { name: 'Начать квест', exact: true }).click()
    await waitForAccountQuestStart(page, questBundle.storage_key, USER_ID)

    const answer = page.getByRole('textbox', { name: 'Ваш ответ:', exact: true })
    await expect(answer).toBeVisible({ timeout: 30_000 })
    await expect(answer).toHaveAttribute('placeholder', /Опиши своими словами/i)
    await answer.fill('готово')
    await page.getByRole('button', { name: 'Сохранить ответ и продолжить', exact: true }).click()

    const finaleVideo = page.locator(`iframe[src*="youtube.com/embed/${YOUTUBE_ID}"]`)
    await expect(finaleVideo).toBeVisible({ timeout: 15_000 })
    await expect(finaleVideo).toHaveAttribute(
      'src',
      `https://www.youtube.com/embed/${YOUTUBE_ID}?autoplay=1&playsinline=1&rel=0&modestbranding=1`,
    )
    await expect(page.getByText('Квест завершён.', { exact: true })).toBeVisible()

    const unexpectedPageErrors = pageErrors.filter(
      (message) => !isRecoverableReactHydrationError(message),
    )
    expect(unexpectedPageErrors, `page errors: ${pageErrors.join('\n')}`).toHaveLength(0)
    expect(mediaErrors, `media errors: ${mediaErrors.join('\n')}`).toHaveLength(0)
  })
})
