import { memo, useCallback, useMemo, useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import { DESIGN_TOKENS } from '@/constants/designSystem'
import { formatInteger } from '@/i18n/format'
import type { OrderGame } from '../types'
import { gameOrderShuffle } from '../rules'
import { GameResult, useGameKit } from '../GameProvider'

type Props = {
  game: OrderGame
  onComplete: () => void
}

/**
 * «По порядку» (#3553): пункты перемешаны, человек нажимает их по очереди. Верный
 * пункт встаёт в собранный ряд с датой, промах мягко подсказывает. Засчитывается,
 * когда ряд собран.
 */
function Order({ game, onComplete }: Props) {
  const { styles, t, prefix, paper } = useGameKit()
  const shuffled = useMemo(() => gameOrderShuffle(game.items.map((item) => item.label)), [game.items])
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
    <View style={styles.wrap} testID={`${prefix}-order`}>
      {placed === 0 ? <Text style={styles.lead}>{t('game.order.lead')}</Text> : null}
      {placed > 0 ? (
        <View style={local.placed} testID={`${prefix}-order-placed`}>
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
        <GameResult kind="order" />
      ) : (
        <>
          <Text style={styles.meta} accessibilityLiveRegion="polite">
            {t('game.order.counter', { value1: formatInteger(placed + 1), value2: formatInteger(game.items.length) })}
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
                  testID={`${prefix}-order-item-${index}`}
                >
                  <Text style={styles.cardText}>{item.label}</Text>
                </Pressable>
              )
            })}
          </View>
          {miss !== null ? (
            <View style={styles.soft} accessibilityLiveRegion="polite" testID={`${prefix}-order-miss`}>
              <Text style={styles.softText}>{t('game.order.miss')}</Text>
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

export default memo(Order)
