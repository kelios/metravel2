import Feather from '@expo/vector-icons/Feather'
import { useMemo, useState, type ReactElement, type ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import type { Href } from 'expo-router'

import Button from '@/components/ui/Button'
import ImageCardMedia from '@/components/ui/ImageCardMedia'
import LinkPressable from '@/components/ui/LinkPressable'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import GamesPdfButton from '../GamesPdfButton'
import type { GameActivity, GameActivityKind } from '../gameActivity'
import { gameActivityHref } from '../gameActivityHref'
import { gameActivityConditions, gameActivityTitle } from '../gameActivityText'
import type { GameIconName } from '../GamesUi'
import TravelRouteTasks from '../TravelRouteTasks'
import type { ActivitySlotContext } from './ActivitySlotSection'

const { radii, spacing, touchTarget } = DESIGN_TOKENS

const THUMB_SIZE = 72
const SEPARATOR = ' · '

const KIND_ICONS: Record<GameActivityKind | 'quest', GameIconName> = {
  quiz: 'help-circle',
  deck: 'layers',
  coloring: 'edit-3',
  'route-tasks': 'map-pin',
  quest: 'flag',
}

/** Ссылка в виде второстепенной кнопки: переход на страницу занятия, квеста или в каталог. */
export function SlotLink({ href, label, accessibilityLabel, onPress, testID }: {
  href: string; label: string; accessibilityLabel: string; onPress: () => void; testID?: string
}) {
  const colors = useThemedColors()
  return (
    <LinkPressable
      href={href as Href}
      onPress={onPress}
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      style={[styles.link, { borderColor: colors.primary, backgroundColor: colors.surface }]}
    >
      <Text style={[styles.linkLabel, { color: colors.primaryText }]}>{label}</Text>
    </LinkPressable>
  )
}

export function SlotRow({ thumb, title, titleLang, note, action, children }: {
  thumb: ReactNode; title: string; titleLang?: string; note: string; action: ReactNode; children?: ReactNode
}) {
  return (
    <View style={styles.entry}>
      <View style={styles.row}>
        {thumb}
        <View style={styles.text}>
          <Heading level={4} lang={titleLang} numberOfLines={2}>{title}</Heading>
          {note ? <Body variant="small" muted>{note}</Body> : null}
        </View>
        <View style={styles.action}>{action}</View>
      </View>
      {children}
    </View>
  )
}

export function SlotThumb({ kind, coverUrl }: { kind: GameActivityKind | 'quest'; coverUrl: string | null }) {
  const colors = useThemedColors()
  return (
    <View aria-hidden style={[styles.thumb, { backgroundColor: colors.backgroundSecondary, borderColor: colors.borderLight }]}>
      {coverUrl
        ? <ImageCardMedia src={coverUrl} alt="" width={THUMB_SIZE} height={THUMB_SIZE} fit="contain" loading="lazy" />
        : <Feather name={KIND_ICONS[kind]} size={28} color={colors.primaryDark} />}
    </View>
  )
}

/**
 * Строка одного занятия: миниатюра 72×72, название, строка условий и одно действие —
 * скачать лист, открыть задания маршрута или перейти к игре. Годится для любого списка занятий.
 */
export function ActivityRow({ activity, context, onClick }: {
  activity: GameActivity; context: ActivitySlotContext; onClick: () => void
}) {
  const { t } = useTranslation()
  const [tasksOpen, setTasksOpen] = useState(false)
  const own = gameActivityTitle(activity)
  const isRouteTasks = activity.kind === 'route-tasks'
  // Название набора заданий — название самой статьи: в её же блоке оно ничего не сообщает.
  const title = isRouteTasks ? t('gamesStatic:routeTasksTitle') : own.text
  const titleLang = isRouteTasks ? undefined : own.lang

  const note = useMemo(() => {
    if (isRouteTasks) return t('gamesStatic:routeTasksCardNote')
    const parts = activity.kind === 'coloring'
      ? [t('gamesStatic:slotKindColoring')]
      : [t(activity.kind === 'quiz' ? 'gamesStatic:slotKindQuiz' : 'gamesStatic:slotKindDeck'), gameActivityConditions(activity)]
    if (activity.coverUrl && activity.coverOrigin === 'generated') parts.push(t('gamesStatic:slotGeneratedCover'))
    return parts.filter(Boolean).join(SEPARATOR)
  }, [activity, isRouteTasks, t])

  let action: ReactElement
  if (isRouteTasks) {
    const label = t(tasksOpen ? 'gamesStatic:slotHideTasks' : 'gamesStatic:slotOpenTasks')
    action = (
      <Button
        label={label}
        variant="outline"
        size="sm"
        expanded={tasksOpen}
        testID="travel-in-trip-tasks-toggle"
        onPress={() => {
          if (!tasksOpen) onClick()
          setTasksOpen(open => !open)
        }}
      />
    )
  } else if (activity.kind === 'coloring' && activity.printUrl) {
    const label = t('gamesStatic:pdf')
    action = (
      <GamesPdfButton
        url={activity.printUrl}
        label={label}
        accessibilityLabel={t('gamesStatic:deckAction', { action: label, deck: title })}
        analytics={{ activityId: activity.id, kind: 'coloring', source: 'article', asset: 'sheet' }}
        onDownloadStart={onClick}
      />
    )
  } else {
    const label = t('gamesStatic:slotOpen')
    action = (
      <SlotLink
        // «Пришли из статьи»: по этой метке страница игры считает источник и в финале
        // предлагает вернуться к статье привязки (#4272).
        href={gameActivityHref(activity, { source: 'article', travelSlug: null })}
        label={label}
        accessibilityLabel={t('gamesStatic:deckAction', { action: label, deck: title })}
        onPress={onClick}
      />
    )
  }

  return (
    <SlotRow
      thumb={<SlotThumb kind={activity.kind} coverUrl={activity.coverUrl} />}
      title={title}
      titleLang={titleLang}
      note={note}
      action={action}
    >
      {isRouteTasks && tasksOpen && context.kind === 'travel'
        ? <TravelRouteTasks travelId={context.source.travelId} points={context.points ?? []} note={false} />
        : null}
    </SlotRow>
  )
}

const styles = StyleSheet.create({
  entry: { gap: spacing.sm },
  // Действие стоит в ряду с текстом, пока хватает ширины, и уходит под текст на узком экране.
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  thumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: radii.md,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  text: { flexGrow: 1, flexShrink: 1, flexBasis: 180, minWidth: 0, gap: 2 },
  action: { marginLeft: 'auto', alignItems: 'flex-end' },
  link: {
    minHeight: touchTarget.minHeight,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkLabel: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
})
