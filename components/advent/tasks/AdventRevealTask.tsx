import { memo, useCallback, useMemo, useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import ImageCardMedia from '@/components/ui/ImageCardMedia'
import { ADVENT_REVEAL_FROST } from '@/constants/adventVisuals'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { formatInteger } from '@/i18n/format'
import { translate as i18nT } from '@/i18n'
import type { AdventRevealGame } from '@/types/advent'
import { ADVENT_REVEAL_ORDER, ADVENT_REVEAL_TILES, adventRevealPenalty, adventRevealStars } from '@/utils/advent/adventGames'
import AdventCelebration from '../AdventCelebration'
import { useAdventPaper } from '../useAdventPaper'
import { createAdventGameStyles } from './adventGameStyles'

type Props = {
  game: AdventRevealGame
  xp?: number
  /** Гость (#3519): без «дверца засчитана». */
  guest?: boolean
  onComplete: () => void
}

const GRID = 3
const TILE_SHARE = 100 / GRID
const STARS = [1, 2, 3] as const

/**
 * «Фото по кусочкам» (#3551): снимок под инеем 3×3, центр открыт сразу.
 * Нажатие на плитку растапливает её; неверный вариант растапливает ещё одну.
 * Чем меньше открыто к разгадке, тем больше снежинок (1–3).
 */
function AdventRevealTask({ game, xp, guest = false, onComplete }: Props) {
  const paper = useAdventPaper()
  const styles = useMemo(() => createAdventGameStyles(paper), [paper])
  const [opened, setOpened] = useState<ReadonlySet<number>>(() => new Set([ADVENT_REVEAL_ORDER[0]]))
  const [wrong, setWrong] = useState<ReadonlySet<number>>(() => new Set())
  const [solvedWith, setSolvedWith] = useState<number | null>(null)
  const [imageFailed, setImageFailed] = useState(false)
  const completed = useRef(false)
  const solved = solvedWith !== null

  const melt = useCallback((tile: number) => {
    setOpened((previous) => {
      if (previous.has(tile)) return previous
      const next = new Set(previous)
      next.add(tile)
      return next
    })
  }, [])

  const guess = useCallback(
    (index: number) => {
      if (solved || wrong.has(index)) return
      if (index === game.answer) {
        setSolvedWith(opened.size)
        if (!completed.current) {
          completed.current = true
          onComplete()
        }
        return
      }
      setWrong((previous) => new Set(previous).add(index))
      setOpened((previous) => adventRevealPenalty(previous))
    },
    [game.answer, onComplete, opened.size, solved, wrong],
  )

  const stars = solvedWith === null ? 0 : adventRevealStars(solvedWith)

  return (
    <View style={styles.wrap} testID="advent-reveal">
      <Text style={styles.lead}>{i18nT('adventStatic:game.reveal.lead')}</Text>
      {imageFailed ? null : (
        <View style={local.frame} testID="advent-reveal-frame">
          <ImageCardMedia
            src={game.image}
            alt={game.alt}
            fit="cover"
            borderRadius={DESIGN_TOKENS.radii.md}
            style={local.image}
            onTerminalError={() => setImageFailed(true)}
            testID="advent-reveal-image"
          />
          {solved
            ? null
            : Array.from({ length: ADVENT_REVEAL_TILES }, (_, tile) => {
                if (opened.has(tile)) return null
                const row = Math.floor(tile / GRID)
                const column = tile % GRID
                return (
                  <Pressable
                    key={tile}
                    onPress={() => melt(tile)}
                    accessibilityRole="button"
                    accessibilityLabel={i18nT('adventStatic:game.reveal.tileA11y', { value1: formatInteger(tile + 1) })}
                    style={[
                      local.tile,
                      {
                        left: `${column * TILE_SHARE}%`,
                        top: `${row * TILE_SHARE}%`,
                        width: `${TILE_SHARE}%`,
                        height: `${TILE_SHARE}%`,
                      },
                    ]}
                    testID={`advent-reveal-tile-${tile}`}
                  >
                    <Feather name="droplet" size={16} color={ADVENT_REVEAL_FROST.icon} />
                  </Pressable>
                )
              })}
        </View>
      )}
      {solved || imageFailed ? null : (
        <Text style={styles.meta} accessibilityLiveRegion="polite" testID="advent-reveal-counter">
          {i18nT('adventStatic:game.reveal.counter', { value1: formatInteger(opened.size), value2: formatInteger(ADVENT_REVEAL_TILES) })}
        </Text>
      )}
      <View style={styles.grid}>
        {game.options.map((option, index) => {
          const isWrong = wrong.has(index)
          const isAnswer = solved && index === game.answer
          return (
            <Pressable
              key={index}
              disabled={solved || isWrong}
              onPress={() => guess(index)}
              accessibilityRole="button"
              accessibilityState={{ disabled: solved || isWrong }}
              accessibilityLabel={option}
              style={[styles.card, isWrong && local.wrong, isAnswer && styles.cardDone]}
              testID={`advent-reveal-option-${index}`}
            >
              <Feather name={isAnswer ? 'check-circle' : isWrong ? 'x-circle' : 'map-pin'} size={18} color={isAnswer ? paper.success : paper.inkMuted} />
              <Text style={styles.cardText}>{option}</Text>
            </Pressable>
          )
        })}
      </View>
      {wrong.size > 0 && !solved ? (
        <View style={styles.soft} accessibilityLiveRegion="polite" testID="advent-reveal-miss">
          <Text style={styles.softText}>{i18nT('adventStatic:game.reveal.miss')}</Text>
        </View>
      ) : null}
      {solved ? (
        <>
          <View style={local.stars} accessibilityRole="text" accessibilityLabel={i18nT('adventStatic:game.reveal.stars', { value1: formatInteger(stars), value2: formatInteger(STARS.length) })} testID="advent-reveal-stars">
            {STARS.map((value) => (
              <Feather key={value} name="star" size={22} color={value <= stars ? paper.gold : paper.edge} />
            ))}
            <Text style={styles.meta}>{i18nT('adventStatic:game.reveal.stars', { value1: formatInteger(stars), value2: formatInteger(STARS.length) })}</Text>
          </View>
          {game.fact ? (
            <View style={styles.soft} testID="advent-reveal-fact">
              <Text style={styles.softTitle}>{i18nT('adventStatic:game.match.factTitle')}</Text>
              <Text style={styles.softText}>{game.fact}</Text>
            </View>
          ) : null}
          <AdventCelebration testID="advent-reveal-celebration" text={guest ? i18nT('adventStatic:game.reveal.doneGuest') : i18nT('adventStatic:game.reveal.done')} xp={xp} />
        </>
      ) : null}
    </View>
  )
}

const local = StyleSheet.create({
  frame: { width: '100%', aspectRatio: 3 / 2, borderRadius: DESIGN_TOKENS.radii.md, overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  tile: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ADVENT_REVEAL_FROST.tile,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: ADVENT_REVEAL_FROST.edge,
  },
  wrong: { opacity: 0.55 },
  stars: { flexDirection: 'row', alignItems: 'center', gap: DESIGN_TOKENS.spacing.xs },
})

export default memo(AdventRevealTask)
