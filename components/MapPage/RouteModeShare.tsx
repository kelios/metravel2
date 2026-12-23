import React, { useEffect, useRef, useState } from 'react'
import { Platform, Text, View } from 'react-native'
import Button from '@/components/ui/Button'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { selectBuiltModeShare, selectDownloadableMapRoute, useRouteStore } from '@/stores/routeStore'
import type { RoutePoint, TransportMode } from '@/types/route'
import { copyWalkIfReady } from '@/utils/mapWalkShare'
import { modeReceiverReady, modeSnapshot } from '@/utils/mapModeShare'

const canUseReceiver = () => Platform.OS === 'web' && typeof window !== 'undefined' &&
  window.location.origin === 'https://metravel.by' && !navigator.serviceWorker?.controller && Boolean(navigator.clipboard)

export default function RouteModeShare({ points, mode }: { points: RoutePoint[]; mode: TransportMode }) {
  const route = useRouteStore(selectBuiltModeShare)
  const builtRoute = useRouteStore(selectDownloadableMapRoute)
  const { t } = useTranslation()
  const colors = useThemedColors()
  const [readyRoute, setReadyRoute] = useState<typeof route>(null)
  const [status, setStatus] = useState<'idle'|'copying'|'copied'|'failed'>('idle')
  const active = useRef<object | null>(null)
  const copying = useRef<object | null>(null)

  useEffect(() => {
    setReadyRoute(null)
    setStatus('idle')
    if (!route || (mode !== 'car' && mode !== 'bike') || !canUseReceiver() || !modeSnapshot(points, route, mode)) return
    const intent = {}
    active.current = intent
    void modeReceiverReady().then(ok => { if (ok && active.current === intent) setReadyRoute(route) })
    return () => { if (active.current === intent) active.current = null; if (copying.current === intent) copying.current = null }
  }, [points, route, mode])

  if (!canUseReceiver()) return null
  if (!route && builtRoute) return <Text style={{ color:colors.textSecondary }}>{t('map:modeShare.unavailableProvider')}</Text>
  if (!route || readyRoute !== route) return null

  const copy = async () => {
    const intent = active.current
    if (!intent || copying.current || !canUseReceiver()) return
    copying.current = intent
    setStatus('copying')
    const copied = await copyWalkIfReady(() => {
      const current = useRouteStore.getState()
      if (!canUseReceiver() || active.current !== intent || current.points !== points || current.transportMode !== mode || selectBuiltModeShare(current) !== route) return null
      return modeSnapshot(points, route, mode)
    }, modeReceiverReady)
    if (copying.current === intent) copying.current = null
    if (active.current === intent && selectBuiltModeShare(useRouteStore.getState()) === route) {
      setStatus(copied ? 'copied' : 'failed')
    }
  }
  return (
    <View>
      <Text style={{ color:colors.textSecondary }}>{t('map:walkShare.notice')}</Text>
      <Button testID="route-copy-mode" variant="outline" label={mode === 'car' ? t('map:modeShare.copyCar') : t('map:modeShare.copyBike')}
        disabled={status === 'copying'} onPress={copy} />
      {status === 'copied' || status === 'failed' ? <Text accessibilityLiveRegion="polite" style={{ color:colors.text }}>
        {status === 'copied' ? t('map:walkShare.copied') : t('map:walkShare.failed')}
      </Text> : null}
    </View>
  )
}
