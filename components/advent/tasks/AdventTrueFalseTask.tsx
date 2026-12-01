import { memo, useCallback, useMemo, useRef, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { formatInteger } from '@/i18n/format'
import { translate as i18nT } from '@/i18n'
import type { AdventTrueFalseGame } from '@/types/advent'
import AdventCelebration from '../AdventCelebration'
import { useAdventPaper } from '../useAdventPaper'
import { createAdventGameStyles } from './adventGameStyles'

type Props = {
  game: AdventTrueFalseGame
  xp?: number
  guest?: boolean
  onComplete: () => void
}

/**
 * «Правда или выдумка» (#3552): карточки по одной, после ответа — вердикт и
 * пояснение. Засчитывается, когда отвечены все карточки, при любом счёте.
 */
function AdventTrueFalseTask({ game, xp, guest = false, onComplete }: Props) {
  const paper = useAdventPaper()
  const styles = useMemo(() => createAdventGameStyles(paper), [paper])
  const [index, setIndex] = useState(0)
  const [answer, setAnswer] = useState<boolean | null>(null)
  const [score, setScore] = useState(0)
  const [finished, setFinished] = useState(false)
  const completed = useRef(false)
  const item = game.items[index]

  const reply = useCallback(
    (value: boolean) => {
      if (!item || answer !== null) return
      setAnswer(value)
      if (value === item.isTrue) setScore((previous) => previous + 1)
    },
    [answer, item],
  )

  const next = useCallback(() => {
    if (index + 1 < game.items.length) {
      setIndex(index + 1)
      setAnswer(null)
      return
    }
    setFinished(true)
    if (!completed.current) {
      completed.current = true
      onComplete()
    }
  }, [game.items.length, index, onComplete])

  if (finished) {
    return (
      <View style={styles.wrap} testID="advent-truefalse-result">
        <Text style={[styles.softText, local.score]} accessibilityRole="header">
          {i18nT('adventStatic:game.truefalse.score', { value1: formatInteger(score), value2: formatInteger(game.items.length) })}
        </Text>
        <AdventCelebration
          testID="advent-truefalse-celebration"
          text={guest ? i18nT('adventStatic:game.truefalse.doneGuest') : i18nT('adventStatic:game.truefalse.done')}
          xp={xp}
        />
      </View>
    )
  }
  if (!item) return null
  const right = answer !== null && answer === item.isTrue

  return (
    <View style={styles.wrap} testID="advent-truefalse">
      {index === 0 && answer === null ? <Text style={styles.lead}>{i18nT('adventStatic:game.truefalse.lead')}</Text> : null}
      <Text style={styles.meta}>
        {i18nT('adventStatic:game.truefalse.counter', { value1: formatInteger(index + 1), value2: formatInteger(game.items.length) })}
      </Text>
      <View style={[styles.soft, local.card]} accessibilityLiveRegion="polite" testID={`advent-truefalse-card-${index}`}>
        <Text style={[styles.softText, local.statement]}>{item.statement}</Text>
      </View>
      {answer === null ? (
        <View style={styles.columns}>
          <Button
            style={local.choice}
            labelNumberOfLines={2}
            label={i18nT('adventStatic:game.truefalse.true')}
            variant="outline"
            onPress={() => reply(true)}
            testID="advent-truefalse-true"
          />
          <Button
            style={local.choice}
            labelNumberOfLines={2}
            label={i18nT('adventStatic:game.truefalse.false')}
            variant="outline"
            onPress={() => reply(false)}
            testID="advent-truefalse-false"
          />
        </View>
      ) : (
        <>
          <View style={styles.soft} accessibilityLiveRegion="polite" testID="advent-truefalse-verdict">
            <View style={local.verdictRow}>
              <Feather name={right ? 'check-circle' : 'info'} size={16} color={right ? paper.success : paper.gold} />
              <Text style={styles.softTitle}>
                {right
                  ? i18nT('adventStatic:game.truefalse.right')
                  : item.isTrue
                    ? i18nT('adventStatic:game.truefalse.wasTrue')
                    : i18nT('adventStatic:game.truefalse.wasFalse')}
              </Text>
            </View>
            <Text style={styles.softText}>{item.explain}</Text>
          </View>
          <Button
            labelNumberOfLines={2}
            style={styles.button}
            label={index + 1 < game.items.length ? i18nT('adventStatic:game.truefalse.next') : i18nT('adventStatic:game.truefalse.finish')}
            onPress={next}
            testID="advent-truefalse-next"
          />
        </>
      )}
    </View>
  )
}

const local = StyleSheet.create({
  card: { paddingVertical: DESIGN_TOKENS.spacing.sm },
  statement: { fontSize: 15, lineHeight: 22, fontWeight: '600' },
  choice: { flex: 1, minWidth: 0 },
  verdictRow: { flexDirection: 'row', alignItems: 'center', gap: DESIGN_TOKENS.spacing.xs },
  score: { fontSize: 18, fontWeight: '700' },
})

export default memo(AdventTrueFalseTask)
