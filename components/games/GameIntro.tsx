import Feather from '@expo/vector-icons/Feather'
import type { ReactNode } from 'react'
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native'

import ImageCardMedia from '@/components/ui/ImageCardMedia'
import { Body } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { GameKindTile } from './GameCardLink'
import GamePageHeading from './GamePageHeading'
import { capitalize, GAME_KIND_LOOK, GAME_KIND_WORD_KEYS, gameToneColors, type GameIconName } from './GamesUi'
import type { GameActivity } from './gameActivity'
import { gameCoverMedia } from './gameCoverMedia'
import { gameActivityConditionParts, gameActivityRules, gameActivityTitle, type GameConditionKind } from './gameActivityText'

const { radii, spacing } = DESIGN_TOKENS
/** Колонка страницы занятия (`games-round.md` → 7). */
export const GAME_PAGE_MAX_WIDTH = 720
const PAGE_GUTTER = spacing.md * 2

/** Обложка 3:2 во всю колонку, `contain`; нет обложки — места под неё нет. */
export function GameCover({ activity, ratio = 3 / 2 }: { activity: GameActivity; ratio?: number }) {
  const { width } = useWindowDimensions()
  const { t } = useTranslation()
  const { src, source, generated } = gameCoverMedia(activity, 'full')
  if (!src && source == null) return null
  const columnWidth = Math.max(240, Math.min(GAME_PAGE_MAX_WIDTH, width) - PAGE_GUTTER)
  return (
    <View style={styles.cover}>
      <ImageCardMedia
        src={src}
        source={source}
        alt={gameActivityTitle(activity).text}
        height={Math.round(columnWidth / ratio)}
        width="100%"
        fit="contain"
        borderRadius={radii.md}
        loading="eager"
        priority="high"
      />
      {generated && <Body variant="small" muted testID="game-generated-cover-note">{t('gamesStatic:activityGeneratedCover')}</Body>}
    </View>
  )
}

const CONDITION_ICONS: Record<GameConditionKind, GameIconName> = { age: 'smile', players: 'users', minutes: 'clock' }

/**
 * Описание под названием: редакционный summary имеет приоритет; у колоды без
 * описания остаются её правила, у викторины — общее описание механики.
 */
function gameIntroLead(activity: GameActivity, t: (key: string, options?: Record<string, string>) => string): { text: string; lang: string | undefined } {
  if (activity.summary) return { text: activity.summary, lang: activity.contentLocale }
  if (activity.kind === 'deck') return gameActivityRules(activity)
  if (activity.kind === 'coloring' && activity.sheetCount === null && activity.printUrl) {
    return { text: t('gamesStatic:coloringSheetDescription', { title: gameActivityTitle(activity).text }), lang: undefined }
  }
  return activity.kind === 'quiz' ? { text: t('gamesStatic:quizLead'), lang: undefined } : { text: '', lang: undefined }
}

/**
 * Страница занятия до старта (`games-round.md` → 1.1, #4410): обложка с подписью, если есть, и
 * шапка-карточка — вид занятия, название, описание, условия со значками и действия. Обложка
 * стоит только здесь — на экранах раунда её нет.
 */
export default function GameIntro({ activity, children }: { activity: GameActivity; children?: ReactNode }) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const title = gameActivityTitle(activity)
  const conditions = gameActivityConditionParts(activity)
  const about = gameIntroLead(activity, t)
  // #4393: у старых колод правила содержат в том числе предупреждение о безопасности.
  // Показываем редакционное описание, не заменяя им прежние правила.
  const rules = activity.kind === 'deck' ? gameActivityRules(activity) : null
  const ink = gameToneColors(colors, GAME_KIND_LOOK[activity.kind].tone).ink

  return (
    <View style={styles.intro} testID="game-intro">
      <GameCover activity={activity} />
      <View style={[styles.hero, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.kind}>
          <GameKindTile kind={activity.kind} size={36} />
          <Text style={[styles.kindLabel, { color: ink }]}>{capitalize(t(GAME_KIND_WORD_KEYS[activity.kind]))}</Text>
        </View>
        <GamePageHeading lang={title.lang}>{title.text}</GamePageHeading>
        {about.text !== '' && <Body lang={about.lang} style={styles.lead}>{about.text}</Body>}
        {rules && rules.text !== '' && rules.text !== about.text && <Body lang={rules.lang} style={styles.lead}>{rules.text}</Body>}
        {conditions.length > 0 && (
          <View style={styles.facts}>
            {conditions.map(part => (
              <View key={part.kind} style={[styles.fact, { backgroundColor: colors.backgroundSecondary }]}>
                <Feather name={CONDITION_ICONS[part.kind]} size={14} color={colors.textMuted} aria-hidden />
                <Body variant="small" muted>{part.text}</Body>
              </View>
            ))}
          </View>
        )}
        {children ? <View style={styles.actions}>{children}</View> : null}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  intro: { gap: spacing.sm },
  cover: { gap: spacing.xs },
  hero: { gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderRadius: radii.lg },
  kind: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  kindLabel: { fontSize: 13, lineHeight: 18, fontWeight: '700', letterSpacing: 0.2 },
  lead: { fontSize: 16, lineHeight: 24, maxWidth: 600 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  fact: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.xxs,
    paddingHorizontal: spacing.sm, paddingVertical: spacing.xxs, borderRadius: radii.pill,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: spacing.sm, marginTop: spacing.xs },
})
