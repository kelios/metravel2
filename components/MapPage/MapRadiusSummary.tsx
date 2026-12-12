import { Platform, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import { formatRadiusLabel, resolveMapRadiusKm } from '@/constants/mapConfig'
import type { MapAnchorSource } from '@/hooks/map/mapQueryAnchor'
import type { ThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'
import { useMapPanelStore } from '@/stores/mapPanelStore'

/**
 * Подпись точки отсчёта радиуса. #3567: выбранный город называется как есть
 * («50 км · Kraków», без склонения — имя приходит из геокодера). Дефолтный
 * центр на web обозначен как окрестности Минска.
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
      return Platform.OS === 'web'
        ? i18nT('map:radiusSummary.minskArea', { distance })
        : i18nT('map:radiusSummary.mapCenter', { distance })
  }
}

const NATIVE_SUMMARY_HEIGHT = 32
const WEB_SUMMARY_HEIGHT = 44

export function MapRadiusSummary({
  label,
  colors,
  style,
  onBeforeChooseOrigin,
  numberOfLines = 1,
}: {
  label: string
  colors: ThemedColors
  style?: StyleProp<ViewStyle>
  /** Хозяин-поповер закрывается до того, как откроется редактор старта. */
  onBeforeChooseOrigin?: () => void
  /** Внутри узкой карточки (поповер радиуса) подпись переносится, а не режется. */
  numberOfLines?: number
}) {
  const requestOriginEditor = useMapPanelStore((state) => state.requestDepartureOriginEditor)
  const multiline = numberOfLines > 1
  const text = (
    <Text style={[styles.text, multiline && styles.textMultiline, { color: colors.text }]} numberOfLines={numberOfLines}>
      {label}
    </Text>
  )
  if (Platform.OS !== 'web') {
    return (
      <View
        pointerEvents="none"
        testID="map-radius-summary"
        style={[styles.container, styles.native, { backgroundColor: colors.surface, borderColor: colors.border }, style]}
      >
        {text}
      </View>
    )
  }

  const chooseOriginLabel = i18nT('travel:components.listTravel.DepartureOriginPicker.choose')
  return (
    <View pointerEvents="box-none" style={style}>
      <Pressable
        testID="map-radius-summary"
        onPress={() => {
          onBeforeChooseOrigin?.()
          requestOriginEditor()
        }}
        accessibilityRole="button"
        accessibilityLabel={`${label}. ${chooseOriginLabel}`}
        style={({ pressed }) => [
          styles.container,
          styles.web,
          multiline ? styles.webMultiline : styles.webSingleLine,
          { backgroundColor: pressed ? colors.surfaceMuted : colors.surface, borderColor: colors.border },
        ]}
      >
        {text}
        <Feather name="chevron-down" size={16} color={colors.textMuted} accessible={false} />
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 12,
    justifyContent: 'center',
    borderWidth: 1,
  },
  native: {
    height: NATIVE_SUMMARY_HEIGHT,
    borderRadius: NATIVE_SUMMARY_HEIGHT / 2,
  },
  web: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  // Фиксированная высота — только у однострочной пилюли: RN-web выбрасывает
  // `height: undefined` из StyleSheet, и класс height:44px из общего стиля
  // остался бы на многострочной, обрезая вторую строку.
  webSingleLine: {
    height: WEB_SUMMARY_HEIGHT,
    borderRadius: WEB_SUMMARY_HEIGHT / 2,
  },
  // Высота растёт со строками; скругление — как у кнопок карточки, а не пилюли.
  webMultiline: {
    minHeight: WEB_SUMMARY_HEIGHT,
    paddingVertical: 6,
    borderRadius: 12,
  },
  text: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  textMultiline: {
    lineHeight: 18,
  },
})
