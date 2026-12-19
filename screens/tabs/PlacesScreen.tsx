import { searchInputAccessibilityProps, webAccessibilityProps, webViewKeyboardProps } from '@/utils/webProps'
import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import {
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
  type GestureResponderEvent,
  type ViewInstance,
} from 'react-native'
import Feather from '@expo/vector-icons/Feather'
import { Link, useIsFocused } from 'expo-router'

import CatalogFilterPanel from '@/components/layout/CatalogFilterPanel'
import { CATALOG_FILTER_PANEL, getCatalogFilterPanelGeometry } from '@/components/layout/catalogFilterPanelGeometry'
import { CATALOG_FILTER_PANEL_LAYOUT } from '@/components/layout/catalogFilterPanelLayout'
import { breakpointLayoutProps } from '@/utils/breakpointLayout'
import Button from '@/components/ui/Button'
import Chip from '@/components/ui/Chip'
import InstantSEO from '@/components/seo/LazyInstantSEO'
import { jsonLdScript } from '@/components/seo/jsonLdScript'
import { Menu } from '@/ui/paper'
import { useThemedColors } from '@/hooks/useTheme'
import { useResponsiveWidth } from '@/hooks/useResponsive'
import { buildCanonicalUrl, buildOgImageUrl, DEFAULT_OG_IMAGE_PATH, getSiteBaseUrl } from '@/utils/seo'
import { toCanonicalTravelPath } from '@/utils/relatedTravel'
import { matchesPlaceRequestsCountry } from '@/utils/placeRequestsConfig'
import { webDataSetProps, webViewStyle } from '@/utils/webProps'
import ContributionBanner from '@/components/common/ContributionBanner'
import CatalogEntryLinks from '@/components/listTravel/CatalogEntryLinks'

import {
  PRESSED_OPACITY,
  getPlacesCountLabel,
  isSameCategorySet,
  placesCategoryFocusLocation,
  placesCategoryFocusStage,
  placesCategorySourceQualifier,
  placesCategoryValue,
} from './PlacesScreen.helpers'
import { LoadMoreFooter } from './PlacesLoadMoreFooter'
import { SkeletonGrid, StateBlock } from './PlacesScreen.parts'
import { PlacesCatalogScrollView, PlacesWindowedGrid } from './PlacesWindowedGrid'
import { createStyles } from './PlacesScreen.styles'
import { usePlacesCatalogController } from './usePlacesCatalogController'
import { translate as i18nT } from '@/i18n'
import { formatList } from '@/i18n/format'
import { useTranslation } from '@/i18n/LocaleProvider'
import type { CatalogFacet } from '@/utils/placesCatalog'
import type { PlacesCatalogSort } from '@/api/places'
import { usePlacesScreenHeader } from './usePlacesScreenHeader'
import { toPlacesCatalogMapMarker } from '@/utils/placesCatalogMapMarker'
import PlacesCountryMenu, { PlacesScopeStatus } from './PlacesCountryMenu'


const DepartureOriginPicker = React.lazy(() => import('@/components/listTravel/DepartureOriginPicker'))
const DepartureOriginSync = React.lazy(() =>
  import('@/components/listTravel/DepartureOriginPicker').then(({ DepartureOriginSync }) => ({ default: DepartureOriginSync })))

const CatalogPlacesMap = React.lazy(() =>
  Promise.resolve(import('@/components/MapPage/TravelMap')).then(({ TravelMap }) => ({ default: TravelMap })),
)

export default function PlacesScreen() {
  const { t } = useTranslation()
  const isFocused = useIsFocused()
  const colors = useThemedColors()
  const width = useResponsiveWidth()
  const isHeaderMobile = usePlacesScreenHeader()
  // `useResponsiveWidth` deliberately returns 0 for SSR and the first hydration
  // render. Treat that unknown snapshot as the stable desktop export layout, just
  // like the app shell/header does. Otherwise static HTML is rendered as mobile
  // and the entire catalog jumps into the desktop layout after hydration.
  const hasMeasuredWidth = width > 0
  const isWeb = Platform.OS === 'web'
  const panel = getCatalogFilterPanelGeometry(width || CATALOG_FILTER_PANEL.embeddedMinWidth)
  const isCompact = hasMeasuredWidth && width < (isWeb ? CATALOG_FILTER_PANEL.embeddedMinWidth : 760)
  const isSingleColumn = hasMeasuredWidth && width < 760
  const isWide = !hasMeasuredWidth || width >= 1100
  // Full-width web catalog: add columns as the viewport grows so cards keep ~300px.
  const wideColumns = Platform.OS !== 'web' ? 3 : width >= 2200 ? 5 : width >= 1700 ? 4 : 3
  const styles = useMemo(
    () => createStyles(colors, isCompact, isWide, wideColumns, panel.width, panel.gap, isSingleColumn),
    [colors, isCompact, isWide, wideColumns, panel.width, panel.gap, isSingleColumn],
  )
  const {
    activeCategoryTitle,
    appliedQuery,
    catalogTotal,
    categoryQuery,
    categoryLocale,
    categorySections,
    categoryNavigationSettled,
    categoryScopeStatus,
    collectionCards,
    countryFacets,
    countryMenuCountsReady,
    countryMenuStatus,
    countryMenuTotal,
    countryMenuVisible,
    filteredCategoryFacets,
    filtersOpen,
    firstScreenCount,
    handleClearCategories,
    handleExpandSearch,
    handleQueryChange,
    handleScroll,
    handleSelectCountry,
    handleSelectSort,
    handleToggleCategory,
    handleTopBarLayout,
    hasActiveFilters,
    hasCategorySearch,
    hasMorePlaces,
    isInitialLoading,
    urlParamsApplied,
    isResultsRefreshing,
    hasResultCount,
    retryCountryMenu,
    requestCatalogScope,
    loadErrorDescription,
    loadMoreFailed,
    loadMorePlaces,
    openOnMap,
    openTravel,
    placesQuery,
    query,
    resetAll,
    resultsStatus,
    retryCategoryScope,
    selectCategoryCollection,
    selectedCategories,
    selectedCategoryLabels,
    selectedCategoryLabelParts,
    selectedCategoryValues,
    selectedCountry,
    selectedCountryLabel,
    setCategoryQuery,
    setCountryMenuVisible,
    setFiltersOpen,
    setSortMenuVisible,
    showCollections,
    showCategoryScope,
    showLoadedCounts,
    sortMenuVisible,
    requestedDiscussionId,
    sortMode,
    effectiveSort,
    departureOrigin, originPickerRequested, originSync,
    topBarHeight,
    totalCount,
    visiblePlaces, mapView, invalidMap, viewHref,
  } = usePlacesCatalogController({ isCompact: isSingleColumn, isWide, hasMeasuredWidth, isFocused })
  const markers = useMemo(() => {
    if (!mapView || invalidMap || !hasResultCount) return []
    const seen = new Set<string>()
    return visiblePlaces.filter(({ id }) => {
      if (seen.has(id)) return false
      seen.add(id)
      return true
    }).map(toPlacesCatalogMapMarker)
  }, [mapView, invalidMap, hasResultCount, visiblePlaces])
  const clearCategoryQueryId = 'places-category-query-clear'
  const categoryActionPrefix = 'places-category-action-'
  const categoryPanelOf = (trigger: HTMLElement) => trigger.closest<HTMLElement>('[data-testid="places-sidebar"]')
  const categoryInputOf = (panel: HTMLElement | null) => panel?.querySelector<HTMLElement>('[data-testid="places-category-search-input"]')
  const categoryChipId = (value: string) => `${categoryActionPrefix}${encodeURIComponent(value)}`
  const keyboardCategoryAction = useRef<HTMLElement | null>(null)
  const pendingCategoryFocus = useRef<{
    id: string
    trigger: HTMLElement
    panel: HTMLElement
    origin: ReturnType<typeof placesCategoryFocusLocation>
    expectedCategories: string[]
    shellHandoff?: HTMLElement
  } | null>(null)
  const rememberCategoryKeyboardAction = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    const action = event.target
    if (action instanceof HTMLElement && (action.id === clearCategoryQueryId || action.id.startsWith(categoryActionPrefix))) {
      keyboardCategoryAction.current = action
    }
  }
  const takeCategoryKeyboardAction = (id: string, event?: GestureResponderEvent) => {
    if (!isWeb || typeof document === 'undefined') return null
    const fromKey = keyboardCategoryAction.current
    keyboardCategoryAction.current = null
    const trigger = document.activeElement
    const native = (event?.nativeEvent ?? event) as MouseEvent | undefined
    if (!(trigger instanceof HTMLElement) || trigger.id !== id || (native?.detail ?? 0) > 0) return null
    // Captured Enter/Space handles RNW's native activation path; a focus-held
    // zero-detail click additionally covers assistive technology activation.
    const fromAssistiveClick = native?.type === 'click' && native.detail === 0 &&
      (!('pointerType' in native) || !native.pointerType)
    return fromKey === trigger || fromAssistiveClick ? trigger : null
  }
  useEffect(() => {
    if (!isWeb || !isFocused) return
    const cancelFocusRestore = () => { pendingCategoryFocus.current = null }
    const cancelNavigationKey = (event: KeyboardEvent) => {
      if (event.key === 'Tab' || event.key === 'Escape') cancelFocusRestore()
    }
    const cancelNewFocus = (event: FocusEvent) => {
      const pending = pendingCategoryFocus.current
      if (!pending || event.target === pending.trigger) return
      const target = event.target
      // Deferred site chrome may focus its structural main element after RNW
      // detached our keyboard trigger, before the filter URL commits. Only this
      // exact ancestor, in the same pending transaction, is a transient handoff.
      if (!pending.shellHandoff && !pending.trigger.isConnected && target instanceof HTMLElement &&
          target === document.getElementById('main-content') && target.contains(pending.panel) &&
          placesCategoryFocusStage(pending.origin, placesCategoryFocusLocation(window.location), pending.expectedCategories) !== 'other') {
        pending.shellHandoff = target
        return
      }
      cancelFocusRestore()
    }
    document.addEventListener('pointerdown', cancelFocusRestore, true)
    document.addEventListener('keydown', cancelNavigationKey, true)
    document.addEventListener('focusin', cancelNewFocus, true)
    window.addEventListener('popstate', cancelFocusRestore)
    window.addEventListener('hashchange', cancelFocusRestore)
    return () => {
      cancelFocusRestore()
      document.removeEventListener('pointerdown', cancelFocusRestore, true)
      document.removeEventListener('keydown', cancelNavigationKey, true)
      document.removeEventListener('focusin', cancelNewFocus, true)
      window.removeEventListener('popstate', cancelFocusRestore)
      window.removeEventListener('hashchange', cancelFocusRestore)
    }
  }, [isWeb, isFocused])
  useLayoutEffect(() => {
    const pending = pendingCategoryFocus.current
    if (!pending || typeof document === 'undefined') return
    const stage = placesCategoryFocusStage(pending.origin, placesCategoryFocusLocation(window.location), pending.expectedCategories)
    if (stage === 'other') {
      pendingCategoryFocus.current = null
      return
    }
    if (!categoryNavigationSettled || categoryScopeStatus === 'loading' ||
        !isSameCategorySet(selectedCategoryValues, pending.expectedCategories)) return
    // Router params and the stable scope are committed; the browser history
    // write may follow that render. Its URL must still be the captured start
    // or the exact expected end, not a navigation into another scope.
    pendingCategoryFocus.current = null
    const { panel } = pending
    const field = categoryInputOf(panel)
    if (!field || !panel.isConnected || !field.getClientRects().length) return
    const focused = document.activeElement
    if (focused && focused !== document.body && focused !== pending.trigger && focused !== pending.shellHandoff) return
    const target = panel.querySelector<HTMLElement>(`[id="${pending.id}"]`)
    if (target && target.getClientRects().length) {
      if (focused !== target) target.focus()
    } else {
      field.focus()
    }
  }, [categoryNavigationSettled, categoryScopeStatus, selectedCategoryValues])
  const renderCategoryChip = (group: CatalogFacet) => {
    const value = placesCategoryValue(group)
    const qualifier = isWeb ? placesCategorySourceQualifier(categoryLocale, value, group.name) : undefined
    const selected = selectedCategoryValues.includes(value)
    return (
      <Chip
        key={value}
        nativeID={isWeb ? categoryChipId(value) : undefined}
        label={group.name}
        sourceLabel={qualifier ? { text: qualifier, language: 'ru' } : undefined}
        count={showLoadedCounts ? group.count : undefined}
        selected={selected}
        onPress={(event) => {
          const trigger = takeCategoryKeyboardAction(categoryChipId(value), event)
          const panel = trigger && categoryPanelOf(trigger)
          pendingCategoryFocus.current = trigger && panel ? {
            id: categoryChipId(value),
            trigger,
            panel,
            origin: placesCategoryFocusLocation(window.location),
            expectedCategories: selected
              ? selectedCategoryValues.filter((category) => category !== value)
              : [...selectedCategoryValues, value],
          } : null
          handleToggleCategory(value)
        }}
        style={styles.filterChipCompact}
        testID={`places-category-chip-${group.name}`}
      />
    )
  }
  const renderAllCategoryChip = () => (
    <Chip
      label={i18nT('map:screens.tabs.PlacesScreen.vse_kategorii_f1b4a07f')}
      count={showLoadedCounts ? catalogTotal : undefined}
      selected={selectedCategories.length === 0}
      onPress={handleClearCategories}
      style={styles.filterChipCompact}
      testID="places-category-chip-all"
    />
  )
  const selectedCategoryTitle = selectedCategoryLabels.length === selectedCategoryValues.length
    ? formatList(selectedCategoryLabels)
    : activeCategoryTitle
  const resultsTitle = showCategoryScope
    ? selectedCategories.length > 0
      ? selectedCategoryTitle
      : t('map:screens.tabs.PlacesScreen.vse_kategorii_f1b4a07f')
    : activeCategoryTitle
  const titleQualifiers = new Set(selectedCategoryLabelParts.flatMap(({ qualifier }) => qualifier ? [`(${qualifier})`] : []))
  const tagCategoryTitle = (title: string) => {
    if (!isWeb || titleQualifiers.size === 0) return title
    return title.split(/(\([^()]+\))/g).map((part, index) => titleQualifiers.has(part)
      ? <Text key={index} {...webAccessibilityProps({ lang: 'ru' })}>{part}</Text>
      : part)
  }

  // Sort control shared by the desktop results header and the compact sticky bar.
  const sortAnchor = useRef<ViewInstance>(null)
  const sortOptions = useMemo<{ value: PlacesCatalogSort; label: string }[]>(
    () => [
      { value: 'default', label: t('map:screens.tabs.PlacesScreen.po_umolchaniyu_bc186f34') },
      { value: 'rating', label: t('map:screens.tabs.PlacesScreen.po_reytingu_d0b00645') },
      { value: 'name', label: t('map:screens.tabs.PlacesScreen.sortByName') },
      { value: 'rating_count', label: t('map:screens.tabs.PlacesScreen.sortByRatingCount') },
      { value: 'source_count', label: t('map:screens.tabs.PlacesScreen.sortBySourceCount') },
      { value: 'distance', label: departureOrigin
        ? t('travel:components.listTravel.sortings.distanceFromCity', { city: departureOrigin.name })
        : t('places:catalog.chooseDistanceCity') },
    ],
    [departureOrigin, t],
  )
  const activeSortLabel =
    sortOptions.find((option) => option.value === effectiveSort)?.label ?? sortOptions[0].label
  const renderSortMenu = (anchorStyleActive: boolean) => (
    <Menu
      visible={sortMenuVisible}
      onDismiss={() => setSortMenuVisible(false)}
      contentStyle={styles.countryMenuContent}
      {...(isWeb ? {
        accessibilityLabel: t('map:screens.tabs.PlacesScreen.vybrat_sortirovku_c333ebd7'),
        keyboardAnchorRef: sortAnchor,
      } : null)}
      anchor={
        <Pressable
          ref={sortAnchor}
          onPress={() => setSortMenuVisible(true)}
          accessibilityRole="button"
          accessibilityLabel={t('map:screens.tabs.PlacesScreen.sortSelection', { sort: activeSortLabel })}
          accessibilityState={{ expanded: sortMenuVisible }}
          {...(isWeb ? webAccessibilityProps({ 'aria-haspopup': 'menu', 'aria-expanded': sortMenuVisible }) : null)}
          testID="places-sort-select"
          style={({ pressed }) => [
            styles.sortSelect,
            anchorStyleActive && styles.sortSelectActive,
            pressed && PRESSED_OPACITY,
          ]}
        >
          <View style={styles.iconSlot16}>
            <Feather
              name="bar-chart-2"
              size={16}
              color={anchorStyleActive ? colors.primary : colors.textMuted}
            />
          </View>
          <Text
            style={[styles.sortSelectValue, anchorStyleActive && styles.sortSelectValueActive]}
            numberOfLines={1}
          >
            {activeSortLabel}
          </Text>
          <View style={styles.iconSlot16}>
            <Feather name="chevron-down" size={16} color={colors.textMuted} />
          </View>
        </Pressable>
      }
    >
      {sortOptions.map((option) => (
        <Menu.Item
          key={option.value}
          style={styles.countryMenuItem}
          title={option.label}
          onPress={() => handleSelectSort(option.value)}
          accessibilityState={{ checked: effectiveSort === option.value }}
          {...(isWeb ? { role: 'menuitemradio' as const } : null)}
          leadingIcon={({ size }) => (
            <Feather
              name={effectiveSort === option.value ? 'check-circle' : 'circle'}
              size={size}
              color={effectiveSort === option.value ? colors.primary : colors.textMuted}
            />
          )}
          titleStyle={effectiveSort === option.value ? styles.countryMenuItemTextActive : styles.countryMenuItemText}
        />
      ))}
    </Menu>
  )

  const pageDescription = selectedCategories.length > 0
    ? i18nT('map:screens.tabs.PlacesScreen.mesta_vybrannyh_kategoriy_value1_kartochki_t_005ce7dc', {
        value1: selectedCategoryTitle,
      })
    : i18nT('map:screens.tabs.PlacesScreen.katalog_mest_metravel_zamki_muzei_parki_prir_0c294a51')

  // ─── SEO ───
  const seoHeading = useMemo(() => {
    const parts = [i18nT('map:screens.tabs.PlacesScreen.mesta_eff0ba98')]
    if (selectedCategories.length > 0) parts.push(activeCategoryTitle)
    if (selectedCountryLabel) parts.push(selectedCountryLabel)
    return parts.join(' — ')
  }, [activeCategoryTitle, selectedCategories.length, selectedCountryLabel])
  const seoTitle = `${seoHeading} | MeTravel`
  const seoPlaces = useMemo(() => visiblePlaces.slice(0, 12), [visiblePlaces])
  const placesJsonLd = useMemo(() => {
    if (Platform.OS !== 'web' || !isFocused || seoPlaces.length === 0) return undefined
    const base = getSiteBaseUrl().replace(/\/$/, '')
    const data = {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: seoHeading,
      numberOfItems: totalCount,
      itemListElement: seoPlaces.map((place, index) => {
          // Канонический путь статьи без `?id=` и чужого хоста (#1960).
          const internal = toCanonicalTravelPath(place.urlTravel)
        return {
          '@type': 'ListItem',
          position: index + 1,
          name: place.title,
          url: internal ? `${base}${internal}` : `${base}/places`,
        }
      }),
    }
    return jsonLdScript(data, { key: 'places-itemlist' })
  }, [isFocused, seoHeading, seoPlaces, totalCount])

  // Compact "app" chrome — a sticky compact filter bar (search + Категории + страна
  // + Сбросить) pinned above a single scrolling column of cards. Used on every mobile
  // width, with the desktop breakpoint deciding when web docks the filters.
  // Both platforms share one results ScrollView.
  const mobileCompact = isCompact
  // The neutral web shell has no categories until URL intent is applied.
  // Reserve the localized action so it cannot wrap the entire controls row.
  const reserveCategoryAction = isWeb && !urlParamsApplied && !selectedCategories.length
  // #1334: до измерения ширины (статический HTML и первый кадр гидратации) на web
  // отдаём ОБЕ шапки каталога — desktop `topBar` внутри скролла и компактную
  // панель над ним. Какая из них видна, решает критический CSS по media-query,
  // то есть до единого кадра React. Раньше компактная панель появлялась только
  // после гидратации и опускала весь каталог на 115 px (CLS 0,537 на мобильном).
  const renderCompactBar = mobileCompact || (Platform.OS === 'web' && !hasMeasuredWidth)

  // После догрузки подвал остаётся и без кнопки: на последней странице на его
  // месте живёт итог «показано N из N», куда уходит фокус кнопки (#3687).
  const showLoadMoreFooter = hasMorePlaces || (!placesQuery.isPlaceholderData && (placesQuery.data?.pages.length ?? 0) > 1)
  const loadMoreBlock = showLoadMoreFooter ? (
    <LoadMoreFooter
      styles={styles}
      shown={mapView ? markers.length : visiblePlaces.length}
      total={totalCount}
      failed={loadMoreFailed}
      loading={placesQuery.isFetching}
      hasMore={hasMorePlaces}
      onPress={loadMorePlaces}
    />
  ) : null

  const [layoutTop, setLayoutTop] = React.useState(0)
  const [mainTop, setMainTop] = React.useState(0)
  let resultsContent: React.ReactNode
  if (resultsStatus === 'loading') {
    resultsContent = <SkeletonGrid styles={styles} isCompact={isSingleColumn} isWide={isWide} />
  } else if (resultsStatus === 'error') {
    resultsContent = (
      <StateBlock
        icon="alert-circle"
        variant="error"
        title={i18nT('map:screens.tabs.PlacesScreen.ne_udalos_zagruzit_mesta_b8af7ba1')}
        description={loadErrorDescription}
        actionLabel={i18nT('map:screens.tabs.PlacesScreen.povtorit_e910f968')}
        onAction={() => placesQuery.refetch()}
        pending={placesQuery.isFetching}
        pendingLabel={i18nT('map:screens.tabs.PlacesScreen.zagruzhaem_a0cca9ea')}
      />
    )
  } else if (resultsStatus === 'empty') {
    const canExpand = showCategoryScope && selectedCategories.length > 0
    const canClearCountry = Boolean(appliedQuery && selectedCountry)
    const expandLabel = t('map:screens.tabs.PlacesScreen.searchAllCategories')
    const resetLabel = t('map:screens.tabs.PlacesScreen.sbrosit_filtry_f13dc45b')
    resultsContent = catalogTotal === 0 && !hasActiveFilters ? (
      <StateBlock
        icon="inbox"
        variant="empty"
        title={i18nT('map:screens.tabs.PlacesScreen.katalog_poka_pust_ead50e14')}
        description={i18nT('map:screens.tabs.PlacesScreen.skoro_zdes_poyavyatsya_mesta_iz_puteshestviy_95576d13')}
        actionLabel={i18nT('map:screens.tabs.PlacesScreen.obnovit_aaf704dc')}
        onAction={() => placesQuery.refetch()}
        pending={placesQuery.isFetching}
        pendingLabel={i18nT('map:screens.tabs.PlacesScreen.obnovlyaem_22cc01a2')}
      />
    ) : (
      <StateBlock
        icon="map-pin"
        variant="search"
        title={
          appliedQuery
            ? i18nT('map:screens.tabs.PlacesScreen.po_zaprosu_value1_nichego_ne_naydeno_2c354d86', { value1: appliedQuery })
            : i18nT('map:screens.tabs.PlacesScreen.mesta_ne_naydeny_bad57b88')
        }
        description={
          appliedQuery
            ? i18nT('map:screens.tabs.PlacesScreen.poprobuyte_drugoe_nazvanie_ili_sbroste_filtr_7cf6a42b')
            : i18nT('map:screens.tabs.PlacesScreen.izmenite_kategoriyu_ili_stranu_5611fa44')
        }
        actionLabel={canClearCountry ? t('map:screens.tabs.PlacesScreen.searchAllCountries') : canExpand ? expandLabel : resetLabel}
        onAction={canClearCountry ? () => handleSelectCountry(null) : canExpand ? handleExpandSearch : resetAll}
        secondaryAction={canClearCountry || canExpand ? { label: resetLabel, onPress: resetAll } : undefined}
        moreActions={canClearCountry && canExpand ? [{ label: expandLabel, onPress: handleExpandSearch }] : undefined}
      />
    )
  } else {
    resultsContent = (
      <PlacesWindowedGrid
        key={JSON.stringify([selectedCategories, selectedCountry, appliedQuery, sortMode])}
        places={visiblePlaces}
        columns={isSingleColumn ? 1 : isWide ? wideColumns : 2}
        parentTop={layoutTop + mainTop}
        styles={styles}
        onOpenMap={openOnMap}
        onOpenTravel={openTravel}
        requestedDiscussionId={requestedDiscussionId}
        firstScreenCount={firstScreenCount}
        footer={loadMoreBlock}
      />
    )
  }

  const FilterPanel = isWeb ? CatalogFilterPanel : View
  const filterTitle = i18nT('map:screens.tabs.PlacesScreen.kategorii_7e54cc5b')
  const selectedCountBadge = selectedCategories.length > 0 ? (
    <View style={styles.selectedBadge}>
      <Text style={styles.selectedBadgeText}>{selectedCategories.length}</Text>
    </View>
  ) : null

  const pageChrome = (
    <>
        {mobileCompact ? null : (
        <View style={styles.topBar} onLayout={handleTopBarLayout} testID="places-topbar">
          <View style={styles.topBarMeta}>
            <View style={styles.heroTitleRow}>
              <View style={styles.iconSlot18Bare}>
                <Feather name="map-pin" size={18} color={colors.primary} />
              </View>
              <Text style={styles.heroTitle}>{i18nT('map:screens.tabs.PlacesScreen.mesta_eff0ba98')}</Text>
              {showLoadedCounts ? (
                <Text style={styles.heroCount}>{i18nT('map:screens.tabs.PlacesScreen.v_kataloge_af576304', { value1: catalogTotal })}</Text>
              ) : null}
            </View>
            <Text style={styles.topBarHint} numberOfLines={1}>
              {tagCategoryTitle(activeCategoryTitle)}
              {selectedCountryLabel ? ` · ${selectedCountryLabel}` : ''}
            </Text>
          </View>

          <View style={styles.topBarControls}>
            <View style={styles.searchBox}>
              <View style={styles.iconSlot18}>
                <Feather name="search" size={18} color={colors.textMuted} />
              </View>
              <TextInput
            {...searchInputAccessibilityProps()}
                value={query}
                onChangeText={handleQueryChange}
                onFocus={requestCatalogScope}
                placeholder={i18nT('map:screens.tabs.PlacesScreen.poisk_po_nazvaniyu_ili_adresu_ef70caf8')}
                placeholderTextColor={colors.textMuted}
                style={styles.searchInput}
                returnKeyType="search"
                accessibilityLabel={i18nT('map:screens.tabs.PlacesScreen.nayti_mesto_c5e8b835')}
              />
              {query ? (
                <Pressable
                  onPress={() => handleQueryChange('')}
                  accessibilityRole="button"
                  accessibilityLabel={i18nT('map:screens.tabs.PlacesScreen.ochistit_poisk_4f31e8e9')}
                  hitSlop={10}
                  style={({ pressed }) => [styles.searchClear, pressed && PRESSED_OPACITY]}
                >
                  <View style={styles.searchClearShape}>
                    <Feather name="x" size={16} color={colors.textMuted} />
                  </View>
                </Pressable>
              ) : null}
            </View>

            <PlacesCountryMenu
              visible={countryMenuVisible} selectedCountry={selectedCountry} selectedCountryLabel={selectedCountryLabel}
              countryFacets={countryFacets} catalogTotal={countryMenuTotal} showLoadedCounts={countryMenuCountsReady}
              scopeStatus={countryMenuStatus} onRetry={retryCountryMenu}
              onShow={() => setCountryMenuVisible(true)} onDismiss={() => setCountryMenuVisible(false)}
              onSelect={handleSelectCountry} styles={styles} colors={colors}
            />
          </View>
        </View>
        )}

        {/* ─── Main layout ─── */}
        <View
          style={styles.layout}
          onLayout={event => setLayoutTop(event.nativeEvent.layout.y)}
          testID="places-layout"
          {...breakpointLayoutProps(
            CATALOG_FILTER_PANEL_LAYOUT,
            'content',
            isWeb && !hasMeasuredWidth ? webDataSetProps({ placesPrehydration: 'true' }) : null,
          )}
        >
          {(!isCompact || filtersOpen) ? (
            <FilterPanel
              testID="places-sidebar"
              {...(isWeb ? {
                ...webViewKeyboardProps({ onKeyDownCapture: rememberCategoryKeyboardAction }),
                title: filterTitle,
                titleAccessory: selectedCountBadge,
                overlay: isCompact,
                onClose: () => {
                  pendingCategoryFocus.current = null
                  keyboardCategoryAction.current = null
                  setFiltersOpen(false)
                },
                scrollContentStyle: isCompact ? styles.filterOverlayContent : undefined,
                ...(!isCompact ? breakpointLayoutProps(CATALOG_FILTER_PANEL_LAYOUT, 'aside') : null),
              } : null)}
              style={isWeb && isCompact ? undefined : [
                styles.sidebar,
                isWeb && topBarHeight > 0
                  ? webViewStyle({ top: topBarHeight, maxHeight: `calc(100vh - ${topBarHeight}px)` })
                  : null,
              ]}
            >
              {!isWeb ? (
                <View style={styles.sidebarHeader}>
                  <Text style={styles.sectionTitle}>{filterTitle}</Text>
                  {selectedCountBadge}
                </View>
              ) : null}
              <View style={styles.categorySearchBox}>
                <View style={styles.categorySearchIconSlot}>
                  <Feather
                    name="search"
                    size={15}
                    color={colors.textMuted}
                  />
                </View>
                <TextInput
                  {...searchInputAccessibilityProps()}
                  value={categoryQuery}
                  onChangeText={(next) => { requestCatalogScope(); setCategoryQuery(next) }}
                  onFocus={requestCatalogScope}
                  placeholder={i18nT('map:screens.tabs.PlacesScreen.nayti_kategoriyu_9e5e9459')}
                  placeholderTextColor={colors.textMuted}
                  style={styles.categorySearchInput}
                  returnKeyType="search"
                  accessibilityLabel={i18nT('map:screens.tabs.PlacesScreen.poisk_kategorii_654d76f0')}
                  testID="places-category-search-input"
                />
                {categoryQuery ? (
                  <Pressable
                    onPress={(event) => {
                      const trigger = takeCategoryKeyboardAction(clearCategoryQueryId, event)
                      if (trigger) categoryInputOf(categoryPanelOf(trigger))?.focus()
                      setCategoryQuery('')
                    }}
                    nativeID={isWeb ? clearCategoryQueryId : undefined}
                    accessibilityRole="button"
                    accessibilityLabel={i18nT('map:screens.tabs.PlacesScreen.ochistit_poisk_kategorii_31f7af51')}
                    style={({ pressed }) => [styles.categorySearchClear, pressed && PRESSED_OPACITY]}
                  >
                    <View style={styles.categorySearchClearShape}>
                      <Feather name="x" size={14} color={colors.textMuted} />
                    </View>
                  </Pressable>
                ) : null}
              </View>

              {showCollections && !hasCategorySearch ? (
                <View style={styles.collectionSection}>
                  <Text style={styles.hintText}>{i18nT('map:screens.tabs.PlacesScreen.interesnye_podborki_05fc53e0')}</Text>
                  <View style={styles.collectionList}>
                    {collectionCards.map((collection) => {
                      const selected = isSameCategorySet(selectedCategoryValues, collection.categories)
                      return (
                        <View
                          key={collection.id}
                          style={[styles.featuredCard, selected && styles.featuredCardActive]}
                        >
                          <Pressable
                            onPress={() => selectCategoryCollection(collection)}
                            accessibilityRole="button"
                            accessibilityState={{ selected }}
                            accessibilityLabel={i18nT('map:screens.tabs.PlacesScreen.podborka_value1_9a67f5b2', { value1: collection.title })}
                            style={({ pressed }) => [
                              styles.featuredSelectArea,
                              pressed && PRESSED_OPACITY,
                            ]}
                            testID={`places-collection-${collection.id}`}
                          >
                            <View style={styles.featuredIconWrap}>
                              <Feather name={collection.icon} size={14} color={colors.primaryText} />
                            </View>
                            <View style={styles.featuredTextBlock}>
                              {/* The count shares the hint line, so the title keeps the
                                  full text width (in the narrow sidebar a side column
                                  for the count squeezed both lines into word-per-line
                                  wrapping). The slot is reserved from first paint so the
                                  count appearing after load causes no CLS. */}
                              <View style={styles.featuredLabelRow}>
                                <Text style={styles.featuredLabel} numberOfLines={2}>
                                  {collection.hint}
                                </Text>
                                <View style={styles.featuredCountSlot}>
                                  {collection.countReady ? (
                                    <Text style={styles.featuredCount}>{collection.count}</Text>
                                  ) : null}
                                </View>
                              </View>
                              <Text style={styles.featuredName} numberOfLines={2}>
                                {collection.title}
                              </Text>
                            </View>
                          </Pressable>
                          {selected ? (
                            <Pressable
                              onPress={handleClearCategories}
                              accessibilityRole="button"
                              accessibilityLabel={i18nT('map:screens.tabs.PlacesScreen.ochistit_podborku_value1_29340fbb', { value1: collection.title })}
                              hitSlop={10}
                              style={({ pressed }) => [styles.featuredClear, pressed && PRESSED_OPACITY]}
                            >
                              <Feather name="x" size={14} color={colors.primaryText} />
                            </Pressable>
                          ) : null}
                        </View>
                      )
                    })}
                  </View>
                </View>
              ) : null}

              {isWeb && hasCategorySearch ? <View style={styles.chipRow}>{renderAllCategoryChip()}</View> : null}
              {isWeb && hasCategorySearch && categorySections.pinned.length > 0 ? (
                <View {...webAccessibilityProps({ role: 'group', 'aria-label': t('map:screens.tabs.PlacesScreen.selectedCategoryFilters') })}>
                  <Text style={styles.hintText}>{t('map:screens.tabs.PlacesScreen.selectedCategoryFilters')}</Text>
                  <View style={styles.chipRow}>{categorySections.pinned.map(renderCategoryChip)}</View>
                </View>
              ) : null}
              {!(isWeb && hasCategorySearch && categorySections.matches.length === 0) ? (
                <Text style={styles.hintText}>
                  {hasCategorySearch
                    ? i18nT('map:screens.tabs.PlacesScreen.naydennye_kategorii_75a4bdc5')
                    : showCollections
                      ? i18nT('map:screens.tabs.PlacesScreen.ili_vyberite_kategorii_vruchnuyu_11fb6a00')
                      : i18nT('map:screens.tabs.PlacesScreen.vyberite_kategorii_8717e26b')}
                </Text>
              ) : null}
              <PlacesScopeStatus status={categoryScopeStatus} onRetry={retryCategoryScope} styles={styles} colors={colors} />
              <View style={styles.chipRow}>
                {!(isWeb && hasCategorySearch) ? renderAllCategoryChip() : null}
                {(isWeb && hasCategorySearch ? categorySections.matches : filteredCategoryFacets).map(renderCategoryChip)}
                {categoryScopeStatus === 'ready' && hasCategorySearch &&
                  (isWeb ? categorySections.matches.length === 0 : filteredCategoryFacets.length === 0) ? (
                  <View
                    style={styles.categorySearchEmpty}
                    {...(isWeb ? webAccessibilityProps({ 'aria-live': 'polite' }) : null)}
                    testID={categorySections.matchCount > 0 && isWeb ? 'places-category-search-matches-selected' : 'places-category-search-empty'}
                  >
                    <Text style={styles.categorySearchEmptyText}>
                      {isWeb && categorySections.matchCount > 0
                        ? t('map:screens.tabs.PlacesScreen.matchingCategoryFiltersAlreadySelected')
                        : i18nT('map:screens.tabs.PlacesScreen.kategorii_ne_naydeny_0e4e6021')}
                    </Text>
                  </View>
                ) : null}
              </View>
              {isWeb && hasActiveFilters ? (
                <Button
                  label={i18nT('map:screens.tabs.PlacesScreen.sbrosit_filtry_f13dc45b')}
                  variant="ghost"
                  onPress={resetAll}
                />
              ) : null}
              {!isWeb && !isCompact && hasActiveFilters ? (
                <Pressable
                  onPress={resetAll}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.sidebarResetBtn, pressed && PRESSED_OPACITY]}
                >
                  <Feather name="refresh-ccw" size={14} color={colors.textMuted} />
                  <Text style={styles.sidebarResetBtnText}>{i18nT('map:screens.tabs.PlacesScreen.sbrosit_filtry_f13dc45b')}</Text>
                </Pressable>
              ) : null}
            </FilterPanel>
          ) : null}

          {/* Results */}
          <View style={styles.main} onLayout={event => setMainTop(event.nativeEvent.layout.y)} testID="places-main">
            <View style={styles.resultsHeader}>
              <View style={styles.resultsTitleBlock}>
                <Text style={styles.resultsTitle} numberOfLines={showCategoryScope ? undefined : 2} testID="places-results-title">
                  {tagCategoryTitle(resultsTitle)}
                </Text>
                <Text style={styles.resultsMeta} numberOfLines={1} testID="places-results-meta">
                  {isInitialLoading || isResultsRefreshing
                    ? i18nT('map:screens.tabs.PlacesScreen.zagruzhaem_podborku_b98517c7')
                    : hasResultCount ? `${totalCount} ${getPlacesCountLabel(totalCount)}` : '\u00a0'}
                </Text>
              </View>
              <View style={styles.resultsHeaderControls}>
                {/* Соседние каталоги — текстовыми ссылками в ряду шапки, как
                    на /search (#3919): отдельный ряд чипов под заголовком
                    тратил высоту и выглядел как фильтры. */}
                {!mobileCompact ? <CatalogEntryLinks current="places" variant="inline" /> : null}
                {/* Sorting belongs next to the result count on every width. On
                    compact it also keeps the sticky bar to two flexible pills,
                    which is what stops that row from wrapping at ~390px. */}
                {renderSortMenu(effectiveSort !== 'default')}
                {!mobileCompact && (selectedCategories.length > 0 || reserveCategoryAction) ? (
                  <Button
                    testID={reserveCategoryAction ? 'places-desktop-clear-reserve' : 'places-desktop-clear-categories'}
                    disabled={reserveCategoryAction}
                    label={i18nT('map:screens.tabs.PlacesScreen.vse_mesta_e8f3c355')}
                    variant="outline"
                    onPress={handleClearCategories}
                  />
                ) : null}
              </View>
            </View>

            {sortMode === 'distance' ? (
              <React.Suspense fallback={null}>
                <DepartureOriginPicker openRequested={originPickerRequested} />
              </React.Suspense>
            ) : null}
            {mobileCompact ? <CatalogEntryLinks current="places" variant="inline" /> : null}
            {viewHref && !mapView ? (
              <Link href={viewHref} style={{ color: colors.primary, textDecorationLine: 'underline' }} testID="places-show-results-on-map">
                {t('map:screens.tabs.PlacesCatalogMap.showResults')}
              </Link>
            ) : null}
            {resultsContent}
            {isWeb && matchesPlaceRequestsCountry(selectedCountry) ? <ContributionBanner density="compact" campaign={{ source: 'places' }} /> : null}
          </View>
        </View>
    </>
  )

  // Mobile compact sticky bar pinned above the scroll area so search + category
  // filter are always reachable. Kept ≤~20% of the viewport: single search row +
  // a filter/reset row, no large title (the big resultsTitle stays in the
  // scrollable pageChrome). Shared by web + native for parity.
  const compactFixedBar = renderCompactBar ? (
    <View style={styles.compactBar} testID="places-compact-bar">
      <View style={styles.compactSearchRow}>
        <View style={styles.compactSearchBox}>
          <View style={styles.iconSlot18}>
            <Feather name="search" size={18} color={colors.textMuted} />
          </View>
          <TextInput
            {...searchInputAccessibilityProps()}
            value={query}
            onChangeText={handleQueryChange}
          onFocus={requestCatalogScope}
            placeholder={i18nT('map:screens.tabs.PlacesScreen.poisk_mesta_642f16e6')}
            placeholderTextColor={colors.textMuted}
            style={styles.searchInput}
            returnKeyType="search"
            accessibilityLabel={i18nT('map:screens.tabs.PlacesScreen.nayti_mesto_c5e8b835')}
          />
          {query ? (
            <Pressable
              onPress={() => handleQueryChange('')}
              accessibilityRole="button"
              accessibilityLabel={i18nT('map:screens.tabs.PlacesScreen.ochistit_poisk_4f31e8e9')}
              hitSlop={10}
              style={({ pressed }) => [styles.searchClear, pressed && PRESSED_OPACITY]}
            >
              <View style={styles.searchClearShape}>
                <Feather name="x" size={16} color={colors.textMuted} />
              </View>
            </Pressable>
          ) : null}
        </View>
        {hasActiveFilters ? (
          <Pressable
            onPress={resetAll}
            accessibilityRole="button"
            accessibilityLabel={i18nT('map:screens.tabs.PlacesScreen.sbrosit_filtry_f13dc45b')}
            style={({ pressed }) => [styles.compactResetBtn, pressed && PRESSED_OPACITY]}
          >
            <View style={styles.iconSlot16}>
              <Feather name="refresh-ccw" size={16} color={colors.textMuted} />
            </View>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.compactBarRow}>
        {/* Paper's `Menu` wraps the anchor in its own unstyled View, so the row
            sizing MUST live on this outer wrapper: a `flex` on the anchor itself
            lands inside that content-height column wrapper, where native Yoga
            resolves it against an undefined main size — the pill inflated into a
            giant oval and the country label collapsed to zero width (Android). */}
        <View style={styles.compactCountryAnchor}>
          <PlacesCountryMenu compact
            visible={countryMenuVisible} selectedCountry={selectedCountry} selectedCountryLabel={selectedCountryLabel}
            countryFacets={countryFacets} catalogTotal={countryMenuTotal} showLoadedCounts={countryMenuCountsReady}
            scopeStatus={countryMenuStatus} onRetry={retryCountryMenu}
            onShow={() => setCountryMenuVisible(true)} onDismiss={() => setCountryMenuVisible(false)}
            onSelect={handleSelectCountry} styles={styles} colors={colors}
          />
        </View>

        <Pressable
          testID="places-filters-button"
          onPress={() => setFiltersOpen((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={i18nT('map:screens.tabs.PlacesScreen.kategorii_7e54cc5b')}
          accessibilityState={{ expanded: filtersOpen }}
          style={({ pressed }) => [
            styles.compactFilterToggle,
            selectedCategories.length > 0 && styles.compactFilterToggleActive,
            pressed && PRESSED_OPACITY,
          ]}
        >
          <View style={styles.iconSlot16}>
            <Feather name="sliders" size={16} color={selectedCategories.length > 0 ? colors.primary : colors.text} />
          </View>
          <Text
            numberOfLines={1}
            style={[styles.mobileFilterToggleText, selectedCategories.length > 0 && styles.mobileFilterToggleTextActive]}
          >
            {i18nT('map:screens.tabs.PlacesScreen.kategorii_7e54cc5b')}</Text>
          {selectedCategories.length > 0 ? (
            <View style={styles.filterBadge}>
              <Text style={styles.filterBadgeText}>{selectedCategories.length}</Text>
            </View>
          ) : null}
          <View style={styles.iconSlot16}>
            <Feather
              name={filtersOpen ? 'chevron-up' : 'chevron-down'}
              size={16}
              color={colors.textMuted}
            />
          </View>
        </Pressable>
      </View>
    </View>
  ) : null

  return (
    <View style={styles.screen}>
      {originSync ? <React.Suspense fallback={null}><DepartureOriginSync {...originSync} /></React.Suspense> : null}
      {Platform.OS === 'web' && isFocused ? (
        <InstantSEO
          headKey="places"
          title={seoTitle}
          description={pageDescription}
          canonical={buildCanonicalUrl('/places')}
          image={buildOgImageUrl(DEFAULT_OG_IMAGE_PATH)}
          ogType="website"
          robots="noindex, follow"
          additionalTags={placesJsonLd}
        />
      ) : null}
      {Platform.OS === 'web' && !isHeaderMobile
        ? React.createElement('h1', { style: styles.srOnly as any }, seoHeading)
        : null}
      {mapView ? null : compactFixedBar}
      <PlacesCatalogScrollView
        testID="places-catalog-scroll"
        active={isFocused}
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        onScroll={mapView ? undefined : handleScroll}
      >
        {mapView ? (
          <View style={styles.main}>
            <Text accessibilityRole="header" style={styles.resultsTitle}>{t('map:screens.tabs.PlacesCatalogMap.title')}</Text>
            <Link href={viewHref ?? '/places'} style={{ color: colors.primary }}>{t('map:screens.tabs.PlacesCatalogMap.returnList')}</Link>
            <Link href="/map" style={{ color: colors.primary }}>{t('map:screens.tabs.PlacesCatalogMap.openStandard')}</Link>
            {invalidMap ? (
              <Text role="status">{t('map:screens.tabs.PlacesCatalogMap.invalid')}</Text>
            ) : <>
              <Text role="status" testID="places-map-count" style={styles.resultsMeta}>
                {hasResultCount
                  ? t('map:screens.tabs.PlacesCatalogMap.count', { shown: markers.length, total: totalCount })
                  : t(placesQuery.isError
                    ? 'map:screens.tabs.PlacesScreen.ne_udalos_zagruzit_mesta_b8af7ba1'
                    : 'map:screens.tabs.PlacesScreen.zagruzhaem_a0cca9ea')}
              </Text>
              {markers.length ? (
                <React.Suspense fallback={<Text role="status">{t('map:screens.tabs.PlacesScreen.zagruzhaem_a0cca9ea')}</Text>}>
                  <CatalogPlacesMap travelData={markers} height={isCompact ? 340 : 480} compact enableClustering />
                </React.Suspense>
              ) : null}
              {hasResultCount ? loadMoreBlock : placesQuery.isError ? (
                <Button label={t('map:screens.tabs.PlacesScreen.povtorit_e910f968')} onPress={() => placesQuery.refetch()} />
              ) : null}
            </>}
          </View>
        ) : <>
          {pageChrome}
          <ContributionBanner variant="places" />
        </>}
      </PlacesCatalogScrollView>
    </View>
  )
}
