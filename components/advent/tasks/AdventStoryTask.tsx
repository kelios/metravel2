import { memo, useCallback, useMemo, useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { translate as i18nT } from '@/i18n'
import type { AdventStoryGame } from '@/types/advent'
import { adventStoryIsEnding, adventStoryScene } from '@/utils/advent/adventGames'
import AdventCelebration from '../AdventCelebration'
import AdventTitleMedal from './AdventTitleMedal'
import { useAdventPaper } from '../useAdventPaper'
import { createAdventGameStyles } from './adventGameStyles'

type Props = {
  game: AdventStoryGame
  xp?: number
  guest?: boolean
  onComplete: () => void
  endingKey?: string
  alreadyCompleted?: boolean
}

function readStoryEnding(game: AdventStoryGame, endingKey?: string) {
  if (!endingKey) return null
  try {
    const id = localStorage.getItem(endingKey)
    const scene = id ? adventStoryScene(game, id) : null
    return scene && adventStoryIsEnding(scene) ? scene.id : null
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
function AdventStoryTask({ game, xp, guest = false, onComplete, endingKey, alreadyCompleted = false }: Props) {
  const paper = useAdventPaper()
  const styles = useMemo(() => createAdventGameStyles(paper), [paper])
  const [sceneId, setSceneId] = useState(() => (alreadyCompleted ? readStoryEnding(game, endingKey) : null) ?? game.start)
  const [showCelebration, setShowCelebration] = useState(false)
  const completed = useRef(false)
  const scene = adventStoryScene(game, sceneId) ?? adventStoryScene(game, game.start)

  const choose = useCallback(
    (to: string) => {
      const next = adventStoryScene(game, to)
      if (!next) return
      setSceneId(to)
      if (!adventStoryIsEnding(next)) return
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
  const ending = adventStoryIsEnding(scene)

  return (
    <View style={styles.wrap} testID="advent-story">
      {scene.id === game.start ? <Text style={styles.lead}>{i18nT('adventStatic:game.story.lead')}</Text> : null}
      <View style={[styles.soft, local.page]} accessibilityLiveRegion="polite" testID={`advent-story-scene-${scene.id}`}>
        <Text style={[styles.softText, local.text]}>{scene.text}</Text>
      </View>
      {ending ? (
        <>
          <AdventTitleMedal title={scene.ending ?? ''} caption={i18nT('adventStatic:game.story.ending')} />
          {(!endingKey || showCelebration) ? (
            <AdventCelebration
              testID="advent-story-celebration"
              text={guest ? i18nT('adventStatic:game.story.doneGuest') : i18nT('adventStatic:game.story.done')}
              xp={xp}
            />
          ) : null}
          <Button
            labelNumberOfLines={2}
            style={styles.button}
            label={i18nT('adventStatic:game.story.again')}
            variant="ghost"
            size="sm"
            onPress={restart}
            testID="advent-story-again"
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
              testID={`advent-story-choice-${index}`}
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

export default memo(AdventStoryTask)
