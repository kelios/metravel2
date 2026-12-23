import { StyleSheet, Text, View } from 'react-native'
import Chip from '@/components/ui/Chip'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { ROUTE_CORRIDOR_METERS, normalizeRouteCorridorMeters } from '@/constants/mapDefaults'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { useThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'
import { useRouteStore } from '@/stores/routeStore'
import { formatDistanceMeters } from '@/utils/distanceCalculator'

export default function MapRouteCorridorControl({ disabled = false }: { disabled?: boolean }) {
  const colors = useThemedColors()
  const { isConnected } = useNetworkStatus()
  const meters = useRouteStore(state => normalizeRouteCorridorMeters(state.routeCorridorMeters))
  const select = useRouteStore(state => state.setRouteCorridorMeters)
  const title = i18nT('map:routeCorridor.title')
  return (
    <View style={styles.section} testID="map-route-corridor">
      <Text style={{ color: colors.text, fontWeight: '600' }}>{title}</Text>
      <Text style={{ color: colors.textMuted }}>
        {i18nT('map:routeCorridor.explanation')}
      </Text>
      <View style={styles.options}>
        {ROUTE_CORRIDOR_METERS.map(value => (
          <Chip key={value} label={formatDistanceMeters(value, { integerFromKm: 1 })}
            selected={meters === value} disabled={disabled || !isConnected}
            onPress={() => select(value)} style={styles.chip} testID={`route-corridor-${value}`} />
        ))}
      </View>
      {!isConnected && <Text style={{ color: colors.textMuted }}>{i18nT('map:routeCorridor.onlineOnly')}</Text>}
    </View>
  )
}
const styles = StyleSheet.create({
  section: { gap: DESIGN_TOKENS.spacing.xs, paddingVertical: DESIGN_TOKENS.spacing.xs },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: DESIGN_TOKENS.spacing.xs },
  chip: { paddingHorizontal: DESIGN_TOKENS.spacing.sm },
})
