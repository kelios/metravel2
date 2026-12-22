import Feather from '@expo/vector-icons/Feather'
import type { Href } from 'expo-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions, type ViewInstance } from 'react-native'

import type { ActionListSheetItem } from '@/components/ui/ActionListSheet'
import Button from '@/components/ui/Button'
import ImageCardMedia from '@/components/ui/ImageCardMedia'
import LinkPressable from '@/components/ui/LinkPressable'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { formatInteger } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider'
import { confirmAction } from '@/utils/confirmAction'
import { trackGameOpen, type GameSource } from '@/utils/gameAnalytics'
import { focusView } from '@/utils/viewFocus'
import { webAccessibilityProps } from '@/utils/webProps'
import GameFinale from './GameFinale'
import { GamePassPhoneSplash, GamePlayerBadge } from './GamePlayModeSheet'
import GameRoundFrame from './GameRoundFrame'
import { gameEditionKey, gameProgressKey, gameTwinKey, type GameActivity } from './gameActivity'
import type { GameNextStep } from './gameNextStep'
import { DEFAULT_GAME_PLAY, playerForQuestion, type GamePlaySettings } from './gamePlayMode'
import type { QuizLevel, QuizQuestion } from './gamesMedia'
import { advanceQuizRound, answerQuizQuestion, initialQuizRound, newQuizOrder, orderedQuizQuestions, readQuizOrder, restoreQuizRound, type QuizRoundState } from './quizRound'
import { useGameProgressOwner } from './useGameProgressOwner'
import { useGameRunAnalytics } from './useGameRunAnalytics'
import { useGameSession } from './useGameSession'
import { useRoadQuiz } from './useGameActivities'
import { useRevealGameAction } from './useRevealGameAction'

const { radii, spacing } = DESIGN_TOKENS
/** Вариант ответа — строка-карточка не ниже 48 px (`games-round.md` → 8, #4410). */
const CHOICE_MIN_HEIGHT = 48
/** Ширина, с которой вопрос набирается 28 px вместо 24 px. */
const WIDE_PHONE = 430
/** С этой ширины действия раунда — компактные кнопки слева, а не во всю ширину колонки. */
const WIDE_LAYOUT = 768
const TEXT_STEP = 1.2

export type QuizRoundProps = {
  quiz: GameActivity
  source?: GameSource
  play?: GamePlaySettings
  nextStep?: GameNextStep | null
  /** «✕»: к описанию занятия. */
  onExit?: () => void
  /** Пункты меню страницы («Как играем», «Распечатать»); раунд добавляет свои. */
  menu?: ActionListSheetItem[]
  /** Раунд дошёл до итога: счётчик завершений страницы. */
  onComplete?: () => void
}

function AnsweredChoice({ label, locale, correct, chosen, size }: {
  label: string; locale: string; correct: boolean; chosen: boolean; size: number
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const tone = correct
    ? { backgroundColor: colors.successSoft, borderColor: colors.success }
    : chosen ? { backgroundColor: colors.dangerSoft, borderColor: colors.danger } : { backgroundColor: colors.surface, borderColor: colors.border }
  const marks = [chosen && t('gamesStatic:quizYourAnswer'), correct && t('gamesStatic:quizRightAnswer')].filter(Boolean).join(' · ')

  return (
    <View {...(Platform.OS === 'web' ? { role: 'listitem' as const } : {})} style={[styles.choice, tone]}>
      {correct || chosen
        ? <Feather name={correct ? 'check-circle' : 'x-circle'} size={20} color={correct ? colors.success : colors.danger} aria-hidden />
        : <View aria-hidden style={[styles.choiceMark, { borderColor: colors.borderStrong }]} />}
      <View style={styles.answeredText}>
        <Body color={colors.text} lang={locale} style={[styles.answeredLabel, { fontSize: size, lineHeight: Math.round(size * 1.35) }]}>{label}</Body>
        {marks ? <Body variant="small" color={colors.text}>{marks}</Body> : null}
      </View>
    </View>
  )
}

/** Вариант ответа до ответа: строка-карточка во всю ширину, текст слева (#4410). */
function QuizChoice({ label, size, onPress }: { label: string; size: number; onPress: () => void }) {
  const colors = useThemedColors()
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
        styles.choice,
        {
          borderColor: hovered || pressed ? colors.primary : colors.border,
          backgroundColor: pressed ? colors.primaryLight : colors.surface,
        },
      ]}
    >
      <View aria-hidden style={[styles.choiceMark, { borderColor: colors.borderStrong }]} />
      <Text style={[styles.choiceLabel, { color: colors.text, fontSize: size, lineHeight: Math.round(size * 1.35) }]}>{label}</Text>
    </Pressable>
  )
}

const LEVEL_LABEL = {
  'age-8-10': 'gamesStatic:quizLevel8To10',
  'age-11-14': 'gamesStatic:quizLevel11To14',
  adult: 'gamesStatic:quizLevelAdult',
} as const

function QuizRound({ quiz, title, pool, levels, locale, source, owner, play, nextStep, onExit, menu, onComplete }: Required<Omit<QuizRoundProps, 'quiz'>> & {
  quiz: GameActivity; title: string; pool: QuizQuestion[]; levels: readonly QuizLevel[] | undefined; locale: string; owner: string
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const { width } = useWindowDimensions()
  const edition = gameEditionKey(quiz)
  const [round, setRound, recordCompletion] = useGameSession<QuizRoundState>(
    { owner, key: gameProgressKey(quiz), edition },
    stored => {
      if (!levels) return restoreQuizRound(stored, pool)
      const order = readQuizOrder(stored, levels)
      if (!order) return null
      const progress = restoreQuizRound(stored, orderedQuizQuestions(pool, order))
      return progress ? { ...progress, order } : null
    },
    () => initialQuizRound,
  )
  const questionRef = useRef<ViewInstance>(null)
  const [actionRef, revealAction] = useRevealGameAction()
  const analytics = useGameRunAnalytics({ activityId: quiz.id, kind: 'quiz', source }, edition, round.index > 0 || round.answer !== null)
  const questions = useMemo(() => round.order ? orderedQuizQuestions(pool, round.order) : pool, [pool, round.order])
  const teamMode = Boolean(levels && play.mode === 'aloud')
  const scoreCount = play.players
  // Режимы нескольких игроков живут только в этом раунде на устройстве.
  const [scores, setScores] = useState<number[]>(() => Array.from({ length: scoreCount }, () => 0))
  const [readyFor, setReadyFor] = useState(-1)
  const [choicesShown, setChoicesShown] = useState(false)
  const [marked, setMarked] = useState<number[]>([])
  const [large, setLarge] = useState(false)
  const question = questions[round.index]
  const answered = round.answer !== null
  const correct = question?.correctChoiceId === round.answer
  const aloud = play.mode === 'aloud'
  const scale = large ? TEXT_STEP : 1
  const promptSize = (aloud ? 32 : width >= WIDE_PHONE ? 28 : 24) * scale
  const player = playerForQuestion(round.index, play.players)
  // Главное действие на телефоне — во всю ширину под пальцем, на широком экране — компактное слева.
  const action = width >= WIDE_LAYOUT ? styles.actionWide : null

  function answer(choiceId: string) {
    if (!question || answered) return
    focusView(questionRef)
    analytics.move()
    if (play.mode === 'pass' && choiceId === question.correctChoiceId) {
      setScores(current => current.map((score, index) => (index === player ? score + 1 : score)))
    }
    setRound(current => current.index === round.index ? answerQuizQuestion(current, question, choiceId) : current)
    revealAction()
  }

  function next() {
    if (!answered) return
    focusView(questionRef)
    analytics.move()
    if (aloud) setScores(current => current.map((score, index) => (marked.includes(index) ? score + 1 : score)))
    setMarked([])
    setChoicesShown(false)
    if (answered && round.index + 1 === questions.length) {
      analytics.complete(aloud ? {} : { score: round.score, total: questions.length })
      // У «Ведущего» общий счёт ничего не значит: очки — у игроков.
      recordCompletion(aloud ? null : round.score)
      onComplete()
    }
    setRound(advanceQuizRound)
    revealAction()
  }

  function replay(changeLevel = false) {
    focusView(questionRef)
    analytics.restart()
    setScores(Array.from({ length: scoreCount }, () => 0))
    setReadyFor(-1)
    setMarked([])
    setChoicesShown(false)
    setRound(previous => previous.order && !changeLevel
      ? { ...initialQuizRound, order: newQuizOrder(previous.order.level) }
      : initialQuizRound)
  }

  // #4297: сброс начатого раунда стирает прогресс — только после согласия.
  async function restart(changeLevel = false) {
    const confirmed = await confirmAction({
      title: t('gamesStatic:restartConfirmTitle'),
      message: t('gamesStatic:restartConfirmMessage'),
      confirmText: t('gamesStatic:restartRound'),
    })
    if (confirmed) replay(changeLevel)
  }

  const roundMenu: ActionListSheetItem[] = [
    ...menu,
    { key: 'text-size', label: t('gamesStatic:textSize'), icon: 'type', onPress: () => setLarge(value => !value) },
    ...(round.order
      ? [{ key: 'quiz-level', label: t('gamesStatic:quizChooseLevel'), icon: 'layers' as const,
        onPress: () => { if (round.index || answered) void restart(true); else replay(true) } }]
      : []),
    ...(round.index > 0 || answered
      ? [{ key: 'restart', label: t('gamesStatic:restartRound'), icon: 'rotate-ccw' as const, destructive: true, onPress: () => { void restart() } }]
      : []),
  ]
  const progressLabel = question
    ? t('gamesStatic:quizProgress', { current: formatInteger(round.index + 1), total: formatInteger(questions.length) })
    : t('gamesStatic:quizFinished')
  const splash = play.mode === 'pass' && question && !answered && readyFor !== round.index
  const several = play.mode !== 'together'

  if (levels && !round.order) {
    return (
      <GameRoundFrame title={title} titleLang={locale} progress={0} progressLabel={t('gamesStatic:quizChooseLevel')}
        onExit={onExit} menu={roundMenu}>
        <View style={styles.group}>
          <Heading level={2}>{t('gamesStatic:quizChooseLevel')}</Heading>
          <View style={styles.chips}>
            {levels.map(level => (
              <Button key={level} label={t(LEVEL_LABEL[level])}
                onPress={() => setRound(() => ({ ...initialQuizRound, order: newQuizOrder(level) }))} />
            ))}
          </View>
        </View>
      </GameRoundFrame>
    )
  }

  return (
    <GameRoundFrame
      title={title}
      titleLang={locale}
      progress={(round.index + Number(answered)) / questions.length}
      progressLabel={progressLabel}
      onExit={onExit}
      menu={roundMenu}
    >
      {/* #4133: оговорка о языке вопросов стоит только у викторины о Польше. */}
      {gameTwinKey(quiz) === 'quiz:poland' && <Body muted>{t('gamesStatic:quizNote')}</Body>}
      <View ref={questionRef} tabIndex={-1} style={styles.round}>
        {!question ? (
          <GameFinale
            activity={quiz}
            title={t('gamesStatic:quizFinished')}
            summary={aloud ? '' : t('gamesStatic:quizScore', { score: formatInteger(round.score), total: formatInteger(questions.length) })}
            result={{ kind: 'quiz', score: aloud ? Math.max(0, ...scores) : round.score, total: questions.length }}
            scores={several ? scores : null}
            scoreLabel={teamMode ? 'team' : 'player'}
            nextStep={nextStep}
            onReplay={() => replay()}
            actionsRef={actionRef}
          />
        ) : splash ? (
          <GamePassPhoneSplash player={player} onReady={() => { setReadyFor(round.index); focusView(questionRef) }} />
        ) : (
          <>
            <View aria-live="polite" style={styles.group}>
              {play.mode === 'pass' && <GamePlayerBadge player={player} />}
              <Heading level={2} lang={locale} style={{ fontSize: promptSize, lineHeight: Math.round(promptSize * 1.25) }}>
                {question.prompt}
              </Heading>
            </View>
            {question.photo && (
              <ImageCardMedia src={question.photo.url} alt={question.photo.alt} width="100%"
                height={Math.min(290, Math.round(width * 0.53))} fit="contain" borderRadius={radii.md}
                loading="eager" />
            )}
            {aloud && !answered && !choicesShown ? (
              <Button label={t('gamesStatic:showChoices')} variant="soft" style={action} onPress={() => setChoicesShown(true)} />
            ) : (
              <>
                <View {...webAccessibilityProps(answered || aloud ? { role: 'list' } : { lang: locale, role: 'group' })} style={styles.choices}>
                  {question.choices.map(choice => answered || aloud ? (
                    // #4297: после ответа варианты — подписанный итог, а не выключенные кнопки.
                    <AnsweredChoice
                      key={choice.id}
                      label={choice.label}
                      locale={locale}
                      correct={answered && choice.id === question.correctChoiceId}
                      chosen={answered && !aloud && choice.id === round.answer}
                      size={17 * scale}
                    />
                  ) : (
                    <QuizChoice key={choice.id} label={choice.label} size={17 * scale} onPress={() => answer(choice.id)} />
                  ))}
                </View>
                {aloud && !answered && (
                  <Button label={t('gamesStatic:showAnswer')} style={action} onPress={() => answer(question.correctChoiceId)} />
                )}
              </>
            )}
            <View aria-live="polite">
              {answered && (
                <View style={[styles.feedback, { backgroundColor: aloud || correct ? colors.successSoft : colors.dangerSoft }]}>
                  {!aloud && (
                    <View style={styles.feedbackHeading}>
                      <Feather name={correct ? 'check' : 'x'} size={20} color={correct ? colors.success : colors.danger} aria-hidden />
                      <Heading level={3} style={styles.flexText}>
                        {correct ? t('gamesStatic:quizCorrect') : t('gamesStatic:quizIncorrect')}
                      </Heading>
                    </View>
                  )}
                  <Body variant="strong">
                    {t('gamesStatic:quizCorrectAnswer')}{' '}
                    <Body lang={locale} variant="strong">{question.choices.find(choice => choice.id === question.correctChoiceId)?.label}</Body>
                  </Body>
                  <Body lang={locale} style={{ fontSize: 15 * scale, lineHeight: Math.round(15 * scale * 1.45) }}>{question.explanation}</Body>
                  {question.followUp && (
                    <LinkPressable href={question.followUp.href as Href} style={styles.followUp}>
                      <Body variant="strong" color={colors.primaryText}>{question.followUp.kind === 'quest'
                        ? t('gamesStatic:quizOpenQuest') : t('gamesStatic:quizReadArticle')}</Body>
                    </LinkPressable>
                  )}
                </View>
              )}
            </View>
            {aloud && answered && (
              <View style={styles.group}>
                <Heading level={3}>{t('gamesStatic:whoCorrect')}</Heading>
                <View style={styles.chips}>
                  {scores.map((_, index) => {
                    const selected = marked.includes(index)
                    return (
                      <Button
                        key={index}
                        label={t(teamMode ? 'gamesStatic:quizTeamName' : 'gamesStatic:playerName', { number: formatInteger(index + 1) })}
                        variant={selected ? 'primary' : 'soft'}
                        size="sm"
                        icon={selected ? <Feather name="check" size={16} color={colors.textOnPrimary} aria-hidden /> : undefined}
                        accessibilityHint={selected ? t('gamesStatic:quizRightAnswer') : undefined}
                        onPress={() => setMarked(current => current.includes(index) ? current.filter(item => item !== index) : [...current, index])}
                      />
                    )
                  })}
                </View>
              </View>
            )}
            {answered && (
              <View ref={actionRef}>
                <Button
                  label={round.index + 1 === questions.length ? t('gamesStatic:quizResults') : t('gamesStatic:quizNext')}
                  onPress={next}
                  style={action}
                />
              </View>
            )}
          </>
        )}
      </View>
    </GameRoundFrame>
  )
}

/** Содержание викторины и владелец прогресса; раунд монтируется, когда есть оба. */
export default function RoadQuizScreen({ quiz, source = 'direct', play = DEFAULT_GAME_PLAY, nextStep = null, onExit = () => undefined, menu = [], onComplete = () => undefined }: QuizRoundProps) {
  const { t } = useTranslation()
  const { data, isError, isFetching, refetch } = useRoadQuiz(quiz)
  const owner = useGameProgressOwner()
  const contentLocale = data?.locale
  useEffect(() => {
    if (contentLocale) trackGameOpen({ activityId: quiz.id, kind: 'quiz', source }, contentLocale)
  }, [contentLocale, quiz.id, source])

  if (data && owner) {
    return (
      <QuizRound
        // Новая редакция или другой набор игроков — новый раунд в памяти; прогресс стора остаётся.
        key={`${gameEditionKey(quiz)}:${play.mode}:${play.players}`}
        quiz={quiz} title={data.title} pool={data.questions} levels={data.levels} locale={data.locale}
        source={source} owner={owner} play={play} nextStep={nextStep} onExit={onExit} menu={menu} onComplete={onComplete}
      />
    )
  }

  return isError && !data ? (
    <View style={styles.group}>
      <Body accessibilityRole="alert">{t('gamesStatic:quizLoadError')}</Body>
      <Button label={t('gamesStatic:retry')} variant="soft" size="sm" loading={isFetching} onPress={() => { void refetch() }} style={styles.start} />
    </View>
  ) : <Body aria-live="polite">{t('gamesStatic:quizLoading')}</Body>
}

const styles = StyleSheet.create({
  group: { gap: spacing.xs },
  round: { gap: spacing.md },
  start: { alignSelf: 'flex-start' },
  actionWide: { alignSelf: 'flex-start', minWidth: 220 },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: CHOICE_MIN_HEIGHT,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  choiceMark: { width: 20, height: 20, borderRadius: radii.pill, borderWidth: 2, flexShrink: 0 },
  choiceLabel: { flex: 1, minWidth: 0, textAlign: 'left', fontWeight: '500' },
  followUp: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  answeredText: { flex: 1, minWidth: 0 },
  answeredLabel: { textAlign: 'left', fontWeight: '500' },
  choices: { gap: spacing.sm },
  feedback: { gap: spacing.xs, padding: spacing.md, borderRadius: radii.md },
  feedbackHeading: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  flexText: { flexShrink: 1 },
})
