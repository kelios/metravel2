import React, { useEffect, useState, useSyncExternalStore } from 'react'

import { safeLazy } from '@/components/layout/safeLazy'
import { getPhoneStorePlatform } from '@/utils/appInstallHint'
import { getAppInstallSignal, subscribeAppInstallSignal } from '@/utils/appInstallSignal'

// The chrome mounted on the first render shares one async chunk (rootFirstChromeModules.ts).
const loadFirstChrome = () => Promise.resolve(import('@/components/layout/rootFirstChromeModules'))
const NetworkStatusLazy = safeLazy(
  () =>
    loadFirstChrome().then((m) => {
      const Component = m.NetworkStatus
      if (!Component) throw new Error('NetworkStatus export not found')
      return { default: Component }
    }),
  'NetworkStatus'
)
const FooterLazy = safeLazy(() => import('@/components/layout/Footer'), 'Footer')
const ConsentBannerLazy = safeLazy(() => import('@/components/layout/ConsentBanner'), 'ConsentBanner')
const WebAppRuntimeEffectsLazy = safeLazy(
  () => loadFirstChrome().then((m) => ({ default: m.WebAppRuntimeEffects })),
  'WebAppRuntimeEffects'
)
// #3847: the idle chrome shares one async chunk (rootIdleChromeModules.ts).
const loadIdleChrome = () => Promise.resolve(import('@/components/layout/rootIdleChromeModules'))
const WebServiceWorkerCleanupLazy = safeLazy(
  () => loadIdleChrome().then((m) => ({ default: m.WebServiceWorkerCleanup })),
  'WebServiceWorkerCleanup'
)
const NewVersionPromptLazy = safeLazy(
  () => loadIdleChrome().then((m) => ({ default: m.NewVersionPrompt })),
  'NewVersionPrompt'
)
const AppInstallBarLazy = safeLazy(
  () => import('@/components/layout/AppInstallBar'),
  'AppInstallBar'
)

interface RootWebDeferredChromeProps {
  isMobile: boolean
  pathname?: string
  showFooter: boolean
  isTravelPerformanceRoute: boolean
  setDockHeight: (height: number) => void
}

export default function RootWebDeferredChrome({
  isMobile,
  pathname,
  showFooter,
  isTravelPerformanceRoute,
  setDockHeight,
}: RootWebDeferredChromeProps) {
  const [showFooterChrome, setShowFooterChrome] = useState(true)
  const [showNetworkStatusChrome, setShowNetworkStatusChrome] = useState(true)
  const [showRuntimeEffects, setShowRuntimeEffects] = useState(true)
  const [showConsentBanner, setShowConsentBanner] = useState(false)
  const [showIdleChrome, setShowIdleChrome] = useState(false)
  const appInstallSignal = useSyncExternalStore(subscribeAppInstallSignal, getAppInstallSignal, () => null)

  useEffect(() => {
    setShowRuntimeEffects(true)
    setShowFooterChrome(true)
  }, [isTravelPerformanceRoute])

  useEffect(() => {
    let consentTimer: ReturnType<typeof setTimeout> | null = null
    let rafId: number | null = null
    let consentCheckRevealed = false

    const maybeShowConsentBanner = () => {
      if (consentCheckRevealed) return
      consentCheckRevealed = true

      void Promise.resolve(import('@/utils/consent'))
        .then(({ readConsent }) => {
          if (readConsent()) return
          setShowConsentBanner(true)
        })
        .catch(() => {
          setShowConsentBanner(true)
        })
    }

    if (typeof document !== 'undefined') {
      rafId = requestAnimationFrame(() => {
        document.documentElement.classList.add('app-hydrated')
      })
    }

    consentTimer = setTimeout(() => {
      maybeShowConsentBanner()
    }, 1000)

    return () => {
      if (consentTimer) clearTimeout(consentTimer)
      if (rafId != null) cancelAnimationFrame(rafId)
    }
  }, [isTravelPerformanceRoute])

  useEffect(() => {
    const revealNetworkStatus = () => {
      setShowNetworkStatusChrome(true)
    }

    if (navigator.onLine === false) {
      revealNetworkStatus()
    }

    window.addEventListener('offline', revealNetworkStatus)
    return () => {
      window.removeEventListener('offline', revealNetworkStatus)
    }
  }, [isTravelPerformanceRoute])

  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout> | null = null
    let idleId: number | null = null
    const delay = 1000

    timeoutId = setTimeout(() => {
      setShowIdleChrome(true)
    }, delay)

    if ('requestIdleCallback' in window) {
      idleId = (window as any).requestIdleCallback(
        () => {
          setShowIdleChrome(true)
        },
        { timeout: 1000 }
      )
    }

    return () => {
      if (timeoutId) clearTimeout(timeoutId)
      if (idleId !== null) {
        try {
          ;(window as any).cancelIdleCallback(idleId)
        } catch {
          // noop
        }
      }
    }
  }, [isTravelPerformanceRoute])

  // Чанк подсказки про приложение подтягиваем только там, где она в принципе
  // может показаться: iPhone или Android-телефон в мобильном вьюпорте и уже
  // после idle — тот же детект, что у самой плашки (`getPhoneStorePlatform`).
  // Остальные посетители его вообще не скачивают. #2907: и телефону чанк нужен
  // только после сигнала намерения (квест, офлайн, второй маршрут, 50 % статьи).
  const showAppInstallBar =
    isMobile &&
    showIdleChrome &&
    appInstallSignal !== null &&
    typeof navigator !== 'undefined' &&
    getPhoneStorePlatform(navigator.userAgent) !== null

  return (
    <>
      {showNetworkStatusChrome && (
        <React.Suspense fallback={null}>
          <NetworkStatusLazy position="bottom" />
        </React.Suspense>
      )}

      {showRuntimeEffects && (
        <React.Suspense fallback={null}>
          <WebAppRuntimeEffectsLazy pathname={pathname} />
        </React.Suspense>
      )}

      {showIdleChrome && (
        <React.Suspense fallback={null}>
          <WebServiceWorkerCleanupLazy />
        </React.Suspense>
      )}

      {showIdleChrome && (
        <React.Suspense fallback={null}>
          <NewVersionPromptLazy />
        </React.Suspense>
      )}

      {showConsentBanner && (
        <React.Suspense fallback={null}>
          <ConsentBannerLazy />
        </React.Suspense>
      )}

      {showAppInstallBar && (
        <React.Suspense fallback={null}>
          <AppInstallBarLazy />
        </React.Suspense>
      )}

      {showFooter && showFooterChrome && (
        <React.Suspense fallback={null}>
          <FooterLazy webDockManagedByRoot onDockHeight={(height) => setDockHeight(height)} />
        </React.Suspense>
      )}
    </>
  )
}
