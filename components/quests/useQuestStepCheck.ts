import { useLayoutEffect, useRef, useState } from 'react'

import { QuestAnswerCheckError } from '@/api/questAnswerCheck'
import { translate as i18nT } from '@/i18n'
import { evaluatePublicQuestAnswer, type QuestAnswerEvaluation } from '@/utils/questAnswerEvaluation'
import type { QuestStep } from './types'

// Сервер ограничивает частоту запросов ко всему check-answer, включая другие квесты.
let retryAt = 0

export function useQuestStepCheck(
  step: Pick<QuestStep, 'id' | 'numericId' | 'answer' | 'answerInput' | 'contentLocale' | 'inputType'>,
  questNumericId?: number,
  savedAnswer?: string,
) {
  const active = useRef<AbortController | null>(null)
  const [checking, setChecking] = useState(false)
  const [failure, setFailure] = useState('')
  const [retryUntil, setRetryUntil] = useState(0)

  const mode = step.answerInput?.mode
  useLayoutEffect(() => {
    setChecking(false)
    setFailure('')
    setRetryUntil(mode && retryAt > Date.now() ? retryAt : 0)
    return () => {
      active.current?.abort()
      active.current = null
    }
  }, [questNumericId, step.id, step.numericId, mode, step.answerInput?.min_length, step.contentLocale, savedAnswer])

  const check = async (answer: string): Promise<QuestAnswerEvaluation | undefined> => {
    if (active.current) return
    if (retryAt > Date.now()) {
      setRetryUntil(retryAt)
      return
    }
    const { numericId } = step
    if (!numericId || !Number.isSafeInteger(numericId) || numericId < 1) {
      setFailure(i18nT('quests:components.quests.questWizardStepCard.serverCheck.unavailable'))
      return
    }
    const request = new AbortController()
    active.current = request
    setChecking(true)
    setFailure('')
    try {
      const result = await evaluatePublicQuestAnswer(step, numericId, answer, request.signal)
      return request.signal.aborted ? undefined : result
    } catch (error) {
      if (request.signal.aborted) return
      const status = error instanceof QuestAnswerCheckError ? error.status : 0
      if (error instanceof QuestAnswerCheckError && status === 429) {
        retryAt = Date.now() + (error.retryAfterSeconds ?? 60) * 1000
        setRetryUntil(retryAt)
      } else {
        setFailure(status === 400
          ? i18nT('quests:components.quests.questWizardStepCard.serverCheck.invalid')
          : status === 404
            ? i18nT('quests:components.quests.questWizardStepCard.serverCheck.unavailable')
            : i18nT('quests:components.quests.questWizardStepCard.serverCheck.pending'))
      }
      return undefined
    } finally {
      if (active.current === request) {
        active.current = null
        setChecking(false)
      }
    }
  }

  return { checking, check, failure, setFailure, retryUntil }
}
