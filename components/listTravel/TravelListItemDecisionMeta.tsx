import Feather from '@expo/vector-icons/Feather'
import { Text, View } from 'react-native'

import type { TravelCardDecisionMeta } from './travelCardDecisionMeta'
import type { createTravelListItemStyles } from './travelListItemStyles'

type Props = {
  meta: TravelCardDecisionMeta
  styles: ReturnType<typeof createTravelListItemStyles>
  iconColor: string
}

export default function TravelListItemDecisionMeta({ meta, styles, iconColor }: Props) {
  return (
    <>
      {meta.line ? <Text style={styles.decisionMeta} numberOfLines={1} testID="decision-meta">{meta.line}</Text> : null}
      {meta.match ? (
        <View style={styles.matchedPointRow} testID="matched-point-meta">
          <Feather name="map-pin" size={13} color={iconColor} aria-hidden />
          <Text style={[styles.decisionMeta, styles.matchedPointName]} numberOfLines={1}>{meta.match.label}</Text>
          {meta.match.more ? <Text style={styles.decisionMeta}>{meta.match.more}</Text> : null}
        </View>
      ) : null}
    </>
  )
}
