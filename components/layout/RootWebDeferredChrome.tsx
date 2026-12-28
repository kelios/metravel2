import React, { useEffect, useState } from 'react'

import { safeLazy } from '@/components/layout/safeLazy'
import { useBreakpoints } from '@/hooks/useResponsive'
import { DeferredAppInstallBar } from './DeferredAppInstallBar.web'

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
const BackToTopLazy = safeLazy(() => loadIdleChrome().then((m) => ({ default: m.BackToTop })), 'BackToTop')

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
  // RootWebFooter already owns the visible desktop footer. The deferred
  // Footer is only the narrow dock's controller; use its 1280px breakpoint,
  // not the root's independent 768px article/content breakpoint.
  const { isDesktop } = useBreakpoints({ clientOnly: true })
  useEffect(() => {
    if (isDesktop) setDockHeight(0)
  }, [isDesktop, setDockHeight])
  const [showFooterChrome, setShowFooterChrome] = useState(true)
  const [showNetworkStatusChrome, setShowNetworkStatusChrome] = useState(true)
  const [showRuntimeEffects, setShowRuntimeEffects] = useState(true)
  const [showConsentBanner, setShowConsentBanner] = useState(false)
  const [showIdleChrome, setShowIdleChrome] = useState(false)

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

      {showIdleChrome && (
        <React.Suspense fallback={null}>
          <BackToTopLazy pathname={pathname} />
        </React.Suspense>
      )}

      {showConsentBanner && (
        <React.Suspense fallback={null}>
          <ConsentBannerLazy />
        </React.Suspense>
      )}

      {showIdleChrome && isMobile && !isTravelPerformanceRoute && <DeferredAppInstallBar />}

      {showFooter && showFooterChrome && !isDesktop && (
        <React.Suspense fallback={null}>
          <FooterLazy webDockManagedByRoot onDockHeight={(height) => setDockHeight(height)} />
        </React.Suspense>
      )}
    </>
  )
}
