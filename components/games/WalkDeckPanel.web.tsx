import { useEffect, useRef, useState } from 'react'
import { StyleSheet, View, type ViewInstance } from 'react-native'

import Button from '@/components/ui/Button'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { WALK_DECK_TITLES } from '@/data/walkGames/deckTitles'
import { useThemedColors } from '@/hooks/useTheme'
import { formatInteger } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider'
import GamesPdfButton from './GamesPdfButton'
import { useWalkCards, type WalkCard, type WalkDeck } from './gamesMedia'
import { advanceWalkRound, canResumeWalkRound, startWalkRound, restoreWalkRound } from './walkRound'

import { useGameSession } from './useGameSession.web'
import { readGameSession, writeGameSession, type GameSessionScope } from './gameSessionStorage'

const { radii, spacing } = DESIGN_TOKENS

function WalkRoundPanel({ cards, deck, goal, visible, onBack }: {
  cards: WalkCard[]; deck: WalkDeck; goal: number; visible: boolean; onBack: () => void
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const ordinaryCardCount = cards.length - 1
  const [round, setRound] = useGameSession(
    { kind: 'deck-round', id: deck.id, edition: deck.dataUrl },
    stored => restoreWalkRound(stored, ordinaryCardCount, goal),
    () => startWalkRound(ordinaryCardCount),
  )
  const cardRef = useRef<ViewInstance>(null)
  function advance(action: Parameters<typeof advanceWalkRound>[1]) {
    const next = advanceWalkRound(round, action, goal)
    if (next.phase !== round.phase) cardRef.current?.focus()
    setRound(() => next)
  }
  function restart() {
    cardRef.current?.focus()
    setRound(() => startWalkRound(ordinaryCardCount))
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
            <Heading level={4} lang="ru">{card.title}</Heading>
            <Body variant="large" lang="ru">{card.body}</Body>
          </>
        )}
      </View>
      <View style={styles.actions}>
        {round.phase === 'cards' && <>
          <Button label={t('gamesStatic:complete')} onPress={() => advance('complete')} />
          <Button label={t('gamesStatic:skip')} variant="outline" onPress={() => advance('skip')} />
          <Button label={t('gamesStatic:earlyFinish')} variant="ghost" onPress={() => advance('finish')} />
          <Button label={t('gamesStatic:back')} variant="outline" onPress={onBack} />
          {round.cursor > 0 && <Button label={t('gamesStatic:restartRound')} variant="ghost" onPress={restart} />}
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

function WalkSession({ deck, visible, onBack }: { deck: WalkDeck; visible: boolean; onBack: () => void }) {
  const { t } = useTranslation()
  const { data, isError, isFetching, refetch } = useWalkCards(deck)

  if (data) return <WalkRoundPanel key={deck.dataUrl} cards={data} deck={deck}
    goal={deck.id === 'kids' ? 5 : 6} visible={visible} onBack={onBack} />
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

export default function WalkDeckPanel({ deck }: { deck: WalkDeck }) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const [view, setView] = useState<'unopened' | 'description' | 'round'>('unopened')
  const [sessionMounted, setSessionMounted] = useState(false)
  const deckRef = useRef<ViewInstance>(null)
  const { id, dataUrl } = deck
  const kids = id === 'kids'
  const deckTitle = WALK_DECK_TITLES[id]
  const playLabel = t(view === 'unopened' ? 'gamesStatic:play' : 'gamesStatic:resumeRound')
  const pdfLabel = t('gamesStatic:pdf')
  const actionName = (action: string) => t('gamesStatic:deckAction', { action, deck: deckTitle })

  useEffect(() => {
    const saved = readGameSession({ kind: 'deck-view', id, edition: dataUrl })
    if (saved === 'round' || saved === 'description') {
      setView(saved)
      setSessionMounted(saved === 'round')
    }
  }, [id, dataUrl])

  function changeSession(next: 'round' | 'description') {
    deckRef.current?.focus()
    const scope: GameSessionScope = { kind: 'deck-view', id, edition: dataUrl }
    writeGameSession(scope, next)
    if (next === 'round') setSessionMounted(true)
    setView(next)
  }

  return (
    <View testID={`walk-game-deck-${id}`} ref={deckRef} tabIndex={-1} style={[styles.deck, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Body variant="small" muted>{kids ? t('gamesStatic:kids') : t('gamesStatic:adults')}</Body>
      <Heading level={3} lang="ru">{deckTitle}</Heading>
      {sessionMounted && <WalkSession deck={deck} visible={view === 'round'} onBack={() => changeSession('description')} />}
      {view !== 'round' && (
        <>
          <Body variant="small" muted>{kids ? t('gamesStatic:kidsMeta') : t('gamesStatic:adultsMeta')}</Body>
          <Body>{kids ? t('gamesStatic:kidsRules') : t('gamesStatic:adultsRules')}</Body>
          <View style={styles.actions}>
            <Button label={playLabel} accessibilityLabel={actionName(playLabel)} onPress={() => changeSession('round')} />
            <GamesPdfButton url={deck.pdfUrl} label={pdfLabel} accessibilityLabel={actionName(pdfLabel)} variant="outline" />
          </View>
        </>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  deck: { flexGrow: 1, flexBasis: 340, minWidth: 0, gap: spacing.sm, borderRadius: radii.lg, borderWidth: 1, padding: spacing.md },
  card: { gap: spacing.sm, borderRadius: radii.md, borderWidth: 1, padding: spacing.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
})
