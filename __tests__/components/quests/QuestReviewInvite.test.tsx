import { useAuthStore } from '@/stores/authStore'
/**
 * #1795: второй вход в отзыв на странице квеста. Кнопка обязана появляться
 * только тому, кто квест прошёл и отзыв ещё не оставил, — иначе она зовёт
 * писать отзыв повторно.
 *
 * #2148: состояние входа — хук `useQuestReviewInvite`, один на страницу; его
 * рисуют кнопка (desktop), пункт «⋯» строки экрана (телефон), статус фото и
 * окно. Тест собирает их так же, как страница квеста.
 */
import React from 'react'
import { Pressable } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'

import {
  QuestReviewInviteButton,
  QuestReviewInviteModal,
  QuestReviewPhotoStatus,
  useQuestReviewInvite,
} from '@/components/quests/QuestReviewInvite'

type HarnessProps = { questId: string; questNumericId?: number; cityId?: string; enabled?: boolean }

/** Сборка страницы квеста: кнопка и статус в слоте меты, «⋯» строки экрана, окно — одно. */
function QuestReviewInvite({ enabled = true, ...props }: HarnessProps) {
  const invite = useQuestReviewInvite({ ...props, enabled })
  return (
    <>
      <QuestReviewInviteButton invite={invite} />
      <QuestReviewPhotoStatus invite={invite} />
      {invite.canInvite ? <Pressable testID="menu-leave-review" onPress={invite.open} /> : null}
      <QuestReviewInviteModal invite={invite} />
    </>
  )
}

const mockTrackPromptClick = jest.fn()

let mockReviewState: { review: unknown; isLoading: boolean }
// Реальный useQuestReview — подписка react-query: приход отзыва перерисовывает
// сам компонент, а не его родителя. Мок повторяет это состоянием, иначе memo
// съел бы обновление и сценарий «отзыв сохранился» проверялся бы вхолостую.
const reviewStateSetters: Array<(next: { review: unknown; isLoading: boolean }) => void> = []

jest.mock('@/hooks/useQuestReview', () => ({
  useQuestReview: () => {
    const ReactModule = require('react')
    const [state, setState] = ReactModule.useState(mockReviewState)
    ReactModule.useEffect(() => {
      reviewStateSetters.push(setState)
      return () => {
        const index = reviewStateSetters.indexOf(setState)
        if (index >= 0) reviewStateSetters.splice(index, 1)
      }
    }, [])
    return {
      review: state.review,
      submittedReview: null,
      isLoading: state.isLoading,
      hasLoadError: false,
      isSubmitting: false,
      isSubmitted: false,
      hasError: false,
      submit: jest.fn(),
    }
  },
}))

const pushReviewState = async (next: { review: unknown; isLoading: boolean }) => {
  await act(() => {
    reviewStateSetters.forEach((setState) => setState(next))
  })
}

jest.mock('@/hooks/useRequireAuth', () => ({
  useRequireAuth: () => ({ isAuthenticated: true, authReady: true, requireAuth: jest.fn() }),
}))

let mockPhotoUpload = { items: [] as unknown[], total: 0, uploaded: 0, failed: 0, isActive: false }

jest.mock('@/hooks/useQuestReviewPhotoUpload', () => ({
  useQuestReviewPhotoUpload: () => ({
    ...mockPhotoUpload,
    hasUploaded: mockPhotoUpload.uploaded > 0,
    uploadAll: jest.fn(),
    retry: jest.fn(),
  }),
}))

jest.mock('@/utils/questReviewAnalytics', () => ({
  ...jest.requireActual('@/utils/questReviewAnalytics'),
  trackQuestReviewPromptClick: (...args: unknown[]) => mockTrackPromptClick(...args),
}))

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    text: '#111827',
    textMuted: '#6b7280',
    surface: '#ffffff',
    background: '#ffffff',
    backgroundSecondary: '#f3f4f6',
    border: '#e5e7eb',
    borderLight: '#e5e7eb',
    primary: '#2563eb',
    primaryDark: '#1d4ed8',
    textOnPrimary: '#ffffff',
    success: '#16a34a',
    warning: '#f59e0b',
    error: '#dc2626',
  }),
}))

describe('QuestReviewInvite', () => {
  beforeEach(() => {
    useAuthStore.setState({ isAuthenticated: true, authReady: true, userId: '77' })
    jest.clearAllMocks()
    mockReviewState = { review: null, isLoading: false }
    mockPhotoUpload = { items: [], total: 0, uploaded: 0, failed: 0, isActive: false }
  })

  it('показывает вход в отзыв прошедшему квест без отзыва', async () => {
    const { getByTestId } = await render(
      <QuestReviewInvite questId="minsk-cmok" questNumericId={12} cityId="3" />,
    )

    expect(getByTestId('quest-review-invite')).toBeTruthy()
  })

  it('молчит, когда отзыв уже оставлен', async () => {
    mockReviewState = { review: { id: 5, rating: 5 }, isLoading: false }

    const { queryByTestId } = await render(
      <QuestReviewInvite questId="minsk-cmok" questNumericId={12} cityId="3" />,
    )

    expect(queryByTestId('quest-review-invite')).toBeNull()
  })

  it('не мигает кнопкой, пока префилл отзыва ещё грузится', async () => {
    mockReviewState = { review: null, isLoading: true }

    const { queryByTestId } = await render(
      <QuestReviewInvite questId="minsk-cmok" questNumericId={12} cityId="3" />,
    )

    expect(queryByTestId('quest-review-invite')).toBeNull()
  })

  it('без числового id квеста отзыв адресовать некуда — кнопки нет', async () => {
    const { queryByTestId } = await render(<QuestReviewInvite questId="minsk-cmok" cityId="3" />)

    expect(queryByTestId('quest-review-invite')).toBeNull()
  })

  // #1795 review: гейт видимости раньше стоял выше самого окна, и запись отзыва
  // в общий ключ кэша (onSuccess) уносила открытую форму вместе с экраном
  // «Спасибо за отзыв» и загрузкой прикреплённых фото.
  it('не закрывает открытую форму, когда отзыв сохранился или идёт фоновый refetch', async () => {
    const { getByTestId, queryByTestId } = await render(
      <QuestReviewInvite questId="minsk-cmok" questNumericId={12} cityId="3" />,
    )

    await fireEvent.press(getByTestId('quest-review-invite'))
    expect(getByTestId('quest-review-invite-form')).toBeTruthy()

    // Отправка прошла: тот же ключ кэша теперь отдаёт сохранённый отзыв.
    await pushReviewState({ review: { id: 5, rating: 5 }, isLoading: false })
    expect(getByTestId('quest-review-invite-form')).toBeTruthy()
    // Кнопка-вход при этом уходит: второй раз звать писать отзыв незачем.
    expect(queryByTestId('quest-review-invite')).toBeNull()

    // Восстановление сети дёргает refetch — форма с набранным текстом остаётся.
    await pushReviewState({ review: null, isLoading: true })
    expect(getByTestId('quest-review-invite-form')).toBeTruthy()
  })

  it('открывает ту же форму отзыва и отмечает переход в аналитике', async () => {
    const { getByTestId } = await render(
      <QuestReviewInvite questId="minsk-cmok" questNumericId={12} cityId="3" />,
    )

    await fireEvent.press(getByTestId('quest-review-invite'))

    expect(getByTestId('quest-review-invite-form')).toBeTruthy()
    expect(mockTrackPromptClick).toHaveBeenCalledWith({
      questId: 'minsk-cmok',
      cityId: '3',
      source: 'quest_page',
    })
  })

  // #2150: окно закрыли посреди загрузки фото — очередь продолжается, и на
  // странице квеста остаётся ссылка на её статус, которая возвращает в окно.
  it('показывает статус незавершённой загрузки фото и открывает по нему окно', async () => {
    mockReviewState = { review: { id: 5, rating: 5 }, isLoading: false }
    mockPhotoUpload = { items: [], total: 3, uploaded: 2, failed: 1, isActive: false }

    const { getByTestId, queryByTestId } = await render(
      <QuestReviewInvite questId="minsk-cmok" questNumericId={12} cityId="3" />,
    )

    expect(queryByTestId('quest-review-invite')).toBeNull()
    expect(getByTestId('quest-review-invite-photo-status')).toHaveTextContent('Фото к отзыву: 2 из 3', { exact: false })
    await fireEvent.press(getByTestId('quest-review-invite-photo-status'))
    expect(getByTestId('quest-review-invite-form')).toBeTruthy()
    expect(mockTrackPromptClick).not.toHaveBeenCalled()
  })

  it('квест не пройден — входа нет ни кнопкой, ни пунктом «⋯»', async () => {
    const { queryByTestId } = await render(
      <QuestReviewInvite questId="minsk-cmok" questNumericId={12} cityId="3" enabled={false} />,
    )

    expect(queryByTestId('quest-review-invite')).toBeNull()
    expect(queryByTestId('menu-leave-review')).toBeNull()
  })

  it('пункт «⋯» на телефоне открывает ту же форму, что кнопка, и отмечает переход', async () => {
    const { getByTestId } = await render(
      <QuestReviewInvite questId="minsk-cmok" questNumericId={12} cityId="3" />,
    )

    await fireEvent.press(getByTestId('menu-leave-review'))

    expect(getByTestId('quest-review-invite-form')).toBeTruthy()
    expect(mockTrackPromptClick).toHaveBeenCalledWith({
      questId: 'minsk-cmok',
      cityId: '3',
      source: 'quest_page',
    })
  })

  it('прячет статус, когда все фото загружены', async () => {
    mockReviewState = { review: { id: 5, rating: 5 }, isLoading: false }
    mockPhotoUpload = { items: [], total: 3, uploaded: 3, failed: 0, isActive: false }

    const { queryByTestId } = await render(
      <QuestReviewInvite questId="minsk-cmok" questNumericId={12} cityId="3" />,
    )

    expect(queryByTestId('quest-review-invite-photo-status')).toBeNull()
  })
})
