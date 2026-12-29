import { useCallback, useEffect, useRef } from 'react'
import { Platform } from 'react-native'

import { queueAnalyticsEvent } from '@/utils/analytics'
import { getAnalyticsAuthState } from '@/utils/analyticsContext'
import { readConsent } from '@/utils/consent'
import { emitAppInstallSignal } from '@/utils/appInstallSignal'
import { flushQuestAnswerAttempts } from '@/utils/questAnswerTelemetry'
import {
  claimGuestFunnelStep,
  type GuestFunnelStep,
  resetQuestFunnelRun,
  trackQuestCompleted,
  trackQuestFinished,
  trackQuestProgress,
  trackQuestStart,
} from '@/utils/questFunnelAnalytics'

function trackWebGuestHandoff(event: GuestFunnelStep | 'quest_auth_server_answer_accepted', questId?: string) {
  if (Platform.OS !== 'web' || !questId || readConsent()?.analytics !== true) return
  const auth = getAnalyticsAuthState()
  if (event === 'quest_auth_server_answer_accepted') {
    if (auth !== 'authenticated') return
  } else if (auth !== 'guest' || !claimGuestFunnelStep(questId, event)) return
  queueAnalyticsEvent(event, { quest_id: questId })
}

// Called only after the current wizard scope accepts a real server answer.
export const trackAuthenticatedQuestServerAnswer = (questId: string | undefined) =>
  trackWebGuestHandoff('quest_auth_server_answer_accepted', questId)

export function trackGuestQuestServerAnswer(questId: string | undefined, answeredBefore: number) {
  if (answeredBefore === 0) trackWebGuestHandoff('quest_guest_answer_1_accepted', questId)
  if (answeredBefore === 1) trackWebGuestHandoff('quest_guest_answer_2_accepted', questId)
}

type QuestWizardAnalyticsParams = {
  questId?: string
  cityId?: string
  /** Игрок стоит на настоящей точке, а не на intro: с этого начинается прохождение. */
  onRealStep: boolean
  /** Индекс текущей точки среди настоящих (без intro). -1 — intro или пусто. */
  stepIndex: number
  /** Карточка шага реально на экране: гостевой гейт и режим финала подменяют её собой. */
  stepVisible: boolean
  /** Квест закончен: пройден целиком, пропущенные точки закрыты или финиш на месте. */
  questFinished: boolean
  /** Прохождение засчитано порогом политики (#1443). */
  questCompleted: boolean
  /** Прохождение не добрало порога: финал есть, награды нет. */
  partiallyCompleted: boolean
  /** Неполное прохождение по воле игрока: пропущенная далёкая точка или финиш на месте. */
  finishedEarly: boolean
  passedCount: number
  stepsCount: number
  /** Гость упёрся в лимит бесплатных точек. */
  guestGateActive: boolean
  guestMode?: boolean
  guestAnsweredCount: number
  onGuestGate?: (passedCount: number) => void
}

type QuestWizardAnalyticsApi = {
  /** Одно нажатие «Проверить» на настоящей точке; `attemptNo` — номер попытки с 1 (#1498). */
  trackAnswerSubmitted: (attempt: { isCorrect: boolean; attemptNo: number }) => void
  /** Раскрытие подсказки; `attemptNo` — сколько неверных попыток было ДО неё (#1498). */
  trackHintOpened: (attempt: { attemptNo: number }) => void
  /** Игрок сбросил прогресс: следующий проход — новое прохождение со своей воронкой. */
  resetFunnelSession: () => void
}

/**
 * Воронка прохождения квеста. Живёт отдельно от `QuestWizard`: там это четыре
 * почти одинаковых эффекта со своими «выстрелить один раз» рефами, которые к
 * рендеру визарда отношения не имеют.
 */
export function useQuestWizardAnalytics({
  questId,
  cityId,
  onRealStep,
  stepIndex,
  stepVisible,
  questFinished,
  questCompleted,
  partiallyCompleted,
  finishedEarly,
  passedCount,
  stepsCount,
  guestGateActive,
  guestMode = false,
  guestAnsweredCount,
  onGuestGate,
}: QuestWizardAnalyticsParams): QuestWizardAnalyticsApi {
  // Шаг 2 воронки. Здесь же заводится запись прохождения, из которой считаются
  // вехи и `duration_sec`, поэтому старт обязан уйти раньше любой вехи.
  const startTrackedRef = useRef(false)
  useEffect(() => {
    if (startTrackedRef.current || !onRealStep) return
    // Защёлкиваем только состоявшийся старт: без согласия на аналитику
    // прохождение не заводится, и следующая попытка должна пройти заново.
    const observeFreshGuest = guestMode && stepVisible && !guestGateActive && stepIndex === 0 && guestAnsweredCount === 0
      ? () => trackWebGuestHandoff('quest_guest_fresh_start', questId)
      : undefined
    startTrackedRef.current = trackQuestStart({ questId, cityId, passedCount, stepsCount }, observeFreshGuest)
  }, [cityId, guestAnsweredCount, guestGateActive, guestMode, onRealStep, passedCount, questId, stepIndex, stepVisible, stepsCount])

  // #2907: старт квеста — сигнал намерения для плашки приложения на mobile web.
  // Не зависит от согласия на аналитику: это показ подсказки, а не событие.
  useEffect(() => {
    if (onRealStep) emitAppInstallSignal('quest_start')
  }, [onRealStep])

  // Шаги 3–6 воронки: первая точка и пороги 25/50/75. Дедуп и отсев
  // восстановленного прогресса живут в модуле воронки — он переживает
  // перезагрузку, в отличие от рефов этого хука.
  useEffect(() => {
    if (!startTrackedRef.current) return
    trackQuestProgress({ questId, cityId, passedCount, stepsCount })
  }, [cityId, passedCount, questId, stepsCount])

  // Просмотр точки. Считается один раз за прохождение на каждый `step_index`:
  // возврат к пройденной точке — не новый просмотр, иначе навигация назад
  // размывала бы кривую доходимости, ради которой событие и заводится (#1498).
  //
  // `stepVisible` обязателен: гость, упёршийся в гейт регистрации, стоит на
  // ещё не открытой точке, но видит вместо неё гейт. Без этой проверки просмотр
  // засчитывался бы вопросу, который игроку не показали, и провал на гейте стал
  // бы неотличим от провала на самом вопросе — индекс в этом случае в множество
  // не кладётся, чтобы настоящий просмотр после логина посчитался.
  const viewedStepsRef = useRef(new Set<number>())
  useEffect(() => {
    if (!onRealStep || !stepVisible || stepIndex < 0) return
    if (viewedStepsRef.current.has(stepIndex)) return
    viewedStepsRef.current.add(stepIndex)
    queueAnalyticsEvent('quest_step_view', { quest_id: questId, step_index: stepIndex })
  }, [onRealStep, questId, stepIndex, stepVisible])

  // Попытка ответа. В отличие от просмотра и подсказки не схлопывается: смысл
  // события — распределение неверных попыток по `step_index`.
  const trackAnswerSubmitted = useCallback(
    ({ isCorrect, attemptNo }: { isCorrect: boolean; attemptNo: number }) => {
      if (stepIndex < 0) return
      queueAnalyticsEvent('quest_answer_submit', {
        quest_id: questId,
        step_index: stepIndex,
        is_correct: isCorrect,
        attempt_no: attemptNo,
      })
    },
    [questId, stepIndex],
  )

  // Подсказка. Один раз на точку: подсказку сворачивают и разворачивают обратно,
  // и метрика «доля точек, где взяли подсказку» не должна зависеть от числа
  // нажатий на один и тот же аккордеон.
  const hintedStepsRef = useRef(new Set<number>())
  const trackHintOpened = useCallback(
    ({ attemptNo }: { attemptNo: number }) => {
      if (stepIndex < 0 || hintedStepsRef.current.has(stepIndex)) return
      hintedStepsRef.current.add(stepIndex)
      queueAnalyticsEvent('quest_hint', {
        quest_id: questId,
        step_index: stepIndex,
        attempt_no: attemptNo,
      })
    },
    [questId, stepIndex],
  )

  const finishTrackedRef = useRef(false)
  useEffect(() => {
    if (!questFinished || finishTrackedRef.current) return
    finishTrackedRef.current = true
    // `early` отличает неполное прохождение (пропущенная далёкая точка или финиш
    // на месте) от обычного: иначе они неразличимо сливаются в воронку
    // завершений. `partial` отделяет незасчитанное прохождение от засчитанного
    // (#1443): без него в воронке завершений слились бы и они.
    trackQuestFinished({
      questId,
      cityId,
      early: finishedEarly,
      partial: partiallyCompleted,
      passedCount,
      stepsCount,
    })
    void flushQuestAnswerAttempts()
  }, [cityId, finishedEarly, partiallyCompleted, passedCount, questFinished, questId, stepsCount])

  // Игрок вернулся с частичного финала и добрал точки до порога (#1443).
  // `quest_finish` стреляет один раз за сессию и уже улетел с `partial: true`,
  // поэтому без отдельного события воронка расходилась бы с бэкендом, куда в
  // этот момент уходит `completed: true`.
  const creditedTrackedRef = useRef(false)
  useEffect(() => {
    if (!questCompleted || creditedTrackedRef.current) return
    creditedTrackedRef.current = true
    trackQuestCompleted({ questId, cityId, passedCount, stepsCount })
  }, [cityId, passedCount, questCompleted, questId, stepsCount])

  const guestGateTrackedRef = useRef(false)
  useEffect(() => {
    if (!guestGateActive || guestGateTrackedRef.current) return
    guestGateTrackedRef.current = true
    queueAnalyticsEvent('quest_guest_gate_view', {
      quest_id: questId,
      city: cityId,
      passed_count: guestAnsweredCount,
    })
    onGuestGate?.(guestAnsweredCount)
  }, [cityId, guestAnsweredCount, guestGateActive, onGuestGate, questId])

  // «Сбросить прогресс» не размонтирует визард, поэтому одноразовые рефы
  // переживают сброс, а `quest_point_done` и `quest_answer_submit` дедупа не
  // имеют и уходят на второй проход как ни в чём не бывало. Молчал бы ровно
  // тот конец воронки, по которому её и читают: засчитанные точки без
  // просмотров и без старта. Поэтому переигровка начинает воронку заново
  // целиком (#1498).
  const resetFunnelSession = useCallback(() => {
    // Запись прохождения переживает перезагрузку, поэтому сброс обязан снять и
    // её: иначе новый проход унаследовал бы чужие вехи и чужое время старта.
    resetQuestFunnelRun(questId)
    startTrackedRef.current = false
    viewedStepsRef.current.clear()
    hintedStepsRef.current.clear()
    finishTrackedRef.current = false
    creditedTrackedRef.current = false
    guestGateTrackedRef.current = false
  }, [questId])

  return { trackAnswerSubmitted, trackHintOpened, resetFunnelSession }
}
