import React from 'react'
import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import { Platform } from 'react-native'

const mockShowToast = jest.fn()
const mockExport = jest.fn()
jest.mock('@/utils/toast', () => ({
  ...jest.requireActual('@/utils/toast'),
  showToastMessage: (...args: unknown[]) => mockShowToast(...args),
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
  exportQuestOfflineMap: (...args: unknown[]) => mockExport(...args),
  getQuestOfflineMapPoints: () => [{}, {}],
  openQuestOfflineMapInApp: jest.fn(),
}))

import { QuestWizard } from '@/components/quests/QuestWizard'
import { translate as i18nT } from '@/i18n'

const makeStep = (id: string) => ({
  id, title: `Точка ${id}`, location: '', story: '', task: 'Задание', lat: 53.9, lng: 27.56, answer: () => true,
})

const pressDownload = async (tags: string[]) => {
  const view = await render(
    <QuestWizard title="Test" steps={[makeStep('s1')]} finale={{ text: 'Конец' }} tags={tags}
      intro={{ ...makeStep('intro'), title: 'Intro' }} storageKey="gpx-hint" questId="test-quest" cityId="minsk" />,
  )
  await act(async () => { await Promise.resolve() })
  await fireEvent.press(view.getAllByLabelText(/^Скачать GPX/)[0])
  await waitFor(() => expect(mockShowToast).toHaveBeenCalledTimes(1))
  return mockShowToast.mock.calls[0][0]
}

describe('«Скачать GPX» на iPhone', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.replaceProperty(Platform, 'OS', 'ios')
    jest.spyOn(Platform, 'Version', 'get').mockReturnValue('27.3')
  })
  afterEach(() => jest.restoreAllMocks())

  it.each([
    ['пеший квест', [], undefined],
    ['автоквест', ['roadtrip'], true],
  ])('%s: после меню есть подсказка про «Файлы»', async (_name, tags, pointsOnly) => {
    mockExport.mockResolvedValue(true)
    expect(await pressDownload(tags)).toMatchObject({
      text2: i18nT('quests:components.quests.questWizardHelpers.gpxFilesHint'),
    })
    expect(mockExport.mock.calls[0][0].pointsOnly).toBe(pointsOnly)
  })

  it('файл не построен: подсказки нет', async () => {
    mockExport.mockResolvedValue(false)
    expect(await pressDownload([])).not.toHaveProperty('text2')
  })
})
