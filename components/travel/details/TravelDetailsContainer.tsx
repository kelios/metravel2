import React, { useCallback, useEffect, useMemo, useState, useTransition } from 'react'
import { Platform } from 'react-native'
import { useIsFocused, useNavigation } from 'expo-router'
import { useRouter } from 'expo-router'
import { getErrorStatus } from '@/api/parsers/apiResponseParser'

import { useResponsive } from '@/hooks/useResponsive'
import { METRICS } from '@/constants/layout'
import { useFavorites } from '@/context/FavoritesContext'
import { useAccessibilityAnnounce } from '@/hooks/useAccessibilityAnnounce'
import { useSkeletonPhase } from '@/hooks/useSkeletonPhase'
import { useThemedColors } from '@/hooks/useTheme'
import { useTravelDetails } from '@/hooks/travel-details'
import { useTravelDetailsTrace } from '@/hooks/useTravelDetailsTrace'
import { useWebAutomation } from '@/hooks/useWebAutomation'
import { getTravelDetailsShellStyles } from '@/components/travel/details/TravelDetailsShellStyles'
import { isTravelDetailsFirstScreenReady } from '@/components/travel/details/travelDetailsCriticalShellModel'
import TravelDetailsAccessibilityChrome from '@/components/travel/details/TravelDetailsAccessibilityChrome'
import TravelDetailsCriticalShell from '@/components/travel/details/TravelDetailsCriticalShell'
import TravelDetailsDeferredRuntimeSlot from '@/components/travel/details/TravelDetailsDeferredRuntimeSlot'
import TravelDetailsScrollRuntime from '@/components/travel/details/TravelDetailsScrollRuntime'
import { getTravelDetailsRuntimeLayers } from '@/components/travel/details/travelDetailsPostLcpRuntimeModel'
import {
  TravelDetailsDeferredScrollProvider,
  type TravelDetailsDeferredScrollState,
} from '@/components/travel/details/TravelDetailsDeferredScrollContext'
import { LoadError, MissingParamError } from '@/components/travel/details/TravelDetailsErrorStates'
import TravelDetailsLoadingFallback from '@/components/travel/details/TravelDetailsLoadingFallback'
import TravelDetailsSeoBlock from '@/components/travel/details/TravelDetailsSeoBlock'
import StaleContentBanner from '@/components/ui/StaleContentBanner'
import { RichMediaViewportProvider } from '@/components/ui/richMediaViewport'
import { useTravelDetailsContainerViewModel } from '@/components/travel/details/hooks/useTravelDetailsContainerViewModel'
import { useTravelDetailsHeadSync } from '@/components/travel/details/hooks/useTravelDetailsHeadSync'
import type { Travel } from '@/types/types'
import { buildTravelPath, buildTravelPathFromTravel } from '@/utils/routePaths'
import { cacheTravelOffline } from '@/hooks/useOfflineTravelCache'
import { translate as i18nT } from '@/i18n'
import { useTravelLoaderPayload } from './travelLoaderData'

// #2118: слои рантайм-хрома по платформе — `getTravelDetailsRuntimeLayers`.
const RUNTIME_LAYERS = getTravelDetailsRuntimeLayers(Platform.OS)

const SKELETON_FALLBACK = <TravelDetailsLoadingFallback />

function useSkipToContentLinkVisibility() {
  const [isSkipLinkVisible, setSkipLinkVisible] = useState(Platform.OS !== 'web')

  useEffect(() => {
    if (Platform.OS !== 'web') return undefined

    const showOnForwardTab = (event: KeyboardEvent) => {
      if (event.key === 'Tab' && !event.shiftKey) setSkipLinkVisible(true)
    }

    window.addEventListener('keydown', showOnForwardTab, { passive: true, once: true })
    return () => window.removeEventListener('keydown', showOnForwardTab)
  }, [])

  return isSkipLinkVisible
}

function useOfflineTravelRecentCache(
  travel: Travel | undefined,
  isLoading: boolean,
  isError: boolean,
) {
  useEffect(() => {
    if (!travel?.id || isLoading || isError) return undefined

    let isCancelled = false
    const persistRecent = () => {
      if (!isCancelled) void cacheTravelOffline(travel.id, travel, Platform.OS !== 'web')
    }

    // #1552: the adapter chunk is already behind import(), but calling it from
    // this mount effect still evaluates ~80ms during the TBT window. Persist
    // the recent-cache snapshot after first idle (web) / after interactions.
    const webWindow =
      Platform.OS === 'web' && typeof globalThis !== 'undefined'
        ? (globalThis as typeof globalThis & {
            requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
            cancelIdleCallback?: (id: number) => void
          })
        : null
    if (typeof webWindow?.requestIdleCallback === 'function') {
      const idleId = webWindow.requestIdleCallback(persistRecent, { timeout: 4000 })
      return () => {
        isCancelled = true
        webWindow.cancelIdleCallback?.(idleId)
      }
    }

    const timeoutId = setTimeout(persistRecent, Platform.OS === 'web' ? 1500 : 0)
    return () => {
      isCancelled = true
      clearTimeout(timeoutId)
    }
  }, [isError, isLoading, travel])
}

function useTravelSeoElement({
  canonicalUrl,
  headKey,
  isFocused,
  jsonLd,
  readyDesc,
  readyImage,
  readyTitle,
}: {
  canonicalUrl?: string
  headKey: string
  isFocused: boolean
  jsonLd?: Record<string, unknown> | null
  readyDesc: string | null
  readyImage: string
  readyTitle: string | null
}) {
  return useMemo(
    () =>
      // Без данных статьи head не трогаем: SSG-<title>/description корректны,
      // а слаг-фолбэк отдавал транслит в Метрику/GA4.
      readyTitle && (Platform.OS !== 'web' || typeof window === 'undefined' || isFocused) ? (
        <TravelDetailsSeoBlock
          canonicalUrl={canonicalUrl}
          headKey={headKey}
          jsonLd={jsonLd}
          readyDesc={readyDesc ?? ''}
          readyImage={readyImage}
          readyTitle={readyTitle}
        />
      ) : null,
    [canonicalUrl, headKey, isFocused, jsonLd, readyDesc, readyImage, readyTitle],
  )
}

export default function TravelDetailsContainer() {
  const loaderPayload = useTravelLoaderPayload()
  // useResponsive is hydration-safe: width=0 during SSR and first client render,
  // matching the SSG snapshot (Node.js window undefined → Dimensions=0).
  const { width: screenWidth } = useResponsive()
  const isMobile = screenWidth < METRICS.breakpoints.tablet
  const isFocused = useIsFocused()
  const navigation = useNavigation()
  const router = useRouter()
  const { addToHistory } = useFavorites({ mode: 'actions' })
  const [, startTransition] = useTransition()

  const { announcement, priority: announcementPriority } = useAccessibilityAnnounce()
  const colors = useThemedColors()
  const styles = useMemo(() => getTravelDetailsShellStyles(colors), [colors])
  const showSkipToContentLink = useSkipToContentLinkVisibility()

  const details = useTravelDetails({ isMobile, screenWidth, startTransition })
  const { data, layout, menu, navigation: travelNavigation, performance, scroll } = details
  const {
    error,
    hasInitialPreloadedTravel,
    isError,
    isLoading,
    isMissingParam,
    refetch,
    slug,
    staleContentMeta,
    travel,
  } = data
  const { contentHorizontalPadding, sideMenuPlatformStyles } = layout
  const { activeSection, anchors, forceOpenKey, openSection, scrollRef, scrollTo, scrollToArticleChoice, setActiveSection } =
    travelNavigation
  const {
    deferAllowed,
    lcpLoaded,
    postLcpRuntimeReady,
    setLcpLoaded,
    sliderReady,
    heroEnhancersReady = postLcpRuntimeReady,
  } = performance
  const { animatedX, closeMenu, menuWidthNum } = menu
  const { contentHeight, handleContentSizeChange, handleLayout, scrollY, viewportHeight } =
    scroll

  useOfflineTravelRecentCache(travel, isLoading, isError)

  useEffect(() => {
    const travelId = travel?.id ?? travel?.slug
    if (!travelId) return

    // #1438: сырая интерполяция сохраняла в историю `/travels/null`, когда слаг
    // приходил литералом пустоты — карточка истории потом вела в 404.
    const travelUrl = buildTravelPathFromTravel(
      { slug: travel?.slug, id: travel?.id },
      { encode: false },
    )
    if (!travelUrl) return

    void addToHistory({
      id: travelId,
      type: 'travel',
      title: travel?.name || i18nT('travel:common.route'),
      imageUrl: travel?.travel_image_thumb_url || travel?.travel_image_thumb_small_url,
      url: travelUrl,
      country: travel?.countryName || undefined,
      // Сырое значение (адрес первой точки) сохраняется как есть: отбрасывает
      // его слой отображения, иначе кэш истории терял бы исходные данные.
      city: travel?.cityName || undefined,
    })
  }, [
    addToHistory,
    travel?.cityName,
    travel?.countryName,
    travel?.id,
    travel?.name,
    travel?.slug,
    travel?.travel_image_thumb_small_url,
    travel?.travel_image_thumb_url,
  ])

  // #2912: признак читается только после гидрации — первый клиентский кадр
  // (скелет, critical/deferred chrome) обязан совпадать с серверным HTML.
  const isWebAutomation = useWebAutomation()
  const isFirstScreenReady = isTravelDetailsFirstScreenReady(travel, lcpLoaded)
  const skeletonPhase = useSkeletonPhase({
    isDataReady: Boolean(travel),
    isVisualReady: isFirstScreenReady || isWebAutomation,
    // Backstop the fragile hero-onLoad gate: once data is ready, never let the
    // overlay mask already-painted content for longer than this. The hero keeps
    // its own fixed-height neutral placeholder underneath, so an early lift
    // reveals a stable layout (no CLS) rather than a white screen on SPA nav.
    visualReadyFallbackMs: 500,
  })

  useTravelDetailsTrace({
    travel,
    isLoading,
    isError,
    isMissingParam,
    slug,
    skeletonPhase,
    lcpLoaded,
    sliderReady,
    deferAllowed,
    postLcpRuntimeReady,
  })

  const {
    criticalChromeReady,
    deferredChromeReady,
    handleFirstImageLoad,
    headKey,
    scrollEventHandler,
    nativeScrollDepthHandler,
    nativeSettledScrollOffsetY,
    scrollToComments,
    scrollToMapSection,
    scrollToWithMenuClose,
    scrollViewStyle,
    sectionLinks,
    seo,
    syncNavigationTitle,
    wrapperStyle,
  } = useTravelDetailsContainerViewModel({
    closeMenu,
    deferSeoOnWeb: hasInitialPreloadedTravel,
    forceOpenKey,
    isMobile,
    isWebAutomation,
    lcpLoaded,
    loaderOwnsJsonLd: Boolean(loaderPayload),
    navigationSetOptions: navigation.setOptions,
    openSection,
    postLcpRuntimeReady,
    scrollTo,
    scrollY,
    setActiveSection,
    setLcpLoaded,
    slug,
    styles,
    themedBackground: colors.background,
    themedBackgroundSecondary: colors.backgroundSecondary,
    themedBorderLight: colors.borderLight,
    themedBrandSoft: colors.brandSoft,
    themedPrimarySoft: colors.primarySoft,
    travel,
  })

  const { canonicalUrl, jsonLd, readyDesc, readyImage, readyTitle } = seo
  const errorStatus = getErrorStatus(error)
  const hasMissingWebTravel = Platform.OS === 'web' && isError && errorStatus === 404
  const seoElement = useTravelSeoElement({
    canonicalUrl,
    headKey,
    isFocused,
    jsonLd,
    readyDesc,
    readyImage,
    readyTitle,
  })

  // #2916: адреса статьи для гейта владения head — параметр маршрута (в том
  // числе прежний слаг, по которому открыли статью), актуальный слаг и id.
  const headRoutePaths = useMemo(
    () =>
      [buildTravelPath(slug), buildTravelPath(travel?.slug), buildTravelPath(travel?.id)].filter(
        (path): path is string => Boolean(path),
      ),
    [slug, travel?.id, travel?.slug],
  )
  useTravelDetailsHeadSync({
    canonicalUrl,
    isFocused: isFocused && !hasMissingWebTravel,
    readyDesc,
    readyImage,
    readyTitle,
    routePaths: headRoutePaths,
    syncNavigationTitle,
  })

  const retryLoad = useCallback(() => {
    void refetch()
  }, [refetch])

  const goHome = useCallback(() => {
    router.replace('/')
  }, [router])

  const openSavedOffline = useCallback(() => {
    router.push('/offline')
  }, [router])

  // #565: the heavy deferred slot depends only on stable data/flags. Scroll-derived
  // state is consumed by a separate scroll-runtime sibling below, so scroll-spy and
  // reading-progress updates do not reconcile map/comments/deferred sections.
  const deferredRuntimeSlot = useMemo(() => {
    if (!travel) return null

    return (
      <TravelDetailsDeferredRuntimeSlot
        travel={travel}
        isMobile={isMobile}
        anchors={anchors}
        forceOpenKey={forceOpenKey}
        deferredChromeReady={deferredChromeReady}
        scrollY={scrollY}
        settledScrollOffsetY={nativeSettledScrollOffsetY}
        scrollToMapSection={scrollToMapSection}
        viewportHeight={viewportHeight}
      />
    )
  }, [
    anchors,
    deferredChromeReady,
    forceOpenKey,
    isMobile,
    nativeSettledScrollOffsetY,
    scrollY,
    scrollToMapSection,
    travel,
    viewportHeight,
  ])

  const deferredScrollState = useMemo<TravelDetailsDeferredScrollState>(
    () => ({ activeSection, contentHeight, viewportHeight, scrollY }),
    [activeSection, contentHeight, scrollY, viewportHeight],
  )

  const deferredRuntime = useMemo(() => {
    if (!deferredRuntimeSlot || !travel) return null

    return (
      <>
        {deferredRuntimeSlot}
        <TravelDetailsDeferredScrollProvider value={deferredScrollState}>
          <TravelDetailsScrollRuntime
            layer={RUNTIME_LAYERS.content}
            travel={travel}
            isMobile={isMobile}
            screenWidth={screenWidth}
            sectionLinks={sectionLinks}
            onNavigate={scrollToWithMenuClose}
            criticalChromeReady={criticalChromeReady}
            scrollToComments={scrollToComments}
          />
        </TravelDetailsDeferredScrollProvider>
      </>
    )
  }, [
    criticalChromeReady,
    deferredRuntimeSlot,
    deferredScrollState,
    isMobile,
    screenWidth,
    scrollToComments,
    scrollToWithMenuClose,
    sectionLinks,
    travel,
  ])

  const viewportRuntime = useMemo(() => {
    if (!RUNTIME_LAYERS.viewportOverlay || !deferredRuntimeSlot || !travel) return null

    return (
      <TravelDetailsDeferredScrollProvider value={deferredScrollState}>
        <TravelDetailsScrollRuntime
          layer="viewport"
          travel={travel}
          isMobile={isMobile}
          screenWidth={screenWidth}
          sectionLinks={sectionLinks}
          onNavigate={scrollToWithMenuClose}
          criticalChromeReady={criticalChromeReady}
          scrollToComments={scrollToComments}
        />
      </TravelDetailsDeferredScrollProvider>
    )
  }, [
    criticalChromeReady,
    deferredRuntimeSlot,
    deferredScrollState,
    isMobile,
    screenWidth,
    scrollToComments,
    scrollToWithMenuClose,
    sectionLinks,
    travel,
  ])

  const mainAriaLabel = i18nT('travel:components.travel.details.TravelDetailsContainer.detali_puteshestviya_value1_80d67fb7', { value1: travel?.name || i18nT('travel:common.travelLower') })
  // «Сохранить офлайн» переехал в ряд действий под галереей (TravelHeroExtras) — над
  // страницей остаётся только баннер устаревших данных.
  const topNotice = useMemo(
    () => (
      <StaleContentBanner meta={staleContentMeta} testID="travel-details-stale-content-banner" />
    ),
    [staleContentMeta],
  )

  if (isMissingParam) {
    return <MissingParamError styles={styles} seoBlock={seoElement} onGoHome={goHome} />
  }

  if (isError) {
    return (
      <LoadError
        styles={styles}
        seoBlock={seoElement}
        errorMessage={error?.message}
        errorStatus={errorStatus}
        onRetry={retryLoad}
        onGoHome={goHome}
        onOpenSaved={openSavedOffline}
      />
    )
  }

  return (
    <>
      {seoElement}

      <TravelDetailsAccessibilityChrome
        announcement={announcement}
        announcementPriority={announcementPriority}
        showSkipToContentLink={showSkipToContentLink}
      />

      <RichMediaViewportProvider scrollY={scrollY} settledOffsetY={nativeSettledScrollOffsetY}>
        <TravelDetailsCriticalShell
          travel={travel}
          isMobile={isMobile}
          screenWidth={screenWidth}
          wrapperStyle={wrapperStyle}
          styles={styles}
          skeletonPhase={skeletonPhase}
          skeletonFallback={SKELETON_FALLBACK}
          scrollRef={scrollRef as React.RefObject<any>}
          scrollViewStyle={scrollViewStyle}
          scrollEventHandler={scrollEventHandler}
          nativeScrollDepthHandler={nativeScrollDepthHandler}
          handleContentSizeChange={handleContentSizeChange}
          handleLayout={handleLayout}
          contentHorizontalPadding={contentHorizontalPadding}
          anchors={anchors}
          onFirstImageLoad={handleFirstImageLoad}
          sectionLinks={sectionLinks}
          onQuickJump={scrollToWithMenuClose}
          onArticleChoice={scrollToArticleChoice}
          deferHeroExtras={!heroEnhancersReady}
          forceOpenKey={forceOpenKey}
          activeSection={activeSection}
          closeMenu={closeMenu}
          onNavigate={scrollToWithMenuClose}
          menuWidthNum={menuWidthNum}
          animatedX={animatedX}
          sideMenuPlatformStyles={sideMenuPlatformStyles}
          mainAriaLabel={mainAriaLabel}
          topNotice={topNotice}
          deferredContent={deferredRuntime}
          viewportOverlay={viewportRuntime}
        />
      </RichMediaViewportProvider>
    </>
  )
}
