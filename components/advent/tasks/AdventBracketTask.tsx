import { memo, useCallback, useMemo, useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { formatInteger } from '@/i18n/format'
import { translate as i18nT } from '@/i18n'
import type { AdventBracketGame } from '@/types/advent'
import { adventBracketChampion, adventBracketPair, adventBracketPick, adventBracketStart } from '@/utils/advent/adventGames'
import AdventCelebration from '../AdventCelebration'
import AdventTitleMedal from './AdventTitleMedal'
import { useAdventPaper } from '../useAdventPaper'
import { createAdventGameStyles } from './adventGameStyles'

type Props = {
  game: AdventBracketGame
  xp?: number
  /** Гость (#3519): без «дверца засчитана». */
  guest?: boolean
  onComplete: () => void
  onOpenLink: (link: string) => void
}

/** Название круга по числу участников. Ключи литералами — их видит статический аудит i18n. */
const roundTitle = (size: number): string => {
  if (size >= 8) return i18nT('adventStatic:game.bracket.quarter')
  if (size >= 4) return i18nT('adventStatic:game.bracket.semi')
  return i18nT('adventStatic:game.bracket.final')
}

/**
 * «Битва» (#3551): участники выходят парами, человек выбирает одного, пока не
 * останется победитель. Победителя засчитывает дверцу; сыграть заново можно.
 */
function AdventBracketTask({ game, xp, guest = false, onComplete, onOpenLink }: Props) {
  const paper = useAdventPaper()
  const styles = useMemo(() => createAdventGameStyles(paper), [paper])
  const [state, setState] = useState(() => adventBracketStart(game.entries.length))
  const completed = useRef(false)
  const pair = adventBracketPair(state)
  const champion = adventBracketChampion(state)

  const pick = useCallback(
    (winner: number) => {
      const next = adventBracketPick(state, winner)
      setState(next)
      if (adventBracketChampion(next) !== null && !completed.current) {
        completed.current = true
        onComplete()
      }
    },
    [onComplete, state],
  )

  const restart = useCallback(() => setState(adventBracketStart(game.entries.length)), [game.entries.length])

  if (champion !== null) {
    const entry = game.entries[champion]
    if (!entry) return null
    return (
      <View style={styles.wrap} testID="advent-bracket-result">
        <AdventTitleMedal title={entry.label} caption={i18nT('adventStatic:game.bracket.winner')} />
        {entry.note ? <Text style={styles.softText}>{entry.note}</Text> : null}
        {entry.link ? (
          <Button
            labelNumberOfLines={2}
            style={styles.button}
            label={i18nT('adventStatic:game.bracket.read')}
            variant="outline"
            size="sm"
            onPress={() => onOpenLink(entry.link as string)}
            testID="advent-bracket-link"
          />
        ) : null}
        <AdventCelebration testID="advent-bracket-celebration" text={guest ? i18nT('adventStatic:game.bracket.doneGuest') : i18nT('adventStatic:game.bracket.done')} xp={xp} />
        <Button
          labelNumberOfLines={2}
          style={styles.button}
          label={i18nT('adventStatic:game.bracket.again')}
          variant="ghost"
          size="sm"
          onPress={restart}
          testID="advent-bracket-again"
        />
      </View>
    )
  }

  if (!pair) return null
  const pairsInRound = state.round.length / 2

  return (
    <View style={styles.wrap} testID="advent-bracket">
      <Text style={styles.lead}>{i18nT('adventStatic:game.bracket.lead')}</Text>
      <Text style={styles.meta} accessibilityLiveRegion="polite" testID="advent-bracket-round">
        {pairsInRound > 1
          ? i18nT('adventStatic:game.bracket.progress', {
              value1: roundTitle(state.round.length),
              value2: formatInteger(state.pair + 1),
              value3: formatInteger(pairsInRound),
            })
          : roundTitle(state.round.length)}
      </Text>
      <View style={local.duel}>
        {pair.map((index, position) => {
          const entry = game.entries[index]
          if (!entry) return null
          return (
            <View key={index} style={local.side}>
              {position === 1 ? (
                <Text style={[styles.meta, local.versus]} importantForAccessibility="no">
                  {i18nT('adventStatic:game.bracket.or')}
                </Text>
              ) : null}
              <Pressable
                onPress={() => pick(index)}
                accessibilityRole="button"
                accessibilityLabel={entry.note ? `${entry.label}. ${entry.note}` : entry.label}
                style={[styles.card, local.contender]}
                testID={`advent-bracket-entry-${index}`}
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

export default memo(AdventBracketTask)
