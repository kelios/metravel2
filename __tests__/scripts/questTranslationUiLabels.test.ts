// #3799: подпись кнопки мастера в переводе квеста.
//
// После переименования кнопки в PL-интерфейсе (#3372: «Rozpocznij zadanie» →
// «Rozpocznij quest») ~119 опубликованных PL-интро звали кнопку, которой на
// экране нет, а структурные проверки этого не видели. Проверка `ui_labels`
// даёт отказ шага; `planUiLabelFix` меняет прежнюю подпись на действующую, а
// `verifyUiLabelOnlyDiff` пропускает публикацию без смысловой проверки, только
// когда обратная подстановка возвращает принятый текст байт в байт.
import { INTRO_ID, makeBundle, makePolishTranslation } from './questTranslate.fixtures'

const { runStructuralChecks } = require('@/scripts/lib/questTranslation/checks')
const { artifactPaths, buildTask, collectUiLabels, planSteps, sourceFromBundle } = require('@/scripts/lib/questTranslation/task')
const {
  findUiLabelMismatches,
  planUiLabelFix,
  quotedLabels,
  verifyUiLabelOnlyDiff,
} = require('@/scripts/lib/questTranslation/uiLabels')

type Json = Record<string, any>

const source = sourceFromBundle(makeBundle())
const uiLabels = collectUiLabels({ source, sourceLocale: 'ru', locale: 'pl' })
const task = buildTask({
  bundle: makeBundle(),
  locale: 'pl',
  sourceLocale: 'ru',
  plan: planSteps({ source, statusRow: null, existing: null, force: false }),
  existing: null,
  glossary: [],
  acceptedNames: [],
  paths: artifactPaths('.codex-temp/quest-translations', 'pl', 'demo-quest'),
  notes: [],
})

const withIntroTask = (text: string) => {
  const translation = makePolishTranslation() as Json
  translation.steps[0] = { ...translation.steps[0], task: text }
  return translation
}
const introUiCheck = (translation: Json, sourceTask?: string) => {
  const ownTask = sourceTask === undefined
    ? task
    : { ...task, source: { ...task.source, steps: task.source.steps.map((step: Json) => (step.step_id === INTRO_ID ? { ...step, task: sourceTask } : step)) } }
  return runStructuralChecks({ task: ownTask, translation, uiLabels }).find(
    (entry: Json) => entry.step_id === INTRO_ID && entry.check === 'ui_labels',
  )
}

describe('проверка ui_labels — цитата кнопки совпадает с подписью интерфейса', () => {
  it('верная кнопка: «Rozpocznij quest» — шаг зелёный', () => {
    expect(introUiCheck(withIntroTask('Naciśnij „Rozpocznij quest” — trop zaczyna się przy bramie.'))).toMatchObject({ ok: true })
  })

  it('неверная кнопка: «Rozpocznij zadanie» — ОТКАЗ шага с действующей подписью в причине', () => {
    const entry = introUiCheck(withIntroTask('Naciśnij „Rozpocznij zadanie” — trop zaczyna się przy bramie.'))
    expect(entry).toMatchObject({ ok: false })
    expect(entry.detail).toContain('шаг «intro»')
    expect(entry.detail).toContain('«Rozpocznij quest»')
    expect(entry.detail).toContain('«Rozpocznij zadanie»')
  })

  it('текст без кнопки: источник кнопку не цитирует — проверять нечего', () => {
    const plain = withIntroTask('Trop zaczyna się przy bramie.')
    expect(introUiCheck(plain, 'След начинается у ворот.')).toMatchObject({ ok: true })
  })

  it('прежняя подпись — отказ, даже когда источник кнопку в кавычки не взял', () => {
    const stale = withIntroTask('Naciśnij „Rozpocznij zadanie” — trop zaczyna się przy bramie.')
    expect(introUiCheck(stale, 'Нажми кнопку старта — след начинается у ворот.')).toMatchObject({ ok: false })
  })

  it('EN-кавычки ‘…’ и точка внутри цитаты — не расхождение', () => {
    const step = { task: 'Tap ‘Start quest’ and walk, then tap “Next.”' }
    const en = collectUiLabels({ source, sourceLocale: 'ru', locale: 'en' })
    expect(findUiLabelMismatches({ task: 'Нажми «Начать квест» и иди, потом нажми «Далее».' }, step, en)).toEqual([])
    expect(quotedLabels('tap “Next.”')).toEqual([{ start: 5, end: 9, core: 'Next' }])
  })
})

describe('fix-ui-labels: замена без повторной смысловой проверки', () => {
  const stalePublished = () => ({ ...withIntroTask('Naciśnij „Rozpocznij zadanie” — trop zaczyna się przy bramie.'), status: 'published' })

  it('меняет только ядро цитаты; обратная подстановка даёт принятый текст', () => {
    const accepted = stalePublished()
    const plan = planUiLabelFix({ source, accepted, uiLabels })
    expect(plan.translation.steps[0].task).toBe('Naciśnij „Rozpocznij quest” — trop zaczyna się przy bramie.')
    expect(plan.replacements).toEqual([{ step_id: INTRO_ID, field: 'task', offset: 10, from: 'Rozpocznij zadanie', to: 'Rozpocznij quest' }])
    expect(plan.unresolved).toEqual([])
    expect(verifyUiLabelOnlyDiff({ source, accepted, candidate: plan.translation, replacements: plan.replacements, uiLabels })).toEqual([])
  })

  it('любой иной diff закрывает путь без проверяющего', () => {
    const accepted = stalePublished()
    const plan = planUiLabelFix({ source, accepted, uiLabels })
    const tampered = JSON.parse(JSON.stringify(plan.translation))
    tampered.steps[0].task = tampered.steps[0].task.replace('przy bramie', 'przy wieży')
    expect(verifyUiLabelOnlyDiff({ source, accepted, candidate: tampered, replacements: plan.replacements, uiLabels })).toEqual([
      expect.stringContaining('не совпадает с принятым переводом'),
    ])
    const relabeled = { ...plan.replacements[0], to: 'Następny' }
    expect(verifyUiLabelOnlyDiff({ source, accepted, candidate: plan.translation, replacements: [relabeled], uiLabels }).length).toBeGreaterThan(0)
  })

  it('ручной перевод и подпись не из реестра — не трогаются, уходят обычным путём', () => {
    const human = stalePublished()
    human.steps[0] = { ...human.steps[0], origin: 'human' }
    expect(planUiLabelFix({ source, accepted: human, uiLabels })).toMatchObject({ replacements: [], human: [INTRO_ID] })

    const invented = { ...withIntroTask('Naciśnij „Zaczynamy” — trop zaczyna się przy bramie.'), status: 'published' }
    const plan = planUiLabelFix({ source, accepted: invented, uiLabels })
    expect(plan.replacements).toEqual([])
    expect(plan.unresolved).toEqual([expect.objectContaining({ step_id: INTRO_ID, field: 'task', found: ['Zaczynamy'] })])
  })
})
