import { test, expect } from './fixtures'
import { createQuestFixture } from './helpers/questWizardFixture'

for (const width of [390, 1440]) {
  const quest = createQuestFixture({
    questId: 'e2e-free-answer-quest',
    questTitle: 'E2E-квест со свободным ответом',
    questNumericId: 93_609,
    progressId: 90_609,
    viewport: { width, height: 900 },
    points: [
      {
        id: 'free-point',
        lat: 53.9023,
        lng: 27.5619,
        task: 'Что тебе запомнилось?',
        answerPattern: { type: 'any_text', value: { min_length: 4 } },
      },
      {
        id: 'exact-point',
        lat: 53.9032,
        lng: 27.5619,
        task: 'Из чего сложены стены?',
        answerPattern: { type: 'exact', value: 'камень' },
      },
    ],
  })

  test(`@smoke #3609: свободный ответ отличим от проверяемого, ${width}px`, async ({ page }) => {
    await quest.open(page)
    const field = page.getByPlaceholder(/Опиши своими словами/)
    const save = page.getByRole('button', { name: 'Сохранить ответ и продолжить', exact: true })
    await expect(field).toHaveAccessibleDescription(/правильного варианта нет.*4 символа/)
    await expect(save).toHaveText('Сохранить ответ и продолжить')
    await field.fill('да')
    await save.click()
    await expect(page.getByRole('alert').filter({ hasText: 'Слишком коротко — напиши хотя бы 4 символа.' })).toBeVisible()
    await expect(field).toHaveAttribute('aria-invalid', 'true')
    await expect(field).toHaveAccessibleDescription(/правильного варианта нет.*Слишком коротко/)
    await expect(save).toBeVisible()

    await field.fill('Мне запомнились окна')
    await save.click()
    const progress = width === 390
      ? page.getByRole('button', { name: /Маршрут: Точка 2 из 2/ })
      : page.getByText('Задания: 1 / 2', { exact: true })
    await expect(progress).toBeVisible()
    await expect(save).toHaveCount(0)

    const exactAnswer = page.getByPlaceholder(/Ваш ответ/)
    const check = page.getByRole('button', { name: 'Проверить ответ', exact: true })
    await exactAnswer.fill('дерево')
    await check.click()
    await expect(page.getByText('Неверный ответ', { exact: true })).toBeVisible()
    await expect(progress).toBeVisible()
    await expect(exactAnswer).toBeVisible()
  })
}
