import Feather from '@expo/vector-icons/Feather'
import { useEffect, useRef, useState } from 'react'
import { Platform, StyleSheet, View, type ViewInstance } from 'react-native'

import type { ActionListSheetItem } from '@/components/ui/ActionListSheet'
import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { formatInteger } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider'
import { selectGameRecord, useGameProgressStore } from '@/stores/gameProgressStore'
import { trackGameOpen, trackGamePdfDownload, type GameSource } from '@/utils/gameAnalytics'
import { startGameFileAction } from '@/utils/games/gameFileAction'
import { focusView, revealView } from '@/utils/viewFocus'
import GameIntro, { GAME_INTRO_BUTTONS } from './GameIntro'
import { GameDriverNotice, GamePlayModeSheet } from './GamePlayModeSheet'
import GamesPdfButton from './GamesPdfButton'
import type { GameIconName } from './GamesUi'
import RoadQuizScreen from './RoadQuizScreen'
import WalkDeckRound from './WalkDeckRound'
import { gameEditionKey, gameProgressKey, type GameActivity } from './gameActivity'
import { reportGameActivityEvent } from './gameActivityApi'
import type { GameNextStep } from './gameNextStep'
import { DEFAULT_GAME_PLAY, type GamePlaySettings } from './gamePlayMode'
import { useGameProgressOwner } from './useGameProgressOwner'

const { radii, spacing } = DESIGN_TOKENS
/** «Продолжаем с вопроса N» видна 4 секунды (`games-round.md` → 6). */
const RESUME_NOTE_MS = 4000

/**
 * Сохранённый раунд этой редакции: викторина — номер вопроса, колода — что раунд открыт.
 * `null` — начинать с описания занятия.
 */
export function savedGameRound(activity: GameActivity, record: { edition: string; round?: unknown; view?: string } | undefined) {
  if (!record || record.edition !== gameEditionKey(activity)) return null
  if (activity.kind === 'deck') return record.view === 'round' ? { question: null } : null
  const index = (record.round as { index?: unknown } | undefined)?.index
  return typeof index === 'number' && Number.isInteger(index) && index >= 0 ? { question: index + 1 } : null
}

/**
 * Викторина или колода на странице занятия (#4272): описание до старта и раунд. Начатый раунд
 * открывается сразу на сохранённом месте; «✕» возвращает к описанию без подтверждения.
 */
export default function GamePlayPage({ activity, source, nextStep }: {
  activity: GameActivity; source: GameSource; nextStep: GameNextStep | null
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const owner = useGameProgressOwner()
  const [view, setView] = useState<'intro' | 'round'>('intro')
  const [resumeQuestion, setResumeQuestion] = useState<number | null>(null)
  const [play, setPlay] = useState<GamePlaySettings>(DEFAULT_GAME_PLAY)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [noticeShown, setNoticeShown] = useState(false)
  const topRef = useRef<ViewInstance>(null)
  const isQuiz = activity.kind === 'quiz'
  const progressKey = gameProgressKey(activity)
  const edition = gameEditionKey(activity)
  // Игру в машине ведёт пассажир; «Ведущий читает вслух» — тоже с предупреждением (`games-round.md` → 2).
  const needsNotice = activity.situations.includes('car') || play.mode === 'aloud'
  const isRoadDeck = activity.kind === 'deck' && activity.situations.includes('car')
  const pendingDeckStart = useRef(false)

  // Место в раунде читается после гидрации стора: сервер и первый рендер видят описание.
  // Один раз на показ страницы: уточнение записи каталогом не возвращает в раунд того, кто ушёл к описанию.
  const restored = useRef(false)
  useEffect(() => {
    if (!owner || restored.current) return
    restored.current = true
    const saved = savedGameRound(activity, selectGameRecord(owner, progressKey)(useGameProgressStore.getState()))
    if (!saved) return
    setView('round')
    // Existing quiz resume semantics are unchanged. A road deck can be reopened
    // after navigation or a prior app version that persisted the round before
    // acknowledgement: always ask before showing a shuffled passenger card.
    setNoticeShown(!isRoadDeck)
    setResumeQuestion(saved.question)
  }, [owner, activity, progressKey, isRoadDeck])

  useEffect(() => {
    if (resumeQuestion === null) return
    const timer = setTimeout(() => setResumeQuestion(null), RESUME_NOTE_MS)
    return () => clearTimeout(timer)
  }, [resumeQuestion])

  function recordDeckStart() {
    if (owner) useGameProgressStore.getState().saveDeckView(owner, progressKey, edition, 'round')
    trackGameOpen({ activityId: activity.id, kind: 'deck', source }, activity.contentLocale)
  }

  function confirmNotice() {
    if (pendingDeckStart.current) {
      pendingDeckStart.current = false
      recordDeckStart()
    }
    setNoticeShown(true)
  }

  function show(next: 'intro' | 'round') {
    if (activity.kind === 'deck') {
      if (next === 'intro') {
        pendingDeckStart.current = false
        if (owner) useGameProgressStore.getState().saveDeckView(owner, progressKey, edition, 'description')
      } else if (isRoadDeck && !noticeShown) {
        // Do not persist a started round before the passenger safety gate.
        pendingDeckStart.current = true
      } else {
        recordDeckStart()
      }
    }
    if (next === 'intro') setNoticeShown(false)
    setResumeQuestion(null)
    setView(next)
    revealView(topRef, { block: 'start' })
    focusView(topRef, { preventScroll: true })
  }

  const printUrl = activity.printUrl
  const menu: ActionListSheetItem[] = [
    ...(isQuiz ? [{ key: 'how', label: t('gamesStatic:howWePlay'), icon: 'users' as const, onPress: () => setSheetOpen(true) }] : []),
    ...(printUrl ? [{
      // Native print remains on the intro via GamesPdfButton. This action opens Share.
      key: 'print',
      label: Platform.OS === 'web' ? t('gamesStatic:printAction') : t('gamesStatic:pdfShareNative'),
      icon: Platform.OS === 'web' ? 'printer' as const : 'share' as const,
      onPress: () => {
        void startGameFileAction(printUrl).then(started => {
          if (started) trackGamePdfDownload({ activityId: activity.id, kind: activity.kind, source }, 'deck')
        })
      },
    }] : []),
  ]
  const onComplete = () => reportGameActivityEvent(activity, 'complete', source)

  return (
    <View ref={topRef} tabIndex={-1} style={styles.page}>
      {view === 'intro' ? (
        <>
          <GameIntro activity={activity} actions={(
            <>
              <ButtonGroup style={GAME_INTRO_BUTTONS}>
                {isQuiz && (
                  <Button
                    label={t('gamesStatic:howWePlay')}
                    variant="soft"
                    icon={<Feather name="sliders" size={16} color={colors.primaryText} aria-hidden />}
                    onPress={() => setSheetOpen(true)}
                  />
                )}
                <Button
                  label={t('gamesStatic:play')}
                  icon={<Feather name="play" size={16} color={colors.textOnPrimary} aria-hidden />}
                  onPress={() => show('round')}
                />
              </ButtonGroup>
              {printUrl && (
                <GamesPdfButton
                  url={printUrl}
                  documentTitle={activity.title}
                  label={t('gamesStatic:printAction')}
                  variant="ghost"
                  analytics={{ activityId: activity.id, kind: activity.kind, source, asset: 'deck' }}
                />
              )}
            </>
          )} />
          <GameHowItGoes kind={isQuiz ? 'quiz' : 'deck'} />
        </>
      ) : (
        <>
          {resumeQuestion !== null && (
            <Body variant="small" muted aria-live="polite">
              {t('gamesStatic:resumeFrom', { number: formatInteger(resumeQuestion) })}
            </Body>
          )}
          {needsNotice && !noticeShown ? <GameDriverNotice onConfirm={confirmNotice} passengerOnly={isRoadDeck} /> : isQuiz ? (
            <RoadQuizScreen quiz={activity} source={source} play={play} nextStep={nextStep}
              onExit={() => show('intro')} menu={menu} onComplete={onComplete} />
          ) : (
            <WalkDeckRound deck={activity} source={source} nextStep={nextStep}
              onExit={() => show('intro')} menu={menu} onComplete={onComplete} />
          )}
        </>
      )}
      {sheetOpen && (
        <GamePlayModeSheet
          visible
          value={play}
          onClose={() => setSheetOpen(false)}
          onApply={next => {
            setSheetOpen(false)
            setPlay(next)
            setNoticeShown(false)
            if (view === 'intro') show('round')
          }}
        />
      )}
    </View>
  )
}

// The web i18n compiler turns label keys into translation tokens (objects).
// Step identity must not use a label key, or React sees duplicate [object Object] keys.
const HOW_IT_GOES: Record<'quiz' | 'deck', { id: string; icon: GameIconName; labelKey: string }[]> = {
  quiz: [
    { id: 'mode', icon: 'users', labelKey: 'gamesStatic:quizStepMode' },
    { id: 'answer', icon: 'message-circle', labelKey: 'gamesStatic:quizStepAnswer' },
    { id: 'score', icon: 'award', labelKey: 'gamesStatic:quizStepScore' },
  ],
  deck: [
    { id: 'card', icon: 'layers', labelKey: 'gamesStatic:deckStepCard' },
    { id: 'skip', icon: 'skip-forward', labelKey: 'gamesStatic:deckStepSkip' },
    { id: 'finale', icon: 'flag', labelKey: 'gamesStatic:deckStepFinale' },
  ],
}

/**
 * «Как проходит игра» под шапкой (#4410): три шага механики раунда, чтобы страница до старта
 * объясняла игру, а не стояла пустой. Тексты — про механику сайта, верные для любой игры вида.
 */
function GameHowItGoes({ kind }: { kind: 'quiz' | 'deck' }) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  return (
    <View style={styles.how} testID="game-how-it-goes">
      <Heading level={2} style={styles.howTitle}>{t('gamesStatic:howItGoes')}</Heading>
      {HOW_IT_GOES[kind].map(step => (
        <View key={step.id} style={styles.step}>
          <View style={[styles.stepIcon, { backgroundColor: colors.primaryLight }]}>
            <Feather name={step.icon} size={16} color={colors.primaryText} aria-hidden />
          </View>
          <Body style={styles.stepText}>{t(step.labelKey)}</Body>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  page: { gap: spacing.md },
  how: { gap: spacing.sm, paddingHorizontal: spacing.xs },
  howTitle: { fontSize: 17, lineHeight: 22 },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  stepIcon: { width: 32, height: 32, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  stepText: { flex: 1, minWidth: 0, paddingTop: 4 },
})
