/** @jest-environment node */
// #5282: пометка «по желанию» в названии точки переживает перевод.
//
// Плашку роли «Точка по желанию» интерфейс прячет, только если пометку в
// названии узнаёт `hasQuestOptionalTitleMarker` (`components/quests/questMapPoints.ts`).
// Перевод названия — свободный текст, и новая формулировка переводчика давала
// двойную пометку: слова в названии и плашку рядом (#2319, #4030, #5273).
// Проверка конвейера перевода читает то же правило, что и приложение.
import { TOWER_ID, makeBundle, makePolishTranslation } from './questTranslate.fixtures'

const { runStructuralChecks } = require('@/scripts/lib/questTranslation/checks')
const { artifactPaths, buildTask, planSteps, sourceFromBundle } = require('@/scripts/lib/questTranslation/task')
const { getQuestPointRoleAnnotation } = require('@/components/quests/questMapPoints')

type Json = Record<string, any>

const RU_TITLE = 'Привал у башни (по желанию)'

const bundleWith = (title: string, pointRole: string | null) => {
  const bundle = makeBundle() as Json
  return {
    ...bundle,
    steps: bundle.steps.map((step: Json) => (step.id === TOWER_ID ? { ...step, title, point_role: pointRole } : step)),
  }
}

const makeTask = (bundle: Json) => {
  const source = sourceFromBundle(bundle)
  return buildTask({
    bundle,
    locale: 'pl',
    sourceLocale: 'ru',
    plan: planSteps({ source, statusRow: null, existing: null, force: false }),
    existing: null,
    glossary: [],
    acceptedNames: [],
    paths: artifactPaths('.codex-temp/quest-translations', 'pl', bundle.quest_id),
    notes: [],
  })
}

const translationWith = (title: string) => {
  const translation = makePolishTranslation() as Json
  return {
    ...translation,
    steps: translation.steps.map((step: Json) => (step.step_id === TOWER_ID ? { ...step, title } : step)),
  }
}

const markerCheck = (task: Json, title: string) =>
  runStructuralChecks({ task, translation: translationWith(title) }).find(
    (row: Json) => row.check === 'optional_marker' && row.step_id === TOWER_ID,
  )

describe('quest translation: optional point marker (#5282)', () => {
  const task = makeTask(bundleWith(RU_TITLE, 'optional'))

  it('несёт роль точки в задание, не меняя остальной снимок источника', () => {
    const tower = task.source.steps.find((step: Json) => step.step_id === TOWER_ID)
    expect(tower.point_role).toBe('optional')
    expect(task.source.steps.find((step: Json) => step.is_intro).point_role).toBe('start')
  })

  it.each([
    'Popas przy wieży (opcjonalnie)',
    'Popas przy wieży — dla chętnych',
    'Popas przy wieży, jeśli chcesz',
  ])('принимает перевод с распознаваемой пометкой: %s', (title) => {
    expect(markerCheck(task, title)).toMatchObject({ ok: true, detail: '' })
    // То же название в приложении: плашка роли скрыта, пометка одна.
    expect(getQuestPointRoleAnnotation(title, 'optional')).toBeNull()
  })

  it.each(['Popas przy wieży (na życzenie)', 'Popas przy wieży'])(
    'отклоняет перевод, в котором пометку не узнаёт общее правило: %s',
    (title) => {
      const row = markerCheck(task, title)
      expect(row.ok).toBe(false)
      expect(row.detail).toContain('2-tower')
      expect(row.detail).toContain(title)
      expect(row.detail).toContain('utils/questOptionalTitleMarker.js')
      // Именно этот случай и даёт дубль в приложении: плашка остаётся.
      expect(getQuestPointRoleAnnotation(title, 'optional')).not.toBeNull()
    },
  )

  it('не трогает обязательную точку с похожими словами в названии', () => {
    const required = makeTask(bundleWith('Башня: вход по желанию хранителя', 'required'))
    expect(markerCheck(required, 'Wieża: wejście za zgodą strażnika')).toMatchObject({ ok: true })
  })

  it('точку без роли проверяет по названию: роль бэкенд выводит сам', () => {
    const unclassified = makeTask(bundleWith(RU_TITLE, null))
    expect(markerCheck(unclassified, 'Popas przy wieży (na życzenie)').ok).toBe(false)
    expect(markerCheck(unclassified, 'Popas przy wieży (opcjonalnie)').ok).toBe(true)
  })

  it('задание без роли (собрано до #5282) проверяется по названию', () => {
    const legacy = {
      ...task,
      source: { ...task.source, steps: task.source.steps.map(({ point_role: _role, ...step }: Json) => step) },
    }
    expect(markerCheck(legacy, 'Popas przy wieży (na życzenie)').ok).toBe(false)
  })

  it('русское название без пометки ничего не требует от перевода', () => {
    const plain = makeTask(bundleWith('Привал у башни', 'optional'))
    expect(markerCheck(plain, 'Popas przy wieży').ok).toBe(true)
  })
})
