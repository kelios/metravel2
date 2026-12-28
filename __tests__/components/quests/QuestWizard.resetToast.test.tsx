/**
 * #2043: «Сбросить» без сети. Тост «Прогресс очищен» был правдой только про
 * устройство: строка на сервере оставалась. Теперь, пока удаление там ждёт сети,
 * тост говорит об этом; подтверждённый сброс и гость видят прежний текст.
 */
import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'

const mockNotifyQuest = jest.fn()
let mockLastSubmit: ((answer: string, confirmedByServer?: true) => void) | undefined
jest.mock('@/components/quests/questWizardStepCard', () => {
  const actual = jest.requireActual('@/components/quests/questWizardStepCard')
  const React = require('react')
  return { ...actual, QuestStepCard: (props: { onSubmit: typeof mockLastSubmit }) => {
    mockLastSubmit = props.onSubmit
    return React.createElement(actual.QuestStepCard, props)
  } }
})

jest.mock('@/components/quests/questWizardHelpers', () => ({
  ...jest.requireActual('@/components/quests/questWizardHelpers'),
  confirmQuestAsync: jest.fn(async () => true),
  notifyQuest: (message: string) => mockNotifyQuest(message),
}))
jest.mock('@/utils/consent', () => ({
  CONSENT_KEY: 'metravel_consent_v1',
  readConsent: () => ({ necessary: true, analytics: true, date: '2026-09-23' }),
  writeConsent: jest.fn(),
}))
jest.mock('@/utils/analytics', () => ({ queueAnalyticsEvent: jest.fn() }))
jest.mock('@/components/quests/hooks/useQuestWizardResponsiveModel', () => ({
  ...jest.requireActual('@/components/quests/hooks/useQuestWizardResponsiveModel'),
  useQuestWizardResponsiveModel: () => ({
    screenW: 1280,
    screenH: 900,
    isMobile: false,
    headerInScreenRow: false,
    compactNav: false,
    compactDesktopLayout: false,
    useWideInlineLayout: false,
    useWideExcursionsSidebar: false,
  }),
}))
jest.mock('@/components/quests/questWizardSections', () => ({
  QuestDesktopMapPanel: () => null,
  QuestExcursionsInline: () => null,
  QuestExcursionsColumns: ({ children }: { children: React.ReactNode }) => children,
  QuestFinalePanel: () => null,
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

const makeStep = (id: string) => ({
  id,
  title: `Точка ${id}`,
  location: '',
  story: `Story ${id}`,
  task: `Task ${id}`,
  lat: 53.9,
  lng: 27.56,
  answer: () => true,
})

const renderAndReset = async (onProgressReset: (serverId: number) => Promise<boolean> | void) => {
  const view = await render(
    <QuestWizard
      title="Тест-квест"
      steps={[makeStep('s1'), makeStep('s2')]}
      finale={{ story: 'Финал' } as any}
      intro={{ ...makeStep('intro'), title: 'Intro' }}
      storageKey="reset_toast_quest"
      questId="test-quest"
      cityId="minsk"
      onProgressReset={onProgressReset}
    />,
  )
  await act(async () => {
    await Promise.resolve()
  })
  const oldSubmit = mockLastSubmit
  await act(async () => {
    await fireEvent.press(view.getAllByLabelText(i18nT('quests:components.quests.questWizardShell.sbrosit_progress_5f45dc36'))[0])
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
  return { view, oldSubmit }
}

describe('QuestWizard: тост после «Сбросить» (#2043)', () => {
  beforeEach(() => {
    mockNotifyQuest.mockClear()
    window.localStorage.clear()
  })

  it('говорит, что с сервера прогресс удалится при появлении сети, пока удаление ждёт', async () => {
    await renderAndReset(async () => true)

    expect(mockNotifyQuest).toHaveBeenCalledWith(
      i18nT('quests:components.quests.QuestWizard.progressClearedServerPending'),
    )
  })

  it('starts the new run after local reset while server deletion is pending, ignoring the retired card callback', async () => {
    let release!: (pending: boolean) => void
    const deletion = new Promise<boolean>(resolve => { release = resolve })
    const { view, oldSubmit } = await renderAndReset(() => deletion)
    expect(oldSubmit).toBeDefined()
    expect(mockLastSubmit).not.toBe(oldSubmit)
    await act(async () => { oldSubmit?.('start'); await Promise.resolve() })
    expect(view.getByText('Начать квест')).toBeTruthy()
    await act(async () => { await fireEvent.press(view.getByText('Начать квест')); await Promise.resolve() })
    expect(view.queryByText('Начать квест')).toBeNull()
    expect(mockNotifyQuest).not.toHaveBeenCalled()
    await act(async () => { release(false); await deletion })
    expect(mockNotifyQuest).toHaveBeenCalledWith(i18nT('quests:components.quests.QuestWizard.progress_ochischen_54659954'))
  })

  it('подтверждённый сброс и гость видят прежнее «Прогресс очищен»', async () => {
    await renderAndReset(async () => false)
    await renderAndReset(() => undefined)

    expect(mockNotifyQuest.mock.calls).toEqual([
      [i18nT('quests:components.quests.QuestWizard.progress_ochischen_54659954')],
      [i18nT('quests:components.quests.QuestWizard.progress_ochischen_54659954')],
    ])
  })
})
