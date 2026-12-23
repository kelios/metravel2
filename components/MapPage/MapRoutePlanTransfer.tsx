import React, { useEffect, useRef, useState } from 'react'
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
import { getAuthSessionGeneration, useAuthStore } from '@/stores/authStore'
import { getSessionWriteMark } from '@/utils/authTokenStore'
import { getAuthTransitionRevision, isAuthTransitionBlocked } from '@/utils/authTransition'
import { translate as i18nT } from '@/i18n'

export default function MapRoutePlanTransfer({ points, transport }: { points: RoutePoint[]; transport: TransportMode }) {
  const router = useRouter()
  const colors = useThemedColors()
  const bikeType = useRouteStore(state => normalizeMapBikeType(state.bikeType))
  const authReady = useAuthStore(state => state.authReady)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const pending = useRef(false)
  const mounted = useRef(false)
  const latest = useRef({ points, transport })
  latest.current = { points, transport }
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const transfer = async () => {
    if (pending.current) return
    const auth = useAuthStore.getState()
    if (!auth.authReady || isAuthTransitionBlocked() || (auth.isAuthenticated && !auth.userId)) return
    const owner = auth.isAuthenticated ? auth.userId : null
    const generation = getAuthSessionGeneration()
    const mark = getSessionWriteMark()
    const transition = getAuthTransitionRevision()
    const current = () => {
      const now = useAuthStore.getState()
      return mounted.current && latest.current.points === points && latest.current.transport === transport &&
        now.authReady && (now.isAuthenticated ? now.userId : null) === owner &&
        generation === getAuthSessionGeneration() && mark === getSessionWriteMark() &&
        transition === getAuthTransitionRevision() && !isAuthTransitionBlocked()
    }
    const input = buildMapTripPlanDraft(points, transport)
    setFailed(false)
    if (!input) { setFailed(true); return }
    pending.current = true
    setBusy(true)
    try {
      const id = await mapDraftStorage.save(input, { owner, current })
      if (!current()) return
      if (!id) { setFailed(true); return }
      router.push(buildTripPlanDraftHref(id, TRIP_PLAN_MAP_DRAFT_SOURCE) as never)
    } catch { if (current()) setFailed(true) }
    finally { pending.current = false; if (mounted.current) setBusy(false) }
  }
  return <View style={{ gap: 4 }}>
    <Button label={i18nT('map:mapPlanDraft.transfer')} size="sm" variant="secondary" disabled={!authReady || busy}
      testID="map-transfer-route-to-plan" onPress={() => void transfer()} loading={busy}/>
    {transport === 'bike' && bikeType !== 'regular' && <Text style={{ color: colors.textMuted }}>{i18nT('map:bikeProfile.transferHint')}</Text>}
    {failed && <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{i18nT('map:mapPlanDraft.failed')}</Text>}
  </View>
}
