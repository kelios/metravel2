import Feather from '@expo/vector-icons/Feather'
import type { Href } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import LinkPressable from '@/components/ui/LinkPressable'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import GamesPdfButton from './GamesPdfButton'
import { GameStamp, gameCardStyles } from './GamesUi'
import { gameSessionId, type GameActivity } from './gameActivity'
import { gameActivityHref } from './gameActivityHref'
import { gameActivityConditions, gameActivityRules } from './gameActivityText'

const { radii, spacing, touchTarget } = DESIGN_TOKENS

/**
 * Колода в каталоге `/games` (#4272): описание, ссылка на страницу колоды и PDF. Раунд идёт
 * на странице занятия (`WalkDeckRound`); начатый раунд превращает «Играть» в «Продолжить игру».
 */
export default function WalkDeckPanel({ deck, resumable = false }: { deck: GameActivity; resumable?: boolean }) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  // Якорь в разметке держится за идентификатор, который не меняется с источником записи.
  const id = gameSessionId(deck)
  const kids = deck.audience.includes('kids')
  // Подпись «для кого» — только то, что известно из данных занятия.
  const audienceLabel = kids
    ? t('gamesStatic:kids')
    : deck.audience.includes('couple') || deck.audience.includes('friends') ? t('gamesStatic:adults') : null
  const conditions = gameActivityConditions(deck)
  const rules = gameActivityRules(deck)
  const playLabel = t(resumable ? 'gamesStatic:resumeRound' : 'gamesStatic:play')
  const actionName = (action: string) => t('gamesStatic:deckAction', { action, deck: deck.title })

  return (
    <View
      testID={`walk-game-deck-${id}`}
      nativeID={`walk-game-deck-${id}`}
      style={[gameCardStyles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <View style={gameCardStyles.head}>
        <GameStamp icon={kids ? 'smile' : 'users'} tone={kids ? 'warning' : 'accent'} />
        <View style={gameCardStyles.headText}>
          {audienceLabel !== null && <Body variant="small" muted>{audienceLabel}</Body>}
          <Heading level={3} lang={deck.contentLocale} style={gameCardStyles.title}>{deck.title}</Heading>
        </View>
      </View>
      {conditions !== '' && <Body variant="small" muted>{conditions}</Body>}
      {rules.text !== '' && <Body variant="small" lang={rules.lang}>{rules.text}</Body>}
      <View style={gameCardStyles.footer}>
        <LinkPressable
          href={gameActivityHref(deck, { source: 'catalog' }) as Href}
          accessibilityLabel={actionName(playLabel)}
          style={[styles.play, { backgroundColor: colors.primary }]}
        >
          <Feather name="play" size={16} color={colors.textOnPrimary} aria-hidden />
          <Body variant="strong" color={colors.textOnPrimary}>{playLabel}</Body>
        </LinkPressable>
        {deck.printUrl && (
          <GamesPdfButton
            url={deck.printUrl}
            label={t('gamesStatic:pdfShort')}
            accessibilityLabel={actionName(t('gamesStatic:pdf'))}
            variant="outline"
            analytics={{ activityId: deck.id, kind: 'deck', source: 'catalog', asset: 'deck' }}
          />
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  play: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: touchTarget.minHeight,
    paddingHorizontal: spacing.md, borderRadius: radii.md,
  },
})
