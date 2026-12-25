import Feather from '@expo/vector-icons/Feather'
import { useState, type ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import type { Href } from 'expo-router'

import Button from '@/components/ui/Button'
import LinkPressable from '@/components/ui/LinkPressable'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { formatList } from '@/i18n/format'
import { useTranslation } from '@/i18n/LocaleProvider'
import GameCardLink, { GameKindTile, useGameCardDescription } from '../GameCardLink'
import GamesPdfButton from '../GamesPdfButton'
import { GAME_KIND_WORD_KEYS } from '../GamesUi'
import type { GameActivity, GameActivityKind } from '../gameActivity'
import { gameCoverMedia, type GameCoverMedia } from '../gameCoverMedia'
import { gameActivityHref } from '../gameActivityHref'
import { gameActivityConditions, gameActivityTitle } from '../gameActivityText'
import TravelRouteTasks from '../TravelRouteTasks'
import type { SlotEntrySource } from './slotPlacement'
import type { ActivitySlotContext } from './useSlotActivities'

const { spacing, touchTarget } = DESIGN_TOKENS

/** Плитка вида в строке блока (#4410): компактнее прежней миниатюры 72 px. */
export const SLOT_ROW_TILE = 48
const SEPARATOR = ' · '

const GAMES_CATALOG_PATH = '/games'

// Вид словом и заглавная буква живут в `GamesUi` (их читает и страница занятия); здесь — реэкспорт.
export { capitalize, GAME_KIND_WORD_KEYS as SLOT_WORD_KEYS } from '../GamesUi'

/** Состав словами через запятую: «В дорогу: раскраска, викторина», подпись блока. */
export function slotKindList(kinds: readonly (GameActivityKind | 'quest')[], t: (key: string) => string): string {
  return formatList(kinds.map(kind => t(GAME_KIND_WORD_KEYS[kind])))
}

/**
 * Ссылка «Все игры в дорогу» под блоком: общая для блока занятий, набора планировщика и
 * секции главной. `center` — у секции главной, где заголовок и карточки по центру.
 */
export function SlotCatalogLink({ onPress, testID, center = false, href = GAMES_CATALOG_PATH, label: customLabel }: {
  onPress?: () => void; testID: string; center?: boolean; href?: string; label?: string
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const label = customLabel ?? t('gamesStatic:slotAllGames')
  return (
    <LinkPressable
      href={href as Href}
      onPress={onPress}
      style={[styles.catalog, center && styles.catalogCenter]}
      accessibilityLabel={label}
      testID={testID}
    >
      <Text style={[styles.linkLabel, { color: colors.primaryText }]}>{label}</Text>
      <Feather name="chevron-right" size={16} color={colors.primaryText} aria-hidden />
    </LinkPressable>
  )
}

/** Название и строка условий занятия; `eyebrow` — вид словом над названием у карточки. */
export function SlotActivityText({ title, titleLang, note, eyebrow, eyebrowColor, level = 4, eyebrowId, noteId, chevron = false }: {
  title: string; titleLang?: string; note: string; eyebrow?: string; eyebrowColor?: string; level?: 3 | 4
  /** `nativeID` строк для описания ссылки-карточки (`useGameCardDescription`). */
  eyebrowId?: string; noteId?: string; chevron?: boolean
}) {
  return (
    <View style={styles.details}>
      <View style={styles.text}>
        {eyebrow ? <Text nativeID={eyebrowId} style={[styles.eyebrow, { color: eyebrowColor }]} numberOfLines={1}>{eyebrow}</Text> : null}
        <Heading level={level} lang={titleLang} numberOfLines={2} style={styles.title}>{title}</Heading>
        {note ? <Body nativeID={noteId} variant="small" muted>{note}</Body> : null}
      </View>
      {chevron && <SlotChevron />}
    </View>
  )
}

/** Шеврон строки-ссылки: вся строка ведёт на страницу занятия или квеста. */
function SlotChevron() {
  const colors = useThemedColors()
  return <Feather name="chevron-right" size={20} color={colors.textMuted} aria-hidden />
}

/**
 * Строка-ссылка блока (#4410): плитка вида, название, условия и шеврон; вся строка — одна
 * ссылка. `trailing` — второе действие рядом со ссылкой (PDF, «Убрать» набора).
 */
export function SlotLinkRow({ kind, cover, title, titleLang, note, href, accessibilityLabel, onPress, trailing = null, chevron = true, linkTestID }: {
  kind: GameActivityKind | 'quest'; cover?: GameCoverMedia; title: string; titleLang?: string; note: string
  href: string; accessibilityLabel: string; onPress: () => void
  trailing?: ReactNode; chevron?: boolean; linkTestID?: string
}) {
  // Имя ссылки — «Открыть: …»; вид и условия объявляются её описанием.
  const { description, idOf } = useGameCardDescription([note])
  return (
    <GameCardLink
      variant="row" href={href} accessibilityLabel={accessibilityLabel} description={description}
      onPress={onPress} trailing={trailing} linkTestID={linkTestID}
    >
      <GameKindTile kind={kind} cover={cover} size={SLOT_ROW_TILE} />
      <SlotActivityText title={title} titleLang={titleLang} note={note} noteId={idOf(0)} chevron={chevron} />
    </GameCardLink>
  )
}

/**
 * Строка условий занятия в блоке: вид словом, условия и пометка сгенерированной обложки
 * (макет, 1.3 и 3.4). Общая для строки и карточки; у карточки вид стоит отдельной строкой над
 * названием (#4410), поэтому `withKind = false` оставляет условия и пометку.
 */
export function slotActivityNote(activity: GameActivity, t: (key: string) => string, generated: boolean, withKind = true): string {
  if (activity.kind === 'route-tasks') {
    const note = t('gamesStatic:routeTasksCardNote')
    return generated ? [note, t('gamesStatic:activityGeneratedCover')].join(' ') : note
  }
  if (activity.kind === 'worksheet') {
    const note = `${withKind ? `${t('gamesStatic:worksheetKind')} · ` : ''}${t('gamesStatic:pdfShort')} A4/A5`
    return generated ? [note, t('gamesStatic:slotGeneratedCover')].join(SEPARATOR) : note
  }
  const conditions = activity.kind === 'coloring' ? '' : gameActivityConditions(activity)
  let kind = ''
  if (withKind) {
    if (activity.kind === 'coloring') kind = t('gamesStatic:slotKindColoring')
    else if (activity.kind === 'hunt') kind = t('gamesStatic:huntKind')
    else if (activity.kind === 'bingo') kind = t('gamesStatic:bingoKind')
    else if (activity.kind === 'mini-game') kind = t('gamesStatic:miniKind')
    else kind = t(activity.kind === 'quiz' ? 'gamesStatic:slotKindQuiz' : 'gamesStatic:slotKindDeck')
  }
  const parts = [kind, conditions]
  if (generated) parts.push(t('gamesStatic:slotGeneratedCover'))
  return parts.filter(Boolean).join(SEPARATOR)
}

/**
 * Адрес занятия из блока: «пришли из статьи» — по этой метке страница игры считает источник и
 * в финале предлагает вернуться к статье привязки (#4272). Блок другой поверхности — `slot`.
 */
export function slotActivityHref(activity: GameActivity, entry: SlotEntrySource): string {
  return gameActivityHref(activity, entry === 'article' ? { source: 'article', travelSlug: null } : { source: 'slot' })
}

/** Подпись ссылки занятия для скринридера: «Открыть: Замки Беларуси». */
export function slotOpenLabel(title: string, t: (key: string, options?: Record<string, string>) => string): string {
  return t('gamesStatic:deckAction', { action: t('gamesStatic:slotOpen'), deck: title })
}

/** У раскраски с листом второе действие — пилюля «PDF»; карточка и строка вместо шеврона ставят её. */
export function slotHasPdf(activity: GameActivity): activity is GameActivity & { printUrl: string } {
  return activity.kind === 'coloring' && Boolean(activity.printUrl)
}

/** Второе действие раскраски — компактная пилюля «PDF» рядом со ссылкой на её страницу. */
export function SlotPdf({ activity, title, entry, onClick, accessibilityContext }: {
  activity: GameActivity; title: string; entry: SlotEntrySource; onClick: () => void; accessibilityContext?: string
}) {
  const { t } = useTranslation()
  if (!slotHasPdf(activity)) return null
  return (
    <GamesPdfButton
      compact
      url={activity.printUrl}
      documentTitle={title}
      label={t('gamesStatic:pdfShort')}
      accessibilityLabel={[t('gamesStatic:deckAction', { action: t('gamesStatic:pdf'), deck: title }), accessibilityContext].filter(Boolean).join(' · ')}
      analytics={{ activityId: activity.id, kind: 'coloring', source: entry, asset: 'sheet' }}
      onDownloadStart={onClick}
    />
  )
}

/**
 * Строка одного занятия (#4410): плитка вида, название, строка условий. Вся строка — ссылка на
 * страницу занятия; у раскраски рядом пилюля «PDF». Задания маршрута в своей статье
 * раскрываются тут же по кнопке «Открыть задания». Годится для любого списка занятий.
 */
export function ActivityRow({ activity, context, onClick, entry = 'article', aside }: {
  activity: GameActivity; context: ActivitySlotContext; onClick: () => void
  /** Метка источника для страницы занятия и счётчика скачиваний: статья или блок другой поверхности. */
  entry?: SlotEntrySource
  /** Второе действие рядом с главным (снять занятие из набора планировщика). */
  aside?: ReactNode
}) {
  const { t } = useTranslation()
  const [tasksOpen, setTasksOpen] = useState(false)
  const own = gameActivityTitle(activity)
  const isRouteTasks = activity.kind === 'route-tasks'
  // Задания раскрываются тут же только в своей статье: они привязаны к её точкам. На других
  // поверхностях это обычная ссылка на страницу заданий.
  const inlineTasks = isRouteTasks && context.kind === 'travel'
  // Название набора заданий — название самой статьи: в её же блоке оно ничего не сообщает.
  const title = inlineTasks ? t('gamesStatic:routeTasksTitle') : own.text
  const titleLang = inlineTasks ? undefined : own.lang

  const cover = gameCoverMedia(activity)
  const note = slotActivityNote(activity, t, cover.generated)

  if (inlineTasks) {
    const label = t(tasksOpen ? 'gamesStatic:slotHideTasks' : 'gamesStatic:slotOpenTasks')
    return (
      <View style={styles.entry}>
        <View style={styles.staticRow}>
          <View style={styles.staticInfo}>
            <GameKindTile kind={activity.kind} cover={cover} size={SLOT_ROW_TILE} />
            <SlotActivityText title={title} titleLang={titleLang} note={note} />
          </View>
          <View style={styles.actions}>
            <Button
              label={label}
              variant="soft"
              size="sm"
              expanded={tasksOpen}
              testID="travel-in-trip-tasks-toggle"
              onPress={() => {
                if (!tasksOpen) onClick()
                setTasksOpen(open => !open)
              }}
            />
            {aside}
          </View>
        </View>
        {tasksOpen && context.kind === 'travel' && (
          <TravelRouteTasks
            travelId={context.source.travelId}
            points={context.points ?? []}
            note={false}
            saved={context.savedActivities ? activity : undefined}
          />
        )}
      </View>
    )
  }

  const pdf = <SlotPdf activity={activity} title={title} entry={entry} onClick={onClick} />
  const hasPdf = slotHasPdf(activity)
  return (
    <SlotLinkRow
      kind={activity.kind}
      cover={cover}
      title={title}
      titleLang={titleLang}
      note={note}
      href={slotActivityHref(activity, entry)}
      accessibilityLabel={slotOpenLabel(title, t)}
      onPress={onClick}
      chevron={!hasPdf}
      trailing={hasPdf || aside ? <View style={styles.actions}>{hasPdf ? pdf : null}{aside}</View> : null}
    />
  )
}

const styles = StyleSheet.create({
  entry: { gap: spacing.sm },
  // Кнопка заданий стоит в ряду с текстом, пока хватает ширины, и уходит под текст на узком экране.
  staticRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.xs },
  staticInfo: { flexGrow: 1, flexShrink: 1, flexBasis: 200, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  // На узкой карточке (три колонки с 768 px, отдельная кнопка PDF) текст вместе с
  // шевроном переносится под плитку. После переноса блок занимает всю ширину ссылки.
  details: { flexGrow: 1, flexShrink: 1, flexBasis: 144, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  text: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: 16, lineHeight: 22 },
  eyebrow: { fontSize: 12, lineHeight: 16, fontWeight: '700', letterSpacing: 0.3 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginLeft: 'auto' },
  linkLabel: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
  catalog: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    minHeight: touchTarget.minHeight,
  },
  catalogCenter: { alignSelf: 'center', paddingHorizontal: spacing.xs },
})
