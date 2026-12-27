import { render, fireEvent, waitFor, act } from '@testing-library/react-native'

import { Dimensions } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { resetAuthStoreForTests, useAuthStore } from '@/stores/authStore'
import QuestReviewSection from '@/components/quests/QuestReviewSection'
import { newQuestReviewDraftVersion, newQuestReviewStorageRevision, questReviewDraftStorage } from '@/utils/questReviewDraftStorage'

const mockSubmit = jest.fn()
const mockRequireAuth = jest.fn()
let mockIsAuthenticated = true
let mockAuthReady = true

let mockReviewState: {
  review: unknown
  isLoading: boolean
  hasLoadError: boolean
  isSubmitting: boolean
  isSubmitted: boolean
  hasError: boolean
}

jest.mock('@/hooks/useQuestReview', () => ({
  useQuestReview: () => ({
    review: mockReviewState.review,
    // Заполняется только подтверждённой отправкой; в этих сценариях её нет,
    // поэтому загрузка фото не стартует (#1579).
    submittedReview: null,
    isLoading: mockReviewState.isLoading,
    hasLoadError: mockReviewState.hasLoadError,
    isSubmitting: mockReviewState.isSubmitting,
    isSubmitted: mockReviewState.isSubmitted,
    hasError: mockReviewState.hasError,
    submit: mockSubmit,
  }),
}))

jest.mock('@/hooks/useRequireAuth', () => ({
  useRequireAuth: () => ({
    isAuthenticated: mockIsAuthenticated,
    authReady: mockAuthReady,
    requireAuth: mockRequireAuth,
  }),
}))

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    text: '#111827',
    textMuted: '#6b7280',
    surface: '#ffffff',
    backgroundSecondary: '#f3f4f6',
    borderLight: '#e5e7eb',
    primary: '#2563eb',
    textOnPrimary: '#ffffff',
    success: '#16a34a',
    warning: '#f59e0b',
    error: '#dc2626',
  }),
}))

describe('QuestReviewSection', () => {
  beforeEach(async () => {
    await AsyncStorage.clear()
    useAuthStore.setState({ isAuthenticated: true, authReady: true, userId: '77' })
    jest.clearAllMocks()
    mockIsAuthenticated = true
    mockAuthReady = true
    mockReviewState = {
      review: null,
      isLoading: false,
      hasLoadError: false,
      isSubmitting: false,
      isSubmitted: false,
      hasError: false,
    }
  })

  it('opens auth when a guest taps a star without changing the draft', async () => {
    mockIsAuthenticated = false
    useAuthStore.setState({ isAuthenticated: false, authReady: true, userId: null })
    const view = await render(
      <QuestReviewSection questId="krakow-dragon" questNumericId={1} />,
    )

    const fourStar = view.getAllByLabelText('Оценить на 4 из 5')
    await fireEvent.press(fourStar[fourStar.length - 1])

    expect(mockRequireAuth).toHaveBeenCalledTimes(1)
    expect(mockSubmit).not.toHaveBeenCalled()

    // После возврата из auth-flow компонент может пережить rerender. Если бы
    // guest-тап записал черновик, кнопка стала бы активной и отправила рейтинг.
    mockIsAuthenticated = true
    useAuthStore.setState({ isAuthenticated: true, authReady: true, userId: '77' })
    await view.rerender(<QuestReviewSection questId="krakow-dragon" questNumericId={1} />)
    await fireEvent.press(view.getByTestId('quest-review-section-submit'))
    expect(mockSubmit).not.toHaveBeenCalled()
  })

  it('keeps stars disabled until auth initialization finishes', async () => {
    mockIsAuthenticated = false
    mockAuthReady = false
    useAuthStore.setState({ isAuthenticated: false, authReady: false, userId: null })
    const { getAllByLabelText } = await render(
      <QuestReviewSection questId="krakow-dragon" questNumericId={1} />,
    )

    const fourStar = getAllByLabelText('Оценить на 4 из 5')
    await fireEvent.press(fourStar[fourStar.length - 1])

    expect(mockRequireAuth).not.toHaveBeenCalled()
    expect(mockSubmit).not.toHaveBeenCalled()
  })

  it('requires a rating before submitting (text alone is not enough)', async () => {
    const { getByTestId, getByPlaceholderText } = await render(
      <QuestReviewSection questId="krakow-dragon" questNumericId={1} />,
    )

    await fireEvent.changeText(
      getByPlaceholderText('Расскажите, что было интересно'),
      'Очень понравилось',
    )

    // Submit without a star rating must not call the mutation (BE: rating 1..5 NOT NULL).
    await fireEvent.press(getByTestId('quest-review-section-submit'))
    expect(mockSubmit).not.toHaveBeenCalled()
  })

  it('keeps a tapped rating local until the review is submitted', async () => {
    const { getAllByLabelText, getByText } = await render(
      <QuestReviewSection questId="krakow-dragon" questNumericId={1} />,
    )

    const fourStar = getAllByLabelText('Оценить на 4 из 5')
    await fireEvent.press(fourStar[fourStar.length - 1])

    expect(mockSubmit).not.toHaveBeenCalled()
    expect(getByText('Оценка сохранится вместе с отзывом. Текстовый отзыв — по желанию.')).toBeTruthy()
  })

  it('submits the tapped rating together with the text fields', async () => {
    const { getByTestId, getAllByLabelText, getByPlaceholderText } = await render(
      <QuestReviewSection questId="krakow-dragon" questNumericId={1} />,
    )

    await fireEvent.changeText(
      getByPlaceholderText('Расскажите, что было интересно'),
      '  Сюжет и точки  ',
    )

    const fourStar = getAllByLabelText('Оценить на 4 из 5')
    await fireEvent.press(fourStar[fourStar.length - 1])

    await fireEvent.press(getByTestId('quest-review-section-submit'))

    await waitFor(() => {
      expect(mockSubmit).toHaveBeenCalledWith({
        rating: 4,
        liked: 'Сюжет и точки',
        disliked: '',
      }, expect.any(Function))
    })
  })

  it('allows a rating-only review because text is optional', async () => {
    const { getAllByLabelText, getByTestId } = await render(
      <QuestReviewSection questId="krakow-dragon" questNumericId={1} />,
    )

    const fiveStar = getAllByLabelText('Оценить на 5 из 5')
    await fireEvent.press(fiveStar[fiveStar.length - 1])

    await fireEvent.press(getByTestId('quest-review-section-submit'))

    await waitFor(() => {
      expect(mockSubmit).toHaveBeenCalledWith({
        rating: 5,
        liked: '',
        disliked: '',
      }, expect.any(Function))
    })
  })

  it('does not submit while the existing-review prefill is loading', async () => {
    mockReviewState.isLoading = true
    const { getAllByLabelText, getByTestId } = await render(
      <QuestReviewSection questId="krakow-dragon" questNumericId={1} />,
    )

    const fiveStar = getAllByLabelText('Оценить на 5 из 5')
    await fireEvent.press(fiveStar[fiveStar.length - 1])
    await fireEvent.press(getByTestId('quest-review-section-submit'))

    expect(mockSubmit).not.toHaveBeenCalled()
  })

  it('does not overwrite a review when its prefill failed to load', async () => {
    mockReviewState.hasLoadError = true
    const { getAllByLabelText, getByTestId, getByText } = await render(
      <QuestReviewSection questId="krakow-dragon" questNumericId={1} />,
    )

    const fiveStar = getAllByLabelText('Оценить на 5 из 5')
    await fireEvent.press(fiveStar[fiveStar.length - 1])
    await fireEvent.press(getByTestId('quest-review-section-submit'))

    expect(mockSubmit).not.toHaveBeenCalled()
    expect(getByText('Не удалось загрузить отзывы')).toBeTruthy()
  })

  // #1486: до этой задачи «Спасибо за отзыв» показывалось оптимистично, по
  // самому нажатию кнопки, — то есть и поверх упавшего запроса. Отзыва нет, а
  // игрок уверен, что оставил его.
  it('shows an error and keeps the filled form when the save fails', async () => {
    mockReviewState.hasError = true

    const { getAllByLabelText, getByPlaceholderText, getByTestId, getByText, queryByText } =
      await render(<QuestReviewSection questId="krakow-dragon" questNumericId={1} />)

    const fourStar = getAllByLabelText('Оценить на 4 из 5')
    await fireEvent.press(fourStar[fourStar.length - 1])
    await fireEvent.changeText(getByPlaceholderText('Расскажите, что было интересно'), 'Сюжет')

    expect(queryByText('Спасибо за отзыв!')).toBeNull()
    expect(getByTestId('quest-review-section-error')).toBeTruthy()
    expect(getByText('Ошибка при отправке.')).toBeTruthy()

    // Введённое остаётся в форме, поэтому отправку можно повторить тем же
    // содержимым, ничего не набирая заново.
    await fireEvent.press(getByTestId('quest-review-section-submit'))
    expect(mockSubmit).toHaveBeenCalledWith({ rating: 4, liked: 'Сюжет', disliked: '' }, expect.any(Function))
  })

  it('shows a thank-you state when the user already left a review', async () => {
    mockReviewState.review = { id: 7, user: 1, quest: 1, rating: 5, liked: 'x', disliked: '' }

    const { getByText, queryByPlaceholderText } = await render(
      <QuestReviewSection questId="krakow-dragon" questNumericId={1} />,
    )

    expect(getByText('Спасибо за отзыв!')).toBeTruthy()
    expect(queryByPlaceholderText('Расскажите, что было интересно')).toBeNull()
  })
  it.each([390, 1440])('retains failed text on reopen and isolates owner at width %i', async width => {
    const original = Dimensions.get('window')
    Dimensions.set({ window: { ...original, width } })
    const open = () => render(<QuestReviewSection questId="krakow-dragon" questNumericId={1} />)
    const auth = (id: string) => { resetAuthStoreForTests(); useAuthStore.setState({ isAuthenticated: true, authReady: true, userId: id }) }
    try {
      auth('77')
      mockReviewState.hasError = true
      const first = await open()
      await waitFor(() => expect(first.getByPlaceholderText('Расскажите, что было интересно').props.editable).toBe(true))
      const stars = first.getAllByLabelText('Оценить на 5 из 5')
      await fireEvent.press(stars[stars.length - 1])
      await fireEvent.changeText(first.getByPlaceholderText('Расскажите, что было интересно'), '  Черновик A  ')
      await fireEvent.changeText(first.getByPlaceholderText('Что можно сделать лучше'), '  Исправить  ')
      await fireEvent.press(first.getByTestId('quest-review-section-submit'))
      expect(mockSubmit).toHaveBeenCalledWith({ rating: 5, liked: 'Черновик A', disliked: 'Исправить' }, expect.any(Function))
      await first.unmount()
      // Let the already accepted storage transaction settle before switch.
      await waitFor(async () => expect(await AsyncStorage.getItem('@metravel/quest-review-drafts/v1/77')).toContain('Черновик A'))
      auth('78')
      const second = await open()
      await waitFor(() => expect(second.getByPlaceholderText('Расскажите, что было интересно').props.editable).toBe(true))
      expect(second.getByPlaceholderText('Расскажите, что было интересно').props.value).toBe('')
      expect(second.queryByTestId('quest-review-section-draft-restored')).toBeNull()
      await second.unmount()
      auth('77')
      const third = await open()
      await waitFor(() => expect(third.getByTestId('quest-review-section-draft-restored')).toBeTruthy())
      expect(third.getByPlaceholderText('Расскажите, что было интересно').props.value).toBe('  Черновик A  ')
      expect(third.getByPlaceholderText('Что можно сделать лучше').props.value).toBe('  Исправить  ')
      expect(mockSubmit).toHaveBeenCalledTimes(1)
      await fireEvent.press(third.getByTestId('quest-review-section-discard-draft'))
      expect(third.getByPlaceholderText('Расскажите, что было интересно').props.value).toBe('')
      await third.unmount()
      const fourth = await open()
      await waitFor(() => expect(fourth.getByPlaceholderText('Расскажите, что было интересно').props.editable).toBe(true))
      expect(fourth.getByPlaceholderText('Расскажите, что было интересно').props.value).toBe('')
      expect(mockSubmit).toHaveBeenCalledTimes(1)
      await fourth.unmount()
    } finally { Dimensions.set({ window: original }) }
  })

  it('shows authoritative existing-review state without false submission success and preserves the unsent draft', async () => {
    const view = await render(<QuestReviewSection questId="krakow-dragon" questNumericId={1} />)
    await waitFor(() => expect(view.getByPlaceholderText('Расскажите, что было интересно').props.editable).toBe(true))
    const stars = view.getAllByLabelText('Оценить на 5 из 5')
    await fireEvent.press(stars[stars.length - 1])
    await fireEvent.changeText(view.getByPlaceholderText('Расскажите, что было интересно'), 'Мой несохранённый текст')
    await fireEvent.press(view.getByTestId('quest-review-section-submit'))
    mockReviewState.hasError = true
    mockReviewState.review = { id: 7, user: 77, quest: 1, rating: 3, liked: 'Другой отзыв', disliked: '' }
    // Same owner/quest; changed metadata causes memoized component to consume
    // controlled hook state, without remounting or retiring its draft.
    await view.rerender(<QuestReviewSection questId="krakow-dragon" questNumericId={1} cityId="fixture" />)
    expect(view.queryByText('Спасибо за отзыв!')).toBeNull()
    expect(view.getByTestId('quest-review-section-existing-draft')).toBeTruthy()
    expect(view.getByTestId('quest-review-section-retained-draft')).toBeTruthy()
    expect(view.getByText('Мой несохранённый текст', { exact: true })).toBeTruthy()
    expect(view.queryByTestId('quest-review-section-submit')).toBeNull()
    expect(mockSubmit).toHaveBeenCalledTimes(1)
    await view.unmount()
  })


  it('does not flash thanks before the existing-review draft-read is ready', async () => {
    mockReviewState.review = { id: 5, rating: 5 }
    const row=newQuestReviewDraftVersion(1,{rating:4,liked:'retained text',disliked:''})
    const read=jest.spyOn(questReviewDraftStorage,'read')
    let complete!: (result:Awaited<ReturnType<typeof questReviewDraftStorage.read>>)=>void
    read.mockImplementationOnce(()=>new Promise(resolve=>{complete=resolve}))
    try {
      const view=await render(<QuestReviewSection questId="krakow-dragon" questNumericId={1} />)
      await waitFor(()=>expect(complete).toBeDefined())
      expect(view.getByTestId('quest-review-section-draft-loading')).toBeTruthy()
      expect(view.queryByText('Спасибо за отзыв!')).toBeNull()
      await act(()=>complete({draft:row,envelopeRevision:newQuestReviewStorageRevision()}))
      await waitFor(()=>expect(view.getByTestId('quest-review-section-existing-draft')).toBeTruthy())
      expect(view.getByText('retained text')).toBeTruthy()
      expect(view.queryByText('Спасибо за отзыв!')).toBeNull()
      expect(view.queryByTestId('quest-review-section-submit')).toBeNull()
      await view.unmount()
    } finally { read.mockRestore() }
  })
})
