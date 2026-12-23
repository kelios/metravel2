// FiltersPanel.tsx
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { View, Platform, UIManager, type TextInputInstance } from 'react-native';
import FiltersPanelFooter from '@/components/MapPage/FiltersPanelFooter';
import FiltersPanelHeader from '@/components/MapPage/FiltersPanelHeader';
import FiltersPanelBody from '@/components/MapPage/FiltersPanelBody';
import useFiltersPanelModel from '@/components/MapPage/useFiltersPanelModel';
import { useFilterState, useFilterActions, useFilterOverlays, useFilterRoute, useFilterMetrics } from '@/context/MapFiltersContext';
import type { RouteAddressDrafts } from '@/components/MapPage/RouteBuilder';
import { routeCtaLabel, routeCtaState } from './routeCtaLabel';
import { recoverWebFocus } from '@/utils/webFocusRecovery';

type EndpointDraft = { confirmed: string; text: string } | null;

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

/**
 * Simplified FiltersPanel - uses FiltersContext instead of props
 *
 * Props reduced from 30+ to just visibility flags.
 * All state comes from FiltersContext.
 *
 * @example
 * ```typescript
 * <FiltersProvider filters={...} filterValue={...} ...>
 *   <FiltersPanel hideTopControls={false} />
 * </FiltersProvider>
 * ```
 */
interface FiltersPanelProps {
  hideTopControls?: boolean;
  hideFooterCta?: boolean;
  /** Technical slots for the native bottom-sheet engine; product content stays shared. */
  ScrollComponent?: React.ElementType;
  renderFooter?: (footer: React.ReactNode) => React.ReactNode;
}

const ConnectedFooter = React.memo(function ConnectedFooter({
  ctaCanBuild, renderFooter, ...props
}: Omit<React.ComponentProps<typeof FiltersPanelFooter>, 'ctaLabel'> & { ctaCanBuild: boolean; renderFooter?: FiltersPanelProps['renderFooter'] }) {
  const { routeDistance } = useFilterMetrics();
  const ctaLabel = routeCtaLabel(routeCtaState({
    pending: Boolean(props.routingLoading), hasRoute: routeDistance != null, canBuild: ctaCanBuild,
  }));
  // Native sheet placement may reparent the node outside this provider. Resolve
  // metrics here and hand the slot the presentational element only.
  const footer = <FiltersPanelFooter {...props} ctaLabel={ctaLabel} />;
  return renderFooter ? <>{renderFooter(footer)}</> : footer;
});

const RouteHintLifecycle = React.memo(function RouteHintLifecycle({
  dismissed, onDismiss,
}: { dismissed: boolean; onDismiss?: () => void }) {
  const { routeDistance } = useFilterMetrics();
  useEffect(() => {
    if (routeDistance != null && !dismissed && onDismiss) onDismiss();
  }, [routeDistance, dismissed, onDismiss]);
  return null;
});

const FiltersPanel: React.FC<FiltersPanelProps> = ({
  hideTopControls = false,
  hideFooterCta = false,
  ScrollComponent,
  renderFooter,
}) => {
  // Get all state from context (instead of props)
  const {
    filters,
    filterValue,
    onFilterChange,
    resetFilters,
    overlayOptions,
    enabledOverlays,
    onOverlayToggle,
    onResetOverlays,
    travelsData,
    filteredTravelsData,
    resultsTotal,
    resultsTotalScope,
    categoryFacets,
    placeSearch,
    routeSearch,
    selectDepartureCity,
    isMobile,
    closeMenu,
    mode,
    setMode,
    transportMode,
    setTransportMode,
    startAddress,
    endAddress,
    routePoints,
    onRemoveRoutePoint,
    onClearRoute,
    swapStartEnd,
    routeHintDismissed,
    onRouteHintDismiss,
    onAddressSelect,
    onAddressClear,
    onRouteAddressDraftChange,
    routingLoading,
    routingError,
    onBuildRoute,
    mapUiApi,
    onOpenList,
    isBusy,
  } = { ...useFilterState(), ...useFilterActions(), ...useFilterOverlays(), ...useFilterRoute() };

  const [startDraft, setStartDraft] = useState<EndpointDraft>(null);
  const [endDraft, setEndDraft] = useState<EndpointDraft>(null);
  const startInput = useRef<TextInputInstance>(null);
  const endInput = useRef<TextInputInstance>(null);
  const hasConfirmedStart = routePoints.length > 0;
  useEffect(() => { setStartDraft(null); }, [mode, startAddress]);
  useEffect(() => { setEndDraft(null); }, [mode, hasConfirmedStart, endAddress]);

  const clearAddressDrafts = () => {
    setStartDraft(null);
    setEndDraft(null);
  };
  const startText = startDraft?.confirmed === startAddress ? startDraft.text : null;
  const endText = hasConfirmedStart && endDraft?.confirmed === endAddress ? endDraft.text : null;
  const hasAddressDraft = Platform.OS === 'web' && mode === 'route' && (startText !== null || endText !== null);
  useLayoutEffect(() => {
    if (!hasAddressDraft || !onRouteAddressDraftChange) return;
    onRouteAddressDraftChange(true);
    return () => onRouteAddressDraftChange(false);
  }, [hasAddressDraft, onRouteAddressDraftChange]);
  const addressDrafts: RouteAddressDrafts | undefined = Platform.OS === 'web' ? {
    start: {
      text: startText,
      onChange: text => setStartDraft(text === null ? null : { confirmed: startAddress, text }),
      inputRef: startInput,
    },
    end: {
      text: endText,
      onChange: text => setEndDraft(text === null ? null : { confirmed: endAddress, text }),
      inputRef: endInput,
    },
    active: hasAddressDraft,
    cancel: () => {
      clearAddressDrafts();
      if (Platform.OS === 'web') {
        const input = startText !== null ? startInput : endInput;
        requestAnimationFrame(() => recoverWebFocus(input.current));
      }
    },
  } : undefined;
  const clearRouteAndAddressDrafts = onClearRoute ? () => {
    clearAddressDrafts();
    onClearRoute();
  } : undefined;

  const {
    colors,
    styles,
    safeRemoveRoutePoint,
    safeResetFilters,
    safeCloseMenu,
    handleSetMode,
    hasActiveFilters,
    canBuildRoute,
    totalPoints,
  } = useFiltersPanelModel({
    isMobile,
    filterValue,
    travelsData,
    filteredTravelsData,
    mode,
    routePoints,
    onClearRoute,
    setMode,
    onRemoveRoutePoint,
    resetFilters,
    closeMenu,
    routeHintDismissed,
  });

  // #213 — «Сбросить фильтры» должен сбрасывать и оверлеи карты (спутник/погода/…),
  // иначе включённый Esri-слой остаётся поверх дефолтного OSM после сброса.
  const handleResetAll = useCallback(() => {
    setStartDraft(null);
    setEndDraft(null);
    safeResetFilters();
    onResetOverlays?.();
  }, [safeResetFilters, onResetOverlays]);

  const footer = hideFooterCta ? null : (
    <ConnectedFooter
      styles={styles}
      isMobile={isMobile}
      mode={mode}
      canBuildRoute={canBuildRoute && !hasAddressDraft}
      hasAddressDraft={hasAddressDraft}
      routePointsLength={routePoints.length}
      routingLoading={routingLoading}
      ctaCanBuild={canBuildRoute}
      renderFooter={renderFooter}
      onReset={handleResetAll}
      onBuildRoute={onBuildRoute}
      totalPoints={totalPoints}
      onOpenList={onOpenList}
      startAddress={startAddress}
      endAddress={endAddress}
    />
  );

  return (
    <View style={styles.card} testID="filters-panel">
      <RouteHintLifecycle dismissed={routeHintDismissed} onDismiss={onRouteHintDismiss} />
      {/* ✅ УЛУЧШЕНИЕ: Компактный header */}
      {!hideTopControls && (
        <FiltersPanelHeader
          colors={colors}
          styles={styles}
          isMobile={isMobile}
          totalPoints={totalPoints}
          totalScope={resultsTotalScope}
          mode={mode}
          radiusValue={filterValue.radius}
          onClose={safeCloseMenu}
          onModeChange={handleSetMode}
        />
      )}

      <FiltersPanelBody
        ScrollComponent={ScrollComponent}
        colors={colors}
        styles={styles}
        mode={mode}
        filters={filters}
        filterValue={filterValue}
        travelsData={travelsData}
        filteredTravelsData={filteredTravelsData}
        resultsTotal={resultsTotal}
        categoryFacets={categoryFacets}
        placeSearch={placeSearch}
        selectDepartureCity={selectDepartureCity}
        overlayOptions={overlayOptions}
        enabledOverlays={enabledOverlays}
        onOverlayToggle={onOverlayToggle}
        onResetOverlays={onResetOverlays}
        mapUiApi={mapUiApi}
        isMobile={isMobile}
        totalPoints={totalPoints}
        isBusy={isBusy}
        hasFilters={hasActiveFilters}
        canBuildRoute={canBuildRoute && !hasAddressDraft}
        onFilterChange={onFilterChange}
        onReset={handleResetAll}
        onOpenList={onOpenList}
        transportMode={transportMode}
        setTransportMode={setTransportMode}
        startAddress={startAddress}
        endAddress={endAddress}
        routingLoading={routingLoading}
        routingError={routingError}
        routeSearch={routeSearch}
        routePoints={routePoints}
        onRemoveRoutePoint={safeRemoveRoutePoint}
        onClearRoute={clearRouteAndAddressDrafts}
        swapStartEnd={swapStartEnd}
        onRetryRoute={onBuildRoute ?? undefined}
        onAddressSelect={onAddressSelect}
        onAddressClear={onAddressClear}
        addressDrafts={addressDrafts}
      />

      {/* Sticky footer CTA */}
      {footer}
    </View>
  );
};

// The web loader already needs this same panel and provider together.
export { FiltersProvider } from '@/context/MapFiltersContext';
export default React.memo(FiltersPanel);
