// FiltersPanel.tsx
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { View, Platform, UIManager, type TextInputInstance } from 'react-native';
import FiltersPanelFooter from '@/components/MapPage/FiltersPanelFooter';
import FiltersPanelHeader from '@/components/MapPage/FiltersPanelHeader';
import FiltersPanelBody from '@/components/MapPage/FiltersPanelBody';
import useFiltersPanelModel from '@/components/MapPage/useFiltersPanelModel';
import { useFiltersContext } from '@/context/MapFiltersContext';
import type { RouteAddressDrafts } from '@/components/MapPage/RouteBuilder';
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
    routeDistance,
    routeDuration,
    routeElevationGain,
    routeElevationLoss,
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
    userLocation,
    onPlaceSelect,
    onOpenList,
    isBusy,
  } = useFiltersContext();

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
    ctaLabel,
    totalPoints,
  } = useFiltersPanelModel({
    isMobile,
    filterValue,
    travelsData,
    filteredTravelsData,
    mode,
    routePoints,
    routingLoading,
    routeDistance,
    onClearRoute,
    setMode,
    onRemoveRoutePoint,
    resetFilters,
    closeMenu,
    routeHintDismissed,
    onRouteHintDismiss,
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
    <FiltersPanelFooter
      styles={styles}
      isMobile={isMobile}
      mode={mode}
      canBuildRoute={canBuildRoute && !hasAddressDraft}
      hasAddressDraft={hasAddressDraft}
      routePointsLength={routePoints.length}
      routingLoading={routingLoading}
      ctaLabel={ctaLabel}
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
        routeDistance={routeDistance}
        routeDuration={routeDuration}
        routeElevationGain={routeElevationGain}
        routeElevationLoss={routeElevationLoss}
        routePoints={routePoints}
        onRemoveRoutePoint={safeRemoveRoutePoint}
        onClearRoute={clearRouteAndAddressDrafts}
        swapStartEnd={swapStartEnd}
        onRetryRoute={onBuildRoute ?? undefined}
        onAddressSelect={onAddressSelect}
        onAddressClear={onAddressClear}
        addressDrafts={addressDrafts}
        userLocation={userLocation}
        onPlaceSelect={onPlaceSelect}
      />

      {/* Sticky footer CTA */}
      {footer && (renderFooter ? renderFooter(footer) : footer)}
    </View>
  );
};

export default React.memo(FiltersPanel);
