import type { QueryClient } from '@tanstack/react-query'
import { queryKeys } from '@/api/queryKeys'
import { toAuthorId } from '@/api/blockSensitiveShapes'

export type BlockListener = (authorId: number, blocked: boolean) => void
export type BlockOwnerResolver = { getOwner: () => string | null; getRevision?: () => unknown }

/** One cache/session lifecycle; no mutable block set or cache subscription is shared across instances. */
export function createAuthorBlockController() {
  let client: QueryClient | undefined
  let resolver: BlockOwnerResolver | undefined
  let owner: string | null | undefined
  let revision: unknown
  let disposed = false
  let subscribedGuard: (() => void) | undefined
  let serverCache: { data: unknown; ids: Set<number> } | undefined
  const pending = new Set<number>()
  const listeners = new Set<BlockListener>()

  const syncOwner = () => {
    const next = resolver?.getOwner()
    const nextRevision = resolver?.getRevision?.()
    if (owner !== next || revision !== nextRevision) {
      owner = next
      revision = nextRevision
      pending.clear()
      serverCache = undefined
    }
    return { owner, revision }
  }
  const emit = (authorId: number, blocked: boolean) => {
    if (!disposed) listeners.forEach(fn => fn(authorId, blocked))
  }
  const getBlockedIds = (): ReadonlySet<number> => {
    const identity = syncOwner()
    if (disposed || identity.owner === null) return new Set()
    const data = client && identity.owner != null ? client.getQueryData(queryKeys.myBlockedUsers(identity.owner)) : undefined
    // An evicted/loading list is not proof of unblocking within this owner.
    if (!serverCache || (data !== undefined && serverCache.data !== data)) {
      const ids = new Set<number>()
      if (Array.isArray(data)) data.forEach(item => {
        const id = toAuthorId((item as { user?: unknown } | null)?.user)
        if (id !== null) ids.add(id)
      })
      serverCache = { data, ids }
    }
    return pending.size ? new Set([...serverCache.ids, ...pending]) : serverCache.ids
  }

  const currentIdentity = () => {
    const identity = syncOwner()
    return () => {
      const current = syncOwner()
      return !disposed && current.owner === identity.owner && current.revision === identity.revision
    }
  }

  return {
    get client() { return client },
    get hasGuard() { return Boolean(subscribedGuard) },
    bind(qc: QueryClient, options?: BlockOwnerResolver) {
      if (disposed || (client && client !== qc)) return
      client = qc
      if (options) resolver = options
      syncOwner()
      serverCache = undefined
    },
    setGuard(unsubscribe: () => void) {
      subscribedGuard?.()
      subscribedGuard = unsubscribe
    },
    getBlockedIds,
    currentIdentity,
    addPending(authorId: number) {
      const identity = syncOwner()
      if (!disposed && identity.owner !== null) pending.add(authorId)
    },
    release(authorId: number, notify: boolean) {
      syncOwner()
      if (disposed) return
      pending.delete(authorId)
      if (notify) emit(authorId, false)
    },
    emit,
    subscribe(fn: BlockListener) {
      if (!disposed) listeners.add(fn)
      return () => { listeners.delete(fn) }
    },
    capture(ownerId: string | null) {
      const unchanged = currentIdentity()
      const isCurrent = () => ownerId !== null && owner === ownerId && unchanged()
      return { owner: ownerId, isCurrent, beforeFetch: () => {
        if (!isCurrent()) throw Object.assign(new Error('Block owner changed'), { name: 'AbortError' })
      } }
    },
    dispose() {
      if (disposed) return
      disposed = true
      subscribedGuard?.()
      subscribedGuard = undefined
      pending.clear()
      serverCache = undefined
      listeners.clear()
      client = undefined
      resolver = undefined
    },
  }
}
export type AuthorBlockController = ReturnType<typeof createAuthorBlockController>
