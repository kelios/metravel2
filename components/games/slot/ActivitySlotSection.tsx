import Feather from '@expo/vector-icons/Feather'
import { useCallback, useEffect, useMemo, type ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import LinkPressable from '@/components/ui/LinkPressable'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTrackedImpression } from '@/hooks/useTrackedImpression'
import { formatList } from '@/i18n/format'
import { useTranslation } from '@/i18n/LocaleProvider'
import { trackGameSlotClick, trackGameSlotImpression, type GameSlotRef } from '@/utils/gameAnalytics'
import type { Travel } from '@/types/types'
import type { GameActivityKind } from '../gameActivity'
import { ActivityRow, SlotLink, SlotRow, SlotThumb } from './ActivitySlotRow'
import { composeSlotEntries, type ActivitySlotEntry } from './activitySlotRules'
import type { ArticleSlotSource } from './articleSlotSource'
import { useArticleSlotActivities } from './useArticleSlotActivities'

const { radii, spacing, touchTarget } = DESIGN_TOKENS

const GAMES_CATALOG_PATH = '/games'

/** Контекст блока. Сегодня блок стоит только в статье; квест, место и поездка придут своими карточками. */
export type ActivitySlotContext = {
  kind: 'travel'
  source: ArticleSlotSource
  /** Точки статьи: по ним задания маршрута находят свои остановки. */
  points?: Travel['travelAddress']
  /** Язык содержания статьи. */
  pageLocale?: string | null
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

/**
 * Содержимое блока «В дорогу»: до трёх элементов (занятия статьи и квест города) и ссылка
 * в каталог (макет `docs/design/games-in-trip.md` → раздел 3). Живёт в отложенном чанке
 * страницы: его грузит рамка блока, когда страница уже знает, что занятия есть.
 */
export default function ActivitySlotSection({ context, quest, reserve, onUnavailable }: {
  context: ActivitySlotContext
  quest: ActivitySlotQuest | null
  /** Резерв высоты на время чтения занятий. */
  reserve: ReactNode
  onUnavailable: () => void
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const { source, pageLocale } = context
  const result = useArticleSlotActivities(source, pageLocale)
  const activities = result.status === 'ready' ? result.activities : null
  const empty = activities !== null && activities.length === 0

  useEffect(() => {
    if (empty) onUnavailable()
  }, [empty, onUnavailable])

  const { entries } = useMemo(
    () => composeSlotEntries<ActivitySlotQuest>(activities ?? [], quest),
    [activities, quest],
  )
  const kinds = useMemo(() => [...new Set(entries.map(entryKind))], [entries])
  const slot = useMemo<GameSlotRef>(() => ({
    placement: 'article_bottom',
    contextType: 'travel',
    contextId: String(source.travelId),
    activitiesCount: entries.length,
    kinds,
  }), [source.travelId, entries.length, kinds])

  const impression = useTrackedImpression(
    `article_bottom:travel:${source.travelId}`,
    useCallback(() => trackGameSlotImpression(slot), [slot]),
  )

  if (activities === null) return <>{reserve}</>
  if (empty) return null

  // Подпись перечисляет состав словами; у блока из одного элемента она повторила бы его название.
  const summary = kinds.length > 1 ? capitalize(formatList(kinds.map(kind => t(WORD_KEYS[kind])))) : null

  return (
    <View
      ref={impression.ref}
      onLayout={impression.onLayout}
      style={[styles.panel, { borderColor: colors.border, backgroundColor: colors.surface }]}
      role="region"
      accessibilityLabel={t('gamesStatic:slotTitle')}
      testID="travel-in-trip-panel"
    >
      <View style={styles.header}>
        <Heading level={3}>{t('gamesStatic:slotTitle')}</Heading>
        {summary ? <Body variant="small" muted>{summary}</Body> : null}
      </View>
      {entries.map((entry, index) => {
        const position = index + 1
        if (entry.type === 'quest') {
          const label = t('gamesStatic:slotOpen')
          return (
            <SlotRow
              key="quest"
              thumb={<SlotThumb kind="quest" coverUrl={null} />}
              title={entry.quest.label}
              note={t('gamesStatic:slotKindQuest')}
              action={(
                <SlotLink
                  href={entry.quest.href}
                  label={label}
                  accessibilityLabel={t('gamesStatic:deckAction', { action: label, deck: entry.quest.label })}
                  testID="travel-in-trip-quest"
                  onPress={() => {
                    trackGameSlotClick(slot, { activityId: '', kind: 'quest', position })
                    entry.quest.onPress()
                  }}
                />
              )}
            />
          )
        }
        const { activity } = entry
        return (
          <ActivityRow
            key={`${activity.kind}:${activity.id}`}
            activity={activity}
            context={context}
            onClick={() => trackGameSlotClick(slot, { activityId: activity.id, kind: activity.kind, position })}
          />
        )
      })}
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
    </View>
  )
}

const styles = StyleSheet.create({
  panel: { gap: spacing.md, marginVertical: spacing.md, padding: spacing.md, borderWidth: 1, borderRadius: radii.lg },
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
