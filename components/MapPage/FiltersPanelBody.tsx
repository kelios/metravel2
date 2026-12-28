import type { MapRadiusCategoryFacets } from '@/utils/mapRadiusCategoryFacets'
import type { MapCitySelection, MapPlaceSearchFeedback, MapRouteSearchFeedback } from '@/types/mapUi'
import React, { Suspense, useMemo } from 'react'
import { Platform, ScrollView, Text, View } from 'react-native'

import { QuickRecommendations } from '@/components/MapPage/QuickRecommendations'
import FiltersPanelRadiusSection from '@/components/MapPage/FiltersPanelRadiusSection'
import FiltersPanelRouteSection from '@/components/MapPage/FiltersPanelRouteSection'
import type { RouteAddressDrafts } from '@/components/MapPage/RouteBuilder'
import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { createCategoryLabelLookup, getCategoryName, type CategoryOption } from '@/components/MapPage/categoryName'
import type { RoutePoint } from '@/types/route'
import { useFilterNearby, useFilterMetrics, type MapRouteAddressSelect } from '@/context/MapFiltersContext'
import type { ThemedColors } from '@/hooks/useTheme'
import type { MapUiApi } from '@/types/mapUi'
import { getNextRadiusOption, shouldShowMapEmptyState } from '@/components/MapPage/mapEmptyState'
import { translate as i18nT } from '@/i18n'
import { formatRadiusValue } from '@/constants/mapConfig'


const MOBILE_QUICK_CHIPS_LIMIT = 2
const RECOMMENDATIONS_MAX_ITEMS = 3

// #2887: строка «Опишите, что ищете» — отложенный чанк по литеральному флагу (#2738, как
// `TravelWizardStepExtras` и `RouteBuilder`): без `EXPO_PUBLIC_AI_PICKS` в сборке нет ни
// строки, ни `api/aiMapIntent`, а панель фильтров не делает запросов к `/ai/*`.
type MapIntentRowProps = import('@/components/MapPage/MapIntentRow').MapIntentRowProps
type MapIntentRowModule = { default: React.ComponentType<MapIntentRowProps> }
const EmptyMapIntentRow: React.ComponentType<MapIntentRowProps> = () => null
const MapIntentRow = React.lazy<React.ComponentType<MapIntentRowProps>>(
  () =>
    (process.env.EXPO_PUBLIC_AI_PICKS
      ? import('@/components/MapPage/MapIntentRow')
      : Promise.resolve({ default: EmptyMapIntentRow })) as Promise<MapIntentRowModule>,
)

interface FiltersPanelBodyProps {
  ScrollComponent?: React.ElementType
  colors: ThemedColors
  styles: any
  mode: 'radius' | 'route'
  filters: {
    categories: CategoryOption[]
    staleUrlCategoryIds?: string[]
    retryCategoryDictionary?: () => void
    categoryTravelAddress: CategoryOption[]
    radius: { id: string; name: string }[]
    address: string
  }
  filterValue: {
    categories: CategoryOption[]
    categoryTravelAddress: CategoryOption[]
    radius: string
    address: string
    searchQuery?: string
  }
  travelsData: { categoryName?: string; name?: string; address?: string }[]
  filteredTravelsData?: { categoryName?: string; name?: string; address?: string }[]
  resultsTotal?: number
  categoryFacets?: MapRadiusCategoryFacets
  placeSearch?: MapPlaceSearchFeedback
  selectDepartureCity?: (city: MapCitySelection) => void
  overlayOptions?: { id: string; title: string }[]
  enabledOverlays?: Record<string, boolean>
  onOverlayToggle?: (id: string, enabled: boolean) => void
  onResetOverlays?: () => void
  mapUiApi?: MapUiApi | null
  isMobile: boolean
  totalPoints: number
  isBusy?: boolean
  hasFilters: boolean
  canBuildRoute: boolean
  onFilterChange: (field: string, value: any) => void
  onReset: () => void
  onOpenList?: () => void
  transportMode: 'car' | 'bike' | 'foot'
  setTransportMode: (mode: 'car' | 'bike' | 'foot') => void
  startAddress: string
  endAddress: string
  routingLoading?: boolean
  routingError?: string | boolean | null
  routeSearch?: MapRouteSearchFeedback
  routePoints: RoutePoint[]
  onRemoveRoutePoint: (id: string) => void
  onClearRoute?: () => void
  swapStartEnd?: () => void
  onRetryRoute?: () => void
  onAddressSelect?: MapRouteAddressSelect
  onAddressClear?: (isStart: boolean) => void
  addressDrafts?: RouteAddressDrafts
}

const NearbyRecommendations = React.memo(function NearbyRecommendations({
  styles, travelsData, transportMode, noPointsInRadius, radius,
}: Pick<FiltersPanelBodyProps, 'styles' | 'travelsData' | 'transportMode'> & {
  noPointsInRadius: boolean; radius: string
}) {
  const { userLocation, onPlaceSelect } = useFilterNearby()
  if (!userLocation || !onPlaceSelect) return null
  return (
    <View style={styles.sectionCard} testID="filters-block-recommendations">
      <View style={styles.blockHeader}>
        <Text style={styles.blockTitle}>
          {noPointsInRadius ? i18nT('map:components.MapPage.FiltersPanelBody.poprobuyte_ryadom_s_vami_d54afec3') : i18nT('map:components.MapPage.FiltersPanelBody.ryadom_s_vami_21c39476')}
        </Text>
        <Text style={styles.blockHint}>
          {noPointsInRadius
            ? i18nT('map:components.MapPage.FiltersPanelBody.esli_v_tekuschih_filtrah_pusto_pokazhem_bliz_13375bde')
            : i18nT('map:components.MapPage.FiltersPanelBody.blizhayshie_tochki_v_tekuschem_radiuse_41544dd3')}
        </Text>
      </View>
      <QuickRecommendations
        places={travelsData}
        userLocation={userLocation}
        transportMode={transportMode}
        onPlaceSelect={onPlaceSelect}
        maxItems={RECOMMENDATIONS_MAX_ITEMS}
        radiusKm={
          noPointsInRadius
            ? undefined
            : radius
              ? Number(radius)
              : undefined
        }
      />
    </View>
  )
})

const ConnectedRouteSection = React.memo(function ConnectedRouteSection(
  props: Omit<React.ComponentProps<typeof FiltersPanelRouteSection>, keyof ReturnType<typeof useFilterMetrics>>,
) {
  const metrics = useFilterMetrics()
  return <FiltersPanelRouteSection {...props} {...metrics} />
})

const FiltersPanelBody: React.FC<FiltersPanelBodyProps> = ({
  ScrollComponent = ScrollView,
  colors,
  styles,
  mode,
  filters,
  filterValue,
  travelsData,
  filteredTravelsData = [],
  resultsTotal,
  categoryFacets,
  placeSearch,
  selectDepartureCity,
  isMobile,
  totalPoints,
  isBusy,
  hasFilters,
  onFilterChange,
  onReset,
  transportMode,
  setTransportMode,
  startAddress,
  endAddress,
  routingLoading,
  routingError,
  routeSearch,
  routePoints,
  onRemoveRoutePoint,
  onClearRoute,
  swapStartEnd,
  onRetryRoute,
  onAddressSelect,
  onAddressClear,
  addressDrafts,
  mapUiApi,
  enabledOverlays,
  onOverlayToggle,
}) => {
  // Сводка показывает подпись на языке интерфейса (#3864); выбор хранит русский ключ.
  const selectedCategoryNames = useMemo(() => {
    const labelOf = createCategoryLabelLookup(filters.categoryTravelAddress)
    return (Array.isArray(filterValue.categoryTravelAddress) ? filterValue.categoryTravelAddress : [])
      .map(getCategoryName)
      .filter(Boolean)
      .filter(name => !filters.staleUrlCategoryIds?.includes(name))
      .map(labelOf)
  }, [filterValue.categoryTravelAddress, filters.categoryTravelAddress, filters.staleUrlCategoryIds])

  // Расчёт вынесен в общий mapEmptyState: ту же логику переиспользует плашка
  // empty-state на самой карте (MapEmptyStateToast) при закрытой панели.
  const nextRadiusOption = useMemo(
    () => getNextRadiusOption(filters.radius, filterValue.radius),
    [filterValue.radius, filters.radius],
  )

  const dictionaryRetry = mode === 'radius' ? filters.retryCategoryDictionary : undefined
  const noPointsInRadius = mode === 'radius' && totalPoints === 0 && !dictionaryRetry
  const showEmptyState = !placeSearch?.status && !dictionaryRetry && shouldShowMapEmptyState({ mode, totalPoints, isBusy })

  const mobileQuickChips = useMemo(() => {
    if (!isMobile || mode !== 'radius') return []
    // #232 — чип «Поиск: <запрос>» НЕ добавляем: он дублировал содержимое
    // самого поля поиска (FiltersPanelRadiusSection). Оставляем только сводку
    // категорий, которой нет во входе поиска.
    const chips: string[] = []
    if (selectedCategoryNames.length > 0) {
      chips.push(
        selectedCategoryNames.length === 1
          ? selectedCategoryNames[0]
          : i18nT('map:components.MapPage.FiltersPanelBody.kategoriy_value1_c714bf80', { value1: selectedCategoryNames.length }),
      )
    }
    return chips.slice(0, MOBILE_QUICK_CHIPS_LIMIT)
  }, [isMobile, mode, selectedCategoryNames])

  const showMobileQuickRow = isMobile && mode === 'radius' && mobileQuickChips.length > 0

  return (
    <ScrollComponent
      testID="filters-panel-scroll"
      style={styles.content}
      showsVerticalScrollIndicator={Platform.OS !== 'web'}
      contentContainerStyle={styles.contentContainer}
      keyboardShouldPersistTaps="handled"
      nestedScrollEnabled
    >
      {mode === 'radius' && filters.staleUrlCategoryIds?.map(id => (
        <View key={id} testID="map-stale-url-category">
          <Text accessibilityLiveRegion="polite" style={styles.sectionHint}>
            {i18nT('map:staleUrlCategory.notice', { id })}
          </Text>
          <Button variant="outline" label={i18nT('map:staleUrlCategory.remove', { id })}
            onPress={() => onFilterChange('categoryTravelAddress', filterValue.categoryTravelAddress.map(getCategoryName).filter(name => name !== id))} />
        </View>
      ))}
      {dictionaryRetry && (
        <View testID="map-category-dictionary-error">
          <Text accessibilityLiveRegion="polite" style={styles.sectionHint}>
            {i18nT('map:categoryDictionary.error')}
          </Text>
          <Button variant="outline" label={i18nT('map:categoryDictionary.retry')} onPress={dictionaryRetry} />
        </View>
      )}
      {showMobileQuickRow && (
        <View testID="filters-mobile-context">
          <View style={styles.mobileFiltersQuickRow} testID="filters-mobile-quick-row">
            <View style={styles.mobileFiltersQuickChips}>
              {mobileQuickChips.map((chip) => (
                <View key={chip} style={styles.mobileFiltersQuickChip}>
                  <Text style={styles.mobileFiltersQuickChipText} numberOfLines={1}>
                    {chip}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        </View>
      )}

      <View style={styles.sectionCard} testID="filters-block-main">
        {mode === 'radius' ? (
          <Suspense fallback={null}>
            <MapIntentRow
              filterValue={filterValue}
              onFilterChange={onFilterChange}
              mapUiApi={mapUiApi}
              enabledOverlays={enabledOverlays}
              onOverlayToggle={onOverlayToggle}
            />
          </Suspense>
        ) : null}
        {mode === 'radius' ? (
          <FiltersPanelRadiusSection
            colors={colors}
            styles={styles}
            isMobile={isMobile}
            filters={filters}
            filterValue={filterValue}
            travelsData={travelsData}
            filteredTravelsData={filteredTravelsData}
            resultsTotal={resultsTotal}
            categoryFacets={categoryFacets}
            placeSearch={placeSearch}
            selectDepartureCity={selectDepartureCity}
            onFilterChange={onFilterChange}
          />
        ) : (
          <ConnectedRouteSection
            colors={colors}
            styles={styles}
            isMobile={isMobile}
            mode={mode}
            transportMode={transportMode}
            setTransportMode={setTransportMode}
            startAddress={startAddress}
            endAddress={endAddress}
            routingLoading={routingLoading}
            routingError={routingError}
            routeSearch={routeSearch}
            routePoints={routePoints}
            onRemoveRoutePoint={onRemoveRoutePoint}
            onClearRoute={onClearRoute}
            swapStartEnd={swapStartEnd}
            onRetryRoute={onRetryRoute}
            onAddressSelect={onAddressSelect}
            onAddressClear={onAddressClear}
            addressDrafts={addressDrafts}
          />
        )}
      </View>

      {showEmptyState && (
        <View style={styles.noPointsToast} testID="filters-empty-state">
          <Text style={styles.noPointsTitle}>{i18nT('map:components.MapPage.FiltersPanelBody.nichego_ne_nashlos_a38e60b7')}</Text>
          <Text style={styles.noPointsSubtitle}>
            {i18nT('map:components.MapPage.FiltersPanelBody.poprobuyte_uvelichit_radius_ili_sbrosit_filt_bb8091db')}</Text>
          <ButtonGroup style={styles.noPointsActions}>
            {hasFilters && (
              <Button
                label={i18nT('map:components.MapPage.FiltersPanelBody.sbrosit_vse_edfb5473')}
                onPress={onReset}
                accessibilityLabel={i18nT('map:components.MapPage.FiltersPanelBody.sbrosit_filtry_f14ca19f')}
                variant="outline"
                style={styles.ctaButton}
              />
            )}
            {nextRadiusOption && (
              <Button
                label={i18nT('map:components.MapPage.FiltersPanelBody.uvelichit_do_value1_km_edbb1aa6', { value1: formatRadiusValue(nextRadiusOption.name) })}
                onPress={() => onFilterChange('radius', nextRadiusOption.id)}
                accessibilityLabel={i18nT('map:components.MapPage.FiltersPanelBody.uvelichit_radius_do_value1_kilometrov_92dd77b0', { value1: formatRadiusValue(nextRadiusOption.name) })}
                style={styles.ctaButton}
              />
            )}
          </ButtonGroup>
        </View>
      )}

      {/* Слои/настройки карты в панель не встраиваем ни на мобиле, ни на десктопе:
          они доступны через плавающую иконку «Слои» на самой карте (мобильный
          верхний тулбар / десктопный floating-control), чтобы не дублировать
          контролы оверлеев в двух местах. */}

      {mode === 'radius' && (
        <NearbyRecommendations styles={styles} travelsData={travelsData} transportMode={transportMode}
          noPointsInRadius={noPointsInRadius} radius={filterValue.radius} />
      )}
    </ScrollComponent>
  )
}

export default React.memo(FiltersPanelBody)
