import Feather from '@expo/vector-icons/Feather'
import { useMemo } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import ImageCardMedia from '@/components/ui/ImageCardMedia'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import type { GameActivity } from '../gameActivity'
import { gameActivityTitle } from '../gameActivityText'
import { capitalize, SLOT_KIND_ICONS, SLOT_WORD_KEYS, SlotActivityAction, slotActivityNote } from './ActivitySlotRow'
import type { SlotEntrySource } from './slotPlacement'

const { radii, spacing, shadows } = DESIGN_TOKENS

/** Ширина карточки рельса и её обложка 3:2 (макет, 1.3: «240 px в рельсе, обложка 240×160»). */
export const SLOT_CARD_WIDTH = 240
const COVER_ASPECT = 3 / 2
const COVER_HEIGHT = SLOT_CARD_WIDTH / COVER_ASPECT
/** Ширина обложки, под которую просим картинку у карточки-колонки сетки (до 360 px, макет 1.3). */
const FLUID_COVER_WIDTH = 360

/**
 * Карточка занятия (макет `docs/design/games-in-trip.md` → 1.1 и 1.3): обложка 3:2 с бейджем
 * вида, название до двух строк, строка условий с пометкой сгенерированной обложки и одно
 * действие — скачать лист или открыть занятие. Одна на рельс города квестов (#4278) и
 * секцию главной (#4283). `fluid` — карточка во всю колонку сетки (главная с 768 px), иначе
 * 240 px рельса.
 */
export default function ActivitySlotCard({ activity, entry, onClick, fluid = false, titleLevel = 4, testID }: {
  activity: GameActivity
  entry: SlotEntrySource
  onClick: () => void
  fluid?: boolean
  /** Уровень заголовка карточки: на 1 ниже заголовка секции. */
  titleLevel?: 3 | 4
  testID?: string
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const own = gameActivityTitle(activity)
  const note = useMemo(() => capitalize(slotActivityNote(activity, t, false)), [activity, t])
  const icon = SLOT_KIND_ICONS[activity.kind]

  return (
    <View
      style={[styles.card, fluid ? styles.fluid : styles.fixed, { borderColor: colors.border, backgroundColor: colors.surface }]}
      testID={testID ?? `activity-slot-card-${activity.id}`}
    >
      <View style={[styles.cover, fluid ? styles.fluidCover : styles.fixedCover, { backgroundColor: colors.backgroundSecondary }]}>
        {activity.coverUrl
          ? (
            <ImageCardMedia
              src={activity.coverUrl}
              alt=""
              width={fluid ? '100%' : SLOT_CARD_WIDTH}
              height={fluid ? Math.round(FLUID_COVER_WIDTH / COVER_ASPECT) : COVER_HEIGHT}
              fit="contain"
              loading="lazy"
              style={fluid ? StyleSheet.absoluteFill : undefined}
            />
          )
          : <Feather name={icon} size={32} color={colors.primaryDark} aria-hidden />}
        <View style={[styles.badge, { backgroundColor: colors.surface }]}>
          <Feather name={icon} size={14} color={colors.text} aria-hidden />
          <Text style={[styles.badgeLabel, { color: colors.text }]}>{capitalize(t(SLOT_WORD_KEYS[activity.kind]))}</Text>
        </View>
      </View>
      <View style={styles.body}>
        <Heading level={titleLevel} lang={own.lang} numberOfLines={2}>{own.text}</Heading>
        {note ? <Body variant="small" muted numberOfLines={1}>{note}</Body> : null}
        <View style={styles.action}>
          <SlotActivityAction activity={activity} title={own.text} entry={entry} onClick={onClick} />
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radii.lg, overflow: 'hidden' },
  fixed: { width: SLOT_CARD_WIDTH, flexShrink: 0 },
  fluid: { minWidth: 0 },
  cover: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  fixedCover: { width: SLOT_CARD_WIDTH, height: COVER_HEIGHT },
  fluidCover: { width: '100%', aspectRatio: COVER_ASPECT },
  badge: {
    position: 'absolute',
    top: spacing.xs,
    left: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xxs,
    borderRadius: radii.sm,
    boxShadow: shadows.light,
  },
  badgeLabel: { fontSize: 13, lineHeight: 16, fontWeight: '600' },
  body: { flexGrow: 1, gap: spacing.xs, padding: spacing.sm },
  action: { marginTop: 'auto', alignItems: 'flex-start' },
})
