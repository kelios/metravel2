import { radiusCategoryCount, type MapRadiusCategoryFacets } from '@/utils/mapRadiusCategoryFacets'
import type { MapCitySelection, MapPlaceSearchFeedback } from '@/types/mapUi'
import React, { useCallback, useMemo, useRef, useState } from 'react'
import { Pressable, Text, View, type TextInputInstance } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import MapSearchInput from '@/components/MapPage/MapSearchInput'
import Chip from '@/components/ui/Chip'
import LinkPressable from '@/components/ui/LinkPressable'
import CatalogEntryLinks from '@/components/listTravel/CatalogEntryLinks'
import MapCitySearchRecovery from './MapCitySearchRecovery'
import { formatRadiusLabel } from '@/constants/mapConfig'
import type { ThemedColors } from '@/hooks/useTheme'
import { DESIGN_TOKENS } from '@/constants/designSystem'

import { CATEGORY_ICONS } from './mapCategoryIcons'
import { getNextRadiusOption } from './mapEmptyState'
import { getCategoryLabel, getCategoryName, type CategoryOption } from '@/components/MapPage/categoryName'
import { createCollator, translate as i18nT, translatePlural } from '@/i18n'
import { resolveMapCategorySelection } from '@/utils/mapCategorySelection'
import DepartureOriginPicker from '@/components/listTravel/DepartureOriginPicker'
import { recoverWebFocus } from '@/utils/webFocusRecovery'
import { useMapPanelStore } from '@/stores/mapPanelStore'


const COLLAPSED_UNSELECTED_LIMIT = 8
const PLACE_SEARCH_STATUS_LABEL = {
  pending: () => i18nT('map:placeSearch.pending'),
  empty: () => i18nT('map:placeSearch.empty'),
  error: () => i18nT('map:placeSearch.error'),
  offline: () => i18nT('map:placeSearch.offline'),
}

interface FiltersPanelRadiusSectionProps {
  colors: ThemedColors
  styles: any
  isMobile: boolean
  filters: {
    categories: CategoryOption[]
    staleUrlCategoryIds?: string[]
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
  /** #3567: выбор «Откуда едем» экраном карты (web и native). */
  selectDepartureCity?: (city: MapCitySelection) => void
  onFilterChange: (field: string, value: any) => void
}

const FiltersPanelRadiusSection: React.FC<FiltersPanelRadiusSectionProps> = ({
  colors,
  styles,
  isMobile,
  filters,
  filterValue,
  travelsData,
  filteredTravelsData = [],
  resultsTotal,
  categoryFacets,
  placeSearch,
  selectDepartureCity,
  onFilterChange,
}) => {
  const categoryCollator = useMemo(() => createCollator(), [])
  const safeOnFilterChange = useCallback(
    (field: string, value: any) => {
      if (typeof onFilterChange === 'function') onFilterChange(field, value)
    },
    [onFilterChange],
  )

  const travelCategoriesCount = useMemo(() => {
    const count: Record<string, number> = {}
    const dataset = Array.isArray(travelsData) ? travelsData : []
    for (const travel of dataset) {
      if (!travel.categoryName) continue
      new Set(travel.categoryName
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean))
        .forEach((categoryName) => {
          count[categoryName] = (count[categoryName] || 0) + 1
        })
    }
    return count
  }, [travelsData])

  const selectedCategoryValues = useMemo(() => {
    const dictionary = (Array.isArray(filters.categoryTravelAddress) ? filters.categoryTravelAddress : []).map((category) => ({
      id: typeof category === 'object' && category !== null ? category.id ?? getCategoryName(category) : category,
      name: getCategoryName(category),
    }))
    return resolveMapCategorySelection(
      (Array.isArray(filterValue.categoryTravelAddress) ? filterValue.categoryTravelAddress : []).map(getCategoryName), dictionary,
    ).tokens
  }, [filterValue.categoryTravelAddress, filters.categoryTravelAddress])

  const categoryOptions = useMemo(() => {
    const resolved =
      Array.isArray(filters.categoryTravelAddress) && filters.categoryTravelAddress.length > 0
        ? filters.categoryTravelAddress
        : Object.keys(travelCategoriesCount)
            .sort((left, right) => categoryCollator.compare(left, right))
            .map((name) => ({ id: name, name }))

    const options = resolved
      .map((category) => {
        const name = getCategoryName(category)
        if (!name || filters.staleUrlCategoryIds?.includes(name)) return null
        const id =
          typeof category === 'object' && category !== null && 'id' in category
            ? (category as { id?: string | number }).id || name
            : name
        return { id, value: name, label: getCategoryLabel(category), count: radiusCategoryCount(categoryFacets, id, travelCategoriesCount[name] || 0) }
      })
      .filter(
        (category): category is { id: string | number; value: string; label: string; count: number | undefined } =>
          category !== null,
      )
    // Pending/unknown URL selections remain visible and removable even when
    // the dictionary is loading, empty or unavailable.
    const known = new Set(options.map((category) => category.value.toLowerCase()))
    selectedCategoryValues.forEach((name) => {
      if (filters.staleUrlCategoryIds?.includes(name) || known.has(name.toLowerCase())) return
      known.add(name.toLowerCase())
      options.push({ id: name, value: name, label: name, count: radiusCategoryCount(categoryFacets, name, travelCategoriesCount[name] || 0) })
    })
    return options
  }, [categoryCollator, filters.categoryTravelAddress, filters.staleUrlCategoryIds, selectedCategoryValues, travelCategoriesCount, categoryFacets])

  const [categoriesExpanded, setCategoriesExpanded] = useState(false)
  const [categoryQuery, setCategoryQuery] = useState('')

  const selectedCategoriesCount = selectedCategoryValues.filter(name => !filters.staleUrlCategoryIds?.includes(name)).length

  const orderedCategories = useMemo(() => {
    const selectedSet = new Set(selectedCategoryValues)
    const selected = categoryOptions.filter((category) => selectedSet.has(category.value))
    const unselected = categoryOptions
      .filter((category) => !selectedSet.has(category.value))
      .sort((left, right) => {
        if (right.count !== left.count) return (right.count ?? -1) - (left.count ?? -1)
        return categoryCollator.compare(left.label, right.label)
      })
    return { selected, unselected }
  }, [categoryCollator, categoryOptions, selectedCategoryValues])

  // The tag search only filters the *unselected* pool: selected chips stay pinned
  // on top so they can be unset without clearing the query first.
  const normalizedCategoryQuery = categoryQuery.trim().toLocaleLowerCase()
  const isCategorySearchActive = normalizedCategoryQuery.length > 0
  const matchedUnselected = useMemo(() => {
    if (!normalizedCategoryQuery) return orderedCategories.unselected
    // Ищем и по подписи на языке интерфейса, и по исходному ключу (#3864).
    return orderedCategories.unselected.filter((category) =>
      category.label.toLocaleLowerCase().includes(normalizedCategoryQuery)
      || category.value.toLocaleLowerCase().includes(normalizedCategoryQuery),
    )
  }, [normalizedCategoryQuery, orderedCategories.unselected])

  const hiddenUnselectedCount = Math.max(
    0,
    matchedUnselected.length - COLLAPSED_UNSELECTED_LIMIT,
  )
  // While searching we show every match and hide the toggle — otherwise the
  // collapse would silently cut search results at 8.
  const canCollapse = !isCategorySearchActive && hiddenUnselectedCount > 0
  const visibleUnselected =
    canCollapse && !categoriesExpanded
      ? matchedUnselected.slice(0, COLLAPSED_UNSELECTED_LIMIT)
      : matchedUnselected
  const visibleCategories = [...orderedCategories.selected, ...visibleUnselected]
  const showCategorySearch = categoryOptions.length > COLLAPSED_UNSELECTED_LIMIT
  const showNoTagMatches = isCategorySearchActive && matchedUnselected.length === 0

  const searchQueryValue = String(filterValue.searchQuery || '')
  const openDepartureOriginEditor = useMapPanelStore(state => state.pendingDepartureOriginEditor)
  const consumeDepartureOriginEditor = useMapPanelStore(state => state.consumeDepartureOriginEditor)
  const placeSearchInputRef = useRef<TextInputInstance>(null)
  const selectCity = placeSearch?.selectCity
  const requestCitySearchFocusRecovery = useCallback(() => {
    if (typeof document !== 'undefined') {
      requestAnimationFrame(() => { recoverWebFocus(placeSearchInputRef.current) })
    }
  }, [])
  const handleCitySelect = useCallback((city: MapCitySelection) => {
    selectCity?.(city)
    requestCitySearchFocusRecovery()
  }, [requestCitySearchFocusRecovery, selectCity])
  const searchStatus = placeSearch?.status
  const widerRadius = searchStatus === 'empty' ? getNextRadiusOption(filters.radius, filterValue.radius) : null

  const handleSearchChange = useCallback(
    (value: string) => safeOnFilterChange('searchQuery', value),
    [safeOnFilterChange],
  )

  const handleCategoryToggle = useCallback(
    (categoryName: string) => {
      const nextValues = selectedCategoryValues.includes(categoryName)
        ? selectedCategoryValues.filter((c) => c !== categoryName)
        : [...selectedCategoryValues, categoryName]
      safeOnFilterChange('categoryTravelAddress', nextValues)
    },
    [safeOnFilterChange, selectedCategoryValues],
  )

  return (
    <>
      <View style={styles.lightStepBlock}>
        {/* #3567: «Откуда едем» — отдельное от «Что ищем» условие, общее с
            каталогом. Выбор идёт через экран карты на любой платформе: он
            снимает текст, ручные якоря и переводит вид на город. */}
        <DepartureOriginPicker
          onChoose={selectDepartureCity}
          openRequested={openDepartureOriginEditor}
          onOpenRequestHandled={consumeDepartureOriginEditor}
          fadeColor={colors.surface}
        />
        <MapSearchInput
          value={searchQueryValue}
          focusTargetRef={placeSearchInputRef}
          onChange={handleSearchChange}
          placeholder={i18nT('map:components.MapPage.FiltersPanelRadiusSection.nayti_mesto_po_nazvaniyu_0071d123')}
          resultsCount={
            searchQueryValue && (!placeSearch || searchStatus === 'found')
              ? (typeof resultsTotal === 'number' ? resultsTotal : filteredTravelsData.length)
              : undefined
          }
          autoFocusOnSignal={isMobile}
        />
        {placeSearch && (
          <Text style={styles.sectionHint} testID="map-place-search-scope">
            {i18nT('map:placeSearch.scope', { scope: placeSearch.scope })}
          </Text>
        )}
        {searchStatus && searchStatus !== 'found' && (
          <View>
            <Text accessibilityLiveRegion="polite" style={styles.sectionHint} testID="map-place-search-status">
              {PLACE_SEARCH_STATUS_LABEL[searchStatus]()}
            </Text>
            {searchStatus === 'error' && placeSearch && (
              <Chip label={i18nT('map:placeSearch.retry')} onPress={placeSearch.retry} />
            )}
            {searchStatus === 'empty' && widerRadius && (
              <Chip
                testID="map-place-search-expand-radius"
                label={i18nT('map:placeSearch.expand', { distance: formatRadiusLabel(widerRadius.id) })}
                onPress={() => safeOnFilterChange('radius', widerRadius.id)}
              />
            )}
          </View>
        )}
        {selectCity && (
          <MapCitySearchRecovery
            query={searchQueryValue}
            enabled={searchStatus === 'empty'}
            onSelect={handleCitySelect}
            onSearchStarted={requestCitySearchFocusRecovery}
            hintStyle={styles.sectionHint}
          />
        )}
        <CatalogEntryLinks current="map" />
        <LinkPressable href="/quests/map" testID="map-quests-map-link" style={{ minHeight: DESIGN_TOKENS.touchTarget.minHeight, justifyContent: 'center' }}>
          <Text style={[styles.sectionHint, { color: colors.primaryText }]}>{i18nT('map:placeSearch.questsMap')}</Text>
        </LinkPressable>
      </View>

      {/* Радиус вынесен в плавающую иконку на карте (десктоп) и в верхний тулбар
          (мобайл) — пресеты радиуса здесь больше не дублируем. */}

      <View style={styles.lightStepBlock}>
        <View style={styles.lightStepHeader}>
          <Feather name="map-pin" size={16} color={colors.primaryDark} />
          <Text style={styles.lightStepTitle}>{i18nT('map:components.MapPage.FiltersPanelRadiusSection.chto_posmotret_0ad809aa')}</Text>
          {selectedCategoriesCount > 0 && (
            <Text style={styles.lightStepBadge}>{selectedCategoriesCount}</Text>
          )}
        </View>
        {!isMobile && <Text style={styles.sectionHint}>{i18nT('map:components.MapPage.FiltersPanelRadiusSection.utochnite_tip_mest_f710a5c5')}</Text>}
        <Text style={styles.sectionHint} testID="category-count-scope">
          {categoryFacets !== undefined ? i18nT('map:categoryFacets.fullRadius') : i18nT('map:components.MapPage.FiltersPanelRadiusSection.loadedPointCounts')}
        </Text>

        {showCategorySearch && (
          <MapSearchInput
            value={categoryQuery}
            onChange={setCategoryQuery}
            testID="category-search-input"
            placeholder={i18nT('map:components.MapPage.FiltersPanelRadiusSection.poisk_po_tegam_5b3c9f14')}
            accessibilityLabel={i18nT('map:components.MapPage.FiltersPanelRadiusSection.poisk_po_tegam_i_kategoriyam_mest_7d41ac68')}
            accessibilityHint={i18nT('map:components.MapPage.FiltersPanelRadiusSection.vvedite_nazvanie_tega_naprimer_zamok_ili_peschera_2e9b60d7')}
          />
        )}

        {categoryOptions.length > 0 ? (
          <>
            <View style={styles.filterSelectionChips} testID="category-options">
              {visibleCategories.map((category, index) => {
                const selected = selectedCategoryValues.includes(category.value)
                const iconName = CATEGORY_ICONS[category.value]
                return (
                  <Chip
                    key={String(category.id)}
                    label={category.label}
                    count={category.count}
                    selected={selected}
                    onPress={() => handleCategoryToggle(category.value)}
                    testID={`category-option-${index}`}
                    style={[
                      styles.filterSelectionChip,
                      selected && styles.filterSelectionChipSelected,
                    ]}
                    icon={
                      iconName ? (
                        <Feather
                          name={iconName}
                          size={12}
                          color={selected ? colors.primaryText : colors.primary}
                        />
                      ) : undefined
                    }
                  />
                )
              })}
            </View>
            {showNoTagMatches && (
              <Text style={styles.sectionHint} testID="category-search-empty">
                {i18nT('map:components.MapPage.FiltersPanelRadiusSection.teg_ne_nayden_proverte_napisanie_9c6a05e2')}
              </Text>
            )}
            {canCollapse && (
              <Pressable
                onPress={() => setCategoriesExpanded((prev) => !prev)}
                testID="category-options-toggle"
                accessibilityRole="button"
                accessibilityLabel={
                  categoriesExpanded
                    ? i18nT('map:components.MapPage.FiltersPanelRadiusSection.svernut_spisok_kategoriy_30bcc426')
                    : translatePlural('map:components.MapPage.FiltersPanelRadiusSection.pokazat_esche_value1_kategoriy_c9368920', hiddenUnselectedCount)
                }
                style={styles.categoriesToggle}
              >
                <Feather
                  name={categoriesExpanded ? 'chevron-up' : 'chevron-down'}
                  size={14}
                  color={colors.primaryDark}
                />
                <Text style={styles.categoriesToggleText}>
                  {categoriesExpanded
                    ? i18nT('map:components.MapPage.FiltersPanelRadiusSection.svernut_31ab41bf')
                    : i18nT('map:components.MapPage.FiltersPanelRadiusSection.pokazat_esche_value1_7fc96c09', { value1: hiddenUnselectedCount })}
                </Text>
              </Pressable>
            )}
          </>
        ) : (
          <Text style={styles.sectionHint}>{i18nT('map:components.MapPage.FiltersPanelRadiusSection.net_dostupnyh_kategoriy_v_tekuschem_radiuse_386122c6')}</Text>
        )}
      </View>
    </>
  )
}

export default React.memo(FiltersPanelRadiusSection)
