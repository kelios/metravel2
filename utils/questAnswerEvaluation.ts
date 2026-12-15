// Единственная точка оценки ответа игрока в квесте.
//
// До #1276 нормализация и вызов чекера жили прямо в карточке шага
// (`questWizardStepCard`), поэтому телеметрия попыток не имела единого места
// съёма, а ветка провала теряла сам ввод. Здесь собран весь путь
// «сырой ввод → нормализация → вердикт», а вью получает только результат.
// Прямой вызов `.answer(...)` вне этого модуля запрещён guard'ом
// `scripts/guard-quest-answer-eval.js`.

import type { QuestAnswerChecker, QuestStep } from '@/components/quests/types'
import { checkQuestStepAnswer } from '@/api/questAnswerCheck'
import { QUEST_ANSWER_SOURCE_LOCALE } from '@/utils/questAnswerNormalization'

/** Минимум от шага, нужный для оценки ответа. */
export type EvaluableQuestStep = {
  answer: QuestAnswerChecker
  answerInput?: QuestStep['answerInput']
  inputType?: 'number' | 'text'
  /** Язык контента шага; правило нормализации ответа выбирается по нему (#2196). */
  contentLocale?: string
}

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
 * Типы `answer_pattern` со свободным ответом. Совпадает с серверным правилом
 * приватности (#1275): у таких шагов сырой текст не хранится и не отправляется.
 */
const FREE_TEXT_ANSWER_TYPES = new Set(['any_text', 'any'])

const UNKNOWN_ANSWER_TYPE = 'unknown'

/**
 * Типы `answer_pattern`, где ответ добывается перебором, а не решением задания:
 * закрытый словарь вариантов или узкий числовой коридор. #1428 — в прохождении
 * `braslav-mezh-ozyor` шаг `1-uspenskaya-church` был пройден вводом
 * `2 → 3 → 1 → 4` за 11 секунд. Карточка шага держит паузу между неверными
 * попытками именно на таких типах.
 */
const BRUTE_FORCEABLE_ANSWER_TYPES = new Set([
  'range',
  'exact',
  'exact_any',
  'approx',
])

// `any_number` в наборе намеренно НЕТ, хотя карточка #1428 его перечисляла:
// такой шаг принимает любое число (`questAdapters.ts`, case 'any_number'), и
// подбирать там нечего. Единственная причина отказа — нечисловой ввод, то есть
// пауза наказывала бы игрока за опечатку, а не тормозила перебор.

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

export type QuestAnswerDescription = {
  /** Тип `answer_pattern` шага. */
  answerType: string
  /** Свободная рефлексия: проверяется только длина ответа. */
  isFreeText: boolean
  /** Порог длины свободного ответа. */
  freeTextMinLength?: number
  /** Шаг без проверяемого ответа — карточка проходит его кнопкой «Далее». */
  isAutoPass: boolean
  /** Ответ можно подобрать перебором — между неверными попытками нужна пауза. */
  isBruteForceable: boolean
}

/**
 * Что карточка шага должна знать об ответе ДО ввода: рисовать поле или кнопку
 * «Далее» и как объяснить свободный ответ. Правила проверки остаются здесь.
 */
export function describeQuestAnswer(step: EvaluableQuestStep): QuestAnswerDescription {
  if (step.answerInput) {
    const { mode, min_length } = step.answerInput
    return {
      answerType: mode,
      isFreeText: mode !== 'checked',
      freeTextMinLength: mode === 'any_text' ? min_length ?? 1 : undefined,
      isBruteForceable: mode === 'checked',
      isAutoPass: false,
    }
  }
  const checker = step.answer
  const freeTextMinLength = checker?._freeTextMinLength
  const answerType = checker?._answerType ?? (checker?._isAny ? 'any' : UNKNOWN_ANSWER_TYPE)
  const isFreeText =
    FREE_TEXT_ANSWER_TYPES.has(answerType) ||
    checker?._isAny === true ||
    typeof freeTextMinLength === 'number'

  return {
    answerType,
    isFreeText,
    freeTextMinLength,
    isBruteForceable: !isFreeText && BRUTE_FORCEABLE_ANSWER_TYPES.has(answerType),
    // Легаси-чекеры из `function`-паттерна приходят без маркера `_isAny`,
    // поэтому распознаём и их тело — карточка иначе просит ответ там, где
    // подходит любой.
    isAutoPass:
      checker?._isAny === true ||
      (typeof checker === 'function' && /\(\)\s*=>\s*true/.test(checker.toString())),
  }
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
