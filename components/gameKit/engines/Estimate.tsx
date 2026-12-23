import { memo, useCallback, useRef, useState } from 'react'
import { type GestureResponderEvent, type LayoutChangeEvent, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { useThemedColors } from '@/hooks/useTheme'
import { translate } from '@/i18n'
import { formatInteger, formatNumber } from '@/i18n/format'
import type { EstimateGame } from '../types'
import { gameEstimateClamp, gameEstimateInput, gameEstimateStars } from '../rules'
import { GameResult, HostPrompt, ShowAnswerButton, useGameKit, useGameTurn, useKitField } from '../GameProvider'

type Props = {
  game: EstimateGame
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
function Estimate({ game, onComplete }: Props) {
  const { styles, t, prefix, paper, turn } = useGameKit()
  const colors = useThemedColors()
  const [index, setIndex] = useKitField('index', 0)
  const [,setAnswers]=useKitField<(number|null)[]>('answers',[])
  const [stars, setStars] = useKitField<number[]>('stars', [])
  const [answered, setAnswered] = useKitField('answered', false)
  const { host, locked, answer, advance } = useGameTurn(index, answered)
  const [width, setWidth] = useState(0)
  const completed = useRef(false)
  const question = game.questions[index]
  const middle = question ? gameEstimateClamp(question, (question.min + question.max) / 2) : 0
  const [value, setValue] = useKitField('value', middle)
  const [draft,setDraft] = useState(String(value))
  const invalid = !!turn && !host && !!question && gameEstimateInput(question,draft) === null
  const editGuess = (raw:string) => {
    if (!question || answered || locked) return
    setDraft(raw)
    const exact = gameEstimateInput(question, raw)
    if (exact !== null) setValue(exact)
  }
  const finished = stars.length === game.questions.length

  const set = useCallback((next: number) => {
    if (!question || answered || locked) return
    const exact=gameEstimateClamp(question,next)
    setValue(exact)
    setDraft(String(exact))
  }, [answered, locked, question,setValue])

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
    if (!question || answered || invalid) return
    const earned = gameEstimateStars(question, host ? question.answer : value)
    if (!answer(earned === 3)) return
    setAnswered(true)
    if(!host)setAnswers(previous=>Array.from({length:index+1},(_,i)=>i===index?value:previous[i]??null))
    const next = [...stars, earned]
    setStars(next)
    if (next.length === game.questions.length && !completed.current) {
      completed.current = true
      onComplete()
    }
  }, [answer, answered, game.questions.length, host, invalid, onComplete, question, stars, value,setAnswered,setStars,setAnswers,index])

  const goNext = useCallback(() => {
    const nextQuestion = game.questions[index + 1]
    if (!nextQuestion || !advance()) return
    setIndex(index + 1)
    setAnswered(false)
    const guess=gameEstimateClamp(nextQuestion,(nextQuestion.min+nextQuestion.max)/2)
    setValue(guess)
    setDraft(String(guess))
  }, [advance, game.questions, index,setAnswered,setIndex,setValue])

  if (!question) return null
  const total = stars.reduce((sum, value) => sum + value, 0)
  const share = (value - question.min) / (question.max - question.min)
  const answerShare = (question.answer - question.min) / (question.max - question.min)
  // Без разрядов: годы («1380 год») и высоты читаются одинаково на всех языках.
  const shownValue = (number: number) => turn ? formatNumber(number, { useGrouping: false }) : number
  const shown = `${shownValue(value)} ${question.unit}`
  const earned = answered ? stars[stars.length - 1] ?? 0 : 0

  return (
    <View style={styles.wrap} testID={`${prefix}-estimate`}>
      {!host && index === 0 && !answered ? <Text style={styles.lead}>{t('game.estimate.lead')}</Text> : null}
      <Text style={styles.meta}>
        {t('game.estimate.counter', { value1: formatInteger(index + 1), value2: formatInteger(game.questions.length) })}
      </Text>
      {host ? <HostPrompt>{question.question}</HostPrompt> : <Text style={[styles.softText, local.question]}>{question.question}</Text>}
      {!host && (
        <>
          <Text style={[styles.softText, local.value]} accessibilityLiveRegion="polite" testID={`${prefix}-estimate-value`}>
            {shown}
          </Text>
          {!!turn && !answered && (
            <>
              <Text style={styles.meta}>{translate('gamesStatic:miniEstimateInputHint', {
                min:shownValue(question.min), max:shownValue(question.max), step:shownValue(question.step),
              })}</Text>
              <TextInput value={draft} editable={!locked} onChangeText={editGuess}
                accessibilityLabel={translate('gamesStatic:miniEstimateInput')}
                aria-invalid={invalid} keyboardType={question.min<0?'default':'number-pad'}
                style={[local.input,{borderColor:invalid?colors.danger:paper.edge,color:colors.text,backgroundColor:paper.paper}]}
                testID={`${prefix}-estimate-input`} />
              {invalid && <Text accessibilityLiveRegion="polite" style={styles.meta}>{translate('gamesStatic:miniEstimateInputInvalid')}</Text>}
            </>
          )}
          <Pressable
            onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
            onPress={onTrackPress}
            disabled={answered || locked}
            accessibilityRole="adjustable"
            accessibilityLabel={question.question}
            accessibilityValue={{ min: question.min, max: question.max, now: value, text: shown }}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={(event) => set(value + (event.nativeEvent.actionName === 'increment' ? question.step : -question.step))}
            style={local.track}
            testID={`${prefix}-estimate-track`}
          >
            <View style={[local.rail, { backgroundColor: paper.edge }]} />
            <View style={[local.fill, { width: `${share * 100}%`, backgroundColor: paper.gold }]} />
            <View style={[local.thumb, { left: `${share * 100}%`, backgroundColor: paper.gold, borderColor: paper.paper }]} />
            {answered ? <View style={[local.answer, { left: `${answerShare * 100}%`, backgroundColor: paper.success }]} testID={`${prefix}-estimate-answer-mark`} /> : null}
          </Pressable>
          <View style={local.scaleRow}>
            <Text style={styles.meta}>{shownValue(question.min)}</Text>
            <Text style={styles.meta}>{shownValue(question.max)}</Text>
          </View>
        </>
      )}
      {answered ? (
        <>
          <View style={styles.soft} accessibilityLiveRegion="polite" testID={`${prefix}-estimate-verdict`}>
            {!host && <View style={local.starRow}>
              <View style={local.starIcons} accessible={false} aria-hidden={true} importantForAccessibility="no-hide-descendants">
                {STARS.map((star) => (
                  <Feather key={star} name="star" size={18} color={star <= earned ? paper.gold : paper.edge} />
                ))}
              </View>
              {!!turn && <Text style={styles.meta} testID={`${prefix}-estimate-stars`}>
                {translate('gamesStatic:miniStars',{value1:formatInteger(earned),value2:formatInteger(STARS.length)})}
              </Text>}
            </View>}
            <Text style={styles.softTitle}>
              {t('game.estimate.answer', { value1: `${shownValue(question.answer)} ${question.unit}` })}
            </Text>
            {!!turn && !host && <Text style={styles.softText} testID={`${prefix}-estimate-error-distance`}>
              {translate(value === question.answer ? 'gamesStatic:miniEstimateExact' : value > question.answer
                ? 'gamesStatic:miniEstimateOver' : 'gamesStatic:miniEstimateUnder', {
                difference: `${shownValue(Math.abs(value-question.answer))} ${question.unit}`,
              })}
            </Text>}
            {question.fact ? <Text style={styles.softText}>{question.fact}</Text> : null}
          </View>
          {finished ? (
            <GameResult kind="estimate" score={total} max={game.questions.length * 3} />
          ) : (
            <Button disabled={locked} labelNumberOfLines={2} style={styles.button} label={t('game.estimate.next')} onPress={goNext} testID={`${prefix}-estimate-next`} />
          )}
        </>
      ) : host ? <ShowAnswerButton onPress={submit} /> : (
        <ButtonGroup align="center">
          <Button
            disabled={locked}
            iconOnly
            label="−"
            icon={<Feather name="minus" size={18} color={colors.text} />}
            variant="outline"
            onPress={() => set(value - question.step)}
            accessibilityLabel={t('game.estimate.less')}
            testID={`${prefix}-estimate-minus`}
          />
          <Button disabled={locked || invalid} label={t('game.estimate.submit')} onPress={submit} testID={`${prefix}-estimate-submit`} />
          <Button
            disabled={locked}
            iconOnly
            label="+"
            icon={<Feather name="plus" size={18} color={colors.text} />}
            variant="outline"
            onPress={() => set(value + question.step)}
            accessibilityLabel={t('game.estimate.more')}
            testID={`${prefix}-estimate-plus`}
          />
        </ButtonGroup>
      )}
    </View>
  )
}

const local = StyleSheet.create({
  question: { fontSize: 15, lineHeight: 22, fontWeight: '600' },
  value: { fontSize: 24, fontWeight: '700', textAlign: 'center' },
  input: { borderWidth: 1, borderRadius: 8, minHeight: 44, paddingHorizontal: 12, fontSize:18 },
  track: { height: TRACK_HEIGHT, justifyContent: 'center' },
  rail: { position: 'absolute', left: 0, right: 0, height: 6, borderRadius: 3, pointerEvents: 'none' },
  fill: { position: 'absolute', left: 0, height: 6, borderRadius: 3, pointerEvents: 'none' },
  thumb: { position: 'absolute', width: 22, height: 22, marginLeft: -11, borderRadius: 11, borderWidth: 2, pointerEvents: 'none' },
  answer: { position: 'absolute', width: 4, height: 28, marginLeft: -2, borderRadius: 2, pointerEvents: 'none' },
  scaleRow: { flexDirection: 'row', justifyContent: 'space-between' },
  starIcons: { flexDirection: 'row', gap: 4 },
  starRow: { alignItems: 'center', flexWrap: 'wrap', flexDirection: 'row', gap: 4 },
})

export default memo(Estimate)
