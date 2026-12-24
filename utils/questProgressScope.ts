import { queryKeys } from '@/api/queryKeys'
import { getAuthSessionGeneration, useAuthStore } from '@/stores/authStore'
import { getSessionWriteMark, subscribeSessionWriteMark } from '@/utils/authTokenStore'
import { authTransitionAbort, getAuthTransitionRevision, isAuthTransitionBlocked, subscribeAuthTransition } from '@/utils/authTransition'

/** An immutable, verified session, not a mutable owner ref. The local queue may
 * outlive it, but a delayed transport command never may. */
let rejectedKey: string | null = null
const rejectedListeners = new Set<() => void>()
export const getQuestProgressScopeKey = (): string | null => {
    const state = useAuthStore.getState()
    if (!state.authReady || !state.isAuthenticated || !state.userId || isAuthTransitionBlocked()) return null
    const key = JSON.stringify([state.userId, getAuthSessionGeneration(), getSessionWriteMark(), getAuthTransitionRevision()])
    return key === rejectedKey ? null : key
}
export const getNoQuestProgressScope = (): null => null
export function subscribeQuestProgressScope(listener: () => void): () => void {
    const subscriptions = [useAuthStore.subscribe(listener), subscribeSessionWriteMark(listener), subscribeAuthTransition(listener)]
    rejectedListeners.add(listener)
    return () => { rejectedListeners.delete(listener); subscriptions.forEach(unsubscribe => unsubscribe()) }
}
export type QuestProgressScope = {
    readonly owner: string
    readonly key: string
    isCurrent: () => boolean
    assertCurrent: () => void
}

export function captureQuestProgressScope(owner: string | null | undefined, expectedKey?: string | null): QuestProgressScope {
    const key = getQuestProgressScopeKey()
    if (!owner || !key || (expectedKey !== undefined && expectedKey !== key) || useAuthStore.getState().userId !== owner) throw authTransitionAbort()
    const isCurrent = () => getQuestProgressScopeKey() === key
    return { owner, key, isCurrent, assertCurrent: () => { if (!isCurrent()) throw authTransitionAbort() } }
}

export function captureCurrentQuestProgressScope(): QuestProgressScope {
    return captureQuestProgressScope(useAuthStore.getState().userId)
}

export function tryCaptureQuestProgressScope(owner: string | null | undefined, expectedKey?: string | null): QuestProgressScope | null {
    try { return captureQuestProgressScope(owner, expectedKey) } catch { return null }
}

/** Server proved that the credential does not belong to this captured owner.
 * Freeze this exact lifetime; no retry or guest fallback until verified auth
 * publishes a new generation/credential mark. Do not disturb other features. */
export function rejectQuestProgressScope(scope: QuestProgressScope): void {
    if (!scope.isCurrent()) return
    rejectedKey = scope.key
    rejectedListeners.forEach(listener => { try { listener() } catch { /* observer */ } })
}

/** Canonical owner prefix remains the invalidation key; the private result
 * itself belongs to one exact verified credential lifetime. */
export const questProgressSessionQueryKey = (owner: string | null, scopeKey: string | null) =>
    [...queryKeys.questProgressAll(owner), scopeKey] as const
