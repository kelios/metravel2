import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import ImageCardMedia from '@/components/ui/ImageCardMedia'
import { ADVENT_REVEAL_FROST } from '@/constants/adventVisuals'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { formatInteger } from '@/i18n/format'
import { translate as i18nT } from '@/i18n'
import type { AdventMemoryGame } from '@/types/advent'
import { adventMemoryLayout, adventMemoryPairOf } from '@/utils/advent/adventGames'
import AdventCelebration from '../AdventCelebration'
import { useAdventPaper } from '../useAdventPaper'
import { createAdventGameStyles } from './adventGameStyles'

type Props = {
  game: AdventMemoryGame
  xp?: number
  guest?: boolean
  onComplete: () => void
  onOpenLink: (link: string) => void
}

/** Сколько видна неверная пара, прежде чем карточки закроются. */
const MISMATCH_MS = 900

/**
 * «Мемори» (#3553): фото мест и их названия рубашкой вверх. Открываются по две;
 * совпавшая пара остаётся открытой. Засчитывается, когда найдены все пары, после
 * этого места видны списком со ссылками на статьи.
 */
function AdventMemoryTask({ game, xp, guest = false, onComplete, onOpenLink }: Props) {
  const paper = useAdventPaper()
  const styles = useMemo(() => createAdventGameStyles(paper), [paper])
  const layout = useMemo(() => adventMemoryLayout(game.pairs), [game.pairs])
  const [found, setFound] = useState<ReadonlySet<number>>(() => new Set())
  const [open, setOpen] = useState<number[]>([])
  const [moves, setMoves] = useState(0)
  const completed = useRef(false)
  const done = found.size === game.pairs.length

  useEffect(() => {
    if (open.length !== 2) return undefined
    const timer = setTimeout(() => setOpen([]), MISMATCH_MS)
    return () => clearTimeout(timer)
  }, [open])

  const flip = useCallback(
    (card: number) => {
      if (done || open.length >= 2 || open.includes(card) || found.has(adventMemoryPairOf(card))) return
      if (open.length === 0) {
        setOpen([card])
        return
      }
      const first = open[0] as number
      setMoves((previous) => previous + 1)
      if (adventMemoryPairOf(first) === adventMemoryPairOf(card)) {
        const next = new Set(found).add(adventMemoryPairOf(card))
        setFound(next)
        setOpen([])
        if (next.size === game.pairs.length && !completed.current) {
          completed.current = true
          onComplete()
        }
        return
      }
      setOpen([first, card])
    },
    [done, found, game.pairs.length, onComplete, open],
  )

  return (
    <View style={styles.wrap} testID="advent-memory">
      {done ? null : <Text style={styles.lead}>{i18nT('adventStatic:game.memory.lead')}</Text>}
      <Text style={styles.meta} accessibilityLiveRegion="polite">
        {i18nT('adventStatic:game.memory.counter', { value1: formatInteger(found.size), value2: formatInteger(game.pairs.length), value3: formatInteger(moves) })}
      </Text>
      {done ? (
        <>
          <View style={local.list}>
            {game.pairs.map((pair, index) =>
              pair.link ? (
                <Button
                  key={index}
                  labelNumberOfLines={2}
                  style={styles.button}
                  label={pair.label}
                  variant="outline"
                  size="sm"
                  onPress={() => onOpenLink(pair.link as string)}
                  testID={`advent-memory-link-${index}`}
                />
              ) : (
                <Text key={index} style={styles.softText}>{pair.label}</Text>
              ),
            )}
          </View>
          <AdventCelebration
            testID="advent-memory-celebration"
            text={guest ? i18nT('adventStatic:game.memory.doneGuest') : i18nT('adventStatic:game.memory.done')}
            xp={xp}
          />
        </>
      ) : (
        <View style={local.board}>
          {layout.map((card) => {
            const pair = game.pairs[adventMemoryPairOf(card)]
            if (!pair) return null
            const isPhoto = card % 2 === 0
            const faceUp = open.includes(card) || found.has(adventMemoryPairOf(card))
            return (
              <Pressable
                key={card}
                onPress={() => flip(card)}
                disabled={faceUp}
                accessibilityRole="button"
                accessibilityState={{ disabled: faceUp }}
                accessibilityLabel={
                  faceUp
                    ? isPhoto
                      ? i18nT('adventStatic:game.memory.photoA11y', { value1: pair.label })
                      : pair.label
                    : i18nT('adventStatic:game.memory.closedA11y')
                }
                style={[local.cell, { borderColor: faceUp ? paper.gold : ADVENT_REVEAL_FROST.edge, backgroundColor: faceUp ? paper.paper : ADVENT_REVEAL_FROST.tile }]}
                testID={`advent-memory-card-${card}`}
              >
                {/* Фото грузится сразу под рубашкой: на медленной сети неверная пара
                    иначе закрылась бы раньше, чем кадр успел появиться. */}
                {isPhoto ? (
                  <ImageCardMedia src={pair.image} alt="" fit="cover" borderRadius={DESIGN_TOKENS.radii.sm} style={local.image} />
                ) : faceUp ? (
                  <Text style={[styles.cardText, local.label]} numberOfLines={4}>{pair.label}</Text>
                ) : null}
                {faceUp ? null : (
                  <View style={[local.cover, { backgroundColor: ADVENT_REVEAL_FROST.tile }]} testID={`advent-memory-cover-${card}`}>
                    <Feather name="star" size={18} color={ADVENT_REVEAL_FROST.icon} />
                  </View>
                )}
              </Pressable>
            )
          })}
        </View>
      )}
    </View>
  )
}

const local = StyleSheet.create({
  board: { flexDirection: 'row', flexWrap: 'wrap', gap: DESIGN_TOKENS.spacing.xs },
  cell: {
    flexBasis: '47%',
    flexGrow: 1,
    aspectRatio: 4 / 3,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: DESIGN_TOKENS.radii.sm,
    borderWidth: 1,
    overflow: 'hidden',
    padding: 4,
  },
  image: { width: '100%', height: '100%' },
  cover: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' },
  label: { flex: 0, textAlign: 'center' },
  list: { gap: DESIGN_TOKENS.spacing.xs },
})

export default memo(AdventMemoryTask)
