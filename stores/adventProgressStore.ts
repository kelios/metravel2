// Локальный прогресс адвент-календаря (#2861): какие дверцы открыты и какие
// задания зачтены, по владельцу сессии. Гость и каждый аккаунт хранятся под
// своим ключом в одном persist-хранилище (как `hiddenContentStore`): смена
// пользователя на устройстве не показывает чужой прогресс, а гостевой остаётся
// для переноса при регистрации (поезд B, #2867).

import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Platform } from 'react-native'

import type { AdventProgressMaps } from '@/utils/advent/adventCalendar'
import { isAdventProgressEmpty, mergeAdventProgress, sameAdventProgress } from '@/utils/advent/adventProgressMerge'

export const ADVENT_GUEST_OWNER = 'guest'

export type AdventProgressOwner = { isAuthenticated: boolean; userId?: string | number | null }
export type AdventSelfcheckAnswers = Record<string, readonly number[]>
export type AdventSelfcheckSubmission = { taskKey: string; answers: readonly number[] }
export type AdventLocalProgress = AdventProgressMaps & { selfcheckAnswers?: AdventSelfcheckAnswers }

/** `guest` для гостя, `u<id>` для аккаунта; `null` — auth ещё не готов, писать некуда. */
export const buildAdventOwnerKey = (owner: AdventProgressOwner & { authReady?: boolean }): string | null => {
  if (owner.authReady === false) return null
  if (!owner.isAuthenticated) return ADVENT_GUEST_OWNER
  const userId = String(owner.userId ?? '').trim()
  return userId ? `u${userId}` : null
}

type AdventProgressState = {
  byOwner: Record<string, AdventLocalProgress>
  openDoor: (owner: string, day: number, isoDate: string) => void
  completeTask: (owner: string, day: number, isoDate: string, selfcheck?: AdventSelfcheckSubmission) => void
  resetOwner: (owner: string) => void
  /** Объединяет присланный прогресс (сервер) с локальным владельца (#2867). */
  mergeOwner: (owner: string, maps: AdventProgressMaps) => void
  /**
   * Перенос гостевого прогресса в аккаунт после входа на этом устройстве (#2867):
   * объединение и очистка гостевой записи, чтобы её не унёс следующий аккаунт.
   * Возвращает `true`, если было что переносить.
   */
  adoptGuest: (owner: string) => boolean
}

const emptyMaps = (): AdventLocalProgress => ({ opened: {}, tasksDone: {} })

const isStringMap = (value: unknown): value is Record<string, string> =>
  !!value && typeof value === 'object' && Object.values(value as Record<string, unknown>).every((v) => typeof v === 'string')

const isSelfcheckAnswers = (value: unknown): value is AdventSelfcheckAnswers =>
  !!value && typeof value === 'object' && !Array.isArray(value) && Object.values(value).every(
    (answers) => Array.isArray(answers) && answers.every((index) => Number.isSafeInteger(index) && index >= 0),
  )

export const useAdventProgressStore = create<AdventProgressState>()(
  persist(
    (set, get) => ({
      byOwner: {},
      openDoor: (owner, day, isoDate) =>
        set((state) => {
          const current = state.byOwner[owner] ?? emptyMaps()
          const key = String(day)
          // Первая дата открытия — факт для серии; повторное открытие её не сдвигает.
          if (current.opened[key]) return state
          return { byOwner: { ...state.byOwner, [owner]: { ...current, opened: { ...current.opened, [key]: isoDate } } } }
        }),
      completeTask: (owner, day, isoDate, selfcheck) =>
        set((state) => {
          const current = state.byOwner[owner] ?? emptyMaps()
          const key = String(day)
          const saveAnswers = selfcheck && !current.selfcheckAnswers?.[selfcheck.taskKey]
          if (current.tasksDone[key] && !saveAnswers) return state
          return {
            byOwner: {
              ...state.byOwner,
              [owner]: {
                ...current,
                opened: current.opened[key] ? current.opened : { ...current.opened, [key]: isoDate },
                tasksDone: current.tasksDone[key] ? current.tasksDone : { ...current.tasksDone, [key]: isoDate },
                ...(saveAnswers ? { selfcheckAnswers: { ...current.selfcheckAnswers, [selfcheck.taskKey]: selfcheck.answers } } : {}),
              },
            },
          }
        }),
      resetOwner: (owner) =>
        set((state) => {
          if (!state.byOwner[owner]) return state
          const next = { ...state.byOwner }
          delete next[owner]
          return { byOwner: next }
        }),
      mergeOwner: (owner, maps) =>
        set((state) => {
          const current = state.byOwner[owner] ?? emptyMaps()
          const merged = mergeAdventProgress(current, maps)
          if (sameAdventProgress(current, merged)) return state
          return { byOwner: { ...state.byOwner, [owner]: { ...current, ...merged } } }
        }),
      adoptGuest: (owner) => {
        if (owner === ADVENT_GUEST_OWNER) return false
        const guest = get().byOwner[ADVENT_GUEST_OWNER]
        if (!guest || isAdventProgressEmpty(guest)) return false
        set((state) => {
          const next = { ...state.byOwner }
          const current = state.byOwner[owner] ?? emptyMaps()
          next[owner] = {
            ...current,
            ...mergeAdventProgress(current, guest),
            ...(guest.selfcheckAnswers ? { selfcheckAnswers: { ...guest.selfcheckAnswers, ...current.selfcheckAnswers } } : {}),
          }
          delete next[ADVENT_GUEST_OWNER]
          return { byOwner: next }
        })
        return true
      },
    }),
    {
      name: 'advent-progress-storage',
      storage: createJSONStorage(() => {
        if (Platform.OS === 'web' && typeof localStorage !== 'undefined') return localStorage
        return AsyncStorage
      }),
      partialize: (state) => ({ byOwner: state.byOwner }),
      merge: (persisted, current) => {
        const raw = (persisted as { byOwner?: unknown } | undefined)?.byOwner
        const byOwner: Record<string, AdventLocalProgress> = {}
        if (raw && typeof raw === 'object') {
          Object.entries(raw as Record<string, unknown>).forEach(([owner, maps]) => {
            const candidate = maps as Partial<AdventLocalProgress> | null
            byOwner[owner] = {
              opened: isStringMap(candidate?.opened) ? candidate.opened : {},
              tasksDone: isStringMap(candidate?.tasksDone) ? candidate.tasksDone : {},
              ...(isSelfcheckAnswers(candidate?.selfcheckAnswers) ? { selfcheckAnswers: candidate.selfcheckAnswers } : {}),
            }
          })
        }
        return { ...current, byOwner }
      },
    },
  ),
)

export const selectAdventOwnerProgress = (owner: string | null) => (state: AdventProgressState): AdventLocalProgress =>
  (owner && state.byOwner[owner]) || EMPTY_OWNER_PROGRESS

const EMPTY_OWNER_PROGRESS: AdventProgressMaps = Object.freeze({ opened: {}, tasksDone: {} })
