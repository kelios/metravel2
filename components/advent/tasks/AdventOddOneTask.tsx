import { memo, useCallback, useMemo, useRef, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import { formatInteger } from '@/i18n/format'
import { translate as i18nT } from '@/i18n'
import type { AdventOddOneGame } from '@/types/advent'
import AdventCelebration from '../AdventCelebration'
import { useAdventPaper } from '../useAdventPaper'
import { createAdventGameStyles } from './adventGameStyles'

type Props = {
  game: AdventOddOneGame
  xp?: number
  guest?: boolean
  onComplete: () => void
}

/**
 * «Найдите лишнее» (#3553): в каждом ряду одна вещь не к месту. Промах мягко
 * подсказывает, верный ответ показывает пояснение. Засчитывается, когда пройдены все ряды.
 */
function AdventOddOneTask({ game, xp, guest = false, onComplete }: Props) {
  const paper = useAdventPaper()
  const styles = useMemo(() => createAdventGameStyles(paper), [paper])
  const [index, setIndex] = useState(0)
  const [missed, setMissed] = useState<ReadonlySet<number>>(() => new Set())
  const [found, setFound] = useState(false)
  const [finished, setFinished] = useState(false)
  const completed = useRef(false)
  const round = game.rounds[index]

  const tap = useCallback(
    (item: number) => {
      if (!round || found) return
      if (item === round.odd) setFound(true)
      else setMissed((previous) => new Set(previous).add(item))
    },
    [found, round],
  )

  const next = useCallback(() => {
    if (index + 1 < game.rounds.length) {
      setIndex(index + 1)
      setMissed(new Set())
      setFound(false)
      return
    }
    setFinished(true)
    if (!completed.current) {
      completed.current = true
      onComplete()
    }
  }, [game.rounds.length, index, onComplete])

  if (finished) {
    return (
      <View style={styles.wrap} testID="advent-oddone-result">
        <AdventCelebration
          testID="advent-oddone-celebration"
          text={guest ? i18nT('adventStatic:game.oddone.doneGuest') : i18nT('adventStatic:game.oddone.done')}
          xp={xp}
        />
      </View>
    )
  }
  if (!round) return null

  return (
    <View style={styles.wrap} testID="advent-oddone">
      {index === 0 && !found ? <Text style={styles.lead}>{i18nT('adventStatic:game.oddone.lead')}</Text> : null}
      <Text style={styles.meta}>
        {i18nT('adventStatic:game.oddone.counter', { value1: formatInteger(index + 1), value2: formatInteger(game.rounds.length) })}
      </Text>
      <View style={styles.grid}>
        {round.items.map((label, item) => {
          const isOdd = found && item === round.odd
          const isMiss = missed.has(item)
          return (
            <Pressable
              key={`${index}-${item}`}
              disabled={found || isMiss}
              onPress={() => tap(item)}
              accessibilityRole="button"
              accessibilityState={{ disabled: found || isMiss }}
              accessibilityLabel={label}
              style={[styles.card, isOdd && { borderColor: paper.gold, backgroundColor: paper.tag }, isMiss && styles.cardDone]}
              testID={`advent-oddone-item-${item}`}
            >
              <Feather name={isOdd ? 'x-circle' : isMiss ? 'check' : 'circle'} size={16} color={isOdd ? paper.gold : isMiss ? paper.success : paper.inkMuted} />
              <Text style={styles.cardText}>{label}</Text>
            </Pressable>
          )
        })}
      </View>
      {found ? (
        <>
          <View style={styles.soft} accessibilityLiveRegion="polite" testID="advent-oddone-hint">
            <Text style={styles.softTitle}>{i18nT('adventStatic:game.oddone.right')}</Text>
            <Text style={styles.softText}>{round.hint}</Text>
          </View>
          <Button
            labelNumberOfLines={2}
            style={styles.button}
            label={index + 1 < game.rounds.length ? i18nT('adventStatic:game.oddone.next') : i18nT('adventStatic:game.oddone.finish')}
            onPress={next}
            testID="advent-oddone-next"
          />
        </>
      ) : missed.size > 0 ? (
        <View style={styles.soft} accessibilityLiveRegion="polite" testID="advent-oddone-miss">
          <Text style={styles.softText}>{i18nT('adventStatic:game.oddone.miss')}</Text>
        </View>
      ) : null}
    </View>
  )
}

export default memo(AdventOddOneTask)
