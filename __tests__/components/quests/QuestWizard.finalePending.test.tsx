/**
 * Прохождение 792 (31.12.2026): игрок ответил на 7 обязательных точек из 8 и на финальную, одну
 * отложил ссылкой «Пропустить». После последней точки финал показал только
 * «пройдено 7 из 8» и «Продолжить квест» — без названия точки и без выхода, хотя
 * ответов уже хватало на зачёт. Экран обязан дать и то и другое.
 */
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native'

jest.mock('@/utils/analytics', () => ({ queueAnalyticsEvent: jest.fn() }))
jest.mock('@/components/quests/questWizardSections', () => ({
  QuestDesktopMapPanel: () => null,
  QuestExcursionsInline: () => null,
  QuestExcursionsColumns: ({ children }: { children: React.ReactNode }) => children,
  QuestFinalePanel: ({ pendingNotice }: { pendingNotice?: React.ReactNode }) => pendingNotice ?? null,
}))
jest.mock('@/components/quests/useQuestFinaleMedia', () => ({
  useQuestFinaleMedia: () => ({
    frameW: 300,
    videoOk: true,
    setVideoOk: jest.fn(),
    videoUri: undefined,
    posterUri: undefined,
    youtubeEmbedUri: undefined,
    handleVideoError: jest.fn(),
    handleVideoRetry: jest.fn(),
  }),
}))
jest.mock('@/components/quests/useQuestReminder', () => ({ useQuestReminder: jest.fn() }))
jest.mock('@/components/quests/QuestPrintable', () => ({ generatePrintableQuest: jest.fn() }))
jest.mock('@/components/quests/questOfflineMapExport', () => ({
  exportQuestOfflineMap: jest.fn(),
  getQuestOfflineMapPoints: () => [],
  openQuestOfflineMapInApp: jest.fn(),
}))

import { QuestWizard } from '@/components/quests/QuestWizard'
import { translate as i18nT } from '@/i18n'

const exactAnswer = (value: string) => value.trim().toLowerCase() === 'ответ'
const makeStep = (id: string, title: string) => ({
  id, title, location: '', story: `Story ${id}`, task: `Task ${id}`, lat: 53.9, lng: 27.56, answer: exactAnswer,
})
const intro = { id: 'intro', title: 'Intro', location: '', story: 'Начало', task: '', lat: 53.9, lng: 27.56, answer: () => true }

const press = async (node: any) => {
  await act(async () => {
    await fireEvent.press(node)
    await Promise.resolve()
  })
}

const answerCurrent = async (view: any) => {
  await fireEvent.changeText(view.getByPlaceholderText(i18nT('quests:components.quests.questWizardStepCard.vash_otvet_21a01dd5')), 'ответ')
  await press(view.getByTestId('quest-step-check'))
}

const wizard = (storageKey: string, count: number) => (
  <QuestWizard title="Тест" steps={Array.from({ length: count }, (_, i) => makeStep(`s${i + 1}`, `Точка ${i + 1}`))}
    finale={{ text: 'Финал' }} intro={intro} storageKey={storageKey} questId="test-quest" cityId="minsk" />
)

const start = async (ui: React.ReactElement) => {
  const view = await render(ui)
  await act(async () => { await Promise.resolve() })
  await press(view.getByText('Начать квест'))
  return view
}

let storageSeq = 0

const playToFinale = async (count: number, skipped: number[]) => {
  const onProgressChange = jest.fn()
  const steps = Array.from({ length: count }, (_, i) => makeStep(`s${i + 1}`, `Точка ${i + 1}`))
  const view = await render(
    <QuestWizard title="Тест" steps={steps} finale={{ text: 'Финал' }} intro={intro}
      storageKey={`finale_pending_${++storageSeq}`} questId="test-quest" cityId="minsk"
      onProgressChange={onProgressChange} />,
  )
  await act(async () => { await Promise.resolve() })
  await press(view.getByText('Начать квест'))
  for (let i = 1; i <= count; i += 1) {
    await waitFor(() => expect(view.getByText(`Task s${i}`)).toBeTruthy())
    if (skipped.includes(i)) {
      await press(view.getByLabelText('Пропустить шаг'))
    } else {
      await fireEvent.changeText(view.getByPlaceholderText(i18nT('quests:components.quests.questWizardStepCard.vash_otvet_21a01dd5')), 'ответ')
      await press(view.getByTestId('quest-step-check'))
    }
  }
  await waitFor(() => expect(view.queryByText(`Task s${count}`)).toBeNull())
  return { view, onProgressChange }
}

afterEach(cleanup)

describe('финал с отложенной точкой (прохождение 792)', () => {
  it('называет точку, обещает зачёт и завершает квест', async () => {
    const { view, onProgressChange } = await playToFinale(3, [2])

    expect(view.getByTestId('quest-step-pending-go-s2')).toBeTruthy()
    expect(view.getByText(/прохождение будет засчитано/)).toBeTruthy()

    await press(view.getByTestId('quest-step-pending-finish'))

    expect(view.queryByTestId('quest-step-pending-notice')).toBeNull()
    expect(onProgressChange).toHaveBeenLastCalledWith(expect.objectContaining({ earlyFinish: true, completed: true }))
  })

  it('возвращает к отложенной точке', async () => {
    const { view } = await playToFinale(3, [2])

    await press(view.getByTestId('quest-step-pending-go-s2'))

    await waitFor(() => expect(view.getByText('Task s2')).toBeTruthy())
  })

  it('не обещает зачёт, когда ответов не хватает', async () => {
    const { view } = await playToFinale(3, [1, 2])

    expect(view.getByText(/прохождение будет частичным/)).toBeTruthy()
    expect(view.queryByText(/прохождение будет засчитано/)).toBeNull()
  })

  it('без единого ответа не зовёт завершить', async () => {
    const { view } = await playToFinale(2, [1, 2])

    expect(view.getByTestId('quest-step-pending-go-s1')).toBeTruthy()
    expect(view.queryByTestId('quest-step-pending-finish')).toBeNull()
    expect(view.queryByText(/завершите квест здесь/)).toBeNull()
  })

  it('после прыжка вперёд называет отложенную точку, а неоткрытые долгом не зовёт', async () => {
    const view = await start(wizard('finale_pending_jump', 5))
    await answerCurrent(view)
    await waitFor(() => expect(view.getByText('Task s2')).toBeTruthy())
    await press(view.getByLabelText('Пропустить шаг'))
    await press(view.getByRole('button', { name: /Точка 5 из 5/ }))
    await waitFor(() => expect(view.getByText('Task s5')).toBeTruthy())
    await answerCurrent(view)

    await waitFor(() => expect(view.getByTestId('quest-step-pending-go-s2')).toBeTruthy())
    expect(view.queryByTestId('quest-step-pending-go-s3')).toBeNull()
    expect(view.getByTestId('quest-step-pending-finish')).toBeTruthy()
  })

  it('после перезагрузки помнит и середину, и последнюю точку', async () => {
    let view = await start(wizard('finale_pending_reload', 4))
    await answerCurrent(view)
    await waitFor(() => expect(view.getByText('Task s2')).toBeTruthy())
    await press(view.getByLabelText('Пропустить шаг'))
    await waitFor(() => expect(view.getByText('Task s3')).toBeTruthy())
    await answerCurrent(view)
    await waitFor(() => expect(view.getByText('Task s4')).toBeTruthy())
    await press(view.getByLabelText('Пропустить шаг'))
    await view.unmount()

    view = await render(wizard('finale_pending_reload', 4))
    await waitFor(() => expect(view.getByText('Task s4')).toBeTruthy())
    await press(view.getByTestId('quest-nav-finale'))

    expect(view.getByTestId('quest-step-pending-go-s2')).toBeTruthy()
    expect(view.getByTestId('quest-step-pending-go-s4')).toBeTruthy()
  })

  it('после перезагрузки называет единственную отложенную последнюю точку', async () => {
    let view = await start(wizard('finale_pending_last', 3))
    for (const id of ['s1', 's2']) {
      await waitFor(() => expect(view.getByText(`Task ${id}`)).toBeTruthy())
      await answerCurrent(view)
    }
    await waitFor(() => expect(view.getByText('Task s3')).toBeTruthy())
    await press(view.getByLabelText('Пропустить шаг'))
    await view.unmount()

    view = await render(wizard('finale_pending_last', 3))
    await waitFor(() => expect(view.getByText('Task s3')).toBeTruthy())
    await press(view.getByTestId('quest-nav-finale'))

    expect(view.getByTestId('quest-step-pending-go-s3')).toBeTruthy()
    expect(view.getByTestId('quest-step-pending-finish')).toBeTruthy()
  })

  it('финал, открытый из середины маршрута, не предлагает завершить квест', async () => {
    const view = await start(wizard('finale_pending_middle', 4))
    await press(view.getByLabelText('Пропустить шаг'))
    await waitFor(() => expect(view.getByText('Task s2')).toBeTruthy())
    await press(view.getByTestId('quest-nav-finale'))

    expect(view.queryByTestId('quest-step-pending-notice')).toBeNull()
  })
})
