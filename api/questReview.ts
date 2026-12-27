import { expectedOwnerHeaders, type ExpectedOwnerScope } from '@/api/expectedOwnerRequest'
import { authTransitionAbort } from '@/utils/authTransition'
// api/questReview.ts
// API для отзывов о пройденном городском квесте.
//
// КОНТРАКТ ЭНДПОИНТОВ (реализованы; пробы 25.08.2026: список отзывов → `200`,
// отзыв пользователя без токена → `401`, то есть роут есть):
//
// 1) Создание нового отзыва (без изменения уже существующего)
//    POST /api/quest-reviews/create-only/
//    X-MeTravel-Expected-Owner: <exact owner>; If-None-Match: *
//    Тело запроса:
//      {
//        user: string,      // точный десятичный id пользователя, без округления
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
//    Пара (user, quest) уникальна: существующая запись → 412 без изменений.
//    Не используем legacy upsert /quest-reviews/ даже при отказе новой версии.
//    Оценка из этой записи и есть источник агрегата `rating_avg` / `rating_count`
//    в каталоге квестов.
//
// 2) Отзыв текущего пользователя (для префилла)
//    GET /api/quests/quest{questId}/review/users/{userId}/
//    Ответ: QuestReviewRecord либо только scoped 404 code=quest_review_absent
//    для фактического отсутствия; любой другой отказ не разрешает создание.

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
  if (!record || !Number.isSafeInteger(record.user) || record.user <= 0 ||
    String(record.user) !== owner || record.quest !== questId) throw authTransitionAbort()
  if (!Number.isSafeInteger(record.id) || record.id <= 0 || !Number.isInteger(record.rating) ||
    record.rating < 1 || record.rating > 5 || typeof record.liked !== 'string' || typeof record.disliked !== 'string') {
    throw new Error('Invalid quest review receipt')
  }
  return record
}

/**
 * Отправляет отзыв о квесте.
 * POST /api/quest-reviews/create-only/
 */
export const submitQuestReview = async (
  params: SubmitQuestReviewParams,
  scope: ExpectedOwnerScope,
): Promise<QuestReviewRecord> => {
  const { questId, rating } = params
  // DRF CharField trims edge whitespace; confirm exactly these sent values.
  const liked = params.liked.trim(), disliked = params.disliked.trim()

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new Error(i18nT('errorsStatic:api.common.ratingRange'))
  }

  try {
    scope.beforeFetch()
    const headers = expectedOwnerHeaders(scope.owner)
    // The response uses numeric IDs; refuse IDs we cannot verify losslessly.
    if (!Number.isSafeInteger(Number(scope.owner)) || !Number.isSafeInteger(questId) || questId <= 0) throw authTransitionAbort()
    const response = await apiClient.request<QuestReviewRecord>('/quest-reviews/create-only/', {
      method: 'POST', expectedStatus: 200, scopedMutation: true, beforeFetch: scope.beforeFetch,
      headers: { ...headers, 'If-None-Match': '*' },
      body: JSON.stringify({ user: scope.owner, quest: questId, rating, liked, disliked }),
    })
    scope.beforeFetch()
    const record = checkRecord(response, scope.owner, questId)
    if (record.rating !== rating || record.liked !== liked || record.disliked !== disliked) throw new Error('Invalid quest review receipt')
    return record
  } catch (error) {
    devError('Error submitting quest review:', error)
    throw error
  }
}

/**
 * Получает отзыв текущего пользователя о квесте для префилла.
 * GET /api/quests/quest{questId}/review/users/{userId}/
 * Только scoped 404 с точным маркером отсутствия разрешает создание.
 * Старый сервер и visibility-filtered 404 оставляют состояние неизвестным.
 */
export const getUserQuestReview = async (questId: number, scope: ExpectedOwnerScope, signal?: AbortSignal): Promise<QuestReviewRecord | null> => {
  try {
    scope.beforeFetch()
    const response = await apiClient.request<QuestReviewRecord>(
      `/quests/quest${questId}/review/users/${scope.owner}/`,
      { method: 'GET', signal, cache: 'no-store', scopedMutation: true, beforeFetch: scope.beforeFetch, headers: expectedOwnerHeaders(scope.owner) },
    )
    scope.beforeFetch()
    return checkRecord(response, scope.owner, questId)
  } catch (error: unknown) {
    scope.beforeFetch()
    if (error instanceof ApiError && error.status === 404 && error.data && typeof error.data === 'object' &&
      (error.data as { code?: unknown }).code === 'quest_review_absent') return null
    devError('Error fetching user quest review:', error)
    throw error
  }
}
