import Feather from '@expo/vector-icons/Feather'
import { useRef } from 'react'
import { StyleSheet, View, useWindowDimensions, type ViewInstance } from 'react-native'

import type { ActionListSheetItem } from '@/components/ui/ActionListSheet'
import Button from '@/components/ui/Button'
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
import { advanceWalkRound, canResumeWalkRound, restoreWalkRound, startWalkRound } from './walkRound'
import { useGameProgressOwner } from './useGameProgressOwner'
import { useGameRunAnalytics } from './useGameRunAnalytics'
import { useGameSession } from './useGameSession'
import { useWalkCards } from './useGameActivities'
import { useRevealGameAction } from './useRevealGameAction'

const { radii, spacing } = DESIGN_TOKENS
/** С этой ширины действия раунда стоят компактно слева, на телефоне — делят строку под пальцем. */
const WIDE_LAYOUT = 768

type DeckRoundProps = {
  deck: GameActivity
  source: GameSource
  nextStep: GameNextStep | null
  /** «✕»: к описанию колоды; раунд остаётся на устройстве. */
  onExit: () => void
  menu: ActionListSheetItem[]
  onComplete: () => void
}

function WalkRoundPanel({ cards, deck, goal, owner, source, nextStep, onExit, menu, onComplete }: DeckRoundProps & {
  cards: WalkCard[]; goal: number; owner: string
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const { width } = useWindowDimensions()
  const grow = width >= WIDE_LAYOUT ? null : styles.grow
  const ordinaryCardCount = cards.length - 1
  const edition = gameEditionKey(deck)
  const [round, setRound, recordCompletion] = useGameSession(
    { owner, key: gameProgressKey(deck), edition },
    stored => restoreWalkRound(stored, ordinaryCardCount, goal),
    () => startWalkRound(ordinaryCardCount),
  )
  const cardRef = useRef<ViewInstance>(null)
  const [actionsRef, revealActions] = useRevealGameAction()
  const analytics = useGameRunAnalytics(
    { activityId: deck.id, kind: 'deck', source },
    edition,
    round.cursor > 0 || round.completed > 0 || round.phase !== 'cards',
  )

  function advance(action: Parameters<typeof advanceWalkRound>[1]) {
    const next = advanceWalkRound(round, action, goal)
    if (next === round) return
    analytics.move()
    if (next.phase === 'done') {
      analytics.complete({ score: next.completed, total: goal })
      recordCompletion(next.completed)
      onComplete()
    }
    if (next.phase !== round.phase) focusView(cardRef)
    setRound(() => next)
    revealActions()
  }
  function restart() {
    analytics.restart()
    focusView(cardRef)
    setRound(() => startWalkRound(ordinaryCardCount))
    revealActions()
  }
  // #4297: «Начать заново» посреди раунда стирает прогресс — только после согласия.
  async function confirmRestart() {
    const confirmed = await confirmAction({
      title: t('gamesStatic:restartConfirmTitle'),
      message: t('gamesStatic:restartConfirmMessage'),
      confirmText: t('gamesStatic:restartRound'),
    })
    if (confirmed) restart()
  }

  const card = cards[round.phase === 'cards' ? round.order[round.cursor] : cards.length - 1]
  const progress = t('gamesStatic:progress', { done: formatInteger(round.completed), goal: formatInteger(goal) })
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
          </View>
          <View ref={actionsRef} style={styles.actions}>
            {round.phase === 'cards' && <>
              <Button
                label={t('gamesStatic:complete')}
                icon={<Feather name="check" size={16} color={colors.textOnPrimary} aria-hidden />}
                onPress={() => advance('complete')}
                style={grow}
              />
              <Button label={t('gamesStatic:skip')} variant="soft" onPress={() => advance('skip')} style={grow} />
              <Button label={t('gamesStatic:earlyFinish')} variant="ghost" size="sm" onPress={() => advance('finish')} />
            </>}
            {round.phase === 'finale' && <>
              <Button label={t('gamesStatic:done')} onPress={() => advance('finish')} style={grow} />
              {canResumeWalkRound(round, goal) && (
                <Button label={t('gamesStatic:returnToCards')} variant="soft" onPress={() => advance('resume')} style={grow} />
              )}
            </>}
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

  if (data && owner) {
    return <WalkRoundPanel key={gameEditionKey(props.deck)} {...props} cards={data} goal={walkDeckGoal(props.deck, data.length - 1)} owner={owner} />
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
  grow: { flexGrow: 1 },
})
