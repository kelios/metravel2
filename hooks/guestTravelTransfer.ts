import { QueryObserver } from '@tanstack/react-query'
import { fetchAuthSessionIdentityApi } from '@/api/authIdentity'
import { markTravelAsFavorite } from '@/api/travelsFavorites'
import { getActiveQueryClient } from '@/api/activeQueryClient'
import { queryKeys } from '@/api/queryKeys'
import { getAuthTransitionRevision, isAuthTransitionBlocked } from '@/utils/authTransition'
import { captureSettingsOwnerScope, type SettingsOwnerScope } from '@/utils/settingsOwnerScope'
import { takeGuestSignInHint, useAuthStore } from '@/stores/authStore'
import type { FavoriteItem } from '@/utils/normalizeServerTravelItem'

import { editTravelList, hasGuestTravelRevision, readGuestTravels, reserveGuestTravels, takeGuestTravelGrant, watchTravelList } from '@/utils/guestTravelFavorites'

const guestKey = queryKeys.favorites(null)

export function observeGuestTravels(onError: () => void) {
  const client = getActiveQueryClient()
  if (!client) return () => undefined
  const observer = new QueryObserver(client, { queryKey: guestKey, enabled: false })
  const unpin = observer.subscribe(() => undefined)
  const restore = () => {
    try { client.setQueryData(guestKey, readGuestTravels()) }
    catch {
      client.setQueryData(guestKey, [])
      onError()
    }
  }
  const unwatch = watchTravelList(restore)
  restore()
  return () => { unwatch(); unpin() }
}

export function captureGuestTravelAction() {
  const revision = getAuthTransitionRevision()
  return () => revision === getAuthTransitionRevision() && !isAuthTransitionBlocked() && !useAuthStore.getState().isAuthenticated
}

export async function editGuestTravels(id: FavoriteItem['id'], add?: FavoriteItem) {
  const current = captureGuestTravelAction()
  const items = await editTravelList(id, add, current)
  if (current()) getActiveQueryClient()?.setQueryData(guestKey, items)
}

type Batch = {
  scope: SettingsOwnerScope
  items: FavoriteItem[]
  running: boolean
}
let batch: Batch | undefined

type TransferNotice = {
  kind: 'confirm' | 'retry'
  accept: () => void
}
type ActiveNotice = TransferNotice & {
  scope: SettingsOwnerScope
  stop: () => void
}
let notice: ActiveNotice | undefined
const listeners = new Set<() => void>()

export function subscribeGuestTransfer(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function guestTransferNotice(owner: string): TransferNotice | undefined {
  return notice?.scope.owner === owner && notice.scope.isCurrent() ? notice : undefined
}

function clearNotice(active: ActiveNotice) {
  if (notice !== active) return
  notice = undefined
  active.stop()
  for (const listener of listeners) listener()
}

// Both surfaces use this exact callback. A stale click cannot consume a
// replacement offer or replay the previous attempt after a partial failure.
function offerTransfer(
  scope: SettingsOwnerScope,
  revision: string | undefined,
  start: () => void,
  present?: (accept: () => void, signal: AbortSignal) => void,
) {
  if (notice) clearNotice(notice)
  const controller = new AbortController()
  const valid = () => scope.isCurrent() && (revision === undefined || hasGuestTravelRevision(revision))
  const invalidate = () => {
    if (valid()) return
    if (batch?.scope === scope) batch = undefined
    clearNotice(active)
  }
  const stopOwner = useAuthStore.subscribe(invalidate)
  const stopList = revision ? watchTravelList(invalidate) : undefined
  const active: ActiveNotice = {
    scope, kind: revision ? 'confirm' : 'retry',
    accept: () => {
      if (notice !== active) return
      clearNotice(active)
      if (valid()) start()
    },
    stop: () => {
      stopOwner()
      stopList?.()
      controller.abort()
    },
  }
  notice = active
  invalidate()
  if (notice !== active) return
  for (const listener of listeners) listener()
  present?.(active.accept, controller.signal)
}

export function transferringGuestTravel(owner: string | null, id?: FavoriteItem['id']) {
  return Boolean(batch?.running && batch.scope.owner === owner && batch.scope.isCurrent() &&
    (id === undefined || batch.items.some(item => String(item.id) === String(id))))
}

// A later explicit edit supersedes an offered retry for that item.
export function forgetGuestRetry(owner: string, id?: FavoriteItem['id']) {
  if (batch?.scope.owner === owner && !batch.running) {
    batch.items = batch.items.filter(item => id !== undefined && String(item.id) !== String(id))
    if (!batch.items.length) {
      if (notice?.scope === batch.scope) clearNotice(notice)
      batch = undefined
    }
  }
}

type ReportFailure = (retry?: () => void, signal?: AbortSignal) => void

async function send(claim: Batch, report: ReportFailure) {
  const { scope } = claim
  if (claim !== batch || !scope.isCurrent() || claim.running || !claim.items.length) return
  claim.running = true
  const key = queryKeys.favorites(scope.owner)
  try {
    if (await fetchAuthSessionIdentityApi() !== scope.owner) throw new Error('Favorite owner mismatch')
    for (const item of [...claim.items]) {
      scope.beforeFetch()
      try {
        await markTravelAsFavorite(item.id, scope.beforeFetch, scope.owner)
      } catch {
        // A timeout may already have committed. Never replay it automatically.
        continue
      }
      scope.beforeFetch()
      claim.items = claim.items.filter(other => other !== item)
      const client = getActiveQueryClient()
      if (!client) continue
      // Retire any pre-ACK list GET before publishing this confirmed item.
      void client.cancelQueries({ queryKey: key, exact: true })
      client.setQueryData<FavoriteItem[]>(key, (items = []) => items.some(existing =>
        existing.type === 'travel' && String(existing.id) === String(item.id)) ? items : [...items, item])
    }
    if (scope.isCurrent()) void getActiveQueryClient()?.invalidateQueries({ queryKey: key, exact: true })
  } catch { /* Failed proof or retired owner. Only a current session can retry. */ }
  finally {
    claim.running = false
    if (batch === claim && scope.isCurrent() && claim.items.length) {
      offerTransfer(scope, undefined, () => void send(claim, report), report)
    } else if (batch === claim) batch = undefined
  }
}

// The session and exact revision must be reserved before waiting for a lock.
// A late cleanup may retire that revision, never transfer it to a new owner.
export async function transferGuestTravels(
  owner: string,
  report: ReportFailure,
  confirm?: (accept: () => void, signal: AbortSignal) => void,
) {
  if (typeof window === 'undefined') return
  const scope = captureSettingsOwnerScope(owner)
  if (!scope || batch?.scope.isCurrent() || guestTransferNotice(owner)) return
  if (notice) clearNotice(notice)
  const grant = takeGuestTravelGrant(takeGuestSignInHint(owner))
  if (!grant) return
  if (grant.confirm) {
    // A cold callback may also be a copied tab. Only a fresh gesture in this
    // exact session can start the transfer, and only for the same revision.
    offerTransfer(scope, grant.revision, () => void claimAndSend(scope, grant.revision, report), confirm)
    return
  }
  await claimAndSend(scope, grant.revision, report)
}

async function claimAndSend(scope: SettingsOwnerScope, revision: string, report: ReportFailure) {
  try {
    const reservation = reserveGuestTravels(revision)
    if (!reservation) return
    const claim: Batch = { scope, items: reservation.items, running: true }
    batch = claim
    getActiveQueryClient()?.setQueryData(guestKey, [])
    await reservation.retire()
    claim.running = false
    await send(claim, report)
  } catch {
    if (batch?.scope === scope) batch = undefined
    if (scope.isCurrent()) report()
  }
}
