import Feather from '@expo/vector-icons/Feather'
import { useMemo } from 'react'
import { StyleSheet, View } from 'react-native'

import ImageCardMedia from '@/components/ui/ImageCardMedia'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import type { GameActivity, GameActivityKind } from '../gameActivity'
import { gameActivityTitle } from '../gameActivityText'
import type { GameIconName } from '../GamesUi'
import { SlotActivityAction, slotActivityNote } from './ActivitySlotRow'
import type { SlotEntrySource } from './slotPlacement'

const { radii, spacing } = DESIGN_TOKENS

/** Ширина карточки рельса и её обложка 3:2 (макет, 1.3: «240 px в рельсе, обложка 240×160»). */
export const SLOT_CARD_WIDTH = 240
const COVER_HEIGHT = 160

const KIND_ICONS: Record<GameActivityKind, GameIconName> = {
  quiz: 'help-circle',
  deck: 'layers',
  coloring: 'edit-3',
  'route-tasks': 'map-pin',
}

/**
 * Карточка занятия в рельсе (город квестов, #4278): обложка 3:2, название до двух строк,
 * строка условий и одно действие — скачать лист или открыть занятие.
 */
export default function ActivitySlotCard({ activity, entry, onClick }: {
  activity: GameActivity; entry: SlotEntrySource; onClick: () => void
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const own = gameActivityTitle(activity)
  const note = useMemo(() => slotActivityNote(activity, t), [activity, t])

  return (
    <View
      style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}
      testID={`activity-slot-card-${activity.id}`}
    >
      <View aria-hidden style={[styles.cover, { backgroundColor: colors.backgroundSecondary }]}>
        {activity.coverUrl
          ? <ImageCardMedia src={activity.coverUrl} alt="" width={SLOT_CARD_WIDTH} height={COVER_HEIGHT} fit="contain" loading="lazy" />
          : <Feather name={KIND_ICONS[activity.kind]} size={32} color={colors.primaryDark} />}
      </View>
      <View style={styles.body}>
        <Heading level={4} lang={own.lang} numberOfLines={2}>{own.text}</Heading>
        {note ? <Body variant="small" muted numberOfLines={1}>{note}</Body> : null}
        <View style={styles.action}>
          <SlotActivityAction activity={activity} title={own.text} entry={entry} onClick={onClick} />
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  card: { width: SLOT_CARD_WIDTH, borderWidth: 1, borderRadius: radii.lg, overflow: 'hidden', flexShrink: 0 },
  cover: { width: SLOT_CARD_WIDTH, height: COVER_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  body: { flexGrow: 1, gap: spacing.xs, padding: spacing.sm },
  action: { marginTop: 'auto', alignItems: 'flex-start' },
})
