import { parseRetryAfterSeconds } from '@/api/authShared'
import { apiClient, ApiError } from '@/api/client'
import { asQuestUpgradeError } from '@/api/questProtocol'

export class QuestAnswerCheckError extends Error {
  constructor(readonly status: number, readonly retryAfterSeconds?: number) {
    super(`Quest answer check failed (${status})`)
    this.name = 'QuestAnswerCheckError'
  }
}

/** Only an explicit verdict is an attempt. Transport failures must leave the draft intact. */
export async function checkQuestStepAnswer(
  numericId: number,
  answer: string,
  signal?: AbortSignal,
): Promise<boolean> {
  if (!Number.isSafeInteger(numericId) || numericId <= 0) throw new QuestAnswerCheckError(404)
  if (!answer.trim() || Array.from(answer).length > 512) throw new QuestAnswerCheckError(400)

  try {
    const result = await apiClient.request<{ correct: boolean }>(
      `/quest-steps/${numericId}/check-answer/`,
      { method: 'POST', body: JSON.stringify({ answer }), skipAuth: true, expectedStatus: 200, signal },
    )
    if (typeof result?.correct !== 'boolean') throw new QuestAnswerCheckError(502)
    return result.correct
  } catch (error) {
    const upgrade = asQuestUpgradeError(error)
    if (upgrade) throw upgrade
    if (!(error instanceof ApiError)) throw error
    const delay = error.status === 429 ? parseRetryAfterSeconds(error.retryAfterHeader) ?? 60 : undefined
    throw new QuestAnswerCheckError(error.status, delay)
  }
}
