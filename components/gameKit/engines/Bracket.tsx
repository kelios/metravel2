import { memo, useCallback, useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { formatInteger } from '@/i18n/format'
import type { BracketGame } from '../types'
import { gameBracketChampion, gameBracketPair, gameBracketPick, gameBracketStart } from '../rules'
import { GameResult, useGameKit, type GameText } from '../GameProvider'

type Props = {
  game: BracketGame
  onComplete: () => void
  onOpenLink: (link: string) => void
}

/** Название круга по числу участников. Ключи литералами — их видит статический аудит i18n. */
const roundTitle = (size: number, t: GameText): string => {
  if (size >= 8) return t('game.bracket.quarter')
  if (size >= 4) return t('game.bracket.semi')
  return t('game.bracket.final')
}

/**
 * «Битва» (#3551): участники выходят парами, человек выбирает одного, пока не
 * останется победитель. Победителя засчитывает дверцу; сыграть заново можно.
 */
function Bracket({ game, onComplete, onOpenLink }: Props) {
  const { styles, t, prefix, paper, Medal } = useGameKit()
  const [state, setState] = useState(() => gameBracketStart(game.entries.length))
  const completed = useRef(false)
  const pair = gameBracketPair(state)
  const champion = gameBracketChampion(state)

  const pick = useCallback(
    (winner: number) => {
      const next = gameBracketPick(state, winner)
      setState(next)
      if (gameBracketChampion(next) !== null && !completed.current) {
        completed.current = true
        onComplete()
      }
    },
    [onComplete, state],
  )

  const restart = useCallback(() => setState(gameBracketStart(game.entries.length)), [game.entries.length])

  if (champion !== null) {
    const entry = game.entries[champion]
    if (!entry) return null
    return (
      <View style={styles.wrap} testID={`${prefix}-bracket-result`}>
        <Medal title={entry.label} caption={t('game.bracket.winner')} />
        {entry.note ? <Text style={styles.softText}>{entry.note}</Text> : null}
        {entry.link ? (
          <Button
            labelNumberOfLines={2}
            style={styles.button}
            label={t('game.bracket.read')}
            variant="outline"
            size="sm"
            onPress={() => onOpenLink(entry.link as string)}
            testID={`${prefix}-bracket-link`}
          />
        ) : null}
        <GameResult kind="bracket" />
        <Button
          labelNumberOfLines={2}
          style={styles.button}
          label={t('game.bracket.again')}
          variant="ghost"
          size="sm"
          onPress={restart}
          testID={`${prefix}-bracket-again`}
        />
      </View>
    )
  }

  if (!pair) return null
  const pairsInRound = state.round.length / 2

  return (
    <View style={styles.wrap} testID={`${prefix}-bracket`}>
      <Text style={styles.lead}>{t('game.bracket.lead')}</Text>
      <Text style={styles.meta} accessibilityLiveRegion="polite" testID={`${prefix}-bracket-round`}>
        {pairsInRound > 1
          ? t('game.bracket.progress', {
              value1: roundTitle(state.round.length, t),
              value2: formatInteger(state.pair + 1),
              value3: formatInteger(pairsInRound),
            })
          : roundTitle(state.round.length, t)}
      </Text>
      <View style={local.duel}>
        {pair.map((index, position) => {
          const entry = game.entries[index]
          if (!entry) return null
          return (
            <View key={index} style={local.side}>
              {position === 1 ? (
                <Text style={[styles.meta, local.versus]} importantForAccessibility="no">
                  {t('game.bracket.or')}
                </Text>
              ) : null}
              <Pressable
                onPress={() => pick(index)}
                accessibilityRole="button"
                accessibilityLabel={entry.note ? `${entry.label}. ${entry.note}` : entry.label}
                style={[styles.card, local.contender]}
                testID={`${prefix}-bracket-entry-${index}`}
              >
                <View style={local.contenderText}>
                  <Text style={[styles.cardText, local.label]}>{entry.label}</Text>
                  {entry.note ? <Text style={styles.lead}>{entry.note}</Text> : null}
                </View>
                <Feather name="chevron-right" size={18} color={paper.gold} />
              </Pressable>
            </View>
          )
        })}
      </View>
    </View>
  )
}

const local = StyleSheet.create({
  duel: { gap: DESIGN_TOKENS.spacing.xs },
  side: { gap: DESIGN_TOKENS.spacing.xs },
  versus: { textAlign: 'center' },
  contender: { flexBasis: 'auto', minHeight: 64 },
  contenderText: { flex: 1, minWidth: 0, gap: 2 },
  label: { fontWeight: '700' },
})

export default memo(Bracket)
