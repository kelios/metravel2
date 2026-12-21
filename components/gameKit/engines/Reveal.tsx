import { memo, useCallback, useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import ImageCardMedia from '@/components/ui/ImageCardMedia'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { translate } from '@/i18n'
import { formatInteger } from '@/i18n/format'
import type { RevealGame } from '../types'
import { REVEAL_ORDER, REVEAL_TILES, gameRevealPenalty, gameRevealStars } from '../rules'
import { GameResult, HostPrompt, ShowAnswerButton, useGameKit, useGameTurn } from '../GameProvider'

type Props = {
  game: RevealGame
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
function Reveal({ game, onComplete }: Props) {
  const { styles, t, prefix, paper, cover } = useGameKit()
  const [opened, setOpened] = useState<ReadonlySet<number>>(() => new Set([REVEAL_ORDER[0]]))
  const [wrong, setWrong] = useState<ReadonlySet<number>>(() => new Set())
  const { locked, host, answer } = useGameTurn(wrong.size)
  const [solvedWith, setSolvedWith] = useState<number | null>(null)
  const [choicesShown, setChoicesShown] = useState(false)
  const [imageFailed, setImageFailed] = useState(false)
  const completed = useRef(false)
  const solved = solvedWith !== null

  const melt = useCallback((tile: number) => {
    if (locked) return
    setOpened((previous) => {
      if (previous.has(tile)) return previous
      const next = new Set(previous)
      next.add(tile)
      return next
    })
  }, [locked])

  const guess = useCallback(
    (index: number) => {
      if (solved || wrong.has(index) || !answer(index === game.answer)) return
      if (index === game.answer) {
        setSolvedWith(opened.size)
        if (!completed.current) {
          completed.current = true
          onComplete()
        }
        return
      }
      setWrong((previous) => new Set(previous).add(index))
      setOpened((previous) => gameRevealPenalty(previous))
    },
    [answer, game.answer, onComplete, opened.size, solved, wrong],
  )

  const stars = solvedWith === null ? 0 : gameRevealStars(solvedWith)

  return (
    <View style={styles.wrap} testID={`${prefix}-reveal`}>
      {host ? <HostPrompt>{translate('gamesStatic:miniRevealPrompt')}</HostPrompt>
        : <Text style={styles.lead}>{t('game.reveal.lead')}</Text>}
      {imageFailed ? null : (
        <View style={local.frame} testID={`${prefix}-reveal-frame`}>
          <ImageCardMedia
            src={game.image}
            alt={game.alt}
            fit="cover"
            borderRadius={DESIGN_TOKENS.radii.md}
            style={local.image}
            onTerminalError={() => setImageFailed(true)}
            testID={`${prefix}-reveal-image`}
          />
          {solved
            ? null
            : Array.from({ length: REVEAL_TILES }, (_, tile) => {
                if (opened.has(tile)) return null
                const row = Math.floor(tile / GRID)
                const column = tile % GRID
                return (
                  <Pressable
                    key={tile}
                    disabled={locked}
                    accessibilityState={{ disabled: locked }}
                    onPress={() => melt(tile)}
                    accessibilityRole="button"
                    accessibilityLabel={t('game.reveal.tileA11y', { value1: formatInteger(tile + 1) })}
                    style={[
                      local.tile,
                      {
                        backgroundColor: cover.tile,
                        borderColor: cover.edge,
                        left: `${column * TILE_SHARE}%`,
                        top: `${row * TILE_SHARE}%`,
                        width: `${TILE_SHARE}%`,
                        height: `${TILE_SHARE}%`,
                      },
                    ]}
                    testID={`${prefix}-reveal-tile-${tile}`}
                  >
                    <Feather name="droplet" size={16} color={cover.icon} />
                  </Pressable>
                )
              })}
        </View>
      )}
      {solved || imageFailed ? null : (
        <Text style={styles.meta} accessibilityLiveRegion="polite" testID={`${prefix}-reveal-counter`}>
          {t('game.reveal.counter', { value1: formatInteger(opened.size), value2: formatInteger(REVEAL_TILES) })}
        </Text>
      )}
      {host ? (
        solved
          ? <Text style={styles.softTitle} accessibilityLiveRegion="polite" testID={`${prefix}-reveal-answer`}>{game.options[game.answer]}</Text>
          : (
            <>
              {choicesShown ? (
                <View style={styles.grid} accessibilityLiveRegion="polite">
                  {game.options.map((option, index) => <Text key={index} style={styles.cardText}>{option}</Text>)}
                </View>
              ) : (
                <Button label={translate('gamesStatic:showChoices')} style={styles.button} variant="soft"
                  onPress={() => setChoicesShown(true)} testID={`${prefix}-show-choices`} />
              )}
              <ShowAnswerButton onPress={() => guess(game.answer)} />
            </>
          )
      ) : (
        <View style={styles.grid}>
          {game.options.map((option, index) => {
            const isWrong = wrong.has(index)
            const isAnswer = solved && index === game.answer
            return (
              <Pressable
                key={index}
                disabled={locked || solved || isWrong}
                onPress={() => guess(index)}
                accessibilityRole="button"
                accessibilityState={{ disabled: locked || solved || isWrong }}
                accessibilityLabel={option}
                style={[styles.card, isWrong && local.wrong, isAnswer && styles.cardDone]}
                testID={`${prefix}-reveal-option-${index}`}
              >
                <Feather name={isAnswer ? 'check-circle' : isWrong ? 'x-circle' : 'map-pin'} size={18} color={isAnswer ? paper.success : paper.inkMuted} />
                <Text style={styles.cardText}>{option}</Text>
              </Pressable>
            )
          })}
        </View>
      )}
      {wrong.size > 0 && !solved ? (
        <View style={styles.soft} accessibilityLiveRegion="polite" testID={`${prefix}-reveal-miss`}>
          <Text style={styles.softText}>{t('game.reveal.miss')}</Text>
        </View>
      ) : null}
      {solved ? (
        <>
          {!host && <View style={local.stars} accessibilityRole="text" accessibilityLabel={t('game.reveal.stars', { value1: formatInteger(stars), value2: formatInteger(STARS.length) })} testID={`${prefix}-reveal-stars`}>
            {STARS.map((value) => (
              <Feather key={value} name="star" size={22} color={value <= stars ? paper.gold : paper.edge} />
            ))}
            <Text style={styles.meta}>{t('game.reveal.stars', { value1: formatInteger(stars), value2: formatInteger(STARS.length) })}</Text>
          </View>}
          {game.fact ? (
            <View style={styles.soft} testID={`${prefix}-reveal-fact`}>
              <Text style={styles.softTitle}>{t('game.match.factTitle')}</Text>
              <Text style={styles.softText}>{game.fact}</Text>
            </View>
          ) : null}
          <GameResult kind="reveal" />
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
    borderWidth: StyleSheet.hairlineWidth,
  },
  wrong: { opacity: 0.55 },
  stars: { flexDirection: 'row', alignItems: 'center', gap: DESIGN_TOKENS.spacing.xs },
})

export default memo(Reveal)
