import Feather from '@expo/vector-icons/Feather'
import type { Href } from 'expo-router'
import type { ReactNode } from 'react'
import { Platform, Pressable, StyleSheet, View } from 'react-native'

import LinkPressable from '@/components/ui/LinkPressable'
import { Body } from '@/components/ui/Typography'
import { webLinkPressProps } from '@/components/ui/webLinkPressProps'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { openExternalUrl } from '@/utils/externalLinks'
import { SITE_CANONICAL_ORIGIN } from '@/utils/routePaths'
import { GAME_KIND_LOOK, GameStamp, GamesSection, type GameIconName } from './GamesUi'
import { gameTwinKey, type GameActivity } from './gameActivity'
import { gameActivityHref } from './gameActivityHref'
import { gameActivityTitle } from './gameActivityText'

const { radii, spacing, touchTarget } = DESIGN_TOKENS
/** Значки тем первого выпуска; у новой викторины — общий значок раздела. */
const TOPIC_ICONS: Record<string, GameIconName> = { 'quiz:belarus': 'map-pin', 'quiz:poland': 'map', 'quiz:world': 'globe' }

/**
 * Тема открывается в той же вкладке на своём адресе (#4272). На web — `LinkPressable`:
 * ссылка с `href`, переход внутри приложения, обработчик живёт на `Pressable`, а не на DOM-узле
 * (#4308). В приложениях раздела нет (#4276): адрес уходит в браузер через `openExternalUrl`.
 */
function QuizLink({ href, children }: { href: string; children: ReactNode }) {
  return Platform.OS === 'web'
    ? <LinkPressable href={href as Href} style={styles.topicLink}>{children}</LinkPressable>
    : (
      <Pressable
        {...webLinkPressProps({ href, navigate: () => { void openExternalUrl(href, { allowRelative: true, baseUrl: SITE_CANONICAL_ORIGIN }) } })}
        accessibilityRole="link"
        style={styles.topicLink}
      >
        {children}
      </Pressable>
    )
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
    >
      {hasQuizzes ? (
        <View style={styles.topics}>
          {quizzes.map(quiz => {
            const title = gameActivityTitle(quiz)
            return (
              <QuizLink key={quiz.id} href={gameActivityHref(quiz, { source: 'catalog' })}>
                <View style={[styles.topic, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                  <GameStamp icon={TOPIC_ICONS[gameTwinKey(quiz)] ?? 'help-circle'} tone={GAME_KIND_LOOK.quiz.tone} small />
                  <Body variant="strong" lang={title.lang} style={styles.topicName}>{title.text}</Body>
                  <Feather name="chevron-right" size={20} color={colors.textMuted} aria-hidden />
                </View>
              </QuizLink>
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
    paddingLeft: spacing.xs,
    paddingRight: spacing.sm,
  },
  topicName: { flex: 1, minWidth: 0 },
})
