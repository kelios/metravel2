// hooks/useQuestReviewPhotoUpload.ts
// Последовательная загрузка фото к уже сохранённому отзыву о квесте (#1579, #2150).
//
// Порядок «сначала подтверждённый отзыв, потом фото» — не выбор реализации, а
// следствие контракта: загрузка адресуется по PK записи QuestReview, которого до
// создания отзыва просто нет (`api/questReviewPhoto.ts`).
//
// Последовательно, а не тремя параллельными multipart-запросами: экран финала в
// этот момент догружает собственные данные, и на мобильной сети три
// одновременные загрузки конкурируют с ним, ухудшая видимый отклик.
//
// Очередь живёт в `stores/questReviewUploadStore.ts`, а прогон — здесь, вне
// React (#2150): закрытие окна отзыва не останавливает загрузку и не теряет
// статусы, любой экран с этим отзывом показывает ту же очередь.

import { useCallback, useMemo, useSyncExternalStore } from 'react'

import { getCatalogMatchScopeKey, getNoCatalogMatchScope, subscribeCatalogMatchScope } from '@/utils/catalogMatchScope'
import { useCommittedSettingsOwnerScope } from '@/hooks/useCommittedSettingsOwnerScope'
import { useQueryOwner } from '@/hooks/useQueryOwner'
import { ApiError } from '@/api/clientErrors'
import { UploadTransportError } from '@/api/clientUploadTransport'
import { uploadQuestReviewPhoto } from '@/api/questReviewPhoto'
import {
  summarizeQuestReviewUploadQueue,
  isQuestReviewUploadScopeCurrent,
  type QuestReviewUploadScope,
  useQuestReviewUploadStore,
  type QuestReviewUploadDraft,
  type QuestReviewUploadItem,
} from '@/stores/questReviewUploadStore'
import {
  trackQuestPhotoUpload,
  trackQuestPhotoUploadFailed,
} from '@/utils/questReviewAnalytics'
import { HeicConversionError } from '@/utils/webImageUpload'

/** Причина сбоя для `quest_photo_upload_failed`. */
export const classifyQuestPhotoUploadFailure = (error: unknown): string => {
  if (error instanceof UploadTransportError) return error.reason
  if (error instanceof HeicConversionError) return 'compress_failed'
  if (error instanceof ApiError) return error.status > 0 ? `http_${error.status}` : 'network'
  return 'unknown'
}

const now = (): number => Date.now()

const running = new Set<QuestReviewUploadScope>()

const uploadItem = async (reviewId: number, scope: QuestReviewUploadScope, item: QuestReviewUploadItem): Promise<void> => {
  const store = useQuestReviewUploadStore.getState()
  const queue = store.queues[reviewId]
  const isCurrent = () => isQuestReviewUploadScopeCurrent(scope) &&
    useQuestReviewUploadStore.getState().queues[reviewId]?.scope === scope &&
    useQuestReviewUploadStore.getState().queues[reviewId]?.items[item.key]?.clientUploadId === item.clientUploadId
  if (!isCurrent()) return
  const attempt = item.attempts + 1
  const startedAt = now()
  let sizeBytes: number | null = null
  // Прогресс приходит десятки раз в секунду; интерфейсу нужны целые проценты.
  let shownPercent = -1

  store.patchItem(reviewId, scope, item.key, { status: 'compressing', progress: 0, attempts: attempt })
  try {
    const result = await uploadQuestReviewPhoto(
      { reviewId, file: item.file, clientUploadId: item.clientUploadId },
      {
        scope: { isCurrent },
        onPhase: (phase, info) => {
          if (!isCurrent()) return
          sizeBytes = info.sizeBytes
          useQuestReviewUploadStore.getState().patchItem(reviewId, scope, item.key, { status: phase })
        },
        onProgress: (fraction) => {
          if (!isCurrent()) return
          const percent = Math.floor(Math.min(1, Math.max(0, fraction)) * 100)
          if (percent === shownPercent) return
          shownPercent = percent
          useQuestReviewUploadStore.getState().patchItem(reviewId, scope, item.key, { progress: percent / 100 })
        },
      },
    )
    if (!isCurrent()) return
    useQuestReviewUploadStore.getState().patchItem(reviewId, scope, item.key, { status: 'uploaded', progress: 1 })
    // Событие — строго по подтверждённой загрузке: до сюда доходит только
    // успешный ответ сервера.
    trackQuestPhotoUpload({
      questId: queue?.questId,
      cityId: queue?.cityId,
      reviewId,
      sizeBytes: result.sizeBytes ?? sizeBytes,
      durationMs: now() - startedAt,
      attempt,
    })
  } catch (error) {
    if (!isCurrent()) return
    // Провал одного файла не прерывает очередь и не откатывает уже сохранённый
    // отзыв: иначе сетевой сбой на снимке заставил бы писать отзыв заново.
    useQuestReviewUploadStore.getState().patchItem(reviewId, scope, item.key, { status: 'failed' })
    trackQuestPhotoUploadFailed({
      questId: queue?.questId,
      cityId: queue?.cityId,
      reviewId,
      sizeBytes,
      durationMs: now() - startedAt,
      attempt,
      reason: classifyQuestPhotoUploadFailure(error),
    })
  }
}

/**
 * Прогоняет очередь отзыва до конца. Один прогон на отзыв: повторный вызов во
 * время прогона ничего не запускает — снимок, возвращённый «Повторить», цикл
 * подберёт сам, потому что берёт следующий `queued` из хранилища на каждом шаге.
 */
export const runQuestReviewPhotoQueue = async (reviewId: number): Promise<void> => {
  const scope = useQuestReviewUploadStore.getState().queues[reviewId]?.scope
  if (!scope || !isQuestReviewUploadScopeCurrent(scope) || running.has(scope)) return
  running.add(scope)
  try {
    while (isQuestReviewUploadScopeCurrent(scope)) {
      const queue = useQuestReviewUploadStore.getState().queues[reviewId]
      if (queue?.scope !== scope) break
      const next = queue?.order
        .map((key) => queue.items[key])
        .find((item) => item?.status === 'queued')
      if (!next) break
      await uploadItem(reviewId, scope, next)
    }
  } finally {
    running.delete(scope)
  }
}

export type QuestReviewPhotoUploadState = ReturnType<typeof summarizeQuestReviewUploadQueue> & {
  /** Хоть один снимок сохранён — значит есть что ждать от модерации. */
  hasUploaded: boolean
  /** Ставит снимки в очередь отзыва и запускает прогон. */
  uploadAll: (
    reviewId: number,
    drafts: QuestReviewUploadDraft[],
    meta?: { questId?: string; cityId?: string },
  ) => void
  /** «Повторить»: возвращает недоехавший снимок в очередь, загруженные не трогает. */
  retry: (key: string) => void
}

export function useQuestReviewPhotoUpload(reviewId: number | null | undefined): QuestReviewPhotoUploadState {
  const owner = useQueryOwner()
  const activation = useCommittedSettingsOwnerScope(owner, 'questReviewUpload')
  const sessionKey = useSyncExternalStore(subscribeCatalogMatchScope, getCatalogMatchScopeKey, getNoCatalogMatchScope)
  const queue = useQuestReviewUploadStore((state) => {
    const candidate = reviewId ? state.queues[reviewId] : undefined
    return candidate?.scope.owner === owner && candidate.scope.sessionKey === sessionKey ? candidate : undefined
  })
  const summary = useMemo(() => summarizeQuestReviewUploadQueue(queue), [queue])

  const uploadAll = useCallback<QuestReviewPhotoUploadState['uploadAll']>((targetReviewId, drafts, meta = {}) => {
    if (!Number.isInteger(targetReviewId) || targetReviewId <= 0 || drafts.length === 0) return
    if (!owner || !sessionKey || !activation.getScope()) return
    const scope = { owner, sessionKey }
    if (!isQuestReviewUploadScopeCurrent(scope)) return
    useQuestReviewUploadStore.getState().enqueue(targetReviewId, drafts, meta, scope)
    void runQuestReviewPhotoQueue(targetReviewId)
  }, [owner, sessionKey, activation])

  const retry = useCallback(
    (key: string) => {
      if (!reviewId || !owner || !sessionKey || !activation.getScope()) return
      const scope = useQuestReviewUploadStore.getState().queues[reviewId]?.scope
      if (!scope || scope.owner !== owner || scope.sessionKey !== sessionKey || !isQuestReviewUploadScopeCurrent(scope)) return
      useQuestReviewUploadStore.getState().requeue(reviewId, scope, key)
      void runQuestReviewPhotoQueue(reviewId)
    },
    [reviewId, owner, sessionKey, activation],
  )

  return { ...summary, hasUploaded: summary.uploaded > 0, uploadAll, retry }
}

export default useQuestReviewPhotoUpload
