import { memo, useCallback, useMemo, useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import { DESIGN_TOKENS } from '@/constants/designSystem'
import { formatInteger } from '@/i18n/format'
import { translate as i18nT } from '@/i18n'
import type { AdventOrderGame } from '@/types/advent'
import { adventOrderShuffle } from '@/utils/advent/adventGames'
import AdventCelebration from '../AdventCelebration'
import { useAdventPaper } from '../useAdventPaper'
import { createAdventGameStyles } from './adventGameStyles'

type Props = {
  game: AdventOrderGame
  xp?: number
  guest?: boolean
  onComplete: () => void
}

/**
 * «По порядку» (#3553): пункты перемешаны, человек нажимает их по очереди. Верный
 * пункт встаёт в собранный ряд с датой, промах мягко подсказывает. Засчитывается,
 * когда ряд собран.
 */
function AdventOrderTask({ game, xp, guest = false, onComplete }: Props) {
  const paper = useAdventPaper()
  const styles = useMemo(() => createAdventGameStyles(paper), [paper])
  const shuffled = useMemo(() => adventOrderShuffle(game.items.map((item) => item.label)), [game.items])
  const [placed, setPlaced] = useState(0)
  const [miss, setMiss] = useState<number | null>(null)
  const completed = useRef(false)
  const done = placed >= game.items.length

  const tap = useCallback(
    (index: number) => {
      if (done || index < placed) return
      if (index !== placed) {
        setMiss(index)
        return
      }
      setMiss(null)
      const next = placed + 1
      setPlaced(next)
      if (next === game.items.length && !completed.current) {
        completed.current = true
        onComplete()
      }
    },
    [done, game.items.length, onComplete, placed],
  )

  return (
    <View style={styles.wrap} testID="advent-order">
      {placed === 0 ? <Text style={styles.lead}>{i18nT('adventStatic:game.order.lead')}</Text> : null}
      {placed > 0 ? (
        <View style={local.placed} testID="advent-order-placed">
          {game.items.slice(0, placed).map((item, index) => (
            <View key={index} style={[styles.card, styles.cardDone, local.row]}>
              <Text style={[styles.meta, local.number]}>{formatInteger(index + 1)}</Text>
              <View style={local.rowText}>
                <Text style={styles.cardText}>{item.label}</Text>
                {item.note ? <Text style={styles.meta}>{item.note}</Text> : null}
              </View>
              <Feather name="check" size={16} color={paper.success} />
            </View>
          ))}
        </View>
      ) : null}
      {done ? (
        <AdventCelebration
          testID="advent-order-celebration"
          text={guest ? i18nT('adventStatic:game.order.doneGuest') : i18nT('adventStatic:game.order.done')}
          xp={xp}
        />
      ) : (
        <>
          <Text style={styles.meta} accessibilityLiveRegion="polite">
            {i18nT('adventStatic:game.order.counter', { value1: formatInteger(placed + 1), value2: formatInteger(game.items.length) })}
          </Text>
          <View style={styles.grid}>
            {shuffled.map((index) => {
              if (index < placed) return null
              const item = game.items[index]
              if (!item) return null
              return (
                <Pressable
                  key={index}
                  onPress={() => tap(index)}
                  accessibilityRole="button"
                  accessibilityLabel={item.label}
                  style={[styles.card, miss === index && { borderColor: paper.gold }]}
                  testID={`advent-order-item-${index}`}
                >
                  <Text style={styles.cardText}>{item.label}</Text>
                </Pressable>
              )
            })}
          </View>
          {miss !== null ? (
            <View style={styles.soft} accessibilityLiveRegion="polite" testID="advent-order-miss">
              <Text style={styles.softText}>{i18nT('adventStatic:game.order.miss')}</Text>
            </View>
          ) : null}
        </>
      )}
    </View>
  )
}

const local = StyleSheet.create({
  placed: { gap: DESIGN_TOKENS.spacing.xs },
  row: { flexBasis: 'auto' },
  number: { minWidth: 16 },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
})

export default memo(AdventOrderTask)
