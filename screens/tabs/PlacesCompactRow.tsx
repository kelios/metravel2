import React, { useState } from 'react'
import { Text, View, StyleSheet } from 'react-native'
import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import ImageCardMedia from '@/components/ui/ImageCardMedia'
import PlaceRatingBadge from '@/components/places/PlaceRatingBadge'
import { useThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'
import { readPlaceDiscussionParam } from '@/components/places/placeDiscussionUrl'
import { getCatalogPlaceTitleParts } from '@/utils/catalogPlaceNavigation'
import { PlaceCard } from './PlacesScreen.parts'

type Props = React.ComponentProps<typeof PlaceCard>

/** Comparison mode uses the same catalog row/source and mounts full details only explicitly. */
export function PlacesCompactRow(props: Props) {
  const { place, onOpenMap } = props
  const colors = useThemedColors()
  const [manualExpanded, setExpanded] = useState(false)
  const pointId = readPlaceDiscussionParam(place.id)
  const requestedDiscussion = pointId !== null && props.requestedDiscussionId === pointId
  const expanded = requestedDiscussion || manualExpanded
  const title = getCatalogPlaceTitleParts(place).title
  return <View style={[styles.root, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`places-compact-${place.id}`}>
    <View style={styles.summary}>
      <ImageCardMedia src={place.travelImageThumbUrl || place.imageUrl || place.travelImageLandscapeUrl || null}
        alt={title} width={64} height={64} fit="contain" loading="lazy" borderRadius={6}/>
      <View style={styles.text}>
        {!!place.category && <Text style={{ color: colors.textMuted }} numberOfLines={1}>{place.category}</Text>}
        <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }} numberOfLines={2}>{title}</Text>
        <PlaceRatingBadge rating={place.rating} announceWebVoteCount style={{ alignSelf: 'flex-start' }}/>
      </View>
    </View>
    <ButtonGroup style={styles.actions}>
      <Button size="sm" variant="secondary" label={i18nT('map:placesDensity.onMap')}
        accessibilityLabel={i18nT('map:screens.tabs.PlacesScreen_parts.openPlaceOnMap', { name: title })}
        onPress={() => onOpenMap(place)} />
      <Button disabled={requestedDiscussion} size="sm" variant="secondary" label={expanded ? i18nT('map:placesDensity.hideDetails') : i18nT('map:placesDensity.details')}
        expanded={expanded} accessibilityLabel={i18nT('sharedStatic:cardAction.accessibleName', {
          action: expanded ? i18nT('map:placesDensity.hideDetails') : i18nT('map:placesDensity.details'), name: title,
        })} onPress={() => setExpanded(current => !current)} />
    </ButtonGroup>
    {expanded && <PlaceCard {...props} containerStyle={{ width: '100%', maxWidth: '100%', flexBasis: 'auto' }}/>}
  </View>
}

/** Место строк, которые ещё грузятся: та же рамка и миниатюра, без текста. */
export function PlacesCompactSkeleton({ rows, height, gap }: { rows: number; height: number; gap: number }) {
  const colors = useThemedColors()
  const fill = { backgroundColor: colors.backgroundSecondary }
  return <View style={{ gap }} testID="places-next-page-skeleton">
    {Array.from({ length: rows }, (_, index) => (
      <View key={index} style={[styles.root, { height, borderColor: colors.borderLight, backgroundColor: colors.surface }]}>
        <View style={styles.summary}>
          <View style={[styles.skeletonMedia, fill]} />
          <View style={[styles.skeletonLine, fill]} />
        </View>
      </View>
    ))}
  </View>
}

const styles = StyleSheet.create({
  root: { width: '100%', padding: 8, gap: 4, borderWidth: StyleSheet.hairlineWidth, borderRadius: 8 },
  summary: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  skeletonMedia: { width: 64, height: 64, borderRadius: 6 },
  skeletonLine: { width: '45%', height: 14, borderRadius: 6 },
  text: { flex: 1, minWidth: 0, gap: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
})
