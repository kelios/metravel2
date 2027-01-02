import React, { memo, useCallback } from 'react'
import { Modal, Platform, Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native'
import CatalogFilterPanel from '@/components/layout/CatalogFilterPanel'
import ModernFilters, { type FilterGroupOptionSlot } from './ModernFilters'
import CatalogFilterGroupOptions from './filters/CatalogFilterGroupOptions'
import Button from '@/components/ui/Button'
import KeyboardAvoidingContainer from '@/components/ui/KeyboardAvoidingContainer'
import { useThemedColors } from '@/hooks/useTheme'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import ErrorDisplay from '@/components/ui/ErrorDisplay'
import type { FilterState as ModernFilterState } from './ModernFilters'
import type { FilterState } from './utils/listTravelTypes'
import type { TravelFilterGroup } from './utils/filterGroups'
import { translate as i18nT } from '@/i18n'


interface SidebarFiltersProps {
  initialViewportWidth?: number
  useSharedWebFilters?: boolean
  isMobile: boolean
  filterGroups: TravelFilterGroup[]
  presetContent?: React.ReactNode
  settledEmptyFacetKeys?: readonly string[]
  filter: FilterState
  onSelect: (groupKey: string, value: any) => void
  total?: number
  isSuper: boolean
  isMeTravel?: boolean
  setSearch: (value: string) => void
  resetFilters: () => void
  yearResetRevision?: number
  isVisible?: boolean
  isLoading?: boolean
  isError?: boolean
  // Отдельно от isError (сбой запроса опций фильтров, который подменяет всю
  // панель на ErrorDisplay): сбой основного списка путешествий не трогает
  // рендер фильтров, но total в этом случае не отражает реальную выдачу и
  // чип результатов должен спрятаться — как resultsCount в RightColumn
  // (components/listTravel/RightColumn.tsx).
  hasResultsError?: boolean
  hasResultsLoading?: boolean
  onRetry?: () => void
  onClose?: () => void
  containerStyle?: StyleProp<ViewStyle>
}

const SidebarFilters: React.FC<SidebarFiltersProps> = memo(
  ({
    initialViewportWidth,
    useSharedWebFilters = false,
    isMobile,
    filterGroups,
    presetContent,
    settledEmptyFacetKeys,
    filter,
    onSelect,
    total,
    isSuper,
    isMeTravel = false,
    setSearch,
    resetFilters,
    yearResetRevision,
    isVisible = true,
    isLoading = false,
    isError = false,
    hasResultsError = false,
    hasResultsLoading = false,
    onRetry,
    onClose,
    containerStyle,
  }) => {
    const handleFilterChange = useCallback((groupKey: string, optionId: string) => {
      const group = filterGroups.find((item) => item?.key === groupKey);
      const isMultiSelect = group?.multiSelect !== false;
      if (!isMultiSelect) {
        const currentValue = filter[groupKey as keyof FilterState];
        const normalizedId = String(optionId);
        const nextValue = currentValue !== undefined && String(currentValue) === normalizedId
          ? undefined
          : normalizedId;
        onSelect(groupKey, nextValue);
        return;
      }

      const currentValues: string[] = ((filter[groupKey as keyof FilterState] as any) || []).map((v: any) => String(v))
      const normalizedId = String(optionId)
      const newValues = currentValues.includes(normalizedId)
        ? currentValues.filter((id) => id !== normalizedId)
        : [...currentValues, normalizedId]
      onSelect(groupKey, newValues)
    }, [filterGroups, filter, onSelect])

    const handleClearAll = useCallback(() => {
      setSearch('')
      resetFilters()
    }, [setSearch, resetFilters])

    const handleResetGroup = useCallback((groupKey: string, values: string[]) => {
      const isMultiSelect = filterGroups.find((group) => group.key === groupKey)?.multiSelect !== false
      onSelect(groupKey, isMultiSelect ? values : undefined)
    }, [filterGroups, onSelect])

    const handleYearChange = useCallback((value?: string) => {
      onSelect('year', value)
    }, [onSelect])

    const handleToggleModeration = useCallback(() => {
      const next = filter.moderation === 0 ? undefined : 0
      onSelect('moderation', next)
    }, [filter.moderation, onSelect])

    const handleToggleDraftsOnly = useCallback(() => {
      onSelect('draftsOnly', filter.draftsOnly ? undefined : true)
    }, [filter.draftsOnly, onSelect])

    const handleTogglePublishedOnly = useCallback(() => {
      onSelect('publishedOnly', filter.publishedOnly ? undefined : true)
    }, [filter.publishedOnly, onSelect])

    const handleToggleAllAuthorsUnpublishedOnly = useCallback(() => {
      onSelect('allAuthorsUnpublishedOnly', filter.allAuthorsUnpublishedOnly ? undefined : true)
    }, [filter.allAuthorsUnpublishedOnly, onSelect])

    const colors = useThemedColors()
    const hasConfirmedEmptyFacets = useSharedWebFilters && !isLoading && !isError &&
      !hasResultsLoading && !hasResultsError && total === 0 && !!settledEmptyFacetKeys?.length
    const visibleGroups = hasConfirmedEmptyFacets ? filterGroups.filter((group) => {
      if (group.options.length || !settledEmptyFacetKeys?.includes(group.key)) return true
      const value = filter[group.key as keyof FilterState]
      return Array.isArray(value) ? value.length > 0 : value != null && value !== ''
    }) : filterGroups
    const showEmptyHint = hasConfirmedEmptyFacets && visibleGroups.length < filterGroups.length

    const renderGroupOptions = useCallback<FilterGroupOptionSlot>((props) => (
      <CatalogFilterGroupOptions
        {...props}
        isLoading={isLoading}
      />
    ), [isLoading])

    const filtersElement = isError ? (
      <ErrorDisplay
        message={i18nT('map:hooks.map.useMapFilters.ne_udalos_zagruzit_filtry_4d480f39')}
        onRetry={onRetry}
        // The mobile/web overlay replaces the whole catalog. Without an
        // explicit dismiss action a failed filter-options request trapped the
        // user in the error sheet with no route back to the results.
        onDismiss={isMobile && !useSharedWebFilters ? onClose : undefined}
        showContact={false}
      />
    ) : (
      <ModernFilters
        initialViewportWidth={initialViewportWidth}
        useSharedWebFilters={useSharedWebFilters}
        filterGroups={visibleGroups}
        presetContent={presetContent}
        renderGroupOptions={renderGroupOptions}
        selectedFilters={filter as unknown as ModernFilterState}
        onFilterChange={handleFilterChange}
        onResetGroup={handleResetGroup}
        onClearAll={handleClearAll}
        yearResetRevision={yearResetRevision}
        resultsCount={hasResultsError ? undefined : total}
        resultsLoading={hasResultsLoading}
        isLoading={isLoading}
        year={filter.year}
        onYearChange={handleYearChange}
        showModeration={isSuper}
        moderationValue={filter.moderation}
        onToggleModeration={handleToggleModeration}
        showDraftsOnly={isMeTravel}
        draftsOnlyValue={filter.draftsOnly === true}
        onToggleDraftsOnly={handleToggleDraftsOnly}
        showPublishedOnly={isMeTravel}
        publishedOnlyValue={filter.publishedOnly === true}
        onTogglePublishedOnly={handleTogglePublishedOnly}
        showAllAuthorsUnpublishedOnly={isSuper && isMeTravel}
        allAuthorsUnpublishedOnlyValue={filter.allAuthorsUnpublishedOnly === true}
        onToggleAllAuthorsUnpublishedOnly={handleToggleAllAuthorsUnpublishedOnly}
        onClose={onClose}
      />
    )

    // На native мобильных панель фильтров — bottom-sheet в RN Modal (ModernFilters уже
    // содержит native sticky-футер «Показать результаты» и крестик, оба зовут onClose).
    if (Platform.OS !== 'web' && isMobile) {
      return (
        <Modal
          visible={isVisible}
          transparent
          animationType="slide"
          statusBarTranslucent
          onRequestClose={onClose}
        >
          <KeyboardAvoidingContainer style={overlayStyles.root}>
            <Pressable
              style={overlayStyles.backdrop}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={i18nT('travel:components.listTravel.SidebarFilters.zakryt_filtry_731ad4fb')}
            />
            <View style={overlayStyles.sheet}>{filtersElement}</View>
          </KeyboardAvoidingContainer>
        </Modal>
      )
    }

    // На web-mobile при скрытой панели ничего не рендерим, чтобы избежать лишнего DOM и CLS.
    if (Platform.OS === 'web' && isMobile && !isVisible) {
      return null
    }

    if (useSharedWebFilters && Platform.OS === 'web') {
      return (
        <CatalogFilterPanel
          title={i18nT('travel:components.listTravel.ModernFilters.filtry_11f4ea40')}
          testID="search-sidebar"
          overlay={isMobile}
          onClose={onClose}
          closeLabel={i18nT('travel:components.listTravel.ModernFilters.zakryt_filtry_65ea723a')}
          style={isMobile ? undefined : containerStyle}
        >
          {showEmptyHint && (
            <View testID="catalog-empty-facets" style={overlayStyles.emptyFacets}>
              <Text role="status" style={{ color: colors.textSecondary }}>
                {i18nT('travel:components.listTravel.ModernFilters.noOptionsForResults')}
              </Text>
              <Button
                size="sm"
                variant="secondary"
                label={i18nT('map:screens.tabs.PlacesScreen.ochistit_poisk_4f31e8e9')}
                onPress={() => setSearch('')}
              />
            </View>
          )}
          {filtersElement}
        </CatalogFilterPanel>
      )
    }
    return <View style={containerStyle}>{filtersElement}</View>
  }
)

const overlayStyles = StyleSheet.create({
  emptyFacets: { gap: DESIGN_TOKENS.spacing.xs, marginBottom: DESIGN_TOKENS.spacing.sm, alignItems: 'flex-start' },
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  sheet: {
    height: '88%',
    overflow: 'hidden',
  },
})

export default SidebarFilters
