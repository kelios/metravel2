import { memo, useCallback, useRef } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { formatInteger } from '@/i18n/format'
import type { TrueFalseGame } from '../types'
import { GameResult, HostPrompt, ShowAnswerButton, useGameKit, useGameTurn, useKitField } from '../GameProvider'

type Props = {
  game: TrueFalseGame
  onComplete: () => void
}

/**
 * «Правда или выдумка» (#3552): карточки по одной, после ответа — вердикт и
 * пояснение. Засчитывается, когда отвечены все карточки, при любом счёте.
 */
function TrueFalse({ game, onComplete }: Props) {
  const { styles, t, prefix, paper } = useGameKit()
  const [index, setIndex] = useKitField('index', 0)
  const [answer, setAnswer] = useKitField<boolean | null>('answer', null)
  const { host, locked, answer: accept, advance } = useGameTurn(index, answer !== null)
  const [,setAnswers]=useKitField<(boolean|null)[]>('answers',[])
  const [score, setScore] = useKitField('score', 0)
  const [finished, setFinished] = useKitField('finished', false)
  const completed = useRef(false)
  const item = game.items[index]

  const reply = useCallback(
    (value: boolean) => {
      if (!item || answer !== null || !accept(value === item.isTrue)) return
      setAnswer(value)
      if(!host)setAnswers(previous=>Array.from({length:index+1},(_,i)=>i===index?value:previous[i]??null))
      if (value === item.isTrue) setScore((previous) => previous + 1)
    },
    [accept, answer, item, host,index,setAnswer,setAnswers,setScore],
  )

  const next = useCallback(() => {
    if (locked || answer === null) return
    if (index + 1 < game.items.length) {
      if (!advance()) return
      setIndex(index + 1)
      setAnswer(null)
      return
    }
    setFinished(true)
    if (!completed.current) {
      completed.current = true
      onComplete()
    }
  }, [advance, answer, game.items.length, index, locked, onComplete,setAnswer,setFinished,setIndex])

  if (finished) {
    return (
      <View style={styles.wrap} testID={`${prefix}-truefalse-result`}>
        {!host && <Text style={[styles.softText, local.score]} accessibilityRole="header">
          {t('game.truefalse.score', { value1: formatInteger(score), value2: formatInteger(game.items.length) })}
        </Text>}
        <GameResult kind="truefalse" />
      </View>
    )
  }
  if (!item) return null
  const right = answer !== null && answer === item.isTrue

  return (
    <View style={styles.wrap} testID={`${prefix}-truefalse`}>
      {index === 0 && answer === null ? <Text style={styles.lead}>{t('game.truefalse.lead')}</Text> : null}
      <Text style={styles.meta}>
        {t('game.truefalse.counter', { value1: formatInteger(index + 1), value2: formatInteger(game.items.length) })}
      </Text>
      <View style={[styles.soft, local.card]} accessibilityLiveRegion="polite" testID={`${prefix}-truefalse-card-${index}`}>
        {host ? <HostPrompt>{item.statement}</HostPrompt> : <Text style={[styles.softText, local.statement]}>{item.statement}</Text>}
      </View>
      {answer === null && host && <ShowAnswerButton onPress={() => reply(item.isTrue)} />}
      {answer === null && !host && (
        <ButtonGroup>
          <Button
            disabled={locked}
            label={t('game.truefalse.true')}
            variant="outline"
            onPress={() => reply(true)}
            testID={`${prefix}-truefalse-true`}
          />
          <Button
            disabled={locked}
            label={t('game.truefalse.false')}
            variant="outline"
            onPress={() => reply(false)}
            testID={`${prefix}-truefalse-false`}
          />
        </ButtonGroup>
      )}
      {answer !== null && (
        <>
          <View style={styles.soft} accessibilityLiveRegion="polite" testID={`${prefix}-truefalse-verdict`}>
            <View style={local.verdictRow}>
              <Feather name={right ? 'check-circle' : 'info'} size={16} color={right ? paper.success : paper.gold} />
              <Text style={styles.softTitle}>
                {host ? t(item.isTrue ? 'game.truefalse.true' : 'game.truefalse.false') : right
                  ? t('game.truefalse.right')
                  : item.isTrue
                    ? t('game.truefalse.wasTrue')
                    : t('game.truefalse.wasFalse')}
              </Text>
            </View>
            <Text style={styles.softText}>{item.explain}</Text>
          </View>
          <Button
            disabled={locked}
            labelNumberOfLines={2}
            style={styles.button}
            label={index + 1 < game.items.length ? t('game.truefalse.next') : t('game.truefalse.finish')}
            onPress={next}
            testID={`${prefix}-truefalse-next`}
          />
        </>
      )}
    </View>
  )
}

const local = StyleSheet.create({
  card: { paddingVertical: DESIGN_TOKENS.spacing.sm },
  statement: { fontSize: 15, lineHeight: 22, fontWeight: '600' },
  verdictRow: { flexDirection: 'row', alignItems: 'center', gap: DESIGN_TOKENS.spacing.xs },
  score: { fontSize: 18, fontWeight: '700' },
})

export default memo(TrueFalse)
