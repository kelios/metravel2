import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

// Финальный экран тянет достижения, счётчик прохождений и медиа — для проверки
// политики зачёта (#1443) важно только, показаны ли эти блоки вообще.
jest.mock('@/components/achievements', () => ({
  BadgeUnlockToast: ({ placement }: { placement?: string }) => {
    const ReactModule = jest.requireActual('react') as typeof React
    const { View } = jest.requireActual('react-native') as typeof import('react-native')
    return ReactModule.createElement(View, { testID: 'quest-badge-toast', accessibilityHint: placement })
  },
}))

jest.mock('@/components/quests/QuestPioneerBlock', () => {
  const ReactModule = jest.requireActual('react') as typeof React
  const { View } = jest.requireActual('react-native') as typeof import('react-native')
  return {
    __esModule: true,
    default: () => ReactModule.createElement(View, { testID: 'quest-pioneer-block' }),
  }
})

jest.mock('@/components/quests/QuestReviewSection', () => ({
  __esModule: true,
  default: () => {
    const ReactModule = jest.requireActual('react') as typeof React
    const { View } = jest.requireActual('react-native') as typeof import('react-native')
    return ReactModule.createElement(View, { testID: 'quest-review-section' })
  },
}))

jest.mock('@/hooks/useQuestCompletionMeta', () => ({
  useQuestCompletionMeta: () => ({ isCompletedByMe: false, completionsCount: 7 }),
}))

// #1484: блок «следующий квест рядом» ходит за каталогом квестов. Здесь важно
// только, показан он или нет, поэтому каталог отдаём пустым, а данные блока —
// фиксированными.
jest.mock('@/hooks/useQuestCityCollection', () => ({
  useQuestCityCollection: () => ({
    collection: { cityId: '4', cityName: 'Минск', completedCount: 1, totalCount: 6, ratio: 1 / 6 },
    suggestions: [],
    loading: false,
  }),
}))

jest.mock('@/utils/questReturnVisit', () => ({
  rememberQuestFinish: jest.fn(),
  markQuestReturnReminderScheduled: jest.fn(),
  questRetentionOwnerId: () => 'guest',
}))

jest.mock('@/components/quests/QuestFinaleVideo', () => ({ __esModule: true, default: () => null }))
jest.mock('@/components/quests/questWizardMedia', () => ({
  BelkrajWidgetLazy: () => null,
  NativeQuestVideoLazy: () => null,
  QuestFullMapLazy: () => null,
  QuestWebVideo: () => null,
}))

import { QuestFinalePanel } from '@/components/quests/questWizardSections'
import { i18n } from '@/i18n'

const styles = {
  completionScreen: {},
  finaleContent: {},
  completionTitle: {},
  completionText: {},
  videoFrame: {},
  primaryButton: {},
  buttonText: {},
}

const renderFinale = async (overrides: Record<string, unknown>) =>
  await render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <QuestFinalePanel
      colors={{}}
      styles={styles}
      finale={{ text: 'Финальный текст' }}
      questFinished
      questCompleted={false}
      stepsMissingForCompletion={5}
      finishedEarly
      completedCount={1}
      stepsCount={9}
      frameW={320}
      videoOk
      handleVideoError={jest.fn()}
      handleVideoRetry={jest.fn()}
      setVideoOk={jest.fn()}
      onContinue={jest.fn()}
      questId="minsk-dvoriki"
      questNumericId={12}
      questTitle="Лошицкая усадьба"
      cityId="4"
      cityName="Минск"
      {...(overrides as any)}
    />
    </QueryClientProvider>,
  )

describe('QuestFinalePanel: частичное прохождение (#1443)', () => {
  it('незакрытый финал: гостевой гейт важнее долга, долг важнее «Продолжить квест»', async () => {
    const { Text } = jest.requireActual('react-native') as typeof import('react-native')
    const pendingNotice = <Text>Долг</Text>
    const debt = await renderFinale({ questFinished: false, pendingNotice })
    expect(debt.getByText('Долг')).toBeTruthy()
    expect(debt.queryByText('Продолжить квест')).toBeNull()
    await debt.unmount()

    const guest = await renderFinale({ questFinished: false, pendingNotice, guestGate: <Text>Гейт</Text> })
    expect(guest.getByText('Гейт')).toBeTruthy()
    expect(guest.queryByText('Долг')).toBeNull()
    await guest.unmount()

    const plain = await renderFinale({ questFinished: false })
    expect(plain.getByText('Продолжить квест')).toBeTruthy()
  })

  it('offers a retry without rewards or a false shortfall when rejected', async () => {
    const onRetryCompletion = jest.fn()
    const { getByTestId, queryByTestId, getByText } = await renderFinale({
      completionState: 'rejected', stepsMissingForCompletion: 0, onRetryCompletion,
    })
    expect(getByTestId('quest-finale-confirmation')).toBeTruthy()
    expect(queryByTestId('quest-finale-not-credited')).toBeNull()
    expect(queryByTestId('quest-pioneer-block')).toBeNull()
    expect(queryByTestId('quest-badge-toast')).toBeNull()
    expect(queryByTestId('quest-next-step-section')).toBeNull()
    await fireEvent.press(getByTestId('quest-finale-retry'))
    expect(onRetryCompletion).toHaveBeenCalledTimes(1)
    // The definitive server rejection remains until a new acknowledgement,
    // rather than falsely promising that the original save is still pending.
    expect(getByText(/Сервер не подтвердил прохождение/)).toBeTruthy()
    await fireEvent.press(getByTestId('quest-finale-retry'))
    expect(onRetryCompletion).toHaveBeenCalledTimes(2)
  })

  it('shows saving during normal confirmation, offers retry only after timeout', async () => {
    jest.useFakeTimers()
    try {
      const onRetryCompletion = jest.fn()
      const { getByTestId, queryByTestId, getByText } = await renderFinale({
        completionState: 'pending', stepsMissingForCompletion: 0, onRetryCompletion,
      })
      expect(getByText('Сохраняем прохождение…')).toBeTruthy()
      expect(queryByTestId('quest-finale-retry')).toBeNull()
      await act(() => jest.advanceTimersByTime(3000))
      expect(queryByTestId('quest-finale-retry')).toBeNull()
      await act(() => jest.advanceTimersByTime(7000))
      expect(getByText(/Пока не удалось подтвердить/)).toBeTruthy()
      await fireEvent.press(getByTestId('quest-finale-retry'))
      expect(onRetryCompletion).toHaveBeenCalledTimes(1)
      expect(getByText('Сохраняем прохождение…')).toBeTruthy()
      expect(queryByTestId('quest-finale-retry')).toBeNull()
    } finally {
      jest.useRealTimers()
    }
  })

  it('не выдаёт значок, «первопроходца» и счётчик, но объясняет недобор', async () => {
    const { getByTestId, queryByTestId, getByText } = await renderFinale({})

    expect(getByText('Квест пройден частично')).toBeTruthy()
    expect(getByTestId('quest-finale-not-credited')).toBeTruthy()
    // Награды остаются за засчитанным прохождением.
    expect(queryByTestId('quest-pioneer-block')).toBeNull()
    expect(queryByTestId('quest-badge-toast')).toBeNull()
    // Путь назад к пропущенным точкам показан: недобор ещё можно закрыть.
    expect(getByTestId('quest-finale-continue-partial')).toBeTruthy()
    // Финал сохраняется: текст концовки игрок видит.
    expect(getByText('Финальный текст')).toBeTruthy()
    // #1484: следующий шаг — это не новый квест, а возврат к пропущенным точкам.
    expect(queryByTestId('quest-next-step-section')).toBeNull()
    // Публичный рейтинг собираем только от засчитанных прохождений.
    expect(queryByTestId('quest-review-section')).toBeNull()
  })

  it('засчитанное прохождение остаётся полноценным финалом с наградами', async () => {
    const { getByTestId, queryByTestId, getByText } = await renderFinale({
      questCompleted: true,
      stepsMissingForCompletion: 0,
      completedCount: 8,
    })

    expect(getByText('Квест завершен!')).toBeTruthy()
    expect(getByTestId('quest-pioneer-block')).toBeTruthy()
    // #5270: на финале значок стоит в потоке, а не поверх заголовка и «Первопроходца».
    expect(getByTestId('quest-badge-toast').props.accessibilityHint).toBe('inline')
    // Пропущенные далёкие точки объясняются честной строкой, а не молчанием.
    expect(getByTestId('quest-finale-partial')).toBeTruthy()
    expect(queryByTestId('quest-finale-not-credited')).toBeNull()
    expect(queryByTestId('quest-finale-continue-partial')).toBeNull()
    // #1484: у засчитанного прохождения появляется второе действие.
    expect(getByTestId('quest-next-step-section')).toBeTruthy()
    expect(getByTestId('quest-review-section')).toBeTruthy()
  })
})

describe('QuestFinalePanel: обязательные шаги до финала (#4028)', () => {
  afterEach(async () => {
    await i18n.changeLanguage('ru')
  })

  it.each([
    ['ru', 'Чтобы открыть приз и видео, завершите обязательные шаги — пройдено 2 из 5.'],
    ['be', 'Каб адкрыць прыз і відэа, завяршыце абавязковыя крокі — пройдзена 2 з 5.'],
    ['uk', 'Щоб відкрити приз та відео, завершіть обов’язкові кроки — пройдено 2 з 5.'],
    ['pl', 'Aby odblokować nagrodę i wideo, ukończ obowiązkowe kroki — ukończono 2 z 5.'],
    ['en', 'To unlock the prize and video, complete the required steps — completed 2 of 5.'],
  ] as const)('показывает счётчик обязательных шагов в локали %s', async (locale, expected) => {
    await i18n.changeLanguage(locale)

    const { getByText, queryByText } = await renderFinale({
      questFinished: false,
      finishedEarly: false,
      completedCount: 2,
      stepsCount: 5,
    })

    expect(getByText(expected)).toBeTruthy()
    expect(queryByText('Финальный текст')).toBeNull()
  })
})
