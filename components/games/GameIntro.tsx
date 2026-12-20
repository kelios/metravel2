import type { ReactNode } from 'react'
import { StyleSheet, View, useWindowDimensions } from 'react-native'

import ImageCardMedia from '@/components/ui/ImageCardMedia'
import { Body } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useTranslation } from '@/i18n/LocaleProvider'
import GamePageHeading from './GamePageHeading'
import type { GameActivity } from './gameActivity'
import { gameActivityConditions, gameActivityRules, gameActivityTitle } from './gameActivityText'

const { radii, spacing } = DESIGN_TOKENS
/** Колонка страницы занятия (`games-round.md` → 7). */
export const GAME_PAGE_MAX_WIDTH = 720
const PAGE_GUTTER = spacing.md * 2

/** Подпись под сгенерированной обложкой — решение владелицы 17.12.2026 (#4302). */
export function GameGeneratedCoverNote({ activity }: { activity: Pick<GameActivity, 'coverOrigin'> }) {
  const { t } = useTranslation()
  return activity.coverOrigin === 'generated'
    ? <Body variant="small" muted testID="game-generated-cover-note">{t('gamesStatic:activityGeneratedCover')}</Body>
    : null
}

/** Обложка 3:2 во всю колонку, `contain`; нет обложки — места под неё нет. */
export function GameCover({ activity, ratio = 3 / 2 }: { activity: GameActivity; ratio?: number }) {
  const { width } = useWindowDimensions()
  if (!activity.coverUrl) return null
  const columnWidth = Math.max(240, Math.min(GAME_PAGE_MAX_WIDTH, width) - PAGE_GUTTER)
  return (
    <View style={styles.cover}>
      <ImageCardMedia
        src={activity.coverUrl}
        alt={gameActivityTitle(activity).text}
        height={Math.round(columnWidth / ratio)}
        width="100%"
        fit="contain"
        borderRadius={radii.md}
        loading="eager"
        priority="high"
      />
      <GameGeneratedCoverNote activity={activity} />
    </View>
  )
}

/**
 * Страница занятия до старта (`games-round.md` → 1.1): обложка с подписью, название, условия,
 * описание и действия. Обложка стоит только здесь — на экранах раунда её нет.
 */
export default function GameIntro({ activity, children }: { activity: GameActivity; children?: ReactNode }) {
  const title = gameActivityTitle(activity)
  const conditions = gameActivityConditions(activity)
  const about = activity.kind === 'deck' ? gameActivityRules(activity) : { text: activity.summary, lang: activity.contentLocale }

  return (
    <View style={styles.intro} testID="game-intro">
      <GameCover activity={activity} />
      <GamePageHeading lang={title.lang}>{title.text}</GamePageHeading>
      {conditions !== '' && <Body muted>{conditions}</Body>}
      {about.text !== '' && <Body lang={about.lang}>{about.text}</Body>}
      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  intro: { gap: spacing.sm },
  cover: { gap: spacing.xs },
  actions: { gap: spacing.sm, marginTop: spacing.sm },
})
