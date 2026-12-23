import { memo, useCallback, useMemo, useRef, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import { formatInteger } from '@/i18n/format'
import type { PickGame } from '../types'
import { gamePickVerdict, type PickVerdict } from '../rules'
import { GameResult, useGameKit } from '../GameProvider'

type Props = {
  game: PickGame
  onComplete: () => void
  initialDraft?: readonly number[]
  onDraftChange?: (draft: readonly number[]) => void
}

/**
 * «Собери рюкзак» (#3487): выбрать все нужные вещи без лишних. Проверка
 * подсказывает мягко: сколько нужного не хватает и почему лишнее — лишнее.
 */
function Pick({ game, onComplete, initialDraft, onDraftChange }: Props) {
  const { styles, t, prefix, paper } = useGameKit()
  const [selected, setSelected] = useState<ReadonlySet<number>>(() => new Set(initialDraft ?? []))
  const selectedRef = useRef(selected)
  const [verdict, setVerdict] = useState<PickVerdict | null>(null)
  const needed = useMemo(() => game.items.filter((item) => item.correct).length, [game.items])

  const toggle = useCallback((index: number) => {
    setVerdict((previous) => (previous?.solved ? previous : null))
    const next = new Set(selectedRef.current)
    if (next.has(index)) next.delete(index)
    else next.add(index)
    selectedRef.current = next
    setSelected(next)
    onDraftChange?.([...next])
  }, [onDraftChange])

  const check = useCallback(() => {
    const next = gamePickVerdict(game.items, selected)
    setVerdict(next)
    if (next.solved) onComplete()
  }, [game.items, selected, onComplete])

  const solved = verdict?.solved === true

  return (
    <View style={styles.wrap} testID={`${prefix}-pick`}>
      <Text style={styles.lead}>{t('game.pick.lead', { value1: formatInteger(needed) })}</Text>
      <View style={styles.grid}>
        {game.items.map((item, index) => {
          const isOn = selected.has(index)
          const isExtra = !!verdict && verdict.extra.includes(index)
          return (
            <Pressable
              key={index}
              disabled={solved}
              onPress={() => toggle(index)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: isOn, disabled: solved }}
              aria-checked={isOn}
              accessibilityLabel={item.label}
              style={[styles.card, isOn && styles.cardSelected, isExtra && { borderColor: paper.gold }, solved && isOn && styles.cardDone]}
              testID={`${prefix}-pick-item-${index}`}
            >
              <Feather name={isOn ? 'check-square' : 'square'} size={18} color={isOn ? paper.gold : paper.inkMuted} />
              <Text style={styles.cardText}>{item.label}</Text>
            </Pressable>
          )
        })}
      </View>
      {verdict && !verdict.solved ? (
        <View style={styles.soft} accessibilityLiveRegion="polite" testID={`${prefix}-pick-feedback`}>
          <Text style={styles.softTitle}>{t('game.pick.almost')}</Text>
          {verdict.missing > 0 ? (
            <Text style={styles.softText}>{t('game.pick.missing', { value1: formatInteger(verdict.missing) })}</Text>
          ) : null}
          {verdict.extra.map((index) => {
            const item = game.items[index]
            if (!item) return null
            return (
              <Text key={index} style={styles.softText}>
                {item.hint ? t('game.pick.extraHint', { value1: item.label, value2: item.hint }) : t('game.pick.extra', { value1: item.label })}
              </Text>
            )
          })}
        </View>
      ) : null}
      {solved ? (
        <GameResult kind="pick" />
      ) : (
        <Button labelNumberOfLines={2} style={styles.button} label={t('game.pick.check')} onPress={check} disabled={selected.size === 0} testID={`${prefix}-pick-check`} />
      )}
    </View>
  )
}

export default memo(Pick)
