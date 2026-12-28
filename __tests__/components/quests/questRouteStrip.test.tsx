import { getAllHosts } from '@/__tests__/helpers/hostQueries'
/**
 * #2149: полоса маршрута и лист «Маршрут» на телефоне. До правки кружок
 * нумеровал все точки (1…14), счётчик «Задания» — только обязательные (из 11),
 * роль точки не была видна, а лента кружков считала ширину элемента литералом 35
 * при реальных 44 — активный шаг с 19-го уходил за край.
 */
import { act, cleanup, fireEvent, render } from '@testing-library/react-native'
import { ScrollView, StyleSheet } from 'react-native'

import QuestRouteStrip, { QUEST_ROUTE_ROW_MIN_HEIGHT } from '@/components/quests/QuestRouteStrip'
import { buildQuestRouteModel, type QuestRouteStep } from '@/components/quests/questRouteModel'
import { ActiveScrollNav } from '@/components/quests/questWizardShell'
import { getThemedColors } from '@/constants/designSystem'
import { i18n } from '@/i18n'
import { buildQuestCountModel, type QuestPointRole } from '@/utils/questCountModel'

const colors = getThemedColors(false)

// Как luxembourg-melusina: 14 точек, 7 и 11 — по желанию, 14 — финальная.
const ROLES: QuestPointRole[] = Array.from({ length: 14 }, (_, i) =>
  i + 1 === 14 ? 'final' : i + 1 === 7 || i + 1 === 11 ? 'optional' : 'required',
)
const intro: QuestRouteStep = { id: 'intro', title: 'Intro' }
const points: QuestRouteStep[] = ROLES.map((pointRole, i) => ({ id: `p${i + 1}`, title: `Точка-${i + 1}`, pointRole }))
const allSteps = [intro, ...points]

const answered = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, 'ok']))

const build = (overrides: Partial<Parameters<typeof buildQuestRouteModel>[0]> = {}) =>
  buildQuestRouteModel({
    allSteps,
    answers: answered(['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p8', 'p9', 'p10', 'p11']),
    postponedStepIds: new Set(),
    currentIndex: 12,
    showFinaleOnly: false,
    countModel: buildQuestCountModel(points, intro),
    completedCount: 10,
    stepsCount: 11,
    colors,
    ...overrides,
  })

afterEach(cleanup)

describe('buildQuestRouteModel (#2149)', () => {
  it('authored optional titles remain single in actual route rows, details and a11y', async () => {
    const titledPoints = points.map((point, index) => index === 6
      ? { ...point, title: 'Башня (по желанию)' }
      : point)
    const model = build({ allSteps: [intro, ...titledPoints] })
    const row = model.rows[7]
    expect(row.title).toBe('Башня (по желанию)')
    expect(row.detail).toBe('доступна')
    expect(row.accessibilityLabel).toBe('Башня (по желанию): Точка 7 из 14, доступна')
    expect(model.segments[6].role).toBe('optional')
    const screen = await render(<QuestRouteStrip model={model} onGoToStep={jest.fn()} onShowFinale={jest.fn()} />)
    await fireEvent.press(screen.getByTestId('quest-route-strip'))
    expect(screen.getByLabelText(row.accessibilityLabel)).toBeTruthy()
  })

  it('uses the Polish title as the single optional marker for Paphos points 3, 4, 8 and 9 (#4030)', async () => {
    const previousLocale = i18n.language
    try {
      await i18n.changeLanguage('pl')
      const authoredTitles: Record<number, string> = {
        3: 'Chan Ibrahima — zajazd mistrzów (dla chętnych)',
        4: 'Laona — domowy obiad po cypryjsku (dla chętnych)',
        8: 'Muzeum Etnograficzne Eliadesa (dla chętnych)',
        9: 'Budynek metropolii przy katedrze Agios Theodoros (dla chętnych)',
      }
      const paphosPoints: QuestRouteStep[] = Array.from({ length: 10 }, (_, index) => {
        const number = index + 1
        const authoredTitle = authoredTitles[number]
        return {
          id: `p${number}`,
          title: authoredTitle ?? `Punkt ${number}`,
          pointRole: authoredTitle ? 'optional' : number === 10 ? 'final' : 'required',
        }
      })
      const model = build({
        allSteps: [intro, ...paphosPoints],
        countModel: buildQuestCountModel(paphosPoints, intro),
        currentIndex: 1,
        answers: {},
        completedCount: 0,
        stepsCount: 5,
      })
      const screen = await render(<QuestRouteStrip model={model} onGoToStep={jest.fn()} onShowFinale={jest.fn()} />)
      await fireEvent.press(screen.getByTestId('quest-route-strip'))
      for (const [number, title] of Object.entries(authoredTitles)) {
        const row = model.rows[Number(number)]
        expect(row.title).toBe(title)
        expect(row.detail).toBe('dostępny')
        expect(row.accessibilityLabel).toBe(`${title}: Punkt ${number} z 10, dostępny`)
        expect(model.segments[Number(number) - 1].role).toBe('optional')
        expect(screen.getByLabelText(row.accessibilityLabel)).toBeTruthy()
      }
      expect(model.tasks).toEqual({ completed: 0, total: 5 })
    } finally {
      await i18n.changeLanguage(previousLocale)
    }
  })

  it('позиция и задания — из одной модели: «Точка 12 из 14 · Задания: 10 / 11»', () => {
    const model = build()
    expect(model.position).toEqual({ kind: 'point', index: 12, total: 14 })
    expect(model.tasks).toEqual({ completed: 10, total: 11 })
    expect(model.stripText).toBe('Точка 12 из 14 · Задания: 10 / 11')
    expect(model.stripAccessibilityLabel).toBe('Маршрут: Точка 12 из 14, задания 10 из 11')
  })

  it.each([
    ['ru', 'Задания'],
    ['be', 'Заданні'],
    ['uk', 'Завдання'],
    ['pl', 'Zadania'],
    ['en', 'Tasks'],
  ])('renders pending and accepted final task counts on the route strip in %s', async (locale, label) => {
    const previousLocale = i18n.language
    try {
      await i18n.changeLanguage(locale)
      const routePoints = [
        { id: 'one', title: 'One', pointRole: 'required' as const },
        { id: 'two', title: 'Two', pointRole: 'required' as const },
        { id: 'end', title: 'End', pointRole: 'final' as const, answerInput: { mode: 'checked' as const } },
      ]
      const input = {
        allSteps: [intro, ...routePoints],
        countModel: buildQuestCountModel(routePoints, intro),
        currentIndex: 3,
        stepsCount: 3,
        completedCount: 2,
      }
      expect(build(input).stripText).toContain(`${label}: 2 / 3`)
      expect(build({ ...input, completedCount: 3, showFinaleOnly: true }).stripText).toContain(`${label}: 3 / 3`)
    } finally {
      await i18n.changeLanguage(previousLocale)
    }
  })

  it('квест без явных ролей — только позиция, без «Задания»', () => {
    const plain = points.map(({ id, title }) => ({ id, title }))
    const model = build({ allSteps: [intro, ...plain], countModel: buildQuestCountModel(plain, intro) })
    expect(model.tasks).toBeNull()
    expect(model.stripText).toBe('Точка 12 из 14')
  })

  it('старт и финал называются словами, а не номером', () => {
    // #3219: до старта на странице один счёт — точки в строке предложения.
    expect(build({ currentIndex: 0 }).stripText).toBe('Старт квеста')
    expect(build({ currentIndex: 0 }).tasks).toBeNull()
    expect(build({ showFinaleOnly: true }).stripText).toBe('Финал · Задания: 10 / 11')
  })

  it('сегмент на каждую точку маршрута без стартовой карточки, роль сохраняется', () => {
    const model = build()
    expect(model.segments).toHaveLength(14)
    expect(model.segments[6].role).toBe('optional')
    expect(model.segments[13].role).toBe('final')
    expect(model.segments[0].visual.state).toBe('done')
    expect(model.segments[11].visual.state).toBe('current')
    expect(model.segments[12].visual.state).toBe('available')
  })

  it('строка на старт, каждую точку и финал; роль и состояние в подписи', () => {
    const model = build()
    expect(model.rows.map((row) => row.kind)).toEqual(['intro', ...points.map(() => 'point'), 'finale'])
    const seventh = model.rows[7]
    expect(seventh.numberLabel).toBe('7')
    expect(seventh.detail).toBe('Точка по желанию · доступна')
    expect(seventh.accessibilityLabel).toBe('Точка-7: Точка 7 из 14, доступна; Точка по желанию')
    expect(model.rows[13].accessibilityLabel).toBe('Точка-13: Точка 13 из 14, доступна; Обязательная точка')
    expect(model.rows[15]).toMatchObject({ kind: 'finale', title: 'Финал' })
  })
})

describe('QuestRouteStrip (#2149)', () => {
  const renderStrip = async () => {
    const onGoToStep = jest.fn()
    const onShowFinale = jest.fn()
    const view = await render(<QuestRouteStrip model={build()} onGoToStep={onGoToStep} onShowFinale={onShowFinale} />)
    return { view, onGoToStep, onShowFinale }
  }

  it('полоса — кнопка ≥ 44 pt с подписью маршрута', async () => {
    const { view } = await renderStrip()
    const strip = view.getByTestId('quest-route-strip')
    expect(strip.props.accessibilityLabel ?? strip.props['aria-label']).toBeDefined()
    expect(view.getByLabelText('Маршрут: Точка 12 из 14, задания 10 из 11')).toBeTruthy()
    expect((StyleSheet.flatten(strip.props.style) as any).minHeight).toBeGreaterThanOrEqual(QUEST_ROUTE_ROW_MIN_HEIGHT)
  })

  it('лист «Маршрут»: можно выбрать точку впереди, пройденную точку и финал', async () => {
    const { view, onGoToStep, onShowFinale } = await renderStrip()
    await fireEvent.press(view.getByTestId('quest-route-strip'))

    const row = view.getByTestId('quest-route-row-p3')
    expect((StyleSheet.flatten(row.props.style) as any).minHeight).toBeGreaterThanOrEqual(QUEST_ROUTE_ROW_MIN_HEIGHT)
    await fireEvent.press(row)
    expect(onGoToStep).toHaveBeenCalledWith(3)

    await fireEvent.press(view.getByTestId('quest-route-strip'))
    await fireEvent.press(view.getByTestId('quest-route-row-p13'))
    expect(onGoToStep).toHaveBeenNthCalledWith(2, 13)
    expect(view.queryByTestId('quest-route-sheet')).toBeNull()

    await fireEvent.press(view.getByTestId('quest-route-strip'))
    await fireEvent.press(view.getByTestId('quest-nav-finale'))
    expect(onShowFinale).toHaveBeenCalledTimes(1)
  })
})

describe('QuestRouteStrip — лист открывается на текущей точке (#2149, P3 ревью)', () => {
  it('прокручивает список к строке текущей точки', async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype as any, 'scrollTo').mockImplementation(() => undefined)
    const view = await render(<QuestRouteStrip model={build()} onGoToStep={jest.fn()} onShowFinale={jest.fn()} />)
    await fireEvent.press(view.getByTestId('quest-route-strip'))
    // Внутри общего прокручиваемого тела список вырос бы до полной высоты, и
    // scrollTo к текущей точке ничего бы не сдвигал (#4635).
    expect(view.queryByTestId('bottom-sheet-body')).toBeNull()
    await act(async () => {
      await fireEvent(view.getByTestId('quest-route-row-p12'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 552, width: 340, height: 46 } },
      })
    })
    // 552 − 2 × 44: текущая строка не у самого края, видны и две предыдущие.
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 464, animated: false })
    scrollTo.mockRestore()
  })
})

describe('ActiveScrollNav — активный шаг в видимой части на длинном маршруте (#2149)', () => {
  it('центрует 25-й элемент из 30 по измеренной раскладке, а не по литералу ширины', async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype as any, 'scrollTo').mockImplementation(() => undefined)
    const view = await render(
      <ActiveScrollNav activeIndex={25}>
        {Array.from({ length: 30 }, (_, i) => (
          <ScrollView key={`item-${i}`} />
        ))}
      </ActiveScrollNav>,
    )
    await act(async () => {
      for (let i = 0; i < 30; i += 1) {
        await fireEvent(view.getByTestId(`quest-steps-nav-item-${i}`), 'layout', {
          nativeEvent: { layout: { x: i * 126, y: 0, width: 120, height: 44 } },
        })
      }
      await fireEvent(getAllHosts(view.container, node => node.type === "RCTScrollView")[0], 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 44 } },
      })
    })
    // Центр 25-го: 25 × 126 + 60 − 390 / 2 = 3015.
    expect(scrollTo).toHaveBeenLastCalledWith({ x: 3015, animated: true })
    scrollTo.mockRestore()
  })
})

it('filters remaining/postponed/optional points without reordering, preserves boundaries and current recovery (#4792)',async()=>{
 const model=build({postponedStepIds:new Set(['p7','p12'])})
 const view=await render(<QuestRouteStrip model={model} onGoToStep={jest.fn()} onShowFinale={jest.fn()}/>)
 await fireEvent.press(view.getByTestId('quest-route-strip'))
 await fireEvent.press(view.getByTestId('quest-route-filter-remaining'))
 expect(view.queryByTestId('quest-route-row-p1')).toBeNull()
 expect(view.queryByTestId('quest-route-row-p7')).toBeNull()
 expect(view.getByTestId('quest-route-row-p12')).toBeTruthy()
 expect(view.getByTestId('quest-route-row-intro')).toBeTruthy()
 await fireEvent.press(view.getByTestId('quest-route-filter-postponed'))
 expect(view.getByTestId('quest-route-row-p7')).toBeTruthy()
 expect(view.getByTestId('quest-route-row-p12')).toBeTruthy()
 expect(view.queryByTestId('quest-route-row-p13')).toBeNull()
 await fireEvent.press(view.getByTestId('quest-route-filter-optional'))
 expect(view.getByTestId('quest-route-row-p7')).toBeTruthy()
 expect(view.getByTestId('quest-route-row-p11')).toBeTruthy()
 expect(view.queryByTestId('quest-route-row-p12')).toBeNull()
 await fireEvent.press(view.getByTestId('quest-route-show-current'))
 expect(view.getByTestId('quest-route-row-p12')).toBeTruthy()
})
