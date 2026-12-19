import React, { Suspense, useCallback, useLayoutEffect, useRef } from 'react'
import { Platform, Text, View, useWindowDimensions, type LayoutChangeEvent, type ViewInstance } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import type { Travel } from '@/types/types'

import type { AnchorsMap } from '../TravelDetailsTypes'
import { useTravelDetailsStyles } from '../TravelDetailsStyles'
import { useThemedColors } from '@/hooks/useTheme'
import { useTravelDetailsSidebarSectionModel } from '../hooks/useTravelDetailsSidebarSectionModel'
import {
  getNavigationArrowsComponent,
  NearTravelListComponent,
  PopularTravelListComponent,
} from './travelDetailsSidebarLists'
import { getNearbyTravelsSubtitle } from '@/constants/nearby'
import { translate as i18nT } from '@/i18n'
import { TravelDetailsMeasuredFlow } from '@/components/travel/details/TravelDetailsDeferredTransition'
import { connectedDOMView } from '../travelDetailsDeferredGeometry'
import { METRICS } from '@/constants/layout'
import { NearTravelListSkeleton, PopularTravelListSkeleton, RelatedNavigationFlow } from '@/components/travel/NearTravelListSkeleton'


const SIDEBAR_CONTENT_MARGIN_STYLE = { marginTop: 8 } as const
// #2459: блок смыслового подбора живёт в своём чанке и грузится только под флагом —
// сайдбар без флага не тянет карточку подбора (и reanimated за ней) в свой бандл.
// Под флагом импорт стартует при загрузке модуля, а не при монтировании секции:
// чанк успевает раньше ответа «Рядом», и резерв сайдбара не отпускается до того,
// как запрос блока (учтён в `listsFetching`) появится в кэше.
// #2738: сборка без флага не выпускает и сам чанк — условие литералом `process.env`
// (см. aiPicksConfig). #3292: блок включает и статический слепок без службы, поэтому
// литералов два — оба Expo подставляет при сборке. Включён ли блок на самом деле,
// решает сам `AiSimilarSection` (`isAiSimilarEnabled`): повторная проверка здесь стоила
// чанку сайдбара лишних байт сверх бюджета, а при выключенном блоке секция — `null`.
const aiSimilarSectionImport =
  process.env.EXPO_PUBLIC_AI_PICKS || process.env.EXPO_PUBLIC_AI_SIMILAR_SOURCE
    ? Promise.resolve(import('@/components/aiPicks/AiSimilarSection'))
    : null
const AiSimilarSectionLazy = aiSimilarSectionImport ? React.lazy(() => aiSimilarSectionImport) : null
const LIST_FALLBACK_STYLE = { minHeight: 220 } as const

export const TravelDetailsSidebarSection: React.FC<{
  travel: Travel
  anchors: AnchorsMap
  canRenderHeavy: boolean
  onRuntimeFrameReady?: (event: { nativeEvent: { layout: { width: number; height: number } } }) => void
  onRuntimeVisibilityReady?: (event: LayoutChangeEvent) => void
  renderNavigationAtEnd?: (arrows: React.ReactNode) => React.ReactNode
}> = ({
  travel,
  anchors,
  canRenderHeavy,
  onRuntimeFrameReady,
  onRuntimeVisibilityReady,
  renderNavigationAtEnd,
}) => {
  const styles = useTravelDetailsStyles()
  const colors = useThemedColors()
  const { width } = useWindowDimensions()
  const isMobile = width < METRICS.breakpoints.tablet
  const desktopOwnsArrows = Platform.OS === 'web' && !isMobile && !renderNavigationAtEnd
  const {
    handleTravelsLoaded,
    handleNavigationEmptySettled,
    navigationEmptySettled,
    hasValidTravelId,
    listsFetching,
    nearInViewport,
    relatedTravels,
    setNearRef,
    shouldShowNavigationArrows,
  } = useTravelDetailsSidebarSectionModel({
    canRenderHeavy,
    travel,
  })
  // #4309: the Nearby chunk owns the arrows, so their component is already
  // available synchronously when the non-empty response reaches this section.
  const NavigationArrows = shouldShowNavigationArrows ? getNavigationArrowsComponent() : null
  const arrows = NavigationArrows ? (
    <View
      style={[styles.sectionContainer, styles.navigationArrowsContainer]}
      accessibilityLabel={i18nT('travel:components.travel.details.sections.TravelDetailsSidebarSection.navigatsiya_po_pohozhim_marshrutam_cbec0b95')}
      role="navigation"
    >
      <NavigationArrows currentTravel={travel} relatedTravels={relatedTravels} />
    </View>
  ) : null
  const similar = AiSimilarSectionLazy && hasValidTravelId ? (
    <Suspense fallback={null}>
      <AiSimilarSectionLazy type="travel" id={Number(travel.id)} enabled={nearInViewport} anchorRef={anchors.similar} />
    </Suspense>
  ) : null
  const runtimeFrameRef = useRef<ViewInstance>(null)
  const wasFetchingRef = useRef(false)
  // Mobile loading and loaded cards can have identical outer dimensions.
  // RN Web then has no new onLayout to report when the last request settles.
  useLayoutEffect(() => {
    const wasFetching = wasFetchingRef.current
    wasFetchingRef.current = listsFetching
    if (Platform.OS !== 'web' || !wasFetching || listsFetching || !onRuntimeFrameReady) return
    const frame = connectedDOMView(runtimeFrameRef.current)
    if (!frame) return
    const { width, height } = frame.getBoundingClientRect()
    if (width > 0 && height > 0) onRuntimeFrameReady({ nativeEvent: { layout: { width, height } } })
  }, [listsFetching, onRuntimeFrameReady])

  // Every resize of the settled sidebar frame is reported: `Рядом` may resolve
  // empty or fail, and `Популярные` settles independently, so the section
  // cannot key its reserve on a single "data arrived" event. It must not report
  // the in-flight frame though — the lists hold a fixed-height skeleton while
  // they load, which reads as a stable frame and would release the reserve
  // right before the real cards arrive.
  const handleRuntimeFrameLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const { width, height } = event.nativeEvent.layout
      if (width <= 0 || height <= 0) return
      // Loading/error/empty branches belong to the actual mounted section.
      // Their visibility does not declare the query geometry settled.
      onRuntimeVisibilityReady?.(event)
      if (listsFetching) return
      onRuntimeFrameReady?.(event)
    },
    [listsFetching, onRuntimeFrameReady, onRuntimeVisibilityReady],
  )

  return (
    <View
      ref={runtimeFrameRef}
      testID="travel-details-sidebar-runtime-frame"
      collapsable={false}
      onLayout={handleRuntimeFrameLayout}
    >
      <View
        ref={(node) => {
          // Handle both anchor ref and progressive load ref
          if (anchors.near && typeof anchors.near === 'object') {
            (anchors.near as any).current = node;
          }
          setNearRef(node);
        }}
        style={[styles.sectionContainer, styles.contentStable, styles.webDeferredSection]}
        collapsable={false}
        accessibilityLabel={i18nT('travel:components.travel.details.sections.TravelDetailsSidebarSection.ryadom_mozhno_posmotret_3f015f94')}
        accessibilityRole={Platform.OS === 'web' ? ('region' as any) : undefined}
        {...(Platform.OS === 'web' ? { dataSet: { sectionKey: 'near' } } : {})}
      >
        <View style={styles.sectionHeaderRow}>
          <Feather name="map-pin" size={18} color={colors.primaryDark} />
          <Text
            style={styles.sectionHeaderText}
            accessibilityRole={Platform.OS === 'web' ? ('heading' as any) : undefined}
            aria-level={2 as any}
          >{i18nT('travel:components.travel.details.sections.TravelDetailsSidebarSection.ryadom_mozhno_posmotret_3f015f94')}</Text>
        </View>
        <Text style={styles.sectionSubtitle}>{getNearbyTravelsSubtitle()}</Text>
        <View style={SIDEBAR_CONTENT_MARGIN_STYLE}>
          <TravelDetailsMeasuredFlow
            key={travel.id}
            testID="travel-details-near-transition"
            isMobile={isMobile}
            placeholder={hasValidTravelId ? <NearTravelListSkeleton travel={travel} /> : null}
          >
            {hasValidTravelId && (
              <View testID="travel-details-near-loaded">
                <Suspense fallback={Platform.OS === 'web' ? <NearTravelListSkeleton travel={travel} /> : <View style={LIST_FALLBACK_STYLE} />}>
                  <NearTravelListComponent
                    travel={travel}
                    onTravelsLoaded={handleTravelsLoaded}
                    {...(desktopOwnsArrows ? { onNavigationEmptySettled: handleNavigationEmptySettled } : null)}
                    showHeader={false}
                    embedded
                    fetchEnabled={nearInViewport}
                  />
                </Suspense>
              </View>
            )}
          </TravelDetailsMeasuredFlow>
        </View>
      </View>

      <View
        ref={anchors.popular}
        style={[styles.sectionContainer, styles.contentStable, styles.webDeferredSection]}
        collapsable={false}
        accessibilityLabel={i18nT('travel:components.travel.details.sections.TravelDetailsSidebarSection.populyarnye_marshruty_e9bc8e8c')}
        accessibilityRole={Platform.OS === 'web' ? ('region' as any) : undefined}
        {...(Platform.OS === 'web' ? { dataSet: { sectionKey: 'popular' } } : {})}
      >
        <View style={styles.sectionHeaderRow}>
          <Feather name="trending-up" size={18} color={colors.primaryDark} />
          <Text
            style={styles.sectionHeaderText}
            accessibilityRole={Platform.OS === 'web' ? ('heading' as any) : undefined}
            aria-level={2 as any}
          >{i18nT('travel:components.travel.details.sections.TravelDetailsSidebarSection.populyarnye_marshruty_e9bc8e8c')}</Text>
        </View>
        <Text style={styles.sectionSubtitle}>{i18nT('travel:components.travel.details.sections.TravelDetailsSidebarSection.samye_prosmatrivaemye_napravleniya_za_nedely_e8d2c61d')}</Text>
        <View style={SIDEBAR_CONTENT_MARGIN_STYLE}>
          <View testID="travel-details-popular-loaded">
            <Suspense fallback={Platform.OS === 'web' ? <PopularTravelListSkeleton /> : <View style={LIST_FALLBACK_STYLE} />}>
              <PopularTravelListComponent title={null} showHeader={false} embedded />
            </Suspense>
          </View>
        </View>
      </View>

      {/*
        #2367: стрелки по похожим маршрутам известны только из ответа «Рядом», а
        каркас их размера не знает (ряд/колонка, 0–2 карточки). Между «Рядом» и
        «Популярные» их появление сдвигало «Популярные» на 157–162 px уже после
        прокрутки к секции. Здесь, после последней секции, изменение высоты блока
        не двигает секции выше. Резерв сайдбара `100vh` меньше его каркаса и рост не
        поглощает: место под «Похожие» держит сам каркас (`SidebarSectionSkeleton`,
        #3430), а излишек после пустого ответа снимается правилом удержания
        `TravelDetailsDeferredTransition` — ниже экрана или по якорю.
        #4310: на узком web стрелки выводятся в конце статьи: поздний ответ
        не вставляет их перед нарисованными комментариями или футером.
      */}
      <RelatedNavigationFlow
        key={travel.id}
        isMobile={isMobile}
        hasValidTravelId={hasValidTravelId}
        navigationEmptySettled={navigationEmptySettled}
        similar={similar}
        arrows={arrows}
        renderNavigationAtEnd={renderNavigationAtEnd}
      />
    </View>
  )
}
