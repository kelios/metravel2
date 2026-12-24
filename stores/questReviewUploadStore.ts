// stores/questReviewUploadStore.ts
// Очередь загрузки фото к отзыву о квесте вне дерева компонентов (#2150).
//
// Раньше статусы жили в состоянии `QuestReviewSection`: закрыл окно отзыва —
// очередь пропала, вернулся — ни статусов, ни «Повторить» (остаток #1579).
// Ключ — PK отзыва: загрузка адресуется им, и любой экран, где показан этот
// отзыв (окно на странице квеста, финал), видит одну и ту же очередь.
//
// Хранилище только в памяти вкладки: `File` не сериализуется, поэтому
// перезагрузка страницы очередь теряет, а закрытие окна — нет.

import { create } from 'zustand'
import { getCatalogMatchScopeKey, subscribeCatalogMatchScope } from '@/utils/catalogMatchScope'
import { useAuthStore } from '@/stores/authStore'

import type { QuestReviewPhotoFile } from '@/api/questReviewPhoto'

export type QuestReviewPhotoUploadStatus =
  | 'queued'
  | 'compressing'
  | 'uploading'
  | 'uploaded'
  | 'failed'

export type QuestReviewUploadItem = {
  key: string
  name: string
  previewUri: string
  file: QuestReviewPhotoFile
  /** Один на все попытки снимка: идемпотентность повтора на бэке (#2171). */
  clientUploadId: string
  status: QuestReviewPhotoUploadStatus
  /** Доля отправленного тела 0–1; осмысленна в `uploading`. */
  progress: number
  attempts: number
}

export type QuestReviewUploadScope = { owner: string; sessionKey: string }

export const isQuestReviewUploadScopeCurrent = (scope: QuestReviewUploadScope): boolean =>
  useAuthStore.getState().userId === scope.owner && getCatalogMatchScopeKey() === scope.sessionKey

export type QuestReviewUploadQueue = {
  scope: QuestReviewUploadScope
  reviewId: number
  questId?: string
  cityId?: string
  order: string[]
  items: Record<string, QuestReviewUploadItem>
}

export type QuestReviewUploadDraft = Pick<QuestReviewUploadItem, 'key' | 'name' | 'previewUri' | 'file'>

type QuestReviewUploadState = {
  queues: Record<number, QuestReviewUploadQueue>
  /** Добавляет новые снимки в очередь отзыва; уже известные ключи не дублирует. */
  enqueue: (
    reviewId: number,
    drafts: QuestReviewUploadDraft[],
    meta: { questId?: string; cityId?: string },
    scope: QuestReviewUploadScope,
  ) => void
  patchItem: (reviewId: number, scope: QuestReviewUploadScope, key: string, patch: Partial<QuestReviewUploadItem>) => void
  /** Возвращает недоехавший снимок в очередь; загруженный не трогает. */
  requeue: (reviewId: number, scope: QuestReviewUploadScope, key: string) => void
}

let clientUploadCounter = 0
const nextClientUploadId = (): string => {
  clientUploadCounter += 1
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${clientUploadCounter}`
}

export const useQuestReviewUploadStore = create<QuestReviewUploadState>()((set) => ({
  queues: {},
  enqueue: (reviewId, drafts, meta, scope) =>
    set((state) => {
      if (!isQuestReviewUploadScopeCurrent(scope)) return state
      const previous = state.queues[reviewId]
      const current = previous && isQuestReviewUploadScopeCurrent(previous.scope) ? previous : undefined
      const order = current ? [...current.order] : []
      const items = current ? { ...current.items } : {}
      let added = false
      for (const draft of drafts) {
        if (items[draft.key]) continue
        items[draft.key] = {
          ...draft,
          clientUploadId: nextClientUploadId(),
          status: 'queued',
          progress: 0,
          attempts: 0,
        }
        order.push(draft.key)
        added = true
      }
      if (!added && current) return state
      return {
        queues: {
          ...state.queues,
          [reviewId]: { scope: current?.scope ?? scope, reviewId, questId: meta.questId, cityId: meta.cityId, order, items },
        },
      }
    }),
  patchItem: (reviewId, scope, key, patch) =>
    set((state) => {
      const queue = state.queues[reviewId]
      const item = queue?.items[key]
      if (!queue || queue.scope !== scope || !isQuestReviewUploadScopeCurrent(scope) || !item) return state
      return {
        queues: {
          ...state.queues,
          [reviewId]: { ...queue, items: { ...queue.items, [key]: { ...item, ...patch } } },
        },
      }
    }),
  requeue: (reviewId, scope, key) =>
    set((state) => {
      const queue = state.queues[reviewId]
      const item = queue?.items[key]
      if (!queue || queue.scope !== scope || !isQuestReviewUploadScopeCurrent(scope) || !item || item.status !== 'failed') return state
      return {
        queues: {
          ...state.queues,
          [reviewId]: {
            ...queue,
            items: { ...queue.items, [key]: { ...item, status: 'queued', progress: 0 } },
          },
        },
      }
    }),
}))

// Auth changes retire the queue even without a mounted screen. Running native
// requests may already have handed a body to the OS; never promise to unsend it.
subscribeCatalogMatchScope(() => {
  const { queues } = useQuestReviewUploadStore.getState()
  const active = Object.fromEntries(Object.entries(queues).filter(([, queue]) => isQuestReviewUploadScopeCurrent(queue.scope)))
  if (Object.keys(active).length !== Object.keys(queues).length) useQuestReviewUploadStore.setState({ queues: active })
})

/** Сводка очереди для интерфейса: итоговая строка и признаки «идёт» / «есть сбой». */
export const summarizeQuestReviewUploadQueue = (queue: QuestReviewUploadQueue | undefined) => {
  const items = queue ? queue.order.map((key) => queue.items[key]).filter(Boolean) : []
  const uploaded = items.filter((item) => item.status === 'uploaded').length
  const failed = items.filter((item) => item.status === 'failed').length
  return {
    items,
    total: items.length,
    uploaded,
    failed,
    isActive: items.some(
      (item) => item.status === 'queued' || item.status === 'compressing' || item.status === 'uploading',
    ),
  }
}
