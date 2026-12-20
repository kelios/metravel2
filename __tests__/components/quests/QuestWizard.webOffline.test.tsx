import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import { Platform } from 'react-native'
import {
  getConfirmDialogRequest,
  requestConfirmDialog,
  resolveConfirmDialog,
  subscribeConfirmDialog,
} from '@/components/ui/confirmDialogStore'

const mockNotifyQuest = jest.fn()
const mockConfirm = jest.fn()
const mockFetchQuest = jest.fn()
const mockSaveQuest = jest.fn()
jest.mock('@/api/quests', () => ({ ...jest.requireActual('@/api/quests'), fetchQuestByQuestId: (...args: unknown[]) => mockFetchQuest(...args) }))
jest.mock('@/services/offline/questOfflineAdapter', () => ({ saveQuestOffline: (...args: unknown[]) => mockSaveQuest(...args) }))

jest.mock('@/components/quests/questWizardHelpers', () => ({
  ...jest.requireActual('@/components/quests/questWizardHelpers'),
  confirmQuestAsync: (...args: unknown[]) => mockConfirm(...args),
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


const quest = (isQuestScreenFocused = true) => (
  <QuestWizard title="Test" steps={[makeStep('s1')]} finale={{ story: 'End' } as any}
    intro={{ ...makeStep('intro'), title: 'Intro' }} storageKey="offline-copy"
    questId="test-quest" cityId="minsk" isQuestScreenFocused={isQuestScreenFocused} />
)

const renderQuest = async () => {
  const view = await render(quest())
  await act(async () => { await Promise.resolve() })
  return view
}

describe('quest offline save on web (#3063)', () => {
  beforeEach(() => {
    jest.replaceProperty(Platform, 'OS', 'web')
    jest.clearAllMocks()
    window.localStorage.clear()
    mockFetchQuest.mockResolvedValue({})
    mockSaveQuest.mockResolvedValue({ assetCount: 1 })
  })
  afterEach(() => jest.restoreAllMocks())

  it('explains the limits before saving and confirms the open-tab condition afterward', async () => {
    mockConfirm.mockResolvedValue(true)
    const view = await renderQuest()
    const desktopHint = view.getByTestId('quest-offline-web-tab-hint')
    expect(desktopHint.props.children)
      .toBe(i18nT('quests:components.quests.QuestWizard.webOfflineTabHint'))
    // The intro card owns the notice on every width: on large web a separate
    // row above the columns read as a stray caption (Krakow quest, 20.12.2026).
    // Visual order under the start button is checked on the actual URLs (e2e).
    expect(view.getByTestId('quest-intro-start')).toBeTruthy()
    let insideIntroCard = false
    for (let node = desktopHint.parent; node; node = node.parent) {
      if (node.props.dataSet?.screenContent === 'first') insideIntroCard = true
    }
    expect(insideIntroCard).toBe(true)
    expect(mockFetchQuest).not.toHaveBeenCalled()
    expect(mockSaveQuest).not.toHaveBeenCalled()
    await act(async () => {
      await fireEvent.press(view.getAllByLabelText(i18nT('quests:components.quests.QuestWizard.webOfflineTabAction'))[0])
      await Promise.resolve()
    })
    expect(mockConfirm).toHaveBeenCalledWith(
      i18nT('quests:components.quests.QuestWizard.webOfflineTitle'),
      i18nT('quests:components.quests.QuestWizard.webOfflineBeforeSave'),
      expect.any(AbortSignal),
    )
    expect(mockSaveQuest).toHaveBeenCalledTimes(1)
    expect(mockNotifyQuest).toHaveBeenCalledWith(i18nT('quests:components.quests.QuestWizard.webOfflineSaved'))
    expect(view.getByTestId('quest-offline-web-saved-details').props.children)
      .toBe(i18nT('quests:components.quests.QuestWizard.webOfflineBeforeSave'))
  })

  it('does not start a download when the warning is cancelled', async () => {
    mockConfirm.mockResolvedValue(false)
    const view = await renderQuest()
    await act(async () => {
      await fireEvent.press(view.getAllByLabelText(i18nT('quests:components.quests.QuestWizard.webOfflineTabAction'))[0])
      await Promise.resolve()
    })
    expect(mockFetchQuest).not.toHaveBeenCalled()
    expect(mockSaveQuest).not.toHaveBeenCalled()
  })

  it('cancels the owned confirmation on route blur while the root host stays subscribed', async () => {
    const unsubscribe = subscribeConfirmDialog(jest.fn())
    mockConfirm.mockImplementation(jest.requireActual('@/components/quests/questWizardHelpers').confirmQuestAsync)
    try {
      const view = await renderQuest()
      const save = () => fireEvent.press(view.getAllByLabelText(i18nT('quests:components.quests.QuestWizard.webOfflineTabAction'))[0])
      await act(async () => { await save() })
      expect(getConfirmDialogRequest()?.title).toBe(i18nT('quests:components.quests.QuestWizard.webOfflineTitle'))
      await act(async () => { await view.rerender(quest(false)) })
      expect(getConfirmDialogRequest()).toBeNull()
      expect(mockFetchQuest).not.toHaveBeenCalled()
      expect(mockSaveQuest).not.toHaveBeenCalled()
      await act(async () => { await view.rerender(quest()) })
      await act(async () => { await save() })
      expect(getConfirmDialogRequest()).not.toBeNull()
      await act(async () => { resolveConfirmDialog(false) })
      expect(getConfirmDialogRequest()).toBeNull()
    } finally { unsubscribe() }
  })

  it('cannot dismiss a newer unrelated confirmation when the old owner aborts', async () => {
    const unsubscribe = subscribeConfirmDialog(jest.fn())
    try {
      const owner = new AbortController()
      const old = requestConfirmDialog({ title: 'Offline', message: 'Save' }, owner.signal)
      const newer = requestConfirmDialog({ title: 'Unrelated', message: 'Keep' })
      owner.abort()
      await expect(old).resolves.toBe(false)
      expect(getConfirmDialogRequest()?.title).toBe('Unrelated')
      resolveConfirmDialog(true)
      await expect(newer).resolves.toBe(true)
    } finally { unsubscribe() }
  })

})
