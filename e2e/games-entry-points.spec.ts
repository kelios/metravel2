import type { Page, Route } from '@playwright/test'

import { expect, test } from './fixtures'
import { gotoWithRetry, preacceptCookies } from './helpers/navigation'
import { createQuestFixture } from './helpers/questWizardFixture'

/**
 * Спринт 48, линия g4 «Входы из разделов»: блок занятий вне статьи.
 * #4278 — квест: «Пока едете к старту» на интро, «Продолжить день» на засчитанном финале,
 *   и ни одного игрового запроса и блока во время прохождения;
 *   город квестов — рельс только при своём занятии города; срез «Для детей» — строка в /games.
 * Каталог игр замокан: пустой ответ = блока нет, ничего не выдумывается.
 */

const card = {
  slug: 'viktorina-minsk', legacy_id: '', kind: 'quiz', engine: '', edition: 1,
  title: 'Минск за 10 вопросов', summary: '', content_locale: 'ru', source_locale: 'ru', available_locales: ['ru'],
  language_neutral: false, audience: [], age_min: null, age_max: null, players_min: 1, players_max: null,
  situations: [], minutes_min: null, minutes_max: null, works_offline: false, plays_aloud: false, quiet_mode: false,
  cover_url: null, cover_origin: '', print_url: null, print_locale: null, country_codes: ['BY'],
}

async function mockActivitiesFor(page: Page, body: unknown): Promise<string[]> {
  const seen: string[] = []
  await page.route(/\/api\/games\/activities\/for\//, async (route: Route) => {
    seen.push(route.request().url())
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
  })
  return seen
}

const withCityGame = {
  count: 1, quiet: false,
  results: [{ ...card, match_level: 'city', match_target_id: '1' }],
}

test.describe('games in the quest (#4278)', () => {
  const quest = createQuestFixture({
    questId: 'e2e-games-slot-quest',
    questTitle: 'E2E-квест блока игр',
    questNumericId: 94_278,
    progressId: 94_279,
    points: [
      { id: 'games-step-1', lat: 53.9023, lng: 27.5619 },
      { id: 'games-step-2', lat: 53.9032, lng: 27.5619 },
    ],
    beforeStart: async (page) => {
      const slot = page.getByTestId('activity-slot-quest_page')
      await expect(slot).toBeVisible({ timeout: 30_000 })
      await expect(slot.getByText('Пока едете к старту')).toBeVisible()
      await expect(slot.getByRole('link', { name: /Минск за 10 вопросов/ }))
        .toHaveAttribute('href', '/games/viktorina-minsk?from=slot')
    },
  })

  test('intro shows the block, the walk shows none, the counted finale shows «Продолжить день»', async ({ page }) => {
    const requests = await mockActivitiesFor(page, withCityGame)
    await quest.open(page)

    // Прохождение: блок не рисуется ни на одном шаге, и игровых запросов за шаги не прибавляется.
    // Проверяется рамка: она появляется вместе с шагом, синхронно, ещё до ленивого чанка и
    // запроса, — её отсутствие не может оказаться «ещё не успела загрузиться».
    const beforeWalk = requests.length
    await expect(page.getByTestId('activity-slot-frame-quest_page')).toHaveCount(0)
    await quest.answerCurrentStep(page, 'ответ', 1)
    await expect(page.getByTestId('activity-slot-frame-quest_page')).toHaveCount(0)
    await expect(page.getByTestId('activity-slot-frame-quest_finale')).toHaveCount(0)
    expect(requests.length).toBe(beforeWalk)

    await quest.answerCurrentStep(page, 'ответ', 2)
    const finale = page.getByTestId('activity-slot-quest_finale')
    await expect(finale).toBeVisible({ timeout: 30_000 })
    await expect(finale.getByText('Продолжить день')).toBeVisible()
    expect(requests.every(url => url.includes('quest=e2e-games-slot-quest'))).toBe(true)
  })

  test('an empty quest context draws no block on the intro', async ({ page }) => {
    const requests = await mockActivitiesFor(page, { count: 0, quiet: false, results: [] })
    const emptyQuest = createQuestFixture({
      questId: 'e2e-games-slot-empty',
      questTitle: 'E2E-квест без игр',
      questNumericId: 94_280,
      progressId: 94_281,
      points: [{ id: 'empty-step-1', lat: 53.9023, lng: 27.5619 }],
      beforeStart: async (page) => {
        await expect.poll(() => requests.length, { timeout: 30_000 }).toBeGreaterThan(0)
        await expect(page.getByTestId('activity-slot-frame-quest_page')).toHaveCount(0)
      },
    })
    await emptyQuest.open(page)
  })
})

test.describe('games on the quest city page (#4278)', () => {
  test('the city rail appears only with an own city activity', async ({ page }) => {
    await preacceptCookies(page)
    const requests = await mockActivitiesFor(page, withCityGame)
    await gotoWithRetry(page, '/quests/1')
    const rail = page.getByTestId('activity-slot-city_landing')
    await expect(rail).toBeAttached({ timeout: 45_000 })
    await rail.scrollIntoViewIfNeeded()
    await expect(rail.getByText('Ещё в этом городе: игры и раскраски')).toBeVisible()
    await expect(rail.getByTestId('activity-slot-card-viktorina-minsk')).toBeVisible()
    expect(requests[0]).toContain('city=1')
  })

  test('a country quiz alone gives no rail', async ({ page }) => {
    await preacceptCookies(page)
    const requests = await mockActivitiesFor(page, {
      count: 1, quiet: false, results: [{ ...card, slug: 'quiz-belarus', match_level: 'country', match_target_id: 'BY' }],
    })
    await gotoWithRetry(page, '/quests/1')
    await expect.poll(() => requests.length, { timeout: 45_000 }).toBeGreaterThan(0)
    // Рамка стоит до разбора ответа и снимается только решением «показать нечего».
    await expect(page.getByTestId('activity-slot-frame-city_landing')).toHaveCount(0)
    await expect(page.getByTestId('activity-slot-city_landing')).toHaveCount(0)
  })
})

test.describe('the kids slice of the quest catalog (#4278)', () => {
  test('ends with the line to games for the road', async ({ page }) => {
    await preacceptCookies(page)
    await gotoWithRetry(page, '/quests?slice=kids')
    const line = page.getByTestId('quests-kids-games-line')
    await expect(line).toBeAttached({ timeout: 45_000 })
    await expect(line).toHaveAttribute('href', '/games')
    await expect(line).toHaveText(/Ещё для детей: игры в дорогу/)
  })
})
