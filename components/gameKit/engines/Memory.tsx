import { memo, useCallback, useEffect, useMemo, useRef } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import ImageCardMedia from '@/components/ui/ImageCardMedia'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { formatInteger } from '@/i18n/format'
import type { MemoryGame } from '../types'
import { gameMemoryLayout, gameMemoryPairOf } from '../rules'
import { GameResult, useGameKit, useGameTurn, useKitField, useKitNumberSet } from '../GameProvider'

type Props = {
  game: MemoryGame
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
function Memory({ game, onComplete, onOpenLink }: Props) {
  const { styles, t, prefix, paper, cover, turn, memoryCardLabel, memoryVisualPairs, memoryLayout } = useGameKit()
  const layout = useMemo(() => memoryLayout ?? gameMemoryLayout(game.pairs), [game.pairs,memoryLayout])
  const [found, setFound] = useKitNumberSet('found', [])
  const [open, setOpen] = useKitField<number[]>('open', [])
  const openRef=useRef(open)
  openRef.current=open
  const [moves, setMoves] = useKitField('moves', 0)
  const { locked, answer } = useGameTurn(moves)
  const acceptedAttempt=useRef(-1)
  const completed = useRef(false)
  const done = found.size === game.pairs.length

  const onNext = turn?.onNext
  useEffect(() => {
    if (open.length !== 2) return undefined
    const timer = setTimeout(() => {
      setOpen([])
      onNext?.()
    }, MISMATCH_MS)
    return () => clearTimeout(timer)
  }, [open, onNext,setOpen])

  const flip = useCallback(
    (card: number) => {
      const currentOpen=openRef.current
      if (acceptedAttempt.current===moves || locked || done || currentOpen.length >= 2 || currentOpen.includes(card) || found.has(gameMemoryPairOf(card))) return
      if (currentOpen.length === 0) {
        turn?.onMemoryOpen?.()
        openRef.current=[card]
        setOpen([card])
        return
      }
      const first = currentOpen[0] as number
      const matched = gameMemoryPairOf(first) === gameMemoryPairOf(card)
      if (!answer(matched)) return
      acceptedAttempt.current=moves // block a rapid third tap until the next attempt's render/lock state
      setMoves((previous) => previous + 1)
      if (matched) {
        const next = new Set(found).add(gameMemoryPairOf(card))
        setFound(next)
        openRef.current=[]
        setOpen([])
        if (next.size === game.pairs.length && !completed.current) {
          completed.current = true
          onComplete()
        }
        return
      }
      openRef.current=[first,card]
      setOpen([first, card])
    },
    [answer, done, found, game.pairs.length, locked, moves,onComplete,turn,setFound,setMoves,setOpen],
  )

  return (
    <View style={styles.wrap} testID={`${prefix}-memory`}>
      {done || memoryVisualPairs ? null : <Text style={styles.lead}>{t('game.memory.lead')}</Text>}
      <Text style={styles.meta} accessibilityLiveRegion="polite">
        {t('game.memory.counter', { value1: formatInteger(found.size), value2: formatInteger(game.pairs.length), value3: formatInteger(moves) })}
      </Text>
      {done ? (
        <>
          {!memoryVisualPairs && <View style={local.list}>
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
                  testID={`${prefix}-memory-link-${index}`}
                />
              ) : (
                <Text key={index} style={styles.softText}>{pair.label}</Text>
              ),
            )}
          </View>}
          <GameResult kind="memory" />
        </>
      ) : (
        <View style={local.board}>
          {layout.map((card, position) => {
            const pair = game.pairs[gameMemoryPairOf(card)]
            if (!pair) return null
            const isPhoto = memoryVisualPairs === true || card % 2 === 0
            const matched = found.has(gameMemoryPairOf(card))
            const faceUp = open.includes(card) || matched
            return (
              <Pressable
                key={card}
                onPress={() => flip(card)}
                disabled={faceUp || locked}
                accessibilityRole="button"
                accessibilityState={{ disabled: faceUp || locked }}
                accessibilityLabel={
                  memoryCardLabel ? memoryCardLabel({position:position+1,matched,faceUp,isPhoto,pair}) : faceUp
                    ? isPhoto
                      ? t('game.memory.photoA11y', { value1: pair.label })
                      : pair.label
                    : t('game.memory.closedA11y')
                }
                style={[local.cell, memoryVisualPairs && local.childCell, { borderColor: faceUp ? paper.gold : cover.edge, backgroundColor: faceUp ? paper.paper : cover.tile }]}
                testID={`${prefix}-memory-card-${card}`}
              >
                {/* Фото грузится сразу под рубашкой: на медленной сети неверная пара
                    иначе закрылась бы раньше, чем кадр успел появиться. */}
                {isPhoto ? (
                  <ImageCardMedia src={pair.image} alt="" fit="cover" borderRadius={DESIGN_TOKENS.radii.sm} style={local.image} />
                ) : faceUp ? (
                  <Text style={[styles.cardText, local.label]} numberOfLines={4}>{pair.label}</Text>
                ) : null}
                {faceUp ? null : (
                  <View style={[local.cover, { backgroundColor: cover.tile }]} testID={`${prefix}-memory-cover-${card}`}>
                    <Feather name="star" size={18} color={cover.icon} />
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
  childCell: { aspectRatio: 1, minHeight: 108 },
  image: { width: '100%', height: '100%' },
  cover: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' },
  label: { flex: 0, textAlign: 'center' },
  list: { gap: DESIGN_TOKENS.spacing.xs },
})

export default memo(Memory)
