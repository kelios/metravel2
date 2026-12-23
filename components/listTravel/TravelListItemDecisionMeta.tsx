import Feather from '@expo/vector-icons/Feather'
import { useContext } from 'react'
import { Text, View } from 'react-native'

import { webTitleRef } from '@/utils/webProps'

import { CardDistanceOriginNamedContext } from './cardDistanceOriginNamedContext'

import type { TravelCardDecisionMeta } from './travelCardDecisionMeta'
import type { createTravelListItemStyles } from './travelListItemStyles'

type Props = {
  meta: TravelCardDecisionMeta
  styles: ReturnType<typeof createTravelListItemStyles>
  iconColor: string
}

export default function TravelListItemDecisionMeta({ meta, styles, iconColor }: Props) {
  // Короткое «➤ 120 км» — только рядом с «Расстояния от»; иначе город в подписи.
  const originNamedNearby = useContext(CardDistanceOriginNamedContext)
  if (meta.distanceBasis && meta.distanceBasisShort && meta.distanceValue) {
    // Replace the existing distance line, never add a line or resize the card.
    const visibleDistance = originNamedNearby ? meta.distanceValue : meta.distance ?? meta.distanceValue
    return (
      <>
        <Text
          style={styles.decisionMeta}
          numberOfLines={1}
          testID="decision-meta"
          accessibilityLabel={[meta.distance, meta.distanceBasis, meta.duration, meta.months].filter(Boolean).join(' · ')}
          ref={webTitleRef(meta.distanceBasis)}
        >
          <Text testID="decision-meta-distance-basis">{visibleDistance}{' · '}{meta.distanceBasisShort}</Text>
          {meta.duration ? ' · ' + meta.duration : ''}
          {meta.months ? ' · ' + meta.months : ''}
        </Text>
        <MatchedPoint meta={meta} styles={styles} iconColor={iconColor} />
      </>
    )
  }
  if (!originNamedNearby) {
    return (
      <>
        {meta.line ? <Text style={styles.decisionMeta} numberOfLines={1} testID="decision-meta" accessibilityLabel={meta.line}>{meta.line}</Text> : null}
        <MatchedPoint meta={meta} styles={styles} iconColor={iconColor} />
      </>
    )
  }
  return (
    <>
      {meta.line ? (
        // Видно «1 день · ➤ 120 км · Месяцы…», озвучивается полная строка с
        // городом отсчёта (#3918).
        <Text style={styles.decisionMeta} numberOfLines={1} testID="decision-meta" accessibilityLabel={meta.line}>
          {[
            meta.duration,
            meta.distanceValue ? (
              <Text key="distance" testID="decision-meta-distance">
                <Feather name="navigation" size={12} color={iconColor} aria-hidden />
                {` ${meta.distanceValue}`}
              </Text>
            ) : null,
            meta.months,
          ]
            .filter(Boolean)
            .flatMap((part, index) => (index === 0 ? [part] : [' · ', part]))}
        </Text>
      ) : null}
      <MatchedPoint meta={meta} styles={styles} iconColor={iconColor} />
    </>
  )
}

function MatchedPoint({ meta, styles, iconColor }: Props) {
  if (!meta.match && !meta.searchMatchReason) return null
  return (
    <>
      {meta.match && <View style={styles.matchedPointRow} testID="matched-point-meta">
        <Feather name="map-pin" size={14} color={iconColor} aria-hidden />
        <Text style={[styles.decisionMeta, styles.matchedPointName]} numberOfLines={1}>{meta.match.label}</Text>
        {meta.match.more ? <Text style={styles.decisionMeta}>{meta.match.more}</Text> : null}
      </View>}
      {meta.searchMatchReason && <View style={styles.matchedPointRow} testID="catalog-match-reason">
        <Feather name="search" size={14} color={iconColor} aria-hidden />
        <Text style={[styles.decisionMeta, styles.matchedPointName]} numberOfLines={1} ref={webTitleRef(meta.searchMatchReason)}>{meta.searchMatchReason}</Text>
      </View>}
    </>
  )
}
