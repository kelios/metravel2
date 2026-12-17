import Feather from '@expo/vector-icons/Feather'
import { Link } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import { Body } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { GameStamp, GamesSection } from './GamesUi.web'
import type { RoadQuiz } from './gamesMedia'

const { radii, spacing, touchTarget } = DESIGN_TOKENS
const topicIcons = { belarus: 'map-pin', poland: 'map', world: 'globe' } as const
const HINT_ID = 'games-quiz-hint'

export default function RoadQuizSection({ quizzes }: { quizzes: RoadQuiz[] }) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const topicNames = {
    belarus: t('gamesStatic:quizBelarus'),
    poland: t('gamesStatic:quizPoland'),
    world: t('gamesStatic:quizWorld'),
  }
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
          {quizzes.map(quiz => (
            <Link
              key={quiz.id}
              href={`/games?quiz=${quiz.id}`}
              target="_blank"
              rel="noopener"
              asChild
            >
              <a aria-describedby={HINT_ID} style={topicLinkStyle}>
                <View style={[styles.topic, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                  <GameStamp icon={topicIcons[quiz.id]} small />
                  <Body variant="strong" style={styles.topicName}>{topicNames[quiz.id]}</Body>
                  <Feather name="arrow-up-right" size={18} color={colors.primaryDark} aria-hidden />
                </View>
              </a>
            </Link>
          ))}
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
