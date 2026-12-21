import { memo, useCallback, useRef, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import { formatInteger } from '@/i18n/format'
import type { OddOneGame } from '../types'
import { GameResult, useGameKit } from '../GameProvider'

type Props = {
  game: OddOneGame
  onComplete: () => void
}

/**
 * «Найдите лишнее» (#3553): в каждом ряду одна вещь не к месту. Промах мягко
 * подсказывает, верный ответ показывает пояснение. Засчитывается, когда пройдены все ряды.
 */
function OddOne({ game, onComplete }: Props) {
  const { styles, t, prefix, paper } = useGameKit()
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
      <View style={styles.wrap} testID={`${prefix}-oddone-result`}>
        <GameResult kind="oddone" />
      </View>
    )
  }
  if (!round) return null

  return (
    <View style={styles.wrap} testID={`${prefix}-oddone`}>
      {index === 0 && !found ? <Text style={styles.lead}>{t('game.oddone.lead')}</Text> : null}
      <Text style={styles.meta}>
        {t('game.oddone.counter', { value1: formatInteger(index + 1), value2: formatInteger(game.rounds.length) })}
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
              testID={`${prefix}-oddone-item-${item}`}
            >
              <Feather name={isOdd ? 'x-circle' : isMiss ? 'check' : 'circle'} size={16} color={isOdd ? paper.gold : isMiss ? paper.success : paper.inkMuted} />
              <Text style={styles.cardText}>{label}</Text>
            </Pressable>
          )
        })}
      </View>
      {found ? (
        <>
          <View style={styles.soft} accessibilityLiveRegion="polite" testID={`${prefix}-oddone-hint`}>
            <Text style={styles.softTitle}>{t('game.oddone.right')}</Text>
            <Text style={styles.softText}>{round.hint}</Text>
          </View>
          <Button
            labelNumberOfLines={2}
            style={styles.button}
            label={index + 1 < game.rounds.length ? t('game.oddone.next') : t('game.oddone.finish')}
            onPress={next}
            testID={`${prefix}-oddone-next`}
          />
        </>
      ) : missed.size > 0 ? (
        <View style={styles.soft} accessibilityLiveRegion="polite" testID={`${prefix}-oddone-miss`}>
          <Text style={styles.softText}>{t('game.oddone.miss')}</Text>
        </View>
      ) : null}
    </View>
  )
}

export default memo(OddOne)
