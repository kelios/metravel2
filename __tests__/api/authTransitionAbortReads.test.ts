import { apiClient } from '@/api/client'
import { fetchQuestReviews } from '@/api/quests'
import { getUserQuestReview } from '@/api/questReview'
import { getUserTravelRating } from '@/api/travelRating'
import { useAuthStore } from '@/stores/authStore'
import { authTransitionAbort } from '@/utils/authTransition'

// #5435: отмена проверкой сессии означает «ответа нет», а не «оценки и отзывов нет».
describe('reads dropped by the session check are not reported as empty', () => {
  beforeEach(() => {
    useAuthStore.setState({ isAuthenticated: true, userId: '7', authReady: true })
    jest.spyOn(apiClient, 'get').mockRejectedValue(authTransitionAbort())
    jest.spyOn(apiClient, 'request').mockRejectedValue(authTransitionAbort())
  })
  afterEach(() => {
    jest.restoreAllMocks()
    useAuthStore.setState({ isAuthenticated: false, userId: null })
  })

  it.each([
    ['quest reviews', () => fetchQuestReviews('5')],
    ['own quest review', () => getUserQuestReview(5, { owner: '7', beforeFetch: () => undefined })],
    ['own travel rating', () => getUserTravelRating(5)],
  ])('%s', async (_name, read) => {
    await expect(read()).rejects.toMatchObject({ authTransitionCanceled: true })
  })
})
