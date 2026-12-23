import { useLayoutEffect, useState, useSyncExternalStore } from 'react'
import { getCatalogMatchScopeKey, getNoCatalogMatchScope, subscribeCatalogMatchScope } from '@/utils/catalogMatchScope'
import { captureSettingsOwnerScope, type SettingsOwnerScope } from '@/utils/settingsOwnerScope'

type Lease = { key: string; getScope: () => SettingsOwnerScope | null }
const inactive: Lease = { key: '', getScope: () => null }

/** Construct only at commit. Once retired, even an identical replacement can
 * never reactivate this captured transport scope. */
export function createCommittedOwnerActivation(owner: string | null, key: string, sessionKey: string | null) {
  let live = true
  const scope = sessionKey === null ? null : captureSettingsOwnerScope(owner,
    () => live && getCatalogMatchScopeKey() === sessionKey)
  const lease: Lease = { key, getScope: () => live && scope?.isCurrent() ? scope : null }
  return { lease, retire: () => { live = false } }
}

/** Retained callbacks capture one immutable committed activation. Even an
 * identical StrictMode cleanup/setup issues a new lease; old scopes never revive. */
export function useCommittedSettingsOwnerScope(owner: string | null, viewKey: string): Lease {
  const sessionKey = useSyncExternalStore(subscribeCatalogMatchScope, getCatalogMatchScopeKey, getNoCatalogMatchScope)
  const key = JSON.stringify([owner, viewKey, sessionKey])
  const [committed, setCommitted] = useState<Lease>(inactive)
  useLayoutEffect(() => {
    const activation = createCommittedOwnerActivation(owner, key, sessionKey)
    setCommitted(activation.lease)
    return activation.retire
  }, [owner, sessionKey, key])
  return committed.key === key ? committed : inactive
}
