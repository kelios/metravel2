import Feather from '@expo/vector-icons/Feather'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ScrollView, StyleSheet, View, type ViewInstance, type TextInstance } from 'react-native'

import PlaceRequestCard from '@/components/places/PlaceRequestCard'
import WeatherLegend from '@/components/MapPage/WeatherLegend'
import BottomSheet from '@/components/ui/BottomSheet'
import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { Body } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import type { MapPlaceRequestsState } from '@/hooks/map/useMapPlaceRequests'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { buildPlaceRequestsHref, normalizePlaceRequestId, normalizePlaceRequestRegion, PLACE_REQUEST_REGIONS } from '@/utils/placeRequestCreateIntent'
import { recoverWebFocus } from '@/utils/webFocusRecovery'
import { useRouter, type Href } from 'expo-router'

export function MapPlaceRequestsControls({ state, isMobile, weatherOverlays }: {
  state: MapPlaceRequestsState
  isMobile: boolean
  weatherOverlays?: Record<string, boolean> | null
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const router = useRouter()
  const legendRef = useRef<ViewInstance>(null)
  const statusRef = useRef<TextInstance>(null)
  const [listSelection, setListSelection] = useState<string | null>(null)
  const { layer, legendHost, panel, detailData } = state
  const title = t('places:contributions.map.layer')
  const isList = panel === 'list'
  const isLoading = isList ? state.listLoading : state.detailLoading
  const hasError = isList ? state.listError : state.detailError
  const retry = isList ? state.retryList : state.retryDetail
  // The dialog stays mounted across list → detail, so its focus trap does not
  // see the list item's removal. Give the pending state or real title focus
  // only if that removal left focus on the document.
  const recoverDetailFocus = !!layer && !!panel && panel !== 'list' && panel.requestId === listSelection
  const hasDetailStatus = recoverDetailFocus && (isLoading || hasError || !detailData)
  useEffect(() => {
    if (hasDetailStatus) recoverWebFocus(statusRef.current as unknown as HTMLElement | null)
  }, [hasDetailStatus, listSelection])
  if (!layer) return null

  const statusFocusProps = hasDetailStatus ? { ref: statusRef, tabIndex: -1 } : {}
  function openList() {
    setListSelection(null)
    state.openList()
  }

  function closePanel() {
    setListSelection(null)
    state.close()
    if (typeof document === 'undefined') return
    // The modal restores its trigger if it still exists. A retired pin can
    // have disappeared while the panel was open.
    requestAnimationFrame(() => { recoverWebFocus(legendRef.current) })
  }

  const content = (
    <View style={styles.content}>
      {isLoading ? <Body muted {...statusFocusProps}>{t('places:contributions.loading')}</Body> : hasError ? (
        <Body {...statusFocusProps}>{t('places:contributions.loadError')}</Body>
      ) : isList ? (
        <>
          <Body muted>{t('places:contributions.map.legend')}</Body>
          {layer.markers.length ? layer.markers.map(({ id, name }) => (
            <Button key={id} label={name} variant="secondary" onPress={() => {
              setListSelection(id)
              state.openRequest(id)
            }} fullWidth />
          )) : <Body>{t('places:contributions.empty')}</Body>}
        </>
      ) : detailData ? (
        <PlaceRequestCard request={detailData} regionLabel={detailData.address} source="map" recoverHeadingFocus={recoverDetailFocus} />
      ) : (
        <Body {...statusFocusProps}>{t('places:contributions.unavailable')}</Body>
      )}
      <ButtonGroup>
        {isList ? (
          <Button label={t('places:contributions.backToRequests')} variant="ghost" onPress={() => {
            // The map mutates its anchor with replaceState, so read the actual
            // current query rather than a potentially stale router render.
            const query = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search)
            const ids = query.getAll('place_request_id')
            const regions = query.getAll('place_request_region')
            const id = ids.length === 1 ? normalizePlaceRequestId(ids[0]) : null
            const region = regions.length === 1 ? normalizePlaceRequestRegion(regions[0]) : null
            // The selected list filter can differ from the invitation's region
            // when an invitation's shared details are opened from that filter.
            const hasRequest = id && layer.markers.some((marker) =>
              normalizePlaceRequestId(marker.id) === id && marker.status === 'open')
            const knownRegion = region && (PLACE_REQUEST_REGIONS.some((known) => known === region)
              || layer.markers.some((marker) => marker.region === region))
            state.close()
            router.push(buildPlaceRequestsHref('map', { region: hasRequest && knownRegion ? region : null }) as Href)
          }} />
        ) : (
          <Button label={t('places:contributions.map.list')} variant="ghost" onPress={openList} />
        )}
        {!isLoading && hasError ? (
          <Button label={t('places:contributions.retry')} onPress={() => { void retry() }} />
        ) : null}
      </ButtonGroup>
    </View>
  )

  return (
    <>
      {legendHost && createPortal(
        <View style={styles.legend}>
          {weatherOverlays && <WeatherLegend enabledOverlays={weatherOverlays} inControlStack />}
          <Button
            ref={legendRef}
            label={title}
            accessibilityHint={t('places:contributions.map.list')}
            icon={<Feather name="heart" size={16} color={colors.dangerDark} />}
            variant="secondary"
            style={styles.legendButton}
            onPress={openList}
            testID="map-place-requests-legend"
          />
        </View>,
        legendHost,
      )}
      {panel ? (
        <BottomSheet title={title} visible ownScroll onClose={closePanel} placement={isMobile ? 'bottom' : 'center'}>
          {isMobile ? (
            <ScrollView style={styles.scroll} keyboardShouldPersistTaps="handled">{content}</ScrollView>
          ) : content}
        </BottomSheet>
      ) : null}
    </>
  )
}

const styles = StyleSheet.create({
  legend: { maxWidth: 240, alignItems: 'flex-end', gap: DESIGN_TOKENS.spacing.sm },
  legendButton: { pointerEvents: 'auto' },
  scroll: { flexShrink: 1 },
  content: {
    gap: DESIGN_TOKENS.spacing.sm,
    paddingVertical: DESIGN_TOKENS.spacing.sm,
  },
})
