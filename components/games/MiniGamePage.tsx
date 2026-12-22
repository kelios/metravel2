import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { StyleSheet, View, type ViewInstance } from 'react-native'

import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import Chip from '@/components/ui/Chip'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { formatInteger } from '@/i18n/format'
import { useTranslation } from '@/i18n/LocaleProvider'
import { useGameProgressStore } from '@/stores/gameProgressStore'
import { confirmAction } from '@/utils/confirmAction'
import { trackGameOpen, type GameSource } from '@/utils/gameAnalytics'
import { focusView, revealView } from '@/utils/viewFocus'
import MiniGameRuntime from './MiniGameRuntime'
import GameFinale from './GameFinale'
import GameIntro, { GAME_INTRO_BUTTONS } from './GameIntro'
import { GameDriverNotice, GamePassPhoneSplash, GamePlayerBadge, GamePlayModeSheet } from './GamePlayModeSheet'
import GameRoundFrame from './GameRoundFrame'
import { gameEditionKey, gameProgressKey, type GameActivity } from './gameActivity'
import { reportGameActivityEvent } from './gameActivityApi'
import { gameActivityTitle } from './gameActivityText'
import type { GameNextStep } from './gameNextStep'
import { DEFAULT_GAME_PLAY, type GamePlaySettings } from './gamePlayMode'
import { parseMiniGameEdition, type MiniGameEdition } from './gameQuestionData'
import { miniRoundStep, miniTurn, newMiniRound, type MiniPlay } from './miniGameRound'
import { useGameProgressOwner } from './useGameProgressOwner'
import { useGameRunAnalytics } from './useGameRunAnalytics'
import { useRevealGameAction } from './useRevealGameAction'

const { spacing } = DESIGN_TOKENS
type PageProps = { activity: GameActivity; source: GameSource; nextStep: GameNextStep | null }

function Countdown() {
  const { t } = useTranslation()
  const [end] = useState(() => Date.now() + 300_000)
  const [seconds, setSeconds] = useState(300)
  useEffect(() => {
    const id = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((end - Date.now()) / 1000))
      setSeconds(remaining)
      if (!remaining) clearInterval(id)
    }, 1000)
    return () => clearInterval(id)
  }, [end])
  return (
    <Body variant="strong" testID="mini-countdown" aria-live={seconds ? 'off' : 'polite'}>
      {seconds ? `${formatInteger(Math.floor(seconds / 60))}:${formatInteger(seconds % 60).padStart(2, '0')}` : t('gamesStatic:miniTimeUp')}
    </Body>
  )
}

function MiniRound({ game: editionGame, activity, source, nextStep, play, timed, exit, replay, replayed, chooseMode, restart }: PageProps & {
  game: MiniGameEdition; play: MiniPlay; timed: boolean; replayed: boolean
  exit: () => void; replay: () => void; chooseMode: () => void; restart: () => void
}) {
  const { t } = useTranslation()
  // Обновление каталога в фоне не должно перемешивать поле в середине хода.
  const [game] = useState(editionGame)
  const owner = useGameProgressOwner()
  const [round, dispatch] = useReducer(
    (state: ReturnType<typeof newMiniRound>, action: Parameters<typeof miniRoundStep>[3]) =>
      miniRoundStep(state, play, game.kind, action), play, newMiniRound,
  )
  const onNext = useCallback(() => dispatch({ type: 'next' }), [])
  const [final, setFinal] = useState(false)
  const completed = useRef(false)
  const [actionsRef, reveal] = useRevealGameAction()
  const { host, locked, teams, player } = miniTurn(round, play, game.kind)
  const marking = round.phase === 'mark'
  const finished = round.done && !marking
  const title = gameActivityTitle(activity)
  const edition = gameEditionKey(activity)
  const analytics = useGameRunAnalytics({ activityId: activity.id, kind: activity.kind, source }, edition, false)
  useEffect(() => {
    if (replayed) analytics.restart()
  }, [analytics, replayed])
  const hits = t('gamesStatic:miniHits', { score: formatInteger(round.hits), total: formatInteger(round.moves) })
  const label = (index: number) => t(play.mode === 'teams' ? 'gamesStatic:quizTeamName' : 'gamesStatic:playerName',
    { number: formatInteger(index + 1) })

  useEffect(() => {
    if (marking || finished || final) reveal()
  }, [marking, finished, final, reveal])

  function finish() {
    if (!finished || completed.current) return
    completed.current = true
    analytics.complete({ score: round.hits, total: round.moves })
    reportGameActivityEvent(activity, 'complete', source)
    if (owner) useGameProgressStore.getState().completeGame(owner, gameProgressKey(activity), edition, null, new Date().toISOString())
    setFinal(true)
  }

  const goal = game.kind === 'truefalse' ? game.items.length : game.kind === 'estimate' ? game.questions.length
    : game.kind === 'memory' ? game.pairs.length : 1
  const count = game.kind === 'memory' || game.kind === 'reveal' ? round.hits : round.moves
  const progress = finished ? 1 : count / goal
  return (
    <GameRoundFrame title={title.text} titleLang={title.lang} progress={progress}
      progressLabel={finished ? t('gamesStatic:miniFinished') : t('gamesStatic:progress', { done: formatInteger(count), goal: formatInteger(goal) })}
      onExit={exit} menu={[
        ...(!activity.quietMode ? [{ key: 'how', label: t('gamesStatic:howWePlay'), icon: 'users' as const, onPress: chooseMode }] : []),
        { key: 'restart', label: t('gamesStatic:restartRound'), icon: 'rotate-ccw', onPress: restart },
      ]}>
      {final ? (
        <GameFinale activity={activity} title={t('gamesStatic:miniFinished')} summary={hits}
          result={{ kind: 'mini-game', score: round.hits, total: round.moves }}
          scores={play.mode === 'together' ? null : round.points} scoreLabel={play.mode === 'teams' ? 'team' : 'player'}
          nextStep={nextStep} onReplay={replay} actionsRef={actionsRef} />
      ) : (
        <>
          {timed && !finished && <Countdown />}
          {!round.ready && <GamePassPhoneSplash player={player} onReady={() => dispatch({ type: 'ready' })} />}
          {(play.mode === 'pass' || (play.mode === 'aloud' && game.kind === 'memory')) && round.ready && !finished && <GamePlayerBadge player={playerForDisplay(round.moves, play.players, round.phase)} />}
          {play.mode === 'teams' && (
            <View style={styles.group}>
              <View style={styles.row} aria-live="polite">
                {round.points.map((points, index) => <Body key={index} variant="strong">{label(index)} · {formatInteger(points)}</Body>)}
              </View>
              {!round.done && round.phase === 'playing' && (
                <>
                  <Body variant="small" muted>{t('gamesStatic:miniBetHint')}</Body>
                  {teams.map(team => {
                    const stake = round.bets[team].stake
                    return (
                      <View key={team} style={styles.row}>
                        <Body>{stake ? t('gamesStatic:miniBetLocked', { team: formatInteger(team), value: formatInteger(stake) })
                          : t('gamesStatic:miniBet', { team: formatInteger(team) })}</Body>
                        {!stake && [1, 2, 3].map(value => (
                          <Button key={value} label={formatInteger(value)} variant="soft" size="sm"
                            accessibilityLabel={t('gamesStatic:miniBetLocked', { team: formatInteger(team), value: formatInteger(value) })}
                            testID={`mini-bet-${team}-${value}`} onPress={() => dispatch({ type: 'bet', team, stake: value })} />
                        ))}
                      </View>
                    )
                  })}
                </>
              )}
            </View>
          )}
          <View style={!round.ready && styles.hidden}>
            <MiniGameRuntime game={game} seed={activity.id} onComplete={() => dispatch({ type: 'complete' })}
              turn={{
                host, locked, onNext,
                onAnswer: correct => {
                  analytics.move()
                  dispatch({ type: 'answer', correct })
                },
              }} />
          </View>
          {marking && (
            <View ref={actionsRef} style={styles.group}>
              <Heading level={3}>{t('gamesStatic:whoCorrect')}</Heading>
              <View style={styles.row}>
                {round.points.map((_, index) => (
                  <Chip key={index} label={label(index)} selected={round.marked.includes(index)}
                    webPressableProps={{ 'aria-pressed': round.marked.includes(index) }}
                    testID={`mini-right-${index + 1}`} onPress={() => dispatch({ type: 'mark', player: index })} />
                ))}
              </View>
              <Button testID="mini-settle" label={t('gamesStatic:miniSettle')} onPress={() => dispatch({ type: 'settle' })} />
            </View>
          )}
          {finished && <View ref={actionsRef}><Button testID="mini-results" label={t('gamesStatic:quizResults')} onPress={finish} /></View>}
        </>
      )}
    </GameRoundFrame>
  )
}

function playerForDisplay(moves: number, players: number, phase: string) {
  return (phase === 'feedback' ? moves - 1 : moves) % players
}

export default function MiniGamePage(props: PageProps) {
  const { activity, source } = props
  const { t } = useTranslation()
  const top = useRef<ViewInstance>(null)
  const game = useMemo(() => parseMiniGameEdition(activity), [activity])
  const [play, setPlay] = useState<MiniPlay | null>(null)
  const [settings, setSettings] = useState<GamePlaySettings>(DEFAULT_GAME_PLAY)
  const [showSheet, setShowSheet] = useState(false)
  const [notice, setNotice] = useState(false)
  const [timed, setTimed] = useState(false)
  const [run, setRun] = useState(0)

  useEffect(() => {
    if (!run) return
    focusView(top)
    revealView(top, { block: 'start' })
  }, [run, notice, play])

  function start(next: MiniPlay, replay = false) {
    setShowSheet(false)
    if (next.mode !== 'teams') setSettings(next)
    if (!replay) trackGameOpen({ activityId: activity.id, kind: activity.kind, source }, activity.contentLocale)
    setPlay(next)
    setNotice(activity.situations.includes('car') || next.mode === 'aloud' || next.mode === 'teams')
    setRun(value => value + 1)
  }

  async function restart(next: MiniPlay) {
    if (await confirmAction({
      title: t('gamesStatic:restartConfirmTitle'), message: t('gamesStatic:restartConfirmMessage'),
      confirmText: t('gamesStatic:restartRound'),
    })) start(next, true)
  }

  function applyMode(next: GamePlaySettings) {
    if (!play) return start(next)
    setShowSheet(false)
    if (play.mode === next.mode && (next.mode === 'together' || play.players === next.players)) return
    void restart(next)
  }

  if (!game) return <Body accessibilityRole="alert">{t('gamesStatic:loadError')}</Body>
  return (
    <View ref={top} tabIndex={-1} style={styles.group}>
      {!play ? (
        <>
          <GameIntro activity={activity} actions={(
            <ButtonGroup style={GAME_INTRO_BUTTONS}>
              {!activity.quietMode && (
                <Button label={t('gamesStatic:howWePlay')} variant="soft" onPress={() => setShowSheet(true)} />
              )}
              {!activity.quietMode && (
                <Button label={t('gamesStatic:miniTeams')} variant="soft" testID="mini-teams"
                  onPress={() => start({ mode: 'teams', players: 2 })} />
              )}
              <Button label={t('gamesStatic:play')} testID="mini-play" onPress={() => start(DEFAULT_GAME_PLAY)} />
            </ButtonGroup>
          )} />
          {!activity.quietMode && (
            <View style={styles.row}>
              <Chip label={t('gamesStatic:miniTimer')} testID="mini-timer" selected={timed}
                webPressableProps={{ 'aria-pressed': timed }} onPress={() => setTimed(value => !value)} />
            </View>
          )}
        </>
      ) : notice ? <GameDriverNotice onConfirm={() => setNotice(false)} /> : (
        <MiniRound key={run} {...props} game={game} play={play} timed={timed}
          chooseMode={() => setShowSheet(true)} replayed={run > 1} replay={() => start(play, true)}
          restart={() => { void restart(play) }}
          exit={() => {
            setPlay(null)
            setRun(0)
            focusView(top)
            revealView(top, { block: 'start' })
          }} />
      )}
      {showSheet && <GamePlayModeSheet visible value={settings} onClose={() => setShowSheet(false)} onApply={applyMode} />}
    </View>
  )
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  hidden: { display: 'none' },
})
