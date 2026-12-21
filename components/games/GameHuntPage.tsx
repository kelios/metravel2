import { useEffect, useRef, useState } from 'react'
import { StyleSheet, TextInput, View, type ViewInstance } from 'react-native'

import { checkQuestStepAnswer, QuestAnswerCheckError } from '@/api/questAnswerCheck'
import Button from '@/components/ui/Button'
import ImageCardMedia from '@/components/ui/ImageCardMedia'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import type { GameSource } from '@/utils/gameAnalytics'
import { focusView, revealView } from '@/utils/viewFocus'
import GameIntro from './GameIntro'
import GamesPdfButton from './GamesPdfButton'
import { gameEditionKey, type GameActivity } from './gameActivity'
import { reportGameActivityEvent } from './gameActivityApi'
import { parseHunt } from './huntActivity'
import { useGameRunAnalytics } from './useGameRunAnalytics'

const { radii, spacing } = DESIGN_TOKENS
type Verdict = 'idle' | 'pending' | 'correct' | 'incorrect' | 'error'

// The server throttles all quest-step checks, not just one hunt or one detail.
let huntRetryAt = 0
const retrySeconds = () => Math.max(0, Math.ceil((huntRetryAt - Date.now()) / 1000))

/** On-site observation, without scoring, timers, audio or local answer guessing. */
export default function GameHuntPage({ activity, source }: { activity: GameActivity; source: GameSource }) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const details = parseHunt(activity.payload)
  const [started, setStarted] = useState(false)
  const [index, setIndex] = useState(0)
  const [answer, setAnswer] = useState('')
  const [verdict, setVerdict] = useState<Verdict>('idle')
  const [finished, setFinished] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(retrySeconds)
  const coolingDown = secondsLeft > 0
  const startedOnce = useRef(false)
  const analytics = useGameRunAnalytics({ activityId: activity.id, kind: 'hunt', source }, gameEditionKey(activity), false)
  const completed = useRef(false)
  const pending = useRef<AbortController | null>(null)
  const panelRef = useRef<ViewInstance>(null)
  useEffect(() => () => { pending.current?.abort(); pending.current = null }, [])
  useEffect(() => {
    if (!coolingDown) return
    const timer = setInterval(() => setSecondsLeft(retrySeconds()), 1000)
    return () => clearInterval(timer)
  }, [coolingDown])
  useEffect(() => {
    if (!started) return
    revealView(panelRef, { block: 'start' })
    focusView(panelRef, { preventScroll: true })
  }, [started, index])
  if (!details) return <Body accessibilityRole="alert">{t('gamesStatic:loadError')}</Body>
  const detail = details[index]

  function start() {
    if (startedOnce.current) return
    startedOnce.current = true
    analytics.move()
    setStarted(true)
  }

  async function check() {
    const wait = retrySeconds()
    if (wait) { setSecondsLeft(wait); return }
    if (pending.current || !answer.trim() || verdict === 'correct' || finished) return
    const controller = new AbortController()
    pending.current = controller
    setVerdict('pending')
    try {
      const ok = await checkQuestStepAnswer(detail.questStepId, answer.trim(), controller.signal)
      if (!controller.signal.aborted) setVerdict(ok ? 'correct' : 'incorrect')
    } catch (error) {
      if (!controller.signal.aborted) {
        if (error instanceof QuestAnswerCheckError && error.status === 429) {
          huntRetryAt = Date.now() + (error.retryAfterSeconds ?? 60) * 1000
          setSecondsLeft(retrySeconds())
          setVerdict('idle')
        } else {
          setVerdict('error')
        }
      }
    } finally {
      if (pending.current === controller) pending.current = null
    }
  }

  function advance() {
    if (verdict !== 'correct' || completed.current) return
    if (index + 1 >= details!.length) {
      completed.current = true
      setFinished(true)
      analytics.complete({})
      reportGameActivityEvent(activity, 'complete', source)
      return
    }
    setIndex(value => value + 1)
    setAnswer('')
    setVerdict('idle')
  }

  const printUrl = activity.printUrl
  return <View style={styles.page} testID="game-hunt">
    <GameIntro activity={activity}>
      {!started && <Button label={t('gamesStatic:huntStart')} onPress={start} />}
      {printUrl && <GamesPdfButton
        url={printUrl} documentTitle={activity.title} label={t('gamesStatic:printAction')}
        analytics={{ activityId: activity.id, kind: 'hunt', source, asset: 'sheet' }}
      />}
    </GameIntro>
    <Body muted>{t('gamesStatic:huntSafety')}</Body>
    {started && !finished && <View ref={panelRef} tabIndex={-1} style={[styles.panel, { borderColor: colors.border }]} testID="game-hunt-detail">
      <Heading level={2}>{t('gamesStatic:huntKind')}</Heading>
      <ImageCardMedia src={detail.imageUrl} alt={t('gamesStatic:huntImage')} height={300} width="100%" fit="contain" borderRadius={radii.md} />
      <Body lang={activity.contentLocale}>{detail.prompt}</Body>
      <TextInput
        accessibilityLabel={t('gamesStatic:huntAnswer')}
        placeholder={t('gamesStatic:huntAnswer')}
        placeholderTextColor={colors.textMuted}
        value={answer}
        onChangeText={value => { setAnswer(value); setVerdict('idle') }}
        editable={verdict !== 'pending' && verdict !== 'correct'}
        multiline
        maxLength={512}
        style={[styles.input, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }]}
        testID="game-hunt-answer"
      />
      <Button label={t('gamesStatic:huntCheck')} onPress={check}
        disabled={!answer.trim() || !!secondsLeft || verdict === 'pending' || verdict === 'correct'} testID="game-hunt-check" />
      {!!secondsLeft && <Body aria-live="polite" testID="game-hunt-retry-after">{t('gamesStatic:huntRetryAfter', { value1: secondsLeft })}</Body>}
      {verdict === 'pending' && <Body aria-live="polite">{t('gamesStatic:activityLoading')}</Body>}
      {verdict === 'correct' && <>
        <Body aria-live="polite">{t('gamesStatic:quizCorrect')}</Body>
        <Button label={t('gamesStatic:huntNext')} onPress={advance} testID="game-hunt-next" />
      </>}
      {verdict === 'incorrect' && <Body accessibilityRole="alert">{t('gamesStatic:quizIncorrect')}</Body>}
      {verdict === 'error' && <Body accessibilityRole="alert">{t('gamesStatic:huntCheckError')}</Body>}
    </View>}
    {finished && <Body aria-live="polite" testID="game-hunt-finished">{t('gamesStatic:huntFinished')}</Body>}
  </View>
}

const styles = StyleSheet.create({
  page: { gap: spacing.md },
  panel: { padding: spacing.md, gap: spacing.sm, borderWidth: 1, borderRadius: radii.lg },
  input: { borderWidth: 1, borderRadius: radii.md, padding: spacing.md, minHeight: 88, textAlignVertical: 'top' },
})
