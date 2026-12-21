import { StyleSheet, View } from 'react-native'

import { Body, Heading } from '@/components/ui/Typography'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import GameCardLink, { useGameCardDescription } from './GameCardLink'
import GamesPdfButton from './GamesPdfButton'
import { GameCardCue, GameToneTile, gameCardStyles, gameToneColors } from './GamesUi'
import { gameSessionId, type GameActivity } from './gameActivity'
import { gameActivityHref } from './gameActivityHref'
import { gameActivityConditions, gameActivityRules } from './gameActivityText'

/**
 * Колода в каталоге `/games` (#4272): описание, ссылка на страницу колоды и PDF. Раунд идёт
 * на странице занятия (`WalkDeckRound`); начатый раунд превращает «Играть» в «Продолжить игру».
 */
export default function WalkDeckPanel({ deck, resumable = false, completion }: { deck: GameActivity; resumable?: boolean; completion?: string }) {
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

  const tone = kids ? 'brand' : 'info'
  // Имя ссылки — «Играть онлайн: …»; для кого, условия и правила объявляются её описанием.
  const { description, idOf } = useGameCardDescription([audienceLabel, conditions, rules.text, completion])

  return (
    <GameCardLink
      variant="catalog"
      href={gameActivityHref(deck, { source: 'catalog' })}
      accessibilityLabel={actionName(playLabel)}
      description={description}
      testID={`walk-game-deck-${id}`}
      nativeID={`walk-game-deck-${id}`}
      style={gameCardStyles.cell}
      trailingPlacement="corner"
      trailing={deck.printUrl ? (
        <GamesPdfButton
          compact
          url={deck.printUrl}
          documentTitle={deck.title}
          label={t('gamesStatic:pdfShort')}
          accessibilityLabel={actionName(t('gamesStatic:pdf'))}
          analytics={{ activityId: deck.id, kind: 'deck', source: 'catalog', asset: 'deck' }}
        />
      ) : null}
    >
      <View style={gameCardStyles.head}>
        <GameToneTile icon={kids ? 'smile' : 'users'} tone={tone} size={48} />
        <View style={gameCardStyles.headText}>
          {audienceLabel !== null && (
            <Body nativeID={idOf(0)} variant="small" color={gameToneColors(colors, tone).ink} style={styles.eyebrow}>{audienceLabel}</Body>
          )}
          <Heading level={3} lang={deck.contentLocale} style={gameCardStyles.title}>{deck.title}</Heading>
        </View>
      </View>
      {conditions !== '' && <Body nativeID={idOf(1)} variant="small" muted>{conditions}</Body>}
      {rules.text !== '' && <Body nativeID={idOf(2)} variant="small" lang={rules.lang}>{rules.text}</Body>}
      <Body nativeID={idOf(3)} variant="small" numberOfLines={1} style={styles.completion}>{completion || " "}</Body>
      <View style={gameCardStyles.footer}>
        <GameCardCue label={playLabel} />
      </View>
    </GameCardLink>
  )
}

const styles = StyleSheet.create({
  completion: { minHeight: 20, lineHeight: 20 },
  eyebrow: { fontWeight: '600' },
})
