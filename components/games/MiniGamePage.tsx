import { useGameSessionIdentity } from './gameSessionIdentity'
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react'
import { Platform, StyleSheet, View, type ViewInstance } from 'react-native'

import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import Chip from '@/components/ui/Chip'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { formatInteger } from '@/i18n/format'
import { useTranslation } from '@/i18n/LocaleProvider'
import {useAuthStore,getAuthSessionGeneration} from '@/stores/authStore'
import {getSessionWriteMark} from '@/utils/authTokenStore'
import { buildGameOwnerKey,useGameProgressStore } from '@/stores/gameProgressStore'
import { openExternalUrlInNewTab } from '@/utils/externalLinks'
import { miniGameSourceIds,miniGameSourceLinks } from './miniGameSources'
import { confirmAction } from '@/utils/confirmAction'
import { trackGameOpen, type GameSource } from '@/utils/gameAnalytics'
import { focusView, revealView } from '@/utils/viewFocus'
import { subscribeGameBackgroundPause } from '@/utils/games/gameBackgroundPause'
import MiniGameRuntime from './MiniGameRuntime'
import GameFinale from './GameFinale'
import MiniGameReview from './MiniGameReview'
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
import { parseMiniSnapshot, newMiniSnapshot, miniDifficultyGame, type MiniSnapshot, type MiniDifficulty } from './miniGameSnapshot'
import { gameRecordForEdition } from '@/utils/games/gameProgressMerge'
import type { GameSnapshotFields } from '@/components/gameKit/GameProvider'
import { useGameProgressOwner } from './useGameProgressOwner'
import { useGameRunAnalytics } from './useGameRunAnalytics'
import { useRevealGameAction } from './useRevealGameAction'

const { spacing } = DESIGN_TOKENS
type PageProps = { activity: GameActivity; source: GameSource; nextStep: GameNextStep | null }

type MiniTimer = Pick<MiniSnapshot, 'deadline' | 'pausedMs'>
const remainingMs = (timer: MiniTimer) => timer.pausedMs ?? Math.max(0, (timer.deadline ?? Date.now()) - Date.now())
function Countdown({ timer, onToggle }: {timer: MiniTimer; onToggle:()=>void}) {
  const { t } = useTranslation()
  const [seconds, setSeconds] = useState(() => Math.ceil(remainingMs(timer)/1000))
  useEffect(() => {
    const tick = () => setSeconds(Math.ceil(remainingMs(timer)/1000))
    tick()
    if (timer.deadline === null || timer.pausedMs !== null) return
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [timer])
  return (
    <View style={styles.group}>
      <View style={styles.row}>
        <Body variant="strong" testID="mini-countdown" aria-live={seconds ? 'off' : 'polite'}>
          {seconds ? `${formatInteger(Math.floor(seconds / 60))}:${formatInteger(seconds % 60).padStart(2, '0')}` : t('gamesStatic:miniTimeUp')}
        </Body>
        {seconds > 0 && <Button size="sm" variant="soft" label={t(timer.pausedMs === null ? 'gamesStatic:miniPauseTimer' : 'gamesStatic:miniResumeTimer')}
          testID="mini-timer-toggle" onPress={onToggle} />}
      </View>
      <Body muted variant="small" aria-live="polite">{t(timer.pausedMs === null ? 'gamesStatic:miniBackgroundTimer' : 'gamesStatic:miniTimerPaused')}</Body>
    </View>
  )
}

function MiniSourceLinks({activity,ids}:{activity:GameActivity;ids:number[]}) {
  const {t}=useTranslation()
  const links=miniGameSourceLinks(activity.bindings,ids)
  if(!links.length)return null
  return <View style={styles.group} testID="mini-source-links">
    <Heading level={3}>{t('gamesStatic:miniSourcesTitle')}</Heading>
    {links.map(link=><Button key={link.id} variant="outline" href={link.url}
      onPress={()=>{void openExternalUrlInNewTab(link.url)}} label={link.label??t('gamesStatic:miniSourceArticle')}
      testID={`mini-source-${link.id}`}/>)}
  </View>
}

function MiniRound({ game: editionGame, activity, source, nextStep, play, timed, exit, replay, replayed, chooseMode, restart, owner, initial, saveSnapshot, restored }: PageProps & {
  game: MiniGameEdition; play: MiniPlay; timed: boolean; replayed: boolean
  owner: string; initial: MiniSnapshot; restored:boolean; saveSnapshot: (snapshot: MiniSnapshot | undefined) => boolean
  exit: () => void; replay: () => void; chooseMode: () => void; restart: () => void
}) {
  const { t } = useTranslation()
  // Обновление каталога в фоне не должно перемешивать поле в середине хода.
  const [originalGame]=useState(editionGame)
  const [game] = useState(()=>miniDifficultyGame(originalGame,initial.difficulty))
  const [round, dispatch] = useReducer(
    (state: ReturnType<typeof newMiniRound>, action: Parameters<typeof miniRoundStep>[3]) =>
      miniRoundStep(state, play, game.kind, action), initial.round,
  )
  const onNext = useCallback(() => dispatch({ type: 'next' }), [])
  const [fields, setFields] = useState<GameSnapshotFields>(initial.fields)
  const updateField = useCallback((key: string, change: (previous: unknown) => unknown) => {
    setFields(previous => ({ ...previous, [key]: change(previous[key]) }))
  }, [])
  const snapshot = useMemo(() => ({ fields, update: updateField }), [fields, updateField])
  const [timer, setTimer] = useState<MiniTimer>({ deadline:initial.deadline, pausedMs:initial.pausedMs })
  const latestSnapshot=useRef<MiniSnapshot>({...initial,...timer,notice:false,round,fields})
  latestSnapshot.current={...initial,...timer,notice:false,round,fields}
  const pauseTimer = useCallback(() => {
    const current=latestSnapshot.current
    if(current.round.done||current.deadline===null||current.pausedMs!==null)return
    const remaining=remainingMs(current)
    if(remaining<=0)return
    const paused={...current,deadline:null,pausedMs:Math.min(300000,remaining)}
    // The browser/OS may suspend immediately after this callback. Persist before
    // React's state update/commit, never depend only on a later layout effect.
    latestSnapshot.current=paused
    saveSnapshot(paused)
    setTimer({deadline:null,pausedMs:paused.pausedMs})
  },[saveSnapshot])
  const toggleTimer = useCallback(() => setTimer(previous => {
    if (previous.pausedMs !== null) return {deadline:Date.now()+previous.pausedMs,pausedMs:null}
    const remaining = remainingMs(previous)
    return remaining > 0 ? {deadline:null,pausedMs:Math.min(300000,remaining)} : previous
  }),[])
  useEffect(() => {
    if (!timed || round.done) return
    return subscribeGameBackgroundPause(pauseTimer)
  },[pauseTimer,timed,round.done])
  const [final, setFinal] = useState(false)
  const [completionFailed,setCompletionFailed]=useState(false)
  const [finishing,setFinishing]=useState(false)
  const finishMounted=useRef(true)
  const [authGeneration]=useState(getAuthSessionGeneration)
  const [authWriteMark]=useState(getSessionWriteMark)
  useLayoutEffect(()=>{finishMounted.current=true;return()=>{finishMounted.current=false}},[])
  const finishIsCurrent=()=>finishMounted.current&&buildGameOwnerKey(useAuthStore.getState())===owner&&
    getAuthSessionGeneration()===authGeneration&&getSessionWriteMark()===authWriteMark
  const terminalPersisted=useRef(false)
  useLayoutEffect(() => {
    if (!final) {
      const current={ ...initial, ...timer, notice: false, round, fields }
      const saved=saveSnapshot(current)
      terminalPersisted.current=saved&&round.done&&round.phase!=='mark'&&!!parseMiniSnapshot(current,originalGame)
    }
  }, [originalGame,fields, final, initial, round, saveSnapshot,timer])
  const completed = useRef(false)
  const [actionsRef, reveal] = useRevealGameAction()
  const { host, locked, teams, player } = miniTurn(round, play, game.kind)
  const marking = round.phase === 'mark'
  const finished = round.done && !marking && !!parseMiniSnapshot(latestSnapshot.current,originalGame)
  const title = gameActivityTitle(activity)
  const edition = gameEditionKey(activity)
  const analytics = useGameRunAnalytics({ activityId: activity.id, kind: activity.kind, source }, edition, restored,replayed)
  const hits = t('gamesStatic:miniHits', { score: formatInteger(round.hits), total: formatInteger(round.moves) })
  const label = (index: number) => t(play.mode === 'teams' ? 'gamesStatic:quizTeamName' : 'gamesStatic:playerName',
    { number: formatInteger(index + 1) })

  useEffect(() => {
    if (marking || finished || final) reveal()
  }, [marking, finished, final, reveal])

  function finish() {
    if (!finished || completed.current || !finishIsCurrent()) return
    completed.current = true
    setFinishing(true)
    const terminal=latestSnapshot.current
    const accept=()=>{
      if(!finishIsCurrent())return
      try{
        // A genuine restored terminal may not have been claimed yet. Atomically
        // compare and consume that exact active run; stale tabs/old callbacks
        // cannot create another completion after its record is gone.
        const consumed=terminalPersisted.current&&useGameProgressStore.getState().consumeMiniGameRound(
          owner,gameProgressKey(activity),edition,terminal,new Date().toISOString())
        if(consumed){
          analytics.complete({score:round.hits,total:round.moves})
          reportGameActivityEvent(activity,'complete',source)
        }else setCompletionFailed(true)
      }catch{setCompletionFailed(true)}
      finally{if(finishIsCurrent()){setFinishing(false);setFinal(true)}}
    }
    // Serialize competing web consumers where supported, then re-read the
    // persisted active run inside the store. Native writes are asynchronous;
    // this is an in-process atomic claim, not a crash-durable guarantee.
    if(Platform.OS==='web'&&typeof navigator!=='undefined'&&navigator.locks){
      void navigator.locks.request('metravel-mini-complete:'+JSON.stringify([owner,gameProgressKey(activity),edition]),accept)
        .catch(()=>{if(finishIsCurrent()){setCompletionFailed(true);setFinishing(false);setFinal(true)}})
    }else accept()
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
        <>
        {completionFailed&&<Body accessibilityRole="alert">{t('gamesStatic:miniSnapshotFailed')}</Body>}
        <GameFinale activity={activity} title={t('gamesStatic:miniFinished')} summary={hits}
          result={{ kind: 'mini-game', score: round.hits, total: round.moves, ...(game.kind === 'reveal' ? { revealDifficulty: initial.difficulty } : {}) }}
          scores={play.mode === 'together' || play.mode === 'kids' ? null : round.points} scoreLabel={play.mode === 'teams' ? 'team' : 'player'}
          nextStep={nextStep} onReplay={replay} actionsRef={actionsRef} />
        <MiniGameReview game={game} fields={fields} host={host}/>
        <MiniSourceLinks activity={activity} ids={miniGameSourceIds(game,null)}/>
        </>
      ) : (
        <>
          {game.kind==='reveal' && <Body variant="small" muted testID="mini-reveal-difficulty">{t(initial.difficulty==='easy'?'gamesStatic:miniRevealEasy':'gamesStatic:miniRevealNormal')}</Body>}
          {timed && !finished && <Countdown timer={timer} onToggle={toggleTimer} />}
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
                        {/* Once the first memory picture is revealed, this attempt's points are fixed.
                            For hosted questions the reducer closes selection on answer reveal (mark). */}
                        {!round.memoryOpened &&
                          [1, 2, 3].map(value => (
                            <Chip key={value} label={t('gamesStatic:miniBetChip',{team:formatInteger(team),value:formatInteger(value)})} selected={stake===value}
                              webPressableProps={{'aria-pressed':stake===value}}
                              testID={`mini-bet-${team}-${value}`} onPress={() => dispatch(stake === null
                                ? { type: 'bet', team, stake: value }
                                : { type:'revise',team,stake:value,attempt:round.bets[team].attempt })} />
                          ))}
                      </View>
                    )
                  })}
                </>
              )}
            </View>
          )}
          <View style={!round.ready && styles.hidden}>
            <MiniGameRuntime game={game} seed={activity.id} snapshot={snapshot} childMode={play.mode === 'kids'} memorySeed={initial.memorySeed} onComplete={() => dispatch({ type: 'complete' })}
              turn={{
                host, locked, onNext,
                onMemoryOpen:()=>dispatch({type:'memory-opened'}),
                onAnswer: correct => {
                  analytics.move()
                  dispatch({ type: 'answer', correct })
                },
              }} />
          </View>
          {round.ready && !marking && ((game.kind==='truefalse' && fields.answer!=null) || (game.kind==='estimate' && fields.answered===true)) &&
            <MiniSourceLinks activity={activity} ids={miniGameSourceIds(game,typeof fields.index==='number'?fields.index:0)}/>}
          {finished && (game.kind==='memory'||game.kind==='reveal') && play.mode!=='kids' &&
            <MiniSourceLinks activity={activity} ids={miniGameSourceIds(game,null)}/>}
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
          {finished && <View ref={actionsRef}><Button testID="mini-results" loading={finishing} label={t('gamesStatic:quizResults')} onPress={finish} /></View>}
        </>
      )}
    </GameRoundFrame>
  )
}

function playerForDisplay(moves: number, players: number, phase: string) {
  return (phase === 'feedback' ? moves - 1 : moves) % players
}

export default function MiniGamePage(props: PageProps) {
  const owner = useGameProgressOwner()
  const sessionIdentity = useGameSessionIdentity()
  const { t } = useTranslation()
  if (!owner) return <Body>{t('gamesStatic:loading')}</Body>
  return <OwnedMiniGamePage key={JSON.stringify([owner,sessionIdentity,gameProgressKey(props.activity),gameEditionKey(props.activity)])} {...props} owner={owner} />
}

function OwnedMiniGamePage(props: PageProps & {owner:string}) {
  const { activity, source, owner } = props
  const { t } = useTranslation()
  const top = useRef<ViewInstance>(null)
  const game = useMemo(() => parseMiniGameEdition(activity), [activity])
  const progressKey = gameProgressKey(activity)
  const edition = gameEditionKey(activity)
  const [initial, setInitial] = useState<MiniSnapshot | null>(() => game
    ? parseMiniSnapshot(gameRecordForEdition(useGameProgressStore.getState().byOwner[owner]?.activities[progressKey],edition).round,game) : null)
  const [restored,setRestored]=useState(!!initial)
  const [play, setPlay] = useState<MiniPlay | null>(initial?.play ?? null)
  const [settings, setSettings] = useState<GamePlaySettings>(initial && initial.play.mode !== 'teams' && initial.play.mode !== 'kids' ? initial.play : DEFAULT_GAME_PLAY)
  const [showSheet, setShowSheet] = useState(false)
  const [notice, setNotice] = useState(initial?.notice ?? false)
  const [timed, setTimed] = useState(initial?.timed ?? false)
  const [difficulty,setDifficulty]=useState<MiniDifficulty>(initial?.difficulty??'normal')
  const [run, setRun] = useState(initial ? 1 : 0)
  const [snapshotFailed,setSnapshotFailed]=useState(false)
  const mounted = useRef(true)
  useLayoutEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const [ownerGeneration]=useState(getAuthSessionGeneration)
  const [ownerWriteMark]=useState(getSessionWriteMark)
  const isCurrentOwner=useCallback(()=>mounted.current&&buildGameOwnerKey(useAuthStore.getState())===owner&&getAuthSessionGeneration()===ownerGeneration&&getSessionWriteMark()===ownerWriteMark,[owner,ownerGeneration,ownerWriteMark])
  const saveSnapshot = useCallback((value: MiniSnapshot | undefined) => {
    if (!isCurrentOwner()||!value) return false
    try{
      const saved=useGameProgressStore.getState().saveMiniGameRound(owner, progressKey, edition, value)
      setSnapshotFailed(!saved)
      return saved
    }catch{setSnapshotFailed(true);return false}
  }, [owner, progressKey, edition,isCurrentOwner])

  useEffect(() => {
    if (!run) return
    focusView(top)
    revealView(top, { block: 'start' })
  }, [run, notice, play])

  function start(next: MiniPlay, replay = false) {
    if (!isCurrentOwner()) return
    setShowSheet(false)
    if (next.mode !== 'teams' && next.mode !== 'kids') setSettings(next)
    if (!replay) trackGameOpen({ activityId: activity.id, kind: activity.kind, source }, activity.contentLocale)
    if (!game) return
    const nextNotice = activity.situations.includes('car') || next.mode === 'aloud' || next.mode === 'teams'
    const nextTimed = next.mode === 'kids' ? false : timed
    const nextSnapshot = newMiniSnapshot(game,next,nextTimed,nextNotice,replay,game.kind==='reveal'?difficulty:'normal',initial?.memorySeed??null)
    setTimed(nextTimed)
    setInitial(nextSnapshot)
    setRestored(false)
    try{useGameProgressStore.getState().saveRound(owner,progressKey,edition,nextSnapshot);setSnapshotFailed(false)}catch{setSnapshotFailed(true)}
    setPlay(next)
    setNotice(nextNotice)
    setRun(value => value + 1)
  }

  async function restart(next: MiniPlay) {
    if (await confirmAction({
      title: t('gamesStatic:restartConfirmTitle'), message: t('gamesStatic:restartConfirmMessage'),
      confirmText: t('gamesStatic:restartRound'),
    })) start(next, true)
  }

  function applyMode(next: GamePlaySettings) {
    if (!play) return initial ? void restart(next) : start(next)
    setShowSheet(false)
    if (play.mode === next.mode && (next.mode === 'together' || play.players === next.players)) return
    void restart(next)
  }

  if (!game) return <Body accessibilityRole="alert">{t('gamesStatic:loadError')}</Body>
  return (
    <View ref={top} tabIndex={-1} style={styles.group}>
      {snapshotFailed&&<Body accessibilityRole="alert">{t('gamesStatic:miniSnapshotFailed')}</Body>}
      {!play ? (
        <>
          <GameIntro activity={activity} actions={(
            <ButtonGroup style={GAME_INTRO_BUTTONS}>
              {!activity.quietMode && (
                <Button label={t('gamesStatic:howWePlay')} variant="soft" onPress={() => setShowSheet(true)} />
              )}
              {!activity.quietMode && (
                <Button label={t('gamesStatic:miniTeams')} variant="soft" testID="mini-teams"
                  onPress={() => initial ? void restart({ mode:'teams',players:2 }) : start({ mode: 'teams', players: 2 })} />
              )}
              {game.kind === 'memory' && <Button label={t('gamesStatic:miniMemoryKids')} variant="soft" testID="mini-kids"
                onPress={() => initial ? void restart({mode:'kids',players:2}) : start({mode:'kids',players:2})} />}
              {initial && <Button label={t('gamesStatic:resumeRound')} testID="mini-resume" onPress={() => {
                setPlay(initial.play)
                setRestored(true)
                setNotice(initial.notice)
                setTimed(initial.timed)
                setDifficulty(initial.difficulty)
                setRun(value=>value+1)
              }} />}
              <Button label={t(initial ? 'gamesStatic:restartRound' : game.kind === 'memory' ? 'gamesStatic:miniMemoryNormal' : 'gamesStatic:play')} testID="mini-play" onPress={() => initial ? void restart(DEFAULT_GAME_PLAY) : start(DEFAULT_GAME_PLAY)} />
            </ButtonGroup>
          )} />
          {game.kind==='reveal' && <View style={styles.row}>
            {(['normal','easy'] as const).map(level=><Chip key={level} label={t(level==='easy'?'gamesStatic:miniRevealEasy':'gamesStatic:miniRevealNormal')}
              testID={`mini-difficulty-${level}`} selected={difficulty===level}
              webPressableProps={{'aria-pressed':difficulty===level}} onPress={()=>setDifficulty(level)}/>)}
          </View>}
          {!activity.quietMode && (
            <View style={styles.group}>
              <Body muted variant="small" testID="mini-team-rules">{t('gamesStatic:miniBetHint')}</Body>
              <Chip label={t('gamesStatic:miniTimer')} testID="mini-timer" selected={timed}
                webPressableProps={{ 'aria-pressed': timed }} onPress={() => setTimed(value => !value)} />
            </View>
          )}
        </>
      ) : notice ? <GameDriverNotice onConfirm={() => {
        if (initial) {
          const next = { ...initial, notice:false, deadline:initial.timed ? Date.now()+300_000 : null }
          setInitial(next)
          saveSnapshot(next)
        }
        setNotice(false)
      }} /> : initial ? (
        <MiniRound key={run} {...props} game={game} play={play} timed={timed} initial={initial} saveSnapshot={saveSnapshot} restored={restored}
          chooseMode={() => setShowSheet(true)} replayed={initial.replayed} replay={() => start(play, true)}
          restart={() => { void restart(play) }}
          exit={() => {
            setInitial(parseMiniSnapshot(gameRecordForEdition(useGameProgressStore.getState().byOwner[owner]?.activities[progressKey],edition).round,game))
            setPlay(null)
            setRun(0)
            focusView(top)
            revealView(top, { block: 'start' })
          }} />
      ) : null}
      {showSheet && <GamePlayModeSheet visible value={settings} onClose={() => setShowSheet(false)} onApply={applyMode} />}
    </View>
  )
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  hidden: { display: 'none' },
})
