import { expectedOwnerHeaders, type ExpectedOwnerScope } from '@/api/expectedOwnerRequest'
import { authTransitionAbort } from '@/utils/authTransition'
// api/questReview.ts
// API для отзывов о пройденном городском квесте.
//
// КОНТРАКТ ЭНДПОИНТОВ (реализованы; пробы 25.08.2026: список отзывов → `200`,
// отзыв пользователя без токена → `401`, то есть роут есть):
//
// 1) Отправка отзыва
//    POST /api/quest-reviews/
//    Тело запроса:
//      {
//        user: number,      // id пользователя
//        quest: number,     // числовой PK квеста (ApiQuestBundle.id)
//        rating: number,    // 1..5, обязательное
//        liked: string,     // «что понравилось» (может быть пустым)
//        disliked: string   // «что не понравилось / что улучшить» (может быть пустым)
//      }
//    Ответ (QuestReviewRecord):
//      {
//        id: number,
//        user: number,
//        quest: number,
//        rating: number,
//        liked: string,
//        disliked: string
//      }
//    Пара (user, quest) уникальна: повторная отправка не создаёт второй отзыв.
//    Оценка из этой записи и есть источник агрегата `rating_avg` / `rating_count`
//    в каталоге квестов.
//
// 2) Отзыв текущего пользователя (для префилла)
//    GET /api/quests/quest{questId}/review/users/{userId}/
//    Ответ: QuestReviewRecord, либо 404 если пользователь ещё не оставлял отзыв.

import { apiClient, ApiError } from '@/api/client'
import { devError } from '@/utils/logger'
import { translate as i18nT } from '@/i18n'

export type QuestReviewRecord = {
  id: number
  user: number
  quest: number
  rating: number
  liked: string
  disliked: string
}

export type SubmitQuestReviewParams = {
  questId: number
  rating: number
  liked: string
  disliked: string
}


const checkRecord = (record: QuestReviewRecord, owner: string, questId: number) => {
  if (!record || String(record.user) !== owner || record.quest !== questId) throw authTransitionAbort()
  return record
}

/**
 * Отправляет отзыв о квесте.
 * POST /api/quest-reviews/
 */
export const submitQuestReview = async (
  params: SubmitQuestReviewParams,
  scope: ExpectedOwnerScope,
): Promise<QuestReviewRecord> => {
  const { questId, rating, liked, disliked } = params

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new Error(i18nT('errorsStatic:api.common.ratingRange'))
  }

  try {
    scope.beforeFetch()
    const response = await apiClient.request<QuestReviewRecord>('/quest-reviews/', {
      method: 'POST', scopedMutation: true, beforeFetch: scope.beforeFetch, headers: expectedOwnerHeaders(scope.owner),
      body: JSON.stringify({ user: scope.owner, quest: questId, rating, liked, disliked }),
    })
    scope.beforeFetch()
    return checkRecord(response, scope.owner, questId)
  } catch (error) {
    devError('Error submitting quest review:', error)
    throw error
  }
}

/**
 * Получает отзыв текущего пользователя о квесте для префилла.
 * GET /api/quests/quest{questId}/review/users/{userId}/
 * Только подтверждённый 404 означает отсутствие отзыва.
 */
export const getUserQuestReview = async (questId: number, scope: ExpectedOwnerScope, signal?: AbortSignal): Promise<QuestReviewRecord | null> => {
  try {
    scope.beforeFetch()
    const response = await apiClient.request<QuestReviewRecord>(
      `/quests/quest${questId}/review/users/${scope.owner}/`,
      { method: 'GET', signal, scopedMutation: true, beforeFetch: scope.beforeFetch, headers: expectedOwnerHeaders(scope.owner) },
    )
    scope.beforeFetch()
    return checkRecord(response, scope.owner, questId)
  } catch (error: unknown) {
    scope.beforeFetch()
    if (error instanceof ApiError && error.status === 404) return null
    devError('Error fetching user quest review:', error)
    throw error
  }
}
