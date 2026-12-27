/**
 * Шаг «Как прошло?» с фото: порядок «подтверждённый отзыв → загрузка» и
 * частичный успех (#1579); после отправки — статусы по фото, итоговая строка и
 * «Повторить» вместо неактивного пикера (#2150).
 */

import { act, render, fireEvent, waitFor } from '@testing-library/react-native'

import AsyncStorage from '@react-native-async-storage/async-storage'
import QuestReviewSection from '@/components/quests/QuestReviewSection'
import { resetAuthStoreForTests, useAuthStore } from '@/stores/authStore'
import { useQuestReviewUploadStore } from '@/stores/questReviewUploadStore'

const mockSubmit = jest.fn()
const mockUploadPhoto = jest.fn()
const mockTrackPhotoUpload = jest.fn()
const mockLaunchLibrary = jest.fn()

jest.mock('@/hooks/useQuestReview', () => {
  const React = require('react')
  return {
    useQuestReview: ({ questId }: { questId: number }) => {
      // Заглушка ведёт себя как настоящий хук: `submittedReview` появляется
      // только после подтверждённого сохранения — до него нет `id`, по которому
      // адресуется загрузка фото.
      type MockInput = { rating: number; liked: string; disliked: string }
      type MockRecord = MockInput & { id: number; user: number; quest: number }
      const [submitted, setSubmitted] = React.useState<MockRecord | null>(null)
      return {
        review: null,
        submittedReview: submitted,
        isLoading: false,
        hasLoadError: false,
        isSubmitting: false,
        isSubmitted: !!submitted,
        hasError: false,
        submit: (input: MockInput, prepare: (input: MockInput) => ((record: MockRecord) => void) | null) => {
          const confirm = prepare(input)
          if (!confirm) return
          mockSubmit(input)
          const record = { id: 77, user: Number(require('@/stores/authStore').useAuthStore.getState().userId), quest: questId, ...input }
          confirm(record)
          setSubmitted(record)
        },
      }
    },
  }
})

jest.mock('@/api/questReviewPhoto', () => ({
  uploadQuestReviewPhoto: (...args: unknown[]) => mockUploadPhoto(...args),
  QUEST_REVIEW_PHOTO_LIMIT: 3,
  QUEST_REVIEW_PHOTO_COLLECTION: 'questReviewPhoto',
}))

jest.mock('@/utils/questReviewAnalytics', () => ({
  trackQuestPhotoUpload: (...args: unknown[]) => mockTrackPhotoUpload(...args),
  trackQuestPhotoUploadFailed: jest.fn(),
  trackQuestReviewSubmit: jest.fn(),
}))

jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: (...args: unknown[]) => mockLaunchLibrary(...args),
  launchCameraAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  requestCameraPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
}))

jest.mock('@/utils/imageCompressor', () => ({
  compressTravelPhoto: jest.fn(async (uri: string) => ({ uri, width: 10, height: 10 })),
}))

jest.mock('@/hooks/useRequireAuth', () => ({
  useRequireAuth: () => ({ isAuthenticated: true, authReady: true, requireAuth: jest.fn() }),
}))

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    text: '#111827',
    textMuted: '#6b7280',
    surface: '#ffffff',
    backgroundSecondary: '#f3f4f6',
    borderLight: '#e5e7eb',
    primary: '#2563eb',
    primaryText: '#1d4ed8',
    textOnPrimary: '#ffffff',
    success: '#16a34a',
    danger: '#dc2626',
  }),
}))

const rate = async (view: Awaited<ReturnType<typeof render>>) => {
  const stars = view.getAllByLabelText('Оценить на 5 из 5')
  await fireEvent.press(stars[stars.length - 1])
}

describe('QuestReviewSection photos', () => {
  beforeEach(async () => {
    await AsyncStorage.clear()
    jest.clearAllMocks()
    useAuthStore.setState({ isAuthenticated: true, authReady: true, userId: '77' })
    useQuestReviewUploadStore.setState({ queues: {} })
    mockUploadPhoto.mockResolvedValue({ id: 1, url: 'https://cdn/a.jpg', sizeBytes: null })
  })

  it('submits a photoless review exactly as before and uploads nothing', async () => {
    const view = await render(<QuestReviewSection questId="minsk-cmok" questNumericId={5} />)
    await rate(view)
    await fireEvent.press(view.getByTestId('quest-review-section-submit'))

    await waitFor(() => expect(view.getByText('Спасибо за отзыв!')).toBeTruthy())
    expect(mockSubmit).toHaveBeenCalledTimes(1)
    expect(mockUploadPhoto).not.toHaveBeenCalled()
    expect(mockTrackPhotoUpload).not.toHaveBeenCalled()
    expect(view.queryByTestId('quest-review-section-photo-moderation')).toBeNull()
  })

  it('uploads only after the review is confirmed and explains the moderation wait', async () => {
    mockLaunchLibrary.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file:///a.jpg', fileName: 'a.jpg', mimeType: 'image/jpeg' }],
    })

    const view = await render(<QuestReviewSection questId="minsk-cmok" questNumericId={5} />)
    await fireEvent.press(view.getByTestId('quest-review-section-photos-add'))
    await waitFor(() =>
      expect(view.getByTestId('quest-review-section-photos-counter')).toHaveTextContent(
        'Выбрано 1 из 3',
      ),
    )
    // До подтверждения отзыва загрузки быть не может: адресовать её нечем.
    expect(mockUploadPhoto).not.toHaveBeenCalled()

    await rate(view)
    await fireEvent.press(view.getByTestId('quest-review-section-submit'))

    await waitFor(() => expect(mockUploadPhoto).toHaveBeenCalledTimes(1))
    expect(mockUploadPhoto.mock.calls[0][0]).toMatchObject({ reviewId: 77 })
    await waitFor(() =>
      expect(view.getByTestId('quest-review-section-photo-moderation')).toHaveTextContent(
        'Фото появятся в отзывах после проверки модератором.',
      ),
    )
    expect(mockTrackPhotoUpload).toHaveBeenCalledTimes(1)
    // После отправки — миниатюры со статусом, а не неактивный пикер «Выбрано 1 из 3».
    expect(view.queryByTestId('quest-review-section-photos-counter')).toBeNull()
    expect(view.getByTestId('quest-review-section-photo-upload-summary')).toHaveTextContent(
      'Загружено 1 из 1',
    )
  })

  it('keeps the saved review saved when a photo fails and retries only that photo', async () => {
    mockLaunchLibrary.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file:///broken.jpg', fileName: 'broken.jpg', mimeType: 'image/jpeg' }],
    })
    mockUploadPhoto.mockRejectedValueOnce(new Error('network'))

    const view = await render(<QuestReviewSection questId="minsk-cmok" questNumericId={5} />)
    await fireEvent.press(view.getByTestId('quest-review-section-photos-add'))
    await waitFor(() =>
      expect(view.getByTestId('quest-review-section-photos-counter')).toHaveTextContent(
        'Выбрано 1 из 3',
      ),
    )

    await rate(view)
    await fireEvent.press(view.getByTestId('quest-review-section-submit'))

    const status = await waitFor(() => {
      const node = view.getAllByText('Не загрузилось')[0]
      expect(node).toBeTruthy()
      return node
    })
    expect(status).toBeTruthy()
    expect(view.getByTestId('quest-review-section-photo-upload-summary')).toHaveTextContent(
      'Загружено 0 из 1',
    )
    // Сетевой сбой на снимке не заставляет писать отзыв заново.
    expect(view.getByText('Спасибо за отзыв!')).toBeTruthy()
    expect(view.getByTestId('quest-review-section-photo-upload-failed-hint')).toBeTruthy()
    expect(mockTrackPhotoUpload).not.toHaveBeenCalled()

    // «Повторить» догружает именно этот снимок.
    await fireEvent.press(view.getByLabelText('Повторить загрузку фото broken.jpg'))
    await waitFor(() =>
      expect(view.getByTestId('quest-review-section-photo-upload-summary')).toHaveTextContent(
        'Загружено 1 из 1',
      ),
    )
    expect(mockUploadPhoto).toHaveBeenCalledTimes(2)
    expect(view.queryByTestId('quest-review-section-photo-upload-failed-hint')).toBeNull()
    expect(view.getByTestId('quest-review-section-photo-moderation')).toBeTruthy()
  })
  it.each(['owner', 'quest'])('retires unsubmitted selected and pending picker photos on %s transition', async kind => {
    let finish!: (value: { canceled: false; assets: { uri: string; fileName: string; mimeType: string }[] }) => void
    mockLaunchLibrary.mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///a.jpg', fileName: 'a.jpg', mimeType: 'image/jpeg' }] })
      .mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const view = await render(<QuestReviewSection questId="quest-a" questNumericId={5} />)
    await waitFor(() => expect(view.getByTestId('quest-review-section-photos-add')).toBeEnabled())
    await fireEvent.press(view.getByTestId('quest-review-section-photos-add'))
    await waitFor(() => expect(view.getByTestId('quest-review-section-photos-counter')).toHaveTextContent('Выбрано 1 из 3'))
    const pendingPick = fireEvent.press(view.getByTestId('quest-review-section-photos-add'))
    await waitFor(() => expect(finish).toBeDefined())
    if (kind === 'owner') await act(() => {
      resetAuthStoreForTests()
      useAuthStore.setState({ isAuthenticated: true, authReady: true, userId: '78' })
    })
    await view.rerender(<QuestReviewSection questId={kind === 'quest' ? 'quest-b' : 'quest-a'} questNumericId={kind === 'quest' ? 6 : 5} />)
    await waitFor(() => expect(view.getByTestId('quest-review-section-photos-counter')).toHaveTextContent('Выбрано 0 из 3'))
    await act(() => finish({ canceled: false, assets: [{ uri: 'file:///late-a.jpg', fileName: 'late-a.jpg', mimeType: 'image/jpeg' }] }))
    await pendingPick
    await waitFor(() => expect(view.getByTestId('quest-review-section-photos-counter')).toHaveTextContent('Выбрано 0 из 3'))
    await rate(view)
    await fireEvent.press(view.getByTestId('quest-review-section-submit'))
    await waitFor(() => expect(view.getByText('Спасибо за отзыв!')).toBeTruthy())
    expect(mockUploadPhoto).not.toHaveBeenCalled()
  })

})
