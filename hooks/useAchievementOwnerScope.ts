import { useMemo, useSyncExternalStore } from 'react'
import { useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query'
import { useQueryOwner } from '@/hooks/useQueryOwner'
import { getCatalogMatchScopeKey, getNoCatalogMatchScope, subscribeCatalogMatchScope } from '@/utils/catalogMatchScope'
import { captureSettingsOwnerScope } from '@/utils/settingsOwnerScope'
import { authTransitionAbort } from '@/utils/authTransition'
import { isExpectedOwnerMismatch } from '@/api/expectedOwnerRequest'
import { parseHttpStatus } from '@/utils/transportErrors'
import { isOfflineLikeError } from '@/api/clientErrors'
import type { AchievementOwnerTransport } from '@/api/achievementOwnerTransport'

type Snapshot = Readonly<{ epoch: number; denied: boolean; error: unknown }>
const initial: Snapshot = { epoch: 0, denied: false, error: null }
const definitive = (error: unknown) => [401, 403].includes(parseHttpStatus(error) ?? -1) || isExpectedOwnerMismatch(error)
export const canRetainAchievementData = (error: unknown) => {
  const status = parseHttpStatus(error)
  return status !== null ? [502, 503, 504].includes(status) :
    Boolean((error as { data?: { offline?: boolean } } | null)?.data?.offline) || isOfflineLikeError(error)
}

function createGate(sessionKey: string | null) {
  let snapshot = initial
  const listeners = new Set<() => void>()
  const publish = (next: Snapshot) => { snapshot = next; listeners.forEach(listener => listener()) }
  return {
    sessionKey,
    read: () => snapshot,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    deny: (error: unknown) => publish({ epoch: snapshot.epoch + 1, denied: true, error }),
    confirm: () => { if (snapshot.denied) publish({ epoch: snapshot.epoch, denied: false, error: null }) },
  }
}
const inactive = createGate(null)
const activeGates = new WeakMap<QueryClient, ReturnType<typeof createGate>>()
function currentGate(client: QueryClient, key: string | null) {
  if (key === null || key !== getCatalogMatchScopeKey()) return inactive
  const existing = activeGates.get(client)
  if (existing?.sessionKey === key) return existing
  // One live gate per client. Old operations may hold their former gate but
  // cannot use it, and no global history of credential generations accumulates.
  const gate = createGate(key)
  activeGates.set(client, gate)
  return gate
}

/** Suffix the existing owner-prefix query keys, preserving broad invalidation. */
export const scopeAchievementQueryKey = <T extends QueryKey>(base: T, sessionKey: string | null, epoch: number) =>
  [...base, sessionKey, epoch] as const

export function useAchievementOwnerScope() {
  const client = useQueryClient()
  const owner = useQueryOwner()
  const sessionKey = useSyncExternalStore(subscribeCatalogMatchScope, getCatalogMatchScopeKey, getNoCatalogMatchScope)
  const gate = useMemo(() => currentGate(client, sessionKey), [client, sessionKey])
  const snapshot = useSyncExternalStore(gate.subscribe, gate.read, () => initial)
  return useMemo(() => {
    const valid = Boolean(owner && sessionKey && gate !== inactive && gate.sessionKey === sessionKey)
    const current = () => valid && activeGates.get(client) === gate && getCatalogMatchScopeKey() === sessionKey && gate.read().epoch === snapshot.epoch
    const usable = () => current() && !gate.read().denied
    const key = <T extends QueryKey>(base: T) => scopeAchievementQueryKey(base, sessionKey, snapshot.epoch)
    const run = async <T>(load: (transport: AchievementOwnerTransport) => Promise<T>, { signal, primary = false }: { signal?: AbortSignal; primary?: boolean } = {}) => {
      const startedDenied = gate.read().denied
      let confirmed = false
      const operation = captureSettingsOwnerScope(owner, () => current() && !signal?.aborted && (primary || !gate.read().denied))
      if (!operation || !owner) throw authTransitionAbort()
      const transport: AchievementOwnerTransport = {
        owner,
        beforeFetch: operation.beforeFetch,
        signal,
        ...(primary ? { confirmPrimary: () => { operation.beforeFetch(); confirmed = true; gate.confirm() } } : {}),
      }
      try {
        const data = await load(transport)
        operation.beforeFetch()
        // A forced/mock fallback cannot clear an existing denial.
        if (gate.read().denied || startedDenied && !confirmed) throw authTransitionAbort()
        return data
      } catch (error) {
        if (operation.isCurrent() && definitive(error)) gate.deny(error)
        throw error
      }
    }
    return { owner, sessionKey, epoch: snapshot.epoch, valid, denied: snapshot.denied, denial: snapshot.error, current, usable, key, run, scopeId: JSON.stringify([sessionKey, snapshot.epoch]) }
  }, [client, owner, sessionKey, gate, snapshot])
}

export type AchievementOwnerScope = ReturnType<typeof useAchievementOwnerScope>

/** Keep the locale-specific private data key stable for scoped cache effects. */
export function useAchievementOwnerQueryKey<T extends QueryKey>(
  authority: AchievementOwnerScope,
  factory: (owner: string | null, locale: string) => T,
  locale: string,
) {
  return useMemo(() => authority.key(factory(authority.owner, locale)), [authority, factory, locale])
}
export function scopedAchievementData<T>(scope: AchievementOwnerScope, query: { data?: T; isError: boolean; error: unknown }): T | undefined {
  return scope.usable() && (!query.isError || canRetainAchievementData(query.error)) ? query.data : undefined
}

/** Synchronous callback fence: a committed render may precede a later query failure. */
export function canUseAchievementQuery(scope: AchievementOwnerScope, client: QueryClient, key: QueryKey) {
  const state = client.getQueryState(key)
  return scope.usable() && state?.data != null && (state.status !== 'error' || canRetainAchievementData(state.error))
}
