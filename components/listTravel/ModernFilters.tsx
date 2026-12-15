// Подкомпоненты вынесены в ./filters/
import { CATALOG_FILTER_PANEL } from '@/components/layout/catalogFilterPanelGeometry'
import React, { memo, useState, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Platform,
  Animated,
} from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import { getRouteLabel } from '@/utils/pluralize';
import { BREAKPOINTS } from './utils/listTravelConstants';
import { useResponsiveWidth } from '@/hooks/useResponsive';
import { resolveListTravelRawWidth } from './listTravelBaseModel';
import Button from '@/components/ui/Button';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';

// Подкомпоненты из filters/
import {
  FilterOptionItem,
  GroupClearButton,
  SortDropdown,
  StatusToggleRow,
  YearFilterInput,
  createModernFiltersStyles,
} from './filters';

export type { FilterOption, FilterGroup, FilterState } from './filters/types';
import type { FilterGroup, FilterState } from './filters/types';
import { translate as i18nT } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider'
import { webTitleRef } from '@/utils/webProps'
import { getFilterGroupResetState, getModernFiltersActiveCount } from '@/components/listTravel/filters/filterSelectionDefaults';
export { getModernFiltersActiveCount } from '@/components/listTravel/filters/filterSelectionDefaults';


function getModernFiltersReserveState(params: {
  filterGroups: FilterGroup[];
  isLoading: boolean;
  isNarrowWeb: boolean;
}) {
  const hasOptions = params.filterGroups.some((group) => (group.options || []).length > 0);
  const shouldReserveSpace = params.isLoading || !hasOptions;
  const reserveMinHeight =
    Platform.OS === 'web'
      ? params.isNarrowWeb
        ? 720
        : 760
      : 640;

  return {
    hasOptions,
    reserveMinHeight,
    shouldReserveSpace,
  };
}

function getModernFiltersViewportState(width: number, useSharedWebFilters: boolean) {
  // On compact web widths the sidebar is a fullscreen overlay, so it needs the sticky footer.
  const isNarrowWeb =
    Platform.OS === 'web'
      && width < (useSharedWebFilters ? CATALOG_FILTER_PANEL.embeddedMinWidth : BREAKPOINTS.DESKTOP);

  return {
    isNarrowWeb,
    shouldReserveResultsBadge: Platform.OS !== 'web' || isNarrowWeb,
    showsStickyFooter: Platform.OS !== 'web' || isNarrowWeb,
  };
}

function splitModernFilterGroups(filterGroups: FilterGroup[]) {
  return {
    groupsWithoutSort: filterGroups.filter((group) => group.key !== 'sort'),
    sortGroup: filterGroups.find((group) => group.key === 'sort'),
  };
}

function getModernFiltersResultsText(resultsCount?: number) {
  if (typeof resultsCount !== 'number') return '';
  return `${resultsCount} ${getRouteLabel(resultsCount)}`;
}

function blurActiveWebElement() {
  if (typeof document === 'undefined') return;
  const activeElement = document.activeElement as { blur?: () => void } | null;
  activeElement?.blur?.();
}

function getOrderedModernFilterOptions(group: FilterGroup, selectedFilters: FilterState) {
  const rawSelected = selectedFilters[group.key];
  const isMultiSelect = group.multiSelect !== false;
  const selectedArray = isMultiSelect
    ? Array.isArray(rawSelected)
      ? rawSelected
      : []
    : rawSelected !== undefined && rawSelected !== null && (rawSelected as any) !== ''
      ? [rawSelected].flat()
      : [];
  const selectedSet = new Set(selectedArray.map(String));
  const selectedNames = group.options
    .filter((option) => selectedSet.has(String(option.id)))
    .map((option) => option.name);
  const orderedOptions = group.options.slice().sort((a, b) => {
    const aSelected = selectedSet.has(String(a.id));
    const bSelected = selectedSet.has(String(b.id));
    if (aSelected === bSelected) return 0;
    return aSelected ? -1 : 1;
  });

  return {
    isMultiSelect,
    orderedOptions,
    selectedArray,
    selectedCount: selectedArray.length,
    selectedNames,
    selectedSet,
  };
}

interface ModernFiltersProps {
  initialViewportWidth?: number;
  useSharedWebFilters?: boolean;
  filterGroups: FilterGroup[];
  selectedFilters: FilterState;
  /** Выбор по умолчанию экрана: совпадающие с ним группы не считаются активными. */
  defaultSelectedFilters?: Partial<FilterState>;
  onFilterChange: (groupKey: string, optionId: string) => void;
  onResetGroup: (groupKey: string, values: string[]) => void;
  onClearAll: () => void;
  yearResetRevision?: number;
  clearAllLabel?: string;
  resultsCount?: number;
  resultsLoading?: boolean;
  resultsError?: boolean;
  isCompact?: boolean;
  isLoading?: boolean;
  year?: string | number | undefined;
  onYearChange?: (value: string | undefined) => void;
  showModeration?: boolean;
  moderationValue?: number | undefined;
  onToggleModeration?: () => void;
  showDraftsOnly?: boolean;
  draftsOnlyValue?: boolean;
  onToggleDraftsOnly?: () => void;
  showPublishedOnly?: boolean;
  publishedOnlyValue?: boolean;
  onTogglePublishedOnly?: () => void;
  showAllAuthorsUnpublishedOnly?: boolean;
  allAuthorsUnpublishedOnlyValue?: boolean;
  onToggleAllAuthorsUnpublishedOnly?: () => void;
  onApply?: () => void;
  onClose?: () => void;
  optionalHint?: boolean;
  embeddedSidebar?: boolean;
}

const ModernFilters: React.FC<ModernFiltersProps> = memo(({
  initialViewportWidth,
  useSharedWebFilters = false,
  filterGroups,
  selectedFilters,
  defaultSelectedFilters,
  onFilterChange,
  onResetGroup,
  onClearAll,
  yearResetRevision,
  clearAllLabel,
  resultsCount,
  resultsLoading = false,
  resultsError = false,
  isCompact = false,
  isLoading = false,
  year,
  onYearChange,
  showModeration,
  moderationValue,
  onToggleModeration,
  showDraftsOnly,
  draftsOnlyValue,
  onToggleDraftsOnly,
  showPublishedOnly,
  publishedOnlyValue,
  onTogglePublishedOnly,
  showAllAuthorsUnpublishedOnly,
  allAuthorsUnpublishedOnlyValue,
  onToggleAllAuthorsUnpublishedOnly,
  onApply,
  onClose,
  optionalHint = false,
  embeddedSidebar = false,
}) => {
  const { t } = useTranslation();
  const colors = useThemedColors();
  const styles = useMemo(() => createModernFiltersStyles(colors), [colors]);
  const responsiveWidth = useResponsiveWidth();
  // The sidebar mounts after the catalog knows its width; do not replay a narrow frame.
  const viewportWidth = resolveListTravelRawWidth(responsiveWidth, initialViewportWidth);

  const { isNarrowWeb, showsStickyFooter } = getModernFiltersViewportState(viewportWidth, useSharedWebFilters);
  const useOverlayChrome = !embeddedSidebar && isNarrowWeb;
  const shouldShowStickyFooter = !embeddedSidebar && showsStickyFooter;
  const { reserveMinHeight, shouldReserveSpace } = getModernFiltersReserveState({
    filterGroups,
    isLoading,
    isNarrowWeb: useOverlayChrome,
  });
  const [localYearResetRevision, setLocalYearResetRevision] = useState(0);
  const handleClearAll = () => {
    if (yearResetRevision === undefined) setLocalYearResetRevision((previous) => previous + 1);
    onClearAll();
  };
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => {
    // На десктопе раскрываем первые 2 группы фильтров по умолчанию для улучшения обнаруживаемости.
    // На мобильном и в overlay-режиме все свёрнуты — экономим место.
    if (Platform.OS !== 'web' || isNarrowWeb) return new Set<string>();
    const nonSortGroups = filterGroups.filter(g => g.key !== 'sort');
    return new Set(nonSortGroups.slice(0, 2).map(g => g.key));
  });
  const [animatedValues] = useState(() =>
    filterGroups.reduce((acc, group) => {
      acc[group.key] = new Animated.Value(1);
      return acc;
    }, {} as Record<string, Animated.Value>)
  );
  const appliedDesktopDefaultsRef = useRef(Platform.OS !== 'web' || viewportWidth > 0);

  useEffect(() => {
    if (Platform.OS !== 'web' || appliedDesktopDefaultsRef.current || viewportWidth <= 0) return;
    appliedDesktopDefaultsRef.current = true;
    if (isNarrowWeb) return;

    setExpandedGroups((current) => {
      if (current.size > 0) return current;
      const nonSortGroups = filterGroups.filter((group) => group.key !== 'sort');
      return new Set(nonSortGroups.slice(0, 2).map((group) => group.key));
    });
  }, [filterGroups, isNarrowWeb, viewportWidth]);

  const toggleGroup = useCallback((groupKey: string) => {
    setExpandedGroups(prev => {
      const next = new Set(prev);

      if (!animatedValues[groupKey]) {
        animatedValues[groupKey] = new Animated.Value(next.has(groupKey) ? 1 : 0);
      }

      const animated = animatedValues[groupKey];
      if (!animated) {
        return next;
      }

      if (next.has(groupKey)) {
        next.delete(groupKey);
        Animated.timing(animated, {
          toValue: 0,
          duration: DESIGN_TOKENS.animations.duration.normal,
          useNativeDriver: false,
        }).start();
      } else {
        next.add(groupKey);
        Animated.timing(animated, {
          toValue: 1,
          duration: DESIGN_TOKENS.animations.duration.normal,
          useNativeDriver: false,
        }).start();
      }
      return next;
    });
  }, [animatedValues]);

  const activeFiltersCount = useMemo(
    () => getModernFiltersActiveCount(selectedFilters, defaultSelectedFilters),
    [selectedFilters, defaultSelectedFilters],
  );
  const { groupsWithoutSort, sortGroup } = useMemo(() => splitModernFilterGroups(filterGroups), [filterGroups]);
  const useStackedHeader = Platform.OS === 'web' && useOverlayChrome;
  // #3538: на native с активными фильтрами шапка — две строки (заголовок+чип,
  // ниже действия): ряд не вмещает «Сбросить N» ни на телефоне, ни в iPad-сайдбаре.
  const useNativeStackedHeader = Platform.OS !== 'web' && activeFiltersCount > 0;
  // Icon-only toggle on native: the «Развернуть/Свернуть» label widens headerRight and
  // overlaps the results chip on Android (F-39). Keep the label only on narrow web.
  const showToggleAllLabel = Platform.OS === 'web' && useOverlayChrome;

  const allGroupKeys = useMemo(() => groupsWithoutSort.map((g) => g.key), [groupsWithoutSort]);

  const areAllGroupsExpanded = useMemo(
    () => allGroupKeys.length > 0 && allGroupKeys.every((key) => expandedGroups.has(key)),
    [allGroupKeys, expandedGroups],
  );

  const resultsText = useMemo(() => getModernFiltersResultsText(resultsCount), [resultsCount]);
  const resultsStatusText = resultsError
    ? t('common:feedback.actionError')
    : resultsLoading
      ? t('home:app.tabs.index.zagruzhaem_4bc2d2f4')
      : '';
  const orderedOptionsByGroup = useMemo(() => {
    const map: Record<string, ReturnType<typeof getOrderedModernFilterOptions>> = {};
    for (const group of groupsWithoutSort) {
      map[group.key] = getOrderedModernFilterOptions(group, selectedFilters);
    }
    return map;
  }, [groupsWithoutSort, selectedFilters]);
  // Later groups have no final position until this expanded dictionary resolves.
  // Mount them with the ready content instead of moving clipped headers into view.
  const loadingGroupIndex = isLoading
    ? groupsWithoutSort.findIndex((group) => expandedGroups.has(group.key) && group.options.length === 0)
    : -1;
  const hasStatusToggles =
    (showPublishedOnly && !!onTogglePublishedOnly) ||
    (showDraftsOnly && !!onToggleDraftsOnly) ||
    (showModeration && !!onToggleModeration) ||
    (showAllAuthorsUnpublishedOnly && !!onToggleAllAuthorsUnpublishedOnly);
  const handleDismissFilters = useCallback(() => {
    blurActiveWebElement();
    onClose?.();
  }, [onClose]);

  const handleApplyFilters = () => {
    blurActiveWebElement();
    if (onClose) onClose();
    else onApply?.();
  };
  const applyLabel = activeFiltersCount > 0
    ? i18nT('travel:components.listTravel.ModernFilters.pokazat_rezultaty_value1_46ec1ee2', { value1: activeFiltersCount })
    : i18nT('travel:components.listTravel.ModernFilters.pokazat_rezultaty_0c2ce1f0');
  const applyAccessibilityLabel = activeFiltersCount > 0
    ? i18nT('travel:components.listTravel.ModernFilters.pokazat_rezultaty_filtrov_value1_7e4c6fc1', { value1: activeFiltersCount })
    : applyLabel;

  return (
    <View
      style={[
        styles.container,
        isCompact && styles.containerCompact,
        Platform.OS !== 'web' && styles.containerMobile,
        Platform.OS === 'web' && useOverlayChrome && styles.containerWebFull,
        shouldReserveSpace && { minHeight: reserveMinHeight },
        useSharedWebFilters && styles.containerInSharedWebPanel,
        useSharedWebFilters && useOverlayChrome && { height: 'auto', maxHeight: '100%', minHeight: 0 },
      ]}
    >
      <View
        style={[
          styles.topChrome,
          useSharedWebFilters && styles.topChromeInSharedWebPanel,
          (Platform.OS !== 'web' || useOverlayChrome) && styles.topChromeCompact,
        ]}
      >
        {/* Header — single compact row */}
        <View
          style={[
            styles.header,
            useSharedWebFilters && styles.headerCompactWeb,
            useStackedHeader && styles.headerStacked,
            useNativeStackedHeader && styles.headerNativeStacked,
          ]}
          testID="filters-header"
        >
          <View
            style={[
              styles.headerLeft,
              useStackedHeader && styles.headerLeftStacked,
              embeddedSidebar && styles.headerLeftEmbeddedSidebar,
              useNativeStackedHeader && styles.headerLeftNativeStacked,
            ]}
            testID="filters-header-left"
          >
            {Platform.OS !== 'web' && (
              <>
                <Feather name="filter" size={16} color={colors.primaryDark} />
                <Text style={styles.headerTitle}>{i18nT('travel:components.listTravel.ModernFilters.filtry_11f4ea40')}</Text>
              </>
            )}
            {optionalHint && <Text style={styles.optionalHint}>{i18nT('travel:components.listTravel.ModernFilters.neobyazatelno_6bf70c13')}</Text>}
            {(!!resultsText || !!resultsStatusText) && (
              <View
                style={[
                  styles.headerCountChip,
                  embeddedSidebar && styles.headerCountChipEmbeddedSidebar,
                  useSharedWebFilters && styles.headerCountChipCompactWeb,
                  !!resultsStatusText && { flexShrink: 1 },
                ]}
                testID="filters-results-chip"
              >
                {!!resultsText && <Text style={styles.headerCountChipText} numberOfLines={1}>{resultsText}</Text>}
                {!!resultsStatusText && (
                  <Text style={styles.headerCountChipText} testID="filters-results-status" accessibilityLiveRegion="polite">
                    {resultsStatusText}
                  </Text>
                )}
              </View>
            )}
          </View>
          <View
            style={[
              styles.headerRight,
              useSharedWebFilters && styles.headerRightCompactWeb,
              useStackedHeader && styles.headerRightStacked,
              useNativeStackedHeader && styles.headerRightNativeStacked,
            ]}
            testID="filters-header-right"
          >
            {activeFiltersCount > 0 && (useSharedWebFilters ? (
              <Button
                label={clearAllLabel ?? i18nT('travel:components.listTravel.ModernFilters.sbrosit_2f0ddae1')}
                accessibilityLabel={clearAllLabel ?? i18nT('travel:components.listTravel.ModernFilters.ochistit_vse_filtry_value1_0badfc04', { value1: activeFiltersCount })}
                variant="ghost"
                size="sm"
                // Узкий сайдбар: с паддингом `sm` по умолчанию кнопка отнимала у
                // чипа «455 маршрутов» место и он обрезался до «455 мар…» (#3918).
                style={styles.clearAllCompact}
                onPress={handleClearAll}
              />
            ) : (
              <Pressable
                onPress={handleClearAll}
                style={({ hovered, pressed }) => [
                  styles.clearButton,
                  (hovered || pressed) && styles.clearButtonPressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel={clearAllLabel ?? i18nT('travel:components.listTravel.ModernFilters.ochistit_vse_filtry_value1_0badfc04', { value1: activeFiltersCount })}
              >
                <Text style={styles.clearButtonText}>{clearAllLabel ?? i18nT('travel:components.listTravel.ModernFilters.sbrosit_2f0ddae1')}</Text>
                <View style={styles.clearButtonCountBadge}>
                  <Text style={styles.clearButtonCountText}>{activeFiltersCount}</Text>
                </View>
              </Pressable>
            ))}
            <Pressable
              testID="toggle-all-groups"
              onPress={() => {
                const allKeys = groupsWithoutSort.map((g) => g.key);
                const allExpanded = allKeys.every((key) => expandedGroups.has(key));
                const next = new Set<string>();

                allKeys.forEach((key) => {
                  if (!animatedValues[key]) {
                    animatedValues[key] = new Animated.Value(allExpanded ? 1 : 0);
                  }
                  const animated = animatedValues[key];
                  Animated.timing(animated, {
                    toValue: allExpanded ? 0 : 1,
                    duration: DESIGN_TOKENS.animations.duration.normal,
                    useNativeDriver: false,
                  }).start();

                  if (!allExpanded) {
                    next.add(key);
                  }
                });

                if (allExpanded) {
                  setExpandedGroups(new Set());
                } else {
                  setExpandedGroups(next);
                }
              }}
              style={({ hovered, pressed }) => [
                styles.toggleAllButton,
                showToggleAllLabel && styles.toggleAllButtonWide,
                (hovered || pressed) && styles.toggleAllButtonPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={areAllGroupsExpanded ? i18nT('travel:components.listTravel.ModernFilters.svernut_vse_gruppy_filtrov_c5e05236') : i18nT('travel:components.listTravel.ModernFilters.razvernut_vse_gruppy_filtrov_1022c93e')}
              ref={webTitleRef(areAllGroupsExpanded ? i18nT('travel:components.listTravel.ModernFilters.svernut_vse_957f730d') : i18nT('travel:components.listTravel.ModernFilters.razvernut_vse_a8506446'))}
            >
              <View style={styles.toggleAllButtonInner}>
                <Feather
                  name={areAllGroupsExpanded ? 'chevrons-up' : 'chevrons-down'}
                  size={16}
                  color={colors.primaryDark}
                />
                {showToggleAllLabel && (
                  <Text style={styles.toggleAllButtonText} numberOfLines={1}>
                    {areAllGroupsExpanded ? i18nT('travel:components.listTravel.ModernFilters.svernut_1fb6fffb') : i18nT('travel:components.listTravel.ModernFilters.razvernut_69ed5231')}
                  </Text>
                )}
              </View>
            </Pressable>
            {onClose && !useSharedWebFilters && (
              <Pressable
                onPress={handleDismissFilters}
                style={({ hovered, pressed }) => [
                  styles.closeButton,
                  (hovered || pressed) && styles.closeButtonPressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel={i18nT('travel:components.listTravel.ModernFilters.zakryt_filtry_65ea723a')}
              >
                <Feather name="x" size={20} color={colors.textSecondary} />
              </Pressable>
            )}
          </View>
        </View>

        {/* Статус публикации: опубликованные / черновики / на модерации.
            Пустая обёртка не рендерится: её marginBottom раздувал зазор над «Годом». */}
        {hasStatusToggles && (
          <View style={styles.extraFilters}>
            {showPublishedOnly && onTogglePublishedOnly && (
              <StatusToggleRow
                testID="filter-published-only"
                label={i18nT('travel:components.listTravel.ModernFilters.status.publishedOnly')}
                hint={i18nT('travel:components.listTravel.ModernFilters.status.publishedOnlyHint')}
                checked={!!publishedOnlyValue}
                onToggle={onTogglePublishedOnly}
                styles={styles}
                checkColor={colors.textOnPrimary}
              />
            )}
            {showDraftsOnly && onToggleDraftsOnly && (
              <StatusToggleRow
                testID="filter-drafts-only"
                label={i18nT('travel:components.listTravel.ModernFilters.pokazat_chernoviki_721ba67a')}
                hint={i18nT('travel:components.listTravel.ModernFilters.pokazyvat_tolko_chernoviki_avtora_266b3f38')}
                checked={!!draftsOnlyValue}
                onToggle={onToggleDraftsOnly}
                styles={styles}
                checkColor={colors.textOnPrimary}
              />
            )}
            {showModeration && onToggleModeration && (
              <StatusToggleRow
                testID="filter-moderation-only"
                label={i18nT('travel:components.listTravel.ModernFilters.tolko_na_moderatsii_2663efb3')}
                hint={i18nT('travel:components.listTravel.ModernFilters.pokazyvat_tolko_puteshestviya_ozhidayuschie__3e7a3fd7')}
                checked={moderationValue === 0}
                onToggle={onToggleModeration}
                styles={styles}
                checkColor={colors.textOnPrimary}
              />
            )}
            {showAllAuthorsUnpublishedOnly && onToggleAllAuthorsUnpublishedOnly && (
              <StatusToggleRow
                testID="filter-all-authors-unpublished-only"
                label={t('travel:components.listTravel.ModernFilters.status.allAuthorsUnpublishedOnly')}
                hint={t('travel:components.listTravel.ModernFilters.status.allAuthorsUnpublishedOnlyHint')}
                checked={!!allAuthorsUnpublishedOnlyValue}
                onToggle={onToggleAllAuthorsUnpublishedOnly}
                styles={styles}
                checkColor={colors.textOnPrimary}
              />
            )}
          </View>
        )}

        {/* Sort (collapsible dropdown) */}
        {sortGroup && (
          <SortDropdown
            sortGroup={sortGroup}
            selectedFilters={selectedFilters}
            onFilterChange={onFilterChange}
            styles={styles}
            colors={colors}
          />
        )}

        {/* Year (always visible, not inside the scrollable list) */}
        {onYearChange && (
          <YearFilterInput key={yearResetRevision ?? localYearResetRevision} year={year} onYearChange={onYearChange} styles={styles} colors={colors} />
        )}
      </View>

      {/* Filter Groups */}
      <ScrollView
        testID="filter-scrollview"
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {groupsWithoutSort.map((group, index) => {
          if (loadingGroupIndex >= 0 && index > loadingGroupIndex) return null;
          const isExpanded = expandedGroups.has(group.key);
          const {
            isMultiSelect,
            orderedOptions,
            selectedArray,
            selectedCount,
            selectedNames,
            selectedSet,
          } = orderedOptionsByGroup[group.key];
          const resetState = getFilterGroupResetState(selectedArray, defaultSelectedFilters?.[group.key]);

          return (
            <View
              key={group.key}
              style={[
                styles.filterGroup,
                index === groupsWithoutSort.length - 1 && styles.filterGroupLast
              ]}
            >
              {/* Group Header */}
              <View style={styles.groupHeader}>
                <Pressable
                  onPress={() => toggleGroup(group.key)}
                  style={({ hovered, pressed }) => [
                    styles.groupHeaderLeft,
                    styles.groupHeaderButton,
                    isExpanded && styles.groupHeaderButtonExpanded,
                    (hovered || pressed) && styles.groupHeaderButtonPressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`${isExpanded ? i18nT('travel:components.listTravel.ModernFilters.svernut_1fb6fffb') : i18nT('travel:components.listTravel.ModernFilters.razvernut_69ed5231')} ${group.title}`}
                  accessibilityState={{ expanded: isExpanded }}
                >
                  {group.icon && (
                    <View style={styles.iconSlot16}>
                      <Feather
                        name={group.icon as any}
                        size={16}
                        color={colors.textMuted}
                      />
                    </View>
                  )}
                  <Text style={styles.groupTitle} numberOfLines={1}>{group.title}</Text>
                  {selectedCount > 0 && (
                    <View style={styles.selectedBadge}>
                      <Text style={styles.selectedBadgeText}>{selectedCount}</Text>
                    </View>
                  )}
                  <View style={styles.iconSlot18}>
                    <Feather
                      name={isExpanded ? "chevron-up" : "chevron-down"}
                      size={18}
                      color={colors.textMuted}
                    />
                  </View>
                </Pressable>
                {/* Без сброса пустой слот с marginLeft отнимал у заголовка группы
                    8px, и правый край групп не совпадал с «Годом» и шапкой. */}
                {resetState.isResettable && (
                  <View style={styles.groupHeaderRight}>
                    <GroupClearButton
                      onPress={() => onResetGroup(group.key, resetState.resetValues)}
                      count={resetState.count}
                      colors={colors}
                    />
                  </View>
                )}
              </View>

              {/* Group Options */}
              {isExpanded && (
                <Animated.View
                  style={[
                    styles.groupContent as any,
                    {
                      opacity: animatedValues[group.key],
                    } as any
                  ]}
                >
                  {selectedCount > 0 && (
                    <View
                      style={styles.selectedSummaryRow}
                      accessibilityLabel={i18nT('travel:components.listTravel.ModernFilters.vybrano_value1_08feb12d', { value1: selectedNames.length > 0 ? selectedNames.join(', ') : selectedArray.join(', ') })}
                    >
                      {(selectedNames.length > 0 ? selectedNames : selectedArray.map(String)).map((name) => (
                        <View key={`${group.key}-${name}`} style={styles.selectedSummaryChip}>
                          <Text style={styles.selectedSummaryText} numberOfLines={1}>
                            {name}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}
                  {isLoading && orderedOptions.length === 0 && (
                    <View
                      testID={`filter-options-loading-${group.key}`}
                      style={styles.groupLoadingContent}
                      accessibilityElementsHidden
                      importantForAccessibility="no-hide-descendants"
                      pointerEvents="none"
                    >
                      {Array.from({ length: 16 }, (_, row) => (
                        <View key={row} style={styles.filterOption}>
                          <SkeletonLoader width={20} height={20} />
                          <SkeletonLoader width="65%" height={16} style={styles.filterOptionText} />
                        </View>
                      ))}
                    </View>
                  )}
                  {orderedOptions.map(option => {
                    const optionId = String(option.id);
                    const isSelected = selectedSet.has(optionId);

                    return (
                      <FilterOptionItem
                        key={option.id}
                        option={option}
                        isSelected={isSelected}
                        isMultiSelect={isMultiSelect}
                        onPress={() => onFilterChange(group.key, option.id)}
                        styles={styles}
                        colors={colors}
                      />
                    );
                  })}
                </Animated.View>
              )}
            </View>
          );
        })}
      </ScrollView>

      {/* Apply / Reset Buttons (Mobile: native + web-narrow) — sticky footer вне ScrollView */}
      {shouldShowStickyFooter && (
        <View style={[styles.applyButtonContainer, useSharedWebFilters && styles.applyButtonContainerInSharedWebPanel]} testID="filters-apply-footer">
          {activeFiltersCount > 0 && (useSharedWebFilters ? (
            <Button
              label={clearAllLabel ?? i18nT('travel:components.listTravel.ModernFilters.sbrosit_vse_325adc51')}
              accessibilityLabel={clearAllLabel ?? i18nT('travel:components.listTravel.ModernFilters.sbrosit_vse_filtry_value1_7c7447fa', { value1: activeFiltersCount })}
              variant="ghost"
              onPress={handleClearAll}
            />
          ) : (
            <Pressable
              style={({ hovered, pressed }) => [
                styles.resetMobileButton,
                (hovered || pressed) && styles.resetMobileButtonPressed,
              ]}
              onPress={handleClearAll}
              accessibilityRole="button"
              accessibilityLabel={clearAllLabel ?? i18nT('travel:components.listTravel.ModernFilters.sbrosit_vse_filtry_value1_7c7447fa', { value1: activeFiltersCount })}
            >
              <Text style={styles.resetMobileButtonText}>{clearAllLabel ?? i18nT('travel:components.listTravel.ModernFilters.sbrosit_vse_325adc51')}</Text>
            </Pressable>
          ))}
          {useSharedWebFilters ? (
            <Button
              testID="filters-apply-button"
              label={applyLabel}
              accessibilityLabel={applyAccessibilityLabel}
              onPress={handleApplyFilters}
            />
          ) : (
            <Pressable
              testID="filters-apply-button"
              style={({ hovered, pressed }) => [
                styles.applyButton,
                (hovered || pressed) && styles.applyButtonPressed,
              ]}
              onPress={handleApplyFilters}
              accessibilityRole="button"
              accessibilityLabel={applyAccessibilityLabel}
            >
              <Text style={styles.applyButtonText}>{applyLabel}</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
});

ModernFilters.displayName = 'ModernFilters';


export default ModernFilters;
