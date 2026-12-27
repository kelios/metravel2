import React, { useSyncExternalStore } from 'react'
import { useIsFocused } from 'expo-router'
import { getPhoneStorePlatform } from '@/utils/appInstallHint'
import { getAppInstallSignal, subscribeAppInstallSignal } from '@/utils/appInstallSignal'
import { safeLazy } from './safeLazy'

const AppInstallBarLazy = safeLazy(
  () => import('@/components/layout/AppInstallBar'),
  'AppInstallBar'
)

// Keep phone detection and the intent gate ahead of both async mounts.
export function DeferredAppInstallBar({ inline = false }: { inline?: boolean }) {
  const signal = useSyncExternalStore(subscribeAppInstallSignal, getAppInstallSignal, () => null)
  if (!signal || typeof navigator === 'undefined' || !getPhoneStorePlatform(navigator.userAgent)) return null
  return <React.Suspense fallback={null}><AppInstallBarLazy inline={inline} /></React.Suspense>
}

export function ArticleInstallBar() {
  const focused = useIsFocused()
  return focused ? <DeferredAppInstallBar inline /> : null
}
