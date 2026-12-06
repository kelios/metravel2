import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'

import { formatRadiusLabel, resolveMapRadiusKm } from '@/constants/mapConfig'
import type { MapAnchorSource } from '@/hooks/map/mapQueryAnchor'
import type { ThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'

/**
 * Подпись точки отсчёта радиуса. #3567: выбранный город называется как есть
 * («50 км · Kraków», без склонения — имя приходит из геокодера), а дефолтный
 * центр без геопозиции и без выбора не выдаёт себя за «от Минска»: человек
 * Минск не выбирал.
 */
export function formatMapRadiusSummary(radius: string | number, source: MapAnchorSource, originName?: string | null) {
  const distance = formatRadiusLabel(resolveMapRadiusKm(radius))

  switch (source) {
    case 'geolocation':
      return i18nT('map:radiusSummary.currentLocation', { distance })
    case 'cache':
      return i18nT('map:radiusSummary.lastLocation', { distance })
    case 'origin':
      return originName?.trim()
        ? i18nT('map:radiusSummary.origin', { distance, city: originName.trim() })
        : i18nT('map:radiusSummary.selectedPoint', { distance })
    case 'invitation':
      return originName?.trim()
        ? i18nT('map:radiusSummary.origin', { distance, city: originName.trim() })
        : i18nT('map:radiusSummary.invitation')
    case 'manual':
      return i18nT('map:radiusSummary.selectedPoint', { distance })
    case 'default':
      return i18nT('map:radiusSummary.mapCenter', { distance })
  }
}

export const MAP_RADIUS_SUMMARY_HEIGHT = 32

export function MapRadiusSummary({
  label,
  colors,
  style,
}: {
  label: string
  colors: ThemedColors
  style?: StyleProp<ViewStyle>
}) {
  return (
    <View
      pointerEvents="none"
      testID="map-radius-summary"
      style={[styles.container, { backgroundColor: colors.surface, borderColor: colors.border }, style]}
    >
      <Text style={[styles.text, { color: colors.text }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    height: MAP_RADIUS_SUMMARY_HEIGHT,
    paddingHorizontal: 12,
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: MAP_RADIUS_SUMMARY_HEIGHT / 2,
  },
  text: {
    fontSize: 14,
    fontWeight: '600',
  },
})
