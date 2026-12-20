import Feather from '@expo/vector-icons/Feather'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import BottomSheet from '@/components/ui/BottomSheet'
import CardActionPressable from '@/components/ui/CardActionPressable'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTrackedImpression } from '@/hooks/useTrackedImpression'
import { formatList } from '@/i18n/format'
import { useTranslation } from '@/i18n/LocaleProvider'
import { trackGameSlotImpression } from '@/utils/gameAnalytics'
import type { GameActivityKind } from '../gameActivity'
import ActivitySlotSection from './ActivitySlotSection'
import { ACTIVITY_SLOT_MAX } from './activitySlotRules'
import type { ActivitySlotPlacement } from './slotPlacement'
import { slotContextTarget, useSlotActivities, type ActivitySlotContext } from './useSlotActivities'

const { radii, spacing, touchTarget } = DESIGN_TOKENS

/** Высота линии по макету (1.3): ровно одна строка 44 px, попап карты не растёт сильнее. */
export const SLOT_LINE_HEIGHT = touchTarget.minHeight

const WORD_KEYS: Record<GameActivityKind, string> = {
  coloring: 'gamesStatic:slotWordColoring',
  'route-tasks': 'gamesStatic:slotWordRouteTasks',
  quiz: 'gamesStatic:slotWordQuiz',
  deck: 'gamesStatic:slotWordDeck',
}

/**
 * Линия «В дорогу: раскраска ›» в карточке места и попапе карты (#4281, макет 3.3): одна
 * строка 44 px под действиями места; по нажатию — нижний лист с теми же строками, что в
 * статье. Линии нет, пока занятия читаются, и нет совсем, если показать нечего: попап не
 * резервирует под неё место и фото не сжимается. Показ блока засчитывается по линии.
 */
export default function ActivitySlotLine({ context, placement, onUnavailable }: {
  context: ActivitySlotContext
  placement: ActivitySlotPlacement
  onUnavailable: () => void
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const [open, setOpen] = useState(false)
  const result = useSlotActivities(context, placement)
  const activities = result.status === 'ready' ? result.activities : null
  const empty = activities !== null && activities.length === 0
  const target = slotContextTarget(context)

  useEffect(() => {
    if (empty) onUnavailable()
  }, [empty, onUnavailable])

  const shown = useMemo(() => (activities ?? []).slice(0, ACTIVITY_SLOT_MAX), [activities])
  const kinds = useMemo(() => [...new Set(shown.map(activity => activity.kind))], [shown])
  const impression = useTrackedImpression(
    `${placement}:${target.type}:${target.id}`,
    useCallback(() => trackGameSlotImpression({
      placement, contextType: target.type, contextId: target.id, activitiesCount: shown.length, kinds,
    }), [placement, target.type, target.id, shown.length, kinds]),
  )
  const close = useCallback(() => setOpen(false), [])

  if (!activities || empty) return null

  const title = t('gamesStatic:slotTitle')
  const label = t('gamesStatic:slotLine', { list: formatList(kinds.map(kind => t(WORD_KEYS[kind]))) })

  return (
    <View ref={impression.ref} onLayout={impression.onLayout}>
      {/* Попап карты гасит события указателя своим DOM-гардом: нажатие доходит через
          запасной обработчик клика, как у остальных действий карточки места. */}
      <CardActionPressable
        onPress={() => setOpen(true)}
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        aria-haspopup="dialog"
        enableWebClickFallback
        style={({ pressed }) => [styles.line, { borderColor: colors.borderLight }, pressed && { backgroundColor: colors.backgroundSecondary }]}
        testID={`activity-slot-line-${placement}`}
      >
        <Feather name="edit-3" size={18} color={colors.primaryDark} aria-hidden />
        <Text style={[styles.label, { color: colors.text }]} numberOfLines={1}>{label}</Text>
        <Feather name="chevron-right" size={18} color={colors.textMuted} aria-hidden />
      </CardActionPressable>
      {open ? (
        <BottomSheet visible onClose={close} title={title}>
          <ActivitySlotSection
            context={context}
            placement={placement}
            variant="sheet"
            trackImpression={false}
            onUnavailable={close}
          />
        </BottomSheet>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  line: {
    height: SLOT_LINE_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderRadius: radii.sm,
  },
  label: { flex: 1, minWidth: 0, fontSize: 15, lineHeight: 20, fontWeight: '600' },
})
