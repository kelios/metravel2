import Feather from '@expo/vector-icons/Feather'
import { Link } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import { Body } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { GameStamp, GamesSection, type GameIconName } from './GamesUi.web'
import { gameSessionId, gameTwinKey, type GameActivity } from './gameActivity'
import { gameActivityTitle } from './gameActivityText'

const { radii, spacing, touchTarget } = DESIGN_TOKENS
/** Значки тем первого выпуска; у новой викторины — общий значок раздела. */
const TOPIC_ICONS: Record<string, GameIconName> = { 'quiz:belarus': 'map-pin', 'quiz:poland': 'map', 'quiz:world': 'globe' }
const HINT_ID = 'games-quiz-hint'

export default function RoadQuizSection({ quizzes }: { quizzes: GameActivity[] }) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const hasQuizzes = quizzes.length > 0

  return (
    <GamesSection
      icon="help-circle"
      title={t('gamesStatic:quizTitle')}
      hint={hasQuizzes ? t('gamesStatic:quizCatalogNote') : undefined}
      hintId={HINT_ID}
    >
      {hasQuizzes ? (
        <View style={styles.topics}>
          {quizzes.map(quiz => {
            const title = gameActivityTitle(quiz)
            return (
              <Link
                key={quiz.id}
                href={`/games?quiz=${gameSessionId(quiz)}`}
                target="_blank"
                rel="noopener"
                asChild
              >
                <a aria-describedby={HINT_ID} style={topicLinkStyle}>
                  <View style={[styles.topic, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                    <GameStamp icon={TOPIC_ICONS[gameTwinKey(quiz)] ?? 'help-circle'} small />
                    <Body variant="strong" lang={title.lang} style={styles.topicName}>{title.text}</Body>
                    <Feather name="arrow-up-right" size={18} color={colors.primaryDark} aria-hidden />
                  </View>
                </a>
              </Link>
            )
          })}
        </View>
      ) : <Body muted>{t('gamesStatic:roadEmpty')}</Body>}
    </GamesSection>
  )
}

const topicLinkStyle = {
  display: 'flex',
  flex: '1 1 200px',
  minWidth: 0,
  borderRadius: radii.lg,
  textDecoration: 'none',
}

const styles = StyleSheet.create({
  topics: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  topic: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: touchTarget.minHeight + spacing.sm,
    borderRadius: radii.lg,
    borderWidth: 1,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  topicName: { flex: 1, minWidth: 0 },
})
