import { useCallback, useEffect, useRef, useState } from 'react'
import { useCommittedSettingsOwnerScope } from '@/hooks/useCommittedSettingsOwnerScope'
import { useAuthStore } from '@/stores/authStore'
import { getPushPreferences, setPushPreference, type PushCategory, type PushPreferences } from '@/api/pushPreferences'
import type { SettingsOwnerScope } from '@/utils/settingsOwnerScope'

type Phase = { kind: 'loading' } | { kind: 'ready' | 'saving'; values: PushPreferences } | { kind: 'error'; operation: 'read' | 'write' }
type Lease = ReturnType<typeof useCommittedSettingsOwnerScope>
type Slot = { lease: Lease; scope: SettingsOwnerScope; abort: AbortController; phase: Phase }
type Snapshot = { slot: Slot; phase: Phase }
const pending: Phase = { kind: 'loading' }

/** No shared cache/default values: a mounted screen may retain only the last
 * confirmed preferences of its immutable, verified session activation. */
export function usePushPreferences() {
  const owner = useAuthStore(state => state.isAuthenticated ? state.userId : null)
  const lease = useCommittedSettingsOwnerScope(owner, 'push-preferences')
  const active = useRef<Slot | null>(null)
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)

  const isCurrent = useCallback((slot: Slot) => active.current === slot && !slot.abort.signal.aborted && slot.scope.isCurrent(), [])
  const publish = useCallback((slot: Slot, phase: Phase) => {
    if (!isCurrent(slot)) return
    slot.phase = phase
    setSnapshot({ slot, phase })
  }, [isCurrent])
  const load = useCallback(async (slot: Slot) => {
    if (!isCurrent(slot)) return
    publish(slot, { kind: 'loading' })
    try {
      const values = await getPushPreferences(slot.scope, slot.abort.signal)
      publish(slot, { kind: 'ready', values })
    } catch {
      publish(slot, { kind: 'error', operation: 'read' })
    }
  }, [isCurrent, publish])

  useEffect(() => {
    const scope = lease.getScope()
    if (!scope) return
    const slot: Slot = { lease, scope, abort: new AbortController(), phase: pending }
    active.current = slot
    void load(slot)
    return () => {
      if (active.current === slot) active.current = null
      slot.abort.abort()
    }
    // Each committed lease is immutable; its lifetime owns exactly this slot.
  }, [lease, load])

  const visible = snapshot?.slot.lease === lease && isCurrent(snapshot.slot) ? snapshot : null
  const phase = visible?.phase ?? pending
  const captured = () => visible && isCurrent(visible.slot) && visible.slot.phase === visible.phase ? visible.slot : null
  return {
    phase,
    retry: () => {
      const slot = captured()
      if (slot?.phase.kind === 'error') void load(slot)
    },
    toggle: (category: PushCategory) => {
      const slot = captured()
      if (!slot || slot.phase.kind !== 'ready') return
      const { values } = slot.phase
      const enabled = !values[category]
      // Publish synchronously to retire all previous tap callbacks; the displayed
      // values stay server-confirmed until the complete PATCH response arrives.
      publish(slot, { kind: 'saving', values })
      void setPushPreference(slot.scope, slot.abort.signal, category, enabled).then(
        next => publish(slot, { kind: 'ready', values: next }),
        () => publish(slot, { kind: 'error', operation: 'write' }),
      )
    },
  }
}
