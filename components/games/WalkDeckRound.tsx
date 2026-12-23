import Feather from '@expo/vector-icons/Feather'
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { StyleSheet, View, type ViewInstance } from 'react-native'

import type { ActionListSheetItem } from '@/components/ui/ActionListSheet'
import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { formatInteger } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider'
import { confirmAction } from '@/utils/confirmAction'
import type { GameSource } from '@/utils/gameAnalytics'
import { focusView } from '@/utils/viewFocus'
import GameFinale from './GameFinale'
import GameRoundFrame from './GameRoundFrame'
import { gameEditionKey, gameProgressKey, walkDeckGoal, type GameActivity } from './gameActivity'
import type { GameNextStep } from './gameNextStep'
import type { WalkCard } from './gamesMedia'
import { advanceWalkRound, canResumeWalkRound, canUndoWalkSkip, restoreWalkRound, startWalkRound } from './walkRound'
import { useGameProgressOwner } from './useGameProgressOwner'
import { useAuthStore } from '@/stores/authStore'
import { buildGameOwnerKey, GAME_GUEST_OWNER } from '@/stores/gameProgressStore'
import { getVerifiedOwnerSession, useVerifiedOwnerSession } from '@/utils/verifiedOwnerSession'
import { getAuthTransitionRevision, isAuthTransitionBlocked, subscribeAuthTransition } from '@/utils/authTransition'
import { useGameRunAnalytics } from './useGameRunAnalytics'
import { useGameSession } from './useGameSession'
import { useWalkCards } from './useGameActivities'
import { useRevealGameAction } from './useRevealGameAction'

const { radii, spacing } = DESIGN_TOKENS

type DeckRoundProps = {
  deck: GameActivity
  source: GameSource
  nextStep: GameNextStep | null
  /** «✕»: к описанию колоды; раунд остаётся на устройстве. */
  onExit: () => void
  menu: ActionListSheetItem[]
  onComplete: () => void
}

function WalkRoundPanel({ cards, deck, goal, owner, ownerSession, source, nextStep, onExit, menu, onComplete }: DeckRoundProps & {
  cards: WalkCard[]; goal: number; owner: string; ownerSession: string | null
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const ordinaryCardCount = cards.length - 1
  const edition = gameEditionKey(deck)
  const [round, setRound, recordCompletion] = useGameSession(
    { owner, key: gameProgressKey(deck), edition },
    stored => restoreWalkRound(stored, ordinaryCardCount, goal),
    () => startWalkRound(ordinaryCardCount),
  )
  const cardRef = useRef<ViewInstance>(null)
  const mountEpoch = useRef<symbol | null>(null)
  useLayoutEffect(() => {
    const epoch = Symbol('walk-round-mount')
    mountEpoch.current = epoch
    return () => { if (mountEpoch.current === epoch) mountEpoch.current = null }
  }, [])
  const [actionsRef, revealActions] = useRevealGameAction()
  const analytics = useGameRunAnalytics(
    { activityId: deck.id, kind: 'deck', source },
    edition,
    round.cursor > 0 || round.completed > 0 || round.phase !== 'cards',
  )

  const ownerCurrent = () => mountEpoch.current !== null && !isAuthTransitionBlocked() && buildGameOwnerKey(useAuthStore.getState()) === owner && getVerifiedOwnerSession() === ownerSession
  function advance(action: Parameters<typeof advanceWalkRound>[1]) {
    if (!ownerCurrent()) return
    // useGameSession applies the updater synchronously to its latest persisted
    // round. A second press from the same rendered card is not a second move.
    let accepted = false
    setRound(previous => {
      if (previous !== round || !ownerCurrent()) return previous
      const next = advanceWalkRound(previous, action, goal)
      if (next === previous) return previous
      accepted = true
      analytics.move()
      if (next.phase === 'done') {
        analytics.complete({ score: next.completed, total: goal })
        recordCompletion(next.completed)
        onComplete()
      }
      if (next.phase !== previous.phase || action === 'undoSkip') focusView(cardRef)
      return next
    })
    if (accepted) revealActions()
  }
  function restart() {
    if (!ownerCurrent()) return
    let accepted = false
    setRound(previous => {
      if (previous !== round || !ownerCurrent()) return previous
      accepted = true
      analytics.restart()
      focusView(cardRef)
      return startWalkRound(ordinaryCardCount)
    })
    if (accepted) revealActions()
  }
  // #4297: «Начать заново» посреди раунда стирает прогресс — только после согласия.
  async function confirmRestart() {
    if (!ownerCurrent()) return
    const epoch = mountEpoch.current
    const revision = getAuthTransitionRevision()
    const confirmed = await confirmAction({
      title: t('gamesStatic:restartConfirmTitle'),
      message: t('gamesStatic:restartConfirmMessage'),
      confirmText: t('gamesStatic:restartRound'),
    })
    if (confirmed && epoch !== null && mountEpoch.current === epoch && getAuthTransitionRevision() === revision && ownerCurrent()) restart()
  }

  const card = cards[round.phase === 'cards' ? round.order[round.cursor] : cards.length - 1]
  const progress = t('gamesStatic:progress', { done: formatInteger(round.completed), goal: formatInteger(goal) })
  const partialFinale = round.phase === 'finale' && round.completed < goal
  const roundMenu: ActionListSheetItem[] = [
    ...menu,
    ...(round.cursor > 0 && round.phase !== 'done'
      ? [{ key: 'restart', label: t('gamesStatic:restartRound'), icon: 'rotate-ccw' as const, destructive: true, onPress: () => { void confirmRestart() } }]
      : []),
  ]

  return (
    <GameRoundFrame
      title={deck.title}
      titleLang={deck.contentLocale}
      progress={round.completed / goal}
      progressLabel={round.phase === 'finale' ? t('gamesStatic:finale') : progress}
      onExit={onExit}
      menu={roundMenu}
    >
      {round.phase === 'done' ? (
        <View ref={cardRef} tabIndex={-1}>
          <GameFinale
            activity={deck}
            title={t('gamesStatic:doneTitle')}
            summary={progress}
            result={{ kind: 'deck', score: round.completed, total: goal }}
            scores={null}
            nextStep={nextStep}
            onReplay={restart}
            actionsRef={actionsRef}
          />
        </View>
      ) : (
        <>
          <View testID="walk-game-active-card" ref={cardRef} tabIndex={-1} aria-live="polite" aria-atomic
            style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
            <Heading level={2} lang={deck.contentLocale} style={styles.cardTitle}>{card.title}</Heading>
            <Body variant="large" lang={deck.contentLocale}>{card.body}</Body>
            {round.phase === 'finale' && <>
              <Body testID="walk-game-finale-count" variant="large" color={colors.text}>{progress}</Body>
              {partialFinale && <Body testID="walk-game-partial-note" color={colors.textMuted}>{t('gamesStatic:walkPartialFinale')}</Body>}
            </>}
          </View>
          <View ref={actionsRef}>
            {round.phase === 'cards' ? (
              <ButtonGroup>
                {canUndoWalkSkip(round, goal) && <Button label={t('gamesStatic:undoWalkSkip')} variant="soft" onPress={() => advance('undoSkip')} />}
                <Button label={t('gamesStatic:earlyFinish')} variant="ghost" onPress={() => advance('finish')} />
                <Button label={t('gamesStatic:skip')} variant="soft" onPress={() => advance('skip')} />
                <Button
                  label={t('gamesStatic:complete')}
                  icon={<Feather name="check" size={16} color={colors.textOnPrimary} aria-hidden />}
                  onPress={() => advance('complete')}
                />
              </ButtonGroup>
            ) : (
              <ButtonGroup>
                {canUndoWalkSkip(round, goal) && <Button label={t('gamesStatic:undoWalkSkip')} variant="soft" onPress={() => advance('undoSkip')} />}
                {canResumeWalkRound(round, goal) && (
                  <Button label={t('gamesStatic:returnToCards')} variant="soft" onPress={() => advance('resume')} />
                )}
                <Button label={t(partialFinale ? 'gamesStatic:walkFinishNow' : 'gamesStatic:done')} onPress={() => advance('finish')} />
              </ButtonGroup>
            )}
          </View>
        </>
      )}
    </GameRoundFrame>
  )
}

/** Раунд колоды на странице занятия (#4272): ждёт карточки и владельца прогресса. */
export default function WalkDeckRound(props: DeckRoundProps) {
  const { t } = useTranslation()
  const { data, isError, isFetching, refetch } = useWalkCards(props.deck)
  const owner = useGameProgressOwner()
  const ownerSession = useVerifiedOwnerSession()
  // Guest scopes are also blocked during credential/publication uncertainty.
  const transitionRevision = useSyncExternalStore(subscribeAuthTransition, getAuthTransitionRevision, () => 0)

  if (data && owner && !isAuthTransitionBlocked() && (owner === GAME_GUEST_OWNER || ownerSession)) {
    return <WalkRoundPanel key={JSON.stringify([owner, ownerSession, transitionRevision, gameProgressKey(props.deck), gameEditionKey(props.deck)])} {...props} cards={data} goal={walkDeckGoal(props.deck, data.length - 1)} owner={owner} ownerSession={ownerSession} />
  }
  const failed = isError && data === undefined
  return (
    <View style={styles.actions}>
      {failed
        ? <Body accessibilityRole="alert">{t('gamesStatic:walkLoadError')}</Body>
        : <Body aria-live="polite">{t('gamesStatic:walkLoading')}</Body>}
      {failed && <Button label={t('gamesStatic:retry')} variant="soft" size="sm" loading={isFetching} onPress={() => { void refetch() }} />}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm, borderRadius: radii.lg, borderWidth: 1, padding: spacing.lg },
  cardTitle: { fontSize: 24, lineHeight: 30 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
})
