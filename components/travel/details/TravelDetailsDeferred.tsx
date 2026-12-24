import React, { Suspense, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Platform, Text, View, type LayoutChangeEvent, type ViewInstance } from 'react-native'
import { createPortal } from 'react-dom'
import type { Travel } from '@/types/types'
import {
  AuthorSectionSkeleton,
  CommentsSkeleton,
  FooterSectionSkeleton,
  MapSectionSkeleton,
  RatingSectionSkeleton,
} from '@/components/travel/TravelDetailSkeletons'
import { SidebarSectionSkeleton } from '@/components/travel/NearTravelListSkeleton'

import type { AnchorsMap } from './TravelDetailsTypes'
import { withLazy } from './TravelDetailsLazy'
import { importWithRetry, lazyWithRetry } from '@/utils/chunkReload'
import { translate as i18nT } from '@/i18n'
import { useTravelDeferredSectionsModel } from './hooks/useTravelDeferredSectionsModel'
import TravelDeferredAuthorSection from './TravelDeferredAuthorSection'
import TravelDeferredRatingSection from './TravelDeferredRatingSection'
import { ReadyBookRelatedLink } from '@/components/books/ReadyBookRelatedLink'
import { useResponsiveWidth } from '@/hooks/useResponsive'
import { useAuthStore } from '@/stores/authStore'
import { shouldShowTravelDetailsDesktopSidebar } from './travelDetailsCriticalShellModel'
import { connectedDOMView } from './travelDetailsDeferredGeometry'
import { RouteElevationProfileReserve } from './sections/RouteElevationProfileReserve'
import { TravelAccessDecisionReserve } from './sections/TravelAccessDecisionReserve'
import {
  TRAVEL_DETAILS_FOOTER_RESERVE_HEIGHT,
  TravelDetailsDeferredTransition,
  TravelDetailsMeasuredFlow,
} from './TravelDetailsDeferredTransition'
import { useDeferredSectionRuntimeSettle } from './useDeferredSectionRuntimeSettle'

const CommentsSectionLazy = lazyWithRetry(() =>
  Promise.resolve(import('@/components/travel/CommentsSection')).then((module) => ({
    default: module.CommentsSection,
  })),
  { name: 'CommentsSection' },
)
const TravelDetailsSidebarSectionLazy = withLazy(() =>
  Promise.resolve(import('./sections/TravelDetailsSidebarSection')).then((module) => ({
    default: module.TravelDetailsSidebarSection,
  })),
)
const TravelDetailsMapSectionLazy = withLazy(() =>
  Promise.resolve(import('./sections/TravelDetailsMapSection')).then((module) => ({
    default: module.TravelDetailsMapSection ?? module.default,
  })),
)

const AUTHOR_PLACEHOLDER = <AuthorSectionSkeleton />
const RATING_PLACEHOLDER = <RatingSectionSkeleton />
const COMMENTS_PLACEHOLDER = <CommentsSkeleton />

type FooterRuntimeFrameProps = {
  isMobile: boolean
  onRuntimeFrameLayout: (event: LayoutChangeEvent) => void
  travel: Travel
}

function FooterRuntimeLoadFailure({ onRuntimeFrameLayout }: FooterRuntimeFrameProps) {
  return (
    <View
      testID="travel-details-footer-resolved-frame"
      onLayout={onRuntimeFrameLayout}
      collapsable={false}
    >
      <Text testID="travel-details-footer-load-error">
        {i18nT(
          'travel:components.travel.details.TravelDetailsLazy.component_failed_to_load_05315fe8',
        )}
      </Text>
    </View>
  )
}

const TravelDetailsFooterSectionLazy = React.lazy(() =>
  importWithRetry(() => import('./TravelDetailsFooterRuntimeFrame'), {
    name: 'TravelDetailsFooterRuntimeFrame',
  })
    .catch(() => ({ default: FooterRuntimeLoadFailure })),
)

const MAP_FORCE_OPEN_KEYS = new Set(['map', 'points', 'excursions'])
const SIDEBAR_FORCE_OPEN_KEYS = new Set(['near', 'popular', 'similar'])

function shouldForceLoadMapSection(forceOpenKey: string | null) {
  return !!forceOpenKey && MAP_FORCE_OPEN_KEYS.has(forceOpenKey)
}

function shouldForceLoadSidebarSection(forceOpenKey: string | null) {
  return !!forceOpenKey && SIDEBAR_FORCE_OPEN_KEYS.has(forceOpenKey)
}

export function shouldLoadFooterSectionForPlatform(
  platformOS: typeof Platform.OS,
  shouldLoadFooter: boolean,
) {
  return platformOS === 'web' || shouldLoadFooter
}

export function shouldDeferInitialDesktopRatingGrowth({ platform, isMobile, width, readyGuest, forceOpenKey }: {
  platform: typeof Platform.OS
  isMobile: boolean
  width: number
  readyGuest: boolean
  forceOpenKey: string | null
}) {
  return platform === 'web' && readyGuest && !isMobile && width > 0 &&
    shouldShowTravelDetailsDesktopSidebar(isMobile, width) && forceOpenKey !== 'rating'
}

export const TravelDeferredSections: React.FC<{
  travel: Travel
  isMobile: boolean
  forceOpenKey: string | null
  anchors: AnchorsMap
  scrollToMapSection: () => void
  settledScrollOffsetY?: number
}> = memo(({
  travel,
  isMobile,
  forceOpenKey,
  anchors,
  scrollToMapSection,
}) => {
  const {
    canRenderHeavy,
    setAuthorSectionRef,
    setCommentsRef,
    setMapRef,
    setRatingRef,
    setSidebarRef,
    shouldLoadAuthorSection,
    shouldLoadComments,
    shouldLoadFooter,
    shouldLoadMap,
    shouldLoadRating,
    shouldLoadSidebar,
  } = useTravelDeferredSectionsModel({
    travelId: travel?.id,
  })

  const shouldLoadAuthor = shouldLoadAuthorSection
  const screenWidth = useResponsiveWidth({ clientOnly: true })
  const shouldMeasureInlineAuthor = Platform.OS === 'web' && !isMobile && screenWidth > 0 &&
    !shouldShowTravelDetailsDesktopSidebar(isMobile, screenWidth)
  const sidebarPlaceholder = <SidebarSectionSkeleton travel={travel} />
  const shouldLoadRatingSection = shouldLoadRating || forceOpenKey === 'rating'
  const readyGuest = useAuthStore((state) => state.authReady && !state.isAuthenticated)
  const deferGuestDesktopRatingGrowth = shouldDeferInitialDesktopRatingGrowth({
    platform: Platform.OS, isMobile, width: screenWidth, readyGuest, forceOpenKey,
  })
  const shouldLoadMapSection = shouldLoadMap || shouldForceLoadMapSection(forceOpenKey)
  const mapPlaceholder = <>
    <MapSectionSkeleton />
    <RouteElevationProfileReserve count={travel.route_track_files_count} />
    <TravelAccessDecisionReserve decision={travel.access_decision_v1} isMobile={isMobile} />
  </>
  const shouldLoadSidebarSection = shouldLoadSidebar || shouldForceLoadSidebarSection(forceOpenKey)
  const shouldLoadCommentsSection = shouldLoadComments || forceOpenKey === 'comments'
  // Single source of truth for "the comments subtree may mount": the reserve
  // latch, the transition's `pending` flag and the subtree itself must agree, or
  // a transition can drop its height reserve while it still shows a placeholder.
  const canMountCommentsSection = shouldLoadCommentsSection && !!travel?.id
  // Resolve the web footer inside the already post-LCP deferred tree, while it
  // is still offscreen. A content-dependent footer can exceed the 100vh reserve;
  // waiting for the bottom IntersectionObserver would then grow the live scroll
  // area in-view. Native keeps the existing visibility gate.
  const shouldLoadFooterSection = shouldLoadFooterSectionForPlatform(
    Platform.OS,
    shouldLoadFooter,
  )
  const [footerRuntimeFrameReadyTravelId, setFooterRuntimeFrameReadyTravelId] = useState<
    number | null
  >(null)
  useEffect(() => {
    if (!shouldLoadFooterSection) setFooterRuntimeFrameReadyTravelId(null)
  }, [shouldLoadFooterSection])
  // The footer resolves in one step, so first-layout is enough for it. Sidebar
  // and comments keep resizing after their first real frame (near + popular
  // lists, comment thread), so they hold their reserve until the frame is
  // quiet — see `useDeferredSectionRuntimeSettle`.
  // Only the web transition reserves height, so the latch stays inert on native.
  const sidebarSettle = useDeferredSectionRuntimeSettle({
    active: Platform.OS === 'web' && shouldLoadSidebarSection,
    resetKey: travel.id,
  })
  const { onRuntimeFrameLayout: onSidebarRuntimeFrameLayout, onRuntimeFrameBusy: onSidebarRuntimeFrameBusy } = sidebarSettle
  // The displayed actual sidebar and its settled reserve are separate signals.
  // A new travel/load visit invalidates old layout callbacks before they can
  // expose the previous travel's frame. No query, timer or module is eager.
  const sidebarVisit = useMemo(
    () => ({ travelId: travel.id, active: shouldLoadSidebarSection, fetching: false }),
    [travel.id, shouldLoadSidebarSection],
  )
  const currentSidebarVisit = useRef(sidebarVisit)
  currentSidebarVisit.current = sidebarVisit
  const [visibleSidebarVisit, setVisibleSidebarVisit] = useState<typeof sidebarVisit | null>(null)
  const handleSidebarRuntimeVisibilityLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout
    if (Platform.OS !== 'web' || !shouldLoadSidebarSection || sidebarVisit.travelId == null ||
        currentSidebarVisit.current !== sidebarVisit || width <= 0 || height <= 0) return
    setVisibleSidebarVisit(sidebarVisit)
  }, [shouldLoadSidebarSection, sidebarVisit])
  // The actual lists can replace a same-height mobile skeleton without firing
  // RNW onLayout. Measure this exact runtime frame when the last fetch ends.
  const reportSidebarFetchState = useCallback((fetching: boolean, ref: ViewInstance | null) => {
    if (Platform.OS !== 'web' || !sidebarVisit.active || sidebarVisit.travelId == null ||
        currentSidebarVisit.current !== sidebarVisit) return
    const wasFetching = sidebarVisit.fetching
    sidebarVisit.fetching = fetching
    if (fetching) onSidebarRuntimeFrameBusy()
    if (!wasFetching || fetching) return
    const frame = connectedDOMView(ref)
    if (!frame) return
    const { width, height } = frame.getBoundingClientRect()
    if (width > 0 && height > 0) onSidebarRuntimeFrameLayout({ nativeEvent: { layout: { width, height } } })
  }, [sidebarVisit, onSidebarRuntimeFrameLayout, onSidebarRuntimeFrameBusy])
  const sidebarRuntimeVisibilityReady = Platform.OS === 'web' &&
    shouldLoadSidebarSection && visibleSidebarVisit === sidebarVisit
  const [mobileNavigationHost, setMobileNavigationHost] = useState<HTMLDivElement | null>(null)
  const renderMobileNavigation = useCallback(
    (arrows: React.ReactNode) => mobileNavigationHost ? createPortal(arrows, mobileNavigationHost) : null,
    [mobileNavigationHost],
  )
  const moveNavigationToEnd = Platform.OS === 'web' && isMobile
  const commentsSettle = useDeferredSectionRuntimeSettle({
    active: Platform.OS === 'web' && canMountCommentsSection,
    resetKey: travel.id,
  })
  const handleFooterRuntimeFrameLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const { height, width } = event.nativeEvent.layout
      if (height <= 0 || width <= 0) return
      setFooterRuntimeFrameReadyTravelId(travel.id)
    },
    [travel.id],
  )
  const footerRuntimeFrameReady =
    shouldLoadFooterSection &&
    travel.id != null &&
    footerRuntimeFrameReadyTravelId === travel.id
  const setCommentsSectionRef = useCallback(
    (node: unknown) => {
      ;(anchors.comments as any).current = node
      setCommentsRef(node)
    },
    [anchors.comments, setCommentsRef],
  )

  return (
    <>
      <ReadyBookRelatedLink sourceTravelId={travel.id} />
      {/* Author details: on mobile — full card + share; on desktop — peer badges only (author lives in sidebar). */}
      {isMobile ? (
        <View
          ref={setAuthorSectionRef}
          collapsable={false}
          {...(Platform.OS === 'web' ? { dataSet: { travelMobileAuthor: 'true' } } : {})}
        >
          {Platform.OS === 'web' ? (
            // Карточка автора, «Поделиться» и бейджи (~650 px на 390) приходят по
            // наблюдателю, когда читатель уже может стоять у футера после быстрого
            // прыжка вниз. Без общей геометрии якоря они сталкивали видимый футер
            // на сотни пикселей (CLS 0.54 на 390); на десктопе так же с #4304.
            <TravelDetailsMeasuredFlow
              isMobile
              testID="travel-details-mobile-author-transition"
              pending={!shouldLoadAuthor}
              placeholder={AUTHOR_PLACEHOLDER}
            >
              {shouldLoadAuthor ? <TravelDeferredAuthorSection travel={travel} isMobile={isMobile} /> : null}
            </TravelDetailsMeasuredFlow>
          ) : shouldLoadAuthor ? (
            <TravelDeferredAuthorSection travel={travel} isMobile={isMobile} />
          ) : (
            AUTHOR_PLACEHOLDER
          )}
        </View>
      ) : (
        <View ref={setAuthorSectionRef} collapsable={false}>
          {shouldMeasureInlineAuthor ? (
            // Register an empty, unreserved frame before the observer mounts the
            // author. Its real size then enters the same scroll-anchor geometry
            // as other deferred sections instead of pushing a visible footer.
            <TravelDetailsMeasuredFlow key={travel.id} testID="travel-details-inline-author-transition" isMobile={false}>
              {canRenderHeavy && shouldLoadAuthor ? <TravelDeferredAuthorSection travel={travel} isMobile={isMobile} /> : null}
            </TravelDetailsMeasuredFlow>
          ) : shouldLoadAuthor ? (
            <TravelDeferredAuthorSection travel={travel} isMobile={isMobile} />
          ) : null}
        </View>
      )}

      {/* Рейтинг и интерактивные блоки остаются после контентного слоя. */}
      <View
        ref={setRatingRef}
        collapsable={false}
        {...(Platform.OS === 'web' ? { nativeID: 'rating', dataSet: { sectionKey: 'rating' } } : {})}
      >
        {Platform.OS === 'web' ? (
          <TravelDetailsMeasuredFlow
            isMobile={isMobile}
            testID="travel-details-rating-transition"
            deferInitialGrowth={deferGuestDesktopRatingGrowth}
            pending={!shouldLoadRatingSection}
            placeholder={RATING_PLACEHOLDER}
          >
            {shouldLoadRatingSection ? <TravelDeferredRatingSection travel={travel} /> : null}
          </TravelDetailsMeasuredFlow>
        ) : shouldLoadRatingSection ? (
          <TravelDeferredRatingSection travel={travel} />
        ) : (
          RATING_PLACEHOLDER
        )}
      </View>

      <View
        ref={setMapRef}
        collapsable={false}
      >
        <TravelDetailsMeasuredFlow
          testID="travel-details-map-transition"
          isMobile={isMobile}
          pending={!shouldLoadMapSection}
          placeholder={mapPlaceholder}
        >
          {shouldLoadMapSection ? (
            <Suspense fallback={mapPlaceholder}>
              <TravelDetailsMapSectionLazy
                travel={travel}
                anchors={anchors}
                canRenderHeavy={canRenderHeavy}
                scrollToMapSection={scrollToMapSection}
                forceOpenKey={forceOpenKey}
              />
            </Suspense>
          ) : null}
        </TravelDetailsMeasuredFlow>
      </View>

      <View
        ref={setSidebarRef}
        collapsable={false}
      >
        <TravelDetailsDeferredTransition
          testID="travel-details-sidebar-transition"
          isMobile={isMobile}
          pending={!shouldLoadSidebarSection}
          placeholder={sidebarPlaceholder}
          reserveHeight={TRAVEL_DETAILS_FOOTER_RESERVE_HEIGHT}
          runtimeFrameReady={sidebarSettle.settled}
          runtimeVisibilityReady={sidebarRuntimeVisibilityReady}
        >
          {shouldLoadSidebarSection ? (
            <Suspense fallback={sidebarPlaceholder}>
              {/* #2917: экземпляр сайдбара принадлежит одной статье. Без ключа при
                  SPA-переходе смонтированные списки получали новый `travel`, их
                  near-запрос стартовал с ключом новой статьи и тут же обрывался
                  сбросом прогрессивного гейта под неё (ERR_ABORTED в smoke). */}
              <TravelDetailsSidebarSectionLazy
                key={travel.id}
                travel={travel}
                anchors={anchors}
                canRenderHeavy={canRenderHeavy}
                onRuntimeFrameReady={onSidebarRuntimeFrameLayout}
                onFetchState={reportSidebarFetchState}
                onRuntimeVisibilityReady={handleSidebarRuntimeVisibilityLayout}
                renderNavigationAtEnd={moveNavigationToEnd ? renderMobileNavigation : undefined}
              />
            </Suspense>
          ) : null}
        </TravelDetailsDeferredTransition>
      </View>

      <View
        ref={setCommentsSectionRef}
        collapsable={false}
        {...(Platform.OS === 'web' ? { dataSet: { sectionKey: 'comments' } } : {})}
      >
        <TravelDetailsDeferredTransition
          testID="travel-details-comments-transition"
          isMobile={isMobile}
          pending={!canMountCommentsSection}
          placeholder={COMMENTS_PLACEHOLDER}
          reserveHeight={TRAVEL_DETAILS_FOOTER_RESERVE_HEIGHT}
          runtimeFrameReady={commentsSettle.settled}
        >
          {canMountCommentsSection ? (
            <Suspense fallback={COMMENTS_PLACEHOLDER}>
              <CommentsSectionLazy
                travelId={travel.id}
                lazyLoad
                autoload={shouldLoadCommentsSection}
                canLoadComments
                onRuntimeFrameReady={commentsSettle.onRuntimeFrameLayout}
              />
            </Suspense>
          ) : null}
        </TravelDetailsDeferredTransition>
      </View>

      <View collapsable={false}>
        <TravelDetailsDeferredTransition
          testID="travel-details-footer-transition"
          isMobile={isMobile}
          pending={!shouldLoadFooterSection}
          placeholder={<FooterSectionSkeleton isMobile={isMobile} />}
          reserveHeight={TRAVEL_DETAILS_FOOTER_RESERVE_HEIGHT}
          runtimeFrameReady={footerRuntimeFrameReady}
        >
          {shouldLoadFooterSection ? (
            <Suspense fallback={<FooterSectionSkeleton isMobile={isMobile} />}>
              <TravelDetailsFooterSectionLazy
                key={travel.id}
                travel={travel}
                isMobile={isMobile}
                onRuntimeFrameLayout={handleFooterRuntimeFrameLayout}
              />
            </Suspense>
          ) : null}
        </TravelDetailsDeferredTransition>
      </View>

      {/* A late Nearby response cannot insert above comments or the already
          drawn article footer. The empty host reserves no space. */}
      {moveNavigationToEnd ? <div ref={setMobileNavigationHost} data-testid="travel-details-mobile-navigation-end" /> : null}
    </>
  )
})

// Permalink alignment stays in this deferred chunk so the route chunk keeps its gzip ceiling.
// Unsuffixed import: web resolves the .web module, native resolves the no-op stub.
export { followArticlePermalink } from '@/hooks/travelArticlePermalink'
