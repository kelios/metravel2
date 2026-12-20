// Прогресс игр на устройстве (#4274): раунды викторин и колод, факт и лучший
// счёт завершения, отметки заданий маршрута — по владельцу сессии, как
// `adventProgressStore`. Гость и каждый аккаунт хранятся под своим ключом в
// одном persist-хранилище: смена пользователя не показывает чужой прогресс, а
// гостевой переносится в аккаунт после входа (`adoptGuest`). Переживает
// закрытие вкладки (раньше раунд жил в `sessionStorage`). Синхронизация факта
// занятия с аккаунтом — `utils/games/gameProgressSync.ts` (#4404, бэкенд #4279).
//
// Стор импортируется статически только из игрового чанка (`components/games/*`),
// не из `_layout` и auth-стора; форма регистрации берёт его лениво для гостевого
// снимка (`utils/games/gameGuestHandoff.ts`): стартовый бандл не растёт.

import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Platform } from 'react-native'

import {
  emptyGameOwnerProgress,
  gameRecordForEdition,
  isGameProgressEmpty,
  mergeGameProgress,
  parseGameOwnerProgress,
  routeTaskProgressKey,
  type GameDeckView,
  type GameOwnerProgress,
  type GameProgressRecord,
  type RouteTaskStatus,
} from '@/utils/games/gameProgressMerge'

export const GAME_GUEST_OWNER = 'guest'
const GAME_PROGRESS_STORAGE_KEY = 'game-progress-storage'

/** `guest` для гостя, `u<id>` для аккаунта; `null` — auth ещё не готов, писать некуда. */
export const buildGameOwnerKey = (owner: { isAuthenticated: boolean; userId?: string | number | null; authReady?: boolean }): string | null => {
  if (owner.authReady === false) return null
  if (!owner.isAuthenticated) return GAME_GUEST_OWNER
  const userId = String(owner.userId ?? '').trim()
  return userId ? `u${userId}` : null
}

type GameProgressState = {
  byOwner: Record<string, GameOwnerProgress>
  saveRound: (owner: string, key: string, edition: string, round: unknown) => void
  saveDeckView: (owner: string, key: string, edition: string, view: GameDeckView) => void
  /** Завершение раунда: самая ранняя дата первого завершения и лучший счёт. */
  completeGame: (owner: string, key: string, edition: string, score: number | null, completedAt: string) => void
  setRouteTask: (owner: string, travelId: number, taskId: string, status: RouteTaskStatus) => void
  /** Объединяет снимок с прогрессом владельца (перенос старых ключей браузера). */
  mergeOwner: (owner: string, progress: GameOwnerProgress) => void
  /**
   * Перенос гостевого прогресса в аккаунт после входа на этом устройстве:
   * объединение и очистка гостевой записи, чтобы её не унёс следующий аккаунт.
   * Повторный вызов ничего не дублирует. Возвращает `true`, если было что переносить.
   */
  adoptGuest: (owner: string) => boolean
}

const updateRecord = (
  state: GameProgressState,
  owner: string,
  key: string,
  edition: string,
  change: (record: GameProgressRecord) => GameProgressRecord,
): Pick<GameProgressState, 'byOwner'> => {
  const current = state.byOwner[owner] ?? emptyGameOwnerProgress()
  const record = change(gameRecordForEdition(current.activities[key], edition))
  return {
    byOwner: { ...state.byOwner, [owner]: { ...current, activities: { ...current.activities, [key]: record } } },
  }
}

export const useGameProgressStore = create<GameProgressState>()(
  persist(
    (set, get) => ({
      byOwner: {},
      saveRound: (owner, key, edition, round) =>
        set((state) => updateRecord(state, owner, key, edition, (record) => ({ ...record, round }))),
      saveDeckView: (owner, key, edition, view) =>
        set((state) => updateRecord(state, owner, key, edition, (record) => ({ ...record, view }))),
      completeGame: (owner, key, edition, score, completedAt) =>
        set((state) => updateRecord(state, owner, key, edition, (record) => ({
          ...record,
          status: 'completed',
          bestScore: score === null ? record.bestScore : Math.max(score, record.bestScore ?? score),
          firstCompletedAt: record.firstCompletedAt && record.firstCompletedAt <= completedAt ? record.firstCompletedAt : completedAt,
        }))),
      setRouteTask: (owner, travelId, taskId, status) =>
        set((state) => {
          const current = state.byOwner[owner] ?? emptyGameOwnerProgress()
          const key = routeTaskProgressKey(travelId, taskId)
          if (current.routeTasks[key] === status) return state
          return { byOwner: { ...state.byOwner, [owner]: { ...current, routeTasks: { ...current.routeTasks, [key]: status } } } }
        }),
      mergeOwner: (owner, progress) =>
        set((state) => {
          if (isGameProgressEmpty(progress)) return state
          const current = state.byOwner[owner] ?? emptyGameOwnerProgress()
          return { byOwner: { ...state.byOwner, [owner]: mergeGameProgress(current, progress) } }
        }),
      adoptGuest: (owner) => {
        if (owner === GAME_GUEST_OWNER) return false
        const guest = get().byOwner[GAME_GUEST_OWNER]
        if (!guest || isGameProgressEmpty(guest)) return false
        set((state) => {
          const next = { ...state.byOwner }
          next[owner] = mergeGameProgress(state.byOwner[owner] ?? emptyGameOwnerProgress(), guest)
          delete next[GAME_GUEST_OWNER]
          return { byOwner: next }
        })
        return true
      },
    }),
    {
      name: GAME_PROGRESS_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => {
        if (Platform.OS === 'web' && typeof localStorage !== 'undefined') return localStorage
        return AsyncStorage
      }),
      partialize: (state) => ({ byOwner: state.byOwner }),
      merge: (persisted, current) => {
        const raw = (persisted as { byOwner?: unknown } | undefined)?.byOwner
        const byOwner: Record<string, GameOwnerProgress> = {}
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
          Object.entries(raw as Record<string, unknown>).forEach(([owner, progress]) => {
            byOwner[owner] = parseGameOwnerProgress(progress)
          })
        }
        return { ...current, byOwner }
      },
    },
  ),
)

// На web прогресс — один ключ `localStorage` на все вкладки, и каждая запись пишет
// весь снимок. Без перечитывания вкладка со старым снимком (статья с заданиями,
// хаб рядом с викториной в новой вкладке) следующим ходом затёрла бы прогресс
// соседней. `storage` приходит только в другие вкладки; `rehydrate` ставит
// состояние без обратной записи.
if (Platform.OS === 'web' && typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === GAME_PROGRESS_STORAGE_KEY || event.key === null) void useGameProgressStore.persist.rehydrate()
  })
}

export const selectGameRecord = (owner: string | null, key: string) => (state: GameProgressState): GameProgressRecord | undefined =>
  owner ? state.byOwner[owner]?.activities[key] : undefined

export const selectRouteTaskStatus = (owner: string | null, travelId: number, taskId: string) =>
  (state: GameProgressState): RouteTaskStatus | undefined =>
    owner ? state.byOwner[owner]?.routeTasks[routeTaskProgressKey(travelId, taskId)] : undefined
