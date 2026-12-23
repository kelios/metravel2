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
  asGameRecord,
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
  /** Updates only an active mini-game run; stale mounted screens cannot recreate consumed runs. */
  saveMiniGameRound: (owner:string,key:string,edition:string,round:unknown)=>boolean
  /** Compare exact terminal active run and consume it in the same store mutation. */
  consumeMiniGameRound: (owner:string,key:string,edition:string,terminal:unknown,completedAt:string)=>boolean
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

const miniId=(value:unknown):string|null=>{
  const raw=asGameRecord(value)
  return typeof raw?.runId==='string'&&/^[a-z0-9-]{1,100}$/.test(raw.runId)?raw.runId:null
}
const miniTerminal=(value:unknown):boolean=>{
  const raw=asGameRecord(value),round=asGameRecord(raw?.round)
  return !!miniId(value)&&round?.done===true&&round.phase!=='mark'
}
function matchingMiniRecord(state:GameProgressState,owner:string,key:string,edition:string,value:unknown,exact=false){
  const found=state.byOwner[owner]?.activities[key]
  const id=miniId(value)
  if(!id||found?.edition!==edition||miniId(found.round)!==id)return false
  if(exact&&(!miniTerminal(found.round)||JSON.stringify(found.round)!==JSON.stringify(value)))return false
  // In web, the storage event from another tab may not yet be delivered.
  // Read the durable authoritative active identity immediately before mutation.
  if(Platform.OS==='web'&&typeof localStorage!=='undefined'){
    const parsed=asGameRecord(JSON.parse(localStorage.getItem(GAME_PROGRESS_STORAGE_KEY)??'null'))
    const owners=asGameRecord(asGameRecord(parsed?.state)?.byOwner)
    const activities=asGameRecord(asGameRecord(owners?.[owner])?.activities)
    const persisted=asGameRecord(activities?.[key])
    if(persisted?.edition!==edition||miniId(persisted.round)!==id)return false
    if(exact&&JSON.stringify(persisted.round)!==JSON.stringify(value))return false
  }
  return true
}

export const useGameProgressStore = create<GameProgressState>()(
  persist(
    (set, get) => ({
      byOwner: {},
      saveRound: (owner, key, edition, round) =>
        set((state) => updateRecord(state, owner, key, edition, (record) => ({ ...record, round }))),
      saveMiniGameRound:(owner,key,edition,round)=>{
        if(!matchingMiniRecord(get(),owner,key,edition,round))return false
        set(state=>updateRecord(state,owner,key,edition,record=>({...record,round})))
        return true
      },
      consumeMiniGameRound:(owner,key,edition,terminal,completedAt)=>{
        if(!miniTerminal(terminal)||!matchingMiniRecord(get(),owner,key,edition,terminal,true))return false
        set(state=>updateRecord(state,owner,key,edition,record=>({...record,status:'completed',round:undefined,
          firstCompletedAt:record.firstCompletedAt&&record.firstCompletedAt<=completedAt?record.firstCompletedAt:completedAt})))
        return true
      },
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

type GameStorageTarget = {
  addEventListener(type: 'storage', listener: (event: StorageEvent) => void): void
  removeEventListener(type: 'storage', listener: (event: StorageEvent) => void): void
}
type GameStorageOwner = { persist: { rehydrate(): Promise<void> | void } }
type StorageSubscription = {
  store: GameStorageOwner
  listener: (event: StorageEvent) => void
  users: number
}

// The lazy game store is a singleton. Keep the listener identity across an
// HMR module replacement as well, so an old store never observes new events.
const subscriptionKey = Symbol.for('metravel.gameProgressStorageSubscriptions')
function storageSubscriptions(): WeakMap<GameStorageTarget, StorageSubscription> {
  const root = globalThis as typeof globalThis & { [key: symbol]: unknown }
  return (root[subscriptionKey] ??= new WeakMap<GameStorageTarget, StorageSubscription>()) as WeakMap<GameStorageTarget, StorageSubscription>
}

/** One listener per target/current store; individual acquisitions dispose once. */
export function subscribeGameProgressStorage(target: GameStorageTarget, store: GameStorageOwner): () => void {
  const subscriptions = storageSubscriptions()
  let entry = subscriptions.get(target)
  if (!entry || entry.store !== store) {
    if (entry) target.removeEventListener('storage', entry.listener)
    const listener = (event: StorageEvent) => {
      if (subscriptions.get(target)?.listener !== listener) return
      if (event.key !== GAME_PROGRESS_STORAGE_KEY && event.key !== null) return
      // Rehydrate replaces the store snapshot without persisting it in
      // response. Storage itself is not a cross-tab transaction.
      try { void Promise.resolve(store.persist.rehydrate()).catch(() => undefined) }
      catch { /* a failed storage read must not escape the listener */ }
    }
    entry = { store, listener, users: 0 }
    subscriptions.set(target, entry)
    target.addEventListener('storage', listener)
  }
  const subscription = entry
  subscription.users += 1
  let disposed = false
  return () => {
    if (disposed) return
    disposed = true
    if (subscriptions.get(target) !== subscription) return
    if (--subscription.users === 0) {
      subscriptions.delete(target)
      target.removeEventListener('storage', subscription.listener)
    }
  }
}

// Install once at the lifetime of the lazy store, not from eager app/auth
// layout or every game screen. HMR disposes the owner; for environments that
// replace modules without a dispose callback the registry above replaces it.
if (Platform.OS === 'web' && typeof window !== 'undefined') {
  const dispose = subscribeGameProgressStorage(window, useGameProgressStore)
  const hotModule = typeof module === 'undefined' ? undefined
    : module as unknown as { hot?: { dispose?: (cleanup: () => void) => void } }
  hotModule?.hot?.dispose?.(dispose)
}

export const selectGameRecord = (owner: string | null, key: string) => (state: GameProgressState): GameProgressRecord | undefined =>
  owner ? state.byOwner[owner]?.activities[key] : undefined

export const selectRouteTaskStatus = (owner: string | null, travelId: number, taskId: string) =>
  (state: GameProgressState): RouteTaskStatus | undefined =>
    owner ? state.byOwner[owner]?.routeTasks[routeTaskProgressKey(travelId, taskId)] : undefined
