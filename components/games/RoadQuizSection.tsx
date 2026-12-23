import Feather from '@expo/vector-icons/Feather'
import type { Href } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import LinkPressable from '@/components/ui/LinkPressable'
import { Body } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { GAME_KIND_LOOK, GameStamp, GamesSection, gameCardStyles, type GameIconName } from './GamesUi'
import { gameTwinKey, type GameActivity } from './gameActivity'
import { gameActivityHref } from './gameActivityHref'
import { useGameCardDescription } from './GameCardLink'
import { gameActivityTitle, gameCatalogDurationLabel } from './gameActivityText'

const { radii, spacing, touchTarget } = DESIGN_TOKENS
/** Значки тем первого выпуска; у новой викторины — общий значок раздела. */
const TOPIC_ICONS: Record<string, GameIconName> = { 'quiz:belarus': 'map-pin', 'quiz:poland': 'map', 'quiz:world': 'globe' }

export default function RoadQuizSection({ quizzes, completionLabel, showDuration }: { quizzes: GameActivity[]; completionLabel?: (activity: GameActivity) => string | undefined; showDuration?: boolean }) {
  const { t } = useTranslation()
  const hasQuizzes = quizzes.length > 0

  return (
    <GamesSection
      icon="help-circle"
      title={t('gamesStatic:quizTitle')}
      hint={hasQuizzes ? t('gamesStatic:quizCatalogNote') : undefined}
    >
      {hasQuizzes ? (
        <View style={styles.topics}>
          {quizzes.map(quiz => <QuizCatalogLink key={quiz.id} quiz={quiz} completion={completionLabel?.(quiz)} showDuration={showDuration} />)}
        </View>
      ) : <Body muted>{t('gamesStatic:roadEmpty')}</Body>}
    </GamesSection>
  )
}

export function QuizCatalogLink({ quiz, completion, showDuration, catalogGrid }: { quiz: GameActivity; completion?: string; showDuration?: boolean; catalogGrid?: boolean }) {
  const colors = useThemedColors()
  const title = gameActivityTitle(quiz)
  const duration = showDuration ? gameCatalogDurationLabel(quiz) : null
  const { description, idOf } = useGameCardDescription([completion, duration])
  return (
    <LinkPressable href={gameActivityHref(quiz, { source: 'catalog' }) as Href} style={[styles.topicLink, catalogGrid && gameCardStyles.cell]}
      accessibilityLabel={title.text} aria-describedby={description?.ids.join(' ')} accessibilityHint={description?.text}>
      <View style={[styles.topic, { borderColor: colors.border, backgroundColor: colors.surface }]}>
        <GameStamp icon={TOPIC_ICONS[gameTwinKey(quiz)] ?? 'help-circle'} tone={GAME_KIND_LOOK.quiz.tone} small />
        <View style={styles.topicName}>
          <Body variant="strong" lang={title.lang}>{title.text}</Body>
          {duration && <Body nativeID={idOf(1)} variant="small" muted>{duration}</Body>}
          <Body nativeID={idOf(0)} variant="small" numberOfLines={1} style={styles.completion}>{completion || " "}</Body>
        </View>
        <Feather name="chevron-right" size={20} color={colors.textMuted} aria-hidden />
      </View>
    </LinkPressable>
  )
}

const styles = StyleSheet.create({
  topics: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  topicLink: { flexGrow: 1, flexShrink: 1, flexBasis: 200, minWidth: 0, borderRadius: radii.lg },
  topic: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: touchTarget.minHeight + spacing.sm,
    borderRadius: radii.lg,
    borderWidth: 1,
    paddingVertical: spacing.xs,
    paddingLeft: spacing.xs,
    paddingRight: spacing.sm,
  },
  completion: { minHeight: 20, lineHeight: 20 },
  topicName: { flex: 1, minWidth: 0 },
})
