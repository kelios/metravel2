import React, { Suspense, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import Feather from '@expo/vector-icons/Feather'
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native'

import { PointListSkeleton } from '@/components/travel/TravelDetailSkeletons'
import PointList from '@/components/travel/PointList'
import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import type { Travel } from '@/types/types'
import type { TravelMapPointId } from '@/components/MapPage/Map/travelMapSelection'
import { openExternalUrlInNewTab } from '@/utils/externalLinks'
import { skippedCoordinateNotice } from '@/utils/routeExport/normalize'
import { buildKml, saveRouteExportFile } from '@/utils/routeExport'
import { showToast } from '@/utils/toast'
import { isTravelPointCollection } from '@/utils/travelPointCollection'
import { buildTravelRouteGpx } from '@/utils/travelRouteGpx'
import {
  buildGoogleMapsDirectionsUrl,
  buildTravelPointsExportInput,
  getExportableTravelPointWaypoints,
} from '@/utils/travelPointsExport'

import type { AnchorsMap } from '../TravelDetailsTypes'
import { useTravelDetailsStyles } from '../TravelDetailsStyles'
import type { PointAccessActionsBuilder } from './TravelPointAccessReportHost'
import { translate as i18nT } from '@/i18n'

// #4357: действие «Сообщить об изменении доступа» и его диалог — в общем
// отложенном чанке статьи; сюда приходит только построитель пункта меню точки.
const TravelPointAccessReportHost = React.lazy(() =>
  Promise.resolve(import('../travelPageDeferredWidgets')).then((m) => ({ default: m.TravelPointAccessReportHost })),
)


const SECTION_CONTENT_MARGIN_STYLE = { marginTop: 12 } as const

const { spacing, radii, typography } = DESIGN_TOKENS
const collectionSearchStyles = StyleSheet.create({
  wrapper: { marginBottom: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  input: {
    flex: 1, minWidth: 0, minHeight: 44, paddingHorizontal: spacing.md,
    borderWidth: 1, borderRadius: radii.md, fontSize: typography.sizes.md,
  },
  status: { fontSize: typography.sizes.sm },
})

function normalizeCollectionSearch(value: string) {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/ł/g, 'l')
    .replace(/[-‐‑–—_.,;:!?'’"«»()/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function useWatersideCollectionSearch(enabled: boolean, colors: ReturnType<typeof useThemedColors>): React.ComponentProps<typeof PointList>['search'] {
  const [query, setQuery] = useState('')
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null)
  const restoreFocus = useRef(false)
  useLayoutEffect(() => {
    if (query || !restoreFocus.current) return
    restoreFocus.current = false
    const input = inputRef.current
    if (input instanceof HTMLElement) input.focus({ preventScroll: true })
  }, [query])

  const normalized = enabled ? normalizeCollectionSearch(query) : ''
  const matches = useMemo(() => {
    if (!normalized) return undefined
    const terms = normalized.split(' ')
    return (address: string, rawCategoryLabel: string, visibleCategoryLabel: string) => {
      const field = normalizeCollectionSearch(`${address} ${rawCategoryLabel} ${visibleCategoryLabel}`)
      return terms.every((term) => field.includes(term))
    }
  }, [normalized])
  if (!enabled) return undefined

  const label = i18nT('travel:components.travel.PointList.searchByNameOrType')
  return {
    matches,
    render: (found, total) => (
      <View style={collectionSearchStyles.wrapper}>
        <View style={collectionSearchStyles.row}>
          <TextInput
            ref={inputRef}
            style={[collectionSearchStyles.input, {
              borderColor: colors.border, backgroundColor: colors.surface, color: colors.text,
            }]}
            accessibilityLabel={label}
            placeholder={label}
            placeholderTextColor={colors.textMuted}
            value={query}
            onChangeText={setQuery}
            maxLength={100}
          />
          {query.length > 0 && (
            <Button
              label={i18nT('travel:components.travel.PointList.clearPointSearch')}
              size="sm"
              variant="secondary"
              onPress={() => {
                restoreFocus.current = true
                setQuery('')
              }}
            />
          )}
        </View>
        <Text role="status" aria-live="polite" style={[collectionSearchStyles.status, { color: colors.textMuted }]}>
          {!normalized ? '' : found === 0
            ? i18nT('travel:components.travel.PointList.noMatchingPoints')
            : i18nT('travel:components.travel.PointList.matchingPointCount', { found, total })}
        </Text>
      </View>
    ),
  }
}

const PointListFallback = () => {
  const styles = useTravelDetailsStyles()
  return (
    <View style={styles.fallback}>
      <PointListSkeleton />
    </View>
  )
}

export const TravelPointsBlock: React.FC<{
  anchors: AnchorsMap
  handlePointCardPress: (point: { coord?: string; id?: TravelMapPointId }) => void
  selectedPointId?: TravelMapPointId | null
  styles: any
  travel: Travel
}> = ({ anchors, handlePointCardPress, selectedPointId, styles, travel }) => {
  const colors = useThemedColors()
  const search = useWatersideCollectionSearch(Platform.OS === 'web' && String(travel.id) === '638', colors)
  const [exportingFormat, setExportingFormat] = useState<'gpx' | 'kml' | null>(null)
  const [pointMenuActions, setPointMenuActions] = useState<PointAccessActionsBuilder | null>(null)
  const handleAccessReportReady = useCallback(
    (builder: PointAccessActionsBuilder | null) => setPointMenuActions(() => builder),
    [],
  )

  const exportableWaypoints = useMemo(
    () => getExportableTravelPointWaypoints(travel.travelAddress),
    [travel.travelAddress],
  )
  const hasTravelAddressPoints = Array.isArray(travel.travelAddress) && travel.travelAddress.length > 0
  const skippedCount = (travel.travelAddress?.length ?? 0) - exportableWaypoints.length
  const canExportPoints = exportableWaypoints.length > 0
  const pointsOnly = Platform.OS === 'web' && isTravelPointCollection(travel)

  const handleExportPoints = useCallback(async (format: 'gpx' | 'kml') => {
    if (exportingFormat) return
    setExportingFormat(format)
    try {
      // #2902: one GPX builder per page — the points block and «Скачать GPX»
      // must hand the navigator the same file.
      const result = format === 'gpx'
        ? buildTravelRouteGpx(travel)
        : buildKml(buildTravelPointsExportInput(travel))
      const saved = await saveRouteExportFile(
        result,
        format === 'kml' ? i18nT('travel:components.travel.details.sections.TravelPointsBlock.sohranit_tochki_dlya_oflayn_kart_8c53aa7a') : i18nT('travel:components.travel.details.sections.TravelPointsBlock.sohranit_tochki_marshruta_e800918a'),
      )
      if (!saved) throw new Error('save-unavailable')
      showToast({
        type: 'success',
        text1: Platform.OS === 'web'
          ? i18nT('travel:components.travel.details.sections.TravelPointsBlock.fayl_value1_sohranen_86fa3f3b', { value1: format.toUpperCase() })
          : i18nT('travel:components.travel.details.sections.TravelPointsBlock.fayl_value1_gotov_dlya_karty_63707e91', { value1: format.toUpperCase() }),
        visibilityTime: 2000,
      })
    } catch {
      showToast({
        type: 'error',
        text1: i18nT('travel:components.travel.details.sections.TravelPointsBlock.ne_udalos_peredat_tochki_85a7dc9b'),
        visibilityTime: 3000,
      })
    } finally {
      setExportingFormat(null)
    }
  }, [exportingFormat, travel])

  const handleOpenGoogleMaps = useCallback(() => {
    const url = buildGoogleMapsDirectionsUrl(exportableWaypoints)
    if (!url) {
      showToast({
        type: 'info',
        text1: i18nT('travel:components.travel.details.sections.TravelPointsBlock.nedostatochno_tochek_dlya_marshruta_5f4ab155'),
        visibilityTime: 2500,
      })
      return
    }
    void openExternalUrlInNewTab(url)
  }, [exportableWaypoints])

  if (!hasTravelAddressPoints) return null

  return (
    <View
      ref={anchors.points}
      testID="travel-details-points"
      style={[styles.sectionContainer, styles.contentStable, styles.webDeferredSection]}
      collapsable={false}
      accessibilityLabel={i18nT('travel:components.travel.details.sections.TravelPointsBlock.koordinaty_mest_149babcb')}
      accessibilityRole={Platform.OS === 'web' ? ('region' as any) : undefined}
      {...(Platform.OS === 'web'
        ? { dataSet: { sectionKey: 'points' } }
        : {})}
    >
      <View style={styles.pointsHeaderRow}>
        <Text
          style={styles.sectionHeaderText}
          accessibilityRole={Platform.OS === 'web' ? ('heading' as any) : undefined}
          aria-level={2 as any}
        >{i18nT('travel:components.travel.details.sections.TravelPointsBlock.koordinaty_mest_149babcb')}</Text>
        {canExportPoints ? (
          <View style={styles.pointsExportWrap}>
            <View
              {...(Platform.OS === 'web'
                ? ({
                    role: 'group',
                    'aria-label': i18nT('travel:components.travel.details.sections.TravelPointsBlock.eksport_tochek_marshruta_32f3945f'),
                    'aria-describedby': 'travel-points-export-hint',
                  } as any)
                : {})}
            >
              {/* Действия блока прижаты вправо в шапке секции и не растягиваются на её ширину. */}
              <ButtonGroup align="end" fill={false}>
                <Button
                  label={i18nT('travel:components.travel.details.sections.TravelPointsBlock.gpx_560eddf5')}
                  variant="secondary"
                  icon={<Feather name="download" size={14} color={colors.text} />}
                  accessibilityLabel={i18nT('travel:components.travel.details.sections.TravelPointsBlock.skachat_vse_tochki_v_gpx_ecbc7d1f')}
                  testID="travel-points-export-gpx"
                  onPress={() => handleExportPoints('gpx')}
                  loading={exportingFormat === 'gpx'}
                  disabled={Boolean(exportingFormat)}
                  style={styles.pointsExportButton}
                  labelStyle={styles.pointsExportButtonText}
                />
                <Button
                  label={i18nT('travel:components.travel.details.sections.TravelPointsBlock.kml_ebbe16fa')}
                  variant="secondary"
                  icon={<Feather name="download" size={14} color={colors.text} />}
                  accessibilityLabel={i18nT('travel:components.travel.details.sections.TravelPointsBlock.skachat_vse_tochki_v_kml_dlya_organic_maps_i_3f382085')}
                  testID="travel-points-export-kml"
                  onPress={() => handleExportPoints('kml')}
                  loading={exportingFormat === 'kml'}
                  disabled={Boolean(exportingFormat)}
                  style={styles.pointsExportButton}
                  labelStyle={styles.pointsExportButtonText}
                />
                {!pointsOnly && <Button
                  label={i18nT('travel:components.travel.details.sections.TravelPointsBlock.google_ebcfc697')}
                  variant="secondary"
                  icon={<Feather name="map" size={14} color={colors.text} />}
                  accessibilityLabel={i18nT('travel:components.travel.details.sections.TravelPointsBlock.otkryt_vse_tochki_v_google_maps_67b6c145')}
                  testID="travel-points-open-google"
                  onPress={handleOpenGoogleMaps}
                  style={styles.pointsExportButton}
                  labelStyle={styles.pointsExportButtonText}
                />}
              </ButtonGroup>
            </View>
            <Text
              style={styles.pointsExportHint}
              nativeID="travel-points-export-hint"
              {...(Platform.OS === 'web'
                ? ({ id: 'travel-points-export-hint' } as any)
                : {})}
            >{i18nT('travel:components.travel.details.sections.TravelPointsBlock.kml_organic_maps_maps_me_gpx_navigatory_24953070')}</Text>
          </View>
        ) : null}
      </View>
      {skippedCount > 0 && (
        <Text style={styles.pointsExportHint} accessibilityLiveRegion="polite">
          {skippedCoordinateNotice(skippedCount)}
        </Text>
      )}
      <View style={SECTION_CONTENT_MARGIN_STYLE}>
        <Suspense fallback={<PointListFallback />}>
          <PointList
            points={travel.travelAddress as any}
            baseUrl={travel.url}
            baseTravelId={travel.id}
            travelName={travel.name}
            search={search}
            onPointCardPress={handlePointCardPress}
            selectedPointId={selectedPointId}
            addressImages={travel.media?.address_images}
            getPointMenuActions={pointMenuActions ?? undefined}
          />
        </Suspense>
        <Suspense fallback={null}>
          <TravelPointAccessReportHost
            travel={travel}
            points={travel.travelAddress}
            onReady={handleAccessReportReady}
          />
        </Suspense>
      </View>
    </View>
  )
}

export default React.memo(TravelPointsBlock)
