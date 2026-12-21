import { memo, useCallback, useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import type { StoryGame } from '../types'
import { gameStoryIsEnding, gameStoryScene } from '../rules'
import { GameResult, useGameKit } from '../GameProvider'

type Props = {
  game: StoryGame
  onComplete: () => void
  endingKey?: string
  alreadyCompleted?: boolean
}

function readStoryEnding(game: StoryGame, endingKey?: string) {
  if (!endingKey) return null
  try {
    const id = localStorage.getItem(endingKey)
    const scene = id ? gameStoryScene(game, id) : null
    return scene && gameStoryIsEnding(scene) ? scene.id : null
  } catch {
    return null
  }
}

function saveStoryEnding(key: string | undefined, id: string) {
  if (!key) return
  try {
    localStorage.setItem(key, id)
  } catch {
    // The just-read ending is still available in this sheet.
  }
}

/**
 * «История с выбором» (#3552): сцена за сценой, на развилке читатель решает,
 * что делать герою. Концовка засчитывает дверцу; другую концовку можно открыть
 * заново без второго зачёта.
 */
function Story({ game, onComplete, endingKey, alreadyCompleted = false }: Props) {
  const { styles, t, prefix, paper, Medal } = useGameKit()
  const [sceneId, setSceneId] = useState(() => (alreadyCompleted ? readStoryEnding(game, endingKey) : null) ?? game.start)
  const [showCelebration, setShowCelebration] = useState(false)
  const completed = useRef(false)
  const scene = gameStoryScene(game, sceneId) ?? gameStoryScene(game, game.start)

  const choose = useCallback(
    (to: string) => {
      const next = gameStoryScene(game, to)
      if (!next) return
      setSceneId(to)
      if (!gameStoryIsEnding(next)) return
      saveStoryEnding(endingKey, to)
      if (completed.current || alreadyCompleted) return
      completed.current = true
      setShowCelebration(true)
      onComplete()
    },
    [alreadyCompleted, endingKey, game, onComplete],
  )

  const restart = useCallback(() => {
    setShowCelebration(false)
    setSceneId(game.start)
  }, [game.start])

  if (!scene) return null
  const ending = gameStoryIsEnding(scene)

  return (
    <View style={styles.wrap} testID={`${prefix}-story`}>
      {scene.id === game.start ? <Text style={styles.lead}>{t('game.story.lead')}</Text> : null}
      <View style={[styles.soft, local.page]} accessibilityLiveRegion="polite" testID={`${prefix}-story-scene-${scene.id}`}>
        <Text style={[styles.softText, local.text]}>{scene.text}</Text>
      </View>
      {ending ? (
        <>
          <Medal title={scene.ending ?? ''} caption={t('game.story.ending')} />
          {(!endingKey || showCelebration) ? (
            <GameResult kind="story" />
          ) : null}
          <Button
            labelNumberOfLines={2}
            style={styles.button}
            label={t('game.story.again')}
            variant="ghost"
            size="sm"
            onPress={restart}
            testID={`${prefix}-story-again`}
          />
        </>
      ) : (
        <View style={local.choices}>
          {scene.choices?.map((choice, index) => (
            <Pressable
              key={`${scene.id}-${index}`}
              onPress={() => choose(choice.to)}
              accessibilityRole="button"
              accessibilityLabel={choice.label}
              style={[styles.card, local.choice]}
              testID={`${prefix}-story-choice-${index}`}
            >
              <Text style={styles.cardText}>{choice.label}</Text>
              <Feather name="chevron-right" size={18} color={paper.gold} />
            </Pressable>
          ))}
        </View>
      )}
    </View>
  )
}

const local = StyleSheet.create({
  page: { paddingVertical: DESIGN_TOKENS.spacing.sm },
  text: { fontSize: 15, lineHeight: 22 },
  choices: { gap: DESIGN_TOKENS.spacing.xs },
  choice: { flexBasis: 'auto' },
})

export default memo(Story)
