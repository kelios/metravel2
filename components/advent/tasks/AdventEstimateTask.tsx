import { memo, useCallback, useMemo, useRef, useState } from 'react'
import { type GestureResponderEvent, type LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import { formatInteger } from '@/i18n/format'
import { translate as i18nT } from '@/i18n'
import type { AdventEstimateGame } from '@/types/advent'
import { adventEstimateClamp, adventEstimateStars } from '@/utils/advent/adventGames'
import AdventCelebration from '../AdventCelebration'
import { useAdventPaper } from '../useAdventPaper'
import { createAdventGameStyles } from './adventGameStyles'

type Props = {
  game: AdventEstimateGame
  xp?: number
  guest?: boolean
  onComplete: () => void
}

const STARS = [1, 2, 3] as const
const TRACK_HEIGHT = 44

/**
 * X нажатия от левого края шкалы. На native — `locationX` (дети шкалы не ловят касания,
 * иначе он считался бы от бегунка). В RN-web `onPress` несёт DOM `MouseEvent` без
 * `locationX`: считаем от рамки шкалы. Клавиатурное нажатие без координат — `NaN`.
 */
const trackPressX = (event: GestureResponderEvent): number => {
  // Web-клавиатура (Enter на шкале): PressResponder отдаёт сырой KeyboardEvent без
  // `nativeEvent` — координат нет, нажатие ничего не сдвигает (#3554, находка гейта #3553).
  const native = ((event as { nativeEvent?: unknown }).nativeEvent ?? event) as { locationX?: number; offsetX?: number; clientX?: number }
  if (typeof native.locationX === 'number') return native.locationX
  // Web: PressResponder зовёт onPress после всплытия, когда React уже обнулил
  // `currentTarget` (прод 01.12: клик не двигал шкалу). `offsetX` DOM-события считается
  // от цели клика — это сама шкала, у её декора `pointerEvents: none`.
  if (typeof native.offsetX === 'number') return native.offsetX
  const target = event.currentTarget as unknown as { getBoundingClientRect?: () => { left: number } } | null
  if (typeof native.clientX === 'number' && typeof target?.getBoundingClientRect === 'function') {
    return native.clientX - target.getBoundingClientRect().left
  }
  return Number.NaN
}

/**
 * «Угадай число» (#3553): ответ ставится нажатием на шкалу и уточняется кнопками
 * «−»/«+» (для скринридера шкала — регулируемый элемент). После ответа — верное
 * число и снежинки по точности. Засчитывается, когда отвечены все вопросы.
 */
function AdventEstimateTask({ game, xp, guest = false, onComplete }: Props) {
  const paper = useAdventPaper()
  const styles = useMemo(() => createAdventGameStyles(paper), [paper])
  const [index, setIndex] = useState(0)
  const [stars, setStars] = useState<number[]>([])
  const [answered, setAnswered] = useState(false)
  const [width, setWidth] = useState(0)
  const completed = useRef(false)
  const question = game.questions[index]
  const middle = question ? adventEstimateClamp(question, (question.min + question.max) / 2) : 0
  const [value, setValue] = useState(middle)
  const finished = stars.length === game.questions.length

  const set = useCallback((next: number) => {
    if (!question || answered) return
    setValue(adventEstimateClamp(question, next))
  }, [answered, question])

  const onTrackPress = useCallback(
    (event: GestureResponderEvent) => {
      const x = trackPressX(event)
      if (!question || width <= 0 || !Number.isFinite(x)) return
      const share = Math.min(1, Math.max(0, x / width))
      set(question.min + share * (question.max - question.min))
    },
    [question, set, width],
  )

  const submit = useCallback(() => {
    if (!question || answered) return
    setAnswered(true)
    const next = [...stars, adventEstimateStars(question, value)]
    setStars(next)
    if (next.length === game.questions.length && !completed.current) {
      completed.current = true
      onComplete()
    }
  }, [answered, game.questions.length, onComplete, question, stars, value])

  const goNext = useCallback(() => {
    const nextQuestion = game.questions[index + 1]
    if (!nextQuestion) return
    setIndex(index + 1)
    setAnswered(false)
    setValue(adventEstimateClamp(nextQuestion, (nextQuestion.min + nextQuestion.max) / 2))
  }, [game.questions, index])

  if (!question) return null
  const total = stars.reduce((sum, value) => sum + value, 0)
  const share = (value - question.min) / (question.max - question.min)
  const answerShare = (question.answer - question.min) / (question.max - question.min)
  // Без разрядов: годы («1380 год») и высоты читаются одинаково на всех языках.
  const shown = `${value} ${question.unit}`
  const earned = answered ? stars[stars.length - 1] ?? 0 : 0

  return (
    <View style={styles.wrap} testID="advent-estimate">
      {index === 0 && !answered ? <Text style={styles.lead}>{i18nT('adventStatic:game.estimate.lead')}</Text> : null}
      <Text style={styles.meta}>
        {i18nT('adventStatic:game.estimate.counter', { value1: formatInteger(index + 1), value2: formatInteger(game.questions.length) })}
      </Text>
      <Text style={[styles.softText, local.question]}>{question.question}</Text>
      <Text style={[styles.softText, local.value]} accessibilityLiveRegion="polite" testID="advent-estimate-value">
        {shown}
      </Text>
      <Pressable
        onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
        onPress={onTrackPress}
        disabled={answered}
        accessibilityRole="adjustable"
        accessibilityLabel={question.question}
        accessibilityValue={{ min: question.min, max: question.max, now: value, text: shown }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(event) => set(value + (event.nativeEvent.actionName === 'increment' ? question.step : -question.step))}
        style={local.track}
        testID="advent-estimate-track"
      >
        <View style={[local.rail, { backgroundColor: paper.edge }]} />
        <View style={[local.fill, { width: `${share * 100}%`, backgroundColor: paper.gold }]} />
        <View style={[local.thumb, { left: `${share * 100}%`, backgroundColor: paper.gold, borderColor: paper.paper }]} />
        {answered ? <View style={[local.answer, { left: `${answerShare * 100}%`, backgroundColor: paper.success }]} testID="advent-estimate-answer-mark" /> : null}
      </Pressable>
      <View style={local.scaleRow}>
        <Text style={styles.meta}>{question.min}</Text>
        <Text style={styles.meta}>{question.max}</Text>
      </View>
      {answered ? (
        <>
          <View style={styles.soft} accessibilityLiveRegion="polite" testID="advent-estimate-verdict">
            <View style={local.starRow}>
              {STARS.map((star) => (
                <Feather key={star} name="star" size={18} color={star <= earned ? paper.gold : paper.edge} />
              ))}
            </View>
            <Text style={styles.softTitle}>
              {i18nT('adventStatic:game.estimate.answer', { value1: `${question.answer} ${question.unit}` })}
            </Text>
            {question.fact ? <Text style={styles.softText}>{question.fact}</Text> : null}
          </View>
          {finished ? (
            <AdventCelebration
              testID="advent-estimate-celebration"
              text={
                guest
                  ? i18nT('adventStatic:game.estimate.doneGuest', { value1: formatInteger(total), value2: formatInteger(game.questions.length * 3) })
                  : i18nT('adventStatic:game.estimate.done', { value1: formatInteger(total), value2: formatInteger(game.questions.length * 3) })
              }
              xp={xp}
            />
          ) : (
            <Button labelNumberOfLines={2} style={styles.button} label={i18nT('adventStatic:game.estimate.next')} onPress={goNext} testID="advent-estimate-next" />
          )}
        </>
      ) : (
        <View style={styles.columns}>
          <Button
            style={local.step}
            label="−"
            variant="outline"
            onPress={() => set(value - question.step)}
            accessibilityLabel={i18nT('adventStatic:game.estimate.less')}
            testID="advent-estimate-minus"
          />
          <Button labelNumberOfLines={2} style={local.submit} label={i18nT('adventStatic:game.estimate.submit')} onPress={submit} testID="advent-estimate-submit" />
          <Button
            style={local.step}
            label="+"
            variant="outline"
            onPress={() => set(value + question.step)}
            accessibilityLabel={i18nT('adventStatic:game.estimate.more')}
            testID="advent-estimate-plus"
          />
        </View>
      )}
    </View>
  )
}

const local = StyleSheet.create({
  question: { fontSize: 15, lineHeight: 22, fontWeight: '600' },
  value: { fontSize: 24, fontWeight: '700', textAlign: 'center' },
  track: { height: TRACK_HEIGHT, justifyContent: 'center' },
  rail: { position: 'absolute', left: 0, right: 0, height: 6, borderRadius: 3, pointerEvents: 'none' },
  fill: { position: 'absolute', left: 0, height: 6, borderRadius: 3, pointerEvents: 'none' },
  thumb: { position: 'absolute', width: 22, height: 22, marginLeft: -11, borderRadius: 11, borderWidth: 2, pointerEvents: 'none' },
  answer: { position: 'absolute', width: 4, height: 28, marginLeft: -2, borderRadius: 2, pointerEvents: 'none' },
  scaleRow: { flexDirection: 'row', justifyContent: 'space-between' },
  starRow: { flexDirection: 'row', gap: 4 },
  step: { minWidth: 52 },
  submit: { flex: 1, minWidth: 0 },
})

export default memo(AdventEstimateTask)
