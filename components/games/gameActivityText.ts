import { formatInteger, translate as i18nT, translatePlural } from '@/i18n'
import { gameTwinKey, type GameActivity } from './gameActivity'

/**
 * Подписи занятия на языке интерфейса (#4267). Возраст, игроки и длительность — данные
 * занятия; слова к ним подбирает интерфейс. Вызывать из компонента с `useTranslation()`:
 * он перерисовывает подписи при смене языка.
 */

const SEPARATOR = ' · '

function span(min: number, max: number): string {
  return min === max ? formatInteger(min) : `${formatInteger(min)}–${formatInteger(max)}`
}

function ageCondition({ ageMin, ageMax }: GameActivity): string | null {
  if (ageMin !== null && ageMax !== null) return translatePlural('gamesStatic:conditionAge', ageMax, { value1: span(ageMin, ageMax) })
  if (ageMin !== null) return translatePlural('gamesStatic:conditionAgeFrom', ageMin, { value1: formatInteger(ageMin) })
  if (ageMax !== null) return translatePlural('gamesStatic:conditionAgeTo', ageMax, { value1: formatInteger(ageMax) })
  return null
}

function playersCondition({ players: { min, max } }: GameActivity): string | null {
  if (max !== null) return translatePlural('gamesStatic:conditionPlayers', max, { value1: span(min, max) })
  // «От одного игрока» ничего не сообщает: играть может любое число людей.
  return min > 1 ? translatePlural('gamesStatic:conditionPlayersFrom', min, { value1: formatInteger(min) }) : null
}

function minutesCondition({ minutes: { min, max } }: GameActivity): string | null {
  if (min !== null && max !== null) return translatePlural('gamesStatic:conditionMinutes', max, { value1: span(min, max) })
  if (min !== null) return translatePlural('gamesStatic:conditionMinutesFrom', min, { value1: formatInteger(min) })
  if (max !== null) return translatePlural('gamesStatic:conditionMinutesTo', max, { value1: formatInteger(max) })
  return null
}

export function gameCatalogDurationLabel(activity: GameActivity): string {
  return minutesCondition(activity) ?? i18nT('gamesStatic:catalogDurationUnknown')
}

export type GameConditionKind = 'age' | 'players' | 'minutes'

/** Условия по отдельности — для строки с значками на странице занятия; неизвестное пропускается. */
export function gameActivityConditionParts(activity: GameActivity): { kind: GameConditionKind; text: string }[] {
  const parts: { kind: GameConditionKind; text: string | null }[] = [
    { kind: 'age', text: ageCondition(activity) },
    { kind: 'players', text: playersCondition(activity) },
    { kind: 'minutes', text: minutesCondition(activity) },
  ]
  return parts.filter((part): part is { kind: GameConditionKind; text: string } => part.text !== null)
}

/** «От 6 лет · 2 игрока · 25–45 минут»; неизвестное условие пропускается, пустая строка — условий нет. */
export function gameActivityConditions(activity: GameActivity): string {
  return gameActivityConditionParts(activity).map(part => part.text).join(SEPARATOR)
}

/**
 * Название занятия. Темы викторин первого выпуска — названия стран, они переведены в
 * интерфейсе; у остальных занятий название — содержание на языке `contentLocale`.
 */
export function gameActivityTitle(activity: GameActivity): { text: string; lang: string | undefined } {
  switch (gameTwinKey(activity)) {
    case 'quiz:belarus': return { text: i18nT('gamesStatic:quizBelarus'), lang: undefined }
    case 'quiz:poland': return { text: i18nT('gamesStatic:quizPoland'), lang: undefined }
    case 'quiz:world': return { text: i18nT('gamesStatic:quizWorld'), lang: undefined }
    default: return { text: activity.title, lang: activity.contentLocale }
  }
}

/** Правила колоды: у колод первого выпуска они переведены в интерфейсе, у остальных это описание занятия. */
export function gameActivityRules(activity: GameActivity): { text: string; lang: string | undefined } {
  switch (gameTwinKey(activity)) {
    case 'deck:kids': return { text: i18nT('gamesStatic:kidsRules'), lang: undefined }
    case 'deck:adults': return { text: i18nT('gamesStatic:adultsRules'), lang: undefined }
    default: return { text: activity.summary, lang: activity.contentLocale }
  }
}
