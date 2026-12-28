import React, { useMemo } from 'react'
import {
  Pressable,
  RefreshControl,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native'
import { FlashList } from '@shopify/flash-list'
// #1148: платформ-адаптер вместо прямого импорта — @gorhom/bottom-sheet и его
// reanimated-вендоры (~165 КБ transformed) не должны попадать в web-__common;
// web-резолюция отдаёт FlashList (см. TravelListPanel/nativeSheetList.web.ts).
import { BottomSheetFlatList } from './TravelListPanel/nativeSheetList'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Feather from '@expo/vector-icons/Feather'

import { Text } from '@/ui/paper'
import { SkeletonLoader } from '@/components/ui/SkeletonLoader'
import EmptyState, { type EmptyStateAction } from '@/components/ui/EmptyState'
import { useThemedColors } from '@/hooks/useTheme'

import { getStyles } from './TravelListPanel/styles'
import { useTravelItemRenderer } from './TravelListPanel/useTravelItemRenderer'
import { useWebVirtualization } from './TravelListPanel/useWebVirtualization'
import { useNearbyDensityPreference } from './TravelListPanel/nearbyDensityPreference'
import Button from '@/components/ui/Button'
import {
  buildTravelListSummaryHint,
  EMPTY_FAVORITES,
  getPlacesLabel,
  getTravelItemKey,
  IS_WEB,
  formatPlaceCountBadge,
  LIST_BOTTOM_PADDING,
} from './TravelListPanel/helpers'
import { getWebCardWidth } from './AddressListItem/utils'
import { resolveListDistanceOrigin, useNearbyPlacesOrder } from './TravelListPanel/nearbyOrder'
import { translate as i18nT } from '@/i18n'
import { normalizeRouteCorridorMeters } from '@/constants/mapDefaults'
import { useRouteStore } from '@/stores/routeStore'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { formatDistanceMeters } from '@/utils/distanceCalculator'
import { formatRadiusValue } from '@/constants/mapConfig'
import { createCategoryLabelLookup, type CategoryOption } from './categoryName'
import { qualifyMapPointCount, type MapPointCountScope } from '@/utils/mapPointCount'


export { buildTravelListSummaryHint }

type Props = {
  categoryOptions?: readonly CategoryOption[]
  travelsData: any[]
  buildRouteTo: (item: any) => void
  onSelectPlace?: (item: any) => void
  totalCount?: number
  totalScope?: MapPointCountScope
  onHideTravel?: (id: string | number) => void
  isMobile?: boolean
  isLoading?: boolean
  hasMore?: boolean
  onLoadMore?: () => void
  onRefresh?: () => void
  isRefreshing?: boolean
  onClosePanel?: () => void
  onOpenFilters?: () => void
  onExpandList?: () => void
  onResetFilters?: () => void
  onExpandRadius?: () => void
  compactPreview?: boolean
  currentRadiusKm?: string | number | null
  userLocation?: { latitude: number; longitude: number } | null
  /** Центр радиус-запроса: точка отсчёта расстояний, пока GPS неизвестен (#2776). */
  searchCenter?: { latitude: number; longitude: number } | null
  routeStart?: { latitude: number; longitude: number } | null
  routeSearchRetry?: () => void
  /** Есть только при сбое справочника категорий, без которого фильтр не сопоставить (#4820). */
  categoryDictionaryRetry?: () => void
  transportMode?: 'car' | 'bike' | 'foot'
  onToggleFavorite?: (id: string | number) => void
  favorites?: Set<string | number>
  useBottomSheetScrollable?: boolean
  showMobileSummary?: boolean
}

const TravelListPanel: React.FC<Props> = ({
  categoryOptions,
  travelsData,
  buildRouteTo,
  onSelectPlace,
  totalCount,
  totalScope,
  onHideTravel,
  isMobile = false,
  isLoading = false,
  hasMore = false,
  onLoadMore,
  onRefresh,
  isRefreshing = false,
  userLocation,
  searchCenter,
  routeStart,
  routeSearchRetry,
  categoryDictionaryRetry,
  transportMode = 'car',
  onToggleFavorite,
  favorites = EMPTY_FAVORITES,
  useBottomSheetScrollable = false,
  onClosePanel,
  onOpenFilters,
  onResetFilters,
  onExpandRadius,
  compactPreview = false,
  currentRadiusKm,
  showMobileSummary = true,
}) => {
  const corridorMeters = useRouteStore(state => normalizeRouteCorridorMeters(state.routeCorridorMeters))
  const { isConnected } = useNetworkStatus()
  const themeColors = useThemedColors()
  const { density, setDensity } = useNearbyDensityPreference()
  const allowDensity = !routeStart && !compactPreview
  const compactDensity = allowDensity && density === 'compact'
  const styles = useMemo(() => getStyles(themeColors), [themeColors])
  const { width: screenWidth } = useWindowDimensions()
  const insets = useSafeAreaInsets()

  // Нижний паддинг списка мест: на native список — отдельный скроллер внутри
  // статичного контейнера шторки, поэтому paddingBottom самой шторки до него не
  // доходит. Без запаса последняя/первая карточка упирается в нижний край и
  // выглядит срезанной. Запас = базовый + системная навигация (gesture-bar).
  const listContentStyle = useMemo(
    () =>
      IS_WEB
        ? styles.list
        : [styles.list, { paddingBottom: LIST_BOTTOM_PADDING + insets.bottom }],
    [styles.list, insets.bottom],
  )

  // #2776: расстояние у каждой карточки и порядок «ближе — выше, служебные
  // точки — после целей» (TravelListPanel/nearbyOrder.ts).
  const distanceOrigin = useMemo(
    () => resolveListDistanceOrigin(userLocation, searchCenter, routeStart),
    [userLocation, searchCenter, routeStart],
  )
  const orderedTravelsData = useNearbyPlacesOrder(travelsData, distanceOrigin, getTravelItemKey)

  const categoryLabelOf = useMemo(() => IS_WEB && categoryOptions ? createCategoryLabelLookup(categoryOptions) : undefined, [categoryOptions])
  const renderItem = useTravelItemRenderer({
    categoryLabelOf,
    styles,
    isMobile,
    compactPreview,
    compactDensity,
    buildRouteTo,
    onSelectPlace,
    onHideTravel,
    userLocation,
    distanceOrigin,
    transportMode,
    screenWidth,
    onToggleFavorite,
    favorites,
  })

  const skeletonCards = useMemo(
    () => (
      <View style={styles.skeletonContainer}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={styles.skeletonCard}>
            <SkeletonLoader width={48} height={48} borderRadius={12} />
            <View style={styles.skeletonLines}>
              <SkeletonLoader width="70%" height={14} borderRadius={4} />
              <SkeletonLoader width="45%" height={12} borderRadius={4} />
            </View>
          </View>
        ))}
      </View>
    ),
    [styles],
  )

  const visibleTravelsData = useMemo(
    () => (compactPreview ? orderedTravelsData.slice(0, 3) : orderedTravelsData),
    [compactPreview, orderedTravelsData],
  )

  const itemKeys = useMemo(
    () => visibleTravelsData.map((item: any, index: number) => compactDensity ? `compact:${getTravelItemKey(item, index)}` : getTravelItemKey(item, index)),
    [visibleTravelsData, compactDensity],
  )

  const { webWindow, webScrollHandler, recordItemHeight, setViewportHeight, setScrollRef } =
    useWebVirtualization({ itemKeys, hasMore, onLoadMore, ...(compactDensity ? { estimatedItemHeight: 66 } : {}) })

  const footer = useMemo(() => {
    if (compactPreview) return null
    if (isLoading) return skeletonCards
    if (!hasMore && !routeStart) return <Text style={styles.endText}>{i18nT('map:components.MapPage.TravelListPanel.eto_vse_mesta_poblizosti_202d27f3')}</Text>
    return null
  }, [compactPreview, hasMore, isLoading, routeStart, skeletonCards, styles.endText])

  // Карточки списка имеют детерминированную ширину: на web — getWebCardWidth
  // (capped, центрируется), на native растягиваются на всю ширину минус
  // marginHorizontal:8. Шапку «Места рядом» приводим к ТОЙ ЖЕ ширине, иначе
  // полноширинная шапка выглядела как первая карточка иной ширины, чем
  // последующие (узкие, центрированные) карточки.
  const headerWidthStyle = useMemo(
    () =>
      IS_WEB
        ? { width: getWebCardWidth(screenWidth), alignSelf: 'center' as const }
        : { marginHorizontal: 8 },
    [screenWidth],
  )

  const listHeader = useMemo(() => {
    if ((!isMobile && !routeStart) || !travelsData.length) return null
    if (compactPreview) return null
    if (!showMobileSummary) return null

    const displayCount = totalCount ?? travelsData.length
    const placesCountLabel = formatPlaceCountBadge(displayCount)
    const placesWord = getPlacesLabel(displayCount)
    const hasRadiusContext =
      currentRadiusKm != null && String(currentRadiusKm).trim() !== ''

    return (
      <View
        pointerEvents={IS_WEB ? 'box-none' : 'auto'}
        style={[styles.listHeaderCard, headerWidthStyle]}
        testID="travel-list-mobile-summary"
      >
        <View style={styles.listHeaderTitleRow}>
          <Text pointerEvents="none" style={styles.listHeaderTitle}>
            {routeStart ? i18nT('map:routeList.title') : i18nT('map:components.MapPage.TravelListPanel.mesta_ryadom_a41e7282')}</Text>
          <View pointerEvents="none" style={styles.listHeaderCountChip}>
            <Text style={styles.listHeaderCountChipText}>
              {qualifyMapPointCount(routeStart ? (isConnected ? i18nT('map:routeList.corridorSummary', { countLabel: placesCountLabel, placesWord, corridor: formatDistanceMeters(corridorMeters, { integerFromKm: 1 }) }) : `${placesCountLabel} ${placesWord}`) : hasRadiusContext ? i18nT('map:components.MapPage.TravelListPanel.value1_km_ff41a766', { value1: placesCountLabel, value2: placesWord, value3: formatRadiusValue(currentRadiusKm) }) : `${placesCountLabel} ${placesWord}`, totalScope ?? (totalCount == null ? 'loaded' : 'radius'))}
            </Text>
          </View>
          {onOpenFilters && (
            <Pressable
              testID="travel-list-open-filters"
              onPress={onOpenFilters}
              accessibilityRole="button"
              accessibilityLabel={i18nT('map:components.MapPage.TravelListPanel.otkryt_filtry_cc6114eb')}
              hitSlop={8}
              style={({ pressed }) => [
                styles.filtersIconButton,
                pressed && styles.filtersIconButtonPressed,
              ]}
            >
              <Feather name="sliders" size={18} color={themeColors.primary} />
            </Pressable>
          )}
        </View>

        <Text pointerEvents="none" style={styles.listHeaderHint}>
          {i18nT('map:components.MapPage.TravelListPanel.nazhmite_na_kartochku_chtoby_sfokusirovat_ka_9ec94a60')}</Text>
      </View>
    )
  }, [compactPreview, corridorMeters, currentRadiusKm, routeStart, headerWidthStyle, isConnected, isMobile, onOpenFilters, showMobileSummary, styles, themeColors, totalCount, totalScope, travelsData.length])

  const densityControl = allowDensity && travelsData.length > 0 ? (
    <View style={[headerWidthStyle, { marginBottom: 6, alignItems: 'flex-start' }]}>
      <Button size="sm" variant="outline"
        label={compactDensity ? i18nT('map:nearbyDensity.photos') : i18nT('map:nearbyDensity.compact')}
        onPress={() => { void setDensity(compactDensity ? 'photos' : 'compact') }}
        testID="nearby-density-toggle" />
    </View>
  ) : null

  const refreshControl = useMemo(
    () =>
      onRefresh ? (
        <RefreshControl
          refreshing={isRefreshing}
          onRefresh={onRefresh}
          tintColor={themeColors.primary}
          colors={[themeColors.primary]}
        />
      ) : undefined,
    [onRefresh, isRefreshing, themeColors.primary],
  )

  if (!travelsData || travelsData.length === 0) {
    if (isLoading) return skeletonCards
    if (routeStart && routeSearchRetry) return (
      <EmptyState density="compact" variant="error" icon="map-pin" testID="travel-list-route-search-error"
        title={i18nT('map:placeSearch.error')}
        action={{ label: i18nT('map:placeSearch.retry'), onPress: routeSearchRetry, testID: 'travel-list-route-search-retry' }} />
    )
    if (categoryDictionaryRetry) return (
      <EmptyState density="compact" variant="error" icon="map-pin" testID="travel-list-category-dictionary-error"
        title={i18nT('map:categoryDictionary.error')}
        action={{ label: i18nT('map:categoryDictionary.retry'), onPress: categoryDictionaryRetry, testID: 'travel-list-category-dictionary-retry' }} />
    )
    const moreActions: EmptyStateAction[] = []
    if (onOpenFilters) {
      moreActions.push({
        label: i18nT('map:components.MapPage.TravelListPanel.EmptyState.izmenit_filtry_f89a6d6d'),
        onPress: onOpenFilters,
        testID: 'empty-open-filters',
      })
    }
    if (onClosePanel) {
      moreActions.push({
        label: i18nT('map:components.MapPage.TravelListPanel.EmptyState.vernutsya_na_kartu_59eb3e35'),
        onPress: onClosePanel,
        testID: 'empty-back-to-map',
      })
    }
    const hasActions = Boolean((!routeStart && onExpandRadius) || onResetFilters || moreActions.length > 0)
    return (
      <EmptyState
        density="compact"
        variant="empty"
        icon="map-pin"
        testID="travel-list-empty"
        title={i18nT('map:components.MapPage.TravelListPanel.EmptyState.nichego_ne_nashlos_3ea759ca')}
        description={
          hasActions
            ? i18nT('map:components.MapPage.TravelListPanel.EmptyState.v_etoy_oblasti_net_mest_po_tekuschim_filtram_e47649dc')
            : i18nT('map:components.MapPage.TravelListPanel.EmptyState.v_etoy_oblasti_net_mest_po_tekuschim_filtram_4a50e9a9')
        }
        action={
          !routeStart && onExpandRadius
            ? {
                label: i18nT('map:components.MapPage.TravelListPanel.EmptyState.uvelichit_radius_poiska_527c2df0'),
                onPress: onExpandRadius,
                testID: 'empty-expand-radius',
              }
            : undefined
        }
        secondaryAction={
          onResetFilters
            ? {
                label: i18nT('map:components.MapPage.TravelListPanel.EmptyState.sbrosit_filtry_9441f9e4'),
                onPress: onResetFilters,
                testID: 'empty-reset-filters',
              }
            : undefined
        }
        moreActions={moreActions}
      />
    )
  }

  if (IS_WEB) {
    const { startIndex, endIndex, topSpacerHeight, bottomSpacerHeight } = webWindow
    return (
      <ScrollView
        ref={setScrollRef}
        style={styles.webScrollView}
        contentContainerStyle={styles.list}
        onLayout={(e) => setViewportHeight(e.nativeEvent.layout.height)}
        onScroll={webScrollHandler}
        scrollEventThrottle={32}
        refreshControl={refreshControl}
      >
        {listHeader}
        {densityControl}
        {topSpacerHeight > 0 && <View style={{ height: topSpacerHeight }} />}
        {visibleTravelsData.slice(startIndex, endIndex).map((item: any, i: number) => {
          // Абсолютный индекс по visibleTravelsData — чтобы ключ совпадал с
          // itemKeys[absoluteIndex] (см. webWindow/recordItemHeight).
          const key = itemKeys[startIndex + i]
          return (
            <View
              key={key}
              onLayout={(e) => recordItemHeight(key, e.nativeEvent.layout.height)}
            >
              {renderItem({ item })}
            </View>
          )
        })}
        {bottomSpacerHeight > 0 && <View style={{ height: bottomSpacerHeight }} />}
        {footer}
      </ScrollView>
    )
  }

  const NativeListComponent = useBottomSheetScrollable ? BottomSheetFlatList : FlashList

  return (
    <NativeListComponent
      data={visibleTravelsData}
      keyExtractor={getTravelItemKey}
      renderItem={renderItem}
      style={styles.nativeList}
      contentContainerStyle={listContentStyle}
      {...(useBottomSheetScrollable ? null : ({ estimatedItemSize: compactDensity ? 66 : isMobile ? 280 : 300 } as any))}
      onEndReachedThreshold={compactPreview ? undefined : 0.5}
      onEndReached={compactPreview ? undefined : onLoadMore && hasMore ? onLoadMore : undefined}
      ListHeaderComponent={densityControl ? <>{listHeader}{densityControl}</> : listHeader}
      ListFooterComponent={footer}
      drawDistance={isMobile ? 500 : 800}
      refreshControl={!compactPreview ? refreshControl : undefined}
    />
  )
}

export default React.memo(TravelListPanel)
