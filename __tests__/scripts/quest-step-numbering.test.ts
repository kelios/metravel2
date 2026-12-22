// Номер точки рисует интерфейс, поэтому в названии его быть не должно (#5271):
// «2 | 2. Букет у каменного бортика» — один номер от приложения, второй из title.
// Прежнее правило #1804 требовало, чтобы они совпадали; теперь номер в названии
// запрещён, и расходиться нечему.
import { runNodeCli } from './cli-test-utils'

const { findNumberedTitles, pickTranslated, splitByAllow } = require('@/scripts/scan-quest-step-numbering')
const { leadingOrdinal, stripLeadingOrdinal } = require('@/scripts/lib/questStepTitleNumber')

const step = (over: Record<string, unknown> = {}) => ({
  step_id: 'point',
  title: 'Точка',
  order: 1,
  is_intro: false,
  ...over,
})

const bundle = { quest_id: 'kids-quest' }

describe('leadingOrdinal — что считается порядковым префиксом', () => {
  it.each([
    ['7. Логово базилишка', 7, 'Логово базилишка'],
    ['7) Логово базилишка', 7, 'Логово базилишка'],
    ['12. Двор с часами', 12, 'Двор с часами'],
    ['  3.  Мост', 3, 'Мост'],
    ['2. 1812 год на стене', 2, '1812 год на стене'],
  ])('«%s» — префикс %d, название «%s»', (title, number, rest) => {
    expect(leadingOrdinal(title)).toEqual(expect.objectContaining({ number, rest }))
    expect(stripLeadingOrdinal(title)).toBe(rest)
  })

  it.each([
    '1812 год',
    '33 коровы',
    '61 метр и опоры, каких нет больше нигде в Беларуси',
    '1812. Пожар Москвы',
    '3.14 и другие числа',
    '1.05 — день труда',
    '7.',
    '7. ',
    'Точка 7. Логово',
    '☕ Кофе (по желанию)',
    '',
  ])('«%s» — не префикс, название не трогается', (title) => {
    expect(leadingOrdinal(title)).toBeNull()
    expect(stripLeadingOrdinal(title)).toBe(title)
  })

  it('не падает на не-строке', () => {
    expect(leadingOrdinal(null)).toBeNull()
    expect(leadingOrdinal(undefined)).toBeNull()
  })
})

describe('findNumberedTitles', () => {
  it('молчит, когда номеров в названиях нет', () => {
    const steps = [
      step({ step_id: 'intro', is_intro: true, order: 0, title: 'Интро' }),
      step({ step_id: '1-a', order: 1, title: 'Первая' }),
      step({ step_id: '2-b', order: 2, title: 'Вторая' }),
    ]
    expect(findNumberedTitles(bundle, steps)).toEqual([])
  })

  it('ловит номер, даже когда он совпадает с позицией: интерфейс покажет его дважды', () => {
    const steps = [
      step({ step_id: '1-a', order: 1, title: '1. Первая' }),
      step({ step_id: '2-b', order: 2, title: '2. Букет у каменного бортика' }),
    ]
    expect(findNumberedTitles(bundle, steps)).toEqual([
      expect.objectContaining({ stepId: '1-a', titleNumber: 1, position: 1 }),
      expect.objectContaining({ stepId: '2-b', titleNumber: 2, position: 2, title: '2. Букет у каменного бортика' }),
    ])
  })

  it('ловит и разошедшийся номер — случай #1804 с остановкой «по желанию»', () => {
    const steps = [
      step({ step_id: '1-a', order: 1, title: 'Первая' }),
      step({ step_id: 'icecream', order: 2, title: '✨ Мороженое (по желанию)' }),
      step({ step_id: '2-b', order: 3, title: '2. Вторая' }),
    ]
    expect(findNumberedTitles(bundle, steps)).toEqual([
      expect.objectContaining({ stepId: '2-b', titleNumber: 2, position: 3 }),
    ])
  })

  it('привал без номера не трогает', () => {
    const steps = [
      step({ step_id: 'cafe', order: 1, title: '☕ Кофе (по желанию)' }),
      step({ step_id: '1-a', order: 2, title: 'Первая' }),
    ]
    expect(findNumberedTitles(bundle, steps)).toEqual([])
  })

  it('название, которое по смыслу начинается с числа, не краснит', () => {
    const steps = [
      step({ step_id: 'year', order: 1, title: '1812 год' }),
      step({ step_id: 'cows', order: 2, title: '33 коровы' }),
      step({ step_id: 'bridge', order: 3, title: '61 метр и опоры, каких нет больше нигде в Беларуси' }),
      step({ step_id: 'fire', order: 4, title: '1812. Пожар Москвы' }),
    ]
    expect(findNumberedTitles(bundle, steps)).toEqual([])
  })

  it('считает позицию по order, а не по порядку в массиве', () => {
    const steps = [
      step({ step_id: '2-b', order: 2, title: '2) Вторая' }),
      step({ step_id: '1-a', order: 1, title: 'Первая' }),
    ]
    expect(findNumberedTitles(bundle, steps)).toEqual([
      expect.objectContaining({ stepId: '2-b', titleNumber: 2, position: 2 }),
    ])
  })

  it('интро не проверяет: номера у него интерфейс не рисует', () => {
    const steps = [
      step({ step_id: 'intro', is_intro: true, order: 0, title: '1. Интро' }),
      step({ step_id: '1-a', order: 1, title: 'Первая' }),
    ]
    expect(findNumberedTitles(bundle, steps)).toEqual([])
  })
})

describe('--locale', () => {
  it('русский источник, отданный вместо отсутствующего перевода, переводом не считается', () => {
    const bundles = [
      { quest_id: 'translated', content_locale: 'pl' },
      { quest_id: 'fallback', content_locale: 'ru' },
    ]
    expect(pickTranslated(bundles, 'pl').map((row: { quest_id: string }) => row.quest_id)).toEqual(['translated'])
  })

  it.each([
    [['--locale=xx'], 'нужна локаль перевода'],
    [['--locale=ru'], 'русский источник — без --locale'],
    [['--locale=pl', '--source=scripts/minsk-kids-quest-data.js'], 'с --source несовместим'],
  ])('%j — ошибка вызова до обращения к сети', (args, message) => {
    const result = runNodeCli(['scripts/scan-quest-step-numbering.js', '--api-url=http://127.0.0.1:9', ...args])
    expect(result.status).toBe(2)
    expect(result.stderr).toContain(message)
  })
})

describe('splitByAllow', () => {
  const rows = [
    { questId: 'a-quest', stepId: '1-a', title: '1. Первая', titleNumber: 1, position: 1 },
    { questId: 'a-quest', stepId: '2-b', title: '2. Вторая', titleNumber: 2, position: 2 },
    { questId: 'b-quest', stepId: '1-a', title: '12. Апостолов', titleNumber: 12, position: 1 },
    { questId: 'c-quest', stepId: '1-a', title: '1. Первая', titleNumber: 1, position: 1 },
  ]

  it('исключение на точку закрывает только её', () => {
    const { fresh, known } = splitByAllow(rows, ['b-quest|1-a'])
    expect(known.map((row: { questId: string }) => row.questId)).toEqual(['b-quest'])
    expect(fresh).toHaveLength(3)
  })

  it('исключение на квест закрывает все его точки, чужие — нет', () => {
    const { fresh, known } = splitByAllow(rows, ['a-quest|*'])
    expect(known.map((row: { stepId: string }) => row.stepId)).toEqual(['1-a', '2-b'])
    expect(fresh.map((row: { questId: string }) => row.questId)).toEqual(['b-quest', 'c-quest'])
  })

  it('без исключений все находки новые', () => {
    expect(splitByAllow(rows, []).fresh).toHaveLength(4)
  })
})
