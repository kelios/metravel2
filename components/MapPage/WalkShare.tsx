import React, { useEffect, useRef, useState } from 'react'
import { Platform, Text, View } from 'react-native'

import Button from '@/components/ui/Button'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { selectBuiltWalk, useRouteStore } from '@/stores/routeStore'
import type { RoutePoint } from '@/types/route'
import { copyWalkIfReady, receiverReady, walkSnapshot } from '@/utils/mapWalkShare'

export default function WalkShare({ points }: { points: RoutePoint[] }) {
  const route = useRouteStore(selectBuiltWalk)
  const { t } = useTranslation()
  const colors = useThemedColors()
  const [ready, setReady] = useState(false)
  const [status, setStatus] = useState<'idle' | 'copying' | 'copied' | 'failed'>('idle')
  const active = useRef(false)

  useEffect(() => {
    setReady(false)
    setStatus('idle')
    if (!route || Platform.OS !== 'web' || typeof window === 'undefined' ||
        window.location.origin !== 'https://metravel.by' || navigator.serviceWorker?.controller ||
        !navigator.clipboard || !walkSnapshot(points, route)) return
    let cancelled = false
    active.current = true
    void receiverReady().then(ok => { if (!cancelled) setReady(ok) })
    return () => { cancelled = true; active.current = false }
  }, [points, route])

  if (!route || !ready) return null

  const copy = async () => {
    setStatus('copying')
    const copied = await copyWalkIfReady(() => {
      const state = useRouteStore.getState()
      if (!active.current || state.points !== points || selectBuiltWalk(state) !== route) return null
      return walkSnapshot(points, route)
    })
    if (active.current && useRouteStore.getState().route === route) {
      setStatus(copied ? 'copied' : 'failed')
    }
  }

  return (
    <View>
      <Text style={{ color: colors.textSecondary }}>{t('map:walkShare.notice')}</Text>
      <Button testID="route-copy-walk" variant="outline" label={t('map:walkShare.copy')}
        disabled={status === 'copying'} onPress={copy} />
      {status === 'copied' || status === 'failed' ? (
        <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>
          {status === 'copied' ? t('map:walkShare.copied') : t('map:walkShare.failed')}
        </Text>
      ) : null}
    </View>
  )
}
