import React from 'react'
import { act, render, fireEvent, waitFor } from '@testing-library/react-native'
import { Share, StyleSheet } from 'react-native'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

// Верификация вирусной петли финала ([INV2-02], #1472) без браузера: живой финал
// требует полного прохождения квеста (согласие + ответы), что headless нестабильно,
// поэтому взаимодействие «кнопка → лист → канал» проверяем на уровне компонента.

// --- Финальный экран тянет соседние блоки — они здесь не важны. ---
jest.mock('@/components/achievements', () => {
  const ReactModule = jest.requireActual('react') as typeof React
  const { View } = jest.requireActual('react-native') as typeof import('react-native')
  return { BadgeUnlockToast: () => ReactModule.createElement(View, { testID: 'quest-badge-toast' }) }
})
jest.mock('@/components/quests/QuestPioneerBlock', () => {
  const ReactModule = jest.requireActual('react') as typeof React
  const { View } = jest.requireActual('react-native') as typeof import('react-native')
  return { __esModule: true, default: () => ReactModule.createElement(View, { testID: 'quest-pioneer-block' }) }
})
jest.mock('@/components/quests/QuestReviewSection', () => ({ __esModule: true, default: () => null }))
jest.mock('@/components/quests/QuestNextStepSection', () => ({ __esModule: true, default: () => null }))
jest.mock('@/hooks/useQuestCompletionMeta', () => ({
  useQuestCompletionMeta: () => ({ isCompletedByMe: false, completionsCount: 7 }),
}))
jest.mock('@/components/quests/QuestFinaleVideo', () => ({ __esModule: true, default: () => null }))
jest.mock('@/components/quests/questWizardMedia', () => ({
  BelkrajWidgetLazy: () => null,
  NativeQuestVideoLazy: () => null,
  QuestFullMapLazy: () => null,
  QuestWebVideo: () => null,
}))
jest.mock('@/components/ui/ImageCardMedia', () => ({ __esModule: true, default: () => null }))

// --- Механизм шаринга: изолируем побочные эффекты. ---
jest.mock('@/api/questsShare', () => ({ createQuestResultCard: jest.fn() }))
jest.mock('@/utils/externalLinks', () => ({
  openExternalUrlInNewTab: jest.fn().mockResolvedValue(true),
}))
jest.mock('@/utils/downloadUrlOnWeb', () => ({ downloadUrlOnWeb: jest.fn().mockReturnValue(true) }))
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn().mockResolvedValue(undefined) }))
jest.mock('@/utils/toast', () => ({ ...jest.requireActual('@/utils/toast'), showToast: jest.fn() }))
let mockVersionNavigation: unknown = null
jest.mock('@/hooks/useQuestVersionNavigation', () => ({ useQuestVersionNavigation: () => mockVersionNavigation }))
jest.mock('@/utils/gamificationAnalytics', () => ({ trackQuestShareClick: jest.fn(), trackQuestInviteClick: jest.fn() }))
jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/',
  downloadAsync: jest.fn().mockResolvedValue({ uri: 'file:///cache/quest-result.png', status: 200 }),
  getInfoAsync: jest.fn().mockResolvedValue({ exists: true, isDirectory: false, size: 100 }),
  deleteAsync: jest.fn().mockResolvedValue(undefined),
}))
jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn().mockResolvedValue(true),
  shareAsync: jest.fn().mockResolvedValue(undefined),
}))
// Глобальный мок safe-area отдаёт нули, поэтому нижнюю кромку листа он бы не
// проверил: подставляем вставку iPhone с home indicator (#1667).
jest.mock('react-native-safe-area-context', () => {
  const insets = { top: 0, right: 0, bottom: 34, left: 0 }
  const ReactModule = jest.requireActual('react') as typeof React
  const mod = {
    __esModule: true,
    SafeAreaProvider: ({ children }: any) => children,
    SafeAreaView: ({ children }: any) => children,
    SafeAreaInsetsContext: ReactModule.createContext(insets),
    useSafeAreaInsets: () => insets,
  }
  return { ...mod, default: mod }
})
jest.mock('@/stores/authStore', () => ({
  useAuthStore: (selector: (s: any) => unknown) =>
    selector({ username: 'Аня', userId: '1', isAuthenticated: true }),
}))

import { QuestFinalePanel } from '@/components/quests/questWizardSections'
import { createQuestResultCard } from '@/api/questsShare'
import { trackQuestInviteClick, trackQuestShareClick } from '@/utils/gamificationAnalytics'
import { Platform } from 'react-native'
import { openExternalUrlInNewTab } from '@/utils/externalLinks'
import * as Clipboard from 'expo-clipboard'
import * as FileSystem from 'expo-file-system/legacy'
import * as Sharing from 'expo-sharing'

const mockCreateCard = createQuestResultCard as jest.MockedFunction<typeof createQuestResultCard>
const mockTrack = trackQuestShareClick as jest.MockedFunction<typeof trackQuestShareClick>
const mockTrackInvite = trackQuestInviteClick as jest.MockedFunction<typeof trackQuestInviteClick>
const mockСlipboardSet = Clipboard.setStringAsync as jest.MockedFunction<typeof Clipboard.setStringAsync>
const mockDownloadImage = FileSystem.downloadAsync as jest.MockedFunction<typeof FileSystem.downloadAsync>
const mockShareImage = Sharing.shareAsync as jest.MockedFunction<typeof Sharing.shareAsync>
const mockOpenExternal = openExternalUrlInNewTab as jest.MockedFunction<typeof openExternalUrlInNewTab>

const styles = {
  completionScreen: {},
  finaleContent: {},
  completionTitle: {},
  completionText: {},
  videoFrame: {},
  primaryButton: {},
  buttonText: {},
}

const renderCompletedFinale = async () =>
  await render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <QuestFinalePanel
        colors={{}}
        styles={styles}
        finale={{ text: 'Финал' }}
        questFinished
        questCompleted
        stepsMissingForCompletion={0}
        finishedEarly={false}
        completionFinishedAt={1_700_000_000_000}
        completedCount={8}
        stepsCount={8}
        frameW={320}
        videoOk
        handleVideoError={jest.fn()}
        handleVideoRetry={jest.fn()}
        setVideoOk={jest.fn()}
        onContinue={jest.fn()}
        questId="minsk-cipher"
        questNumericId={42}
        questTitle="Минский шифр"
        cityId="4"
        cityName="Минск"
      />
    </QueryClientProvider>,
  )

beforeEach(() => {
  mockCreateCard.mockReset()
  mockTrack.mockReset()
  mockTrackInvite.mockReset()
  mockСlipboardSet.mockClear()
  mockDownloadImage.mockClear()
  mockShareImage.mockClear()
  jest.requireMock('@/utils/toast').showToast.mockClear()
  mockOpenExternal.mockClear()
  jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction })
})

describe('QuestFinaleShareAction ([INV2-02] #1472)', () => {
  it('shows the share button on a credited completion and copies a referral-tagged link', async () => {
    mockCreateCard.mockRejectedValue(new Error('no backend yet'))
    const { getByTestId } = await renderCompletedFinale()

    const shareBtn = getByTestId('quest-finale-share')
    await fireEvent.press(shareBtn)

    // Ссылка-каналы доступны даже без серверной карточки (деградация до ссылки).
    const copy = await waitFor(() => getByTestId('quest-share-channel-copy'))
    expect(getByTestId('quest-share-channel-telegram')).toBeTruthy()

    await fireEvent.press(copy)

    await waitFor(() => expect(mockСlipboardSet).toHaveBeenCalledTimes(1))
    const copiedLink = mockСlipboardSet.mock.calls[0][0]
    expect(copiedLink).toContain('utm_medium=referral')
    expect(copiedLink).toContain('/quests/4/minsk-cipher')
    expect(mockTrack).toHaveBeenCalledWith({ questId: 'minsk-cipher', channel: 'copy' })
  })

  it('hides image channels while the result-card endpoint is unavailable', async () => {
    mockCreateCard.mockRejectedValue(new Error('no backend yet'))
    const { getByTestId, queryByTestId } = await renderCompletedFinale()

    await fireEvent.press(getByTestId('quest-finale-share'))
    await waitFor(() => getByTestId('quest-share-channel-copy'))

    expect(queryByTestId('quest-share-channel-instagram')).toBeNull()
    expect(queryByTestId('quest-result-card-preview')).toBeNull()
  })

  it('exposes image + Instagram channels once the server card is ready', async () => {
    mockCreateCard.mockResolvedValue({
      shareToken: 'tok',
      imageUrl: 'https://metravel.by/media/quest-result-42-og.png',
      storyImageUrl: 'https://metravel.by/media/quest-result-42-story.png',
      publicUrl: 'https://metravel.by/quests/result/42',
      expiresAt: null,
    })
    const { getByTestId } = await renderCompletedFinale()

    await fireEvent.press(getByTestId('quest-finale-share'))

    const instagram = await waitFor(() => getByTestId('quest-share-channel-instagram'))
    expect(getByTestId('quest-result-hero-name')).toBeTruthy()

    await fireEvent.press(instagram)
    await waitFor(() =>
      expect(mockTrack).toHaveBeenCalledWith({ questId: 'minsk-cipher', channel: 'instagram' }),
    )
    expect(mockDownloadImage).toHaveBeenCalledWith(
      'https://metravel.by/media/quest-result-42-story.png',
      'file:///cache/metravel-quest-story.png',
    )
    expect(mockShareImage).toHaveBeenCalledWith(
      'file:///cache/quest-result.png',
      expect.objectContaining({ mimeType: 'image/png' }),
    )
  })

  it.each(['404','503','exception','cancel'] as const)('reports native image share failure except cancellation: %s (#4470)', async (mode) => {
    mockCreateCard.mockResolvedValue({
      shareToken: 'tok', imageUrl: 'https://metravel.by/media/quest-result-42-og.png',
      storyImageUrl: 'https://metravel.by/media/quest-result-42-story.png',
      publicUrl: 'https://metravel.by/quests/result/42', expiresAt: null,
    })
    if (mode === '404' || mode === '503') {
      mockDownloadImage.mockResolvedValueOnce({ uri: 'file:///cache/quest-result.png', status: Number(mode) } as Awaited<ReturnType<typeof FileSystem.downloadAsync>>)
    } else {
      mockShareImage.mockRejectedValueOnce(Object.assign(new Error('synthetic'), { name: mode === 'cancel' ? 'AbortError' : 'Error' }))
    }
    const { getByTestId } = await renderCompletedFinale()
    await fireEvent.press(getByTestId('quest-finale-share'))
    const instagram = await waitFor(() => getByTestId('quest-share-channel-instagram'))
    await act(async () => { await fireEvent.press(instagram) })
    const toast = jest.requireMock('@/utils/toast').showToast
    if (mode === 'cancel') {
      expect(toast).not.toHaveBeenCalled()
      expect(mockShareImage).toHaveBeenCalledTimes(1)
    } else {
      await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' })))
    }
    if (mode === '404' || mode === '503') expect(mockShareImage).not.toHaveBeenCalled()
    expect(mockTrack).not.toHaveBeenCalledWith({ questId: 'minsk-cipher', channel: 'instagram' })
  })

  it('shares the server public result URL once available', async () => {
    mockCreateCard.mockResolvedValue({
      shareToken: 'tok',
      imageUrl: 'https://metravel.by/media/quest-result-42-og.png',
      storyImageUrl: '',
      publicUrl: 'https://metravel.by/quests/result/42',
      expiresAt: null,
    })
    const { getByTestId } = await renderCompletedFinale()

    await fireEvent.press(getByTestId('quest-finale-share'))
    const copy = await waitFor(() => getByTestId('quest-share-channel-copy'))
    await fireEvent.press(copy)

    await waitFor(() => expect(mockСlipboardSet).toHaveBeenCalled())
    const copiedLink = mockСlipboardSet.mock.calls[0][0]
    expect(copiedLink).toContain('/quests/result/42')
    expect(copiedLink).toContain('utm_medium=referral')
  })

  it('keeps the newest hero-name card when requests resolve out of order', async () => {
    let resolveInitial: (value: Awaited<ReturnType<typeof createQuestResultCard>>) => void = () => {}
    let resolveEdited: (value: Awaited<ReturnType<typeof createQuestResultCard>>) => void = () => {}
    mockCreateCard
      .mockImplementationOnce(() => new Promise((resolve) => { resolveInitial = resolve }))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveEdited = resolve }))

    const { getByTestId } = await renderCompletedFinale()
    await fireEvent.press(getByTestId('quest-finale-share'))

    const nameInput = await waitFor(() => getByTestId('quest-result-hero-name'))
    await fireEvent.changeText(nameInput, 'Новая героиня')
    await fireEvent(nameInput, 'blur')

    resolveEdited({
      shareToken: 'new',
      imageUrl: 'https://metravel.by/media/new.png',
      storyImageUrl: '',
      publicUrl: 'https://metravel.by/quests/result/new',
      expiresAt: null,
    })
    await waitFor(() => expect(getByTestId('quest-result-card-preview')).toBeTruthy())

    await act(async () => {
      resolveInitial({
        shareToken: 'old',
        imageUrl: 'https://metravel.by/media/old.png',
        storyImageUrl: '',
        publicUrl: 'https://metravel.by/quests/result/old',
        expiresAt: null,
      })
      await Promise.resolve()
    })

    const copy = getByTestId('quest-share-channel-copy')
    await fireEvent.press(copy)
    await waitFor(() => expect(mockСlipboardSet).toHaveBeenCalled())
    expect(mockСlipboardSet.mock.calls.at(-1)?.[0]).toContain('/quests/result/new')
  })

  // #1667: каналы листа — первичное действие, подпись обязана быть видимой на
  // любой ширине, а текст сообщения — называть результат и домен.
  it('labels every share channel and sends a human-readable caption with the domain', async () => {
    mockCreateCard.mockRejectedValue(new Error('no backend yet'))
    const { getByTestId, getByText } = await renderCompletedFinale()

    await fireEvent.press(getByTestId('quest-finale-share'))
    await waitFor(() => getByTestId('quest-share-channel-copy'))

    // Подписи каналов видимы как текст, а не только в accessibilityLabel.
    expect(getByText('Ссылка')).toBeTruthy()
    expect(getByText('Telegram')).toBeTruthy()

    await fireEvent.press(getByTestId('quest-share-channel-telegram'))
    await waitFor(() => expect(mockOpenExternal).toHaveBeenCalled())

    const telegramUrl = String(mockOpenExternal.mock.calls.at(-1)?.[0])
    const caption = decodeURIComponent(telegramUrl.split('&text=')[1] ?? '')
    expect(caption).toContain('Минский шифр')
    expect(caption).toContain('8 из 8')
    expect(caption).toContain('metravel.by')
    expect(caption).not.toContain('попробуй и ты')
  })

  // BottomSheet owns the inset; the scrolling body must not add it again.
  it('keeps the channel row clear of the system inset at the bottom edge', async () => {
    mockCreateCard.mockRejectedValue(new Error('no backend yet'))
    const { getByTestId } = await renderCompletedFinale()

    await fireEvent.press(getByTestId('quest-finale-share'))
    await waitFor(() => getByTestId('quest-share-channel-copy'))

    expect(getByTestId('bottom-sheet-keyboard-container')).toBeTruthy()
    const panel = StyleSheet.flatten(getByTestId('bottom-sheet-panel').props.style)
    expect(panel.paddingBottom).toBe(34)
    expect(getByTestId('quest-share-sheet').props.keyboardShouldPersistTaps).toBe('handled')
  })
})

// #3230: «Позвать друга» ведёт на сам квест, а не на диплом, и несёт метку
// источника по конвенции шаринга (source/medium те же, поверхность — в кампании).
describe('QuestFinaleInviteAction (#3230)', () => {
  const originalPlatform = Platform.OS
  afterEach(() => {
    ;(Platform as { OS: string }).OS = originalPlatform
    mockVersionNavigation = null
  })

  // #3379 (г): с языковой страницы, которую сервер отдаёт, — на ту же страницу.
  it('invites to the served language page from that page', async () => {
    ;(Platform as { OS: string }).OS = 'web'
    mockVersionNavigation = { bound: true, locale: 'en', projection: {
      schema_version: 1, release_id: 'r1', city_id: 4, quest_slug: 'minsk-cipher', locale: 'en', state: 'available',
      canonical_path: '/en/quests/4/minsk-cipher', ru_source_path: '/quests/4/minsk-cipher',
      versions: [{ locale: 'ru', path: '/quests/4/minsk-cipher' }, { locale: 'en', path: '/en/quests/4/minsk-cipher' }],
    } }
    const { getByTestId } = await renderCompletedFinale()

    await fireEvent.press(getByTestId('quest-finale-invite'))

    await waitFor(() => expect(mockСlipboardSet).toHaveBeenCalledTimes(1))
    expect(mockСlipboardSet.mock.calls[0][0]).toContain('https://metravel.by/en/quests/4/minsk-cipher?utm_source=share')
  })

  it('shares the quest page with an invite campaign through the system sheet', async () => {
    ;(Platform as { OS: string }).OS = 'ios'
    const { getByTestId } = await renderCompletedFinale()

    await fireEvent.press(getByTestId('quest-finale-invite'))

    await waitFor(() => expect(Share.share).toHaveBeenCalledTimes(1))
    const message = String((Share.share as jest.Mock).mock.calls[0][0].message)
    expect(message).toContain('Минский шифр')
    expect(message).toContain('/quests/4/minsk-cipher?utm_source=share&utm_medium=referral&utm_campaign=quest_invite_minsk-cipher')
    expect(message).not.toContain('/quests/result/')
    expect(mockCreateCard).not.toHaveBeenCalled()
    expect(mockTrackInvite).toHaveBeenCalledWith({ questId: 'minsk-cipher', channel: 'native' })
  })

  it('does not count a dismissed system sheet as an invite', async () => {
    ;(Platform as { OS: string }).OS = 'android'
    jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.dismissedAction })
    const { getByTestId } = await renderCompletedFinale()

    await fireEvent.press(getByTestId('quest-finale-invite'))

    await waitFor(() => expect(Share.share).toHaveBeenCalledTimes(1))
    expect(mockTrackInvite).not.toHaveBeenCalled()
  })

  it('copies the invite on a desktop browser without Web Share', async () => {
    ;(Platform as { OS: string }).OS = 'web'
    const { getByTestId } = await renderCompletedFinale()

    await fireEvent.press(getByTestId('quest-finale-invite'))

    await waitFor(() => expect(mockСlipboardSet).toHaveBeenCalledTimes(1))
    expect(mockСlipboardSet.mock.calls[0][0]).toContain('utm_campaign=quest_invite_minsk-cipher')
    expect(mockTrackInvite).toHaveBeenCalledWith({ questId: 'minsk-cipher', channel: 'copy' })
  })
})
