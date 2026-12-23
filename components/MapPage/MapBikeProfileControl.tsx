import { StyleSheet, Text, View } from 'react-native'
import Chip from '@/components/ui/Chip'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'
import { useRouteStore } from '@/stores/routeStore'
import { normalizeMapBikeType, TRIP_BIKE_TYPES } from '@/utils/bikeRoutingProfile'
import type { TripBikeType } from '@/api/plannedTripsTypes'

const bikeLabel = (type: TripBikeType) => {
  switch (type) {
    case 'road': return i18nT('tripsStatic:plan.bikeType.road')
    case 'mountain': return i18nT('tripsStatic:plan.bikeType.mountain')
    case 'electric': return i18nT('tripsStatic:plan.bikeType.electric')
    default: return i18nT('tripsStatic:plan.bikeType.regular')
  }
}
export default function MapBikeProfileControl({ disabled = false }: { disabled?: boolean }) {
  const colors = useThemedColors()
  const bikeType = useRouteStore(state => normalizeMapBikeType(state.bikeType))
  const select = useRouteStore(state => state.setBikeType)
  return (
    <View style={styles.section} testID="map-bike-profile-control">
      <Text style={{ color: colors.text, fontWeight: '600' }}>{i18nT('tripsStatic:plan.bikeType.label')}</Text>
      <View style={styles.options}>
        {TRIP_BIKE_TYPES.map(type => (
          <Chip key={type} label={bikeLabel(type)} selected={bikeType === type}
            disabled={disabled} onPress={() => select(type)} style={styles.chip} testID={`map-bike-profile-${type}`} />
        ))}
      </View>
      <Text style={{ color: colors.textMuted }}>{i18nT('tripsStatic:plan.bikeType.hint')}</Text>
      <Text style={{ color: colors.textMuted }}>{i18nT('map:bikeProfile.explanation')}</Text>
    </View>
  )
}
const styles = StyleSheet.create({
  section: { gap: DESIGN_TOKENS.spacing.xs, paddingVertical: DESIGN_TOKENS.spacing.xs },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: DESIGN_TOKENS.spacing.xs },
  chip: { paddingHorizontal: DESIGN_TOKENS.spacing.sm },
})
