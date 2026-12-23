import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Platform, Pressable, Text, View } from 'react-native'
import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import type { TripGearItem, TripGearScope } from '@/api/plannedTripsGear'
import { useThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'
import { globalFocusStyles } from '@/styles/globalFocus'
import { readPersonalPacking, writePersonalPacking } from '@/utils/localTripPacking'

const useCommitEffect = Platform.OS === 'web' && typeof window === 'undefined' ? useEffect : useLayoutEffect

/** Mounted only for an authorized non-organizer after a successful shared-list read. */
export default function PersonalTripPacking({ owner, tripId, items, parentScope }: {
  owner: string; tripId: number | string; items: readonly TripGearItem[]; parentScope: TripGearScope
}) {
  const colors = useThemedColors()
  const [open, setOpen] = useState(false)
  const [revision, retry] = useState(0)
  const [snapshot, setSnapshot] = useState<{ ids: string; packed: Set<number> } | null>(null)
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const writing = useRef(false)
  const needsRead = useRef(false)
  const mounted = useRef(false)
  const readRevision = useRef(0)
  // Re-reading after a shared list change cannot restore a mark from an old
  // request; no storage or gear API is accessed for an unauthorized viewer.
  const ids = useMemo(() => items.map(item => item.id), [items])
  const identity = ids.join(',')
  const active = useRef<symbol | null>(null)
  const [committed, setCommitted] = useState<symbol | null>(null)
  useCommitEffect(() => {
    const token = Symbol('packing-activation')
    const revisionRef = readRevision
    mounted.current = true
    active.current = token
    setCommitted(token)
    return () => { mounted.current = false; active.current = null; revisionRef.current++ }
  }, [identity, owner, tripId, open, parentScope.cacheKey])
  // Retained callbacks cannot capture new credentials. Use the actual committed
  // parent authorization, plus the exact open/close activation of this list.
  const scope = useMemo(() => {
    if (!committed || parentScope.owner !== owner) return null
    const isCurrent = () => mounted.current && active.current === committed && parentScope.isCurrent()
    return { ...parentScope, isCurrent, beforeFetch: () => {
      if (!isCurrent()) throw Object.assign(new Error('Packing authorization changed'), { name: 'AbortError' })
      parentScope.beforeFetch()
    } }
  }, [committed, owner, parentScope])
  useEffect(() => {
    if (!open) return
    if (!scope?.isCurrent()) return
    // Shared gear refetch can replace the items array even with the same IDs.
    // Never start a durable read while the local write is in flight.
    if (writing.current) { needsRead.current = true; return }
    // Invalidate the latest read revision, including reads started after setup.
    const revisionRef = readRevision
    const token = ++revisionRef.current
    setError(false)
    readPersonalPacking(scope, tripId, ids).then(packed => {
      if (token === revisionRef.current && scope.isCurrent()) setSnapshot({ ids: identity, packed })
    }).catch(() => { if (token === revisionRef.current && scope.isCurrent()) setError(true) })
    return () => { revisionRef.current++ }
  }, [open, tripId, identity, ids, revision, scope])
  const packed = snapshot?.ids === identity && !error ? snapshot.packed : null
  const toggle = async (itemId: number) => {
    if (!open || !packed || !ids.includes(itemId) || writing.current) return
    if (!scope?.isCurrent()) return
    writing.current = true
    setBusy(true)
    readRevision.current++
    needsRead.current = true
    const next = new Set(packed)
    const include = !next.has(itemId)
    if (include) next.add(itemId)
    else next.delete(itemId)
    let failed = false
    try {
      await writePersonalPacking(scope, tripId, itemId, include)
      // Any hydration launched before this accepted write is obsolete.
      readRevision.current++
      if (scope.isCurrent()) setSnapshot({ ids: identity, packed: next })
    } catch {
      failed = true
      if (scope.isCurrent()) setError(true)
    } finally {
      writing.current = false
      if (mounted.current) {
        setBusy(false)
        // Re-read the actual durable state after completion (including any
        // deferred shared refetch). A failed current write stays retryable.
        if (needsRead.current && (!failed || !scope.isCurrent())) retry(v => v + 1)
      }
      needsRead.current = false
    }
  }
  return <View style={{ gap: 8 }} testID="trip-personal-packing">
    <ButtonGroup>
    <Button label={i18nT(open ? 'tripsStatic:personalPacking.close' : 'tripsStatic:personalPacking.open')}
      variant="outline" disabled={busy} onPress={() => { if (!scope?.isCurrent()) return; active.current = null; setOpen(!open); setSnapshot(null); setError(false) }}
      testID="trip-personal-packing-toggle" />
      {open && error ? <Button label={i18nT('tripsStatic:personalPacking.retry')} variant="outline" onPress={() => { if (scope?.isCurrent()) retry(v => v + 1) }}
          testID="trip-personal-packing-retry" /> : null}
    </ButtonGroup>
    {open ? <>
      <Text style={{ color: colors.textMuted }}>{i18nT('tripsStatic:personalPacking.local')}</Text>
      {error ? <>
        <Text style={{ color: colors.danger }} accessibilityLiveRegion="polite">{i18nT('tripsStatic:personalPacking.error')}</Text>

      </> : !packed ? <Text style={{ color: colors.textMuted }} accessibilityLiveRegion="polite">{i18nT('tripsStatic:personalPacking.loading')}</Text>
        : items.map(item => {
          const checked = packed.has(item.id)
          return <Pressable key={item.id} accessibilityRole="checkbox" accessibilityState={{ checked, disabled: busy }}
            accessibilityLabel={`${i18nT('tripsStatic:personalPacking.item')}: ${item.title}`}
            disabled={busy} onPress={() => void toggle(item.id)}
            style={[globalFocusStyles.focusable, { minHeight: 48, padding: 8, justifyContent: 'center',
              borderWidth: 1, borderRadius: 8, borderColor: checked ? colors.successDark : colors.border }]}
            testID={`trip-personal-packing-item-${item.id}`}>
            <Text style={{ color: colors.text, fontWeight: checked ? '600' : '400' }}>{item.title}</Text>
            <Text style={{ color: colors.textMuted }}>{i18nT(checked ? 'tripsStatic:personalPacking.packed' : 'tripsStatic:personalPacking.notPacked')}</Text>
          </Pressable>
        })}
    </> : null}
  </View>
}
