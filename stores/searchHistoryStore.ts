import { create } from 'zustand'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { devError } from '@/utils/logger'

const SEARCH_HISTORY_KEY = 'metravel_search_history'
const MAX_HISTORY_ITEMS = 5

const normalizeQuery = (value: string): string => value.trim()

const dedupe = (items: string[]): string[] => {
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of items) {
    const key = item.toLocaleLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(item)
  }
  return result
}

interface SearchHistoryState {
  history: string[]
  _loaded: boolean
  _hydration: 'idle' | 'loading' | 'ready' | 'error'
  load: () => Promise<void>
  addQuery: (query: string) => Promise<void>
  removeQuery: (query: string) => Promise<void>
  clearHistory: () => Promise<void>
}

type Mutation = { kind:'add' | 'remove'; query:string }

const applyMutation = (history: string[], mutation: Mutation): string[] =>
  mutation.kind === 'add'
    ? dedupe([mutation.query, ...history]).slice(0, MAX_HISTORY_ITEMS)
    : history.filter(item => item.toLocaleLowerCase() !== mutation.query.toLocaleLowerCase())

const decodeHistory = (raw: string | null): string[] => {
  if (!raw) return []
  let parsed: unknown
  try { parsed = JSON.parse(raw) } catch { return [] }
  return dedupe((Array.isArray(parsed) ? parsed : [])
    .filter((item): item is string => typeof item === 'string').map(normalizeQuery).filter(Boolean))
    .slice(0, MAX_HISTORY_ITEMS)
}

/** The guest-local storage key and format are unchanged. Each store has one
 * coordinator; optimistic commands before load are replayed over disk, and no
 * failed read can overwrite unknown data. Explicit clear owns the entire key. */
export function createSearchHistoryStore() {
  return create<SearchHistoryState>((set, get) => {
    let pending: Mutation[] = []
    let hydrationGeneration = 0
    let hydration: Promise<void> | undefined
    let revision = 0
    let persistedRevision = 0
    let writeTail = Promise.resolve()

    const persistLatest = () => {
      const currentRevision = revision
      const snapshot = [...get().history]
      writeTail = writeTail.then(async () => {
        if (currentRevision !== revision || persistedRevision === currentRevision) return
        try {
          await AsyncStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(snapshot))
          persistedRevision = currentRevision
        } catch {
          // No query values in diagnostics. Next explicit load/mutation retries
          // only the latest snapshot; a failed old write cannot roll state back.
          devError('Ошибка сохранения истории поиска')
        }
      })
      return writeTail
    }

    const load = (): Promise<void> => {
      if (get()._loaded) return persistedRevision !== revision ? persistLatest() : Promise.resolve()
      if (hydration) return hydration
      const generation = hydrationGeneration
      set({ _hydration:'loading' })
      hydration = Promise.resolve().then(async () => {
        try {
          const raw = await AsyncStorage.getItem(SEARCH_HISTORY_KEY)
          if (generation !== hydrationGeneration) return
          const hadCommands = pending.length > 0
          const current = pending.reduce(applyMutation, decodeHistory(raw))
          pending = []
          set({ history:current, _loaded:true, _hydration:'ready' })
          if (hadCommands) await persistLatest()
        } catch {
          if (generation === hydrationGeneration) {
            set({ _hydration:'error', _loaded:false })
            devError('Ошибка загрузки истории поиска')
          }
        }
      }).finally(() => {
        if (generation === hydrationGeneration) hydration = undefined
      })
      return hydration
    }

    const mutate = (mutation: Mutation): Promise<void> => {
      revision += 1
      const loaded = get()._loaded
      if (!loaded) pending.push(mutation)
      set(state => ({ history:applyMutation(state.history, mutation) }))
      return loaded ? persistLatest() : load()
    }

    return {
      history:[],
      _loaded:false,
      _hydration:'idle',
      load,
      addQuery(query) {
        const normalized = normalizeQuery(query)
        return normalized ? mutate({kind:'add',query:normalized}) : Promise.resolve()
      },
      removeQuery(query) {
        return mutate({kind:'remove',query:normalizeQuery(query)})
      },
      clearHistory() {
        // Clear is authoritative even when disk hydration is stuck or rejected.
        // Ignore its delayed reply; serialize clear after any dispatched write.
        hydrationGeneration += 1
        hydration = undefined
        pending = []
        revision += 1
        set({ history:[], _loaded:true, _hydration:'ready' })
        return persistLatest()
      },
    }
  })
}

export const useSearchHistoryStore = createSearchHistoryStore()
