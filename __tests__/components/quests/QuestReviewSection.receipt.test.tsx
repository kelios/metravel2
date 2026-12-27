import { render, fireEvent, waitFor } from '@testing-library/react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import QuestReviewSection from '@/components/quests/QuestReviewSection'
import { useAuthStore } from '@/stores/authStore'
import { useQuestReviewUploadStore } from '@/stores/questReviewUploadStore'
import { questReviewDraftStorage } from '@/utils/questReviewDraftStorage'
import { createQueryWrapper } from '../../helpers/testQueryClient'

const mockGet = jest.fn(), mockPost = jest.fn(), mockUpload = jest.fn(), mockAnalytics = jest.fn()
const mockLaunch = jest.fn()
jest.mock('@/api/client', () => ({
  apiClient: { request: (path: string, options: { method: string }) => options.method === 'POST' ? mockPost(path, options) : mockGet(path, options) },
  ApiError: class ApiError extends Error { status: number; data: unknown; constructor(status:number,data?:unknown) { super(String(status)); this.status=status;this.data=data } },
}))
jest.mock('@/api/questReviewPhoto', () => ({
  uploadQuestReviewPhoto: (...args: unknown[]) => mockUpload(...args),
  QUEST_REVIEW_PHOTO_COLLECTION: 'questReviewPhoto', QUEST_REVIEW_PHOTO_LIMIT: 3,
}))
jest.mock('@/utils/questReviewAnalytics', () => ({
  trackQuestReviewSubmit: (...args: unknown[]) => mockAnalytics(...args),
  trackQuestPhotoUpload: jest.fn(), trackQuestPhotoUploadFailed: jest.fn(),
}))
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: (...args: unknown[]) => mockLaunch(...args),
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
    text: '#111827', textMuted: '#6b7280', surface: '#ffffff', backgroundSecondary: '#f3f4f6', borderLight: '#e5e7eb',
    primary: '#2563eb', primaryText: '#1d4ed8', textOnPrimary: '#ffffff', success: '#16a34a', danger: '#dc2626', error: '#dc2626',
  }),
}))
const intended = { id: 77, user: 77, quest: 5, rating: 5, liked: 'text', disliked: '' }
const absent = () => new (jest.requireMock('@/api/client').ApiError)(404, { code: 'quest_review_absent' })
const unknown404 = () => new (jest.requireMock('@/api/client').ApiError)(404)
const draft = () => questReviewDraftStorage.read({ owner: '77', current: () => true }, 5)

beforeEach(async () => {
  jest.clearAllMocks();[mockGet, mockPost, mockUpload, mockAnalytics, mockLaunch].forEach(mock => mock.mockReset());await AsyncStorage.clear()
  useAuthStore.setState({ isAuthenticated: true, authReady: true, userId: '77' })
  useQuestReviewUploadStore.setState({ queues: {} })
  mockGet.mockRejectedValue(absent())
  mockLaunch.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///local-only.jpg', fileName: 'local-only.jpg', mimeType: 'image/jpeg' }] })
  mockUpload.mockResolvedValue({ id: 1, url: 'https://fixture.invalid/photo.jpg', sizeBytes: null })
})

async function filledForm() {
  const view = await render(<QuestReviewSection questId="fixture" questNumericId={5} />, { wrapper: createQueryWrapper().Wrapper })
  await waitFor(() => expect(view.getByTestId('quest-review-section-photos-add')).toBeEnabled())
  await fireEvent.press(view.getByTestId('quest-review-section-photos-add'))
  await waitFor(() => expect(view.getByTestId('quest-review-section-photos-counter')).toHaveTextContent('Выбрано 1 из 3'))
  const stars = view.getAllByLabelText('Оценить на 5 из 5')
  await fireEvent.press(stars[stars.length - 1])
  await fireEvent.changeText(view.getByPlaceholderText('Расскажите, что было интересно'), 'text')
  return view
}

it('real mutation mismatch keeps rating/text and ephemeral photo, reconciles null, only exact explicit retry confirms/upload/clears', async () => {
  mockPost.mockResolvedValueOnce({ ...intended, rating: 4 }).mockResolvedValueOnce(intended)
  const view = await filledForm()
  await fireEvent.press(view.getByTestId('quest-review-section-submit'))
  await waitFor(() => expect(view.getByTestId('quest-review-section-error')).toBeTruthy())
  expect(view.queryByText('Спасибо за отзыв!')).toBeNull()
  expect(view.getByTestId('quest-review-section-photos-counter')).toHaveTextContent('Выбрано 1 из 3')
  expect(view.getByPlaceholderText('Расскажите, что было интересно').props.value).toBe('text')
  expect((await draft()).draft).toMatchObject({ rating: 5, liked: 'text' })
  expect(mockPost).toHaveBeenCalledTimes(1);expect(mockGet).toHaveBeenCalledTimes(2)
  expect(mockUpload).not.toHaveBeenCalled();expect(mockAnalytics).not.toHaveBeenCalled()
  await fireEvent.press(view.getByTestId('quest-review-section-submit'))
  await waitFor(() => expect(view.getByText('Спасибо за отзыв!')).toBeTruthy())
  await waitFor(() => expect(mockUpload).toHaveBeenCalledTimes(1))
  expect(mockAnalytics).toHaveBeenCalledTimes(1);expect(mockPost).toHaveBeenCalledTimes(2)
  expect((await draft()).draft).toBeNull()
  await view.unmount()
})

it('real uncertain POST with authoritative existing review exposes retained draft/photo, no false thank-you or duplicate upsert', async () => {
  mockPost.mockResolvedValueOnce({ ...intended, id: 0 })
  mockGet.mockRejectedValueOnce(absent()).mockResolvedValueOnce({ ...intended, id: 15, rating: 3, liked: 'other text' })
  const view = await filledForm()
  await fireEvent.press(view.getByTestId('quest-review-section-submit'))
  await waitFor(() => expect(view.getByTestId('quest-review-section-existing-draft')).toBeTruthy())
  expect(view.queryByText('Спасибо за отзыв!')).toBeNull()
  expect(view.getByTestId('quest-review-section-retained-draft')).toBeTruthy()
  expect(view.getByText('text', { exact: true })).toBeTruthy()
  expect(view.getByTestId('quest-review-section-retained-photos-counter')).toHaveTextContent('Выбрано 1 из 3')
  expect(view.queryByTestId('quest-review-section-submit')).toBeNull()
  expect((await draft()).draft).toMatchObject({ rating: 5, liked: 'text' })
  expect(mockPost).toHaveBeenCalledTimes(1);expect(mockGet).toHaveBeenCalledTimes(2)
  expect(mockUpload).not.toHaveBeenCalled();expect(mockAnalytics).not.toHaveBeenCalled()
  await view.unmount()
})

// An unmarked old-server or visibility-filtered 404 is never absence, even
// after the previous submission could have committed. Draft and photos stay
// local while explicit re-read is permitted, but creation remains blocked.
it('unmarked reconciliation 404 retains the draft and allows only an explicit safe read', async () => {
  mockGet.mockRejectedValueOnce(absent()).mockRejectedValueOnce(unknown404()).mockRejectedValueOnce(unknown404())
  mockPost.mockRejectedValueOnce(new Error('unknown submit outcome'))
  const view = await filledForm()
  await fireEvent.press(view.getByTestId('quest-review-section-submit'))
  await waitFor(() => expect(view.getByTestId('quest-review-section-load-error')).toBeTruthy())
  expect(view.getByTestId('quest-review-section-submit')).toBeDisabled()
  expect((await draft()).draft).toMatchObject({ rating: 5, liked: 'text' })
  expect(view.getByTestId('quest-review-section-photos-counter')).toHaveTextContent('Выбрано 1 из 3')
  await waitFor(() => expect(view.getByTestId('quest-review-section-retry-read')).toBeEnabled())
  await fireEvent.press(view.getByTestId('quest-review-section-retry-read'))
  await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(3))
  await waitFor(() => expect(view.getByTestId('quest-review-section-load-error')).toBeTruthy())
  expect(view.getByTestId('quest-review-section-submit')).toBeDisabled()
  expect(mockPost).toHaveBeenCalledTimes(1)
  expect(mockUpload).not.toHaveBeenCalled();expect(mockAnalytics).not.toHaveBeenCalled()
  expect((await draft()).draft).toMatchObject({ rating: 5, liked: 'text' })
  await waitFor(() => expect(view.getByTestId('quest-review-section-discard-draft')).toBeEnabled())
  await fireEvent.press(view.getByTestId('quest-review-section-discard-draft'))
  await waitFor(async () => expect((await draft()).draft).toBeNull())
  expect(mockPost).toHaveBeenCalledTimes(1)
  await view.unmount()
})
