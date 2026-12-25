import { apiClient, ApiError } from '@/api/client'
import { checkQuestStepAnswer } from '@/api/questAnswerCheck'

jest.mock('@/api/client', () => ({
  ApiError: jest.requireActual('@/api/clientErrors').ApiError,
  apiClient: { request: jest.fn() },
}))

const request = apiClient.request as jest.Mock

beforeEach(() => request.mockReset())

it.each([true, false])('uses an anonymous numeric step POST and returns %s', async correct => {
  request.mockResolvedValue({ correct })
  const { signal } = new AbortController()
  const answer = '🌍'.repeat(512)
  await expect(checkQuestStepAnswer(42, answer, signal)).resolves.toBe(correct)
  expect(request).toHaveBeenCalledWith('/quest-steps/42/check-answer/', {
    method: 'POST', skipAuth: true, expectedStatus: 200, signal, body: JSON.stringify({ answer }),
  })
})

it('rejects invalid addresses and invalid input without sending them', async () => {
  await expect(checkQuestStepAnswer(0, 'test')).rejects.toMatchObject({ status: 404 })
  for (const answer of [' ', 'x'.repeat(513)]) {
    await expect(checkQuestStepAnswer(1, answer)).rejects.toMatchObject({ status: 400 })
  }
  expect(request).not.toHaveBeenCalled()
})

it('does not count transport and contract errors as wrong answers', async () => {
  for (const status of [0, 400, 404, 503]) {
    request.mockRejectedValueOnce(new ApiError(status, 'failed'))
    await expect(checkQuestStepAnswer(42, 'ok')).rejects.toMatchObject({ status })
  }
  request.mockResolvedValueOnce({ correct: 'false' })
  await expect(checkQuestStepAnswer(42, 'ok')).rejects.toMatchObject({ status: 502 })
})

it.each([['17', 17], [null, 60]])('reports Retry-After %s without retrying', async (value, seconds) => {
  const error = new ApiError(429, 'slow down')
  error.retryAfterHeader = value as string | null
  request.mockRejectedValueOnce(error)
  await expect(checkQuestStepAnswer(42, 'ok')).rejects.toMatchObject({ status: 429, retryAfterSeconds: seconds })
  expect(request).toHaveBeenCalledTimes(1)
})

it('preserves the typed upgrade response instead of reporting a failed attempt', async () => {
  request.mockRejectedValueOnce(new ApiError(426, 'update', { code: 'quest_client_upgrade_required', minimum_protocol: 2 }))
  await expect(checkQuestStepAnswer(42, 'ok')).rejects.toMatchObject({ name: 'QuestClientUpgradeRequiredError', status: 426 })
  request.mockRejectedValueOnce(new ApiError(426, 'other', { code: 'other' }))
  await expect(checkQuestStepAnswer(42, 'ok')).rejects.toMatchObject({ name: 'QuestAnswerCheckError', status: 426 })
})
