import React, { useCallback, useMemo, type Dispatch, type SetStateAction } from 'react'
import { ActivityIndicator, Platform, Pressable, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import Feather from '@expo/vector-icons/Feather'
import { useRouter } from 'expo-router'

import CatalogMap from '@/components/MapPage/Map'
import type { MapMovePayload, MapProps, PointSetFit } from '@/components/MapPage/Map/types'
import type { ThemedColors } from '@/hooks/useTheme'
import { getFixedTranslator, translate as i18nT } from '@/i18n'
import { useLocaleRevision } from '@/i18n/useLocaleRevision'
import { buildCanonicalUrl } from '@/utils/seo'
import { buildQuestMapFocus } from '@/utils/questMapFocus'
import { verifiedRouteSummary } from '@/utils/questVerifiedRoute'

import {
  ALL_QUESTS_ID,
  DEFAULT_NEARBY_RADIUS_KM,
  NEARBY_ID,
  getAverageQuestMapPointCenter,
  getQuestCountryName,
  resolveQuestMapCenter,
  type MapPoint,
  type QuestCatalogCity,
  type QuestCatalogLocation,
  type QuestMapArea,
} from './QuestsScreen.helpers'
import { getQuestsMapStyles } from './QuestsMapSection.styles'
import type { QuestMeta } from './questsShared'

type QuestsMapSectionProps = {
  loadingStyle: StyleProp<ViewStyle>
  colors: ThemedColors
  screenWidth: number
  screenHeight?: number
  dataLoaded: boolean
  quests: QuestMeta[]
  cities: QuestCatalogCity[]
  selectedCityId: string | null
  searchTerm: string
  /** Срез без своего города (дети, вело, тема, страна, личные): центр по его квестам. */
  centerOnQuests: boolean
  userLoc: { lat: number; lng: number } | null
  activeMapAreaCenter: QuestMapArea | null
  showMapAreaSearch: boolean
  onSearchMapArea: () => void
  /**
   * Позиция игрока с карты и сдвинутая область. Экран отдаёт хранилища как есть:
   * проверку и приведение события карты делает секция — её чанк грузится вместе
   * с картой, а в стартовом `__shared:quests-catalog` этот разбор не нужен.
   */
  setUserLoc: Dispatch<SetStateAction<QuestCatalogLocation | null>>
  setPendingMapArea: (area: QuestMapArea) => void
  onRequestUserLocation: () => Promise<void>
}

/**
 * Режим карты каталога (#2389): точки, центр и сама карта нужны только после
 * переключения на карту, поэтому живут отдельным чанком, а не в `/quests`.
 */
export default function QuestsMapSection({
  loadingStyle,
  colors,
  screenWidth,
  screenHeight,
  dataLoaded,
  quests,
  cities,
  selectedCityId,
  searchTerm,
  centerOnQuests,
  userLoc,
  activeMapAreaCenter,
  showMapAreaSearch,
  onSearchMapArea,
  setUserLoc,
  setPendingMapArea,
  onRequestUserLocation,
}: QuestsMapSectionProps) {
  const router = useRouter()
  const localeRevision = useLocaleRevision()
  const styles = useMemo(
    () => getQuestsMapStyles(colors, screenWidth, screenHeight),
    [colors, screenWidth, screenHeight],
  )

  const mapPoints = useMemo<MapPoint[]>(() => {
    if (!dataLoaded) return []
    if (!searchTerm && !selectedCityId) return []

    const translateMapMetadata = getFixedTranslator(localeRevision)
    const cityCountryCodes = new Map(cities.map(city => [city.id, city.countryCode]))

    return quests
      .filter((q) => Number.isFinite(q.lat) && Number.isFinite(q.lng) && !!q.id)
      .map((q) => {
        const citySegmentRaw = q.cityId || selectedCityId || ''
        const citySegment = encodeURIComponent(String(citySegmentRaw || 'city'))
        const questSegment = encodeURIComponent(String(q.id))
        const questUrl = buildCanonicalUrl(`/quests/${citySegment}/${questSegment}`)

        const countryCode = q.countryCode || cityCountryCodes.get(String(citySegmentRaw))
        const localizedCountry = countryCode ? getQuestCountryName(countryCode, translateMapMetadata) : undefined
        const countryName = localizedCountry && localizedCountry !== countryCode
          ? localizedCountry
          : q.countryName || localizedCountry
        const coverUri = typeof q.cover === 'string' ? q.cover : ''
        return {
          id: q.id,
          coord: `${q.lat},${q.lng}`,
          address: q.title,
          travelImageThumbUrl: coverUri,
          categoryName: translateMapMetadata('quests:screens.tabs.QuestsScreen.kvest_1033726e'),
          articleUrl: questUrl,
          urlTravel: questUrl,
          questMeta: {
            id: q.id,
            title: q.title,
            cityId: q.cityId ?? String(citySegmentRaw || ''),
            cityName: q.cityName,
            countryName,
            points: q.points,
            durationMin: q.durationMin,
            difficulty: q.difficulty,
            tags: q.tags,
            petFriendly: q.petFriendly,
            cover: coverUri || undefined,
            verifiedRouteSummary: verifiedRouteSummary(q.verifiedRoute) || undefined,
          },
        }
      })
  }, [dataLoaded, selectedCityId, quests, searchTerm, cities, localeRevision])

  const selectedCatalogCity = cities.find((city) => city.id === selectedCityId)
  const mapCenter = useMemo(() => {
    const virtualFilterCenter = centerOnQuests ? getAverageQuestMapPointCenter(mapPoints) : null
    const selectedCity = virtualFilterCenter
      ? { lat: virtualFilterCenter.latitude, lng: virtualFilterCenter.longitude }
      : selectedCatalogCity
    return resolveQuestMapCenter({
      searchTerm,
      mapPoints,
      activeMapAreaCenter,
      userLoc,
      selectedCity,
    })
  }, [selectedCatalogCity, mapPoints, searchTerm, centerOnQuests, userLoc, activeMapAreaCenter])

  // Кадр: выбранный город целиком или человек с квестами рядом (из подборки — с её
  // квестами). Поиск, область карты и страна своей цели не ставят.
  const pointSetFit = useMemo<PointSetFit | null>(() => {
    if (activeMapAreaCenter) return null
    if (selectedCatalogCity) return { key: selectedCatalogCity.id }
    const wholeCatalog = selectedCityId === ALL_QUESTS_ID
    if (!userLoc || searchTerm || (!wholeCatalog && selectedCityId !== NEARBY_ID)) return null
    return {
      key: `me:${selectedCityId}`,
      points: buildQuestMapFocus(mapPoints, userLoc, DEFAULT_NEARBY_RADIUS_KM),
      passive: wholeCatalog,
    }
  }, [activeMapAreaCenter, selectedCatalogCity, selectedCityId, userLoc, searchTerm, mapPoints])

  const onUserLocationChange = useCallback((loc: { latitude: number; longitude: number } | null) => {
    if (!loc) return
    if (!Number.isFinite(loc.latitude) || !Number.isFinite(loc.longitude)) return
    setUserLoc((prev) => {
      if (prev && Math.abs(prev.lat - loc.latitude) < 0.00001 && Math.abs(prev.lng - loc.longitude) < 0.00001) {
        return prev
      }
      return { lat: loc.latitude, lng: loc.longitude, accuracyMeters: null }
    })
  }, [setUserLoc])

  const onMapMove = useCallback((center: MapMovePayload) => {
    if (!center || !Number.isFinite(center.latitude) || !Number.isFinite(center.longitude)) return
    setPendingMapArea({
      latitude: center.latitude,
      longitude: center.longitude,
      bbox: center.bbox,
      zoom: center.zoom,
    })
  }, [setPendingMapArea])

  const openQuestFromPoint = (point?: { questMeta?: MapPoint['questMeta'] }) => {
    const meta = point?.questMeta
    if (!meta?.cityId || !meta?.id) return
    router.push(`/quests/${meta.cityId}/${meta.id}`)
  }

  const mapProps: MapProps = {
    travel: { data: mapPoints as unknown as NonNullable<MapProps['travel']>['data'] },
    coordinates: mapCenter,
    userLocation: userLoc ? { latitude: userLoc.lat, longitude: userLoc.lng } : null,
    pointsOnly: true,
    questCatalog: true,
    pointSetFit,
    onRequestUserLocation,
    mode: 'radius',
    showRadiusCircle: false,
    routePoints: [],
    transportMode: 'foot',
    onMapClick: () => {},
    setRouteDistance: () => {},
    setFullRouteCoords: () => {},
    onUserLocationChange,
    onMapMove,
  }

  const mapLoading = (
    <View style={loadingStyle}>
      <ActivityIndicator color={colors.primary} />
    </View>
  )

  return (
    <>
      {dataLoaded && selectedCityId === NEARBY_ID && !userLoc && !activeMapAreaCenter && (
        <View style={styles.geoBanner} testID="quests-geo-banner">
          <Feather name="map-pin" size={14} color={colors.warning} />
          <Text style={styles.geoBannerText}>
            {i18nT('quests:screens.tabs.QuestsContentPanel.geolokatsiya_otklyuchena_pokazyvaem_vse_kves_48d7a8ae')}
          </Text>
        </View>
      )}

      {/* Карта-исследование: держим карту живой всегда после загрузки.
          Ноль квестов = нет маркеров, но карта видна и интерактивна —
          пользователь двигает область и повторяет «Искать в этой области». */}
      {dataLoaded ? (
        <View style={styles.mapContainer}>
          {showMapAreaSearch && (
            <Pressable
              style={styles.mapSearchAreaBtn}
              onPress={onSearchMapArea}
              accessibilityRole="button"
              accessibilityLabel={i18nT('quests:screens.tabs.QuestsContentPanel.iskat_v_etoy_oblasti_2dbf958f')}
              testID="quests-map-search-area"
            >
              <Feather name="search" size={16} color={colors.textOnPrimary} />
              <Text style={styles.mapSearchAreaBtnText}>
                {i18nT('quests:screens.tabs.QuestsContentPanel.iskat_v_etoy_oblasti_2dbf958f')}
              </Text>
            </Pressable>
          )}
          {/* The map resolves to Map.web on web; this section is itself the lazy
              boundary (#2389), so a second React.lazy here would only add a suspend. */}
          {Platform.OS === 'web' ? (
            <CatalogMap {...mapProps} />
          ) : (
            <CatalogMap {...mapProps} onMarkerSelect={openQuestFromPoint} />
          )}
        </View>
      ) : (
        mapLoading
      )}
    </>
  )
}
