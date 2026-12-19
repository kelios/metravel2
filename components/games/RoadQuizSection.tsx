import Feather from '@expo/vector-icons/Feather'
import { Platform, Pressable, StyleSheet, View } from 'react-native'

import { Body } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { openExternalUrl } from '@/utils/externalLinks'
import { SITE_CANONICAL_ORIGIN } from '@/utils/routePaths'
import { GameStamp, GamesSection, type GameIconName } from './GamesUi'
import { gameTwinKey, type GameActivity } from './gameActivity'
import { gameActivityHref } from './gameActivityHref'
import { gameActivityTitle } from './gameActivityText'

const { radii, spacing, touchTarget } = DESIGN_TOKENS
/** Значки тем первого выпуска; у новой викторины — общий значок раздела. */
const TOPIC_ICONS: Record<string, GameIconName> = { 'quiz:belarus': 'map-pin', 'quiz:poland': 'map', 'quiz:world': 'globe' }
const HINT_ID = 'games-quiz-hint'
const NEW_TAB = { target: '_blank', rel: 'noopener' }

/**
 * Тема открывается в новой вкладке (#4308): на web react-native-web рендерит `Pressable`
 * с `href` настоящей ссылкой (тег a с `target="_blank"`), переход делает браузер — без
 * `Link asChild`, который отдавал нативному `<a>` обработчик `onPress`. В приложениях
 * адрес раздела уходит в браузер через `openExternalUrl`.
 */
function quizLinkProps(href: string) {
  return Platform.OS === 'web'
    ? { href, hrefAttrs: NEW_TAB }
    : { onPress: () => { void openExternalUrl(href, { allowRelative: true, baseUrl: SITE_CANONICAL_ORIGIN }) } }
}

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
            const linkProps = quizLinkProps(gameActivityHref(quiz))
            return (
              <Pressable key={quiz.id} {...linkProps} accessibilityRole="link" aria-describedby={HINT_ID} style={styles.topicLink}>
                <View style={[styles.topic, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                  <GameStamp icon={TOPIC_ICONS[gameTwinKey(quiz)] ?? 'help-circle'} small />
                  <Body variant="strong" lang={title.lang} style={styles.topicName}>{title.text}</Body>
                  <Feather name="arrow-up-right" size={18} color={colors.primaryDark} aria-hidden />
                </View>
              </Pressable>
            )
          })}
        </View>
      ) : <Body muted>{t('gamesStatic:roadEmpty')}</Body>}
    </GamesSection>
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
    paddingHorizontal: spacing.sm,
  },
  topicName: { flex: 1, minWidth: 0 },
})
