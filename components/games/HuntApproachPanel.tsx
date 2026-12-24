import { useLayoutEffect, useRef, useState } from 'react'
import { Platform, View } from 'react-native'
import { isVerifiedPublicProofOnline, useVerifiedPublicProofOnline } from '@/hooks/useVerifiedPublicProofOnline'
import { useIsFocused, type Href } from 'expo-router'

import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import LinkPressable from '@/components/ui/LinkPressable'
import { Body } from '@/components/ui/Typography'
import { useTranslation } from '@/i18n/LocaleProvider'
import { formatNumber } from '@/i18n/format'
import { openExternalUrl, openWebWindow } from '@/utils/externalLinks'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import type { GameActivity } from './gameActivity'
import type { HuntDetail } from './huntActivity'
import { approachMapUrl, fetchHuntApproach, huntRouteFallback, type HuntApproachResult } from './huntApproach'

type Props = { activity: GameActivity; detail: HuntDetail }

export default function HuntApproachPanel({ activity, detail }: Props) {
  // The binding is activity-wide: confirmation, withdrawal and failed proof
  // must survive movement between details of this edition and locale.
  const [confirmedFallback, setConfirmedFallback] = useState<string | null | undefined>(undefined)
  return <HuntApproachDetail key={JSON.stringify([detail.id, detail.questStepId, detail.prompt, detail.imageUrl])}
    activity={activity} detail={detail} confirmedFallback={confirmedFallback} confirmFallback={setConfirmedFallback} />
}

function HuntApproachDetail({ activity, detail, confirmedFallback, confirmFallback }: Props & {
  confirmedFallback: string | null | undefined
  confirmFallback: (fallback: string | null) => void
}) {
  const { t } = useTranslation()
  const online = useVerifiedPublicProofOnline()
  const focused = useIsFocused()
  const focusedRef = useRef(focused)
  focusedRef.current = focused
  const [result, setResult] = useState<HuntApproachResult>()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [mapFailed, setMapFailed] = useState(false)
  const active = useRef<AbortController | null>(null)
  const pendingMapTab = useRef<Window | null>(null)
  useLayoutEffect(() => {
    if (!online || !focused) {
      active.current?.abort()
      active.current = null
      setResult(undefined)
      setBusy(false)
      setFailed(false)
    }
    return () => {
      active.current?.abort(); active.current = null
      pendingMapTab.current?.close(); pendingMapTab.current = null
    }
  }, [online, focused])

  async function check(navigate = false) {
    if (activity.origin !== 'api' || !focusedRef.current || !isVerifiedPublicProofOnline() || active.current) return
    const displayed = result?.point
    // Reserve the web tab in the click stack. Opening a new window after a
    // network await can be popup-blocked; never send a destination to it until
    // the same exterior point is independently rechecked.
    const tab = navigate && displayed && Platform.OS === 'web'
      ? openWebWindow('about:blank', { windowFeatures: '' }) : null
    pendingMapTab.current = tab
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setFailed(false)
    setMapFailed(false)
    // An old proof cannot remain visible while a recheck is pending.
    setResult(undefined)
    let liveProofConfirmed = false
    try {
      const current = await fetchHuntApproach(activity, detail, controller.signal)
      if (active.current !== controller || controller.signal.aborted || !focusedRef.current || !isVerifiedPublicProofOnline()) return
      setResult(current)
      confirmFallback(current.fallback)
      liveProofConfirmed = true
      if (navigate && displayed && current.point &&
          displayed.latitude === current.point.latitude && displayed.longitude === current.point.longitude) {
        const url = approachMapUrl(current.point)
        let opened = false
        if (url && Platform.OS === 'web' && tab && !tab.closed) {
          try {
            tab.location.replace(url)
            pendingMapTab.current = null // This verified destination is now owned by the visitor.
            opened = true
          } catch { /* Report the failed navigation below. */ }
        } else if (url && Platform.OS !== 'web') {
          opened = await openExternalUrl(url)
        }
        if (!opened && active.current === controller && !controller.signal.aborted) setMapFailed(true)
      }
      // Changed/withdrawn location requires another explicit choice, never
      // automatically navigate to a newly returned point.
    } catch {
      if (active.current === controller && !controller.signal.aborted) {
        if (liveProofConfirmed) {
          // A navigation failure does not invalidate a newly confirmed DTO.
          setMapFailed(true)
        } else {
          // A rejected current read retires even an earlier valid binding.
          // Persist this activity-wide tombstone through retry, blur, offline
          // and detail changes; only a matching successful read can restore it.
          confirmFallback(null)
          setFailed(true)
        }
      }
    } finally {
      if (tab && pendingMapTab.current === tab) { tab.close(); pendingMapTab.current = null }
      if (active.current === controller) { active.current = null; setBusy(false) }
    }
  }

  const visible = online && focused ? result : undefined
  // undefined means no live binding check has ever completed; null means
  // explicit withdrawal or rejected current proof. Preserve that tombstone
  // independently of pending/offline/blur; never resurrect a retired link.
  const fallback = failed || !focused ? null : confirmedFallback === undefined ? huntRouteFallback(activity) : confirmedFallback
  return <View style={{ gap: DESIGN_TOKENS.spacing.xs }} testID="hunt-approach-panel">
    <ButtonGroup fill={false}>
      <Button label={t('gamesStatic:huntApproachCheck')} disabled={activity.origin !== 'api' || busy || !online || !focused}
        onPress={() => { void check() }} testID="hunt-approach-check" />
    </ButtonGroup>
    {busy && <Body aria-live="polite">{t('gamesStatic:huntApproachLoading')}</Body>}
    {!online && <Body muted>{t('gamesStatic:huntApproachOffline')}</Body>}
    {online && failed && <Body accessibilityRole="alert">{t('gamesStatic:huntApproachFailed')}</Body>}
    {visible?.point ? <>
      <Body>{t('gamesStatic:huntApproachCoordinates', { latitude: formatNumber(visible.point.latitude, { maximumFractionDigits: 7 }), longitude: formatNumber(visible.point.longitude, { maximumFractionDigits: 7 }) })}</Body>
      <Body muted>{t('gamesStatic:huntApproachSafety')}</Body>
      <ButtonGroup fill={false}>
        <Button label={t('gamesStatic:huntApproachMap')} onPress={() => { void check(true) }} disabled={busy} testID="hunt-approach-map" />
      </ButtonGroup>
    </> : visible && <Body muted>{t('gamesStatic:huntApproachUnknown')}</Body>}
    {mapFailed && <Body accessibilityRole="alert">{t('gamesStatic:huntApproachMapFailed')}</Body>}
    {fallback && !visible?.point && <LinkPressable href={fallback as Href} testID="hunt-approach-related"
      style={{ alignSelf: 'flex-start', minHeight: DESIGN_TOKENS.touchTarget.minHeight, justifyContent: 'center' }}>
      <Body>{t('gamesStatic:huntApproachRelated')}</Body>
    </LinkPressable>}
  </View>
}
