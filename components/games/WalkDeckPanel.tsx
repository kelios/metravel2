import { StyleSheet } from 'react-native'

import { Body } from '@/components/ui/Typography'
import { useTranslation } from '@/i18n/LocaleProvider'
import GameCardLink, { useGameCardDescription } from './GameCardLink'
import GamesPdfButton from './GamesPdfButton'
import { GameToneTile, gameCardStyles } from './GamesUi'
import { GameCatalogCardHead, GameCatalogCardCue } from './GameCatalogCardParts'
import { gameSessionId, type GameActivity } from './gameActivity'
import { gameActivityHref } from './gameActivityHref'
import { gameActivityConditions, gameActivityRules, gameCatalogDurationLabel } from './gameActivityText'

/**
 * Колода в каталоге `/games` (#4272): описание, ссылка на страницу колоды и PDF. Раунд идёт
 * на странице занятия (`WalkDeckRound`); начатый раунд превращает «Играть» в «Продолжить игру».
 */
export default function WalkDeckPanel({ deck, resumable = false, completion, showDuration }: { deck: GameActivity; resumable?: boolean; completion?: string; showDuration?: boolean }) {
  const { t } = useTranslation()
  // Якорь в разметке держится за идентификатор, который не меняется с источником записи.
  const id = gameSessionId(deck)
  const kids = deck.audience.includes('kids')
  // Подпись «для кого» — только то, что известно из данных занятия.
  const audienceLabel = kids
    ? t('gamesStatic:kids')
    : deck.audience.includes('couple') || deck.audience.includes('friends') ? t('gamesStatic:adults') : null
  const conditions = [gameActivityConditions(deck), showDuration && deck.minutes.min === null && deck.minutes.max === null
    ? gameCatalogDurationLabel(deck) : null].filter(Boolean).join(' · ')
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
      <GameCatalogCardHead tile={<GameToneTile icon={kids ? 'smile' : 'users'} tone={tone} size={48} />}
        title={deck.title} lang={deck.contentLocale} eyebrow={audienceLabel} eyebrowId={idOf(0)} tone={tone} />
      {conditions !== '' && <Body nativeID={idOf(1)} variant="small" muted>{conditions}</Body>}
      {rules.text !== '' && <Body nativeID={idOf(2)} variant="small" lang={rules.lang}>{rules.text}</Body>}
      <Body nativeID={idOf(3)} variant="small" numberOfLines={1} style={styles.completion}>{completion || " "}</Body>
      <GameCatalogCardCue label={playLabel} />
    </GameCardLink>
  )
}

const styles = StyleSheet.create({
  completion: { minHeight: 20, lineHeight: 20 },
})
