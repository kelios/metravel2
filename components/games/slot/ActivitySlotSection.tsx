import Feather from '@expo/vector-icons/Feather'
import { useCallback, useEffect, useMemo, type ReactNode } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'

import LinkPressable from '@/components/ui/LinkPressable'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTrackedImpression } from '@/hooks/useTrackedImpression'
import { formatList } from '@/i18n/format'
import { useTranslation } from '@/i18n/LocaleProvider'
import { trackGameSlotClick, trackGameSlotImpression, type GameSlotRef } from '@/utils/gameAnalytics'
import type { GameActivityKind } from '../gameActivity'
import ActivitySlotCard from './ActivitySlotCard'
import { ActivityRow, SlotLink, SlotRow, SlotThumb } from './ActivitySlotRow'
import { composeSlotEntries, type ActivitySlotEntry } from './activitySlotRules'
import { SLOT_PLACEMENTS, type ActivitySlotPlacement } from './slotPlacement'
import { slotContextTarget, useSlotActivities, type ActivitySlotContext } from './useSlotActivities'

export type { ActivitySlotContext } from './useSlotActivities'

const { radii, spacing, touchTarget } = DESIGN_TOKENS

const GAMES_CATALOG_PATH = '/games'

/**
 * Вид блока (макет `docs/design/games-in-trip.md` → 1.3 и 3.3): панель со строками (статья,
 * интро и финал квеста), рельс карточек 240 px (город квестов) или строки без рамки и
 * заголовка внутри нижнего листа (карточка места — заголовок несёт сам лист).
 */
export type ActivitySlotVariant = 'panel' | 'rail' | 'sheet'

/** Заголовок блока по месту показа. */
const TITLE_KEYS: Record<ActivitySlotPlacement, string> = {
  article_bottom: 'gamesStatic:slotTitle',
  quest_page: 'gamesStatic:slotTitleQuestPage',
  quest_finale: 'gamesStatic:slotTitleQuestFinale',
  city_landing: 'gamesStatic:slotTitleCity',
  place_card: 'gamesStatic:slotTitle',
  trip_kit: 'gamesStatic:kitTitle',
}

/** Квест города в блоке — одна строка-переход; подбор и адрес даёт страница. */
export type ActivitySlotQuest = { label: string; href: string; onPress: () => void }

const WORD_KEYS: Record<GameActivityKind | 'quest', string> = {
  coloring: 'gamesStatic:slotWordColoring',
  'route-tasks': 'gamesStatic:slotWordRouteTasks',
  quiz: 'gamesStatic:slotWordQuiz',
  deck: 'gamesStatic:slotWordDeck',
  quest: 'gamesStatic:slotWordQuest',
}

type Entry = ActivitySlotEntry<ActivitySlotQuest>

function entryKind(entry: Entry): GameActivityKind | 'quest' {
  return entry.type === 'quest' ? 'quest' : entry.activity.kind
}

function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1)
}

/** Подпись перечисляет состав словами; у блока из одного вида она повторила бы название. */
export function slotSummary(kinds: readonly (GameActivityKind | 'quest')[], t: (key: string) => string): string | null {
  return kinds.length > 1 ? capitalize(formatList(kinds.map(kind => t(WORD_KEYS[kind])))) : null
}

/**
 * Содержимое блока занятий: до трёх элементов (занятия контекста и, в статье, квест города)
 * и ссылка в каталог (макет `docs/design/games-in-trip.md` → раздел 3). Один компонент на
 * все места показа (#4275, #4278, #4281): занятия даёт `useSlotActivities` по контексту, а
 * место показа решает правила уровней, заголовок, метку источника и параметр `placement`
 * событий. Живёт в игровом чанке: его грузит рамка блока чужой страницы.
 */
export default function ActivitySlotSection({
  context, placement = 'article_bottom', quest = null, reserve = null, onUnavailable, variant = 'panel', trackImpression = true,
}: {
  context: ActivitySlotContext
  placement?: ActivitySlotPlacement
  quest?: ActivitySlotQuest | null
  /** Резерв высоты на время чтения занятий. */
  reserve?: ReactNode
  onUnavailable: () => void
  variant?: ActivitySlotVariant
  /** Показ уже засчитан снаружи (строка карточки места). */
  trackImpression?: boolean
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const result = useSlotActivities(context, placement)
  const activities = result.status === 'ready' ? result.activities : null
  const empty = activities !== null && activities.length === 0
  const entry = SLOT_PLACEMENTS[placement].entry
  const target = slotContextTarget(context)

  useEffect(() => {
    if (empty) onUnavailable()
  }, [empty, onUnavailable])

  const { entries } = useMemo(
    () => composeSlotEntries<ActivitySlotQuest>(activities ?? [], quest),
    [activities, quest],
  )
  const kinds = useMemo(() => [...new Set(entries.map(entryKind))], [entries])
  const slot = useMemo<GameSlotRef>(() => ({
    placement,
    contextType: target.type,
    contextId: target.id,
    activitiesCount: entries.length,
    kinds,
  }), [placement, target.type, target.id, entries.length, kinds])

  const impression = useTrackedImpression(
    `${placement}:${target.type}:${target.id}`,
    useCallback(() => {
      if (trackImpression) trackGameSlotImpression(slot)
    }, [slot, trackImpression]),
  )

  if (activities === null) return <>{reserve}</>
  if (empty) return null

  const summary = slotSummary(kinds, t)
  const title = t(TITLE_KEYS[placement])

  const items = entries.map((item, index) => {
    const position = index + 1
    if (item.type === 'quest') {
      const label = t('gamesStatic:slotOpen')
      return (
        <SlotRow
          key="quest"
          thumb={<SlotThumb kind="quest" coverUrl={null} />}
          title={item.quest.label}
          note={t('gamesStatic:slotKindQuest')}
          action={(
            <SlotLink
              href={item.quest.href}
              label={label}
              accessibilityLabel={t('gamesStatic:deckAction', { action: label, deck: item.quest.label })}
              testID="travel-in-trip-quest"
              onPress={() => {
                trackGameSlotClick(slot, { activityId: '', kind: 'quest', position })
                item.quest.onPress()
              }}
            />
          )}
        />
      )
    }
    const { activity } = item
    const onClick = () => trackGameSlotClick(slot, { activityId: activity.id, kind: activity.kind, position })
    return variant === 'rail'
      ? <ActivitySlotCard key={`${activity.kind}:${activity.id}`} activity={activity} entry={entry} onClick={onClick} />
      : <ActivityRow key={`${activity.kind}:${activity.id}`} activity={activity} context={context} entry={entry} onClick={onClick} />
  })

  const catalogLink = (
    <LinkPressable
      href={GAMES_CATALOG_PATH}
      onPress={() => trackGameSlotClick(slot, { activityId: '', kind: 'catalog', position: entries.length + 1 })}
      style={styles.catalog}
      accessibilityLabel={t('gamesStatic:slotAllGames')}
      testID="travel-in-trip-catalog"
    >
      <Text style={[styles.catalogLabel, { color: colors.primaryText }]}>
        {t('gamesStatic:slotAllGames')}
      </Text>
      <Feather name="chevron-right" size={16} color={colors.primaryText} aria-hidden />
    </LinkPressable>
  )

  if (variant === 'sheet') {
    return (
      <View ref={impression.ref} onLayout={impression.onLayout} style={styles.sheet} testID={`activity-slot-${placement}`}>
        {summary ? <Body variant="small" muted>{summary}</Body> : null}
        {items}
        {catalogLink}
      </View>
    )
  }

  return (
    <View
      ref={impression.ref}
      onLayout={impression.onLayout}
      style={variant === 'rail' ? styles.rail : [styles.panel, { borderColor: colors.border, backgroundColor: colors.surface }]}
      role="region"
      accessibilityLabel={title}
      testID={placement === 'article_bottom' ? 'travel-in-trip-panel' : `activity-slot-${placement}`}
    >
      <View style={styles.header}>
        <Heading level={3}>{title}</Heading>
        {summary ? <Body variant="small" muted>{summary}</Body> : null}
      </View>
      {variant === 'rail'
        ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.railTrack}>{items}</ScrollView>
        : items}
      {catalogLink}
    </View>
  )
}

const styles = StyleSheet.create({
  panel: { gap: spacing.md, marginVertical: spacing.md, padding: spacing.md, borderWidth: 1, borderRadius: radii.lg },
  rail: { gap: spacing.md, marginVertical: spacing.md },
  railTrack: { gap: spacing.md, paddingBottom: spacing.xs },
  sheet: { gap: spacing.md },
  header: { gap: 2 },
  catalog: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    minHeight: touchTarget.minHeight,
  },
  catalogLabel: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
})
