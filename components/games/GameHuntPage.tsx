import { useEffect, useRef, useState } from 'react'
import { StyleSheet, TextInput, View, type ViewInstance } from 'react-native'
import type { Href } from 'expo-router'

import { useQuestStepCheck } from '@/components/quests/useQuestStepCheck'
import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import LinkPressable from '@/components/ui/LinkPressable'
import ImageCardMedia from '@/components/ui/ImageCardMedia'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import type { GameSource } from '@/utils/gameAnalytics'
import { openExternalUrl } from '@/utils/externalLinks'
import { focusView, revealView } from '@/utils/viewFocus'
import GameIntro from './GameIntro'
import GamesPdfButton from './GamesPdfButton'
import { gameEditionKey, type GameActivity } from './gameActivity'
import { reportGameActivityEvent } from './gameActivityApi'
import { huntApproachMapUrl, huntQuestRoute } from './huntApproaches'
import { parseHunt } from './huntActivity'
import { useGameRunAnalytics } from './useGameRunAnalytics'
import { useHuntApproaches } from './useHuntApproaches'

const { radii, spacing, touchTarget } = DESIGN_TOKENS
type Verdict = 'idle' | 'correct' | 'incorrect'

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
  const detail = details?.[index]
  const approaches = useHuntApproaches(activity.id, activity.origin === 'api')
  const approach = approaches.items?.find(item => item.detailId === detail?.id) ?? null
  const route = huntQuestRoute(activity.bindings)
  const server = useQuestStepCheck({ id: String(detail?.questStepId), numericId: detail?.questStepId,
    answer: () => false, answerInput: { mode: 'checked' }, contentLocale: activity.contentLocale })
  const [secondsLeft, setSecondsLeft] = useState(0)
  const startedOnce = useRef(false)
  const analytics = useGameRunAnalytics({ activityId: activity.id, kind: 'hunt', source }, gameEditionKey(activity), false)
  const completed = useRef(false)
  const panelRef = useRef<ViewInstance>(null)
  useEffect(() => {
    const tick = () => Math.max(0, Math.ceil((server.retryUntil - Date.now()) / 1000))
    setSecondsLeft(tick())
    if (!tick()) return
    const timer = setInterval(() => { const left = tick(); setSecondsLeft(left); if (!left) clearInterval(timer) }, 1000)
    return () => clearInterval(timer)
  }, [server.retryUntil])
  useEffect(() => {
    if (!started) return
    revealView(panelRef, { block: 'start' })
    focusView(panelRef, { preventScroll: true })
  }, [started, index])
  if (!detail) return <Body accessibilityRole="alert">{t('gamesStatic:loadError')}</Body>

  function start() {
    if (startedOnce.current) return
    startedOnce.current = true
    analytics.move()
    setStarted(true)
  }

  async function check() {
    if (!answer.trim() || verdict === 'correct' || finished) return
    setVerdict('idle')
    const result = await server.check(answer.trim())
    if (result) setVerdict(result.ok ? 'correct' : 'incorrect')
  }

  function openApproach() {
    if (!approach) return
    const url = huntApproachMapUrl(approach.latitude, approach.longitude)
    if (!url) return
    void openExternalUrl(url, { allowedProtocols: ['http:', 'https:'] })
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
      {approach ? <View style={styles.approach} testID="game-hunt-approach">
        <Body testID="game-hunt-approach-coordinates">{t('gamesStatic:huntApproachCoordinates', {
          latitude: approach.latitude.toFixed(6),
          longitude: approach.longitude.toFixed(6),
        })}</Body>
        <ButtonGroup>
          <Button label={t('gamesStatic:huntApproachOpen')} onPress={openApproach} testID="game-hunt-approach-open" />
        </ButtonGroup>
      </View> : null}
      {!approach && approaches.ready && route ? <View style={styles.approach} testID="game-hunt-route">
        {/* Отсутствие подхода утверждает только ответ сервера, а не сбой запроса. */}
        {approaches.items ? <Body>{t('gamesStatic:huntRouteUnknown')}</Body> : null}
        <LinkPressable href={route.href as Href} style={styles.routeLink} accessibilityLabel={route.title
          ? t('gamesStatic:huntRouteNamed', { title: route.title })
          : t('gamesStatic:huntRoute')}>
          <Body variant="strong" color={colors.primaryText}>{route.title
            ? t('gamesStatic:huntRouteNamed', { title: route.title })
            : t('gamesStatic:huntRoute')}</Body>
        </LinkPressable>
      </View> : null}
      <TextInput
        accessibilityLabel={t('gamesStatic:quizYourAnswer')}
        placeholder={t('gamesStatic:quizYourAnswer')}
        placeholderTextColor={colors.textMuted}
        value={answer}
        onChangeText={value => { setAnswer(value); setVerdict('idle'); server.setFailure('') }}
        editable={!server.checking && verdict !== 'correct'}
        multiline
        maxLength={512}
        style={[styles.input, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }]}
        testID="game-hunt-answer"
      />
      <ButtonGroup>
        <Button label={t('quests:components.quests.questWizardStepCard.proverit_otvet_76814505')} onPress={check}
          disabled={!answer.trim() || !!secondsLeft || server.checking || verdict === 'correct'} testID="game-hunt-check" />
        {verdict === 'correct' && <Button label={t('gamesStatic:huntNext')} onPress={advance} testID="game-hunt-next" />}
      </ButtonGroup>
      {!!secondsLeft && <Body aria-live="polite" testID="game-hunt-retry-after">{t('quests:components.quests.questWizardStepCard.serverCheck.wait', { value1: secondsLeft })}</Body>}
      {server.checking && <Body aria-live="polite">{t('gamesStatic:activityLoading')}</Body>}
      {verdict === 'correct' && <Body aria-live="polite">{t('gamesStatic:quizCorrect')}</Body>}
      {verdict === 'incorrect' && <Body accessibilityRole="alert">{t('gamesStatic:quizIncorrect')}</Body>}
      {!!server.failure && <Body accessibilityRole="alert">{t('gamesStatic:huntCheckError')}</Body>}
    </View>}
    {finished && <Body aria-live="polite" testID="game-hunt-finished">{t('gamesStatic:huntFinished')}</Body>}
  </View>
}

const styles = StyleSheet.create({
  page: { gap: spacing.md },
  panel: { padding: spacing.md, gap: spacing.sm, borderWidth: 1, borderRadius: radii.lg },
  approach: { gap: spacing.xs },
  routeLink: { alignSelf: 'flex-start', minHeight: touchTarget.minHeight, justifyContent: 'center' },
  input: { borderWidth: 1, borderRadius: radii.md, padding: spacing.md, minHeight: 88, textAlignVertical: 'top' },
})
