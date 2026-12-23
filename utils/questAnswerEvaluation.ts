// Единственная точка оценки ответа игрока в квесте.
//
// До #1276 нормализация и вызов чекера жили прямо в карточке шага
// (`questWizardStepCard`), поэтому телеметрия попыток не имела единого места
// съёма, а ветка провала теряла сам ввод. Здесь собран весь путь
// «сырой ввод → нормализация → вердикт», а вью получает только результат.
// Прямой вызов `.answer(...)` вне этого модуля запрещён guard'ом
// `scripts/guard-quest-answer-eval.js`.

import { describeQuestAnswer, type EvaluableQuestStep } from '@/utils/questAnswerDescription'
export { describeQuestAnswer } from '@/utils/questAnswerDescription'
export type { EvaluableQuestStep, QuestAnswerDescription } from '@/utils/questAnswerDescription'
import { checkQuestStepAnswer } from '@/api/questAnswerCheck'
import { QUEST_ANSWER_SOURCE_LOCALE } from '@/utils/questAnswerNormalization'

export type QuestAnswerEvaluation = {
  /** Вердикт чекера шага. */
  ok: boolean
  /** Нормализованный ввод — ровно тот, что ушёл в чекер. */
  normalized: string
  /** Тип `answer_pattern` шага (`unknown`, если чекер собран не адаптером). */
  answerType: string
  /** Свободная рефлексия: правильного ответа нет, проверяется только длина. */
  isFreeText: boolean
  /** Порог длины свободного ответа — карточка объясняет его игроку. */
  freeTextMinLength?: number
}

/**
 * Нормализация ввода перед проверкой. Числовой шаг принимает запятую как
 * десятичный разделитель, текстовый — приводится к нижнему регистру со
 * схлопыванием пробелов. Более глубокую нормализацию (пунктуация, «ё») делает
 * сам чекер правилом языка контента (`utils/questAnswerNormalization.ts`).
 */
export function normalizeQuestAnswerInput(
  rawInput: string,
  inputType?: 'number' | 'text',
): string {
  const trimmed = String(rawInput ?? '').trim()
  if (!trimmed) return ''
  return inputType === 'number'
    ? trimmed.replace(',', '.').trim()
    : trimmed.toLowerCase().replace(/\s+/g, ' ').trim()
}

/** Локальная оценка допустима только для прежних бандлов с правилом. */
export function evaluateQuestAnswer(
  step: EvaluableQuestStep,
  rawInput: string,
): QuestAnswerEvaluation {
  const normalized = normalizeQuestAnswerInput(rawInput, step.inputType)
  const checker = step.answerInput ? undefined : step.answer
  const { answerType, isFreeText, freeTextMinLength } = describeQuestAnswer(step)

  return {
    ok:
      typeof checker === 'function'
        ? checker(normalized, step.contentLocale ?? QUEST_ANSWER_SOURCE_LOCALE)
        : false,
    normalized,
    answerType,
    isFreeText,
    freeTextMinLength,
  }
}

/** Проверяем ту же строку, которую игрок затем передаст в прогресс по step_id. */
export async function evaluatePublicQuestAnswer(
  step: EvaluableQuestStep,
  numericId: number,
  answer: string,
  signal: AbortSignal,
): Promise<QuestAnswerEvaluation> {
  const { answerType, isFreeText, freeTextMinLength } = describeQuestAnswer(step)
  return {
    ok: await checkQuestStepAnswer(numericId, answer, signal),
    normalized: normalizeQuestAnswerInput(answer, step.inputType),
    answerType,
    isFreeText,
    freeTextMinLength,
  }
}
