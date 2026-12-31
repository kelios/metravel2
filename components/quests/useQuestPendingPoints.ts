import { useMemo } from 'react'

import type { QuestPendingOutcome, QuestPendingPoint } from './QuestPendingNotice'

type PendingStep = { id: string; title?: string; location?: string }

type Params = {
  allSteps: PendingStep[]
  /** Гейтящие точки без ответа и без официального пропуска. */
  pendingSteps: { id: string }[]
  answers: Record<string, string>
  /** Точки, покинутые ссылкой «Пропустить» в этом сеансе. */
  postponedBySkipIds: ReadonlySet<string>
  currentIndex: number
  unlockedIndex: number
  questFinished: boolean
  requiredCount: number
  answeredCount: number
  stepsMissingForCompletion: number
}

const EMPTY_POINTS: QuestPendingPoint[] = []
const EMPTY_IDS: ReadonlySet<string> = new Set<string>()

/** Долг маршрута: какие точки отложены и что даст завершение прямо сейчас (#1633). */
export function useQuestPendingPoints({
  allSteps,
  pendingSteps,
  answers,
  postponedBySkipIds,
  currentIndex,
  unlockedIndex,
  questFinished,
  requiredCount,
  answeredCount,
  stepsMissingForCompletion,
}: Params) {
  // Отложенные точки: явный «Пропустить шаг» или непрерывный проход мимо.
  // Прыжок frontier не двигает, поэтому неоткрытая точка долгом не становится (#4170).
  const postponedStepIds = useMemo(() => {
    if (!pendingSteps.length) return EMPTY_IDS
    const pendingIds = new Set(pendingSteps.map((step) => step.id))
    const postponed = new Set<string>()
    allSteps.forEach((step, index) => {
      if (!pendingIds.has(step.id)) return
      if (postponedBySkipIds.has(step.id) || index < unlockedIndex) postponed.add(step.id)
    })
    return postponed
  }, [allSteps, pendingSteps, postponedBySkipIds, unlockedIndex])

  const points = useMemo(
    () => allSteps.map((step, index) => ({ id: step.id, title: step.title || step.location || '', index })),
    [allSteps],
  )

  // Долг на последней точке — только реально отложенные, не все неоткрытые.
  // Текущую точку не зовём «вернитесь»: она перед глазами. На остальных точках
  // тупика нет — впереди ещё есть маршрут.
  const isLastStep = currentIndex >= allSteps.length - 1
  const pendingBehind = useMemo(() => {
    if (!isLastStep || !postponedStepIds.size) return EMPTY_POINTS
    return points.filter(({ id, index }) => index !== currentIndex && postponedStepIds.has(id))
  }, [currentIndex, isLastStep, points, postponedStepIds])

  // Финал держат отложенные точки: экран называет их и даёт выход. Последняя точка
  // входит, если игрок до неё дошёл: метка пропуска живёт только в сеансе, а
  // `index < unlockedIndex` её не ловит. Неоткрытые после прыжка долгом не зовём.
  const finalePending = useMemo(() => {
    // Единственную оставшуюся называем и без метки: после перезагрузки её уже нет.
    const onlyLeftId = pendingSteps.length === 1 ? pendingSteps[0].id : null
    if (questFinished || !(postponedStepIds.size || onlyLeftId)) return EMPTY_POINTS
    const last = allSteps.length - 1
    const lastId = allSteps[last].id
    const reachedEnd = Math.max(currentIndex, unlockedIndex) >= last || !!answers[lastId] || postponedStepIds.has(lastId)
    const lastPending = reachedEnd && pendingSteps.some((step) => step.id === lastId)
    const left = points.filter(({ id }) => postponedStepIds.has(id) || (lastPending && id === lastId) || (reachedEnd && id === onlyLeftId))
    return reachedEnd || left.length === pendingSteps.length ? left : EMPTY_POINTS
  }, [allSteps, answers, currentIndex, pendingSteps, points, postponedStepIds, questFinished, unlockedIndex])

  // Без единого ответа прохождение не начато: завершать нечего (`questFinished`).
  const pendingOutcome: QuestPendingOutcome =
    requiredCount > 0 && answeredCount === 0 ? 'unavailable' : stepsMissingForCompletion === 0 ? 'credited' : 'partial'

  return { postponedStepIds, pendingBehind, finalePending, pendingOutcome }
}
