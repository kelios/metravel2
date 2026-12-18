import { useEffect, useRef, useState } from 'react'
import { StyleSheet, View, type ViewInstance } from 'react-native'

import Feather from '@expo/vector-icons/Feather'
import Button from '@/components/ui/Button'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { formatInteger } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider'
import { confirmAction } from '@/utils/confirmAction'
import { trackGameOpen } from '@/utils/gameAnalytics'
import GamesPdfButton from './GamesPdfButton'
import { GameStamp, gameCardStyles } from './GamesUi.web'
import { gameEditionKey, gameSessionId, walkDeckGoal, type GameActivity } from './gameActivity'
import { gameActivityConditions, gameActivityRules } from './gameActivityText'
import type { WalkCard } from './gamesMedia'
import { advanceWalkRound, canResumeWalkRound, startWalkRound, restoreWalkRound } from './walkRound'

import { useGameRunAnalytics } from './useGameRunAnalytics.web'
import { useGameSession } from './useGameSession.web'
import { useWalkCards } from './useGameActivities'
import { useRevealGameAction } from './useRevealGameAction.web'
import { readGameSession, writeGameSession, type GameSessionScope } from './gameSessionStorage'

const { radii, spacing } = DESIGN_TOKENS

function WalkRoundPanel({ cards, deck, goal, visible, openRequest, onBack }: {
  cards: WalkCard[]; deck: GameActivity; goal: number; visible: boolean; openRequest: number; onBack: () => void
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const ordinaryCardCount = cards.length - 1
  const edition = gameEditionKey(deck)
  const [round, setRound] = useGameSession(
    { kind: 'deck-round', id: gameSessionId(deck), edition },
    stored => restoreWalkRound(stored, ordinaryCardCount, goal),
    () => startWalkRound(ordinaryCardCount),
  )
  const cardRef = useRef<ViewInstance>(null)
  const [actionsRef, revealActions] = useRevealGameAction()
  // Колоды живут только в каталоге `/games`.
  const analytics = useGameRunAnalytics(
    { activityId: deck.id, kind: 'deck', source: 'catalog' },
    edition,
    round.cursor > 0 || round.completed > 0 || round.phase !== 'cards',
  )
  // Открытие раунда кнопкой «Играть»/«Продолжить» — тоже ход игрока; восстановление после перезагрузки — нет.
  useEffect(() => {
    if (visible && openRequest > 0) revealActions()
  }, [visible, openRequest, revealActions])
  function advance(action: Parameters<typeof advanceWalkRound>[1]) {
    const next = advanceWalkRound(round, action, goal)
    if (next === round) return
    analytics.move()
    if (next.phase === 'done') analytics.complete({ score: next.completed, total: goal })
    if (next.phase !== round.phase) cardRef.current?.focus()
    setRound(() => next)
    revealActions()
  }
  function restart() {
    analytics.restart()
    cardRef.current?.focus()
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
  if (!visible) return null
  const card = cards[round.phase === 'cards' ? round.order[round.cursor] : cards.length - 1]
  const progress = t('gamesStatic:progress', {
    done: formatInteger(round.completed),
    goal: formatInteger(goal),
  })

  return (
    <>
      <View testID="walk-game-active-card" ref={cardRef} tabIndex={-1} aria-live="polite" aria-atomic style={[styles.card, { borderColor: colors.border, backgroundColor: colors.background }]}>
        <Body variant="small" muted>{round.phase === 'finale' ? t('gamesStatic:finale') : progress}</Body>
        {round.phase === 'done' ? (
          <Heading level={4}>{t('gamesStatic:doneTitle')}</Heading>
        ) : (
          <>
            <Heading level={4} lang={deck.contentLocale}>{card.title}</Heading>
            <Body variant="large" lang={deck.contentLocale}>{card.body}</Body>
          </>
        )}
      </View>
      <View ref={actionsRef} style={styles.actions}>
        {round.phase === 'cards' && <>
          <Button label={t('gamesStatic:complete')} onPress={() => advance('complete')} />
          <Button label={t('gamesStatic:skip')} variant="outline" onPress={() => advance('skip')} />
          <Button label={t('gamesStatic:earlyFinish')} variant="ghost" onPress={() => advance('finish')} />
          <Button label={t('gamesStatic:back')} variant="outline" onPress={onBack} />
          {round.cursor > 0 && <Button label={t('gamesStatic:restartRound')} variant="ghost" onPress={() => { void confirmRestart() }} />}
        </>}
        {round.phase === 'finale' && <>
          <Button label={t('gamesStatic:done')} onPress={() => advance('finish')} />
          {canResumeWalkRound(round, goal) && <Button label={t('gamesStatic:returnToCards')} variant="outline" onPress={() => advance('resume')} />}
        </>}
        {round.phase === 'done' && <>
          <Button label={t('gamesStatic:replay')} onPress={restart} />
          <Button label={t('gamesStatic:back')} variant="outline" onPress={onBack} />
        </>}
      </View>
    </>
  )
}

function WalkSession({ deck, visible, openRequest, onBack }: {
  deck: GameActivity; visible: boolean; openRequest: number; onBack: () => void
}) {
  const { t } = useTranslation()
  const { data, isError, isFetching, refetch } = useWalkCards(deck)

  if (data) return <WalkRoundPanel key={gameEditionKey(deck)} cards={data} deck={deck}
    goal={walkDeckGoal(deck, data.length - 1)} visible={visible} openRequest={openRequest} onBack={onBack} />
  if (!visible) return null

  return (
    <>
      {isError
        ? <Body accessibilityRole="alert">{t('gamesStatic:walkLoadError')}</Body>
        : <Body aria-live="polite">{t('gamesStatic:walkLoading')}</Body>}
      <View style={styles.actions}>
        {isError && <Button label={t('gamesStatic:retry')} loading={isFetching} onPress={() => { void refetch() }} />}
        <Button label={t('gamesStatic:back')} variant="outline" onPress={onBack} />
      </View>
    </>
  )
}

export default function WalkDeckPanel({ deck, onLeaveRound }: { deck: GameActivity; onLeaveRound?: (id: string) => void }) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const [view, setView] = useState<'unopened' | 'description' | 'round'>('unopened')
  const [sessionMounted, setSessionMounted] = useState(false)
  const [openRequest, setOpenRequest] = useState(0)
  const deckRef = useRef<ViewInstance>(null)
  // Раунд во вкладке и якорь в разметке держатся за идентификатор, который не меняется с источником записи.
  const id = gameSessionId(deck)
  const edition = gameEditionKey(deck)
  const kids = deck.audience.includes('kids')
  // Подпись «для кого» — только то, что известно из данных занятия.
  const audienceLabel = kids
    ? t('gamesStatic:kids')
    : deck.audience.includes('couple') || deck.audience.includes('friends') ? t('gamesStatic:adults') : null
  const deckTitle = deck.title
  const conditions = gameActivityConditions(deck)
  const rules = gameActivityRules(deck)
  const playLabel = t(view === 'unopened' ? 'gamesStatic:play' : 'gamesStatic:resumeRound')
  const pdfLabel = t('gamesStatic:pdf')
  const actionName = (action: string) => t('gamesStatic:deckAction', { action, deck: deckTitle })

  useEffect(() => {
    const saved = readGameSession({ kind: 'deck-view', id, edition })
    if (saved === 'round' || saved === 'description') {
      setView(saved)
      setSessionMounted(saved === 'round')
    }
  }, [id, edition])

  function changeSession(next: 'round' | 'description') {
    deckRef.current?.focus()
    const scope: GameSessionScope = { kind: 'deck-view', id, edition }
    writeGameSession(scope, next)
    if (next === 'round') {
      trackGameOpen({ activityId: deck.id, kind: 'deck', source: 'catalog' }, deck.contentLocale)
      setSessionMounted(true)
      setOpenRequest(count => count + 1)
    } else {
      onLeaveRound?.(id)
    }
    setView(next)
  }

  return (
    <View
      testID={`walk-game-deck-${id}`}
      nativeID={`walk-game-deck-${id}`}
      ref={deckRef}
      tabIndex={-1}
      style={[gameCardStyles.card, view === 'round' && styles.playing, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <View style={gameCardStyles.head}>
        <GameStamp icon={kids ? 'smile' : 'users'} tone={kids ? 'warning' : 'accent'} />
        <View style={gameCardStyles.headText}>
          {audienceLabel !== null && <Body variant="small" muted>{audienceLabel}</Body>}
          <Heading level={3} lang={deck.contentLocale} style={gameCardStyles.title}>{deckTitle}</Heading>
        </View>
      </View>
      {sessionMounted && <WalkSession deck={deck} visible={view === 'round'} openRequest={openRequest} onBack={() => changeSession('description')} />}
      {view !== 'round' && (
        <>
          {conditions !== '' && <Body variant="small" muted>{conditions}</Body>}
          {rules.text !== '' && <Body variant="small" lang={rules.lang}>{rules.text}</Body>}
          <View style={gameCardStyles.footer}>
            <Button
              label={playLabel}
              accessibilityLabel={actionName(playLabel)}
              size="sm"
              icon={<Feather name="play" size={16} color={colors.textOnPrimary} />}
              onPress={() => changeSession('round')}
            />
            {deck.printUrl && (
              <GamesPdfButton
                url={deck.printUrl}
                label={t('gamesStatic:pdfShort')}
                accessibilityLabel={actionName(pdfLabel)}
                variant="outline"
                analytics={{ activityId: deck.id, kind: 'deck', source: 'catalog', asset: 'deck' }}
              />
            )}
          </View>
        </>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  /** Идущий раунд занимает всю ширину ряда: карточке заданий и кнопкам нужно место. */
  playing: { flexBasis: '100%' },
  card: { gap: spacing.sm, borderRadius: radii.md, borderWidth: 1, padding: spacing.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
})
