import React, { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Text, View } from 'react-native'
import { useRouter } from 'expo-router'
import Button from '@/components/ui/Button'
import type { RoutePoint, TransportMode } from '@/types/route'
import { useThemedColors } from '@/hooks/useTheme'
import { useRouteStore } from '@/stores/routeStore'
import { normalizeMapBikeType } from '@/utils/bikeRoutingProfile'
import { buildMapTripPlanDraft } from '@/utils/mapTripPlanDraft'
import { buildTripPlanDraftHref, TRIP_PLAN_MAP_DRAFT_SOURCE } from '@/utils/tripPlanDraft'
import { mapDraftStorage } from '@/utils/mapTripPlanDraftStorage'
import { captureCatalogMatchScope, getCatalogMatchScopeKey, getNoCatalogMatchScope, subscribeCatalogMatchScope } from '@/utils/catalogMatchScope'
import { translate as i18nT } from '@/i18n'

type TransferFrame = {
  points: RoutePoint[]
  transport: TransportMode
  owner: string | null
  assertCurrent: () => void
}

export default function MapRoutePlanTransfer({ points, transport }: { points: RoutePoint[]; transport: TransportMode }) {
  const router = useRouter()
  const colors = useThemedColors()
  const bikeType = useRouteStore(state => normalizeMapBikeType(state.bikeType))
  const sessionKey = useSyncExternalStore(subscribeCatalogMatchScope, getCatalogMatchScopeKey, getNoCatalogMatchScope)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const pending = useRef(false)
  const mounted = useRef(false)
  const active = useRef<TransferFrame | null>(null)
  const [committed, setCommitted] = useState<TransferFrame | null>(null)
  useLayoutEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useLayoutEffect(() => {
    let frame: TransferFrame | null = null
    if (sessionKey !== null) {
      try {
        const scope = captureCatalogMatchScope(sessionKey)
        frame = { points, transport, owner: scope.owner, assertCurrent: scope.assertCurrent }
      } catch { /* No verified identity for this render. */ }
    }
    // A new commit (including StrictMode setup) receives a distinct frame.
    // A retained callback cannot acquire another account's credentials.
    active.current = frame
    setCommitted(frame)
    setFailed(false)
    return () => { if (active.current === frame) active.current = null }
  }, [sessionKey, points, transport])
  const frame = committed && committed.points === points && committed.transport === transport ? committed : null
  const transfer = async () => {
    if (!frame || pending.current || active.current !== frame) return
    const current = () => {
      if (!mounted.current || active.current !== frame) return false
      try { frame.assertCurrent(); return true } catch { return false }
    }
    if (!current()) return
    const input = buildMapTripPlanDraft(frame.points, frame.transport)
    setFailed(false)
    if (!input) { setFailed(true); return }
    pending.current = true
    setBusy(true)
    try {
      const id = await mapDraftStorage.save(input, { owner: frame.owner, current })
      if (!current()) return
      if (!id) { setFailed(true); return }
      router.push(buildTripPlanDraftHref(id, TRIP_PLAN_MAP_DRAFT_SOURCE) as never)
    } catch { if (current()) setFailed(true) }
    finally { pending.current = false; if (mounted.current) setBusy(false) }
  }
  return <View style={{ gap: 4 }}>
    <Button label={i18nT('map:mapPlanDraft.transfer')} size="sm" variant="secondary" disabled={!frame || busy}
      testID="map-transfer-route-to-plan" onPress={() => void transfer()} loading={busy}/>
    {transport === 'bike' && bikeType !== 'regular' && <Text style={{ color: colors.textMuted }}>{i18nT('map:bikeProfile.transferHint')}</Text>}
    {failed && <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{i18nT('map:mapPlanDraft.failed')}</Text>}
  </View>
}
