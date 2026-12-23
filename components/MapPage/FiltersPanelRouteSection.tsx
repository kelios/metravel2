import React, { useMemo } from 'react'
import { Platform, Text, View } from 'react-native'
import { haversineMeters as haversineMetersLatLng } from '@/utils/geoDistance'

import Button from '@/components/ui/Button'
import Chip from '@/components/ui/Chip'
import IconButton from '@/components/ui/IconButton'
import RouteBuilder, { type RouteAddressDrafts } from '@/components/MapPage/RouteBuilder'
import RoutingStatus from '@/components/MapPage/RoutingStatus'
import WalkShare from './WalkShare'
import RouteModeShare from './RouteModeShare'
import MapRoutePlanTransfer from './MapRoutePlanTransfer'
import MapRouteCorridorControl from './MapRouteCorridorControl'
import MapBikeProfileControl from './MapBikeProfileControl'
import RouteStepBlock from '@/components/MapPage/RouteStepBlock'
import SegmentedControl from '@/components/MapPage/SegmentedControl'
import ValidationMessage from '@/components/MapPage/ValidationMessage'
import MapIcon from './MapIcon'
import { RouteValidator } from '@/utils/routeValidator'
import type { ThemedColors } from '@/hooks/useTheme'
import type { MapRouteAddressSelect } from '@/context/MapFiltersContext'
import type { RoutePoint } from '@/types/route'
import type { MapRouteSearchFeedback } from '@/types/mapUi'
import {
  getTransportLabel,
  getTransportModes,
  TRANSPORT_SPEED_KMH,
  type TransportMode,
} from './transportModes'
import { translate as i18nT, translatePlural } from '@/i18n'


/**
 * Видимый круг «удалить точку» в лёгком списке; нажимаемая рамка — 44dp (#1739).
 * Запас (44 - 32) / 2 = 6 даёт `lightPointRow` своим `paddingVertical: 6`, иначе
 * рамка вышла бы за границы ряда и на Android тач по ней бы не проходил.
 */
const LIGHT_POINT_REMOVE_VISUAL_SIZE = 32

function haversineMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
) {
  return haversineMetersLatLng(a.lat, a.lng, b.lat, b.lng)
}

function sumHaversineDistance(points: RoutePoint[]) {
  let total = 0
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1]?.coordinates
    const next = points[i]?.coordinates
    if (!prev || !next) continue
    if (
      !Number.isFinite(prev.lat) ||
      !Number.isFinite(prev.lng) ||
      !Number.isFinite(next.lat) ||
      !Number.isFinite(next.lng)
    ) {
      continue
    }
    total += haversineMeters(
      { lat: prev.lat, lng: prev.lng },
      { lat: next.lat, lng: next.lng },
    )
  }
  return Number.isFinite(total) ? total : 0
}

function estimateDurationSeconds(meters: number, mode: TransportMode) {
  if (!Number.isFinite(meters) || meters <= 0) return 0
  const speed = TRANSPORT_SPEED_KMH[mode] ?? TRANSPORT_SPEED_KMH.car
  const seconds = Math.round((meters / 1000 / speed) * 3600)
  return Number.isFinite(seconds) ? seconds : 0
}

interface FiltersPanelRouteSectionProps {
  colors: ThemedColors
  styles: any
  isMobile?: boolean
  mode: 'radius' | 'route'
  transportMode: TransportMode
  setTransportMode: (m: TransportMode) => void
  startAddress: string
  endAddress: string
  routingLoading?: boolean
  routingError?: string | boolean | null
  /** Есть только при сбое `travels/near-route`: без него пустая карта читалась как «по пути ничего нет». */
  routeSearch?: MapRouteSearchFeedback
  routeDistance?: number | null
  routeDuration?: number | null
  routeElevationGain?: number | null
  routeElevationLoss?: number | null
  routePoints?: RoutePoint[]
  onRemoveRoutePoint?: (id: string) => void
  onClearRoute?: () => void
  swapStartEnd?: () => void
  onRetryRoute?: () => void
  onAddressSelect?: MapRouteAddressSelect
  onAddressClear?: (isStart: boolean) => void
  addressDrafts?: RouteAddressDrafts
}

const FiltersPanelRouteSection: React.FC<FiltersPanelRouteSectionProps> = ({
  colors,
  styles,
  isMobile = false,
  mode,
  transportMode,
  setTransportMode,
  startAddress,
  endAddress,
  routingLoading,
  routingError,
  routeSearch,
  routeDistance,
  routeDuration,
  routeElevationGain,
  routeElevationLoss,
  routePoints = [],
  onRemoveRoutePoint,
  onClearRoute,
  swapStartEnd,
  onRetryRoute,
  onAddressSelect,
  onAddressClear,
  addressDrafts,
}) => {
  // #1491: те же четыре слота стилей получает панель планировщика поездки —
  // разметка шага одна на два экрана, токены остаются за поверхностью.
  const stepStyles = useMemo(
    () => ({
      block: styles.lightStepBlock,
      header: styles.lightStepHeader,
      number: styles.lightStepNumber,
      title: styles.lightStepTitle,
    }),
    [styles],
  )

  const startSelected = !!routePoints[0]
  const endSelected = !!routePoints[1]
  const hasTwoPoints = mode === 'route' && routePoints.length >= 2
  const remainingPoints = Math.max(0, 2 - routePoints.length)
  const selectedTransportLabel = getTransportLabel(transportMode)
  const hasAddressDraft = Platform.OS === 'web' && addressDrafts?.active === true

  const validation = useMemo(() => {
    if (mode === 'route' && routePoints.length > 0) {
      return RouteValidator.validate(routePoints)
    }
    return { valid: true, errors: [], warnings: [] }
  }, [mode, routePoints])

  const fallbackDistanceMeters = useMemo(
    () => (hasTwoPoints ? sumHaversineDistance(routePoints) : 0),
    [hasTwoPoints, routePoints],
  )

  const storeDistance = typeof routeDistance === 'number' ? routeDistance : 0
  const storeDuration = typeof routeDuration === 'number' ? routeDuration : 0
  const effectiveDistance = storeDistance > 0 ? storeDistance : fallbackDistanceMeters
  const effectiveDuration =
    storeDuration > 0 ? storeDuration : estimateDurationSeconds(effectiveDistance, transportMode)
  const isEstimated = !(storeDistance > 0 && storeDuration > 0)
  const shouldShowRouteStats =
    hasTwoPoints && !hasAddressDraft &&
    (Boolean(routingLoading) ||
      Boolean(routingError) ||
      effectiveDistance > 0 ||
      effectiveDuration > 0)

  return (
    <View style={[styles.section, styles.routeSectionCompact]}>
      <RouteStepBlock
        step={1}
        title={i18nT('map:components.MapPage.FiltersPanelRouteSection.transport_aa70a7ea')}
        styles={stepStyles}
        aside={isMobile ? <Text style={styles.lightStepBadge}>{selectedTransportLabel}</Text> : null}
      >
        <SegmentedControl
          options={[...getTransportModes()]}
          value={transportMode}
          onChange={(key) => {
            if (key !== transportMode) setTransportMode(key as TransportMode)
          }}
          accessibilityLabel={i18nT('map:components.MapPage.FiltersPanelRouteSection.transport_aa70a7ea')}
          compact
          dense
          noOuterMargins
          role={Platform.OS === 'web' ? 'radio' : 'button'}
          webKeyboardNavigation
          disabled={hasAddressDraft}
          tone="subtle"
          iconOnly={isMobile}
        />
        {transportMode === 'bike' && <MapBikeProfileControl disabled={hasAddressDraft} />}
      </RouteStepBlock>

      <RouteStepBlock
        step={2}
        title={i18nT('map:components.MapPage.FiltersPanelRouteSection.tochki_marshruta_0250dc3a')}
        styles={stepStyles}
        aside={
          hasAddressDraft ? null : startSelected && endSelected ? (
            <View style={styles.lightCheckBadge}>
              <MapIcon name="check" size={12} color={colors.success} />
              <Text style={styles.lightCheckText}>{i18nT('map:components.MapPage.FiltersPanelRouteSection.gotovo_aab95a18')}</Text>
            </View>
          ) : (
            <Text style={styles.lightStepHint}>{i18nT('map:components.MapPage.FiltersPanelRouteSection.vyberite_tochki_fb6530e6')}</Text>
          )
        }
      >
        {/* Keep web address choices in the scroll flow, clear of the draft card and Cancel. */}
        {onAddressSelect && (
          <RouteBuilder
            startSelected={startSelected}
            startAddress={startAddress}
            endAddress={endAddress}
            onAddressSelect={onAddressSelect}
            onAddressClear={onAddressClear}
            onSwap={hasAddressDraft ? undefined : swapStartEnd}
            onClear={onClearRoute}
            addressDrafts={addressDrafts}
            inlineAddressResults={Platform.OS === 'web'}
            searchFocus={routePoints[0]?.coordinates ?? null}
            compact
          />
        )}

        {hasAddressDraft && (
          <View style={styles.noPointsToast} testID="route-address-draft">
            <Text style={styles.noPointsTitle} accessibilityLiveRegion="polite">
              {i18nT('map:components.MapPage.FiltersPanelRouteSection.address_draft')}
            </Text>
            <View style={styles.noPointsActions}>
              <Button
                label={i18nT('map:components.MapPage.FiltersPanelRouteSection.cancel_address_edit')}
                onPress={addressDrafts.cancel}
                size="sm"
                variant="outline"
                style={styles.ctaButton}
                testID="route-cancel-address-draft"
              />
            </View>
          </View>
        )}

        {!hasTwoPoints && !hasAddressDraft && (
          <View style={styles.noPointsToast} testID="route-empty-state">
            <Text style={styles.noPointsTitle}>
              {routePoints.length === 0
                ? i18nT('map:components.MapPage.FiltersPanelRouteSection.snachala_vyberite_start_i_finish_ffb07516')
                : i18nT('map:components.MapPage.FiltersPanelRouteSection.nuzhna_esche_odna_tochka_6663beeb')}
            </Text>
            <Text style={styles.noPointsSubtitle}>
              {routePoints.length === 0
                ? i18nT('map:components.MapPage.FiltersPanelRouteSection.nachnite_s_adresa_ili_otmette_pervuyu_tochku_1296572f')
                : translatePlural('map:components.MapPage.FiltersPanelRouteSection.marshrut_pochti_gotov_dobavte_esche_value1_t_c7314962', remainingPoints)}
            </Text>
            {routePoints.length > 0 && onClearRoute && (
              <View style={styles.noPointsActions}>
                <Button
                  label={i18nT('map:components.MapPage.FiltersPanelRouteSection.ochistit_marshrut_cf553839')}
                  onPress={onClearRoute}
                  accessibilityLabel={i18nT('map:components.MapPage.FiltersPanelRouteSection.ochistit_marshrut_cf553839')}
                  size="sm"
                  variant="outline"
                  style={styles.ctaButton}
                />
              </View>
            )}
          </View>
        )}
      </RouteStepBlock>

      {shouldShowRouteStats && (
        <RouteStepBlock
          step={3}
          title={i18nT('map:components.MapPage.FiltersPanelRouteSection.itog_marshruta_aa8b7865')}
          styles={stepStyles}
          testID="route-stats-block"
          aside={
            isEstimated && !routingLoading && !routingError ? (
              <Text style={styles.lightStepHint}>{i18nT('map:components.MapPage.FiltersPanelRouteSection.otsenka_b6ef51eb')}</Text>
            ) : null
          }
        >
          <View testID="route-stats">
            <RoutingStatus
              isLoading={!!routingLoading}
              error={routingError || null}
              distance={effectiveDistance > 0 ? effectiveDistance : null}
              duration={effectiveDuration > 0 ? effectiveDuration : null}
              transportMode={transportMode}
              isEstimated={isEstimated}
              elevationGain={routeElevationGain ?? null}
              elevationLoss={routeElevationLoss ?? null}
              onRetry={onRetryRoute}
              compact
            />
          </View>
          {!routingLoading && !routingError && !isEstimated && validation.valid &&
            <MapRoutePlanTransfer points={routePoints} transport={transportMode}/>}
          {transportMode === 'foot' && routePoints.length === 2 && !routingLoading && !routingError &&
            !isEstimated && validation.valid && <WalkShare points={routePoints} />}
          {(transportMode === 'car' || transportMode === 'bike') && routePoints.length === 2 && !routingLoading && !routingError &&
            !isEstimated && validation.valid && <RouteModeShare points={routePoints} mode={transportMode} />}
        </RouteStepBlock>
      )}

      {mode === 'route' && <MapRouteCorridorControl disabled={hasAddressDraft} />}

      {mode === 'route' && routeSearch && (
        <View testID="route-places-search-error">
          <Text accessibilityLiveRegion="polite" style={styles.lightStepHint}>
            {i18nT('map:placeSearch.error')}
          </Text>
          <Chip label={i18nT('map:placeSearch.retry')} onPress={routeSearch.retry} testID="route-places-search-retry" />
        </View>
      )}

      {!onAddressSelect && mode === 'route' && routePoints.length > 0 && (
        <View style={styles.lightStepBlock}>
          <Text style={styles.lightSectionLabel}>{i18nT('map:components.MapPage.FiltersPanelRouteSection.tochki_marshruta_0250dc3a')}</Text>
          <View style={styles.lightPointsList} testID="route-points-list">
            {routePoints.map((p, index) => {
              const label = String(p?.address || '').trim() || i18nT(
                'map:components.MapPage.FiltersPanelRouteSection.pointFallback',
                { value1: index + 1 },
              )
              const canRemove = typeof onRemoveRoutePoint === 'function' && Boolean(p?.id)
              const key = String(p?.id ?? index)
              return (
                <View key={key} style={styles.lightPointRow}>
                  <View style={styles.lightPointDot}>
                    <Text style={styles.lightPointDotText}>{index + 1}</Text>
                  </View>
                  <Text
                    style={styles.lightPointLabel}
                    numberOfLines={1}
                    testID={`route-point-pill-${key}`}
                  >
                    {label}
                  </Text>
                  <IconButton
                    icon={<MapIcon name="close" size={14} color={colors.textMuted} />}
                    label={i18nT('map:components.MapPage.FiltersPanelRouteSection.udalit_tochku_value1_928ec407', { value1: label })}
                    size="sm"
                    visualSize={LIGHT_POINT_REMOVE_VISUAL_SIZE}
                    disabled={!canRemove}
                    onPress={() => {
                      if (canRemove) onRemoveRoutePoint?.(String(p.id))
                    }}
                    visualStyle={styles.lightPointRemove}
                    style={!canRemove && styles.lightPointRemoveDisabled}
                    testID={`route-point-remove-${key}`}
                  />
                </View>
              )
            })}
          </View>
        </View>
      )}

      {!validation.valid && <ValidationMessage type="error" messages={validation.errors} />}
      {validation.warnings.length > 0 && (
        <ValidationMessage type="warning" messages={validation.warnings} />
      )}
    </View>
  )
}

export default React.memo(FiltersPanelRouteSection)
