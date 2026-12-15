// utils/travelUnavailable.ts
// #4237: скрытое или снятое с публикации путешествие.
//
// С #4232 бэкенд прячет недоступные зрителю путешествия во всех действиях над
// ними: избранное, оценка, награды коллег, «рядом», отчёты о поездке отвечают
// `404`, а не меняют данные. Для экрана это не сбой связи и не «попробуйте ещё
// раз» (повтор вернёт тот же 404), а состояние объекта: «путешествие
// недоступно». Здесь — единое распознавание и единый текст для всех действий.

import { translate as i18nT } from '@/i18n'

const readStatus = (error: unknown): number | undefined => {
  if (!error || typeof error !== 'object') return undefined
  const status = (error as { status?: unknown }).status
  return typeof status === 'number' ? status : undefined
}

/** Сервер ответил, что объекта нет (или он скрыт от текущего зрителя). */
export const isNotFoundError = (error: unknown): boolean => readStatus(error) === 404

/** Текст «путешествие недоступно» на языке интерфейса. */
export const travelUnavailableMessage = (): string => i18nT('errorsStatic:api.travel.unavailable')

/**
 * Текст отказа действия над путешествием: для 404 — «недоступно», для прочих
 * ошибок — текст самого экрана.
 */
export const describeTravelActionFailure = (error: unknown, fallback: string): string =>
  isNotFoundError(error) ? travelUnavailableMessage() : fallback
