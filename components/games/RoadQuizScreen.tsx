import Feather from '@expo/vector-icons/Feather'
import { useEffect, useRef, useState } from 'react'
import { StyleSheet, View, type ViewInstance } from 'react-native'

import Button from '@/components/ui/Button'
import LinkPressable from '@/components/ui/LinkPressable'
import { Body, Eyebrow, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { formatInteger } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider'
import { confirmAction } from '@/utils/confirmAction'
import { gameEntrySource, trackGameOpen, type GameSource } from '@/utils/gameAnalytics'
import { focusView } from '@/utils/viewFocus'
import { webAccessibilityProps } from '@/utils/webProps'
import { gameEditionKey, gameProgressKey, gameTwinKey, type GameActivity } from './gameActivity'
import type { QuizQuestion } from './gamesMedia'
import { advanceQuizRound, answerQuizQuestion, initialQuizRound, restoreQuizRound } from './quizRound'

import { useGameProgressOwner } from './useGameProgressOwner'
import { useGameRunAnalytics } from './useGameRunAnalytics'
import { useGameSession } from './useGameSession'
import { useRoadQuiz } from './useGameActivities'
import { useRevealGameAction } from './useRevealGameAction'

const { radii, spacing, touchTarget } = DESIGN_TOKENS

function QuizRound({ quiz, questions, locale, source, owner }: {
  quiz: GameActivity; questions: QuizQuestion[]; locale: string; source: GameSource; owner: string
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const edition = gameEditionKey(quiz)
  const [round, setRound, recordCompletion] = useGameSession(
    { owner, key: gameProgressKey(quiz), edition },
    stored => restoreQuizRound(stored, questions),
    () => initialQuizRound,
  )
  const questionRef = useRef<ViewInstance>(null)
  const [actionRef, revealAction] = useRevealGameAction()
  const analytics = useGameRunAnalytics(
    { activityId: quiz.id, kind: 'quiz', source },
    edition,
    round.index > 0 || round.answer !== null,
  )
  const question = questions[round.index]
  const answered = round.answer !== null
  const correct = question?.correctChoiceId === round.answer
  const progress = (round.index + Number(answered)) / questions.length

  function answer(choiceId: string) {
    if (!question || answered) return
    focusView(questionRef)
    analytics.move()
    setRound(current => current.index === round.index ? answerQuizQuestion(current, question, choiceId) : current)
    revealAction()
  }

  function next() {
    focusView(questionRef)
    analytics.move()
    if (answered && round.index + 1 === questions.length) {
      analytics.complete({ score: round.score, total: questions.length })
      recordCompletion(round.score)
    }
    setRound(advanceQuizRound)
    revealAction()
  }

  function replay() {
    focusView(questionRef)
    analytics.restart()
    setRound(() => initialQuizRound)
  }

  // #4297: сброс начатого раунда стирает прогресс — только после согласия.
  async function restart() {
    const confirmed = await confirmAction({
      title: t('gamesStatic:restartConfirmTitle'),
      message: t('gamesStatic:restartConfirmMessage'),
      confirmText: t('gamesStatic:restartRound'),
    })
    if (confirmed) replay()
  }

  return (
    <View ref={questionRef} tabIndex={-1} style={styles.round}>
      <View aria-hidden style={[styles.progressTrack, { backgroundColor: colors.primarySoft }]}>
        <View style={[styles.progressFill, { width: `${progress * 100}%`, backgroundColor: colors.primaryDark }]} />
      </View>
      <View aria-live="polite">
        {question ? (
          <View style={styles.group}>
            <Body variant="small" color={colors.primaryText}>{t('gamesStatic:quizProgress', {
              current: formatInteger(round.index + 1), total: formatInteger(questions.length),
            })}</Body>
            <Heading level={2} lang={locale}>{question.prompt}</Heading>
          </View>
        ) : (
          <View style={[styles.result, { backgroundColor: colors.primarySoft }]}>
            <Feather name="award" size={36} color={colors.primaryDark} aria-hidden />
            <Heading level={2} align="center">{t('gamesStatic:quizFinished')}</Heading>
            <Body variant="large" align="center">{t('gamesStatic:quizScore', {
              score: formatInteger(round.score), total: formatInteger(questions.length),
            })}</Body>
          </View>
        )}
      </View>
      {question ? (
        <>
          <View {...webAccessibilityProps(answered ? { role: 'list' } : { lang: locale, role: 'group' })} style={styles.group}>
            {question.choices.map(choice => answered ? (
              // #4297: после ответа варианты — подписанный итог, а не выключенные кнопки:
              // `disabled` у Button даёт opacity 0.5, и верный ответ терял контраст.
              <AnsweredChoice
                key={choice.id}
                label={choice.label}
                locale={locale}
                correct={choice.id === question.correctChoiceId}
                chosen={choice.id === round.answer}
              />
            ) : (
              <Button
                key={choice.id}
                label={choice.label}
                variant="outline"
                style={styles.choice}
                labelStyle={styles.choiceLabel}
                onPress={() => answer(choice.id)}
              />
            ))}
          </View>
          <View aria-live="polite">
            {answered && (
              <View style={[styles.feedback, { backgroundColor: correct ? colors.successSoft : colors.dangerSoft }]}>
                <View style={styles.feedbackHeading}>
                  <Feather name={correct ? 'check-circle' : 'info'} size={20}
                    color={correct ? colors.success : colors.danger} aria-hidden />
                  <Heading level={3} style={styles.feedbackTitle}>
                    {correct ? t('gamesStatic:quizCorrect') : t('gamesStatic:quizIncorrect')}
                  </Heading>
                </View>
                <Body variant="strong">
                  {t('gamesStatic:quizCorrectAnswer')}{' '}
                  <Body lang={locale} variant="strong">{question.choices.find(choice => choice.id === question.correctChoiceId)?.label}</Body>
                </Body>
                <Body lang={locale}>{question.explanation}</Body>
              </View>
            )}
          </View>
          {answered && (
            <View ref={actionRef}>
              <Button
                label={round.index + 1 === questions.length ? t('gamesStatic:quizResults') : t('gamesStatic:quizNext')}
                onPress={next}
              />
            </View>
          )}
          {(round.index > 0 || answered) && (
            <Button label={t('gamesStatic:restartRound')} variant="ghost" onPress={() => { void restart() }} />
          )}
        </>
      ) : (
        <View ref={actionRef}>
          <Button label={t('gamesStatic:replay')} onPress={replay} />
        </View>
      )}
    </View>
  )
}

function AnsweredChoice({ label, locale, correct, chosen }: { label: string; locale: string; correct: boolean; chosen: boolean }) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const tone = correct
    ? { backgroundColor: colors.successSoft, borderColor: colors.success }
    : chosen ? { backgroundColor: colors.dangerSoft, borderColor: colors.danger } : { backgroundColor: colors.surface, borderColor: colors.border }
  const marks = [chosen && t('gamesStatic:quizYourAnswer'), correct && t('gamesStatic:quizRightAnswer')].filter(Boolean).join(' · ')

  return (
    <View {...webAccessibilityProps({ role: 'listitem' })} style={[styles.answered, tone]}>
      {(correct || chosen) && (
        <Feather name={correct ? 'check-circle' : 'x-circle'} size={20} color={correct ? colors.success : colors.danger} aria-hidden />
      )}
      <View style={styles.answeredText}>
        <Body variant="strong" color={colors.text} lang={locale}>{label}</Body>
        {marks ? <Body variant="small" color={colors.text}>{marks}</Body> : null}
      </View>
    </View>
  )
}

function QuizSession({ quiz }: { quiz: GameActivity }) {
  const { t } = useTranslation()
  const { data, isError, isFetching, refetch } = useRoadQuiz(quiz)
  const owner = useGameProgressOwner()
  // Экран викторины монтируется после гидратации: referrer читается уже в браузере.
  const [source] = useState(gameEntrySource)
  const contentLocale = data?.locale
  useEffect(() => {
    if (contentLocale) trackGameOpen({ activityId: quiz.id, kind: 'quiz', source }, contentLocale)
  }, [contentLocale, quiz.id, source])

  if (data) {
    return (
      <>
        <Heading level={1} lang={data.locale}>{data.title}</Heading>
        {/* #4133: оговорка о языке вопросов стоит только у викторины о Польше. */}
        {gameTwinKey(quiz) === 'quiz:poland' && <Body muted>{t('gamesStatic:quizNote')}</Body>}
        {/* Раунд ждёт владельца прогресса: на native — гидрации стора, на web — монтирования. */}
        {owner
          ? <QuizRound key={gameEditionKey(quiz)} quiz={quiz} questions={data.questions} locale={data.locale} source={source} owner={owner} />
          : <Body aria-live="polite">{t('gamesStatic:quizLoading')}</Body>}
      </>
    )
  }

  return (
    <>
      <Heading level={1}>{t('gamesStatic:quizTitle')}</Heading>
      {isError ? (
        <>
          <Body accessibilityRole="alert">{t('gamesStatic:quizLoadError')}</Body>
          <Button label={t('gamesStatic:retry')} loading={isFetching} onPress={() => { void refetch() }} />
        </>
      ) : <Body aria-live="polite">{t('gamesStatic:quizLoading')}</Body>}
    </>
  )
}

export default function RoadQuizScreen({ quiz }: { quiz: GameActivity | undefined }) {
  const { t } = useTranslation()
  const colors = useThemedColors()

  return (
    <View style={styles.group}>
      <LinkPressable href="/games" style={styles.back}>
        <Feather name="arrow-left" size={18} color={colors.primaryDark} aria-hidden />
        <Body variant="strong" color={colors.primaryText} style={styles.feedbackTitle}>
          {t('gamesStatic:quizBack')}
        </Body>
      </LinkPressable>
      <View style={[styles.panel, { borderColor: colors.border, backgroundColor: colors.surface }]}>
        <Eyebrow color={colors.primaryText}>{t('gamesStatic:roadTitle')}</Eyebrow>
        {quiz ? <QuizSession key={quiz.id} quiz={quiz} /> : (
          <>
            <Heading level={1}>{t('gamesStatic:quizTitle')}</Heading>
            <Body accessibilityRole="alert">{t('gamesStatic:quizLoadError')}</Body>
          </>
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  group: { gap: spacing.xs },
  panel: { gap: spacing.sm, borderRadius: radii.xl, borderWidth: 1, padding: spacing.lg },
  back: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    minHeight: touchTarget.minHeight,
  },
  round: { gap: spacing.md },
  progressTrack: { height: 6, borderRadius: radii.pill, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: radii.pill },
  choice: { justifyContent: 'flex-start', paddingHorizontal: spacing.md },
  choiceLabel: { textAlign: 'left' },
  answered: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: touchTarget.minHeight,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  answeredText: { flexShrink: 1, minWidth: 0 },
  feedback: { gap: spacing.xs, padding: spacing.md, borderRadius: radii.md },
  feedbackHeading: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  feedbackTitle: { flexShrink: 1 },
  result: { alignItems: 'center', gap: spacing.sm, padding: spacing.lg, borderRadius: radii.lg },
})
